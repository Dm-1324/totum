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
import { REPLY_LANGUAGES } from "../capabilities/labels.js";
import { MessageText } from "./common.js";
import { HoldChanged, ModelsChanged } from "./voice.js";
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

// Route: main -> host, one-way. Totum's final reply to a chat message: host says it
// aloud if "Speak replies" is on. And: be quiet now.
export const HostSpeechSay = z
  .object({ type: z.literal("speech.say"), text: MessageText, language: z.enum(REPLY_LANGUAGES) })
  .strict();
export const HostSpeechStop = z.object({ type: z.literal("speech.stop") }).strict();

// Route: host -> main, one-way. Totum started or stopped speaking.
export const SpeechChanged = z.object({ type: z.literal("speech.changed"), active: z.boolean() }).strict();

/** Everything the host may send main. */
export const HostToMain = z.discriminatedUnion("type", [
  HostReady,
  HostCapabilityResult,
  PermissionAskMessage,
  HostQueryReplyMessage,
  HostModelResult,
  ReminderDue,
  FullscreenChanged,
  SpeechChanged,
  HoldChanged,
  ModelsChanged,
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
  HostSpeechSay,
  HostSpeechStop,
]);
export type MainToHost = z.infer<typeof MainToHost>;
