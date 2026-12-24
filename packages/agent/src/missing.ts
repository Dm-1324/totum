// Things people ask a PC assistant for that Totum has no capability for yet.
// The model tends to claim them, or to reach for the nearest tool; when no step
// ran, the user is told plainly, with the nearest thing Totum can do.
//
// Pattern lists, like claims.ts. When a capability for one of these ships, remove
// its entry here.
import { type ModelToolDef, type ReplyLanguage } from "@totum/shared";
import { ASKS_ENGLISH, clausesOf, D_TIMER, D_VOLUME, REQUESTS, TIMER, TRACK, VOLUME } from "./claims.js";
import { capabilityFor } from "./tools.js";

interface Missing {
  /** All have to match one clause of the message. */
  asks: readonly RegExp[];
  not?: RegExp;
  /** English completes "I can't ..."; the others are the subject of "... abhi mere bas mein nahi hai". */
  words: Record<ReplyLanguage, string>;
  /** The Start menu app that gets closest. */
  app?: string;
}

const re = (latin: string, devanagari: string) => new RegExp(`\\b(?:${latin})\\b|${devanagari}`, "iu");

const TAKE = re("take|click|capture|snap|shoot|grab|khee?n?ch\\w*|khinch\\w*|le|lo|lelo|lena|nikal\\w*", "खींच|खीच|क्लिक|निकाल|ले|लो");
const COMPUTER = re("computer|laptop|pc|system|windows|screen", "कंप्यूटर|लैपटॉप|सिस्टम|स्क्रीन");
const STOP = re("cancel|delete|remove|stop|clear|hata\\w*|band|rok\\w*", "कैंसल|हटा|बंद|रोक");

const MISSING: readonly Missing[] = [
  {
    asks: [re("screen ?shots?", "स्क्रीनशॉट"), TAKE],
    words: { english: "take screenshots", hinglish: "Screenshot lena", hindi: "स्क्रीनशॉट लेना" },
    app: "Snipping Tool",
  },
  {
    asks: [re("photos?|pics?|pictures?|selfies?|tasvee?r\\w*", "फोटो|फ़ोटो|तस्वीर|सेल्फी|सेल्फ़ी"), TAKE],
    words: { english: "take photos", hinglish: "Photo lena", hindi: "फ़ोटो लेना" },
    app: "Camera",
  },
  {
    asks: [re("send|bhej\\w*", "भेज"), re("e-?mails?|mails?|messages?|msg|sms|whatsapp|texts?", "ईमेल|मेल|मैसेज|मेसेज|संदेश|व्हाट्सएप")],
    words: { english: "send emails or messages", hinglish: "Email ya message bhejna", hindi: "ईमेल या मैसेज भेजना" },
  },
  {
    asks: [new RegExp(`${TIMER}|${D_TIMER}`, "iu"), STOP],
    words: { english: "cancel timers or reminders", hinglish: "Timer ya reminder cancel karna", hindi: "टाइमर या रिमाइंडर कैंसल करना" },
  },
  {
    asks: [re("wi-?fi|bluetooth|brightness", "वाईफाई|वाई-फाई|ब्लूटूथ|ब्राइटनेस"), re("turn|switch|set|connect|disconnect|increase|decrease|reduce|lower|raise|on|off|band|chalu|kam|badha\\w*", "बंद|चालू|ऑन|ऑफ|कम|बढ़ा|कनेक्ट")],
    words: { english: "change Wi-Fi, Bluetooth or brightness", hinglish: "Wi-Fi, Bluetooth ya brightness badalna", hindi: "वाई-फ़ाई, ब्लूटूथ या ब्राइटनेस बदलना" },
    app: "Settings",
  },
  {
    asks: [COMPUTER, re("shut ?down|turn off|switch off|restart|reboot|lock|band", "शटडाउन|रीस्टार्ट|लॉक|बंद")],
    words: { english: "shut down, restart or lock the computer", hinglish: "Computer band, restart ya lock karna", hindi: "कंप्यूटर बंद, रीस्टार्ट या लॉक करना" },
  },
  {
    asks: [re("files?|folders?|photos?|documents?|downloads", "फाइल|फ़ाइल|फोल्डर|फ़ोल्डर|फोटो|फ़ोटो"), re("delete|remove|move|rename|copy|hata\\w*|mita\\w*", "डिलीट|हटा|मिटा|कॉपी")],
    // "copy that document summary" means the clipboard.
    not: /\b(?:summary|summari\w*|text|clipboard|answer|reply)\b|सारांश|टेक्स्ट|क्लिपबोर्ड|जवाब/iu,
    words: { english: "delete, move or rename files", hinglish: "File delete, move ya rename karna", hindi: "फ़ाइल डिलीट, मूव या रीनेम करना" },
    app: "File Explorer",
  },
  {
    asks: [re("install|uninstall", "इंस्टॉल")],
    words: { english: "install or remove apps", hinglish: "App install ya uninstall karna", hindi: "ऐप इंस्टॉल या अनइंस्टॉल करना" },
    app: "Microsoft Store",
  },
  {
    asks: [/^(?:(?:please|pls|now|can you|could you|will you)\s+)*close\b(?!\s+to\b)|\b(?:band|close)\s+(?:kar|kr)\w*|बंद\s*कर/iu],
    not: new RegExp(`${TRACK}|${VOLUME}|${D_VOLUME}|गान`, "iu"),
    words: { english: "close apps", hinglish: "App band karna", hindi: "ऐप बंद करना" },
  },
];

/** Asking how or whether, telling it not to, or wanting text written: not a request to do it now. */
const NOT_A_REQUEST =
  /\b(?:don't|do not|never|mat|kaise|kyu|kyun|kyon|kab|kaun|kahan|kitn[aie]|write|draft|likh\w*|should i|can i|how to)\b|मत(?=\s|$)|कैसे|क्यों|कब|कौन|कहाँ|कितन|लिख/iu;
/** "kya" also starts "kya tum ... sakte ho?", which does ask for it. */
const KYA = /\bkya\b|क्या/iu;
const WILL_YOU = /\b(?:sakt[aei]|dog[ei]|denge|karoge)\b|सकत|दोगे|देंगे|करोगे/iu;

/** Every request in the message that needs an ability Totum lacks, and whether that is all it asks. */
export function missingIn(userText: string): { missing: readonly Missing[]; only: boolean } {
  // "Remind me to send the email": the reminder is the request.
  const reminds = /\b(?:remind|yaad)\b|याद/iu.test(userText);
  if (reminds || ASKS_ENGLISH.test(userText) || NOT_A_REQUEST.test(userText.replace(/[’‘]/g, "'")) || (KYA.test(userText) && !WILL_YOU.test(userText))) {
    return { missing: [], only: false };
  }
  const clauses = clausesOf(userText);
  const found = clauses.map((clause) => MISSING.find((m) => m.asks.every((p) => p.test(clause)) && !m.not?.test(clause)));
  const missing = [...new Set(found.filter((m) => m !== undefined))];
  return { missing, only: missing.length > 0 && found.every((m, i) => m !== undefined || /^\W*(?:please|pls|plz|hey|hi|ok|okay|totum|yaar|bhai|प्लीज़|प्लीज)\W*$/iu.test(clauses[i]!)) };
}

/** "I can't take photos yet. Should I open Camera?", or a general line when nothing in particular matched. */
export function cannotDo(missing: readonly Missing[], tools: readonly ModelToolDef[], userText: string, language: ReplyLanguage): string {
  const canOpen = tools.some((tool) => capabilityFor(tool.name, tools) === "app.open");
  // One offer at most, and none when the user already asked to open something.
  const app = canOpen && missing.length === 1 && !REQUESTS.app.test(userText) ? missing[0]!.app : undefined;
  const lines = missing.map((m) => m.words[language]);
  switch (language) {
    case "english":
      return (lines.length ? lines.map((l) => `I can't ${l} yet.`).join(" ") : "I can't do that yet.") + (app ? ` Should I open ${app}?` : "");
    case "hinglish":
      return (lines.length ? lines : ["Ye"]).map((l) => `${l} abhi mere bas mein nahi hai.`).join(" ") + (app ? ` ${app} khol doon?` : "");
    case "hindi":
      return (lines.length ? lines : ["यह"]).map((l) => `${l} अभी मेरे बस में नहीं है।`).join(" ") + (app ? ` ${app} खोल दूँ?` : "");
  }
}
