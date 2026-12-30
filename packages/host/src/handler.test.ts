import type { ModelStore } from "./models/store.js";
import type { Speaker } from "./speaker.js";
import { HostToMain, type HostToMain as HostToMainT, type ModelResult } from "@totum/shared";
import { describe, expect, it, vi } from "vitest";
import { NOTES_APP } from "./capabilities/test-capabilities.js";
import { makeEngine, settle } from "./engine.fixture.js";
import { HostHandler, readyMessage, toWire } from "./handler.js";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

let modelResult: ModelResult = { ok: true, reply: { text: "hi", toolCalls: [], usage: { promptTokens: 12, completionTokens: 3 } } };

function setup() {
  const f = makeEngine();
  const posted: HostToMainT[] = [];
  let next = 100;
  const handler = new HostHandler({
    engine: f.engine,
    model: { provider: { complete: async () => modelResult }, label: { host: "localhost:11434", model: "llama3.2:3b" } },
    grants: f.grants,
    audit: f.audit,
    log: (level, message) => f.logs.push({ level, message }),
    post: (m) => posted.push(m),
    newId: () => id(next++),
  });
  return { ...f, handler, posted };
}

const request = (n: number, capability: string, input: unknown, taskId = "task-1") => ({
  type: "capability.request",
  id: id(n),
  origin: "agent",
  call: { taskId, capability, input, shapedByUntrusted: false },
});

describe("host handler", () => {
  it("announces readiness with a valid host.ready", () => {
    expect(HostToMain.parse(readyMessage())).toEqual({ type: "host.ready" });
  });

  it("rejects and logs invalid messages without answering", () => {
    const { handler, posted, logs } = setup();
    for (const bad of [
      null,
      { type: "fs.read", path: "C:\\" },
      { ...request(1, "test.echo", { text: "hi" }), origin: "ui" }, // only the agent makes calls
      { type: "host.query", id: id(2), origin: "agent", query: { kind: "audit.list" } }, // only the UI queries
    ]) {
      handler.handle(bad);
    }
    expect(posted).toEqual([]);
    expect(logs.filter((l) => l.message.includes("rejected invalid message"))).toHaveLength(4);
  });

  it("round-trips a call through a permission ask and answers with the result", async () => {
    const { handler, posted } = setup();
    handler.handle(request(1, "test.echo", { text: "hi" }));
    await settle();
    const ask = posted[0];
    expect(ask).toMatchObject({ type: "permission.ask", id: id(100), ask: { kind: "grant", capability: "test.echo" } });
    expect(HostToMain.safeParse(ask).success).toBe(true);

    handler.handle({ type: "permission.answer", id: id(100), decision: { decision: "allow", lifetime: "session" } });
    await settle();
    expect(posted[1]).toEqual({
      type: "capability.result",
      id: id(1),
      result: { ok: true, output: { text: "hi" }, untrusted: true },
    });
    expect(handler.openAsks).toBe(0);
  });

  it("ignores answers to asks it never sent, or already settled", async () => {
    const { handler, posted, logs } = setup();
    handler.handle({ type: "permission.answer", id: id(999), decision: { decision: "approve" } });
    handler.handle(request(1, "test.echo", { text: "hi" }));
    await settle();
    handler.handle({ type: "permission.answer", id: id(100), decision: { decision: "deny" } });
    handler.handle({ type: "permission.answer", id: id(100), decision: { decision: "allow", lifetime: "always" } });
    await settle();
    expect(posted[1]).toMatchObject({ type: "capability.result", result: { ok: false, code: "not_granted" } });
    expect(logs.filter((l) => l.message.includes("unknown or finished ask"))).toHaveLength(2);
  });

  it("keeps an unanswered ask open, however long it takes", async () => {
    vi.useFakeTimers();
    try {
      const { handler, posted } = setup();
      handler.handle(request(1, "test.echo", { text: "hi" }));
      await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
      expect(posted).toHaveLength(1);
      expect(handler.openAsks).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("answers audit, undo and grant queries", async () => {
    const { handler, posted, grants, db } = setup();
    grants.add({ capability: "test.note", scope: NOTES_APP, lifetime: "always" });
    handler.handle(request(1, "test.note", { text: "milk" }));
    await settle();
    const entryId = (posted[0] as { result: { ok: boolean } }).result.ok ? 1 : -1;

    const query = (n: number, q: unknown) => handler.handle({ type: "host.query", id: id(n), origin: "ui", query: q });
    query(2, { kind: "audit.list" });
    query(3, { kind: "grants.list" });
    await settle();
    expect(posted[1]).toMatchObject({ type: "host.reply", id: id(2), reply: { kind: "audit.list", entries: [{ id: entryId }] } });
    expect(posted[2]).toMatchObject({ reply: { kind: "grants.list", grants: [{ capability: "test.note" }] } });

    query(4, { kind: "audit.undo", entryId });
    await settle();
    expect(posted[3]).toMatchObject({ reply: { kind: "audit.undo", result: { ok: true } } });
    expect(db.prepare("select count(*) as n from test_notes").get()?.["n"]).toBe(0);

    query(5, { kind: "grants.revoke", capability: "test.note", scope: NOTES_APP });
    await settle();
    expect(posted[4]).toMatchObject({ reply: { kind: "grants.revoke" } });
    expect(grants.list()).toEqual([]);

    for (const message of posted) expect(HostToMain.safeParse(message).success).toBe(true);
  });
});

describe("host handler: refusals from before host", () => {
  it("audits a refused call and stores no input from the caller", async () => {
    const { handler, posted, audit } = setup();
    handler.handle({ type: "audit.refusal", taskId: "none", capability: "test.echo", outcome: "no_task", issues: [] });
    handler.handle({
      type: "audit.refusal",
      taskId: "task-1",
      capability: "Test.Echo",
      outcome: "invalid_request",
      issues: ["invalid_format at call.capability"],
    });
    handler.handle({ type: "audit.refusal", taskId: "x", capability: "a", outcome: "granted", issues: [] }); // not a refusal code
    await settle();
    expect(posted).toEqual([]);
    const rows = audit.list();
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ capability: "test.echo", outcome: "no_task", approver: "none", taskId: "none" });
    expect(rows[0]).toMatchObject({ capability: "Test.Echo", outcome: "invalid_request", taskId: "task-1" });
    expect(JSON.stringify(rows[0]?.input)).toContain("invalid_format");
  });
});

describe("toWire", () => {
  it("keeps the untrusted flag on failures, so main can taint", () => {
    expect(toWire({ ok: false, code: "parse_error", message: "m", untrusted: true })).toMatchObject({ untrusted: true });
    expect(toWire({ ok: false, code: "nope", message: "m", untrusted: false })).toMatchObject({ untrusted: false });
    expect(toWire({ ok: false, code: "nope", message: "m" })).not.toHaveProperty("untrusted");
  });

  it("fixes codes and texts the wire schema would reject", () => {
    expect(toWire({ ok: false, code: "Bad Code", message: "" })).toEqual({
      ok: false,
      code: "invalid_code",
      message: "The capability failed without saying why.",
    });
    const long = toWire({ ok: false, code: "x", message: "m".repeat(20_000), hint: "h".repeat(20_000) });
    expect(HostToMain.safeParse({ type: "capability.result", id: id(1), result: long }).success).toBe(true);
  });
});

describe("host handler: model calls", () => {
  const modelRequest = (n: number) => ({
    type: "model.request",
    id: id(n),
    taskId: "task-9",
    request: { messages: [{ role: "user", content: "battery kitna hai" }], tools: [] },
  });

  it("answers a model.request by id and audits tokens, never the messages", async () => {
    modelResult = { ok: true, reply: { text: "80%", toolCalls: [], usage: { promptTokens: 12, completionTokens: 3 } } };
    const { handler, posted, audit } = setup();
    handler.handle(modelRequest(1));
    await settle();
    expect(posted).toEqual([{ type: "model.result", id: id(1), result: modelResult }]);
    const [entry] = audit.list(10);
    expect(entry).toMatchObject({
      taskId: "task-9",
      capability: "model.complete",
      outcome: "ok",
      scope: { kind: "account", account: "localhost:11434" },
    });
    expect(JSON.parse(entry!.input)).toEqual({ model: "llama3.2:3b", messages: 1, tools: 0, toolCalls: 0, promptTokens: 12, completionTokens: 3 });
    expect(entry!.input).not.toContain("battery");
  });

  it("audits a failed model call with its code", async () => {
    modelResult = { ok: false, code: "model_unreachable", message: "Couldn't reach the model." };
    const { handler, posted, audit } = setup();
    handler.handle(modelRequest(2));
    await settle();
    expect(posted[0]).toMatchObject({ type: "model.result", result: { ok: false, code: "model_unreachable" } });
    expect(audit.list(10)[0]).toMatchObject({ capability: "model.complete", outcome: "model_unreachable" });
  });

  it("rejects a model.request without a task id", () => {
    const { handler, posted } = setup();
    const { taskId: _taskId, ...noTask } = modelRequest(3);
    handler.handle(noTask);
    expect(posted).toEqual([]);
  });
});

describe("host handler: stop", () => {
  it("runs nothing more for a stopped task, even with a grant", async () => {
    const { handler, posted, grants, db } = setup();
    grants.add({ capability: "test.note", scope: NOTES_APP, lifetime: "session" });
    handler.handle({ type: "task.stop", taskId: "task-1" });
    handler.handle(request(1, "test.note", { text: "late" }));
    await settle();
    expect(posted).toMatchObject([{ type: "capability.result", result: { ok: false, code: "stopped" } }]);
    expect(db.prepare("select count(*) as n from test_notes").get()?.["n"]).toBe(0);
    handler.handle(request(2, "test.note", { text: "next task" }, "task-2"));
    await settle();
    expect(posted[1]).toMatchObject({ result: { ok: true } });
  });

  it("asks nothing and calls no model once stopped", async () => {
    const { handler, posted } = setup();
    handler.handle({ type: "task.stop", taskId: "task-1" });
    handler.handle(request(1, "test.danger", {}));
    handler.handle({ type: "model.request", id: id(2), taskId: "task-1", request: { messages: [{ role: "user", content: "x" }], tools: [] } });
    await settle();
    expect(posted.filter((m) => m.type === "permission.ask")).toEqual([]);
    expect(posted.map((m) => ("result" in m && !m.result.ok ? m.result.code : "?"))).toEqual(["stopped", "stopped"]);
  });

  it("does not run a call approved after the stop", async () => {
    const { handler, posted, grants, db } = setup();
    db.prepare("insert into test_notes (text) values ('keep')").run();
    grants.add({ capability: "test.danger", scope: NOTES_APP, lifetime: "session" });
    handler.handle(request(1, "test.danger", {}));
    await settle();
    const ask = posted.find((m) => m.type === "permission.ask")!;
    handler.handle({ type: "task.stop", taskId: "task-1" });
    handler.handle({ type: "permission.answer", id: (ask as { id: string }).id, decision: { decision: "approve" } });
    await settle();
    expect(posted.at(-1)).toMatchObject({ result: { ok: false, code: "stopped" } });
    expect(db.prepare("select count(*) as n from test_notes").get()?.["n"]).toBe(1);
  });
});

describe("host handler: speech", () => {
  it("passes replies and Stop to the speaker, and serves the setting", async () => {
    const calls: string[] = [];
    let on = false;
    const speaker = {
      get on() {
        return on;
      },
      set: (value: boolean) => void (on = value),
      say: (text: string, language: string) => void calls.push(`${language} ${text}`),
      stop: () => void calls.push("stop"),
    } as unknown as Speaker;
    const posted: HostToMain[] = [];
    const f = makeEngine();
    const handler = new HostHandler({ engine: f.engine, grants: f.grants, audit: f.audit, log: () => {}, speaker, post: (m) => posted.push(m) });
    handler.handle({ type: "speech.say", text: "Hello", language: "english" });
    handler.handle({ type: "speech.stop" });
    handler.handle({ type: "speech.say", text: "Hello", language: "klingon" });
    handler.handle({ type: "host.query", id: id(1), origin: "ui", query: { kind: "speech.set", on: true } });
    handler.handle({ type: "host.query", id: id(2), origin: "ui", query: { kind: "speech.get" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(["english Hello", "stop"]);
    expect(posted).toMatchObject([{ reply: { kind: "speech.set", on: true } }, { reply: { kind: "speech.get", on: true } }]);
  });
});

describe("host handler: speech models", () => {
  it("reading the state downloads nothing; asking for the download starts it", async () => {
    const status = { state: "missing", doneBytes: 0, totalBytes: 10, dir: "D:\\Totum\\models" };
    const download = vi.fn(async () => {});
    const cancel = vi.fn();
    const models = { status, download, cancel } as unknown as ModelStore;
    const posted: HostToMain[] = [];
    const f = makeEngine();
    const handler = new HostHandler({ engine: f.engine, grants: f.grants, audit: f.audit, log: () => {}, models, post: (m) => posted.push(m) });
    handler.handle({ type: "host.query", id: id(1), origin: "ui", query: { kind: "models.get" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(download).not.toHaveBeenCalled();
    handler.handle({ type: "host.query", id: id(2), origin: "agent", query: { kind: "models.download" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(download).not.toHaveBeenCalled();
    handler.handle({ type: "host.query", id: id(3), origin: "ui", query: { kind: "models.download" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(download).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
    handler.handle({ type: "host.query", id: id(4), origin: "ui", query: { kind: "models.cancel" } });
    await new Promise((r) => setTimeout(r, 0));
    expect(cancel).toHaveBeenCalledOnce();
    expect(posted.map((m) => (m as { reply: unknown }).reply)).toEqual(["models.get", "models.download", "models.cancel"].map((kind) => ({ kind, status })));
  });
});
