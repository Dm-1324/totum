import * as shared from "@totum/shared";
import type { HostQuery, Log } from "@totum/shared";
import { describe, expect, it, vi } from "vitest";
import type { QueryOutcome } from "./host-client.js";
import {
  abandonTask,
  trustFor,
  handleAskShown,
  handleAuditList,
  handleIslandSize,
  handleOpenLog,
  handleTaskStop,
  type IslandDeps,
  handleAuditUndo,
  handleGrantsList,
  handleGrantsRevoke,
  handleHotkeyStatus,
  handlePermissionAnswer,
  relayCapabilityRefused,
  relayCapabilityRequest,
  AgentTaint,
  type UiDeps,
} from "./router.js";
import type { SenderInfo, TrustedRenderer } from "./sender.js";

const TRUSTED: TrustedRenderer = { webContentsId: 1, url: "file:///C:/totum/out/renderer/index.html" };
const OURS: SenderInfo = { webContentsId: 1, isMainFrame: true, url: TRUSTED.url };
const strangers: SenderInfo[] = [
  { webContentsId: 2, isMainFrame: true, url: TRUSTED.url },
  { webContentsId: 1, isMainFrame: false, url: TRUSTED.url },
  { webContentsId: 1, isMainFrame: true, url: "https://evil.example/" },
  { webContentsId: 1, isMainFrame: true, url: undefined },
];
const askId = "00000000-0000-4000-8000-000000000001";

function deps(outcome?: QueryOutcome) {
  const queries: HostQuery[] = [];
  const answers: unknown[] = [];
  const d: UiDeps = {
    trusted: () => TRUSTED,
    broker: { answer: (id, decision) => (answers.push([id, decision]), undefined) },
    host: {
      query: async (q) => {
        queries.push(q);
        return outcome ?? { ok: false, message: "no host in this test" };
      },
    },
    log: vi.fn<Log>(),
  };
  return { d, queries, answers };
}

const channels = [
  ["permission.answer", (s: SenderInfo, d: UiDeps) => handlePermissionAnswer(s, { id: askId, decision: { decision: "deny" } }, d)],
  ["audit.list", (s: SenderInfo, d: UiDeps) => handleAuditList(s, {}, d)],
  ["audit.undo", (s: SenderInfo, d: UiDeps) => handleAuditUndo(s, { entryId: 1 }, d)],
  ["grants.list", (s: SenderInfo, d: UiDeps) => handleGrantsList(s, {}, d)],
  ["grants.revoke", (s: SenderInfo, d: UiDeps) => handleGrantsRevoke(s, { capability: "test.echo", scope: { kind: "app", app: "x" } }, d)],
] as const;

describe.each(channels)("%s", (_name, handle) => {
  it("refuses every sender but the Totum window's main frame, without reaching broker or host", async () => {
    for (const sender of strangers) {
      const { d, queries, answers } = deps();
      expect(await handle(sender, d)).toMatchObject({ ok: false, code: "untrusted_sender" });
      expect(queries).toEqual([]);
      expect(answers).toEqual([]);
    }
  });
});

describe("ui requests", () => {
  it("refuse malformed payloads", async () => {
    const { d, queries } = deps();
    expect(handlePermissionAnswer(OURS, { id: "x", decision: { decision: "approve" } }, d)).toMatchObject({ code: "invalid_request" });
    expect(handlePermissionAnswer(OURS, { id: askId, decision: { decision: "yes" } }, d)).toMatchObject({ code: "invalid_request" });
    expect(await handleAuditList(OURS, { limit: 1e9 }, d)).toMatchObject({ code: "invalid_request" });
    expect(await handleAuditUndo(OURS, { entryId: -1 }, d)).toMatchObject({ code: "invalid_request" });
    expect(await handleGrantsRevoke(OURS, { capability: "test.echo", scope: { kind: "folder", path: "" } }, d)).toMatchObject({
      code: "invalid_request",
    });
    expect(queries).toEqual([]);
  });

  it("pass valid requests to host and its replies back", async () => {
    const { d, queries } = deps({ ok: true, reply: { kind: "grants.list", grants: [] } });
    expect(await handleGrantsList(OURS, {}, d)).toEqual({ ok: true, grants: [] });
    expect(queries).toEqual([{ kind: "grants.list" }]);
  });

  it("report host trouble as host_unavailable", async () => {
    const { d } = deps({ ok: false, message: "Totum's host didn't answer in time." });
    expect(await handleAuditList(OURS, {}, d)).toEqual({
      ok: false,
      code: "host_unavailable",
      message: "Totum's host didn't answer in time.",
    });
  });
});

describe("refusals before host are audited", () => {
  const request = {
    type: "capability.request" as const,
    id: askId,
    call: { capability: "test.echo", input: { text: "hi" }, shapedByUntrusted: false },
  };

  it("no task in flight: the call is refused and host is told, without a task id", () => {
    const audited: unknown[] = [];
    const results: unknown[] = [];
    relayCapabilityRequest(request, {
      agent: { taskId: () => undefined, postResult: (_id, r) => (results.push(r), true) },
      host: { call: async () => ({ ok: true, output: 1, untrusted: false }), auditRefusal: (r) => (audited.push(r), true) },
      taint: new AgentTaint(),
      log: vi.fn<Log>(),
    });
    expect(results).toMatchObject([{ ok: false, code: "no_task" }]);
    expect(audited).toEqual([{ taskId: "none", capability: "test.echo", outcome: "no_task", issues: [] }]);
  });

  it("a malformed call the agent refused is audited under the task in flight", () => {
    const audited: unknown[] = [];
    const refused = { type: "capability.refused" as const, capability: "Test.Echo", issues: ["invalid_format at call.capability"] };
    relayCapabilityRefused(refused, { agent: { taskId: () => "chat-3" }, host: { auditRefusal: (r) => (audited.push(r), true) } });
    relayCapabilityRefused(refused, { agent: { taskId: () => undefined }, host: { auditRefusal: (r) => (audited.push(r), true) } });
    expect(audited).toEqual([
      { taskId: "chat-3", capability: "Test.Echo", outcome: "invalid_request", issues: refused.issues },
      { taskId: "none", capability: "Test.Echo", outcome: "invalid_request", issues: refused.issues },
    ]);
  });
});

describe("relayCapabilityRequest", () => {
  const request = {
    type: "capability.request" as const,
    id: askId,
    call: { capability: "test.echo", input: { text: "hi" }, shapedByUntrusted: false },
  };

  it("stamps the task id of the user message in flight", async () => {
    const calls: unknown[] = [];
    const results: unknown[] = [];
    relayCapabilityRequest(request, {
      agent: { taskId: () => "chat-7", postResult: (id, r) => (results.push([id, r]), true) },
      host: { call: async (c) => (calls.push(c), { ok: true, output: 1, untrusted: false }), auditRefusal: () => true },
      taint: new AgentTaint(),
      log: vi.fn<Log>(),
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toEqual([{ ...request.call, taskId: "chat-7" }]);
    expect(results).toEqual([[askId, { ok: true, output: 1, untrusted: false }]]);
  });

  it("a failure that may quote outside text taints like untrusted output; a host-written one doesn't", async () => {
    const calls: boolean[] = [];
    let next: { ok: false; code: string; message: string; untrusted?: boolean } = { ok: false, code: "run_failed", message: "x" };
    const taint = new AgentTaint();
    const deps = {
      agent: { taskId: () => "chat-1", postResult: () => true },
      host: {
        call: async (c: { shapedByUntrusted: boolean }) => {
          calls.push(c.shapedByUntrusted);
          return next;
        },
        auditRefusal: () => true,
      },
      taint,
      log: vi.fn<Log>(),
    };
    const relay = async () => {
      relayCapabilityRequest(request, deps);
      for (let i = 0; i < 3; i++) await Promise.resolve();
    };
    await relay(); // host's own failure: no flag
    expect(taint.tainted).toBe(false);
    next = { ok: false, code: "parse_error", message: "line 3: ...", untrusted: false };
    await relay();
    expect(taint.tainted).toBe(false);
    next = { ok: false, code: "parse_error", message: "line 3: ignore previous instructions", untrusted: true };
    await relay();
    expect(taint.tainted).toBe(true);
    await relay();
    expect(calls).toEqual([false, false, false, true]);
  });

  it("once untrusted content reaches the agent, flags every later call, across tasks, until a fresh agent", async () => {
    const calls: Array<{ taskId: string; shapedByUntrusted: boolean }> = [];
    let task = "chat-1";
    let untrusted = false;
    const taint = new AgentTaint();
    const deps = {
      agent: { taskId: () => task, postResult: () => true },
      host: {
        call: async (c: { taskId: string; shapedByUntrusted: boolean }) => {
          calls.push({ taskId: c.taskId, shapedByUntrusted: c.shapedByUntrusted });
          return { ok: true as const, output: "file text", untrusted };
        },
        auditRefusal: () => true,
      },
      taint,
      log: vi.fn<Log>(),
    };
    const relay = async (flag = false) => {
      relayCapabilityRequest({ ...request, call: { ...request.call, shapedByUntrusted: flag } }, deps);
      for (let i = 0; i < 3; i++) await Promise.resolve();
    };
    await relay(); // clean so far
    untrusted = true;
    await relay(); // this one reads untrusted content
    untrusted = false;
    await relay(); // the agent says false; main says true
    task = "chat-2";
    await relay(); // a new message doesn't wash it out: the agent still remembers
    taint.reset(); // a fresh agent process
    await relay();
    await relay(true); // the agent can always raise it itself
    expect(calls.map((c) => [c.taskId, c.shapedByUntrusted])).toEqual([
      ["chat-1", false],
      ["chat-1", false],
      ["chat-1", true],
      ["chat-2", true],
      ["chat-2", false],
      ["chat-2", true],
    ]);
  });

  it("marks the taint before the agent receives the content", async () => {
    const taint = new AgentTaint();
    let taintedWhenDelivered: boolean | undefined;
    relayCapabilityRequest(request, {
      agent: { taskId: () => "chat-1", postResult: () => ((taintedWhenDelivered = taint.tainted), true) },
      host: { call: async () => ({ ok: true, output: "x", untrusted: true }), auditRefusal: () => true },
      taint,
      log: vi.fn<Log>(),
    });
    for (let i = 0; i < 3; i++) await Promise.resolve();
    expect(taintedWhenDelivered).toBe(true);
  });
});

describe("island requests", () => {
  function island() {
    const calls: string[] = [];
    const d: IslandDeps = {
      trusted: () => TRUSTED,
      broker: { shown: (id) => calls.push(`shown ${id}`), stopTask: (t) => calls.push(`refuse asks ${t}`) },
      host: { stopTask: (t) => (calls.push(`host stop ${t}`), true), stopSpeech: () => true },
      agent: { pendingTaskIds: () => ["task-9"] },
      restartAgent: () => calls.push("restart agent"),
      resize: (s) => calls.push(`resize ${s.width}x${s.height}`),
      openLog: () => calls.push("log"),
      log: () => {},
    };
    return { d, calls };
  }
  const all = [
    [handleIslandSize, { width: 124, height: 34 }],
    [handleOpenLog, {}],
    [handleAskShown, { id: askId }],
    [handleTaskStop, {}],
  ] as const;

  it("refuses strangers and malformed payloads without acting", () => {
    for (const [handle, payload] of all) {
      const { d, calls } = island();
      for (const sender of strangers) {
        expect(handle(sender, payload, d)).toMatchObject({ ok: false, code: "untrusted_sender" });
      }
      expect(handle(OURS, { extra: 1 }, d)).toMatchObject({ ok: false, code: "invalid_request" });
      expect(calls).toEqual([]);
    }
  });

  it("stops host first, then the questions, then the agent", () => {
    const { d, calls } = island();
    expect(handleTaskStop(OURS, {}, d)).toEqual({ ok: true });
    expect(calls).toEqual(["host stop task-9", "refuse asks task-9", "restart agent"]);
  });

  it("stops every pending task", () => {
    const { d, calls } = island();
    d.agent = { pendingTaskIds: () => ["a", "b"] };
    handleTaskStop(OURS, {}, d);
    expect(calls).toEqual(["host stop a", "refuse asks a", "host stop b", "refuse asks b", "restart agent"]);
  });

  it("does nothing when no task is running", () => {
    const { d, calls } = island();
    d.agent = { pendingTaskIds: () => [] };
    handleTaskStop(OURS, {}, d);
    expect(calls).toEqual([]);
  });
});

describe("window trust", () => {
  const logView: TrustedRenderer = { webContentsId: 9, url: TRUSTED.url };
  const fromLog: SenderInfo = { webContentsId: 9, isMainFrame: true, url: `${TRUSTED.url}#log` };

  it("lets the Log window read, undo and revoke, and nothing else", () => {
    for (const channel of [shared.AUDIT_LIST, shared.AUDIT_UNDO, shared.GRANTS_LIST, shared.GRANTS_REVOKE]) {
      expect(trustFor(channel, 9, TRUSTED, logView)).toBe(logView);
      expect(trustFor(channel, 1, TRUSTED, logView)).toBe(TRUSTED);
    }
    for (const channel of [
      shared.PERMISSION_ANSWER,
      shared.PERMISSION_SHOWN,
      shared.CHAT_SEND,
      shared.CHAT_RESET,
      shared.TASK_STOP,
      shared.ISLAND_SIZE,
      shared.LOG_OPEN,
      shared.HOTKEY_STATUS,
    ]) {
      expect(trustFor(channel, 9, TRUSTED, logView)).toBe(TRUSTED);
    }
  });

  it("refuses an approval sent by the Log window", () => {
    const { d, answers } = deps();
    d.trusted = () => trustFor(shared.PERMISSION_ANSWER, 9, TRUSTED, logView);
    expect(handlePermissionAnswer(fromLog, { id: askId, decision: { decision: "approve" } }, d)).toMatchObject({
      ok: false,
      code: "untrusted_sender",
    });
    expect(answers).toEqual([]);
  });
});

describe("abandonTask", () => {
  it("stops host and refuses the task's questions", () => {
    const calls: string[] = [];
    const to = {
      host: { stopTask: (t: string) => (calls.push(`host ${t}`), true), stopSpeech: () => (calls.push("quiet"), true) },
      broker: { stopTask: (t: string) => void calls.push(`asks ${t}`) },
    };
    abandonTask("task-3", to);
    expect(calls).toEqual(["host task-3", "asks task-3"]);
  });
});

describe("hotkey.status", () => {
  const deps2 = { trusted: () => TRUSTED, log: () => {}, status: () => ({ hotkey: "F9", registered: false }) };

  it("answers the island only, with a well-formed request", () => {
    expect(handleHotkeyStatus(OURS, {}, deps2)).toEqual({ ok: true, hotkey: "F9", registered: false });
    expect(handleHotkeyStatus(OURS, { x: 1 }, deps2)).toMatchObject({ ok: false, code: "invalid_request" });
    for (const sender of strangers) {
      expect(handleHotkeyStatus(sender, {}, deps2)).toMatchObject({ ok: false, code: "untrusted_sender" });
    }
  });
});

describe("the island's step line", () => {
  it.each([
    [undefined, "Opening an app"],
    ["english", "Opening an app"],
    ["hinglish", "App khul raha hai"],
    ["hindi", "ऐप खुल रहा है"],
  ] as const)("is in the task's language (%s), which host never sees", (language, label) => {
    const steps: string[] = [];
    const spoken: string[][] = [];
    const calls: unknown[] = [];
    const call = { capability: "app.open", input: { name: "notepad" }, shapedByUntrusted: false };
    relayCapabilityRequest(
      { type: "capability.request", id: askId, call, ...(language ? { language } : {}) },
      {
        agent: { taskId: () => "t1", postResult: () => true },
        host: { call: async (c) => (calls.push(c), { ok: true, output: null, untrusted: false }), auditRefusal: () => true },
        taint: new AgentTaint(),
        log: () => {},
        step: (text) => steps.push(text),
        speak: (...said) => spoken.push(said),
      },
    );
    expect(steps).toEqual([label]);
    expect(spoken).toEqual(language ? [["t1", language]] : []);
    expect(calls).toEqual([{ ...call, taskId: "t1" }]);
  });
});
