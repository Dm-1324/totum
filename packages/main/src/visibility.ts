// Whether the island is on screen. A full-screen app hides it, except while it
// has something for the user: a question, a summons, or a talk from the key
// press until its answer has been shown.
import type { Log } from "@totum/shared";

export interface VisibilityDeps {
  /** Why it has to stay on screen now, if it has to. */
  needed: () => string | undefined;
  log: Log;
}

export class IslandVisibility {
  #fullscreen = false;
  #summoned = false;
  #last = true;

  constructor(private readonly d: VisibilityDeps) {}

  /** The user asked for it: the hotkey, the tray or the talk key. */
  summon(): void {
    this.#summoned = true;
  }

  /** Back at its resting size. Thinking has that size too, so something may still be coming. */
  rested(): void {
    if (this.d.needed() === undefined) this.#summoned = false;
  }

  setFullscreen(active: boolean): void {
    this.#fullscreen = active;
    if (this.d.needed() === undefined) this.#summoned = false;
    this.d.log("info", "main: fullscreen.changed", { active });
  }

  visible(): boolean {
    const why = !this.#fullscreen ? "no full-screen app" : this.#summoned ? "summoned" : this.d.needed();
    const now = why !== undefined;
    if (now !== this.#last) {
      this.#last = now;
      this.d.log("info", now ? "main: island shown" : "main: island hidden", { why: why ?? "a full-screen app is in front" });
    }
    return now;
  }
}
