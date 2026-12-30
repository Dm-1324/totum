// Turns one spoken turn into text. The sound is kept in memory for as long as it
// takes to read it, then overwritten. Neither model streams, so the live text
// comes from reading the growing piece again and again.
import { FRAME_SAMPLES, isSoundFrame, SAMPLE_RATE, type SpeechToMain, type VoiceLanguage } from "@totum/shared";
import type { Engine, Vad } from "./engine.js";

/** Long speech is read in pieces, cut at the first pause after this. */
const PIECE_SAMPLES = SAMPLE_RATE * 8;
/** No pause at all: cut here anyway. */
const MAX_PIECE_SAMPLES = SAMPLE_RATE * 20;
/** Time between two live readings; longer when a reading itself takes long. */
export const PREVIEW_MS = 700;
/** Sound may still be on its way this long after a turn ended. Later, the microphone is open when it shouldn't be. */
export const LATE_SOUND_MS = 1_500;
/** Reported again this often while it goes on, as main may have been busy with a hold the first time. */
export const REPORT_MS = 1_000;

export class Listener {
  readonly #vad: Vad;
  readonly #piece = new Float32Array(MAX_PIECE_SAMPLES);
  #length = 0;
  /** Someone spoke in this piece: silence is never read, as models invent words for it. */
  #spoken = false;
  #turn: { id: string; language: VoiceLanguage; text: string[] } | undefined;
  #nextPreview = 0;
  #endedAt = -Infinity;
  #reportedAt = -Infinity;

  constructor(
    private readonly engine: Engine,
    private readonly post: (message: SpeechToMain) => void,
    private readonly now: () => number = () => performance.now(),
  ) {
    this.#vad = engine.newVad();
  }

  listen(id: string, language: VoiceLanguage): void {
    this.#end();
    this.#turn = { id, language, text: [] };
    this.#nextPreview = this.now() + PREVIEW_MS;
  }

  /** The user finished: read the rest and send the whole text. */
  finish(id: string): void {
    const turn = this.#turn;
    if (turn?.id !== id) return;
    try {
      this.#read(turn);
      this.post({ type: "speech.final", id, text: turn.text.join(" ") });
    } finally {
      this.#end();
    }
  }

  /** Forget the turn; nothing is read or sent. */
  cancel(id: string): void {
    if (this.#turn?.id === id) this.#end();
  }

  /** One message from the audio page. */
  sound(data: unknown): void {
    if (!isSoundFrame(data)) return;
    const turn = this.#turn;
    if (!turn) {
      const now = this.now();
      if (now - this.#endedAt < LATE_SOUND_MS || now - this.#reportedAt < REPORT_MS) return;
      this.#reportedAt = now;
      return this.post({ type: "speech.unexpected_sound" });
    }
    const frame = new Float32Array(FRAME_SAMPLES);
    for (let i = 0; i < FRAME_SAMPLES; i++) frame[i] = data[i]! / 32768;
    this.#vad.acceptWaveform(frame);
    const talking = this.#vad.isDetected();
    this.#spoken ||= talking;
    this.#piece.set(frame, this.#length);
    this.#length += FRAME_SAMPLES;

    const full = this.#length + FRAME_SAMPLES > MAX_PIECE_SAMPLES;
    if (full || (this.#length >= PIECE_SAMPLES && !talking)) {
      this.#read(turn);
      if (turn.text.length > 0) this.#partial(turn, "");
    } else if (this.#spoken && this.now() >= this.#nextPreview) {
      const started = this.now();
      this.#partial(turn, this.engine.transcribe(this.#piece.slice(0, this.#length), turn.language, true));
      // Never more than a third of the time, so the sound that queued up meanwhile is caught up with.
      this.#nextPreview = this.now() + Math.max(PREVIEW_MS, 2 * (this.now() - started));
    }
  }

  #partial(turn: { id: string; text: string[] }, rest: string): void {
    this.post({ type: "speech.partial", id: turn.id, text: [...turn.text, rest].filter(Boolean).join(" ") });
  }

  #read(turn: { language: VoiceLanguage; text: string[] }): void {
    const text = this.#spoken ? this.engine.transcribe(this.#piece.slice(0, this.#length), turn.language) : "";
    if (text) turn.text.push(text);
    this.#clear();
  }

  #clear(): void {
    this.#piece.fill(0);
    this.#length = 0;
    this.#spoken = false;
  }

  #end(): void {
    this.#clear();
    // Also empties the voice detector's own copy of the sound.
    this.#vad.reset();
    this.#turn = undefined;
    this.#endedAt = this.now();
  }
}
