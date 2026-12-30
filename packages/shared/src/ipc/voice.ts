import { z } from "zod";
import { MessageText } from "./common.js";

// Voice (milestone 7). Three routes: main <-> the audio page over its control port,
// host -> main for the hold keys, main <-> ui through the preload bridge.

/** Keys that can be held to talk or dictate. The values are what the user reads. */
export const HOLD_KEYS = [
  "Right Ctrl",
  "Right Shift",
  "Right Alt",
  "Left Ctrl",
  "Left Shift",
  "Left Alt",
  "Menu",
  "Pause",
  "Scroll Lock",
  "Insert",
  "F8",
  "F9",
  "F10",
] as const;
export const HoldKey = z.enum(HOLD_KEYS);
export type HoldKey = z.infer<typeof HoldKey>;

const HoldCombo = z.array(HoldKey).min(1).max(3);
export const VoiceKeySettings = z
  .object({
    talk: HoldCombo,
    dictate: HoldCombo,
    /** An Electron accelerator. */
    mute: z.string().min(1).max(64),
  })
  .strict();
export type VoiceKeySettings = z.infer<typeof VoiceKeySettings>;

export const DEFAULT_VOICE_KEY_SETTINGS: VoiceKeySettings = {
  talk: ["Right Ctrl"],
  dictate: ["Right Ctrl", "Right Shift"],
  mute: "Control+Alt+Shift+M",
};

export const comboLabel = (keys: readonly HoldKey[]): string => keys.join(" + ");
export const acceleratorLabel = (accelerator: string): string =>
  accelerator.split("+").map((key) => (key === "Control" ? "Ctrl" : key)).join(" + ");

/** What a held key asks for. */
export const Hold = z.enum(["talk", "dictate"]);
export type Hold = z.infer<typeof Hold>;

// Route: host -> main, one-way. A hold key went down or up; null when nothing is held.
export const HoldChanged = z.object({ type: z.literal("hold.changed"), hold: Hold.nullable() }).strict();
export type HoldChanged = z.infer<typeof HoldChanged>;

// ---- The audio page (ADR 0017) ----

export const SAMPLE_RATE = 16_000;
/** One sound message: 32 ms of 16-bit mono, the window the voice detector works in. */
export const FRAME_SAMPLES = 512;

/** Sound from the audio page is exactly one frame; anything else is dropped. */
export function isSoundFrame(value: unknown): value is Int16Array {
  return value instanceof Int16Array && value.length === FRAME_SAMPLES;
}

/** Everything main may tell the audio page. */
export const MainToAudio = z.discriminatedUnion("type", [
  z.object({ type: z.literal("mic.open") }).strict(),
  z.object({ type: z.literal("mic.close") }).strict(),
]);
export type MainToAudio = z.infer<typeof MainToAudio>;

/** Why the microphone couldn't be opened. */
export const MicProblem = z.enum(["denied", "no_device", "busy", "failed"]);
export type MicProblem = z.infer<typeof MicProblem>;

/** The real state of the microphone track, sent whenever it changes and after every mic.close. */
export const MicState = z
  .object({ type: z.literal("mic.state"), open: z.boolean(), problem: MicProblem.optional() })
  .strict();
export type MicState = z.infer<typeof MicState>;
export const AudioToMain = MicState;

// ---- ui ----

/** main -> ui event and the reply to voice.get. `mic` is the real microphone, not what was asked for. */
export const VoiceStatus = z
  .object({
    mic: z.boolean(),
    muted: z.boolean(),
    mode: z.enum(["idle", "talk", "dictate"]),
    problem: MicProblem.optional(),
    talkKey: z.string().min(1).max(64),
    muteKey: z.string().min(1).max(64),
  })
  .strict();
export type VoiceStatus = z.infer<typeof VoiceStatus>;

export const VoiceGetRequest = z.object({}).strict();
export const VoiceGetReply = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), status: VoiceStatus }).strict(),
  z.object({ ok: z.literal(false), code: z.enum(["invalid_request", "untrusted_sender"]), message: MessageText }).strict(),
]);
export type VoiceGetReply = z.infer<typeof VoiceGetReply>;
