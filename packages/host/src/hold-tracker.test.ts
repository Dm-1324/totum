import { DEFAULT_VOICE_KEY_SETTINGS, type HoldKey } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { HoldTracker } from "./hold-tracker.js";

const run = (steps: HoldKey[][], keys: ConstructorParameters<typeof HoldTracker>[0] = DEFAULT_VOICE_KEY_SETTINGS) => {
  const tracker = new HoldTracker(keys);
  return steps.map((down) => tracker.update(new Set(down)));
};
const CTRL: HoldKey[] = ["Right Ctrl"];
const BOTH: HoldKey[] = ["Right Ctrl", "Right Shift"];

describe("HoldTracker", () => {
  it("Right Ctrl talks", () => {
    expect(run([[], CTRL, CTRL, []])).toEqual([null, "talk", "talk", null]);
  });

  it("adding Right Shift turns talk into dictation; Right Shift alone does nothing", () => {
    expect(run([CTRL, BOTH, []])).toEqual(["talk", "dictate", null]);
    expect(run([["Right Shift"], BOTH])).toEqual([null, "dictate"]);
  });

  it("letting go of one dictation key ends it, and the other doesn't start talk", () => {
    expect(run([BOTH, CTRL, CTRL, [], CTRL])).toEqual(["dictate", null, null, null, "talk"]);
  });

  it("separate keys don't affect each other", () => {
    const keys = { talk: ["F8"], dictate: ["F9"] } satisfies { talk: HoldKey[]; dictate: HoldKey[] };
    expect(run([["F9"], [], ["F8"], ["F8", "F9"]], keys)).toEqual(["dictate", null, "talk", "talk"]);
  });
});
