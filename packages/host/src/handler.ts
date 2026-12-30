// Host's side of the main <-> host port: capability calls (through the
// engine), the user's answers to permission asks, and the UI's log and grant
// queries. Every message is validated; every request gets exactly one reply.
import {
  type CapabilityResult,
  describeIssues,
  ErrorCode,
  type HostQuery,
  type HostQueryReply,
  type HostToMain,
  type Log,
  MainToHost,
  MAX_TEXT_LENGTH,
  type ModelProvider,
  type ModelRequest,
  type ModelResult,
  type PermissionAsk,
  type PermissionDecision,
  type Result,
} from "@totum/shared";
import type { AuditLog } from "./audit.js";
import { unconfiguredProvider } from "./model/openai-compatible.js";
import type { PermissionEngine } from "./engine.js";
import type { GrantStore } from "./grants.js";
import type { ModelStore } from "./models/store.js";
import type { Speaker } from "./speaker.js";

/** Sent once when the host process is up. */
export function readyMessage(): HostToMain {
  return { type: "host.ready" };
}

/** Most audit entries the UI gets at once. */
export const AUDIT_PAGE = 200;

/** The model host calls for the agent, and how the audit log names it. */
export interface HostModel {
  provider: ModelProvider;
  /** Provider host (e.g. localhost:11434) and model name; never the key. */
  label: { host: string; model: string };
}

/** Audit capability name for a model call (not a capability: no grant, no tier). */
export const MODEL_AUDIT_NAME = "model.complete";

const NO_MODEL: HostModel = { provider: unconfiguredProvider, label: { host: "none", model: "none" } };

export interface HostHandlerDeps {
  engine: PermissionEngine;
  /** Default: no model configured (every call says how to set one up). */
  model?: HostModel;
  grants: GrantStore;
  audit: AuditLog;
  speaker?: Speaker;
  models?: ModelStore;
  post: (message: HostToMain) => void;
  log: Log;
  newId?: () => string;
}

const clipText = (text: string) => (text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH - 1) + "…" : text);

/** A Result made safe for the wire schema: valid code, non-empty capped texts. */
export function toWire(result: Result<unknown>): CapabilityResult {
  if (result.ok) return { ok: true, output: result.output, untrusted: result.untrusted };
  const wire: CapabilityResult = {
    ok: false,
    code: ErrorCode.safeParse(result.code).success ? result.code : "invalid_code",
    message: clipText(result.message || "The capability failed without saying why."),
  };
  if (result.hint) wire.hint = clipText(result.hint);
  // The flag decides main's taint: it must survive the trip.
  if (result.untrusted !== undefined) wire.untrusted = result.untrusted;
  return wire;
}

export class HostHandler {
  readonly #deps: HostHandlerDeps;
  readonly #asks = new Map<string, (d: PermissionDecision) => void>();
  readonly #newId: () => string;
  /** One per task seen, so Stop also reaches calls still on their way. Newest 100. */
  readonly #tasks = new Map<string, AbortController>();

  constructor(deps: HostHandlerDeps) {
    this.#deps = deps;
    this.#newId = deps.newId ?? (() => crypto.randomUUID());
  }

  get openAsks(): number {
    return this.#asks.size;
  }

  #task(taskId: string): AbortController {
    let task = this.#tasks.get(taskId);
    if (!task) {
      task = new AbortController();
      this.#tasks.set(taskId, task);
      if (this.#tasks.size > 100) this.#tasks.delete(this.#tasks.keys().next().value!);
    }
    return task;
  }

  /** Handles one message from main. */
  handle(raw: unknown): void {
    const { log, post } = this.#deps;
    const parsed = MainToHost.safeParse(raw);
    if (!parsed.success) {
      log("warn", "host: rejected invalid message", { issues: describeIssues(parsed.error) });
      return;
    }
    const message = parsed.data;
    switch (message.type) {
      case "capability.request":
        this.#deps.engine
          .call(message.call, this.#ask, this.#task(message.call.taskId).signal)
          .catch((error: unknown): Result<unknown> => {
            // The engine never throws by design; if it does, the caller still gets an answer.
            log("error", "host: engine threw", { error: String(error) });
            return { ok: false, code: "run_failed", message: "Totum's permission engine failed unexpectedly." };
          })
          .then((result) => post({ type: "capability.result", id: message.id, result: toWire(result) }));
        return;
      case "task.stop":
        this.#task(message.taskId).abort();
        return;
      case "speech.say":
        this.#deps.speaker?.say(message.text, message.language);
        return;
      case "speech.stop":
        this.#deps.speaker?.stop();
        return;
      case "model.request":
        if (this.#tasks.get(message.taskId)?.signal.aborted) {
          post({ type: "model.result", id: message.id, result: { ok: false, code: "stopped", message: "The task was stopped." } });
          return;
        }
        void this.#complete(message.taskId, message.request).then((result) =>
          post({ type: "model.result", id: message.id, result }),
        );
        return;
      case "audit.refusal":
        this.#deps.audit.record(
          {
            taskId: message.taskId,
            capability: message.capability || "(none)",
            tier: null,
            scope: null,
            // What the caller wrote is not stored; the problems are host-checked text.
            input: message.issues.length > 0 ? { invalid: message.issues } : { omitted: true },
          },
          { outcome: message.outcome, approver: "none", untrusted: false },
        );
        return;
      case "permission.answer": {
        const open = this.#asks.get(message.id);
        if (!open) {
          log("warn", "host: dropped answer to an unknown or finished ask", { id: message.id });
          return;
        }
        this.#settle(message.id, message.decision);
        return;
      }
      case "host.query":
        this.#query(message.query).then(
          (reply) => post({ type: "host.reply", id: message.id, reply }),
          // No reply: main times the query out and tells the UI.
          (error: unknown) => log("error", "host: query failed", { kind: message.query.kind, error: String(error) }),
        );
        return;
    }
  }

  /** One model call, audited with its token counts; the messages themselves are never stored. */
  async #complete(taskId: string, request: ModelRequest): Promise<ModelResult> {
    const { audit, log } = this.#deps;
    const model = this.#deps.model ?? NO_MODEL;
    const result = await model.provider.complete(request).catch((error: unknown): ModelResult => {
      log("error", "host: model provider threw", { error: String(error) });
      return { ok: false, code: "model_error", message: "The model call failed unexpectedly." };
    });
    audit.record(
      {
        taskId,
        capability: MODEL_AUDIT_NAME,
        tier: null,
        scope: { kind: "account", account: model.label.host },
        input: {
          model: model.label.model,
          messages: request.messages.length,
          tools: request.tools.length,
          ...(result.ok
            ? {
                toolCalls: result.reply.toolCalls.length,
                promptTokens: result.reply.usage.promptTokens,
                completionTokens: result.reply.usage.completionTokens,
              }
            : {}),
        },
      },
      { outcome: result.ok ? "ok" : result.code, approver: "none", untrusted: false },
    );
    return result;
  }

  /**
   * The engine's way to ask the user: one permission.ask per question, answered by id.
   * No time limit (ADR 0011): main answers for a stopped task, and host doesn't outlive main.
   */
  readonly #ask = (ask: PermissionAsk): Promise<PermissionDecision> => {
    const id = this.#newId();
    return new Promise((resolve) => {
      this.#asks.set(id, resolve);
      this.#deps.post({ type: "permission.ask", id, ask });
    });
  };

  #settle(id: string, decision: PermissionDecision): void {
    const resolve = this.#asks.get(id);
    if (!resolve) return;
    this.#asks.delete(id);
    resolve(decision);
  }

  async #query(query: HostQuery): Promise<HostQueryReply> {
    const { audit, engine, grants } = this.#deps;
    switch (query.kind) {
      case "audit.list":
        return { kind: "audit.list", entries: audit.list(AUDIT_PAGE) };
      case "audit.undo":
        return { kind: "audit.undo", result: toWire(await engine.undo(query.entryId)) };
      case "grants.list":
        return { kind: "grants.list", grants: grants.list() };
      case "grants.revoke":
        grants.revoke(query.capability, query.scope);
        return { kind: "grants.revoke" };
      case "speech.get":
        return { kind: "speech.get", on: this.#deps.speaker?.on ?? false };
      case "speech.set":
        this.#deps.speaker?.set(query.on);
        return { kind: "speech.set", on: this.#deps.speaker?.on ?? false };
      case "models.get":
      case "models.download":
      case "models.cancel": {
        const { models } = this.#deps;
        if (!models) throw new Error("no model store");
        // Progress follows as models.changed events.
        if (query.kind === "models.download") void models.download();
        if (query.kind === "models.cancel") models.cancel();
        return { kind: query.kind, status: models.status };
      }
    }
  }
}
