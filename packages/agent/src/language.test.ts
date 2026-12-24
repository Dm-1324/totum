import type { ReplyLanguage } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { detectLanguage } from "./language.js";

describe("detectLanguage", () => {
  it.each<[ReplyLanguage, string]>([
    ["english", "Open Notepad"],
    ["english", "Do you know what time it is?"],
    ["english", "Remind me to call home in 5 minutes"],
    ["english", "notepad"],
    ["english", "What does accha mean?"],
    ["english", "What does नमस्ते mean in English?"],
    ["hinglish", "notepad khol do"],
    ["hinglish", "Notepad open karo"],
    ["hinglish", "battery kitna hai, notepad khol do, aur 2 minute ka timer lagao"],
    ["hinglish", "volume kam karo please"],
    ["hinglish", "timer set karo for 5 minutes"],
    ["hinglish", "accha"],
    ["hindi", "नोटपैड खोलो"],
    ["hindi", "Notepad खोलो"],
    ["hindi", "बैटरी कितनी है?"],
    ["hindi", "Visual Studio Code खोल दो"],
  ])("%s: %s", (language, text) => {
    for (const previous of ["english", "hinglish", "hindi"] as const) expect(detectLanguage(text, previous)).toBe(language);
  });

  it.each(["ok", "OK!", "thanks", "Thank you so much", "yes", "👍", "5", ""])("keeps the last language for %j", (text) => {
    for (const previous of ["english", "hinglish", "hindi"] as const) expect(detectLanguage(text, previous)).toBe(previous);
    expect(detectLanguage(text)).toBe("english");
  });
});
