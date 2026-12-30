// When the island shows a voice face instead of its usual one. A question always
// stays on screen. A listening face needs the real microphone to be open; in
// every other state the pill's teal dot says so instead.
import type { MicProblem, VoiceStatus } from "@totum/shared";
import type { IslandState } from "./island/IslandPill.js";

export type VoiceFace = "push-to-talk" | "dictation" | "muted";

export function voiceFace(state: IslandState, voice: VoiceStatus | undefined, muteHint: boolean): VoiceFace | undefined {
  if (!voice || state === "ask" || state === "approved") return undefined;
  if (voice.mic && voice.mode !== "idle") return voice.mode === "talk" ? "push-to-talk" : "dictation";
  return state === "muted" && muteHint ? "muted" : undefined;
}

export const VOICE_PROBLEMS: Record<MicProblem, string> = {
  denied: "Windows is blocking the microphone. Allow it in Settings, Privacy & security, Microphone.",
  no_device: "No microphone found.",
  busy: "Another app is using the microphone.",
  failed: "The microphone couldn't be opened.",
};
