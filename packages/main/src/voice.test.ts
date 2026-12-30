import { DEFAULT_VOICE_KEY_SETTINGS, type MainToAudio, type VoiceStatus } from "@totum/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE_TIMEOUT_MS, MAX_HOLD_MS, VoiceController } from "./voice.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const events: string[] = [];
  const statuses: VoiceStatus[] = [];
  let up = true;
  const voice = new VoiceController({
    post: (message: MainToAudio) => up && events.push(message.type) > 0,
    killPage: () => void events.push("kill"),
    showIsland: () => void events.push("show"),
    changed: (status) => statuses.push(status),
    keys: () => DEFAULT_VOICE_KEY_SETTINGS,
    log: () => {},
  });
  const page = (open: boolean, problem?: string) => voice.receive({ type: "mic.state", open, ...(problem ? { problem } : {}) });
  return { voice, events, statuses, page, setUp: (next: boolean) => (up = next) };
}

describe("when the microphone is open", () => {
  it("shows the island first, opens while the key is held, closes when it is let go", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    expect(events).toEqual(["show", "mic.open"]);
    // Asked for is not open: teal waits for the page.
    expect(voice.status).toMatchObject({ mic: false, mode: "talk" });
    page(true);
    expect(voice.status).toMatchObject({ mic: true, mode: "talk" });
    voice.held(null);
    expect(events.at(-1)).toBe("mic.close");
    // Let go is not closed: the dot stays until the page says so.
    expect(voice.status).toMatchObject({ mic: true, mode: "idle" });
    page(false);
    expect(voice.status).toMatchObject({ mic: false, mode: "idle" });
  });

  it("talk grows into dictation without closing the microphone", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    page(true);
    voice.held("dictate");
    expect(voice.status).toMatchObject({ mic: true, mode: "dictate" });
    expect(events).toEqual(["show", "mic.open"]);
  });

  it("mute closes it at once, and unmuting with the key still down doesn't reopen it", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    page(true);
    voice.toggleMute();
    expect(events.at(-1)).toBe("mic.close");
    page(false);
    voice.toggleMute();
    expect(voice.mode).toBe("idle");
    voice.held(null);
    voice.held("talk");
    expect(voice.mode).toBe("talk");
  });

  it("stays closed while muted or locked, also for a key pressed during it", () => {
    const { voice, events } = setup();
    voice.toggleMute();
    voice.held("talk");
    voice.toggleMute();
    expect(events).toEqual([]);
    voice.held(null);
    voice.setLocked(true);
    voice.held("talk");
    voice.setLocked(false);
    expect(events).toEqual([]);
  });

  it("locking the PC closes it", () => {
    const { voice, events, page } = setup();
    voice.held("dictate");
    page(true);
    voice.setLocked(true);
    expect(events.at(-1)).toBe("mic.close");
  });

  it("a stuck key can't keep it open", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    page(true);
    vi.advanceTimersByTime(MAX_HOLD_MS);
    expect(events.at(-1)).toBe("mic.close");
    expect(voice.mode).toBe("idle");
  });
});

describe("when the page misbehaves", () => {
  it("is replaced if it doesn't confirm the close in time", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    page(true);
    voice.held(null);
    vi.advanceTimersByTime(CLOSE_TIMEOUT_MS - 1);
    expect(events).not.toContain("kill");
    vi.advanceTimersByTime(1);
    expect(events.at(-1)).toBe("kill");
  });

  it("is told to close, then replaced, if it opens the microphone unasked", () => {
    const { voice, events, page } = setup();
    page(true);
    expect(events).toEqual(["mic.close"]);
    expect(voice.status.mic).toBe(true); // shown, because it is true
    vi.advanceTimersByTime(CLOSE_TIMEOUT_MS);
    expect(events.at(-1)).toBe("kill");
  });

  it("a confirmed close isn't followed by a kill", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    page(true);
    voice.held(null);
    page(false);
    vi.advanceTimersByTime(CLOSE_TIMEOUT_MS * 2);
    expect(events).not.toContain("kill");
  });

  it("a crash means closed, and the held key has to be pressed again", () => {
    const { voice, page } = setup();
    voice.held("talk");
    page(true);
    voice.pageDown();
    expect(voice.status).toMatchObject({ mic: false, mode: "idle" });
  });

  it("says why the microphone couldn't be opened, until the next try", () => {
    const { voice, page, setUp } = setup();
    voice.held("talk");
    page(false, "denied");
    expect(voice.status).toMatchObject({ mic: false, mode: "idle", problem: "denied" });
    voice.held(null);
    voice.held("talk");
    expect(voice.status.problem).toBeUndefined();
    voice.held(null);
    setUp(false);
    voice.held("talk");
    expect(voice.status).toMatchObject({ mode: "idle", problem: "failed" });
  });

  it("ignores malformed messages", () => {
    const { voice, statuses } = setup();
    voice.receive({ type: "mic.state", open: "yes" });
    voice.receive({ type: "transcript", text: "hi" });
    expect(statuses).toEqual([]);
    expect(voice.status.mic).toBe(false);
  });
});

describe("sound with no turn open", () => {
  it("replaces the audio page, but not while the key is held", () => {
    const { voice, events } = setup();
    voice.held("talk");
    voice.unexpectedSound();
    expect(events).not.toContain("kill");
    voice.held(null);
    voice.unexpectedSound();
    expect(events).toContain("kill");
  });
});
