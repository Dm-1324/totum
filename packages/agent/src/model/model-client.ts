// The agent's model adapter (ADR 0008). It has no network: requests go to main
// over the agent's port, main stamps the task id, host calls the provider.
import {
  AgentModelRequest,
  type AgentModelResult,
  type AgentToMain,
  describeIssues,
  type Log,
  type ModelRequest,
  type ModelResult,
} from "@totum/shared";

export interface ModelClientOptions {
  post: (message: AgentToMain) => void;
  log: Log;
  newId?: (() => string) | undefined;
}

export class ModelClient {
  readonly #pending = new Map<string, (result: ModelResult) => void>();
  readonly #o: ModelClientOptions;
  readonly #newId: () => string;

  constructor(options: ModelClientOptions) {
    this.#o = options;
    this.#newId = options.newId ?? (() => crypto.randomUUID());
  }

  /** Resolves with host's result, or a local failure if the request is out of shape. Never rejects. */
  complete(request: ModelRequest): Promise<ModelResult> {
    const parsed = AgentModelRequest.safeParse({ type: "model.request", id: this.#newId(), request });
    if (!parsed.success) {
      this.#o.log("warn", "agent: model request out of shape", { issues: describeIssues(parsed.error) });
      return Promise.resolve({ ok: false, code: "model_bad_request", message: "Totum built a model request it can't send." });
    }
    const message = parsed.data;
    return new Promise((resolve) => {
      this.#pending.set(message.id, resolve);
      this.#o.post(message);
    });
  }

  receive(message: AgentModelResult): void {
    const resolve = this.#pending.get(message.id);
    if (!resolve) {
      this.#o.log("warn", "agent: dropped a model result with an unknown id", { id: message.id });
      return;
    }
    this.#pending.delete(message.id);
    resolve(message.result);
  }

  get pendingCount(): number {
    return this.#pending.size;
  }
}
