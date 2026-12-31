import { PRODUCTION_CAPABILITY_SPECS } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { abilitiesAnswer, asksAbilities } from "./abilities.js";
import { toolDefs } from "./tools.js";

describe("asksAbilities", () => {
  it.each([
    "what can you do?",
    "What can you do for me",
    "Hey Totum, what all can you do? Tell me in short",
    "tell me what you can do",
    "what are you capable of?",
    "What are your features?",
    "what can you help me with",
    "tum kya kya kar sakte ho? short mein batao",
    "aap kya kar sakte hain",
    "tum mere liye kya kar sakte ho",
    "kya kya kar sakte ho",
    "aap meri kya madad kar sakte ho?",
    "तुम क्या कर सकते हो?",
    "आप मेरे लिए क्या-क्या कर सकते हैं, संक्षेप में बताओ",
  ])("yes: %s", (text) => expect(asksAbilities(text)).toBe(true));

  it.each([
    "",
    "ok",
    "what can you do about my slow wifi",
    "what can you do? also open notepad",
    "can you open camera?",
    "what do you think",
    "what is my battery",
    "what can I do today",
    "what is the computer",
    "kya kar rahe ho",
    "battery kitna hai",
    "kya tum camera khol sakte ho",
    "aaj kya karna hai",
    "notepad khol do",
    "आज क्या करना है",
  ])("no: %s", (text) => expect(asksAbilities(text)).toBe(false));
});

describe("abilitiesAnswer", () => {
  it("lists exactly the tools offered", () => {
    const tools = toolDefs(PRODUCTION_CAPABILITY_SPECS);
    expect(abilitiesAnswer(tools, "english")).toBe(
      "I can check your battery and disk space, open apps, close apps, control the volume and music, set timers and reminders, find files in Documents, Downloads and Desktop, list folders, read PDFs, Word and text files, read your clipboard, copy text for you, open files and see which app you're in.",
    );
    expect(abilitiesAnswer(tools.filter((t) => t.name === "app_open"), "hinglish")).toBe("Main ye kar sakta hoon: apps kholna.");
    expect(abilitiesAnswer([], "english")).toBeUndefined();
  });
});
