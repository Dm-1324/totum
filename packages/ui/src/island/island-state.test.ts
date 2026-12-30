import { describe, expect, it } from "vitest";
import { type IslandInputs, islandState } from "./island-state.js";

const idle: IslandInputs = { asking: false, approved: false, open: false, busy: false, speaking: false, reading: false, muted: false, step: undefined, done: false };

describe("islandState", () => {
  it.each<[Partial<IslandInputs>, string]>([
    [{}, "rest"],
    [{ done: true }, "done"],
    [{ busy: true, done: true }, "think"],
    [{ reading: true, done: true }, "think"],
    [{ busy: true, step: "Opening an app" }, "act"],
    [{ open: true, busy: true }, "open"],
    [{ approved: true, open: true }, "approved"],
    [{ asking: true, approved: true, open: true, busy: true }, "ask"],
  ])("%o -> %s", (inputs, state) => {
    expect(islandState({ ...idle, ...inputs })).toBe(state);
  });
});

describe("speaking", () => {
  it("shows while Totum talks, but never over a question, the open view or a running task", () => {
    expect(islandState({ ...idle, speaking: true, done: true })).toBe("speak");
    expect(islandState({ ...idle, speaking: true, open: true })).toBe("open");
    expect(islandState({ ...idle, speaking: true, asking: true })).toBe("ask");
    expect(islandState({ ...idle, speaking: true, busy: true })).toBe("think");
  });
});
