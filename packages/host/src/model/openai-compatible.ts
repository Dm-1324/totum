// The one model provider (ADR 0008): OpenAI-compatible chat completions over
// plain fetch. Used with NVIDIA NIM; other OpenAI-compatible endpoints work by
// changing env only. Non-streaming. Never rejects: failures are a ModelResult.
import {
  MAX_TEXT_LENGTH,
  type ModelMessage,
  ModelReply,
  type ModelProvider,
  type ModelRequest,
  type ModelResult,
  type ModelToolCall,
} from "@totum/shared";

export interface ModelConfig {
  /** e.g. https://integrate.api.nvidia.com/v1 (no trailing /chat/completions). */
  baseUrl: string;
  model: string;
  /** Optional: a local server needs none. Never logged or audited. */
  key?: string | undefined;
}

export const MODEL_ENV = {
  baseUrl: "TOTUM_MODEL_BASE_URL",
  key: "TOTUM_MODEL_KEY",
  model: "TOTUM_MODEL",
} as const;

/** Reads the provider config from env. Undefined when base URL or model is missing or the URL is bad. */
export function modelConfigFromEnv(env: Record<string, string | undefined>): ModelConfig | undefined {
  const baseUrl = env[MODEL_ENV.baseUrl]?.trim();
  const model = env[MODEL_ENV.model]?.trim();
  if (!baseUrl || !model) return undefined;
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  } catch {
    return undefined;
  }
  const key = env[MODEL_ENV.key]?.trim();
  return { baseUrl: baseUrl.replace(/\/+$/, ""), model, key: key || undefined };
}

/**
 * Host's one read of its model config. The key then leaves `env`, so nothing else
 * in the process can find it there (a worker's process.report shows the real one).
 */
export function takeModelConfig(env: Record<string, string | undefined>): ModelConfig | undefined {
  const config = modelConfigFromEnv(env);
  delete env[MODEL_ENV.key];
  return config;
}

/** For the whole call, a rate-limit wait and retry included. Main gives up at 120 s. */
export const MODEL_TIMEOUT_MS = 90_000;
/** Wait before the one retry after HTTP 429 when the provider doesn't say how long. */
export const RATE_LIMIT_WAIT_MS = 10_000;
/** Longest wait before that retry, whatever the provider asks for. */
export const MAX_RATE_LIMIT_WAIT_MS = 30_000;

/**
 * Local servers (Ollama) only: thinking off, model kept in memory. Remote
 * providers never get these: NIM answers HTTP 400 to `keep_alive`.
 */
const LOCAL_FIELDS = { reasoning_effort: "none", keep_alive: "30m" };
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** NVIDIA NIM only: thinking off. With it on, tasks took 19-55 s and some steps were claimed but never run (ADR 0008). */
const NIM_FIELDS = { chat_template_kwargs: { enable_thinking: false } };
const NIM_HOST = "integrate.api.nvidia.com";

/** How long to wait after a 429: Retry-After in seconds if sent, within the cap. */
export function rateLimitWait(retryAfter: string | null): number {
  const seconds = retryAfter?.trim() ? Number(retryAfter) : NaN;
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1000, MAX_RATE_LIMIT_WAIT_MS) : RATE_LIMIT_WAIT_MS;
}

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

/** Removes <think> reasoning: closed blocks, one with only its closing tag, and one cut off before closing. */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^[\s\S]*<\/think>/i, "") // the opening tag was in the provider's template
    .replace(/<think>[\s\S]*$/i, "")
    .trim();
}

function toWireMessage(message: ModelMessage): Record<string, unknown> {
  switch (message.role) {
    case "system":
    case "user":
      return { role: message.role, content: message.content };
    case "assistant":
      return message.toolCalls.length === 0
        ? { role: "assistant", content: message.content }
        : {
            role: "assistant",
            content: message.content || null,
            tool_calls: message.toolCalls.map((call) => ({
              id: call.id,
              type: "function",
              function: { name: call.name, arguments: call.arguments },
            })),
          };
    case "tool":
      return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Turns a provider's JSON into a ModelReply, or a reason it can't. */
export function parseCompletion(body: unknown): ModelReply | string {
  if (!isRecord(body) || !Array.isArray(body["choices"]) || !isRecord(body["choices"][0])) return "no choices";
  const message = body["choices"][0]["message"];
  if (!isRecord(message)) return "no message";
  // Only `content` and `tool_calls` are read: reasoning sent on its own (`reasoning_content`) is dropped here.
  const content = typeof message["content"] === "string" ? stripThinking(message["content"]) : "";
  const rawCalls = Array.isArray(message["tool_calls"]) ? message["tool_calls"] : [];
  const toolCalls: ModelToolCall[] = [];
  for (const [index, raw] of rawCalls.slice(0, 10).entries()) {
    const fn = isRecord(raw) && isRecord(raw["function"]) ? raw["function"] : undefined;
    if (!fn) return "tool call without a function";
    const rawArgs = fn["arguments"];
    // Reasoning can only sit in front of the JSON; a <think> inside it is the user's own text.
    const args = typeof rawArgs === "string" && !rawArgs.trimStart().startsWith("{") ? stripThinking(rawArgs) : rawArgs;
    toolCalls.push({
      id: isRecord(raw) && typeof raw["id"] === "string" && raw["id"] ? clip(raw["id"], 100) : `call_${index}`,
      name: typeof fn["name"] === "string" ? clip(fn["name"], 200) : "",
      // Some providers send an object; the agent parses a string either way.
      arguments: clip(typeof args === "string" ? args : JSON.stringify(args ?? {}), MAX_TEXT_LENGTH),
    });
  }
  // Cut off while reasoning: an empty reply would read as "Done." to the user.
  if (!content && toolCalls.length === 0 && body["choices"][0]["finish_reason"] === "length") return "cut off before an answer";
  const usage = isRecord(body["usage"]) ? body["usage"] : {};
  const count = (value: unknown) => (typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : 0);
  const reply = ModelReply.safeParse({
    text: clip(content, MAX_TEXT_LENGTH),
    toolCalls,
    usage: { promptTokens: count(usage["prompt_tokens"]), completionTokens: count(usage["completion_tokens"]) },
  });
  return reply.success ? reply.data : "reply out of shape";
}

export class OpenAiCompatibleProvider implements ModelProvider {
  readonly #config: ModelConfig;
  readonly #fetch: Fetch;
  readonly #timeoutMs: number;
  readonly #wait: (ms: number) => Promise<void>;

  constructor(config: ModelConfig, options: { fetch?: Fetch; timeoutMs?: number; wait?: (ms: number) => Promise<void> } = {}) {
    this.#config = config;
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#timeoutMs = options.timeoutMs ?? MODEL_TIMEOUT_MS;
    this.#wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  }

  /** The model runs on this machine, so it needs loading. */
  get isLocal(): boolean {
    return LOCAL_HOSTS.has(new URL(this.#config.baseUrl).hostname);
  }

  /** Fields only this provider understands; others may refuse the request over them. */
  #extraFields(): Record<string, unknown> {
    if (this.isLocal) return LOCAL_FIELDS;
    return new URL(this.#config.baseUrl).hostname === NIM_HOST ? NIM_FIELDS : {};
  }

  /** The provider host and model, for the audit log. Never the key. */
  get label(): { host: string; model: string } {
    return { host: new URL(this.#config.baseUrl).host, model: this.#config.model };
  }

  complete(request: ModelRequest): Promise<ModelResult> {
    const body: Record<string, unknown> = {
      messages: request.messages.map(toWireMessage),
    };
    if (request.tools.length > 0) {
      body["tools"] = request.tools.map((tool) => ({
        type: "function",
        function: { name: tool.name, description: tool.description, parameters: tool.parameters },
      }));
    }
    return this.#post(body);
  }

  /** Loads a local model into memory. Undefined for a remote one: nothing to load, and it would cost a request. */
  async warmUp(): Promise<ModelResult | undefined> {
    if (!this.isLocal) return undefined;
    return this.#post({ messages: [{ role: "user", content: "hi" }], max_tokens: 1 });
  }

  async #post(fields: Record<string, unknown>): Promise<ModelResult> {
    const { baseUrl, model, key } = this.#config;
    const where = this.label.host;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (key) headers["authorization"] = `Bearer ${key}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    const send = () =>
      this.#fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({ model, stream: false, ...this.#extraFields(), ...fields }),
        signal: controller.signal,
      });
    try {
      let response = await send();
      if (response.status === 429) {
        await response.body?.cancel();
        // The deadline also ends the wait; the retry then fails at once as a timeout.
        const deadline = new Promise<void>((resolve) => controller.signal.addEventListener("abort", () => resolve(), { once: true }));
        await Promise.race([this.#wait(rateLimitWait(response.headers.get("retry-after"))), deadline]);
        response = await send();
      }
      if (response.status === 429) {
        return fail(
          "model_rate_limited",
          `The model at ${where} is getting too many requests right now. Totum waited and tried again. Wait a minute, then ask again.`,
        );
      }
      if (!response.ok) {
        const text = await response.text().catch(() => "");
        return fail(
          "model_error",
          `The model at ${where} answered with HTTP ${response.status}${text ? `: ${clip(text.replace(/\s+/g, " "), 200)}` : "."}`,
        );
      }
      const parsed = parseCompletion(await response.json());
      if (typeof parsed === "string") return fail("model_bad_reply", `The model at ${where} sent a reply Totum can't read (${parsed}).`);
      return { ok: true, reply: parsed };
    } catch (error) {
      if (controller.signal.aborted) {
        return fail("model_timeout", `The model at ${where} didn't answer within ${Math.round(this.#timeoutMs / 1000)} seconds.`);
      }
      if (error instanceof SyntaxError) return fail("model_bad_reply", `The model at ${where} sent a reply that isn't JSON.`);
      return fail("model_unreachable", `Couldn't reach the model at ${where}. Is it running?`);
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Used when env has no model: every call says how to set one up. */
export const unconfiguredProvider: ModelProvider = {
  complete: () =>
    Promise.resolve(
      fail(
        "model_not_configured",
        `No model is set up. Set ${MODEL_ENV.baseUrl} and ${MODEL_ENV.model} (and ${MODEL_ENV.key} if the provider needs one), then restart Totum.`,
      ),
    ),
};

function fail(code: string, message: string): ModelResult {
  return { ok: false, code, message };
}
