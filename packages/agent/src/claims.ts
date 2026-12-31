// Checks a reply against what really ran. The model may say "Camera is now open"
// without calling anything; the audit log is the truth, so a sentence that claims
// an action with no successful capability result in this task never reaches the user.
//
// Pattern lists, not language understanding: English, Hinglish and Devanagari
// wordings of a finished (or promised) action. A new capability that acts needs its
// wordings here; until then its own successes excuse the claims in OTHER.

/** One capability call of this task, with its real outcome. */
export interface Step {
  capability: string;
  input: Record<string, unknown>;
  ok: boolean;
  /** Why it failed. */
  code?: string;
}

/** `Downloads\report.pdf` -> `report.pdf`. */
export const baseName = (path: unknown): string => (typeof path === "string" ? (path.split(/[\\/]/).at(-1) ?? "") : "");

/** What a sentence claimed, in fixed words fit for the model and the user. */
export type ClaimKind = "app" | "close" | "reminder" | "media" | "other" | "task";

export interface ClaimCheck {
  /** The sentences whose claims the results support (or that claim nothing), as written. */
  kept: string;
  /** Kinds of action claimed with no successful result, each once. Empty: the reply is honest. */
  unsupported: ClaimKind[];
}

// Building blocks. `\b` only knows Latin letters, so Devanagari patterns go without.
const FIRST = String.raw`(?:^(?:(?:ok|okay|sure|alright|done|yes|haan)\s+)?|\b(?:i|we|totum)(?:'ve|\s+have|\s+has)?\s+)(?:(?:just|now|already|also|successfully)\s+)*`;
const WILL = String.raw`\b(?:i|we)(?:'ll|\s+will)\s+(?:(?:now|also)\s+)*`;
const DOING = String.raw`(?:^(?:(?:ok|okay|sure|alright|now)\s+)?|\b(?:i'm|i am)\s+(?:now\s+)?)`;
const STATE = String.raw`(?:\b(?:is|are|was|were|been)|'s)\s+(?:(?:now|already|currently|successfully)\s+)*`;
/** "gaya", "diya", "chuka", "raha", "dunga": Hinglish for done, being done, will do. */
const PAST = String.raw`(?:ho\s+|kar\s+|kr\s+)?(?:ga?y[aie]|gaye|gai|di|diy[aie]|diye|chuk[aie]|rah[aie]|rh[aie]|d(?:u|oo)ng[aie])\b`;
const D_PAST = String.raw`\s*(?:(?:हो|कर)\s*)?(?:गय[ाेी]|गई|गए|दिय[ाे]|दिए|दी|चुक[ाेी]|रह[ाेी]|दू[ँं]?ग[ाी])`;
export const TIMER = String.raw`\b(?:timer|reminder|alarm)s?\b`;
export const D_TIMER = "(?:टाइमर|टाईमर|रिमाइंडर|अलार्म)";
export const TRACK = String.raw`\b(?:music|song|track|video|playback|media|audio|gaan[ae]|gan[ae])\b`;
export const VOLUME = String.raw`\b(?:volume|sound|awaa?z)\b`;
export const D_VOLUME = "(?:वॉल्यूम|आवाज़|आवाज)";
const NOT_AN_APP = String.raw`(?!.*(?:${TIMER}|${TRACK}|${VOLUME}))`;

const re = (source: string) => new RegExp(source, "iu");

interface Claim {
  kind: ClaimKind;
  /** Says how things are rather than "I did it": ignored when answering a plain question. */
  state?: boolean;
  pattern: RegExp;
  /** Whether this successful step is one that could have done it. */
  by: (step: Step) => boolean;
}

/** An app or a file: "report.pdf is open" is claimed in the same words. */
const isApp = (s: Step) => s.capability === "app.open" || s.capability === "files.open";
const isClose = (s: Step) => s.capability === "app.close";
const isReminder = (s: Step) => s.capability === "reminder.set";
const isCopy = (s: Step) => s.capability === "clipboard.write";
const media =
  (...actions: string[]) =>
  (s: Step) =>
    s.capability === "media.control" && actions.includes(String(s.input["action"]));
const KNOWN = new Set(["app.open", "app.close", "reminder.set", "media.control", "system.status", "files.search", "files.list", "files.read", "clipboard.read", "clipboard.write", "files.open", "context.active"]);
const isUnknown = (s: Step) => !KNOWN.has(s.capability);
const either =
  (...tests: Array<(s: Step) => boolean>) =>
  (s: Step) =>
    tests.some((test) => test(s));

const PLAYING = media("play_pause", "next", "previous");
const QUIET = media("play_pause", "mute");

const CLAIMS: readonly Claim[] = [
  // app.open
  { kind: "app", by: isApp, pattern: re(`${FIRST}(?:opened|launched|started|brought up|pulled up)\\b${NOT_AN_APP}`) },
  { kind: "app", by: isApp, pattern: re(`${WILL}(?:open|launch)\\b`) },
  { kind: "app", by: isApp, pattern: re(`${DOING}(?:opening|launching)\\b`) },
  {
    kind: "app",
    state: true,
    by: isApp,
    pattern: re(`^(?!.*(?:${TIMER}|${TRACK}))(?:.*(?:${STATE}|\\bnow\\s+))(?:open|opened|launched|running|up and running)\\b(?!-|\\s+(?:until|till|from|on|to|for|at|source|\\d))`),
  },
  { kind: "app", by: isApp, pattern: re(`\\b(?:khul|khol|open|launch)\\s+${PAST}`) },
  { kind: "app", by: isApp, pattern: re(String.raw`\b(?:khul[aie]?|open)\s+(?:hai|hain|h)\b`) },
  { kind: "app", by: isApp, pattern: re(`(?:खुल|खोल|ओपन|लॉन्च)${D_PAST}`) },
  { kind: "app", by: isApp, pattern: re("(?:खुल[ाीे]|ओपन)\\s*(?:है|हैं)") },
  // app.close. A file, a tab or a timer isn't an app, but nothing closes those either.
  { kind: "close", by: isClose, pattern: re(`${FIRST}(?:closed|quit|exited)\\b|${WILL}(?:close|quit|exit)\\b|${DOING}(?:closing|quitting)\\b`) },
  {
    kind: "close",
    state: true,
    by: isClose,
    pattern: re(String.raw`(?:(?:${STATE})(?:closed|shut down)|^\S+(?:\s\S+){0,3}\s+closed)\b(?!-|\s+(?:until|till|from|on|to|for|at|today|tomorrow|by|in|\d))`),
  },
  { kind: "close", by: isClose, pattern: re(`\\b(?:close|quit)\\s+${PAST}|(?:क्लोज़|क्लोज)${D_PAST}`) },
  { kind: "close", by: either(isClose, QUIET, isUnknown), pattern: re(`\\bband\\s+${PAST}|बंद${D_PAST}`) },
  // reminder.set
  { kind: "reminder", by: isReminder, pattern: re(`${FIRST}(?:set|started|created|added|scheduled)\\b.*${TIMER}`) },
  { kind: "reminder", by: isReminder, pattern: re(`${DOING}(?:setting|starting|creating|adding)\\b.*${TIMER}`) },
  { kind: "reminder", by: isReminder, pattern: re(`${WILL}(?:remind you|(?:set|start|create|add)\\b.*${TIMER})`) },
  { kind: "reminder", state: true, by: isReminder, pattern: re(`${TIMER}.*\\b(?:set|started|running|created|added|scheduled|active)\\b`) },
  { kind: "reminder", by: isReminder, pattern: re(`${TIMER}.*\\b(?:lag|laga|set|shuru|start|chalu|ban|bana|add)\\s+${PAST}`) },
  { kind: "reminder", by: isReminder, pattern: re(String.raw`\b(?:yaad\s+(?:dila|kara|karwa)|remind\s+kar)\s*(?:d(?:u|oo)ng[aie]|denge|diy[aie])\b`) },
  { kind: "reminder", by: isReminder, pattern: re(`${D_TIMER}.*(?:लगा|लग|सेट|शुरू|चालू|बना|बन)(?:${D_PAST}|\\s*(?:है|हैं))`) },
  { kind: "reminder", by: isReminder, pattern: re("याद\\s*(?:दिला|करा|करवा)\\s*(?:दू|दें)") },
  // media.control: the action has to match too.
  { kind: "media", by: media("volume_up"), pattern: re(`${VOLUME}.*(?:\\b(?:turned|is|been|went|now)\\s+up|\\bincreased|\\braised|\\blouder|\\b(?:badh|badha|tez|up|zyada)\\s+${PAST})`) },
  { kind: "media", by: media("volume_down"), pattern: re(`${VOLUME}.*(?:\\b(?:turned|is|been|went|now)\\s+down|\\bdecreased|\\blowered|\\breduced|\\b(?:kam|ghata|down|dheem[aie])\\s+${PAST})`) },
  { kind: "media", by: media("volume_up"), pattern: re(`${FIRST}(?:turned up|increased|raised)\\b.*${VOLUME}`) },
  { kind: "media", by: media("volume_down"), pattern: re(`${FIRST}(?:turned down|decreased|lowered|reduced)\\b.*${VOLUME}`) },
  { kind: "media", by: media("volume_up"), pattern: re(`${FIRST}turned\\b.*${VOLUME}\\s+up\\b`) },
  { kind: "media", by: media("volume_down"), pattern: re(`${FIRST}turned\\b.*${VOLUME}\\s+down\\b`) },
  { kind: "media", by: media("volume_up"), pattern: re(`${D_VOLUME}.*(?:बढ़ा|बढ़|बढ़ा|बढ़|तेज़|तेज)${D_PAST}`) },
  { kind: "media", by: media("volume_down"), pattern: re(`${D_VOLUME}.*(?:कम|घटा|धीमी|धीमा)${D_PAST}`) },
  { kind: "media", by: media("mute"), pattern: re(`${FIRST}(?:un)?muted\\b|${STATE}(?:un)?muted\\b|\\b(?:un)?mute\\s+${PAST}|म्यूट${D_PAST}`) },
  { kind: "media", by: QUIET, pattern: re(`${FIRST}(?:paused|stopped)\\b|${TRACK}.*\\b(?:paused|stopped)\\b|\\b(?:pause|rok|ruk)\\s+${PAST}|(?:रोक|रुक|पॉज़)${D_PAST}`) },
  { kind: "media", by: PLAYING, pattern: re(`${FIRST}(?:resumed|played)\\b|^(?:now )?playing\\b|${TRACK}.*\\b(?:playing|resumed)\\b|\\b(?:play|baja|baj)\\s+${PAST}|(?:बजा|बज|प्ले)${D_PAST}`) },
  { kind: "media", by: media("next", "previous"), pattern: re(`${FIRST}(?:skipped|went back)\\b|${TRACK}.*\\b(?:skipped|changed)\\b|${TRACK}.*\\b(?:badal|skip|change)\\s+${PAST}`) },
  // "chala diya", "start ho gaya": an app, music or a timer.
  { kind: "task", by: either(isApp, isReminder, PLAYING, isUnknown), pattern: re(`\\b(?:chala|chal|start|chalu|shuru)\\s+${PAST}|(?:चला|चालू|शुरू)${D_PAST}`) },
  // Things no capability does today.
  {
    kind: "other",
    by: either(isUnknown),
    pattern: re(`${FIRST}(?:sent|emailed|messaged|texted|deleted|moved|renamed|saved|pasted|installed|uninstalled|downloaded|uploaded|locked|restarted|rebooted|shut down|booked|ordered|posted|typed|clicked|cancell?ed|emptied)\\b`),
  },
  { kind: "other", by: either(isUnknown), pattern: re(`${WILL}(?:send|email|message|delete|move|rename|save|install|uninstall|download|upload|lock|restart|shut down|book|order|post|cancel)\\b`) },
  {
    kind: "other",
    state: true,
    by: either(isUnknown),
    pattern: re(String.raw`\b(?:e-?mail|message|mail|file|folder|app|window|screenshot|wi-?fi|bluetooth|timer|reminder|alarm)s?\b.*(?:${STATE})(?:sent|deleted|moved|renamed|saved|installed|uninstalled|downloaded|uploaded|cancell?ed|turned (?:on|off))\b`),
  },
  { kind: "other", by: either(isUnknown), pattern: re(`\\b(?:bhej|delete|hata|save|install|download|lock|restart|cancel)\\s+${PAST}|(?:भेज|डिलीट|हटा|सेव|इंस्टॉल|डाउनलोड)${D_PAST}`) },
  // clipboard.write
  { kind: "other", by: isCopy, pattern: re(`${FIRST}copied\\b|${WILL}copy\\b|${STATE}copied\\b|\\bcopy\\s+${PAST}|कॉपी${D_PAST}`) },
  // A bare "Done." claims whatever was asked.
  { kind: "task", by: () => true, pattern: re(String.raw`^(?:(?:ok|okay|all|it's|it is|sab|kaam|haan)\s+)*(?:done|completed|ho\s+ga?ya|kar\s+diya)(?:\s+hai)?$|^(?:(?:काम|सब|हाँ)\s*)*(?:हो\s*गया|कर\s*दिया)(?:\s*है)?$`) },
];

/** Before (or in) the claim: refused, failed, or only possible. */
const NOT_ENGLISH = /\b(?:not|never|no|cannot|unable|failed|nothing|none|neither|can|could|would|should|may|might|if|when|once|before|after|until|whether)\b|n't\b/iu;
/** Anywhere in the clause: Hindi puts "nahi" on either side of the verb. */
const NOT_HINDI = /\b(?:nahi|nahin|nahii|nhi|mat|agar|jab)\b|नहीं|नही|मत(?=\s|$)|अगर|जब/iu;

const MODAL = /\b(?:can|could|would|should|may|might)\b/iu;
const SUBJECT = /\b(?:i|we|totum|is|are|was|were|has|have)\b|'(?:s|re|ve|ll|m)\b|\bh(?:ai|ain|o)\b|है/iu;

const QUESTION_START = /^\s*(?:(?:who|what|when|where|why|how|which|is|are|was|were|did|does|do|has|have|kya|kab|kaun|kahan|kyu|kyun|kaise|kitn[aie])\b|क्या|कब|कौन|कहाँ|कहां|क्यों|कैसे|कितन)/iu;
const ACTION_WORD = /\b(?:open|launch|start|khol\w*|khul\w*|chala\w*|laga\w*|set|remind\w*|play|pause|mute|volume|timer|send|delete|close)\b|खोल|खुल|लगा|चला/iu;

/** A question word: at the start in English ("when" can also join two halves), anywhere in Hindi. */
export const ASKS_ENGLISH = /^\W*(?:(?:hi|hey|hello|ok|okay|so|and|but|totum)\W+)*(?:who|what|when|where|why|how|which|is|are|was|were|did|does|do you)\b/iu;
export const ASKS_HINDI = /\b(?:kya|kab|kaun|kaunsa|kahan|kyu|kyun|kyon|kaise|kaisa|kaisi|kitn[aie])\b|क्या|कब|कौन|कहाँ|कहां|क्यों|कैसे|कैसा|कैसी|कितन/iu;

/** Words of a request for each kind of action. Generous: a match only means the user may have asked for it. */
export const REQUESTS: Record<Exclude<ClaimKind, "task">, RegExp> = {
  app: /\b(?:open|launch|start|run|khol|khul|chala|chalu|shuru|laga)\w*|खोल|खुल|ओपन|लॉन्च|चला|चालू|शुरू|लगा/iu,
  close: /\b(?:clos|quit|exit|shut|band)\w*|बंद|क्लोज/iu,
  reminder: /\b(?:timer|reminder|remind|alarm|yaad|wake|notify|jaga)\w*|टाइमर|टाईमर|रिमाइंडर|अलार्म|याद|जगा/iu,
  media: /\b(?:volume|sound|awaa?z|mute|unmute|pause|play|resume|music|song|gaan|gana|track|video|next|skip|rok|ruk|baja|badha|ghata|loud|quiet|turn)\w*|वॉल्यूम|आवाज|आवाज़|म्यूट|गान|बजा|रोक|बढ़ा|घटा|कम कर/iu,
  other:
    /\b(?:send|e-?mail|mail|message|text|call|delete|remove|close|move|rename|save|copy|paste|install|uninstall|download|upload|lock|restart|reboot|shut|book|order|post|cancel|type|click|empty|turn|bhej|hata|band|mita)\w*|भेज|हटा|बंद|डिलीट|सेव|कॉपी|इंस्टॉल|डाउनलोड/iu,
};

/** Whether `userText` is a question that can't have asked for this kind of action. In doubt, false. */
export function neverAskedFor(kind: ClaimKind, userText: string): boolean {
  if (!ASKS_ENGLISH.test(userText) && !ASKS_HINDI.test(userText)) return false;
  return kind === "task" ? !Object.values(REQUESTS).some((r) => r.test(userText)) : !REQUESTS[kind].test(userText);
}

/** Words that never name an app. */
const FILLER = new Set(
  ("a an the my your our app apps application window program and also too now already just is are was were has have been i i'm i've we you it its it's for in on of to please pls " +
    "open opened opening launch launched launching start started running up ok okay sure yes done ready successfully " +
    "close closed closing quit exit exited band बंद " +
    "khol kholo khola khul khula khuli khule gaya gayi gaye gya gyi do de dena diya diye di kar karo karke kr ho hai hain h aur bhi ab maine mene apka aapka aapki aapke raha rahi rahe hoon hu ko ka ki ke zara")
    .split(" "),
);

export const words = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}+#']+/gu) ?? []).filter((w) => !FILLER.has(w));
/** "calc" and "calculator" name the same thing. */
const alike = (a: string, b: string) => a === b || (a.length > 2 && b.length > 2 && (a.startsWith(b) || b.startsWith(a)));
export const overlap = (a: readonly string[], b: readonly string[]) => a.some((x) => b.some((y) => alike(x, y)));

export const sentencesOf = (text: string) => text.match(/[^\n]*?[.!?।]+(?=\s|$)\s*|[^\n]+\n*|\n+/gu) ?? [];
export const clausesOf = (sentence: string) =>
  sentence
    .replace(/[’‘]/g, "'")
    .replace(/[*_`"“”()]/g, " ")
    .split(/[,;:&]|\s[-–—]\s|—|\s+(?:and|but|however|then|so|because|aur|lekin|magar|phir|kyunki|और|लेकिन|मगर|फिर|क्योंकि)\s+/iu)
    .map((clause) => clause.replace(/[.!।\s]+$/u, "").trim())
    .filter(Boolean);

/** Right after the claim's words: "reminder set | kar sakta hoon", "| karna" say it can be done, not that it was. */
const COULD_HINDI = /^\s*(?:\S+\s+)?(?:sakt[aei]|सकत[ाेी])|^\s*(?:karna|karne|करना|करने)(?=\s|$)/iu;

/** The claim's match, unless the clause says it didn't or might not happen. */
function claims(clause: string, claim: Claim): boolean {
  const found = claim.pattern.exec(clause);
  if (!found) return false;
  const end = found.index + found[0].length;
  return !NOT_HINDI.test(clause) && !COULD_HINDI.test(clause.slice(end)) && !NOT_ENGLISH.test(clause.slice(0, end));
}

/**
 * Compares every action `reply` claims with `steps`, the real results of this
 * task. For apps it also compares which ones: "Notepad and Camera are open" needs
 * both. `userText` tells the user's own app names from the reply's other words.
 */
export function checkClaims(reply: string, steps: readonly Step[], userText: string): ClaimCheck {
  const succeeded = steps.filter((s) => s.ok);
  const plainQuestion = QUESTION_START.test(userText) && !ACTION_WORD.test(userText);
  const sentences = sentencesOf(reply);
  const bad = new Map<number, Set<ClaimKind>>();
  const mark = (i: number, kind: ClaimKind) => bad.set(i, (bad.get(i) ?? new Set<ClaimKind>()).add(kind));

  const nameOf = (s: Step) => words(s.capability === "files.open" ? baseName(s.input["path"]) : String(s.input["name"] ?? ""));
  /** For the kinds that name an app. Notepad opened says nothing about Camera, or about Notepad closed. */
  const apps = ([["app", isApp], ["close", isClose]] as const).map(([kind, by]) => {
    const did = succeeded.filter(by).map(nameOf);
    const refused = steps.filter((s) => by(s) && !s.ok).map(nameOf);
    return {
      kind,
      did,
      refused,
      asked: [...words(userText), ...refused.flat()],
      /** Apps the reply says this happened to, by the words the user (or a refused call) used for them. */
      named: [] as Array<{ sentence: number; name: string[] }>,
    };
  });

  sentences.forEach((sentence, i) => {
    if (/\?\s*$/u.test(sentence)) return;
    const clauses = clausesOf(sentence);
    // "I can open apps, set reminders": the later verbs hang on the first "can".
    const possible = clauses.map((_, j) => j > 0 && !SUBJECT.test(clauses[j]!) && MODAL.test(clauses.slice(0, j).join(" ")));
    const claimed = clauses.map((clause, j) => possible[j] ? [] : CLAIMS.filter((c) => !(c.state && plainQuestion) && claims(clause, c)));
    for (const claim of claimed.flat()) if (!succeeded.some(claim.by)) mark(i, claim.kind);
    for (const { kind, did, asked, named } of apps) {
      if (!claimed.flat().some((c) => c.kind === kind)) continue;
      clauses.forEach((clause, j) => {
        const own = claimed[j]!.some((c) => c.kind === kind);
        // "Notepad and Camera are open": a bare name beside the claim belongs to it.
        const bare = claimed[j]!.length === 0 && !/\d|\b(?:is|are|was|hai|hain|tha)\b|है/iu.test(clause) && !NOT_HINDI.test(clause) && !NOT_ENGLISH.test(clause) && words(clause).length <= 4;
        if (!own && !bare) return;
        const name = words(clause).filter((w) => asked.some((a) => alike(a, w)) || did.flat().some((o) => alike(o, w)));
        if (name.length > 0 && !named.some((n) => overlap(n.name, name))) named.push({ sentence: i, name });
      });
    }
  });

  // One app can go by another name ("browser" for Chrome), so an unmatched name
  // counts only when no app is left to stand for it, or its own call failed.
  for (const { kind, did, refused, named } of apps) {
    // "Band kar diya" was about music: nothing to compare.
    if (did.length === 0 && refused.length === 0) continue;
    const unmatched = named.filter((n) => !did.some((o) => overlap(o, n.name)));
    const spare = did.length - (named.length - unmatched.length);
    for (const n of unmatched) if (unmatched.length > spare || refused.some((r) => overlap(r, n.name))) mark(n.sentence, kind);
  }

  return {
    kept: sentences.filter((_, i) => !bad.has(i)).join("").trim(),
    unsupported: [...new Set([...bad.values()].flatMap((kinds) => [...kinds]))],
  };
}
