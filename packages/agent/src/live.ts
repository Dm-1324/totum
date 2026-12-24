// Questions about how the PC is right now (the active window, battery, the
// clipboard) can only be answered from a tool result of this task: the model once
// named the "PDF viewer app" from the conversation, without calling context.active.
//
// Pattern lists, English, Hinglish and Devanagari, matched on the user's words.
import type { ModelToolDef } from "@totum/shared";
import type { Step } from "./claims.js";
import { capabilityFor } from "./tools.js";

const re = (source: string) => new RegExp(source, "iu");
const APP = String.raw`(?:app|application|window|program|software)`;

const TOPICS: ReadonlyArray<{ capability: string; asks: readonly RegExp[] }> = [
  {
    capability: "context.active",
    asks: [
      re(String.raw`\b(?:which|what)(?:\s+is\s+the)?\s+${APP}\b.*\b(?:am i|is (?:this|that|open|active|focused|in front|running)|i'm|i am|do i have)\b`),
      re(String.raw`\b(?:what's|what is) (?:the )?(?:active|current|foreground|focused) ${APP}\b|\bwhat (?:is |'s )?(?:open|in front of me)\b|\bwhat's open\b|\bwhat (?:do i have|have i got) open\b|\bwhat am i (?:using|looking at|working (?:on|in))\b|\bwindow title\b`),
      re(String.raw`\b(?:kaun ?s[ai]|kons[aei]|kis)\s+(?:${APP}|screen)\b|\bkya (?:khula|open)\b|\b(?:khula|open) kya\b`),
      re("(?:कौन ?सा|कौन ?सी|किस)\\s*(?:ऐप|एप|विंडो|प्रोग्राम)|क्या (?:खुला|ओपन)"),
    ],
  },
  {
    capability: "system.status",
    asks: [
      re(String.raw`\b(?:battery|charging|disk space|free space|storage|cpu|ram|memory)\b.*\b(?:kitn[aie]|bach[ai]|left|level|percent(?:age)?|status|usage|full|hai)\b`),
      re(String.raw`\b(?:kitn[aie]|how much|how full|what(?:'s| is)(?: my| the)?|check|tell me|my)\b.*\b(?:battery|disk space|free space|storage|cpu|ram|memory usage|uptime)\b`),
      re(String.raw`\b(?:am i|is (?:it|the laptop|my laptop|the pc|my pc)) (?:still )?(?:charging|plugged in)\b|\bhow long has (?:my|the|this) (?:pc|laptop|computer) been on\b`),
      re("(?:बैटरी|डिस्क|स्टोरेज).*(?:कितन|है|बची|बचा)|कितन.*(?:बैटरी|जगह)"),
    ],
  },
  {
    capability: "clipboard.read",
    asks: [
      re(String.raw`\b(?:what|read|show|tell|check|see)\b.*\b(?:on|in|from)?\s*(?:my |the )?clipboard\b|\bwhat(?: did|'ve| have)? i (?:just )?(?:copy|copied)\b`),
      re(String.raw`\bclipboard\b.*\b(?:kya|padh\w*|dikha\w*|bata\w*)\b|\bkya copy (?:kiya|hua|kia)\b`),
      re("क्लिपबोर्ड.*(?:क्या|पढ़|पढ़|दिखा|बता)|क्या कॉपी"),
    ],
  },
];

/** General advice ("how do I save battery") is not about this moment. */
const GENERAL = /\b(?:how (?:do|can|to|should)|why|what is (?:a|an)|what does)\b|\bkaise\b|कैसे|क्यों/iu;

/** Capabilities the user asked about that are offered and that nothing in this task called. */
export function unreadLive(userText: string, steps: readonly Step[], tools: readonly ModelToolDef[]): string[] {
  if (GENERAL.test(userText)) return [];
  const offered = tools.map((tool) => capabilityFor(tool.name, tools)!);
  return TOPICS.filter((t) => offered.includes(t.capability) && t.asks.some((p) => p.test(userText)))
    .map((t) => t.capability)
    .filter((id) => !steps.some((s) => s.capability === id));
}
