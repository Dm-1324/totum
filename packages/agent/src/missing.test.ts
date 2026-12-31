import { describe, expect, it } from "vitest";
import { cannotDo, missingIn } from "./missing.js";

const tools = [{ name: "app_open", description: "", parameters: {} }];
const say = (text: string) => missingIn(text).missing.map((m) => m.words.english);

describe("missingIn", () => {
  it.each([
    ["can you take a selfie?", "take photos"],
    ["photo khinch do", "take photos"],
    ["kya tum meri photo le sakte ho?", "take photos"],
    ["screenshot le lo", "take screenshots"],
    ["स्क्रीनशॉट लो", "take screenshots"],
    ["mom ko message bhej do", "send emails or messages"],
    ["माँ को मैसेज भेजो", "send emails or messages"],
    ["cancel the timer", "cancel timers or reminders"],
    ["wifi band karo", "change Wi-Fi, Bluetooth or brightness"],
    ["laptop band kar do", "shut down, restart or lock the computer"],
    ["delete this file", "delete, move or rename files"],
    ["install spotify", "install or remove apps"],
    ["close this tab", "close one browser tab"],
  ])("%s", (text, words) => {
    expect(say(text)).toEqual([words]);
    expect(missingIn(text).only).toBe(true);
  });

  it.each([
    "open camera",
    "camera kholo",
    "photos app kholo",
    "gaana band karo",
    "turn the volume down",
    "How do I take a photo?",
    "photo kaise le",
    "can i delete this file",
    "write a message to send to mom",
    "remind me to send the email in 5 minutes",
    "email bhejna yaad dila dena",
    "don't close notepad",
    "please close notepad",
    "notepad band karo",
    "नोटपैड बंद करो",
    "is my wifi on?",
    "ye file kya hai",
    "when does the shop close",
    "2 minute ka timer lagao",
    "बैटरी कितनी है",
  ])("nothing missing: %s", (text) => expect(say(text)).toEqual([]));

  it("knows when the message asks for more", () => {
    expect(missingIn("battery kitna hai aur photo lo").only).toBe(false);
    expect(missingIn("open camera and take a photo").only).toBe(false);
  });
});

describe("cannotDo", () => {
  it("offers an app only when it can open one and wasn't asked to already", () => {
    const { missing } = missingIn("take a photo");
    expect(cannotDo(missing, tools, "take a photo", "english")).toBe("I can't take photos yet. Should I open Camera?");
    expect(cannotDo(missing, [], "take a photo", "english")).toBe("I can't take photos yet.");
    expect(cannotDo(missing, tools, "open camera and take a photo", "english")).toBe("I can't take photos yet.");
  });

  it.each([
    ["english", "I can't do that yet."],
    ["hinglish", "Ye abhi mere bas mein nahi hai."],
    ["hindi", "यह अभी मेरे बस में नहीं है।"],
  ] as const)("a general line in %s", (language, line) => expect(cannotDo([], tools, "x", language)).toBe(line));
});

describe("missingIn: what milestone 5 can do", () => {
  it.each(["find the PDF I downloaded this week and tell me what it's about", "copy that summary", "copy the document summary"])("%s is not refused", (text) => {
    expect(missingIn(text).missing).toEqual([]);
  });
});
