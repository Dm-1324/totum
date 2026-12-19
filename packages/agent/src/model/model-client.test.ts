import { type AgentToMain, type Log, MAX_TEXT_LENGTH, PRODUCTION_CAPABILITY_SPECS } from "@totum/shared";
import { describe, expect, it, vi } from "vitest";
import { estimateTokens } from "../loop.js";
import { systemPrompt } from "../prompt.js";
import { toolDefs } from "../tools.js";
import { ModelClient } from "./model-client.js";

const id = "00000000-0000-4000-8000-000000000001";
const reply = { text: "hi", toolCalls: [], usage: { promptTokens: 1, completionTokens: 1 } };

function setup() {
  const posted: AgentToMain[] = [];
  const log = vi.fn<Log>();
  const client = new ModelClient({ post: (m) => posted.push(m), log, newId: () => id });
  return { client, posted, log };
}

describe("ModelClient", () => {
  it("posts a model.request (no task id, no network) and resolves with the matching result", async () => {
    const { client, posted } = setup();
    const done = client.complete({ messages: [{ role: "user", content: "hi" }], tools: [] });
    expect(posted).toEqual([{ type: "model.request", id, request: { messages: [{ role: "user", content: "hi" }], tools: [] } }]);
    client.receive({ type: "model.result", id, result: { ok: true, reply } });
    expect(await done).toEqual({ ok: true, reply });
    expect(client.pendingCount).toBe(0);
  });

  it("refuses a request out of shape without posting", async () => {
    const { client, posted } = setup();
    const result = await client.complete({ messages: [{ role: "user", content: "x".repeat(MAX_TEXT_LENGTH + 1) }], tools: [] });
    expect(result).toMatchObject({ ok: false, code: "model_bad_request" });
    expect(posted).toEqual([]);
  });

  it("drops a result nobody asked for", () => {
    const { client, log } = setup();
    client.receive({ type: "model.result", id, result: { ok: true, reply } });
    expect(log).toHaveBeenCalledWith("warn", "agent: dropped a model result with an unknown id", { id });
  });
});

describe("the shipped prompt", () => {
  it("keeps system prompt + every production tool well under a 4096-token context", () => {
    const fixed = estimateTokens(systemPrompt(new Date())) + estimateTokens(JSON.stringify(toolDefs(PRODUCTION_CAPABILITY_SPECS)));
    expect(fixed).toBeLessThan(1500);
  });
});
