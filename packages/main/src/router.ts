// Main's relays between processes. Main validates, stamps and forwards; it
// never runs a capability or decides a permission.
import {
  type AgentCapabilityRefused,
  type AgentCapabilityRequest,
  type AgentModelRequest,
  AskShownRequest,
  AUDIT_LIST,
  AUDIT_UNDO,
  GRANTS_LIST,
  GRANTS_REVOKE,
  capabilityLabel,
  type IslandReply,
  type IslandSize,
  IslandSizeRequest,
  OpenLogRequest,
  TaskStopRequest, SpeechGetRequest, SpeechSetRequest, SpeechStopRequest, type SpeechReply,
  AuditListRequest,
  AuditUndoRequest,
  type AuditListReply,
  type AuditUndoReply,
  describeIssues,
  GrantsListRequest,
  GrantsRevokeRequest,
  type HotkeyStatusReply,
  HotkeyStatusRequest,
  type GrantsListReply,
  type GrantsRevokeReply,
  type HostQuery,
  type HostQueryReply,
  type Log,
  PermissionAnswerRequest,
  type PermissionAnswerReply,
  type ReplyLanguage,
  type Schema,
  type UiErrorCode,
  ModelsRequest,
  type ModelsReply,
  VoiceGetRequest,
  type VoiceGetReply,
  type VoiceStatus,
} from "@totum/shared";
import type { AgentClient } from "./agent-client.js";
import type { HostClient } from "./host-client.js";
import type { PermissionBroker } from "./permissions.js";
import { isTrustedSender, type SenderInfo, type TrustedRenderer } from "./sender.js";

/**
 * Whether untrusted content (file text, command output, web pages) has
 * reached the agent since its process started. Main sees every result, so it
 * tracks this itself rather than trusting the agent to: an agent steered by
 * injected text would simply stop saying so.
 *
 * The taint belongs to the agent's memory, not to one task: content read while
 * answering one message can steer the next. So once tainted, every call goes
 * to host as `shapedByUntrusted` (approval even with a grant) until the
 * conversation is reset. A reset restarts the agent process (chat.reset), so
 * the memory and the taint go together. Nothing is evicted, so it can't drift
 * back to clean. Which capabilities brought the content in only picks the
 * words of a question.
 */
export class AgentTaint {
  readonly #sources = new Set<string>();

  get tainted(): boolean {
    return this.#sources.size > 0;
  }

  /** The capabilities whose results were untrusted, first one first. */
  get sources(): string[] {
    return [...this.#sources];
  }

  mark(capability: string): void {
    this.#sources.add(capability);
  }

  /** Only when a fresh agent process (no memory) comes up. */
  reset(): void {
    this.#sources.clear();
  }
}

/**
 * agent -> host. The call gets the task id of the user message the agent is
 * answering; with none, it is refused and host never sees it. Main may raise
 * `shapedByUntrusted` (see AgentTaint) but never clears it.
 */
export function relayCapabilityRequest(
  message: AgentCapabilityRequest,
  deps: {
    agent: Pick<AgentClient, "taskId" | "postResult">;
    host: Pick<HostClient, "call" | "auditRefusal">;
    taint: AgentTaint;
    log: Log;
    /** Shows the user what the task is doing, in fixed words. */
    step?: (label: string) => void;
    /** The language the user is asked in, should this call need a question. */
    speak?: (taskId: string, language: ReplyLanguage) => void;
  },
): void {
  const { agent, host, taint, log } = deps;
  const taskId = agent.taskId();
  if (taskId === undefined) {
    log("warn", "main: refused a capability request outside a user request", { id: message.id });
    host.auditRefusal({ taskId: "none", capability: message.call.capability, outcome: "no_task", issues: [] });
    agent.postResult(message.id, {
      ok: false,
      code: "no_task",
      message: "Capabilities can only be used while answering a request from the user.",
      hint: "Wait for the user to ask for something.",
    });
    return;
  }
  deps.step?.(capabilityLabel(message.call.capability, message.language).doing);
  if (message.language) deps.speak?.(taskId, message.language);
  const shapedByUntrusted = message.call.shapedByUntrusted || taint.tainted;
  void host.call({ ...message.call, taskId, shapedByUntrusted }).then((result) => {
    // Mark before the agent can see the content and act on it.
    if (result.untrusted) taint.mark(message.call.capability);
    if (!agent.postResult(message.id, result)) {
      log("warn", "main: agent gone before its capability result arrived", { id: message.id });
    }
  });
}

/** Most model calls one task may make (the agent's own cap is 10 steps plus one retry). */
export const MAX_MODEL_CALLS_PER_TASK = 12;
const TRACKED_TASKS = 100;

/** Counts model calls per task, so a runaway agent loop can't call the model forever. */
export class ModelBudget {
  readonly #counts = new Map<string, number>();

  /** True if `taskId` may make one more call (and counts it). */
  take(taskId: string): boolean {
    const used = this.#counts.get(taskId) ?? 0;
    if (used >= MAX_MODEL_CALLS_PER_TASK) return false;
    this.#counts.delete(taskId); // re-insert: newest last
    this.#counts.set(taskId, used + 1);
    if (this.#counts.size > TRACKED_TASKS) this.#counts.delete(this.#counts.keys().next().value!);
    return true;
  }
}

/**
 * agent -> host. Like a capability call: only while answering a user message,
 * stamped with its task id. The agent's request timeout is held while the
 * model works (up to 90 s, a rate-limit wait included).
 */
export function relayModelRequest(
  message: AgentModelRequest,
  deps: {
    agent: Pick<AgentClient, "taskId" | "postModelResult" | "hold">;
    host: Pick<HostClient, "model" | "auditRefusal">;
    budget: ModelBudget;
    log: Log;
  },
): void {
  const { agent, host, budget, log } = deps;
  const taskId = agent.taskId();
  if (taskId === undefined) {
    log("warn", "main: refused a model request outside a user request", { id: message.id });
    host.auditRefusal({ taskId: "none", capability: "model.complete", outcome: "no_task", issues: [] });
    agent.postModelResult(message.id, {
      ok: false,
      code: "no_task",
      message: "The model can only be asked while answering a request from the user.",
    });
    return;
  }
  if (!budget.take(taskId)) {
    log("warn", "main: refused a model request over the per-task limit", { id: message.id });
    host.auditRefusal({ taskId, capability: "model.complete", outcome: "model_call_limit", issues: [] });
    agent.postModelResult(message.id, {
      ok: false,
      code: "model_call_limit",
      message: `This task asked the model more than ${MAX_MODEL_CALLS_PER_TASK} times, so Totum stopped it.`,
    });
    return;
  }
  const release = agent.hold();
  void host.model(taskId, message.request).then((result) => {
    release();
    if (!agent.postModelResult(message.id, result)) {
      log("warn", "main: agent gone before its model result arrived", { id: message.id });
    }
  });
}

/** agent -> main: the agent refused a malformed call. Only the audit log hasn't heard of it yet. */
export function relayCapabilityRefused(
  message: AgentCapabilityRefused,
  deps: { agent: Pick<AgentClient, "taskId">; host: Pick<HostClient, "auditRefusal"> },
): void {
  deps.host.auditRefusal({
    taskId: deps.agent.taskId() ?? "none",
    capability: message.capability,
    outcome: "invalid_request",
    issues: message.issues,
  });
}

/** What the Log window may ask for: read, undo and revoke. Never chat or an approval. */
const LOG_CHANNELS: ReadonlySet<string> = new Set([AUDIT_LIST, AUDIT_UNDO, GRANTS_LIST, GRANTS_REVOKE]);

/** The window a request on `channel` from `senderId` is checked against. */
export function trustFor(
  channel: string,
  senderId: number,
  island: TrustedRenderer | undefined,
  logView: TrustedRenderer | undefined,
): TrustedRenderer | undefined {
  return LOG_CHANNELS.has(channel) && senderId === logView?.webContentsId ? logView : island;
}

export interface UiDeps {
  trusted: () => TrustedRenderer | undefined;
  broker: Pick<PermissionBroker, "answer">;
  host: Pick<HostClient, "query">;
  log: Log;
}

type UiError = { ok: false; code: UiErrorCode; message: string };

const MESSAGES: Record<UiErrorCode, string> = {
  untrusted_sender: "Request refused: it didn't come from the Totum window.",
  invalid_request: "That request was malformed.",
  unknown_ask: "That question is no longer open.",
  too_soon: "That answer came too quickly after the question appeared. Read it, then answer again.",
  host_unavailable: "Totum's host isn't available right now. Try again in a moment.",
};
const uiError = (code: UiErrorCode, message = MESSAGES[code]): UiError => ({ ok: false, code, message });

/** Sender check and schema check shared by every ui -> main request. */
function guard<T>(
  channel: string,
  sender: SenderInfo,
  raw: unknown,
  schema: Schema<T>,
  deps: Pick<UiDeps, "trusted" | "log">,
): { ok: true; data: T } | UiError {
  if (!isTrustedSender(sender, deps.trusted())) {
    deps.log("warn", `main: rejected ${channel} from untrusted sender`, {
      webContentsId: sender.webContentsId,
      isMainFrame: sender.isMainFrame,
    });
    return uiError("untrusted_sender");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    deps.log("warn", `main: rejected invalid ${channel}`, { issues: describeIssues(parsed.error) });
    return uiError("invalid_request");
  }
  return { ok: true, data: parsed.data };
}

async function ask<K extends HostQuery["kind"]>(
  query: Extract<HostQuery, { kind: K }>,
  deps: UiDeps,
): Promise<{ ok: true; reply: Extract<HostQueryReply, { kind: K }> } | UiError> {
  const outcome = await deps.host.query(query);
  if (!outcome.ok) return uiError("host_unavailable", outcome.message);
  // HostClient already checked the reply kind matches the query.
  return { ok: true, reply: outcome.reply as Extract<HostQueryReply, { kind: K }> };
}

export function handlePermissionAnswer(sender: SenderInfo, raw: unknown, deps: UiDeps): PermissionAnswerReply {
  const checked = guard("permission.answer", sender, raw, PermissionAnswerRequest, deps);
  if (!checked.ok) return checked;
  const error = deps.broker.answer(checked.data.id, checked.data.decision);
  return error ? uiError(error) : { ok: true };
}

export async function handleAuditList(sender: SenderInfo, raw: unknown, deps: UiDeps): Promise<AuditListReply> {
  const checked = guard("audit.list", sender, raw, AuditListRequest, deps);
  if (!checked.ok) return checked;
  const answer = await ask({ kind: "audit.list" }, deps);
  return answer.ok ? { ok: true, entries: answer.reply.entries } : answer;
}

export async function handleAuditUndo(sender: SenderInfo, raw: unknown, deps: UiDeps): Promise<AuditUndoReply> {
  const checked = guard("audit.undo", sender, raw, AuditUndoRequest, deps);
  if (!checked.ok) return checked;
  const answer = await ask({ kind: "audit.undo", entryId: checked.data.entryId }, deps);
  return answer.ok ? { ok: true, result: answer.reply.result } : answer;
}

export async function handleGrantsList(sender: SenderInfo, raw: unknown, deps: UiDeps): Promise<GrantsListReply> {
  const checked = guard("grants.list", sender, raw, GrantsListRequest, deps);
  if (!checked.ok) return checked;
  const answer = await ask({ kind: "grants.list" }, deps);
  return answer.ok ? { ok: true, grants: answer.reply.grants } : answer;
}

export async function handleGrantsRevoke(sender: SenderInfo, raw: unknown, deps: UiDeps): Promise<GrantsRevokeReply> {
  const checked = guard("grants.revoke", sender, raw, GrantsRevokeRequest, deps);
  if (!checked.ok) return checked;
  const answer = await ask({ kind: "grants.revoke", ...checked.data }, deps);
  return answer.ok ? { ok: true } : answer;
}

/** A task nothing is waiting for any more: host runs no more of it and its questions are refused. */
export function abandonTask(
  taskId: string,
  deps: { host: Pick<HostClient, "stopTask">; broker: Pick<PermissionBroker, "stopTask"> },
): void {
  // Host first: the refusals must not be followed by anything running.
  deps.host.stopTask(taskId);
  deps.broker.stopTask(taskId);
}

export interface IslandDeps {
  trusted: () => TrustedRenderer | undefined;
  broker: Pick<PermissionBroker, "shown" | "stopTask">;
  host: Pick<HostClient, "stopTask" | "stopSpeech">;
  agent: Pick<AgentClient, "pendingTaskIds">;
  /** Replaces the agent process, so nothing of the stopped task keeps running. */
  restartAgent: (reason: string) => unknown;
  resize: (size: IslandSize) => void;
  openLog: () => void;
  log: Log;
}

function island<T>(
  channel: string,
  sender: SenderInfo,
  raw: unknown,
  schema: Schema<T>,
  deps: IslandDeps,
  act: (data: T) => void,
): IslandReply {
  const checked = guard(channel, sender, raw, schema, deps);
  if (!checked.ok) {
    // guard only ever returns these two codes.
    return { ok: false, code: checked.code as "invalid_request" | "untrusted_sender", message: checked.message };
  }
  act(checked.data);
  return { ok: true };
}

export const handleIslandSize = (sender: SenderInfo, raw: unknown, deps: IslandDeps): IslandReply =>
  island("island.size", sender, raw, IslandSizeRequest, deps, deps.resize);

export const handleOpenLog = (sender: SenderInfo, raw: unknown, deps: IslandDeps): IslandReply =>
  island("log.open", sender, raw, OpenLogRequest, deps, () => deps.openLog());

export const handleAskShown = (sender: SenderInfo, raw: unknown, deps: IslandDeps): IslandReply =>
  island("permission.shown", sender, raw, AskShownRequest, deps, ({ id }) => deps.broker.shown(id));

/** Stop: host refuses anything more for the task, its questions are refused, the agent is replaced. */
export const handleTaskStop = (sender: SenderInfo, raw: unknown, deps: IslandDeps): IslandReply =>
  island("task.stop", sender, raw, TaskStopRequest, deps, () => {
    deps.host.stopSpeech();
    const taskIds = deps.agent.pendingTaskIds();
    if (taskIds.length === 0) return;
    for (const taskId of taskIds) abandonTask(taskId, deps);
    deps.restartAgent("Stopped. Totum started a new conversation.");
  });

export const handleSpeechStop = (sender: SenderInfo, raw: unknown, deps: IslandDeps): IslandReply =>
  island("speech.stop", sender, raw, SpeechStopRequest, deps, () => void deps.host.stopSpeech());

/** Reads (speech.get) or saves (speech.set) "Speak replies", which host keeps. */
export async function handleSpeechSetting(
  channel: "speech.get" | "speech.set",
  sender: SenderInfo,
  raw: unknown,
  deps: UiDeps,
): Promise<SpeechReply> {
  const checked =
    channel === "speech.get"
      ? guard(channel, sender, raw, SpeechGetRequest, deps)
      : guard(channel, sender, raw, SpeechSetRequest, deps);
  if (!checked.ok) return { ok: false, code: checked.code, message: checked.message };
  const query = "on" in checked.data ? { kind: "speech.set" as const, on: checked.data.on } : { kind: "speech.get" as const };
  const outcome = await deps.host.query(query);
  if (!outcome.ok) return { ok: false, code: "host_unavailable", message: outcome.message };
  const { reply } = outcome;
  if (reply.kind !== "speech.get" && reply.kind !== "speech.set") {
    return { ok: false, code: "host_unavailable", message: "Totum's host gave an unexpected answer." };
  }
  return { ok: true, on: reply.on };
}

export function handleHotkeyStatus(
  sender: SenderInfo,
  raw: unknown,
  deps: Pick<UiDeps, "trusted" | "log"> & { status: () => { hotkey: string; registered: boolean } },
): HotkeyStatusReply {
  const checked = guard("hotkey.status", sender, raw, HotkeyStatusRequest, deps);
  if (!checked.ok) {
    return { ok: false, code: checked.code as "invalid_request" | "untrusted_sender", message: checked.message };
  }
  return { ok: true, ...deps.status() };
}

export function handleVoiceGet(
  sender: SenderInfo,
  raw: unknown,
  deps: Pick<UiDeps, "trusted" | "log"> & { status: () => VoiceStatus },
): VoiceGetReply {
  const checked = guard("voice.get", sender, raw, VoiceGetRequest, deps);
  if (!checked.ok) {
    return { ok: false, code: checked.code as "invalid_request" | "untrusted_sender", message: checked.message };
  }
  return { ok: true, status: deps.status() };
}

/** Reads the state of the speech models (models.get) fetches them (models.download) or stops that (models.cancel). */
export async function handleModels(
  channel: "models.get" | "models.download" | "models.cancel",
  sender: SenderInfo,
  raw: unknown,
  deps: UiDeps,
): Promise<ModelsReply> {
  const checked = guard(channel, sender, raw, ModelsRequest, deps);
  if (!checked.ok) {
    return { ok: false, code: checked.code as "invalid_request" | "untrusted_sender", message: checked.message };
  }
  const answer = await ask({ kind: channel }, deps);
  return answer.ok ? { ok: true, status: answer.reply.status } : { ok: false, code: "host_unavailable", message: answer.message };
}
