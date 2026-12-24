import type { ModelRequest } from "@totum/shared";
import { describe, expect, it } from "vitest";
import {
  type Fetch,
  modelConfigFromEnv,
  OpenAiCompatibleProvider,
  parseCompletion,
  rateLimitWait,
  stripThinking,
  takeModelConfig,
  unconfiguredProvider,
} from "./openai-compatible.js";

const config = { baseUrl: "http://localhost:11434/v1", model: "llama3.2:3b" };
const remote = { baseUrl: "https://integrate.api.nvidia.com/v1", model: "nvidia/nemotron", key: "k" };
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

  it("takes the key out of host's environment, configured or not", () => {
    const env = { TOTUM_MODEL_BASE_URL: "https://x.ai/v1", TOTUM_MODEL: "m", TOTUM_MODEL_KEY: "k", PATH: "x" };
    expect(takeModelConfig(env)?.key).toBe("k");
    expect(env).toEqual({ TOTUM_MODEL_BASE_URL: "https://x.ai/v1", TOTUM_MODEL: "m", PATH: "x" });
    const partial = { TOTUM_MODEL_KEY: "k" };
    expect(takeModelConfig(partial)).toBeUndefined();
    expect(partial).toEqual({});
  });
});

describe("OpenAiCompatibleProvider", () => {
  it("posts OpenAI-shaped messages and tools (local: thinking off, keep_alive)", async () => {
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

  it("sends a remote provider no local-only fields and no warm-up", async () => {
    const f = fakeFetch(() => json(completion({ content: "ok" })));
    const provider = new OpenAiCompatibleProvider(remote, { fetch: f.fetch });
    expect(await provider.warmUp()).toBeUndefined();
    expect(f.calls).toHaveLength(0);
    await provider.complete(request);
    // NIM answers HTTP 400 to fields it doesn't know; this one turns its reasoning off.
    expect(Object.keys(f.body()).sort()).toEqual(["chat_template_kwargs", "messages", "model", "stream", "tools"]);
    expect(f.body()["chat_template_kwargs"]).toEqual({ enable_thinking: false });
    await new OpenAiCompatibleProvider({ ...remote, baseUrl: "https://other.example/v1" }, { fetch: f.fetch }).complete(request);
    expect(Object.keys(f.body(1)).sort()).toEqual(["messages", "model", "stream", "tools"]);
  });

  it("waits and retries once after HTTP 429", async () => {
    const replies = [new Response("slow down", { status: 429, headers: { "retry-after": "7" } }), json(completion({ content: "80%." }))];
    const f = fakeFetch(() => replies.shift()!);
    const waits: number[] = [];
    const provider = new OpenAiCompatibleProvider(remote, { fetch: f.fetch, wait: async (ms) => void waits.push(ms) });
    expect(await provider.complete(request)).toMatchObject({ ok: true, reply: { text: "80%." } });
    expect(waits).toEqual([7_000]);
    expect(f.body(1)).toEqual(f.body(0));
  });

  it("tells the user after a second 429 and doesn't try a third time", async () => {
    const f = fakeFetch(() => new Response("", { status: 429 }));
    const provider = new OpenAiCompatibleProvider(remote, { fetch: f.fetch, wait: async () => {} });
    expect(await provider.complete(request)).toMatchObject({
      ok: false,
      code: "model_rate_limited",
      message: expect.stringContaining("Wait a minute"),
    });
    expect(f.calls).toHaveLength(2);
  });

  it("keeps the wait for a retry inside the call's own timeout", async () => {
    let calls = 0;
    const provider = new OpenAiCompatibleProvider(remote, {
      timeoutMs: 20,
      wait: () => new Promise(() => {}),
      fetch: async (_url, init) => {
        calls++;
        init.signal?.throwIfAborted();
        return new Response("", { status: 429 });
      },
    });
    expect(await provider.complete(request)).toMatchObject({ ok: false, code: "model_timeout" });
    expect(calls).toBe(2);
  });

  it("labels itself by host and model, never the key", () => {
    expect(new OpenAiCompatibleProvider({ ...config, key: "sk" }).label).toEqual({ host: "localhost:11434", model: "llama3.2:3b" });
  });
});

describe("parseCompletion", () => {
  it("strips a think block from the reply", () => {
    expect(parseCompletion(completion({ content: "<think>user wants battery</think>\n80%." }))).toMatchObject({ text: "80%." });
  });

  it("drops reasoning sent beside the reply or a tool call", () => {
    const tool_calls = [{ id: "c", function: { name: "system_status", arguments: "{}" } }];
    const reply = parseCompletion(completion({ content: null, reasoning_content: "SECRET plan", reasoning: "SECRET", tool_calls }));
    expect(reply).toMatchObject({ text: "", toolCalls: [{ name: "system_status", arguments: "{}" }] });
    expect(JSON.stringify(reply)).not.toContain("SECRET");
  });

  it("strips reasoning in front of tool arguments but keeps the user's own text", () => {
    const args = (text: string) => completion({ tool_calls: [{ id: "c", function: { name: "reminder_set", arguments: text } }] });
    expect(parseCompletion(args('<think>2 min</think>{"inMinutes":2}'))).toMatchObject({ toolCalls: [{ arguments: '{"inMinutes":2}' }] });
    const own = '{"text":"<think>x</think>"}';
    expect(parseCompletion(args(own))).toMatchObject({ toolCalls: [{ arguments: own }] });
  });

  it("rejects a reply cut off while still reasoning, so it can't read as done", () => {
    const choice = { finish_reason: "length", message: { content: null, reasoning_content: "User asks" } };
    expect(parseCompletion({ choices: [choice] })).toBe("cut off before an answer");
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

  it("removes a block with only its closing tag, and a late unclosed one", () => {
    expect(stripThinking("user wants battery</think>\n80%.")).toBe("80%.");
    expect(stripThinking("80%. <think>should I add")).toBe("80%.");
  });
});

describe("rateLimitWait", () => {
  it("follows Retry-After up to 30 s, else waits 10 s", () => {
    expect(rateLimitWait("3")).toBe(3_000);
    expect(rateLimitWait("600")).toBe(30_000);
    for (const unusable of [null, "", "soon", "-1"]) expect(rateLimitWait(unusable)).toBe(10_000);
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
