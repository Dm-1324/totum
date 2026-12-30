// Main's side of the host conversation: capability calls and UI queries go
// out with main's own ids and are matched to replies by id; permission asks
// come in and go to the PermissionBroker. Every call and query settles.
import {
  type CapabilityCall,
  type CapabilityResult,
  describeIssues,
  type HostAuditRefusal,
  type Hold,
  type HostQuery,
  type HostQueryReply,
  HostToMain,
  type Log,
  type MainToHost,
  type ModelRequest,
  type ModelsStatus,
  type ModelResult,
  type ReminderDue,
  type ReplyLanguage,
  type PermissionAsk,
  type PermissionDecision,
} from "@totum/shared";

export interface HostClientOptions {
  /** Posts to the host process; false when it isn't running. */
  post: (message: MainToHost) => boolean;
  log: Log;
  /** Host asks the user something. */
  onAsk: (id: string, ask: PermissionAsk) => void;
  /** A reminder is due; main shows a notification. */
  onReminder?: (reminder: ReminderDue) => void;
  /** A full-screen app started or stopped; false when host goes down. */
  onFullscreen?: (active: boolean) => void;
  /** Totum started or stopped speaking; false when host goes down. */
  onSpeaking?: (active: boolean) => void;
  /** The keys held to talk or dictate; null when host goes down. */
  onHold?: (hold: Hold | null, cancelled: boolean) => void;
  /** The speech models arrived, are arriving, or couldn't. */
  onModels?: (status: ModelsStatus) => void;
  /** Host went down; its open asks are void. */
  onDown?: () => void;
  newId?: () => string;
  /** Catches a stuck host. Doesn't run while the user is answering a question (`hold`). */
  callTimeoutMs?: number;
  queryTimeoutMs?: number;
  modelTimeoutMs?: number;
}

export const CALL_TIMEOUT_MS = 10 * 60_000;
export const QUERY_TIMEOUT_MS = 5_000;
/** Above the provider's own 90 s timeout, so host normally answers first. */
export const MODEL_TIMEOUT_MS = 120_000;

export type QueryOutcome = { ok: true; reply: HostQueryReply } | { ok: false; message: string };

interface Waiting<T> {
  settle: (value: T) => void;
  fail: (message: string) => T;
  /** Undefined while held. */
  timer: ReturnType<typeof setTimeout> | undefined;
  startTimer: () => ReturnType<typeof setTimeout>;
  /** For queries: the reply must be of the same kind. */
  kind?: HostQuery["kind"];
}

const unavailable = (message: string): CapabilityResult => ({
  ok: false,
  code: "host_unavailable",
  message,
  hint: "Wait a moment and try again; tell the user if it keeps failing.",
});

const modelUnavailable = (message: string): ModelResult => ({ ok: false, code: "host_unavailable", message });

export class HostClient {
  readonly #calls = new Map<string, Waiting<CapabilityResult>>();
  readonly #models = new Map<string, Waiting<ModelResult>>();
  readonly #queries = new Map<string, Waiting<QueryOutcome>>();
  readonly #o: HostClientOptions;
  readonly #newId: () => string;
  #holds = 0;
  #downReason: string | undefined = "Totum's host is starting. Try again in a moment.";

  constructor(options: HostClientOptions) {
    this.#o = options;
    this.#newId = options.newId ?? (() => crypto.randomUUID());
  }

  get pendingCount(): number {
    return this.#calls.size + this.#queries.size + this.#models.size;
  }

  markUp(): void {
    this.#downReason = undefined;
  }

  /** Host is gone: settle everything waiting, refuse new work, void open asks. */
  markDown(reason: string): void {
    this.#downReason = reason;
    for (const [id, waiting] of [...this.#calls]) this.#finish(this.#calls, id, waiting.fail(reason));
    for (const [id, waiting] of [...this.#queries]) this.#finish(this.#queries, id, waiting.fail(reason));
    for (const [id, waiting] of [...this.#models]) this.#finish(this.#models, id, waiting.fail(reason));
    this.#o.onFullscreen?.(false);
    this.#o.onSpeaking?.(false);
    this.#o.onHold?.(null, true);
    this.#o.onDown?.();
  }

  /** Runs a call in host. Never rejects. */
  call(call: CapabilityCall): Promise<CapabilityResult> {
    if (this.#downReason !== undefined) return Promise.resolve(unavailable(this.#downReason));
    const id = this.#newId();
    return this.#wait(this.#calls, id, this.#o.callTimeoutMs ?? CALL_TIMEOUT_MS, unavailable, undefined, () =>
      this.#o.post({ type: "capability.request", id, origin: "agent", call }),
    );
  }

  /**
   * Stops call timeouts while a question is open: host is waiting on the user, not
   * stuck. Calls get their full timeout again once the last hold is released.
   */
  hold(): () => void {
    if (this.#holds++ === 0) {
      for (const waiting of this.#calls.values()) {
        clearTimeout(waiting.timer);
        waiting.timer = undefined;
      }
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--this.#holds === 0) for (const waiting of this.#calls.values()) waiting.timer ??= waiting.startTimer();
    };
  }

  /** Asks host's model provider, for the task `taskId`. Never rejects. */
  model(taskId: string, request: ModelRequest): Promise<ModelResult> {
    if (this.#downReason !== undefined) return Promise.resolve(modelUnavailable(this.#downReason));
    const id = this.#newId();
    return this.#wait(this.#models, id, this.#o.modelTimeoutMs ?? MODEL_TIMEOUT_MS, modelUnavailable, undefined, () =>
      this.#o.post({ type: "model.request", id, taskId, request }),
    );
  }

  /** Has host audit a call that was refused before it got there. False when host isn't running. */
  auditRefusal(refusal: Omit<HostAuditRefusal, "type">): boolean {
    return this.#o.post({ type: "audit.refusal", ...refusal });
  }

  /** Tells host the user stopped this task. False when host isn't running. */
  stopTask(taskId: string): boolean {
    return this.#o.post({ type: "task.stop", taskId });
  }

  /** Totum's final reply; host says it aloud if the user switched that on. */
  say(text: string, language: ReplyLanguage): boolean {
    return this.#o.post({ type: "speech.say", text, language });
  }

  stopSpeech(): boolean {
    return this.#o.post({ type: "speech.stop" });
  }

  /** Asks host for the UI. Never rejects. */
  query(query: HostQuery): Promise<QueryOutcome> {
    const fail = (message: string): QueryOutcome => ({ ok: false, message });
    if (this.#downReason !== undefined) return Promise.resolve(fail(this.#downReason));
    const id = this.#newId();
    return this.#wait(this.#queries, id, this.#o.queryTimeoutMs ?? QUERY_TIMEOUT_MS, fail, query.kind, () =>
      this.#o.post({ type: "host.query", id, origin: "ui", query }),
    );
  }

  /** Passes the user's answer to host. False when host isn't running. */
  answer(id: string, decision: PermissionDecision): boolean {
    return this.#o.post({ type: "permission.answer", id, decision });
  }

  receive(raw: unknown): void {
    const { log } = this.#o;
    const parsed = HostToMain.safeParse(raw);
    if (!parsed.success) {
      log("warn", "main: dropped invalid message from host", { issues: describeIssues(parsed.error) });
      return;
    }
    const message = parsed.data;
    switch (message.type) {
      case "host.ready":
        log("info", "main: host ready");
        return;
      case "permission.ask":
        this.#o.onAsk(message.id, message.ask);
        return;
      case "capability.result": {
        const waiting = this.#calls.get(message.id);
        if (!waiting) return log("warn", "main: dropped host result with unknown or settled id", { id: message.id });
        this.#finish(this.#calls, message.id, message.result);
        return;
      }
      case "model.result": {
        if (!this.#models.has(message.id)) return log("warn", "main: dropped model result with unknown or settled id", { id: message.id });
        this.#finish(this.#models, message.id, message.result);
        return;
      }
      case "fullscreen.changed":
        this.#o.onFullscreen?.(message.active);
        return;
      case "speech.changed":
        this.#o.onSpeaking?.(message.active);
        return;
      case "hold.changed":
        this.#o.onHold?.(message.hold, message.cancelled === true);
        return;
      case "models.changed":
        this.#o.onModels?.(message.status);
        return;
      case "reminder.due":
        if (this.#o.onReminder) this.#o.onReminder(message);
        else log("warn", "main: dropped reminder.due; nothing shows reminders", { reminderId: message.reminderId });
        return;
      case "host.reply": {
        const waiting = this.#queries.get(message.id);
        if (!waiting) return log("warn", "main: dropped host reply with unknown or settled id", { id: message.id });
        if (waiting.kind !== message.reply.kind) {
          log("warn", "main: host replied with the wrong kind", { expected: waiting.kind, got: message.reply.kind });
          this.#finish(this.#queries, message.id, waiting.fail("Totum's host gave an unexpected answer."));
          return;
        }
        this.#finish(this.#queries, message.id, { ok: true, reply: message.reply });
        return;
      }
    }
  }

  #wait<T>(
    map: Map<string, Waiting<T>>,
    id: string,
    timeoutMs: number,
    fail: (message: string) => T,
    kind: HostQuery["kind"] | undefined,
    post: () => boolean,
  ): Promise<T> {
    return new Promise<T>((settle) => {
      const startTimer = () =>
        setTimeout(() => {
          this.#o.log("warn", "main: host request timed out", { id, timeoutMs });
          this.#finish(map, id, fail("Totum's host didn't answer in time."));
        }, timeoutMs);
      const held = this.#holds > 0 && (map as unknown) === this.#calls;
      const waiting: Waiting<T> = { settle, fail, startTimer, timer: held ? undefined : startTimer() };
      if (kind !== undefined) waiting.kind = kind;
      map.set(id, waiting);
      if (!post()) this.#finish(map, id, fail("Totum's host isn't running. Try again in a moment."));
    });
  }

  #finish<T>(map: Map<string, Waiting<T>>, id: string, value: T): void {
    const waiting = map.get(id);
    if (!waiting) return;
    clearTimeout(waiting.timer);
    map.delete(id);
    waiting.settle(value);
  }
}
