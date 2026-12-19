import type { HostAuditRefusal, Log, ModelRequest, ModelResult } from "@totum/shared";
import { describe, expect, it, vi } from "vitest";
import { handleChatReset } from "./chat.js";
import { MAX_MODEL_CALLS_PER_TASK, ModelBudget, relayModelRequest } from "./router.js";
import type { SenderInfo, TrustedRenderer } from "./sender.js";

const id = "00000000-0000-4000-8000-000000000001";
const request: ModelRequest = { messages: [{ role: "user", content: "battery kitna hai" }], tools: [] };
const ok: ModelResult = { ok: true, reply: { text: "80%", toolCalls: [], usage: { promptTokens: 1, completionTokens: 1 } } };
const settle = () => new Promise((r) => setTimeout(r, 0));

function setup({ taskId }: { taskId: string | undefined } = { taskId: "task-1" }) {
  const results: Array<[string, ModelResult]> = [];
  const refusals: Array<Omit<HostAuditRefusal, "type">> = [];
  const sent: Array<[string, ModelRequest]> = [];
  const released = vi.fn();
  let answer: (r: ModelResult) => void = () => {};
  const deps = {
    agent: {
      taskId: () => taskId,
      postModelResult: (rid: string, r: ModelResult) => (results.push([rid, r]), true),
      hold: vi.fn(() => released),
    },
    host: {
      model: (t: string, r: ModelRequest) => {
        sent.push([t, r]);
        return new Promise<ModelResult>((resolve) => (answer = resolve));
      },
      auditRefusal: (r: Omit<HostAuditRefusal, "type">) => (refusals.push(r), true),
    },
    budget: new ModelBudget(),
    log: vi.fn<Log>(),
  };
  const relay = () => relayModelRequest({ type: "model.request", id, request }, deps);
  return { deps, results, refusals, sent, released, relay, answer: (r: ModelResult) => answer(r) };
}

describe("relayModelRequest", () => {
  it("stamps the task id, holds the agent's timeout while the model works, and relays the result", async () => {
    const s = setup();
    s.relay();
    expect(s.sent).toEqual([["task-1", request]]);
    expect(s.deps.agent.hold).toHaveBeenCalledOnce();
    expect(s.released).not.toHaveBeenCalled();
    s.answer(ok);
    await settle();
    expect(s.released).toHaveBeenCalledOnce();
    expect(s.results).toEqual([[id, ok]]);
  });

  it("refuses and audits a model call outside a user request", () => {
    const s = setup({ taskId: undefined });
    s.relay();
    expect(s.sent).toEqual([]);
    expect(s.results[0]![1]).toMatchObject({ ok: false, code: "no_task" });
    expect(s.refusals).toEqual([{ taskId: "none", capability: "model.complete", outcome: "no_task", issues: [] }]);
  });

  it(`refuses and audits the call after ${MAX_MODEL_CALLS_PER_TASK} in one task`, () => {
    const s = setup();
    for (let i = 0; i < MAX_MODEL_CALLS_PER_TASK; i++) s.relay();
    expect(s.sent).toHaveLength(MAX_MODEL_CALLS_PER_TASK);
    s.relay();
    expect(s.sent).toHaveLength(MAX_MODEL_CALLS_PER_TASK);
    expect(s.results.at(-1)![1]).toMatchObject({ ok: false, code: "model_call_limit" });
    expect(s.refusals).toEqual([{ taskId: "task-1", capability: "model.complete", outcome: "model_call_limit", issues: [] }]);
  });
});

describe("ModelBudget", () => {
  it("counts each task separately", () => {
    const budget = new ModelBudget();
    for (let i = 0; i < MAX_MODEL_CALLS_PER_TASK; i++) expect(budget.take("a")).toBe(true);
    expect(budget.take("a")).toBe(false);
    expect(budget.take("b")).toBe(true);
  });
});

describe("handleChatReset", () => {
  const TRUSTED: TrustedRenderer = { webContentsId: 1, url: "file:///C:/totum/out/renderer/index.html" };
  const OURS: SenderInfo = { webContentsId: 1, isMainFrame: true, url: TRUSTED.url };

  it("restarts the agent for our window", async () => {
    const restartAgent = vi.fn(async () => true);
    expect(await handleChatReset(OURS, {}, { restartAgent, log: vi.fn<Log>(), trusted: () => TRUSTED })).toEqual({ ok: true });
    expect(restartAgent).toHaveBeenCalledOnce();
  });

  it("refuses another sender and a malformed request without restarting", async () => {
    const restartAgent = vi.fn(async () => true);
    const d = { restartAgent, log: vi.fn<Log>(), trusted: () => TRUSTED };
    expect(await handleChatReset({ ...OURS, webContentsId: 2 }, {}, d)).toMatchObject({ ok: false, code: "untrusted_sender" });
    expect(await handleChatReset(OURS, { all: true }, d)).toMatchObject({ ok: false, code: "invalid_request" });
    expect(restartAgent).not.toHaveBeenCalled();
  });
});
