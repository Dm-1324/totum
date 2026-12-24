import { describe, expect, it } from "vitest";
import type { Step } from "./claims.js";
import { dropReasons } from "./reasons.js";

const open = (name: string, code?: string): Step => ({ capability: "app.open", input: { name }, ok: !code, ...(code ? { code } : {}) });
const status: Step = { capability: "system.status", input: {}, ok: true };
const store = open("Microsoft Store", "not_granted");
const camera = open("camera", "not_granted");

describe("dropReasons", () => {
  it.each([
    ["Microsoft Store is not available.", store],
    ["Microsoft Store needs an update first.", store],
    ["Sorry, the app couldn't be found. It may have been removed.", store],
    ["Camera nahi khul paya kyunki permission nahi hai.", camera],
    ["Nahi khul paya.", camera],
    ["Camera uplabdh nahi hai. Shayad install nahi hai.", camera],
    ["कैमरा उपलब्ध नहीं है।", camera],
    ["माफ़ कीजिए, कैमरा नहीं खुल पाया।", camera],
    ["Your reminder couldn't be saved.", { capability: "reminder.set", input: {}, ok: false, code: "run_failed" } as Step],
  ])("drops: %s", (reply, step) => expect(dropReasons(reply, [step])).toBe(""));

  it.each<[string, Step[], string]>([
    ["Battery is at 80%. Camera is not available.", [status, camera], "Battery is at 80%."],
    ["Battery is not charging. Camera is blocked.", [status, camera], "Battery is not charging."],
    ["Notepad is open, but I couldn't open Camera.", [open("notepad"), camera], "Notepad is open."],
    ["Notepad khul gaya, lekin camera nahi khula.", [open("notepad"), camera], "Notepad khul gaya."],
    ["नोटपैड खुल गया, लेकिन कैमरा नहीं खुला।", [open("notepad"), camera], "नोटपैड खुल गया।"],
    ["Microsoft Word is open. Microsoft Store is unavailable.", [open("Microsoft Word"), store], "Microsoft Word is open."],
    ["Paris. The moon is not a planet.", [camera], "Paris. The moon is not a planet."],
    ["Theek hai.", [camera], "Theek hai."],
    ["Which one: Chrome or Chrome Beta?", [open("chrome", "app_ambiguous")], "Which one: Chrome or Chrome Beta?"],
    ["I found Chrome and Chrome Beta. Which one?", [open("chrome", "app_ambiguous")], "I found Chrome and Chrome Beta. Which one?"],
    ["Camera is not available.", [open("notepad")], "Camera is not available."],
  ])("keeps the rest: %s", (reply, steps, kept) => expect(dropReasons(reply, steps)).toBe(kept));
});
