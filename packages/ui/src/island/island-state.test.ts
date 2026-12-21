import { describe, expect, it } from "vitest";
import { type IslandInputs, islandState } from "./island-state.js";

const idle: IslandInputs = { asking: false, approved: false, open: false, busy: false, step: undefined, done: false };

describe("islandState", () => {
  it.each<[Partial<IslandInputs>, string]>([
    [{}, "rest"],
    [{ done: true }, "done"],
    [{ busy: true, done: true }, "think"],
    [{ busy: true, step: "Opening an app" }, "act"],
    [{ open: true, busy: true }, "open"],
    [{ approved: true, open: true }, "approved"],
    [{ asking: true, approved: true, open: true, busy: true }, "ask"],
  ])("%o -> %s", (inputs, state) => {
    expect(islandState({ ...idle, ...inputs })).toBe(state);
  });
});
