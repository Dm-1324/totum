import { describe, expect, it } from "vitest";
import { HostToMain } from "./host.js";
import {
  acceleratorLabel,
  AudioToMain,
  comboLabel,
  DEFAULT_VOICE_KEY_SETTINGS,
  FRAME_SAMPLES,
  isSoundFrame,
  MainToAudio,
  MainToSpeech,
  ModelsReply,
  ModelsRequest,
  SpeechToMain,
  VoiceKeySettings,
  VoiceStatus,
} from "./voice.js";

describe("voice messages", () => {
  it("main can only open and close the microphone", () => {
    expect(MainToAudio.safeParse({ type: "mic.open" }).success).toBe(true);
    expect(MainToAudio.safeParse({ type: "mic.close" }).success).toBe(true);
    expect(MainToAudio.safeParse({ type: "mic.open", device: "x" }).success).toBe(false);
    expect(MainToAudio.safeParse({ type: "camera.open" }).success).toBe(false);
  });

  it("the page reports the microphone's state and nothing else", () => {
    expect(AudioToMain.safeParse({ type: "mic.state", open: true }).success).toBe(true);
    expect(AudioToMain.safeParse({ type: "mic.state", open: false, problem: "denied" }).success).toBe(true);
    expect(AudioToMain.safeParse({ type: "mic.state", open: false, problem: "a long story" }).success).toBe(false);
    expect(AudioToMain.safeParse({ type: "mic.state", open: true, transcript: "hi" }).success).toBe(false);
  });

  it("host tells main which hold is active", () => {
    for (const hold of ["talk", "dictate", null]) expect(HostToMain.safeParse({ type: "hold.changed", hold }).success).toBe(true);
    expect(HostToMain.safeParse({ type: "hold.changed", hold: "wake" }).success).toBe(false);
    expect(HostToMain.safeParse({ type: "hold.changed", hold: null, cancelled: true }).success).toBe(true);
  });

  it("sound is exactly one 16-bit frame", () => {
    expect(isSoundFrame(new Int16Array(FRAME_SAMPLES))).toBe(true);
    expect(isSoundFrame(new Int16Array(FRAME_SAMPLES + 1))).toBe(false);
    expect(isSoundFrame(new Float32Array(FRAME_SAMPLES))).toBe(false);
    expect(isSoundFrame("sound")).toBe(false);
  });

  it("keys: the defaults are valid and read well; unknown keys are refused", () => {
    expect(VoiceKeySettings.parse(DEFAULT_VOICE_KEY_SETTINGS)).toEqual(DEFAULT_VOICE_KEY_SETTINGS);
    expect(comboLabel(DEFAULT_VOICE_KEY_SETTINGS.dictate)).toBe("Right Ctrl + Right Shift");
    expect(acceleratorLabel(DEFAULT_VOICE_KEY_SETTINGS.mute)).toBe("Ctrl + Alt + Shift + M");
    expect(VoiceKeySettings.safeParse({ ...DEFAULT_VOICE_KEY_SETTINGS, talk: ["A"] }).success).toBe(false);
    expect(VoiceKeySettings.safeParse({ ...DEFAULT_VOICE_KEY_SETTINGS, talk: [] }).success).toBe(false);
  });

  it("the ui status is strict", () => {
    const status = { mic: true, muted: false, mode: "talk", reading: false, talkKey: "Right Ctrl", muteKey: "M" };
    expect(VoiceStatus.safeParse(status).success).toBe(true);
    expect(VoiceStatus.safeParse({ ...status, mode: "recording" }).success).toBe(false);
  });
});

describe("speech messages", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it("main starts, finishes and cancels a turn", () => {
    expect(MainToSpeech.safeParse({ type: "speech.listen", id, language: "auto" }).success).toBe(true);
    expect(MainToSpeech.safeParse({ type: "speech.finish", id }).success).toBe(true);
    expect(MainToSpeech.safeParse({ type: "speech.cancel", id }).success).toBe(true);
    expect(MainToSpeech.safeParse({ type: "speech.listen", id, language: "klingon" }).success).toBe(false);
    expect(MainToSpeech.safeParse({ type: "speech.listen", id: "1", language: "auto" }).success).toBe(false);
    expect(MainToSpeech.safeParse({ type: "speech.save", id }).success).toBe(false);
  });

  it("speech answers with text and never with sound", () => {
    expect(SpeechToMain.safeParse({ type: "speech.partial", id, text: "बैटरी" }).success).toBe(true);
    expect(SpeechToMain.safeParse({ type: "speech.final", id, text: "" }).success).toBe(true);
    expect(SpeechToMain.safeParse({ type: "speech.unexpected_sound" }).success).toBe(true);
    expect(SpeechToMain.safeParse({ type: "speech.final", id, text: "x", samples: [1] }).success).toBe(false);
    expect(SpeechToMain.safeParse({ type: "speech.final", id, text: "x".repeat(10_001) }).success).toBe(false);
  });

  it("the state of the models travels from host to the ui; a request can't name a file", () => {
    const status = { state: "downloading", doneBytes: 5, totalBytes: 10, dir: "D:\\Totum\\models" };
    expect(HostToMain.safeParse({ type: "models.changed", status }).success).toBe(true);
    expect(HostToMain.safeParse({ type: "models.changed", status: { ...status, doneBytes: -1 } }).success).toBe(false);
    expect(ModelsReply.safeParse({ ok: true, status: { ...status, state: "failed", problem: "wrong_file" } }).success).toBe(true);
    expect(ModelsRequest.safeParse({ url: "https://example.com" }).success).toBe(false);
  });
});
