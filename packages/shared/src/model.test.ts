import { describe, expect, it } from "vitest";
import {
  AgentModelRequest,
  AgentToMain,
  ChatResetReply,
  ChatResetRequest,
  fromToolName,
  HostModelRequest,
  HostToMain,
  MainToAgent,
  MainToHost,
  ModelReply,
  ModelRequest,
  ReminderDue,
  toToolName,
} from "./index.js";

const id = "3f1c2a9e-7b4d-4e2a-9c1f-5a6b7c8d9e0f";
const request: ModelRequest = {
  messages: [
    { role: "system", content: "You are Totum." },
    { role: "user", content: "battery kitna hai" },
    { role: "assistant", content: "", toolCalls: [{ id: "c1", name: "system_status", arguments: "{}" }] },
    { role: "tool", toolCallId: "c1", content: '{"battery":80}' },
  ],
  tools: [{ name: "system_status", description: "Battery, CPU, RAM.", parameters: { type: "object", properties: {} } }],
};
const reply: ModelReply = { text: "80%.", toolCalls: [], usage: { promptTokens: 10, completionTokens: 2 } };

describe("model schemas", () => {
  it("round-trips a request and a reply through the agent and host unions", () => {
    expect(AgentToMain.parse({ type: "model.request", id, request })).toEqual({ type: "model.request", id, request });
    expect(MainToAgent.parse({ type: "model.result", id, result: { ok: true, reply } })).toMatchObject({ type: "model.result" });
    expect(MainToHost.parse({ type: "model.request", id, taskId: id, request })).toMatchObject({ taskId: id });
    expect(HostToMain.parse({ type: "model.result", id, result: { ok: false, code: "model_timeout", message: "Slow." } })).toBeTruthy();
  });

  it("rejects a request the agent stamps with its own task id", () => {
    expect(AgentModelRequest.safeParse({ type: "model.request", id, request, taskId: id }).success).toBe(false);
  });

  it("requires a task id from main", () => {
    expect(HostModelRequest.safeParse({ type: "model.request", id, request }).success).toBe(false);
  });

  it("rejects a tool name with a dot and an empty message list", () => {
    const badTool = { ...request, tools: [{ ...request.tools[0]!, name: "system.status" }] };
    expect(ModelRequest.safeParse(badTool).success).toBe(false);
    expect(ModelRequest.safeParse({ ...request, messages: [] }).success).toBe(false);
  });

  it("rejects unknown fields and an empty user message", () => {
    expect(ModelReply.safeParse({ ...reply, extra: 1 }).success).toBe(false);
    expect(ModelRequest.safeParse({ ...request, messages: [{ role: "user", content: "" }] }).success).toBe(false);
  });

  it("validates reminder.due and chat.reset", () => {
    expect(ReminderDue.safeParse({ type: "reminder.due", reminderId: 1, text: "Timer", late: false }).success).toBe(true);
    expect(ReminderDue.safeParse({ type: "reminder.due", reminderId: 0, text: "Timer", late: false }).success).toBe(false);
    expect(ChatResetRequest.safeParse({}).success).toBe(true);
    expect(ChatResetRequest.safeParse({ x: 1 }).success).toBe(false);
    expect(ChatResetReply.safeParse({ ok: true }).success).toBe(true);
  });
});

describe("tool names", () => {
  it("maps capability ids to tool names and back", () => {
    expect(toToolName("app.open")).toBe("app_open");
    expect(fromToolName("app_open")).toBe("app.open");
    expect(fromToolName(toToolName("media.control"))).toBe("media.control");
  });
});
