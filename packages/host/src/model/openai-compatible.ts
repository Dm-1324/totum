// The one model provider (ADR 0008): OpenAI-compatible chat completions over
// plain fetch. Works with Ollama, NVIDIA NIM and Gemini's OpenAI endpoint by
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
  /** e.g. http://localhost:11434/v1 (no trailing /chat/completions). */
  baseUrl: string;
  model: string;
  /** Optional: Ollama needs none. Never logged or audited. */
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

/** Cold load from a USB drive takes ~30 s; leave room for a long first answer. */
export const MODEL_TIMEOUT_MS = 90_000;
/** Ollama: keep the model in memory between tasks. */
export const KEEP_ALIVE = "30m";

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + "…" : text);

/** Removes reasoning a thinking model wrote despite thinking being off. */
export function stripThinking(text: string): string {
  return text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^\s*<think>[\s\S]*$/i, "") // unclosed: everything after it is thinking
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
  const content = typeof message["content"] === "string" ? stripThinking(message["content"]) : "";
  const rawCalls = Array.isArray(message["tool_calls"]) ? message["tool_calls"] : [];
  const toolCalls: ModelToolCall[] = [];
  for (const [index, raw] of rawCalls.slice(0, 10).entries()) {
    const fn = isRecord(raw) && isRecord(raw["function"]) ? raw["function"] : undefined;
    if (!fn) return "tool call without a function";
    const args = fn["arguments"];
    toolCalls.push({
      id: isRecord(raw) && typeof raw["id"] === "string" && raw["id"] ? clip(raw["id"], 100) : `call_${index}`,
      name: typeof fn["name"] === "string" ? clip(fn["name"], 200) : "",
      // Some providers send an object; the agent parses a string either way.
      arguments: clip(typeof args === "string" ? args : JSON.stringify(args ?? {}), MAX_TEXT_LENGTH),
    });
  }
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

  constructor(config: ModelConfig, options: { fetch?: Fetch; timeoutMs?: number } = {}) {
    this.#config = config;
    this.#fetch = options.fetch ?? ((url, init) => fetch(url, init));
    this.#timeoutMs = options.timeoutMs ?? MODEL_TIMEOUT_MS;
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

  /** Loads the model into memory so the user's first request doesn't pay the cold start. */
  async warmUp(): Promise<ModelResult> {
    return this.#post({ messages: [{ role: "user", content: "hi" }], max_tokens: 1 });
  }

  async #post(fields: Record<string, unknown>): Promise<ModelResult> {
    const { baseUrl, model, key } = this.#config;
    const where = this.label.host;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (key) headers["authorization"] = `Bearer ${key}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    try {
      const response = await this.#fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers,
        // Thinking off and keep the model loaded (Ollama); other providers ignore these.
        body: JSON.stringify({ model, stream: false, reasoning_effort: "none", keep_alive: KEEP_ALIVE, ...fields }),
        signal: controller.signal,
      });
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
