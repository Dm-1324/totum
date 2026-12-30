// Decides when the microphone is open, and turns one hold of the talk key into
// one message. It is open only while the key is held, never while muted or
// locked, and what the island shows comes from the page's report of the real
// track, not from what was asked for. Only letting go of the key sends anything:
// however else a hold ends, what was said is thrown away.
import {
  acceleratorLabel,
  AudioToMain,
  comboLabel,
  describeIssues,
  type Hold,
  type Log,
  type MainToAudio,
  type MainToSpeech,
  type SpeechToMain,
  type VoiceKeySettings,
  type VoiceProblem,
  type VoiceStatus,
} from "@totum/shared";

/** A stuck key or a lost key-up can't keep the microphone open longer than this. */
export const MAX_HOLD_MS = 60_000;
/** Shorter is a tap or a shortcut such as Right Ctrl + C, not talking. */
export const MIN_HOLD_MS = 300;
/** The page must confirm the microphone is off within this, or it is destroyed. */
export const CLOSE_TIMEOUT_MS = 1_000;
/** Reading what was said takes a second or two; past this it isn't coming. */
export const READ_TIMEOUT_MS = 20_000;

export interface VoiceDeps {
  /** Posts to the audio page; false when it isn't running. */
  post: (message: MainToAudio) => boolean;
  /** Posts to the speech process; false when it isn't running. */
  speech: (message: MainToSpeech) => boolean;
  /** Why talking can't start now, if it can't. */
  blocked: () => VoiceProblem | undefined;
  /** The user starts talking: Totum stops, so it doesn't hear itself. */
  hush: () => void;
  /** What the user said, once. */
  heard: (text: string) => void;
  /** Esc should cancel (true) while words are read; false gives the key back. */
  watchEscape: (on: boolean) => void;
  /** Replaces the audio page. Ends its process, which lets go of the microphone. */
  killPage: (reason: string) => void;
  /** Brings the island on screen: the microphone never opens unseen. */
  showIsland: () => void;
  changed: (status: VoiceStatus) => void;
  keys: () => VoiceKeySettings;
  log: Log;
}

/** One stretch of speech: talking, then waiting for the microphone to close, then for the text. */
interface Turn {
  id: string;
  startedAt: number;
  phase: "talking" | "closing" | "reading";
  transcript: string;
}

export class VoiceController {
  readonly #d: VoiceDeps;
  /** When the microphone was asked for, to log how long it took. */
  #askedAt = 0;
  #hold: Hold | null = null;
  /** This hold is used up (muted, locked, cancelled or timed out during it): it takes a new press. */
  #spent = false;
  #muted = false;
  #locked = false;
  #mic = false;
  #problem: VoiceProblem | undefined;
  #turn: Turn | undefined;
  #holdTimer: ReturnType<typeof setTimeout> | undefined;
  #closeTimer: ReturnType<typeof setTimeout> | undefined;
  #readTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(deps: VoiceDeps) {
    this.#d = deps;
  }

  /** What the microphone is wanted for now. The audio session refuses it when this is idle. */
  get mode(): VoiceStatus["mode"] {
    // Dictation arrives in slice 8; until then its keys only end a talk.
    return this.#hold !== "talk" || this.#spent || this.#muted || this.#locked ? "idle" : "talk";
  }

  get status(): VoiceStatus {
    const keys = this.#d.keys();
    return {
      mic: this.#mic,
      muted: this.#muted,
      mode: this.mode,
      reading: this.#turn !== undefined && this.#turn.phase !== "talking",
      ...(this.#turn?.transcript ? { transcript: this.#turn.transcript } : {}),
      ...(this.#problem ? { problem: this.#problem } : {}),
      talkKey: comboLabel(keys.talk),
      muteKey: acceleratorLabel(keys.mute),
    };
  }

  /** The keys the user holds, as host saw them. `cancelled`: the hold ended, but the user didn't let go. */
  held(hold: Hold | null, cancelled = false): void {
    const released = hold === null && !cancelled;
    if (hold === "talk" && this.#hold === null && (this.#muted || this.#locked)) {
      this.#d.log("info", "main: talk key ignored", { muted: this.#muted, locked: this.#locked });
    }
    this.#update(() => {
      if (hold === null) {
        this.#spent = false;
        // So the same problem shows again on the next try.
        if (this.#hold !== null) this.#problem = undefined;
      }
      // Pressed while muted or locked: unmuting must not open the microphone by itself.
      else if (this.#hold === null) this.#spent = this.#muted || this.#locked;
      // Talk that turned into dictation doesn't turn back.
      if (hold === "dictate") this.#spent = true;
      this.#hold = hold;
    }, released);
  }

  toggleMute(): void {
    this.#update(() => {
      this.#muted = !this.#muted;
      this.#spent = this.#hold !== null;
    });
    if (this.#muted) this.cancel();
  }

  /** The PC was locked or is going to sleep; or is back. */
  setLocked(locked: boolean): void {
    this.#update(() => {
      this.#locked = locked;
      this.#spent = this.#hold !== null;
    });
    if (locked) this.cancel();
  }

  /** Esc: forget what was said, at any point before it is sent. */
  cancel(): void {
    if (!this.#turn) return;
    this.#dropTurn();
    this.#update(() => (this.#spent = this.#hold !== null));
  }

  /** Any message from the audio page. */
  receive(raw: unknown): void {
    const parsed = AudioToMain.safeParse(raw);
    if (!parsed.success) {
      this.#d.log("warn", "main: dropped invalid message from the audio page", { issues: describeIssues(parsed.error) });
      return;
    }
    const { open, problem } = parsed.data;
    if (open !== this.#mic) this.#d.log("info", `main: microphone ${open ? "open" : "closed"}`, open ? { afterMs: Date.now() - this.#askedAt } : undefined);
    this.#mic = open;
    if (problem) {
      this.#d.log("warn", "main: the microphone couldn't be used", { problem });
      this.#fail(problem);
    }
    if (!open) this.#closed();
    // Open though nobody asked: a close is on its way, or the page can't be trusted.
    else if (this.mode === "idle") this.#close();
    this.#d.changed(this.status);
  }

  /** A checked message from the speech process. */
  read(message: Extract<SpeechToMain, { type: "speech.partial" | "speech.final" }>): void {
    const turn = this.#turn;
    // Late text of a cancelled turn.
    if (!turn || turn.id !== message.id) return;
    if (message.type === "speech.partial") {
      turn.transcript = message.text;
    } else if (turn.phase === "reading") {
      this.#endTurn();
      const text = message.text.trim();
      // Its size only: what was said is never logged.
      this.#d.log("info", "main: speech read", { characters: text.length });
      if (text) this.#d.heard(text);
      else this.#problem = "nothing_heard";
    }
    this.#d.changed(this.status);
  }

  /** The speech process is gone, and what it heard with it. */
  speechDown(): void {
    if (!this.#turn) return;
    this.#update(() => this.#fail("reader_failed"));
  }

  /** The speech process got sound outside a turn. */
  unexpectedSound(): void {
    if (this.mode !== "idle") return;
    this.#d.log("error", "main: sound arrived while the microphone should be off; replacing the audio page");
    this.#d.killPage("The microphone was on when it shouldn't be.");
  }

  /** The page is gone, and the microphone with it. */
  pageDown(): void {
    this.#mic = false;
    if (this.#turn?.phase === "talking") this.#fail("failed");
    this.#spent = this.#hold !== null;
    clearTimeout(this.#holdTimer);
    this.#closed();
    this.#d.changed(this.status);
  }

  stop(): void {
    clearTimeout(this.#closeTimer);
    clearTimeout(this.#holdTimer);
    clearTimeout(this.#readTimer);
  }

  #update(change: () => void, released = false): void {
    const before = this.mode;
    change();
    const after = this.mode;
    if (before === "idle" && after !== "idle") this.#start();
    else if (before !== "idle" && after === "idle") {
      clearTimeout(this.#holdTimer);
      const turn = this.#turn;
      const heldMs = turn ? Date.now() - turn.startedAt : 0;
      const send = turn !== undefined && released && heldMs >= MIN_HOLD_MS;
      if (turn) this.#d.log("info", "main: talk ended", { heldMs, micOpened: this.#mic, outcome: send ? "reading" : released ? "too short" : "cancelled" });
      if (turn && send) turn.phase = "closing";
      else this.#dropTurn();
      this.#close();
    }
    this.#d.changed(this.status);
  }

  #start(): void {
    this.#dropTurn();
    this.#problem = undefined;
    this.#d.showIsland();
    const blocked = this.#d.blocked();
    if (blocked) return this.#fail(blocked);
    this.#d.hush();
    const turn: Turn = { id: crypto.randomUUID(), startedAt: Date.now(), phase: "talking", transcript: "" };
    // Speech first, so it is listening when the first sound arrives.
    if (!this.#d.speech({ type: "speech.listen", id: turn.id, language: "auto" })) return this.#fail("reader_failed");
    this.#turn = turn;
    // Only now: a close still pending from the last hold must be enforced if this one is refused.
    clearTimeout(this.#closeTimer);
    this.#askedAt = Date.now();
    if (!this.#d.post({ type: "mic.open" })) return this.#fail("failed");
    this.#holdTimer = setTimeout(() => this.#update(() => this.#fail("too_long")), MAX_HOLD_MS);
  }

  /** This hold is over, for a reason the user should see. */
  #fail(problem: VoiceProblem): void {
    this.#d.log("info", "main: talking didn't work", { problem });
    this.#problem = problem;
    this.#spent = this.#hold !== null;
    clearTimeout(this.#holdTimer);
    this.#dropTurn();
  }

  #close(): void {
    clearTimeout(this.#closeTimer);
    // Not running: nothing holds the microphone.
    if (!this.#d.post({ type: "mic.close" })) return this.#closed();
    this.#closeTimer = setTimeout(() => {
      this.#d.log("error", "main: the audio page didn't close the microphone; replacing it");
      this.#d.killPage("The microphone didn't close.");
    }, CLOSE_TIMEOUT_MS);
  }

  /** The microphone is off, so all the sound has been sent: read it. */
  #closed(): void {
    clearTimeout(this.#closeTimer);
    const turn = this.#turn;
    if (turn?.phase !== "closing") return;
    if (!this.#d.speech({ type: "speech.finish", id: turn.id })) return this.#fail("reader_failed");
    turn.phase = "reading";
    this.#d.watchEscape(true);
    this.#readTimer = setTimeout(() => {
      this.#fail("reader_failed");
      this.#d.changed(this.status);
    }, READ_TIMEOUT_MS);
  }

  #dropTurn(): void {
    if (!this.#turn) return;
    this.#d.speech({ type: "speech.cancel", id: this.#turn.id });
    this.#endTurn();
  }

  #endTurn(): void {
    clearTimeout(this.#readTimer);
    if (this.#turn?.phase === "reading") this.#d.watchEscape(false);
    this.#turn = undefined;
  }
}
