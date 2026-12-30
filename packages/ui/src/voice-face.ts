// When the island shows a voice face instead of its usual one. A question always
// stays on screen. The key press shows at once, but a listening face needs the real microphone to be open; in
// every other state the pill's teal dot says so instead.
import type { VoiceProblem, VoiceStatus } from "@totum/shared";
import type { IslandState } from "./island/IslandPill.js";

export type VoiceFace = "opening" | "push-to-talk" | "dictation" | "muted";

export function voiceFace(state: IslandState, voice: VoiceStatus | undefined, muteHint: boolean): VoiceFace | undefined {
  if (!voice || state === "ask" || state === "approved") return undefined;
  if (voice.mic && voice.mode !== "idle") return voice.mode === "talk" ? "push-to-talk" : "dictation";
  if (voice.mode === "talk") return "opening";
  return state === "muted" && muteHint ? "muted" : undefined;
}

/** One line on the result pill, which fits about 34 characters. */
export const VOICE_PROBLEMS: Record<VoiceProblem, string> = {
  denied: "Windows is blocking the mic",
  no_device: "No microphone found",
  busy: "Another app is using the mic",
  failed: "The microphone didn't open",
  no_models: "Click to download voice (once)",
  downloading: "Voice is still downloading",
  starting: "Voice is starting. Try again soon",
  working: "Still working. Wait, or press Stop",
  reader_failed: "Couldn't read that. Try again",
  nothing_heard: "Didn't hear anything",
  too_long: "Over a minute: nothing was sent",
};
/** Shown in the open view, where there is room to say how to fix it. */
export const VOICE_FIXES: Partial<Record<VoiceProblem, string>> = {
  denied: "Windows is blocking the microphone. Allow it in Settings, Privacy & security, Microphone.",
};

/** The voice pill has room for about this much; what was said last matters most. */
const TAIL_CHARS = 44;
export function transcriptTail(text: string): string {
  if (text.length <= TAIL_CHARS) return text;
  const tail = text.slice(-TAIL_CHARS);
  return `… ${tail.slice(tail.indexOf(" ") + 1)}`;
}
