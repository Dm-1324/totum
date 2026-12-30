import { z } from "zod";
import { MessageText } from "./common.js";
import { MAX_TEXT_LENGTH } from "./constants.js";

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
// `cancelled`: it ended without the user letting go (Esc, or host lost track of the keys).
export const HoldChanged = z
  .object({ type: z.literal("hold.changed"), hold: Hold.nullable(), cancelled: z.literal(true).optional() })
  .strict();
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

/** Why talking didn't work. */
export const VoiceProblem = z.enum([
  ...MicProblem.options,
  /** The speech models aren't on this PC yet. */
  "no_models",
  "downloading",
  /** The models are being checked or loaded. */
  "starting",
  /** A task is still running. */
  "working",
  "reader_failed",
  "nothing_heard",
  "too_long",
]);
export type VoiceProblem = z.infer<typeof VoiceProblem>;

/** main -> ui event and the reply to voice.get. `mic` is the real microphone, not what was asked for. */
export const VoiceStatus = z
  .object({
    mic: z.boolean(),
    muted: z.boolean(),
    mode: z.enum(["idle", "talk", "dictate"]),
    /** The key was let go and the last words are still being read. */
    reading: z.boolean(),
    /** What it sounds like so far. */
    transcript: z.string().max(MAX_TEXT_LENGTH).optional(),
    problem: VoiceProblem.optional(),
    talkKey: z.string().min(1).max(64),
    muteKey: z.string().min(1).max(64),
  })
  .strict();
export type VoiceStatus = z.infer<typeof VoiceStatus>;

/** main -> ui event: what the user said. The ui sends it on like a typed message. */
export const VoiceHeard = z.object({ text: z.string().trim().min(1).max(MAX_TEXT_LENGTH) }).strict();
export type VoiceHeard = z.infer<typeof VoiceHeard>;

export const VoiceGetRequest = z.object({}).strict();
export const VoiceGetReply = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), status: VoiceStatus }).strict(),
  z.object({ ok: z.literal(false), code: z.enum(["invalid_request", "untrusted_sender"]), message: MessageText }).strict(),
]);
export type VoiceGetReply = z.infer<typeof VoiceGetReply>;

// ---- Speech models (ADR 0019) ----

export const ModelsProblem = z.enum(["offline", "wrong_file", "no_space", "no_folder", "failed"]);
export type ModelsProblem = z.infer<typeof ModelsProblem>;
export const ModelsStatus = z
  .object({
    state: z.enum(["checking", "missing", "downloading", "ready", "failed"]),
    problem: ModelsProblem.optional(),
    doneBytes: z.number().int().nonnegative(),
    totalBytes: z.number().int().nonnegative(),
    /** Where they are, or will be. Empty when there is nowhere to put them. */
    dir: z.string().max(1000),
    /** The file being fetched, while downloading. */
    file: z.object({ name: z.string().min(1).max(200), number: z.number().int().positive(), of: z.number().int().positive() }).strict().optional(),
    /** The usual folder couldn't be made private to the user, so `dir` is the second choice. */
    fallback: z.literal(true).optional(),
  })
  .strict();
export type ModelsStatus = z.infer<typeof ModelsStatus>;

// Route: host -> main, one-way, and on to the ui.
export const ModelsChanged = z.object({ type: z.literal("models.changed"), status: ModelsStatus }).strict();
export type ModelsChanged = z.infer<typeof ModelsChanged>;

/** ui -> main: read the state of the models, download them, or stop the download (the user clicked). */
export const ModelsRequest = z.object({}).strict();
export const ModelsReply = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), status: ModelsStatus }).strict(),
  z
    .object({ ok: z.literal(false), code: z.enum(["invalid_request", "untrusted_sender", "host_unavailable"]), message: MessageText })
    .strict(),
]);
export type ModelsReply = z.infer<typeof ModelsReply>;

// ---- The speech process (ADR 0018) ----

/** Which languages to expect. */
export const VoiceLanguage = z.enum(["auto", "en", "hi-hinglish"]);
export type VoiceLanguage = z.infer<typeof VoiceLanguage>;

/** main -> speech. A turn is one stretch of speech; `id` ties the answers to it. */
const TurnId = z.uuid();
export const MainToSpeech = z.discriminatedUnion("type", [
  z.object({ type: z.literal("speech.listen"), id: TurnId, language: VoiceLanguage }).strict(),
  z.object({ type: z.literal("speech.finish"), id: TurnId }).strict(),
  z.object({ type: z.literal("speech.cancel"), id: TurnId }).strict(),
  /** Comes with the port the sound arrives on. */
  z.object({ type: z.literal("speech.sound") }).strict(),
]);
export type MainToSpeech = z.infer<typeof MainToSpeech>;

/** Everything the speech process may send main. The text is what was heard: untrusted in shape, the user's in meaning. */
export const SpeechToMain = z.discriminatedUnion("type", [
  z.object({ type: z.literal("speech.engine"), version: z.string().max(40) }).strict(),
  z.object({ type: z.literal("speech.ready"), loadMs: z.number().int().nonnegative() }).strict(),
  /** What it sounds like so far. */
  z.object({ type: z.literal("speech.partial"), id: TurnId, text: z.string().max(MAX_TEXT_LENGTH) }).strict(),
  /** The whole turn; empty when nobody spoke. */
  z.object({ type: z.literal("speech.final"), id: TurnId, text: z.string().max(MAX_TEXT_LENGTH) }).strict(),
  /** Sound arrived with no turn open: the microphone is on when it shouldn't be. */
  z.object({ type: z.literal("speech.unexpected_sound") }).strict(),
]);
export type SpeechToMain = z.infer<typeof SpeechToMain>;
