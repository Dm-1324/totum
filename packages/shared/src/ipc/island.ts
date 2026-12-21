import { z } from "zod";
import { MessageId, MessageText } from "./common.js";

// Route: main <-> ui through the preload bridge. Channel names in constants.ts.

// main -> ui events.
/** What the running task is doing now, in fixed words (capabilityLabel). */
export const IslandStep = z.object({ label: z.string().min(1).max(80) }).strict();
export type IslandStep = z.infer<typeof IslandStep>;
/** Where the eyes should look, in their own small offsets; 0,0 when the cursor is far. */
export const IslandLook = z.object({ x: z.number().min(-3).max(3), y: z.number().min(-2).max(3) }).strict();
export type IslandLook = z.infer<typeof IslandLook>;
/** The hotkey or tray asked for the open view. */
export const IslandOpenEvent = z.object({}).strict();

// ui -> main requests.
/** The size the pill is about to be, so main can size the window around it. */
export const IslandSizeRequest = z
  .object({ width: z.number().int().min(1).max(800), height: z.number().int().min(1).max(1000) })
  .strict();
export type IslandSize = z.infer<typeof IslandSizeRequest>;
export const OpenLogRequest = z.object({}).strict();
export const TaskStopRequest = z.object({}).strict();
/** This question is on screen now: main's too-soon guard counts from here if that is later. */
export const AskShownRequest = z.object({ id: MessageId }).strict();

export const IslandReply = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true) }).strict(),
  z.object({ ok: z.literal(false), code: z.enum(["invalid_request", "untrusted_sender"]), message: MessageText }).strict(),
]);
export type IslandReply = z.infer<typeof IslandReply>;

export const HotkeyStatusRequest = z.object({}).strict();
export const HotkeyStatusReply = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), hotkey: z.string().min(1).max(64), registered: z.boolean() }).strict(),
  z.object({ ok: z.literal(false), code: z.enum(["invalid_request", "untrusted_sender"]), message: MessageText }).strict(),
]);
export type HotkeyStatusReply = z.infer<typeof HotkeyStatusReply>;
