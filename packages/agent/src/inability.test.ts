import { PRODUCTION_CAPABILITY_SPECS } from "@totum/shared";
import { describe, expect, it } from "vitest";
import type { Step } from "./claims.js";
import { checkInability } from "./inability.js";
import { toolDefs } from "./tools.js";

const tools = toolDefs(PRODUCTION_CAPABILITY_SPECS);
const step = (capability: string, ok = true): Step => ({ capability, input: {}, ok });
const denied = (reply: string, steps: Step[] = [], offered = tools) => checkInability(reply, steps, offered).denied;

describe("checkInability", () => {
  it.each([
    ["I can't read its contents directly.", "files.read"],
    ["I’m unable to open the PDF.", "files.read"],
    ["I can't open the PDF.", "files.open"],
    ["I don't have access to your files.", "files.search"],
    ["Unfortunately, I cannot search your computer.", "files.search"],
    ["Main PDF nahi padh sakta.", "files.read"],
    ["मैं फ़ाइल नहीं पढ़ सकता।", "files.read"],
    ["I can't see your clipboard.", "clipboard.read"],
    ["I can't copy text for you.", "clipboard.write"],
    ["I can't close Notepad.", "app.close"],
    ["Main app band nahi kar sakta.", "app.close"],
    ["I can't set reminders.", "reminder.set"],
    ["I can't see which app you are using.", "context.active"],
    ["I cannot check your battery.", "system.status"],
  ])("%s denies %s", (reply, id) => {
    expect(denied(reply)).toContain(id);
  });

  it.each([
    "I can't read your emails.",
    "I can't open websites.",
    "I can't see your screen.",
    "I can't delete files yet.",
    "I can't copy files yet.",
    "I can't cancel timers yet.",
    "I can't close one browser tab yet.",
    "You can't read it without a password.",
    "I can read the file if you like.",
    "The moon is not a planet.",
    "Email bhejna abhi mere bas mein nahi hai.",
  ])("%s is left alone", (reply) => {
    expect(denied(reply)).toEqual([]);
  });

  it("takes 'it' for a file only after a search found some", () => {
    expect(denied("I can't read it directly.")).toEqual([]);
    expect(denied("I found a.pdf, but I can't read it directly.", [step("files.search")])).toEqual(["files.read"]);
  });

  it("leaves a tool that was really tried, or wasn't offered", () => {
    expect(denied("I can't read the file.", [step("files.read", false)])).toEqual([]);
    expect(denied("I can't read the file.", [], tools.filter((t) => t.name === "app_open"))).toEqual([]);
  });

  it("keeps the rest of the reply", () => {
    expect(checkInability("I found a.pdf. I can't read its contents directly.", [step("files.search")], tools).kept).toBe("I found a.pdf.");
  });
});
