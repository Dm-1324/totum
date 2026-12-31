// Checks a reply for "I can't do that" about something an offered tool does: the
// model once found a file, then said it couldn't read it without calling
// files.read. Like an unsupported action claim (claims.ts), such a sentence gets
// one retry to really do it, and never reaches the user.
//
// Pattern lists, English, Hinglish and Devanagari. Only for a tool this task never
// called: after a real attempt, what went wrong is outcomes.ts's to say.
import type { ModelToolDef } from "@totum/shared";
import { clausesOf, sentencesOf, type Step } from "./claims.js";
import { capabilityFor } from "./tools.js";

const re = (latin: string, devanagari: string) => new RegExp(`\\b(?:${latin})\\b|${devanagari}`, "iu");

/** "I can't", "I'm unable to", "I don't have access", "nahi kar sakta": Totum about itself. */
const CANNOT = new RegExp(
  String.raw`\b(?:i|we|totum)\b(?:\s+\w+)?\s+(?:can't|cannot|can not|couldn't|could not|(?:am|are|is|was) (?:not able|unable)|(?:do|does|did)(?:n't| not) (?:\w+ )?have)\b` +
    String.raw`|\bi'm (?:\w+ )?(?:not able|unable)\b|^(?:sorry\s+)?(?:can't|cannot|unable to)\b` +
    String.raw`|\b(?:nahi|nahin|nhi)\b.*\b(?:sakt[aei]|paun?ga|paungi|paa?ta|paa?ti|paya|payi)\b|\b(?:sakt[aei]|pa)\s+(?:nahi|nahin|nhi)\b` +
    String.raw`|(?:नहीं|नही).*(?:सकत|पाऊ|पाता|पाती|पाया)|सकत[ाेी]\s*(?:नहीं|नही)`,
  "iu",
);

const FILE = "files?|pdfs?|documents?|docs?|docx|contents?|text|notes?|folders?";
const D_FILE = "फ़ाइल|फाइल|पीडीएफ|डॉक्यूमेंट|दस्तावेज़";
/** Things no tool reads: "I can't read your emails" is true. */
const ELSEWHERE = re("e-?mails?|mails?|messages?|chats?|web ?sites?|web ?pages?|pages?|links?|urls?|online|internet|screen|images?|photos?|pictures?|scans?|scanned|videos?|passwords?", "ईमेल|मेल|मैसेज|वेबसाइट|स्क्रीन|फोटो|फ़ोटो|पासवर्ड");

interface Tool {
  /** All have to match the clause that says "can't". */
  asks: readonly RegExp[];
  not?: RegExp;
}

const OPENS = re("open|khol\\w*", "खोल");

const TOOLS: Record<string, Tool> = {
  "files.read": {
    asks: [
      re("read|access|view|see|open|look (?:at|in|into|inside)|summari[sz]e|analy[sz]e|extract|padh\\w*|dekh\\w*|khol\\w*", "पढ़|पढ़|देख|खोल"),
      re(`${FILE.replace("|folders?", "")}|inside`, D_FILE),
    ],
    not: ELSEWHERE,
  },
  "files.open": { asks: [OPENS, re(FILE, D_FILE)], not: ELSEWHERE },
  "files.search": {
    asks: [re("search|find|locate|look for|browse|access|dhoo?ndh\\w*|khoj\\w*", "ढूँढ|ढूंढ|खोज"), re(`${FILE}|downloads|desktop|computer|pc`, `${D_FILE}|कंप्यूटर`)],
    not: ELSEWHERE,
  },
  "files.list": {
    asks: [re("list|see|view|browse|look (?:in|into|inside)|dekh\\w*", "देख"), re("folders?|director(?:y|ies)|downloads|desktop", "फ़ोल्डर|फोल्डर")],
    not: ELSEWHERE,
  },
  "clipboard.read": {
    asks: [re("read|see|access|view|check|padh\\w*|dekh\\w*", "पढ़|पढ़|देख"), re("clipboard|(?:you|have) copied", "क्लिपबोर्ड")],
  },
  "clipboard.write": {
    asks: [re("copy|put|place|write|clipboard", "कॉपी|क्लिपबोर्ड"), re("copy|clipboard", "कॉपी|क्लिपबोर्ड")],
    not: re("(?:files?|folders?|read|see|access|view|padh\\w*|dekh\\w*)", "फ़ाइल|फाइल|पढ़|पढ़|देख"),
  },
  "context.active": {
    asks: [re("see|tell|know|check|detect|access|dekh\\w*|bata\\w*", "देख|बता"), re("(?:which|what|active|current|foreground|open) (?:app|application|window|program)s?|window titles?|(?:kaun ?s[ai]|konsi?|kis) (?:app|window)", "(?:कौन सा|कौनसा|किस) ऐप|विंडो")],
  },
  "app.close": {
    asks: [re("close|quit|exit|band", "बंद")],
    not: re("tabs?|files?|folders?|timers?|reminders?|alarms?|music|songs?|wi-?fi|bluetooth|computer|laptop|pc|force\\w*", "टैब|फ़ाइल|फाइल|टाइमर|कंप्यूटर|लैपटॉप|गान"),
  },
  "reminder.set": {
    asks: [re("set|create|start|add|remind|laga\\w*", "लगा|सेट|याद"), re("timers?|reminders?|alarms?|remind", "टाइमर|रिमाइंडर|अलार्म|याद")],
    not: re("cancel|delete|remove|stop|change|repeat\\w*|recurring", "कैंसल|हटा|बंद"),
  },
  "media.control": {
    asks: [re("change|control|adjust|turn|increase|decrease|raise|lower|mute|pause|skip|badha\\w*|kam", "बढ़ा|बढ़ा|कम|बदल"), re("volume|sound|music|playback|media|awaa?z", "वॉल्यूम|आवाज|आवाज़|म्यूज़िक")],
  },
  "system.status": {
    asks: [re("check|see|read|access|tell|know|dekh\\w*|bata\\w*", "देख|बता|चेक"), re("battery|disk space|storage|cpu|memory usage|uptime", "बैटरी|डिस्क|स्टोरेज")],
  },
};

/** "I found it, but can't read it directly": "it" is a file once a search in this task found some. */
const READS_IT = /\b(?:read|view|open|summari[sz]e|access)\s+(?:it|them|this|that)\b|\b(?:ise|isko|use|usko)\b.*\b(?:padh|khol)|(?:इसे|इसको|उसे).*(?:पढ़|पढ़|खोल)/iu;

export interface Inability {
  /** The reply without the sentences that deny a tool. */
  kept: string;
  /** Capabilities denied though offered and never tried, each once. */
  denied: string[];
}

/** Sentences of `reply` that say Totum can't do what one of `tools` does. */
export function checkInability(reply: string, steps: readonly Step[], tools: readonly ModelToolDef[]): Inability {
  const untried = tools
    .map((tool) => capabilityFor(tool.name, tools)!)
    .filter((id) => Object.hasOwn(TOOLS, id) && !steps.some((s) => s.capability === id));
  const found = steps.some((s) => s.ok && (s.capability === "files.search" || s.capability === "files.list"));
  const denied = new Set<string>();
  const kept = sentencesOf(reply).filter((sentence) => {
    // One tool per sentence, the first that fits: naming one is enough to try it.
    for (const clause of clausesOf(sentence)) {
      if (!CANNOT.test(clause)) continue;
      const id = untried.find((capability) => {
        const { asks, not } = TOOLS[capability]!;
        if (not?.test(clause)) return false;
        return asks.every((p) => p.test(clause)) || (capability === "files.read" && found && READS_IT.test(clause));
      });
      if (!id) continue;
      denied.add(id);
      // "I can't open the PDF" may be about reading it or showing it: name both.
      if (id === "files.read" && OPENS.test(clause) && untried.includes("files.open")) denied.add("files.open");
      return false;
    }
    return true;
  });
  return { kept: kept.join("").trim(), denied: [...denied] };
}
