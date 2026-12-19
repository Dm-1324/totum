import { z } from "zod";
import { ModelRequest, ModelResult } from "../model.js";
import { MessageId, MessageText } from "./common.js";

// Model calls travel agent -> main -> host and back (ADR 0008). The agent has
// no network; host holds the provider config and does the fetch. Main stamps
// the task id, as for capability calls, and refuses calls outside a task.

// Route: agent -> main.
export const AgentModelRequest = z
  .object({ type: z.literal("model.request"), id: MessageId, request: ModelRequest })
  .strict();
export type AgentModelRequest = z.infer<typeof AgentModelRequest>;

// Route: main -> agent, answering an AgentModelRequest by its id.
export const AgentModelResult = z
  .object({ type: z.literal("model.result"), id: MessageId, result: ModelResult })
  .strict();
export type AgentModelResult = z.infer<typeof AgentModelResult>;

// Route: main -> host. Main's own id; `taskId` is the user message being answered.
export const HostModelRequest = z
  .object({
    type: z.literal("model.request"),
    id: MessageId,
    taskId: z.string().min(1).max(64),
    request: ModelRequest,
  })
  .strict();
export type HostModelRequest = z.infer<typeof HostModelRequest>;

// Route: host -> main, answering a HostModelRequest by its id.
export const HostModelResult = AgentModelResult;
export type HostModelResult = AgentModelResult;

// Route: host -> main, one-way. A reminder is due; main shows a notification.
export const ReminderDue = z
  .object({
    type: z.literal("reminder.due"),
    reminderId: z.number().int().positive(),
    text: MessageText,
    /** The app was closed when it was due; it fires late, at host start. */
    late: z.boolean(),
  })
  .strict();
export type ReminderDue = z.infer<typeof ReminderDue>;
