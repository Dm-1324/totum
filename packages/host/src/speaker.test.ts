import type { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { openDb } from "./db.js";
import { SPEECH_SCRIPT, type Voice, windowsVoice } from "./os/speech.js";
import { MAX_SPOKEN_CHARS, Speaker, spoken } from "./speaker.js";

function setup(db = openDb(":memory:")) {
  const said: Array<{ text: string; hindi: boolean; stopped: boolean; end: () => void }> = [];
  const states: boolean[] = [];
  const voice: Voice = (text, hindi, ended) => {
    const u = { text, hindi, stopped: false, end: ended };
    said.push(u);
    return { stop: () => ((u.stopped = true), ended()) };
  };
  return { db, said, states, speaker: new Speaker(db, voice, (a) => states.push(a), () => {}) };
}

describe("Speaker", () => {
  it("is off until switched on, and the choice is saved", () => {
    const a = setup();
    a.speaker.say("Hello", "english");
    expect(a.speaker.on).toBe(false);
    expect(a.said).toEqual([]);
    a.speaker.set(true);
    expect(setup(a.db).speaker.on).toBe(true);
  });

  it("speaks, says when it starts and ends, and picks Hindi for Hindi and Hinglish", () => {
    const { speaker, said, states } = setup();
    speaker.set(true);
    speaker.say("**Battery** is at `80%`", "english");
    said[0]!.end();
    speaker.say("Ho gaya.", "hinglish");
    speaker.say("हो गया।", "hindi");
    expect(said.map((u) => [u.text, u.hindi])).toEqual([["Battery is at 80%", false], ["Ho gaya.", true], ["हो गया।", true]]);
    // The newer reply cut off the older one, without a false "stopped speaking" between.
    expect(said[1]!.stopped).toBe(true);
    expect(states).toEqual([true, false, true, true]);
  });

  it.each(["stop", "off"])("%s silences it at once", (how) => {
    const { speaker, said, states } = setup();
    speaker.set(true);
    speaker.say("A long reply.", "english");
    if (how === "stop") speaker.stop();
    else speaker.set(false);
    expect(said[0]!.stopped).toBe(true);
    expect(states).toEqual([true, false]);
  });

  it("caps very long replies", () => {
    expect(spoken("a".repeat(9000))).toHaveLength(MAX_SPOKEN_CHARS);
  });
});

describe("windowsVoice", () => {
  it("puts the text on stdin only, and stop kills the process", () => {
    const run = { args: [] as string[], input: "", killed: false };
    const child = Object.assign(new EventEmitter(), {
      stdin: { on: () => {}, end: (input: string) => void (run.input = input) },
      kill: () => void (run.killed = true),
    });
    const start = ((_program: string, args: string[]) => ((run.args = args), child)) as unknown as typeof spawn;
    let ends = 0;
    const text = `"; Remove-Item x; $(calc) नमस्ते`;
    windowsVoice(start)(text, true, () => ends++).stop();
    child.emit("exit");
    expect(run.args.at(-1)).toBe(SPEECH_SCRIPT);
    expect(run.args.join(" ")).not.toContain("calc");
    const [, language, encoded] = run.input.trim().split(" ");
    expect([language, Buffer.from(encoded!, "base64").toString("utf8")]).toEqual(["hi", text]);
    expect([run.killed, ends]).toEqual([true, 1]);
  });
});
