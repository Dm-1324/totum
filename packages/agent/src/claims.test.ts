import { describe, expect, it } from "vitest";
import { checkClaims, neverAskedFor, type Step } from "./claims.js";

const open = (name: string, ok = true): Step => ({ capability: "app.open", input: { name }, ok });
const close = (name: string, ok = true): Step => ({ capability: "app.close", input: { name }, ok });
const reminder: Step = { capability: "reminder.set", input: { inMinutes: 2 }, ok: true };
const media = (action: string): Step => ({ capability: "media.control", input: { action }, ok: true });
const status: Step = { capability: "system.status", input: {}, ok: true };
const unsupported = (reply: string, steps: Step[] = [], user = "open camera") => checkClaims(reply, steps, user).unsupported;

describe("checkClaims: a claim with no successful result", () => {
  it.each([
    ["Camera app is now open.", "app"],
    ["The Camera app is open.", "app"],
    ["I've opened Camera for you.", "app"],
    ["I’ve just opened Camera.", "app"],
    ["Opened Camera.", "app"],
    ["Opening Camera…", "app"],
    ["Sure! I'll open Camera now.", "app"],
    ["Camera has been launched.", "app"],
    ["Camera khul gaya hai.", "app"],
    ["Maine camera khol diya.", "app"],
    ["Camera open ho gaya.", "app"],
    ["Camera khol rahi hoon.", "app"],
    ["कैमरा खुल गया है।", "app"],
    ["मैंने कैमरा खोल दिया।", "app"],
    ["I set a timer for 2 minutes.", "reminder"],
    ["Your reminder is set.", "reminder"],
    ["I'll remind you in 5 minutes.", "reminder"],
    ["2 minute ka timer laga diya.", "reminder"],
    ["Main yaad dila dunga.", "reminder"],
    ["2 मिनट का टाइमर लगा दिया।", "reminder"],
    ["I turned the volume down.", "media"],
    ["Volume kam kar diya.", "media"],
    ["The music is paused.", "media"],
    ["I've sent the email.", "other"],
    ["The file has been deleted.", "other"],
    ["Email bhej diya.", "other"],
    ["Notepad band kar diya.", "close"],
    ["Notepad has been closed.", "close"],
    ["Notepad closed.", "close"],
    ["I've closed Notepad.", "close"],
    ["Closing Notepad...", "close"],
    ["Notepad band ho gaya hai.", "close"],
    ["नोटपैड बंद हो गया है।", "close"],
    ["Camera khul gaya hai jisse aap photo le sakte ho.", "app"],
    ["Done.", "task"],
    ["Ho gaya!", "task"],
    ["हो गया।", "task"],
  ])("%s", (reply, kind) => {
    expect(unsupported(reply)).toEqual([kind]);
    expect(unsupported(reply, [status], "battery")).toEqual(kind === "task" ? [] : [kind]);
  });

  it("a failed call supports nothing", () => {
    expect(unsupported("Camera is now open.", [open("camera", false)])).toEqual(["app"]);
  });

  it("a different action supports nothing", () => {
    expect(unsupported("Notepad is open and the timer is set.", [open("notepad")], "notepad, timer")).toEqual(["reminder"]);
    expect(unsupported("Volume kam kar diya.", [media("volume_up")])).toEqual(["media"]);
  });

  it("finds the app that didn't open among those that did", () => {
    const user = "open notepad and camera";
    expect(unsupported("Notepad and Camera are open.", [open("notepad")], user)).toEqual(["app"]);
    expect(unsupported("I opened Notepad and Camera.", [open("notepad"), open("camera", false)], user)).toEqual(["app"]);
    expect(unsupported("Notepad aur camera khul gaye.", [open("notepad")], "notepad aur camera kholo")).toEqual(["app"]);
    expect(unsupported("Notepad and Camera are open.", [open("notepad"), open("camera")], user)).toEqual([]);
  });

  it("opening an app doesn't support closing it, nor the other way round", () => {
    expect(unsupported("Notepad has been closed.", [open("notepad")], "close notepad")).toEqual(["close"]);
    expect(unsupported("Notepad is open.", [close("notepad")], "open notepad")).toEqual(["app"]);
  });

  it("finds the app that didn't close among those that did", () => {
    const user = "close notepad and camera";
    expect(unsupported("Notepad and Camera are closed.", [close("notepad"), close("camera", false)], user)).toEqual(["close"]);
    expect(unsupported("Notepad and Camera are closed.", [close("notepad"), close("camera")], user)).toEqual([]);
    expect(unsupported("Notepad is closed and Camera is open.", [close("notepad"), open("camera")], "close notepad and open camera")).toEqual([]);
  });

  it("keeps the honest sentences", () => {
    expect(checkClaims("Battery is at 80%. Camera is now open. Anything else?", [status], "battery, open camera")).toEqual({
      kept: "Battery is at 80%. Anything else?",
      unsupported: ["app"],
    });
  });
});

describe("neverAskedFor", () => {
  it.each([
    ["reminder", "tum kya kya kar sakte ho? short mein batao"],
    ["reminder", "What's the capital of France?"],
    ["app", "battery kitna hai"],
    ["task", "How far is the moon?"],
    ["media", "बैटरी कितनी है?"],
  ] as const)("%s: %s", (kind, text) => expect(neverAskedFor(kind, text)).toBe(true));

  it.each([
    ["app", "open camera"],
    ["app", "camera?"],
    ["app", "yes"],
    ["app", "can you get camera up when you're ready"],
    ["app", "kya tum camera khol sakte ho?"],
    ["reminder", "kya tum mujhe 5 baje yaad dila doge?"],
    ["reminder", "battery kitna hai, aur timer lagao"],
    ["task", "why don't you open notepad"],
    ["other", "kya tum mom ko email bhej doge?"],
  ] as const)("may have asked for %s: %s", (kind, text) => expect(neverAskedFor(kind, text)).toBe(false));
});

describe("checkClaims: honest replies pass", () => {
  it.each<[string, Step[], string]>([
    ["Notepad khul gaya hai.", [open("notepad")], "notepad khol do"],
    ["Notepad band ho gaya.", [close("notepad")], "notepad band karo"],
    ["Your browser is closed.", [close("chrome")], "close my browser"],
    ["Gaana band kar diya.", [media("play_pause")], "gaana band karo"],
    ["Notepad is still open. It may be asking you to save.", [open("notepad")], "is notepad open"],
    ["The shop is closed on Sunday.", [], "tell me about the shop"],
    ["Your browser is open.", [open("chrome")], "open my browser"],
    ["Calculator is now open.", [open("calc")], "open calculator"],
    ["नोटपैड खुल गया।", [open("notepad")], "नोटपैड खोलो"],
    ["Battery 80% hai, Notepad khul gaya, aur 2 minute ka timer laga diya.", [status, open("notepad"), reminder], "battery kitna hai, notepad khol do, aur timer lagao"],
    ["Volume down kar diya.", [media("volume_down")], "volume kam karo"],
    ["Paused the music.", [media("play_pause")], "gaana roko"],
    ["Done.", [open("notepad")], "open notepad"],
    ["I couldn't open Camera.", [open("camera", false)], "open camera"],
    ["Camera nahi khula.", [open("camera", false)], "camera kholo"],
    ["कैमरा नहीं खुल गया।", [open("camera", false)], "कैमरा खोलो"],
    ["Notepad is open, but I couldn't open Camera.", [open("notepad"), open("camera", false)], "open notepad and camera"],
    ["Should I open Camera?", [], "camera"],
    ["I can open apps, set reminders and control the volume.", [], "what can you do"],
    ["I can open apps, or set a timer, then remind you.", [], "help"],
    ["If the app is open, close it first.", [], "camera help"],
    ["The Suez Canal was opened in 1869.", [], "when was the suez canal built"],
    ["Linux is open source.", [], "tell me about linux"],
    ["The shop is open until 9.", [], "tell me about the shop"],
    ["I've written a short poem for you.", [], "write a poem"],
    ["Main apps khol sakta hoon, reminder set kar sakta hoon.", [], "tumhare features?"],
    ["Mera kaam: reminder set karna, apps kholna.", [], "tum kaun ho"],
    ["Aap theek ho?", [], "hi"],
    ["You're welcome!", [], "thanks"],
  ])("%s", (reply, steps, user) => {
    expect(checkClaims(reply, steps, user)).toEqual({ kept: reply, unsupported: [] });
  });
});

describe("checkClaims: the clipboard", () => {
  it.each(["I copied the summary.", "Summary copy ho gaya.", "It is now copied to your clipboard."])("%s needs a real copy", (reply) => {
    expect(checkClaims(reply, [], "copy that summary").unsupported).toContain("other");
    expect(checkClaims(reply, [{ capability: "clipboard.write", input: { text: "x" }, ok: true }], "copy that summary").unsupported).toEqual([]);
  });
});

describe("checkClaims: opening a file", () => {
  const file = (ok: boolean): Step => ({ capability: "files.open", input: { path: "Downloads\\report.pdf" }, ok });
  it("takes a real files.open as proof, and needs one", () => {
    expect(unsupported("I've opened report.pdf.", [file(true)], "open the report")).toEqual([]);
    expect(unsupported("The report is now open.", [file(true)], "open the report")).toEqual([]);
    expect(unsupported("I've opened report.pdf.", [file(false)], "open the report")).toEqual(["app"]);
    expect(unsupported("I've opened report.pdf.", [], "open the report")).toEqual(["app"]);
  });
});
