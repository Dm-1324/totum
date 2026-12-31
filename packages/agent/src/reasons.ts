// A step that failed has one reason: its real result, said in fixed words
// (outcomes.ts). The model's own explanation ("Microsoft Store is not available"
// after the user clicked Don't allow) is a guess, so it never reaches the user.
//
// Pattern lists, like claims.ts. In doubt a sentence about a failed step goes: the
// fixed line under the reply says what happened anyway.
import { clausesOf, D_TIMER, D_VOLUME, overlap, sentencesOf, type Step, TIMER, TRACK, VOLUME, words } from "./claims.js";

/** Says by itself that something went wrong. */
const TROUBLE =
  /\b(?:sorry|apologi[sz]e|unfortunately|unable|fail(?:ed|s|ure)?|errors?|denied|refused|declined|rejected|blocked|unavailable|inaccessible|permissions?|restricted|disabled|unsupported|timed out|timeout|crashed|went wrong|maaf|dikkat|gadbad|galti|ijaa?zat|anumati|mana (?:kar|ki)\w*)\b|माफ़|माफ|क्षमा|दिक्कत|समस्या|गड़बड़|गलती|ग़लती|अनुमति|इजाज़त|इजाजत|मना कि|मना कर|असमर्थ|अनुपलब्ध|विफल/iu;
/** "Not" alone may belong to an answer ("the moon is not a planet"); with one of ABLE it's about doing something. */
const NEGATED = /\b(?:not|no|cannot|never|nahi|nahin|nahii|nhi)\b|n't\b|नहीं|नही/iu;
const ABLE =
  /\b(?:can|cannot|can't|could|couldn't|able|available|allow(?:ed)?|open(?:ed|ing)?|launch(?:ed)?|clos(?:e|ed|ing)|start(?:ed)?|set|find|found|exist|access(?:ible)?|work(?:ed|ing)?|respond(?:ing|ed)?|install(?:ed)?|support(?:ed)?|complete[d]?|done|did|didn't|check(?:ed)?|read|get|change[d]?|khol\w*|khul\w*|kar|kiya|ho|hua|hui|mil[aie]?|paya|payi|paaya|sak[at]\w*|chal\w*|lag\w*|uplabdh|maujood)\b|खोल|खुल|कर|हो|हुआ|हुई|मिल|पाय|पाई|सक|चल|लग|उपलब्ध|मौजूद/iu;
/** Goes on about the sentence before it. */
const GOES_ON = /^\W*(?:(?:it|this|that|they|you|try|please|maybe|perhaps|check|because|ye|yeh|ise|iska|iske|isko|aap|aapko|shayad|kyunki)\b|(?:यह|ये|इसे|इसका|इसके|इसको|आप|आपको|शायद|क्योंकि)(?=\s))/iu;
/** A clause that can stand alone when the rest of its sentence goes. */
const WHOLE = /\b(?:is|are|was|were|has|hai|hain|ga?y[aie]|gaye|diy[aie]|di)\b|है|हैं|गय|गई|दिय|दी/iu;

const SUBJECTS: Record<string, RegExp> = {
  "reminder.set": new RegExp(`${TIMER}|${D_TIMER}|\\b(?:remind|yaad)\\b|याद`, "iu"),
  "media.control": new RegExp(`${TRACK}|${VOLUME}|${D_VOLUME}|\\bmute|म्यूट|गान`, "iu"),
  "system.status": /\b(?:battery|charg\w*|disk|storage|cpu|memory|ram|uptime|computer|pc)\b|बैटरी|डिस्क|स्टोरेज|मेमोरी|कंप्यूटर/iu,
};

const appWords = (steps: readonly Step[]) =>
  steps.filter((s) => s.capability === "app.open" || s.capability === "app.close").flatMap((s) => words(String(s.input["name"] ?? "")));

/**
 * `reply` without the model's own reasons for steps that failed. Answers, and
 * what it says about steps that worked, stay. Unchanged when no step failed.
 */
export function dropReasons(reply: string, steps: readonly Step[]): string {
  const failed = steps.filter((s) => !s.ok);
  if (failed.length === 0) return reply;
  const succeeded = steps.filter((s) => s.ok);
  const opened = appWords(succeeded);
  // "Microsoft Word" opened: "Microsoft" no longer points at the Microsoft Store that didn't.
  const unopened = appWords(failed).filter((w) => !overlap([w], opened));
  // Several apps matched: naming them is the way on, not a reason.
  const choosing = failed.some((s) => s.code === "app_ambiguous");

  const worked = (clause: string) =>
    overlap(words(clause), opened) || succeeded.some((s) => SUBJECTS[s.capability]?.test(clause) === true);
  const trouble = (clause: string) => TROUBLE.test(clause) || (NEGATED.test(clause) && ABLE.test(clause));

  let dropped = false;
  const out: string[] = [];
  for (const sentence of sentencesOf(reply)) {
    const asks = /\?\s*$/u.test(sentence);
    const isReason = (clause: string) => {
      const named = overlap(words(clause), unopened);
      if (trouble(clause)) return named || !worked(clause);
      return named && !asks && !choosing;
    };
    const clauses = clausesOf(sentence);
    const first = clauses.findIndex(isReason);
    if (first === -1) {
      if (dropped && !asks && GOES_ON.test(sentence) && !clauses.some(worked)) continue;
      if (sentence.trim()) dropped = false;
      out.push(sentence);
      continue;
    }
    dropped = true;
    // "Notepad is open, but Camera isn't available": the first half is true and stays.
    const rest = clauses.filter((clause, i) => !isReason(clause) && (worked(clause) || (i < first && WHOLE.test(clause))));
    if (rest.length > 0) out.push(`${rest.join(", ")}${/[\u0900-\u097F]/u.test(rest.at(-1)!) ? "।" : "."} `);
  }
  return out.join("").trim();
}
