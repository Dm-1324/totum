import { type ReplyLanguage,
  type AgentCapabilityRefused,
  type AgentCapabilityRequest,
  type AgentModelRequest,
  AgentToMain,
  type CapabilityResult,
  describeIssues,
  type ChatErrorCode,
  type Log,
  type MainToAgent,
  type ModelResult,
} from "@totum/shared";

export type AgentErrorCode = Extract<ChatErrorCode, "agent_timeout" | "agent_unavailable">;

/** A request to the agent that failed; `message` is fit to show the user. */
export class AgentRequestError extends Error {
  constructor(
    readonly code: AgentErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AgentRequestError";
  }
}

export interface AgentClientOptions {
  /** Posts to the agent process; false when it isn't running. */
  post: (message: MainToAgent) => boolean;
  log: Log;
  timeoutMs?: number;
  newId?: () => string;
  /** The agent asked for a capability; main relays it to host (router.ts). */
  onCapabilityRequest?: (message: AgentCapabilityRequest) => void;
  /** The agent refused to send a malformed call; main has it audited. */
  onCapabilityRefused?: (message: AgentCapabilityRefused) => void;
  /**
   * A request timed out. The agent may still be running that task; main restarts
   * it so a stale run can't act under the next message's task id.
   */
  onTimeout?: () => void;
  /**
   * A request is over, however it ended (reply, timeout, agent gone). Nothing
   * of that task may run or be approved after this.
   */
  onSettled?: (taskId: string) => void;
  /** The agent asked the model something; main relays it to host (router.ts). */
  onModelRequest?: (message: AgentModelRequest) => void;
}

export interface TaskReply {
  text: string;
  /** Some or all of what was asked didn't happen. */
  failed: boolean;
  language?: ReplyLanguage;
}

interface Pending {
  resolve: (reply: TaskReply) => void;
  reject: (error: AgentRequestError) => void;
  /** Undefined while held (a permission ask is open). */
  timer: ReturnType<typeof setTimeout> | undefined;
}

/** Model calls and approvals hold this; it covers the agent itself and capability runs between them. */
export const DEFAULT_TIMEOUT_MS = 30_000;

/** How many answered ids to remember, so a late or repeated reply is logged as such. */
const SETTLED_MEMORY = 256;

/**
 * Main's side of the agent conversation. Every request gets a fresh id and a
 * timeout; a reply is delivered only to the pending request with its id.
 * Every request settles: with the reply, a timeout, or the agent going down.
 */
export class AgentClient {
  readonly #pending = new Map<string, Pending>();
  readonly #settled = new Set<string>();
  readonly #post: AgentClientOptions["post"];
  readonly #log: Log;
  readonly #timeoutMs: number;
  readonly #newId: () => string;
  readonly #onCapabilityRequest: AgentClientOptions["onCapabilityRequest"];
  readonly #onCapabilityRefused: AgentClientOptions["onCapabilityRefused"];
  readonly #onModelRequest: AgentClientOptions["onModelRequest"];
  readonly #onTimeout: AgentClientOptions["onTimeout"];
  readonly #onSettled: AgentClientOptions["onSettled"];
  #downReason: string | undefined = "The agent is starting. Try again in a moment.";
  #holds = 0;

  constructor(options: AgentClientOptions) {
    this.#post = options.post;
    this.#log = options.log;
    this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#newId = options.newId ?? (() => crypto.randomUUID());
    this.#onCapabilityRequest = options.onCapabilityRequest;
    this.#onCapabilityRefused = options.onCapabilityRefused;
    this.#onModelRequest = options.onModelRequest;
    this.#onTimeout = options.onTimeout;
    this.#onSettled = options.onSettled;
  }

  /**
   * The task a capability call belongs to: the id of the one user message the
   * agent is answering. Undefined when there is none (or, defensively, more
   * than one), so the agent can't act unless the user asked for something.
   */
  taskId(): string | undefined {
    if (this.#pending.size !== 1) return undefined;
    return this.#pending.keys().next().value;
  }

  /** Every task still being answered; Stop ends all of them. */
  pendingTaskIds(): string[] {
    return [...this.#pending.keys()];
  }

  /**
   * Stops request timeouts while the user is answering a permission ask; the
   * agent is waiting on the user, not hung. Each pending request gets its full
   * timeout again once the last hold is released. Returns the release function.
   */
  hold(): () => void {
    if (this.#holds++ === 0) {
      for (const pending of this.#pending.values()) {
        clearTimeout(pending.timer);
        pending.timer = undefined;
      }
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.#holds === 0) {
        for (const [id, pending] of this.#pending) pending.timer ??= this.#startTimer(id, pending);
      }
    };
  }

  /** Answers the agent's capability.request. False when the agent isn't running. */
  postResult(id: string, result: CapabilityResult): boolean {
    return this.#post({ type: "capability.result", id, result });
  }

  /** Answers the agent's model.request. False when the agent isn't running. */
  postModelResult(id: string, result: ModelResult): boolean {
    return this.#post({ type: "model.result", id, result });
  }

  get pendingCount(): number {
    return this.#pending.size;
  }

  /** The agent process is running and can take requests. */
  markUp(): void {
    this.#downReason = undefined;
  }

  /** The agent process is gone: fail everything waiting, refuse new requests. */
  markDown(reason: string): void {
    this.#downReason = reason;
    for (const [id, pending] of [...this.#pending]) {
      this.#settle(id);
      pending.reject(new AgentRequestError("agent_unavailable", reason));
    }
  }

  send(text: string): Promise<string> {
    return this.sendTask(text).then((reply) => reply.text);
  }

  /** `send`, with whether the task got done. */
  sendTask(text: string): Promise<TaskReply> {
    if (this.#downReason !== undefined) {
      return Promise.reject(new AgentRequestError("agent_unavailable", this.#downReason));
    }

    const id = this.#newId();
    return new Promise<TaskReply>((resolve, reject) => {
      const pending: Pending = { resolve, reject, timer: undefined };
      if (this.#holds === 0) pending.timer = this.#startTimer(id, pending);
      this.#pending.set(id, pending);

      if (!this.#post({ type: "agent.message", id, text })) {
        this.#settle(id);
        reject(new AgentRequestError("agent_unavailable", "The agent isn't running. Try again in a moment."));
      }
    });
  }

  #startTimer(id: string, pending: Pending): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      this.#settle(id);
      this.#log("warn", "main: agent request timed out", { id, timeoutMs: this.#timeoutMs });
      const seconds = Math.round(this.#timeoutMs / 1000);
      pending.reject(new AgentRequestError("agent_timeout", `The agent didn't answer within ${seconds} seconds.`));
      this.#onTimeout?.();
    }, this.#timeoutMs);
  }

  /** A message arrived from the agent process. */
  receive(raw: unknown): void {
    const parsed = AgentToMain.safeParse(raw);
    if (!parsed.success) {
      this.#log("warn", "main: dropped invalid message from agent", {
        issues: describeIssues(parsed.error),
      });
      return;
    }

    if (parsed.data.type === "capability.request") {
      if (this.#onCapabilityRequest) this.#onCapabilityRequest(parsed.data);
      else this.#log("warn", "main: dropped capability.request; nothing relays them", { id: parsed.data.id });
      return;
    }

    if (parsed.data.type === "capability.refused") {
      this.#onCapabilityRefused?.(parsed.data);
      return;
    }
    if (parsed.data.type === "model.request") {
      if (this.#onModelRequest) this.#onModelRequest(parsed.data);
      else this.#log("warn", "main: dropped model.request; nothing relays them", { id: parsed.data.id });
      return;
    }

    const reply = parsed.data;
    const pending = this.#pending.get(reply.id);
    if (!pending) {
      const why = this.#settled.has(reply.id) ? "already answered or timed out" : "unknown";
      this.#log("warn", `main: dropped agent reply with ${why} id`, { id: reply.id });
      return;
    }
    this.#settle(reply.id);
    pending.resolve({ text: reply.text, failed: reply.failed === true, ...(reply.language ? { language: reply.language } : {}) });
  }

  #settle(id: string): void {
    const pending = this.#pending.get(id);
    if (pending) clearTimeout(pending.timer);
    if (this.#pending.delete(id)) this.#onSettled?.(id);
    this.#settled.add(id);
    if (this.#settled.size > SETTLED_MEMORY) {
      const oldest = this.#settled.values().next().value;
      if (oldest !== undefined) this.#settled.delete(oldest);
    }
  }
}
