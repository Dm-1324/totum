import type { ModelRequest } from "@totum/shared";
import { describe, expect, it } from "vitest";
import {
  type Fetch,
  modelConfigFromEnv,
  OpenAiCompatibleProvider,
  parseCompletion,
  stripThinking,
  unconfiguredProvider,
} from "./openai-compatible.js";

const config = { baseUrl: "http://localhost:11434/v1", model: "llama3.2:3b" };
const request: ModelRequest = {
  messages: [
    { role: "system", content: "You are Totum." },
    { role: "user", content: "battery kitna hai" },
    { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "system_status", arguments: "{}" }] },
    { role: "tool", toolCallId: "c1", content: '{"batteryPercent":80}' },
  ],
  tools: [{ name: "system_status", description: "Battery, CPU, RAM.", parameters: { type: "object", properties: {} } }],
};

const completion = (message: Record<string, unknown>, usage = { prompt_tokens: 147, completion_tokens: 13 }) => ({
  choices: [{ index: 0, message: { role: "assistant", ...message } }],
  usage,
});

function fakeFetch(respond: () => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch: Fetch = async (url, init) => {
    calls.push({ url, init });
    return respond();
  };
  return { fetch, calls, body: (n = 0) => JSON.parse(String(calls[n]!.init.body)) as Record<string, unknown> };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("modelConfigFromEnv", () => {
  it("reads base URL, model and optional key, trimming a trailing slash", () => {
    expect(
      modelConfigFromEnv({ TOTUM_MODEL_BASE_URL: "http://localhost:11434/v1/", TOTUM_MODEL: "llama3.2:3b" }),
    ).toEqual({ baseUrl: "http://localhost:11434/v1", model: "llama3.2:3b", key: undefined });
    expect(modelConfigFromEnv({ TOTUM_MODEL_BASE_URL: "https://x.ai/v1", TOTUM_MODEL: "m", TOTUM_MODEL_KEY: "k" })?.key).toBe("k");
  });

  it("is undefined without a model, without a URL, or with a non-http URL", () => {
    expect(modelConfigFromEnv({ TOTUM_MODEL_BASE_URL: "http://localhost:11434/v1" })).toBeUndefined();
    expect(modelConfigFromEnv({ TOTUM_MODEL: "m" })).toBeUndefined();
    expect(modelConfigFromEnv({ TOTUM_MODEL_BASE_URL: "file:///C:/x", TOTUM_MODEL: "m" })).toBeUndefined();
    expect(modelConfigFromEnv({ TOTUM_MODEL_BASE_URL: "not a url", TOTUM_MODEL: "m" })).toBeUndefined();
  });
});

describe("OpenAiCompatibleProvider", () => {
  it("posts OpenAI-shaped messages and tools with thinking off and keep_alive", async () => {
    const f = fakeFetch(() => json(completion({ content: "80%." })));
    const provider = new OpenAiCompatibleProvider(config, { fetch: f.fetch });
    await provider.complete(request);
    expect(f.calls[0]!.url).toBe("http://localhost:11434/v1/chat/completions");
    const body = f.body();
    expect(body).toMatchObject({ model: "llama3.2:3b", stream: false, reasoning_effort: "none", keep_alive: "30m" });
    expect(body["messages"]).toEqual([
      { role: "system", content: "You are Totum." },
      { role: "user", content: "battery kitna hai" },
      {
        role: "assistant",
        content: null,
        tool_calls: [{ id: "c1", type: "function", function: { name: "system_status", arguments: "{}" } }],
      },
      { role: "tool", tool_call_id: "c1", content: '{"batteryPercent":80}' },
    ]);
    expect(body["tools"]).toEqual([
      {
        type: "function",
        function: { name: "system_status", description: "Battery, CPU, RAM.", parameters: { type: "object", properties: {} } },
      },
    ]);
  });

  it("sends the key as a bearer token only when there is one", async () => {
    const f = fakeFetch(() => json(completion({ content: "ok" })));
    await new OpenAiCompatibleProvider(config, { fetch: f.fetch }).complete(request);
    await new OpenAiCompatibleProvider({ ...config, key: "sk-1" }, { fetch: f.fetch }).complete(request);
    expect(f.calls[0]!.init.headers).not.toHaveProperty("authorization");
    expect(f.calls[1]!.init.headers).toMatchObject({ authorization: "Bearer sk-1" });
  });

  it("returns text, tool calls and token usage", async () => {
    const f = fakeFetch(() =>
      json(
        completion({
          content: "",
          tool_calls: [{ id: "call_1", type: "function", function: { name: "system_status", arguments: "{}" } }],
        }),
      ),
    );
    const result = await new OpenAiCompatibleProvider(config, { fetch: f.fetch }).complete(request);
    expect(result).toEqual({
      ok: true,
      reply: {
        text: "",
        toolCalls: [{ id: "call_1", name: "system_status", arguments: "{}" }],
        usage: { promptTokens: 147, completionTokens: 13 },
      },
    });
  });

  it("maps HTTP errors, unreachable servers, timeouts and bad JSON to clear codes", async () => {
    const http = new OpenAiCompatibleProvider(config, { fetch: fakeFetch(() => json({ error: "model not found" }, 404)).fetch });
    expect(await http.complete(request)).toMatchObject({ ok: false, code: "model_error", message: expect.stringContaining("404") });

    const down = new OpenAiCompatibleProvider(config, {
      fetch: () => Promise.reject(new TypeError("fetch failed")),
    });
    expect(await down.complete(request)).toMatchObject({ ok: false, code: "model_unreachable" });

    const slow = new OpenAiCompatibleProvider(config, {
      timeoutMs: 10,
      fetch: (_url, init) =>
        new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
    });
    expect(await slow.complete(request)).toMatchObject({ ok: false, code: "model_timeout" });

    const garbage = new OpenAiCompatibleProvider(config, { fetch: fakeFetch(() => new Response("<html>")).fetch });
    expect(await garbage.complete(request)).toMatchObject({ ok: false, code: "model_bad_reply" });
  });

  it("never puts the key in an error message", async () => {
    const provider = new OpenAiCompatibleProvider({ ...config, key: "sk-secret" }, { fetch: fakeFetch(() => json({}, 401)).fetch });
    expect(JSON.stringify(await provider.complete(request))).not.toContain("sk-secret");
  });

  it("warms up with a one-token request", async () => {
    const f = fakeFetch(() => json(completion({ content: "h" })));
    expect(await new OpenAiCompatibleProvider(config, { fetch: f.fetch }).warmUp()).toMatchObject({ ok: true });
    expect(f.body()).toMatchObject({ max_tokens: 1, keep_alive: "30m" });
  });

  it("labels itself by host and model, never the key", () => {
    expect(new OpenAiCompatibleProvider({ ...config, key: "sk" }).label).toEqual({ host: "localhost:11434", model: "llama3.2:3b" });
  });
});

describe("parseCompletion", () => {
  it("strips a think block from the reply", () => {
    expect(parseCompletion(completion({ content: "<think>user wants battery</think>\n80%." }))).toMatchObject({ text: "80%." });
  });

  it("accepts arguments sent as an object and fills a missing call id", () => {
    const reply = parseCompletion(completion({ tool_calls: [{ function: { name: "app_open", arguments: { name: "notepad" } } }] }));
    expect(reply).toMatchObject({ toolCalls: [{ id: "call_0", name: "app_open", arguments: '{"name":"notepad"}' }] });
  });

  it("treats missing usage as zero and rejects a reply without choices", () => {
    expect(parseCompletion({ choices: [{ message: { content: "hi" } }] })).toMatchObject({ usage: { promptTokens: 0, completionTokens: 0 } });
    expect(typeof parseCompletion({})).toBe("string");
    expect(typeof parseCompletion(completion({ tool_calls: [{ nope: 1 }] }))).toBe("string");
  });
});

describe("stripThinking", () => {
  it("removes closed and unclosed think blocks", () => {
    expect(stripThinking("<think>a</think>b")).toBe("b");
    expect(stripThinking("<think>still thinking")).toBe("");
    expect(stripThinking("no thinking")).toBe("no thinking");
  });
});

describe("unconfiguredProvider", () => {
  it("tells the user which env vars to set", async () => {
    expect(await unconfiguredProvider.complete(request)).toMatchObject({
      ok: false,
      code: "model_not_configured",
      message: expect.stringContaining("TOTUM_MODEL_BASE_URL"),
    });
  });
});
