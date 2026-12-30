import { describe, expect, it, vi } from "vitest";
import { createEngine, type Sherpa } from "./engine.js";

/** Each recognizer answers with its own text; `hindi` is the one with a moonshine model. */
function setup(texts: { hindi: string; english: string }) {
  const used: string[] = [];
  const sherpa = {
    version: "test",
    OfflineRecognizer: class {
      readonly #name: "hindi" | "english";
      constructor(config: { modelConfig?: { moonshine?: object } }) {
        this.#name = config.modelConfig?.moonshine ? "hindi" : "english";
      }
      createStream = () => ({ acceptWaveform: vi.fn() });
      decode = () => void used.push(this.#name);
      getResult = () => ({ text: ` ${texts[this.#name]} ` });
    },
    Vad: class {},
  } as unknown as Sherpa;
  return { engine: createEngine(sherpa, { vad: "v", hindi: "h", english: "e" }), used };
}
const sound = new Float32Array(1600);

describe("which model reads it", () => {
  it("auto keeps the Hindi model's answer when it holds Hindi script", () => {
    const { engine, used } = setup({ hindi: "battery कितना है", english: "Battery kitna hai" });
    expect(engine.transcribe(sound, "auto")).toBe("battery कितना है");
    expect(used).toEqual(["hindi"]);
  });

  it("auto takes English from the English model", () => {
    const { engine, used } = setup({ hindi: "open the not pad", english: "Open the notepad." });
    expect(engine.transcribe(sound, "auto")).toBe("Open the notepad.");
    expect(used).toEqual(["hindi", "english"]);
  });

  it("keeps the first answer if the English model heard nothing", () => {
    expect(setup({ hindi: "ok", english: "" }).engine.transcribe(sound, "auto")).toBe("ok");
  });

  it("a live preview runs one model only", () => {
    const { engine, used } = setup({ hindi: "open the not pad", english: "Open the notepad." });
    expect(engine.transcribe(sound, "auto", true)).toBe("open the not pad");
    expect(used).toEqual(["hindi"]);
  });

  it("a chosen language uses only its model", () => {
    const en = setup({ hindi: "है", english: "Hey" });
    expect(en.engine.transcribe(sound, "en")).toBe("Hey");
    expect(en.used).toEqual(["english"]);
    const hi = setup({ hindi: "okay", english: "Okay." });
    expect(hi.engine.transcribe(sound, "hi-hinglish")).toBe("okay");
    expect(hi.used).toEqual(["hindi"]);
  });
});
