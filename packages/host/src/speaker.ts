// "Speak replies": the saved setting (off by default) and the one utterance
// playing. Main sends every reply; whether it is said aloud is decided here.
import type { Log, ReplyLanguage } from "@totum/shared";
import type { Db } from "./db.js";
import type { Utterance, Voice } from "./os/speech.js";

const KEY = "speak_replies";
/** About two minutes of speech; a reply is a sentence or two. */
export const MAX_SPOKEN_CHARS = 2_000;

/** Markdown marks would be read out as words. */
export const spoken = (text: string) => text.replace(/[*_`#>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_SPOKEN_CHARS);

export class Speaker {
  #current: Utterance | undefined;

  constructor(
    private readonly db: Db,
    private readonly voice: Voice,
    private readonly changed: (active: boolean) => void,
    private readonly log: Log,
  ) {}

  get on(): boolean {
    return this.db.prepare("select value from settings where key = ?").get(KEY)?.["value"] === "1";
  }

  set(on: boolean): void {
    this.db
      .prepare("insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value")
      .run(KEY, on ? "1" : "0");
    if (!on) this.stop();
  }

  say(text: string, language: ReplyLanguage): void {
    const words = spoken(text);
    if (!this.on || !words) return;
    const previous = this.#current;
    this.#current = undefined;
    previous?.stop();
    let mine: Utterance | undefined;
    let over = false;
    const ended = () => {
      over = true;
      if (this.#current !== mine) return;
      this.#current = undefined;
      this.changed(false);
    };
    try {
      // Hinglish is read by the Hindi voice too, when there is one.
      mine = this.voice(words, language !== "english", ended);
    } catch (error) {
      this.log("warn", "host: couldn't speak the reply", { error: String(error) });
      return;
    }
    if (over) return void (previous && this.changed(false));
    this.#current = mine;
    this.changed(true);
  }

  stop(): void {
    const playing = this.#current;
    if (!playing) return;
    this.#current = undefined;
    playing.stop();
    this.changed(false);
  }
}
