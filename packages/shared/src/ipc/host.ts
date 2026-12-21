import { z } from "zod";
import {
  HostAuditRefusal,
  HostCapabilityRequest,
  HostCapabilityResult,
  HostQueryMessage,
  HostQueryReplyMessage,
  PermissionAnswerMessage,
  PermissionAskMessage,
} from "./capability.js";
import { HostModelRequest, HostModelResult, ReminderDue } from "./model.js";

// Route: main <-> host over the utility process port.

export const HostReady = z.object({ type: z.literal("host.ready") }).strict();
export type HostReady = z.infer<typeof HostReady>;

// Route: main -> host. The user pressed Stop: nothing more runs for this task.
export const HostTaskStop = z.object({ type: z.literal("task.stop"), taskId: z.string().min(1).max(64) }).strict();
export type HostTaskStop = z.infer<typeof HostTaskStop>;

// Route: host -> main, one-way. A full-screen app started or stopped.
export const FullscreenChanged = z.object({ type: z.literal("fullscreen.changed"), active: z.boolean() }).strict();
export type FullscreenChanged = z.infer<typeof FullscreenChanged>;

/** Everything the host may send main. */
export const HostToMain = z.discriminatedUnion("type", [
  HostReady,
  HostCapabilityResult,
  PermissionAskMessage,
  HostQueryReplyMessage,
  HostModelResult,
  ReminderDue,
  FullscreenChanged,
]);
export type HostToMain = z.infer<typeof HostToMain>;

/** Everything main may send the host. */
export const MainToHost = z.discriminatedUnion("type", [
  HostCapabilityRequest,
  HostAuditRefusal,
  PermissionAnswerMessage,
  HostQueryMessage,
  HostModelRequest,
  HostTaskStop,
]);
export type MainToHost = z.infer<typeof MainToHost>;
