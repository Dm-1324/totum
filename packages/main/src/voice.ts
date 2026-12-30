// Decides when the microphone is open. It is open only while a key is held,
// never while muted or locked, and what the island shows comes from the page's
// report of the real track, not from what was asked for.
import {
  acceleratorLabel,
  AudioToMain,
  comboLabel,
  describeIssues,
  type Hold,
  type Log,
  type MainToAudio,
  type MicProblem,
  type VoiceKeySettings,
  type VoiceStatus,
} from "@totum/shared";

/** A stuck key or a lost key-up can't keep the microphone open longer than this. */
export const MAX_HOLD_MS = 60_000;
/** The page must confirm the microphone is off within this, or it is destroyed. */
export const CLOSE_TIMEOUT_MS = 1_000;

export interface VoiceDeps {
  /** Posts to the audio page; false when it isn't running. */
  post: (message: MainToAudio) => boolean;
  /** Replaces the audio page. Ends its process, which lets go of the microphone. */
  killPage: (reason: string) => void;
  /** Brings the island on screen: the microphone never opens unseen. */
  showIsland: () => void;
  changed: (status: VoiceStatus) => void;
  keys: () => VoiceKeySettings;
  log: Log;
}

export class VoiceController {
  readonly #d: VoiceDeps;
  #hold: Hold | null = null;
  /** This hold is used up (muted, locked or timed out during it): it takes a new press. */
  #spent = false;
  #muted = false;
  #locked = false;
  #mic = false;
  #problem: MicProblem | undefined;
  #holdTimer: ReturnType<typeof setTimeout> | undefined;
  #closeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(deps: VoiceDeps) {
    this.#d = deps;
  }

  /** What the microphone is wanted for now. The audio session refuses it when this is idle. */
  get mode(): VoiceStatus["mode"] {
    return this.#hold === null || this.#spent || this.#muted || this.#locked ? "idle" : this.#hold;
  }

  get status(): VoiceStatus {
    const keys = this.#d.keys();
    return {
      mic: this.#mic,
      muted: this.#muted,
      mode: this.mode,
      ...(this.#problem ? { problem: this.#problem } : {}),
      talkKey: comboLabel(keys.talk),
      muteKey: acceleratorLabel(keys.mute),
    };
  }

  /** The keys the user holds, as host saw them. */
  held(hold: Hold | null): void {
    this.#update(() => {
      if (hold === null) this.#spent = false;
      // Pressed while muted or locked: unmuting must not open the microphone by itself.
      else if (this.#hold === null) this.#spent = this.#muted || this.#locked;
      this.#hold = hold;
    });
  }

  toggleMute(): void {
    this.#update(() => {
      this.#muted = !this.#muted;
      this.#spent = this.#hold !== null;
    });
  }

  /** The PC was locked or is going to sleep; or is back. */
  setLocked(locked: boolean): void {
    this.#update(() => {
      this.#locked = locked;
      this.#spent = this.#hold !== null;
    });
  }

  /** Any message from the audio page. */
  receive(raw: unknown): void {
    const parsed = AudioToMain.safeParse(raw);
    if (!parsed.success) {
      this.#d.log("warn", "main: dropped invalid message from the audio page", { issues: describeIssues(parsed.error) });
      return;
    }
    const { open, problem } = parsed.data;
    this.#mic = open;
    if (!open) clearTimeout(this.#closeTimer);
    if (problem) {
      this.#problem = problem;
      this.#spent = this.#hold !== null;
      clearTimeout(this.#holdTimer);
      this.#d.log("warn", "main: the microphone couldn't be used", { problem });
    }
    // Open though nobody asked: a close is on its way, or the page can't be trusted.
    if (open && this.mode === "idle") this.#close();
    this.#d.changed(this.status);
  }

  /** The speech process got sound outside a turn. */
  unexpectedSound(): void {
    if (this.mode !== "idle") return;
    this.#d.log("error", "main: sound arrived while the microphone should be off; replacing the audio page");
    this.#d.killPage("The microphone was on when it shouldn't be.");
  }

  /** The page is gone, and the microphone with it. */
  pageDown(): void {
    clearTimeout(this.#closeTimer);
    clearTimeout(this.#holdTimer);
    this.#mic = false;
    this.#spent = this.#hold !== null;
    this.#d.changed(this.status);
  }

  stop(): void {
    clearTimeout(this.#closeTimer);
    clearTimeout(this.#holdTimer);
  }

  #update(change: () => void): void {
    const before = this.mode;
    change();
    const after = this.mode;
    if (before === "idle" && after !== "idle") {
      this.#problem = undefined;
      this.#d.showIsland();
      clearTimeout(this.#closeTimer);
      if (!this.#d.post({ type: "mic.open" })) {
        this.#problem = "failed";
        this.#spent = true;
      } else {
        this.#holdTimer = setTimeout(() => this.#update(() => (this.#spent = true)), MAX_HOLD_MS);
      }
    } else if (before !== "idle" && after === "idle") {
      clearTimeout(this.#holdTimer);
      this.#close();
    }
    this.#d.changed(this.status);
  }

  #close(): void {
    clearTimeout(this.#closeTimer);
    // Not running: nothing holds the microphone.
    if (!this.#d.post({ type: "mic.close" })) return;
    this.#closeTimer = setTimeout(() => {
      this.#d.log("error", "main: the audio page didn't close the microphone; replacing it");
      this.#d.killPage("The microphone didn't close.");
    }, CLOSE_TIMEOUT_MS);
  }
}
