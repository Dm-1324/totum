import type { ModelToolDef } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { untriedDemands } from "./demands.js";

const tools = ["app_open", "app_close", "files_open", "reminder_set", "media_control", "clipboard_write", "system_status"].map(
  (name): ModelToolDef => ({ name, description: name, parameters: {} }),
);
const ordered = (text: string) => untriedDemands(text, [], tools);

describe("untriedDemands", () => {
  it.each([
    // As speech to text writes it, and as people type it.
    ["Open Microsoft Store.", "app.open"],
    ["Open Brave.", "app.open"],
    ["open brave", "app.open"],
    ["Hey Totum, open Brave please", "app.open"],
    ["Can you open Brave?", "app.open"],
    ["notepad khol do", "app.open"],
    ["notepad kholo", "app.open"],
    ["calculator open karo", "app.open"],
    ["नोटपैड खोल दो", "app.open"],
    ["नोटपैड खोलो।", "app.open"],
    ["कैलकुलेटर ओपन कर दो", "app.open"],
    ["Close Notepad.", "app.close"],
    ["please close notepad", "app.close"],
    ["quit Brave", "app.close"],
    ["notepad band karo", "app.close"],
    ["chrome close kar do", "app.close"],
    ["नोटपैड बंद कर दो", "app.close"],
    ["gaana band karo", "media.control"],
    ["Set a timer for 5 minutes", "reminder.set"],
    ["Remind me to open Brave at 5", "reminder.set"],
    ["2 minute ka timer lagao", "reminder.set"],
    ["mujhe 5 baje yaad dilana", "reminder.set"],
    ["दो मिनट का टाइमर लगा दो", "reminder.set"],
    ["Pause the music.", "media.control"],
    ["Turn up the volume", "media.control"],
    ["volume kam karo", "media.control"],
    ["gaana chala do", "media.control"],
    ["आवाज़ बढ़ा दो", "media.control"],
    ["Copy that", "clipboard.write"],
    ["ise copy kar do", "clipboard.write"],
  ])("%s", (text, id) => expect(ordered(text)).toEqual([id]));

  it("finds each order in one message, and only the ones nothing tried", () => {
    const text = "open notepad and set a timer for 2 minutes";
    expect(ordered(text)).toEqual(["app.open", "reminder.set"]);
    expect(untriedDemands(text, [{ capability: "app.open", input: {}, ok: false }], tools)).toEqual(["reminder.set"]);
    // Opening it isn't closing it.
    expect(untriedDemands("close notepad", [{ capability: "app.open", input: {}, ok: true }], tools)).toEqual(["app.close"]);
    // A file is opened in the same words.
    expect(untriedDemands("open report.pdf", [{ capability: "files.open", input: {}, ok: true }], tools)).toEqual([]);
  });

  it.each([
    "What's my battery?",
    "How do I open Task Manager?",
    "Is Notepad open?",
    "Don't open Brave",
    "notepad mat kholo",
    "notepad kaise khole",
    "notepad khul gaya",
    "notepad khol diya",
    "timer laga diya kya",
    "Thanks",
    "Don't close Notepad",
    "timer band karo",
    "laptop band karo",
    "close the tab",
    "The shop is close to home",
    "I opened Brave yesterday",
    "Tell me about open source",
    "Start with the first one",
    "Write an email about how we open the store",
    "Play chess with me",
    "Stop.",
    "copy the files to Desktop",
    "नोटपैड खोल दिया",
    "बैटरी कितनी है",
  ])("not an order: %s", (text) => expect(ordered(text)).toEqual([]));

  it("asks for nothing Totum wasn't given", () => expect(untriedDemands("open brave", [], [])).toEqual([]));
});
