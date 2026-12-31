// What a message tells Totum to do, whatever the model says about it. A request
// for an action is only done when a tool that does it was called: "I didn't try
// that" claims nothing, so the claim check (claims.ts) alone let it pass as done.
//
// Pattern lists, English, Hinglish and Devanagari, like claims.ts. Strict: a
// match means the message is an order, not that it mentions the word. A new
// capability that acts needs an entry here.
import type { ModelToolDef } from "@totum/shared";
import { ASKS_ENGLISH, clausesOf, D_TIMER, D_VOLUME, type Step, TIMER, TRACK, VOLUME } from "./claims.js";
import { capabilityFor } from "./tools.js";

const re = (...sources: string[]) => new RegExp(sources.join("|"), "iu");

const LEAD = String.raw`^\W*(?:(?:please|pls|plz|hey|hi|ok|okay|now|then|also|just|quickly|totum|(?:can|could|will|would) you|i want you to|go ahead and)\s+)*`;
/** "do", "de", "kar do", "karo", "karna": a Hinglish order. Never "diya", "gaya". */
const ORDER = String.raw`\s*(?:d(?:o|e|ena|ijiye|ijie|ijiyega)|(?:kar|kr)(?:\s*(?:do|de|na|dena|dijiye|dijie)|o|iye)?)\b`;
const D_ORDER = String.raw`\s*(?:दो|दे|दीजिए|दीजिये|देना|(?:कर)(?:\s*(?:दो|दे|दीजिए|देना)|ो|ना|िए)?)(?![\p{L}\p{M}])`;
const D_END = String.raw`(?:ो|ओ|िए|इए|ना)(?![\p{L}\p{M}])`;

const D_TRACK = "(?:गान[ाे]|म्यूज़िक|म्यूजिक|संगीत|वीडियो)";
const HAS_TIMER = re(TIMER, D_TIMER);
const HAS_MEDIA = re(TRACK, VOLUME, D_TRACK, D_VOLUME);

interface Demand {
  /** Any of these does it; the first names it to the user. */
  by: readonly string[];
  asks: RegExp;
  not?: RegExp;
}

const DEMANDS: readonly Demand[] = [
  {
    by: ["reminder.set"],
    asks: re(
      `${LEAD}(?:set|start|create|add|put|make|give me)\\b.*${TIMER}`,
      `${LEAD}(?:remind|wake|notify|alert)\\s+me\\b`,
      `${TIMER}.*\\b(?:(?:laga|set|start|shuru|chalu|bana)${ORDER}|lagao|lagana|banao)`,
      String.raw`\byaad\s+(?:dila|kara|karwa)(?:na|o|\s*(?:do|de|dena))\b`,
      `${D_TIMER}.*(?:(?:लगा|सेट|शुरू|चालू|बना)(?:${D_ORDER}|${D_END}))`,
      String.raw`याद\s*(?:दिला|करा|करवा)\s*(?:ना|ओ|दो|देना)`,
    ),
    not: /\b(?:cancel|delete|remove|stop)\b/iu,
  },
  {
    by: ["media.control"],
    asks: re(
      String.raw`${LEAD}(?:play|pause|resume|skip|mute|unmute)(?:\s+(?:the|this|that|my|some|it))*(?:\s+(?:music|songs?|tracks?|videos?|playback|media|audio|volume|sound))?$`,
      String.raw`${LEAD}(?:stop|next|previous)\s+(?:the\s+|this\s+)?(?:music|song|track|video|playback|audio)$`,
      `${LEAD}(?:turn|increase|raise|lower|decrease|reduce|set|change)\\b.*${VOLUME}`,
      String.raw`${LEAD}turn\s+(?:it|that|this)\s+(?:up|down)\b`,
      String.raw`${LEAD}volume\s+(?:up|down)\b`,
      `(?:${TRACK}|${VOLUME}).*\\b(?:(?:badha|kam|ghata|mute|pause|play|band|rok|baja|chala|chalu|tez)${ORDER}|badhao|ghatao|roko|bajao|chalao)`,
      `(?:${D_TRACK}|${D_VOLUME}).*(?:बढ़ा|बढ़ा|कम|घटा|म्यूट|बंद|रोक|बजा|चला|तेज़|तेज)(?:${D_ORDER}|${D_END})`,
    ),
  },
  {
    by: ["clipboard.write"],
    asks: re(`${LEAD}copy\\b`, `\\bcopy${ORDER}`, `कॉपी${D_ORDER}`),
    not: /\b(?:files?|folders?|photos?|pictures?|downloads)\b|फ़ाइल|फाइल|फ़ोल्डर|फोल्डर/iu,
  },
  {
    by: ["app.close"],
    asks: re(
      String.raw`${LEAD}(?:close|quit|exit)\s+(?!(?:to|with|by|in|on|as)\b)\S`,
      `\\b(?:band|close|quit)${ORDER}`,
      `(?:बंद|क्लोज़|क्लोज)${D_ORDER}`,
    ),
    // Timers, music, tabs and the computer aren't apps.
    not: re(TIMER, D_TIMER, TRACK, VOLUME, D_TRACK, D_VOLUME, String.raw`\b(?:tabs?|computer|laptop|pc|wi-?fi|bluetooth)\b`, "टैब|कंप्यूटर|लैपटॉप|वाईफाई|वाई-फाई|ब्लूटूथ"),
  },
  {
    by: ["app.open", "files.open"],
    asks: re(
      String.raw`${LEAD}(?:open|launch|fire up)\s+\S`,
      String.raw`${LEAD}(?:start|run)\s+(?!(?:an?|with|over|by|from|through|to|on|again)\b)\S`,
      `\\b(?:khol|open|launch|start|chala)${ORDER}`,
      String.raw`\b(?:khol(?:o|na|iye)|chalao)\b`,
      `खोल(?:${D_ORDER}|${D_END})`,
      `(?:ओपन|लॉन्च|स्टार्ट|चला)(?:${D_ORDER}|${D_END})`,
    ),
  },
];

/** The whole message is about something, not an order: "how do I open...", "don't open it". */
const NOT_AN_ORDER = /\b(?:don't|do not|never|mat|kaise|kyu|kyun|kyon|kab|kaun|kahan|kitn[aie]|should i|can i|how to)\b|मत(?=\s|$)|कैसे|क्यों|कब|कौन|कहाँ|कितन/iu;
const REMINDS = /\b(?:remind|yaad)\b|याद/iu;
/** "Write a line about how to start running": words wanted, not a deed. */
const WANTS_WORDS = /\b(?:write|draft|likh\w*|explain|translate)\b|लिख/iu;

/** The actions the message orders that none of `steps` even tried, by the capability that would do each. */
export function untriedDemands(userText: string, steps: readonly Step[], tools: readonly ModelToolDef[]): string[] {
  const text = userText.replace(/[’‘]/g, "'");
  if (ASKS_ENGLISH.test(text) || NOT_AN_ORDER.test(text)) return [];
  const offered = new Set(tools.map((tool) => capabilityFor(tool.name, tools)));
  const found = new Set<string>();
  for (const clause of clausesOf(text)) {
    if (WANTS_WORDS.test(clause)) continue;
    const demand = DEMANDS.find((d) => {
      if (!d.asks.test(clause) || d.not?.test(clause)) return false;
      // "Start the timer", "gaana chala do": not an app.
      return !d.by.includes("app.open") || !(HAS_TIMER.test(clause) || HAS_MEDIA.test(clause));
    });
    if (!demand) continue;
    const [name] = demand.by;
    if (demand.by.some((id) => offered.has(id)) && !steps.some((s) => demand.by.includes(s.capability))) found.add(name!);
    // "Remind me to pay and close the shop": the rest is what to be reminded of.
    if (REMINDS.test(clause)) break;
  }
  return [...found];
}
