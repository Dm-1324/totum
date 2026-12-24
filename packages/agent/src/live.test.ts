import type { ModelToolDef } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { unreadLive } from "./live.js";

const tools: ModelToolDef[] = ["context_active", "system_status", "clipboard_read", "app_open"].map((name) => ({
  name,
  description: name,
  parameters: { type: "object", properties: {} },
}));
const ask = (text: string) => unreadLive(text, [], tools);

describe("unreadLive", () => {
  it.each([
    ["which app am I in?", "context.active"],
    ["What app is this window?  which window is this", "context.active"],
    ["what's open right now?", "context.active"],
    ["what am I looking at", "context.active"],
    ["main kis app mein hoon?", "context.active"],
    ["abhi konsa app khula hai", "context.active"],
    ["kya khula hai", "context.active"],
    ["मैं किस ऐप में हूँ?", "context.active"],
    ["battery kitna hai", "system.status"],
    ["how much battery is left?", "system.status"],
    ["what's my battery", "system.status"],
    ["am I charging?", "system.status"],
    ["disk space kitni bachi hai", "system.status"],
    ["बैटरी कितनी है?", "system.status"],
    ["what's on my clipboard?", "clipboard.read"],
    ["what did I copy", "clipboard.read"],
    ["clipboard mein kya hai", "clipboard.read"],
    ["maine kya copy kiya", "clipboard.read"],
  ])("%s needs %s", (text, capability) => {
    expect(ask(text)).toEqual([capability]);
  });

  it.each([
    "copy that summary",
    "open notepad",
    "how do I save battery?",
    "what apps can you open?",
    "which app should I use for PDFs?",
    "what is a clipboard?",
    "find the PDF I downloaded this week",
    "notepad khol do",
  ])("%s is not a live-state question", (text) => {
    expect(ask(text)).toEqual([]);
  });

  it("is satisfied by any call to the tool in this task, and ignores tools not offered", () => {
    expect(unreadLive("battery kitna hai", [{ capability: "system.status", input: {}, ok: false }], tools)).toEqual([]);
    expect(unreadLive("which app am I in?", [], [])).toEqual([]);
  });
});
