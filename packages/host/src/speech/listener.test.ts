import { FRAME_SAMPLES, SAMPLE_RATE, type SpeechToMain } from "@totum/shared";
import { describe, expect, it, vi } from "vitest";
import type { Engine } from "./engine.js";
import { LATE_SOUND_MS, Listener, PREVIEW_MS, REPORT_MS } from "./listener.js";

const FRAME_MS = (FRAME_SAMPLES / SAMPLE_RATE) * 1000;

/** Loud frames count as speech. The text is the length read, in seconds. */
function setup(readMs = 0) {
  let clock = 10_000;
  let talking = false;
  const sent: SpeechToMain[] = [];
  const vad = { acceptWaveform: (s: Float32Array) => void (talking = s[0]! > 0.1), isDetected: () => talking, reset: vi.fn() };
  const transcribe = vi.fn((samples: Float32Array, _language: string, quick?: boolean) => {
    clock += readMs;
    return `${quick ? "~" : ""}${Math.round(samples.length / SAMPLE_RATE)}s`;
  });
  const engine: Engine = { transcribe, newVad: () => vad };
  const listener = new Listener(engine, (m) => sent.push(m), () => clock);
  const say = (seconds: number, level = 8000) => {
    for (let ms = 0; ms < seconds * 1000; ms += FRAME_MS) {
      clock += FRAME_MS;
      listener.sound(new Int16Array(FRAME_SAMPLES).fill(level));
    }
  };
  const wait = (ms: number) => void (clock += ms);
  const texts = (type: string) => sent.flatMap((m) => (m.type === type && "text" in m ? [m.text] : []));
  return { listener, say, wait, sent, texts, transcribe, vad };
}

describe("listening to one turn", () => {
  it("shows live text while the user talks and the full reading at the end", () => {
    const t = setup();
    t.listener.listen("a", "auto");
    t.say(3);
    expect(t.texts("speech.partial").length).toBeGreaterThanOrEqual(3);
    expect(t.texts("speech.partial").every((text) => text.startsWith("~"))).toBe(true);
    t.listener.finish("a");
    expect(t.sent.at(-1)).toEqual({ type: "speech.final", id: "a", text: "3s" });
  });

  it("silence is never read, so nothing is invented for it", () => {
    const t = setup();
    t.listener.listen("a", "auto");
    t.say(12, 0);
    t.listener.finish("a");
    expect(t.transcribe).not.toHaveBeenCalled();
    expect(t.sent).toEqual([{ type: "speech.final", id: "a", text: "" }]);
  });

  it("reads long speech in pieces, cut at a pause, or at 20 s without one", () => {
    const t = setup();
    t.listener.listen("a", "auto");
    t.say(9);
    t.say(0.2, 0);
    t.say(3);
    t.listener.finish("a");
    expect(t.texts("speech.final")).toEqual(["9s 3s"]);

    t.listener.listen("b", "auto");
    t.say(25);
    t.listener.finish("b");
    expect(t.texts("speech.final")[1]).toBe("20s 5s");
  });

  it("slow readings happen less often", () => {
    const t = setup(1_000);
    t.listener.listen("a", "auto");
    t.say(6);
    expect(t.transcribe.mock.calls.length).toBeLessThanOrEqual(3);
    expect(PREVIEW_MS).toBeLessThan(1_000);
  });

  it("a cancelled turn sends nothing, and an old id changes nothing", () => {
    const t = setup();
    t.listener.listen("a", "auto");
    t.say(0.5);
    t.listener.cancel("a");
    t.listener.finish("a");
    expect(t.sent).toEqual([]);
    expect(t.vad.reset).toHaveBeenCalledTimes(2);

    t.listener.listen("b", "auto");
    t.say(0.5);
    t.listener.cancel("a");
    t.listener.finish("b");
    expect(t.texts("speech.final")).toHaveLength(1);
  });

  it("a new turn starts without the last one's sound", () => {
    const t = setup();
    t.listener.listen("a", "auto");
    t.say(4);
    t.listener.listen("b", "auto");
    t.say(1);
    t.listener.finish("b");
    expect(t.texts("speech.final")).toEqual(["1s"]);
  });
});

describe("sound nobody asked for", () => {
  it("is forgiven right after a turn, then reported for as long as it goes on, and never read", () => {
    const t = setup();
    t.listener.listen("a", "auto");
    t.listener.cancel("a");
    t.say(0.5);
    expect(t.sent).toEqual([]);
    t.wait(LATE_SOUND_MS);
    t.say(0.5);
    expect(t.sent).toEqual([{ type: "speech.unexpected_sound" }]);
    t.wait(REPORT_MS);
    t.say(0.1);
    expect(t.sent).toHaveLength(2);
    expect(t.transcribe).not.toHaveBeenCalled();
  });

  it("ignores anything that isn't a sound frame", () => {
    const t = setup();
    for (const bad of [null, "x", new Int16Array(3), new Float32Array(FRAME_SAMPLES), { type: "speech.listen" }]) t.listener.sound(bad);
    expect(t.sent).toEqual([]);
  });
});
