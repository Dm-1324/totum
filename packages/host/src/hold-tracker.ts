// Turns "which keys are down" into "talk", "dictate" or nothing. Dictation's
// keys usually include talk's, so talk may grow into dictation, but letting go
// of one dictation key must not turn the rest into talk.
import type { Hold, HoldKey, VoiceKeySettings } from "@totum/shared";

export class HoldTracker {
  #hold: Hold | null = null;
  /** A hold just ended with some keys still down: nothing starts until they are all up. */
  #ending = false;

  constructor(private readonly keys: Pick<VoiceKeySettings, "talk" | "dictate">) {}

  /** Ends the hold now. Nothing starts again until every key is up. */
  cancel(): void {
    this.#hold = null;
    this.#ending = true;
  }

  update(down: ReadonlySet<HoldKey>): Hold | null {
    const all = (combo: readonly HoldKey[]) => combo.every((key) => down.has(key));
    const { talk, dictate } = this.keys;
    if (this.#ending) {
      if (down.size > 0) return null;
      this.#ending = false;
    }
    const talking = all(talk);
    const dictating = all(dictate);
    if (this.#hold === null) {
      // Both fit: the longer combination is the one meant.
      this.#hold = talking && dictating ? (dictate.length >= talk.length ? "dictate" : "talk") : dictating ? "dictate" : talking ? "talk" : null;
    } else if (this.#hold === "talk" && dictating && dictate.length > talk.length) {
      this.#hold = "dictate";
    } else if (!(this.#hold === "talk" ? talking : dictating)) {
      this.#hold = null;
      this.#ending = down.size > 0;
    }
    return this.#hold;
  }
}
