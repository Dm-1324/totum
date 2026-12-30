import { DEFAULT_VOICE_KEY_SETTINGS, type MainToAudio, type MainToSpeech, type VoiceProblem, type VoiceStatus } from "@totum/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CLOSE_TIMEOUT_MS, MAX_HOLD_MS, MIN_HOLD_MS, READ_TIMEOUT_MS, VoiceController } from "./voice.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  /** What happened, in order: island, microphone, speech process. */
  const events: string[] = [];
  const statuses: VoiceStatus[] = [];
  const heard: string[] = [];
  const logs: string[] = [];
  let up = true;
  let blocked: VoiceProblem | undefined;
  let speechUp = true;
  let id = "";
  const voice = new VoiceController({
    post: (message: MainToAudio) => up && events.push(message.type) > 0,
    speech: (message: MainToSpeech) => {
      if (!speechUp) return false;
      if (message.type === "speech.listen") id = message.id;
      return events.push(message.type) > 0;
    },
    blocked: () => blocked,
    hush: () => void events.push("hush"),
    heard: (text) => heard.push(text),
    watchEscape: (on) => void events.push(on ? "esc on" : "esc off"),
    killPage: () => void events.push("kill"),
    showIsland: () => void events.push("show"),
    changed: (status) => statuses.push(status),
    keys: () => DEFAULT_VOICE_KEY_SETTINGS,
    log: (_level, message, data) => void logs.push(`${message} ${JSON.stringify(data ?? {})}`),
  });
  const page = (open: boolean, problem?: string) => voice.receive({ type: "mic.state", open, ...(problem ? { problem } : {}) });
  const text = (type: "speech.partial" | "speech.final", words: string, turn = id) => voice.read({ type, id: turn, text: words });
  /** Holds the key for a second with the microphone open. */
  const talk = () => {
    voice.held("talk");
    page(true);
    vi.advanceTimersByTime(1_000);
  };
  return {
    voice, events, statuses, heard, logs, page, text, talk,
    turn: () => id,
    setUp: (next: boolean) => (up = next),
    setSpeechUp: (next: boolean) => (speechUp = next),
    block: (problem: VoiceProblem | undefined) => (blocked = problem),
  };
}

const OPENING = ["show", "hush", "speech.listen", "mic.open"];

describe("when the microphone is open", () => {
  it("shows the island first, opens while the key is held, closes when it is let go", () => {
    const { voice, events, page } = setup();
    voice.held("talk");
    expect(events).toEqual(OPENING);
    // Asked for is not open: teal waits for the page.
    expect(voice.status).toMatchObject({ mic: false, mode: "talk" });
    page(true);
    expect(voice.status).toMatchObject({ mic: true, mode: "talk" });
    vi.advanceTimersByTime(MIN_HOLD_MS);
    voice.held(null);
    expect(events.at(-1)).toBe("mic.close");
    // Let go is not closed: the dot stays until the page says so.
    expect(voice.status).toMatchObject({ mic: true, mode: "idle" });
    page(false);
    expect(voice.status).toMatchObject({ mic: false, mode: "idle" });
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
    voice.held("talk");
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
    expect(voice.status).toMatchObject({ mode: "idle", problem: "too_long" });
  });

  it.each(["no_models", "downloading", "starting", "working"] as const)("never opens when talking can't work: %s", (problem) => {
    const { voice, events, block } = setup();
    block(problem);
    voice.held("talk");
    expect(events).toEqual(["show"]);
    expect(voice.status).toMatchObject({ mode: "idle", problem });
    // Solved while the key is still down: it takes a new press.
    block(undefined);
    voice.held(null);
    expect(voice.status.problem).toBeUndefined();
    voice.held("talk");
    expect(voice.mode).toBe("talk");
  });
});

describe("what was said", () => {
  it("live text while talking; the full text once, after the microphone is off", () => {
    const { voice, events, heard, page, text, talk } = setup();
    talk();
    text("speech.partial", "battery");
    expect(voice.status).toMatchObject({ transcript: "battery", reading: false });
    voice.held(null);
    // The last sound is still on its way.
    expect(events).not.toContain("speech.finish");
    page(false);
    expect(events.slice(-2)).toEqual(["speech.finish", "esc on"]);
    expect(voice.status).toMatchObject({ reading: true, mic: false });
    text("speech.final", " battery कितनी है ");
    text("speech.final", "again");
    expect(heard).toEqual(["battery कितनी है"]);
    expect(events.at(-1)).toBe("esc off");
    expect(voice.status).toMatchObject({ reading: false });
    expect(voice.status.transcript).toBeUndefined();
  });

  it("Esc while talking or reading throws it away, even if the text comes anyway", () => {
    const t = setup();
    t.talk();
    t.voice.held(null, true); // host saw Esc during the hold
    t.page(false);
    expect(t.events).toContain("speech.cancel");
    t.text("speech.final", "secret");

    t.talk();
    t.voice.held(null);
    t.page(false);
    t.voice.cancel();
    t.text("speech.final", "secret");
    expect(t.heard).toEqual([]);
    expect(t.events.at(-1)).toBe("esc off");
    expect(t.voice.status).toMatchObject({ reading: false });
  });

  it.each([
    ["the key being lost, not let go", (v: VoiceController) => v.held(null, true)],
    ["mute", (v: VoiceController) => v.toggleMute()],
    ["lock", (v: VoiceController) => v.setLocked(true)],
    ["turning into dictation", (v: VoiceController) => v.held("dictate")],
    ["the audio page crashing", (v: VoiceController) => v.pageDown()],
    ["the speech process crashing", (v: VoiceController) => v.speechDown()],
    ["the time limit", () => vi.advanceTimersByTime(MAX_HOLD_MS)],
  ])("nothing is sent after %s", (_what, end) => {
    const t = setup();
    t.talk();
    end(t.voice);
    expect(t.voice.mode).toBe("idle");
    t.page(false);
    t.voice.held(null);
    expect(t.events).not.toContain("speech.finish");
    t.text("speech.final", "secret");
    expect(t.heard).toEqual([]);
  });

  it("mute or lock while it is still being read throws it away too", () => {
    for (const end of [(v: VoiceController) => v.toggleMute(), (v: VoiceController) => v.setLocked(true)]) {
      const t = setup();
      t.talk();
      t.voice.held(null);
      t.page(false);
      end(t.voice);
      t.text("speech.final", "secret");
      expect(t.heard).toEqual([]);
    }
  });

  it("a tap or a shortcut with the talk key sends nothing and says nothing", () => {
    const t = setup();
    t.voice.held("talk");
    t.page(true);
    vi.advanceTimersByTime(MIN_HOLD_MS - 1);
    t.voice.held(null);
    t.page(false);
    expect(t.events).not.toContain("speech.finish");
    expect(t.voice.status.problem).toBeUndefined();
  });

  it("dictation that lost its Shift doesn't become a message", () => {
    const t = setup();
    t.talk();
    t.voice.held("dictate");
    t.voice.held("talk");
    expect(t.voice.mode).toBe("idle");
  });

  it("silence is a hint, not a message", () => {
    const t = setup();
    t.talk();
    t.voice.held(null);
    t.page(false);
    t.text("speech.final", "");
    expect(t.heard).toEqual([]);
    expect(t.voice.status.problem).toBe("nothing_heard");
  });

  it("a new hold drops the last one's text", () => {
    const t = setup();
    t.talk();
    t.voice.held(null);
    t.page(false);
    const old = t.turn();
    t.talk();
    t.text("speech.final", "old", old);
    expect(t.heard).toEqual([]);
  });

  it("gives up when the text never comes, or speech isn't there", () => {
    const t = setup();
    t.talk();
    t.voice.held(null);
    t.page(false);
    vi.advanceTimersByTime(READ_TIMEOUT_MS);
    expect(t.voice.status).toMatchObject({ reading: false, problem: "reader_failed" });
    expect(t.events.at(-1)).toBe("esc off");

    const down = setup();
    down.setSpeechUp(false);
    down.voice.held("talk");
    expect(down.events).not.toContain("mic.open");
    expect(down.voice.status.problem).toBe("reader_failed");
  });
});

describe("the log", () => {
  it("says why the microphone wasn't opened", () => {
    const t = setup();
    t.voice.toggleMute();
    t.voice.held("talk");
    expect(t.logs).toEqual(['main: talk key ignored {"muted":true,"locked":false}']);
    t.voice.held(null);
    t.voice.toggleMute();
    t.block("starting");
    t.voice.held("talk");
    expect(t.logs.at(-1)).toBe('main: talking didn\'t work {"problem":"starting"}');
  });

  it("follows a talk from start to end, without a word of it", () => {
    const t = setup();
    t.talk();
    t.text("speech.partial", "my secret");
    t.voice.held(null);
    t.page(false);
    t.text("speech.final", "my secret");
    expect(t.logs).toEqual([
      'main: microphone open {"afterMs":0}',
      'main: talk ended {"heldMs":1000,"micOpened":true,"outcome":"reading"}',
      "main: microphone closed {}",
      'main: speech read {"characters":9}',
    ]);
  });
});

describe("when the page misbehaves", () => {
  it("is replaced if it doesn't confirm the close in time; what was said is still read", () => {
    const { voice, events, talk } = setup();
    talk();
    voice.held(null);
    vi.advanceTimersByTime(CLOSE_TIMEOUT_MS - 1);
    expect(events).not.toContain("kill");
    vi.advanceTimersByTime(1);
    expect(events.at(-1)).toBe("kill");
    voice.pageDown();
    expect(events).toContain("speech.finish");
  });

  it.each(["blocked", "speech down"])("a new press that is refused (%s) doesn't call off the replacement", (why) => {
    const t = setup();
    t.talk();
    t.voice.held(null);
    if (why === "blocked") t.block("starting");
    else t.setSpeechUp(false);
    t.voice.held("talk");
    expect(t.voice.mode).toBe("idle");
    vi.advanceTimersByTime(CLOSE_TIMEOUT_MS);
    expect(t.events.at(-1)).toBe("kill");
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
    const { voice, events, page, talk } = setup();
    talk();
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
    expect(voice.status).toMatchObject({ mic: false, mode: "idle", problem: "failed" });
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

  it("is replaced when sound arrives with no key held, but not during a hold", () => {
    const { voice, events } = setup();
    voice.held("talk");
    voice.unexpectedSound();
    expect(events).not.toContain("kill");
    voice.held(null);
    voice.unexpectedSound();
    expect(events).toContain("kill");
  });
});
