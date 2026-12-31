import { PRODUCTION_CAPABILITY_SPECS, REPLY_LANGUAGES } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { failuresOf, outcomeOf } from "./outcomes.js";

const refused = (capability: string, input: Record<string, unknown> = {}, code = "not_granted") => ({ capability, input, ok: false, code });

describe("outcomes in plain words", () => {
  it.each([
    ["english", "Didn't open Camera - you said no."],
    ["hinglish", "Camera nahi khola - aapne mana kiya."],
    ["hindi", "Camera नहीं खोला - आपने मना किया।"],
  ] as const)("a refusal in %s", (language, line) => {
    for (const code of ["not_granted", "rejected"]) {
      expect(failuresOf([refused("app.open", { name: "camera" }, code)], language)).toBe(line);
    }
  });

  it.each([
    ["english", "Didn't close Notepad - it's still open and may be asking you to save."],
    ["hinglish", "Notepad band nahi kiya - ye abhi khula hai, shayad save karne ka pooch raha hai."],
    ["hindi", "Notepad बंद नहीं किया - यह अभी खुला है, शायद सेव करने का पूछ रहा है।"],
  ] as const)("an app that stayed open, in %s", (language, line) => {
    expect(failuresOf([refused("app.close", { name: "notepad" }, "still_open")], language)).toBe(line);
  });

  it("never shows an id or a code for a capability that ships", () => {
    for (const { id } of PRODUCTION_CAPABILITY_SPECS) {
      for (const language of REPLY_LANGUAGES) {
        for (const code of ["not_granted", "app_not_found", "app_not_running", "system_app", "some_new_code"]) {
          expect(failuresOf([refused(id, {}, code)], language)).not.toMatch(/\w\.\w|_|undefined/);
        }
      }
    }
  });

  it("says you said no only when the user did", () => {
    for (const code of ["approval_timeout", "app_not_found", "constructor", "run_failed"]) {
      expect(failuresOf([refused("app.open", { name: "x" }, code)], "english")).not.toMatch(/you said no|function/);
    }
  });

  it("doesn't call an unconfirmed step undone", () => {
    expect(outcomeOf(refused("reminder.set", {}, "verify_failed"), "english")).toBe("Set the reminder - but Totum couldn't confirm it");
  });

  it("keeps several failures on one line, each once, and an app's name short", () => {
    const line = failuresOf(
      [refused("app.open", { name: `a\n\u202E${"b".repeat(90)}` }), refused("media.control", { action: "volume_up" }), refused("media.control", { action: "mute" })],
      "english",
    );
    expect(line).toBe(`Didn't open A ${"b".repeat(38)} - you said no. Didn't change the volume - you said no.`);
  });
});
