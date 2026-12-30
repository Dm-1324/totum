import type { MicState } from "@totum/shared";
import { describe, expect, it, vi } from "vitest";
import { Framer } from "./framer.js";
import { Mic, problemOf, type Capture } from "./mic.js";

function setup() {
  const pending: Array<{
    resolve: (capture: Capture) => void;
    reject: (error: Error) => void;
    frame: (sound: Int16Array) => void;
    lost: () => void;
  }> = [];
  const states: MicState[] = [];
  const sound: Int16Array[] = [];
  const mic = new Mic(
    (frame, lost) => new Promise((resolve, reject) => pending.push({ resolve, reject, frame, lost })),
    (frame) => sound.push(frame),
    (state) => states.push(state),
  );
  return { mic, pending, states, sound };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const named = (name: string) => Object.assign(new Error("x"), { name });
const OPEN = { type: "mic.state", open: true };
const CLOSED = { type: "mic.state", open: false };

describe("the microphone", () => {
  it("says open only once the device is really open, and passes sound on until closed", async () => {
    const { mic, pending, states, sound } = setup();
    const stop = vi.fn();
    void mic.open();
    expect(states).toEqual([]);
    pending[0]!.resolve({ stop });
    await flush();
    expect(states).toEqual([OPEN]);
    pending[0]!.frame(new Int16Array(1));
    mic.close();
    expect(stop).toHaveBeenCalledOnce();
    expect(states).toEqual([OPEN, CLOSED]);
    pending[0]!.frame(new Int16Array(1));
    expect(sound).toHaveLength(1);
  });

  it("a device that opens after the key was let go is stopped and never reported open", async () => {
    const { mic, pending, states } = setup();
    const stop = vi.fn();
    void mic.open();
    mic.close();
    pending[0]!.resolve({ stop });
    await flush();
    expect(stop).toHaveBeenCalledOnce();
    expect(states).toEqual([CLOSED]);
  });

  it("reports why it couldn't open, and can be tried again", async () => {
    const { mic, pending, states } = setup();
    void mic.open();
    pending[0]!.reject(named("NotAllowedError"));
    await flush();
    expect(states).toEqual([{ ...CLOSED, problem: "denied" }]);
    void mic.open();
    expect(pending).toHaveLength(2);
  });

  it("an unplugged microphone counts as closed", async () => {
    const { mic, pending, states } = setup();
    void mic.open();
    pending[0]!.resolve({ stop: () => {} });
    await flush();
    pending[0]!.lost();
    expect(states).toEqual([OPEN, { ...CLOSED, problem: "no_device" }]);
  });

  it("opens the device once, however often it is told to", () => {
    const { mic, pending } = setup();
    void mic.open();
    void mic.open();
    expect(pending).toHaveLength(1);
  });

  it("names the usual errors", () => {
    expect(["NotFoundError", "NotReadableError", "Odd"].map((n) => problemOf(named(n)))).toEqual(["no_device", "busy", "failed"]);
  });
});

describe("frames", () => {
  it("cuts any input into full frames, clipped to 16 bits", () => {
    const frames: Int16Array[] = [];
    const framer = new Framer(4);
    framer.push(new Float32Array([0, 1, -1]), (f) => frames.push(f));
    expect(frames).toHaveLength(0);
    framer.push(new Float32Array([2, 0.5, 0]), (f) => frames.push(f));
    expect(frames.map((f) => [...f])).toEqual([[0, 32767, -32767, 32767]]);
  });
});
