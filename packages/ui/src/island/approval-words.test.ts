import { describe, expect, it } from "vitest";
import { APPROVAL_WORDS } from "./approval-words.js";

describe("the tier line of a question", () => {
  it.each([
    ["english", "Tier 1 · low risk", "Tier 1 · can be undone"],
    ["hinglish", "Tier 1 · kam risk", "Tier 1 · wapas ho sakta hai"],
    ["hindi", "टियर 1 · कम जोखिम", "टियर 1 · वापस हो सकता है"],
  ] as const)("promises an undo only where there is one, in %s", (language, lowRisk, undoable) => {
    const { tier } = APPROVAL_WORDS[language];
    for (const id of ["app.open", "app.close", "files.open", "media.control", "some.new"]) expect(tier(1, id)).toBe(lowRisk);
    for (const id of ["reminder.set", "clipboard.write"]) expect(tier(1, id)).toBe(undoable);
    // A risky entry, raised to tier 2, keeps its own words.
    expect(tier(2, "app.close")).not.toBe(lowRisk);
  });
});
