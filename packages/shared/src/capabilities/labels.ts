// What the island says about a capability. Fixed words chosen here, never the
// model's, so outside content can't write on the island. No zod: the ui bundles this.

/** What a reply is written in: English, Hindi in Latin letters, or Hindi in Devanagari. */
export const REPLY_LANGUAGES = ["english", "hinglish", "hindi"] as const;
export type ReplyLanguage = (typeof REPLY_LANGUAGES)[number];

type Words = Record<ReplyLanguage, string>;

const LABELS: Record<string, Words> = {
  "system.status": { english: "Checking your computer", hinglish: "Computer check ho raha hai", hindi: "कंप्यूटर चेक हो रहा है" },
  "app.open": { english: "Opening an app", hinglish: "App khul raha hai", hindi: "ऐप खुल रहा है" },
  "app.close": { english: "Closing an app", hinglish: "App band ho raha hai", hindi: "ऐप बंद हो रहा है" },
  "media.control": { english: "Using media controls", hinglish: "Media control ho raha hai", hindi: "मीडिया कंट्रोल हो रहा है" },
  "reminder.set": { english: "Setting a reminder", hinglish: "Reminder lag raha hai", hindi: "रिमाइंडर लग रहा है" },
  "files.search": { english: "Searching your files", hinglish: "Files dhoondh raha hoon", hindi: "फ़ाइलें ढूँढ रहा हूँ" },
  "files.list": { english: "Looking in a folder", hinglish: "Folder dekh raha hoon", hindi: "फ़ोल्डर देख रहा हूँ" },
  "files.read": { english: "Reading a file", hinglish: "File padh raha hoon", hindi: "फ़ाइल पढ़ रहा हूँ" },
  "clipboard.read": { english: "Reading your clipboard", hinglish: "Clipboard padh raha hoon", hindi: "क्लिपबोर्ड पढ़ रहा हूँ" },
  "clipboard.write": { english: "Copying", hinglish: "Copy ho raha hai", hindi: "कॉपी हो रहा है" },
  "files.open": { english: "Opening a file", hinglish: "File khul rahi hai", hindi: "फ़ाइल खुल रही है" },
  "context.active": { english: "Checking your active window", hinglish: "Active window dekh raha hoon", hindi: "एक्टिव विंडो देख रहा हूँ" },
};

const OTHER: Words = { english: "Working", hinglish: "Kaam ho raha hai", hindi: "काम हो रहा है" };

export const capabilityLabel = (capability: string, language: ReplyLanguage = "english"): { doing: string } => ({
  doing: (Object.hasOwn(LABELS, capability) ? LABELS[capability]! : OTHER)[language],
});

/** Completes "I can ..." (in Hindi, "I can do this: ..."), for "what can you do?". */
const ABILITIES: Record<string, Words> = {
  "system.status": { english: "check your battery and disk space", hinglish: "battery aur disk space check karna", hindi: "बैटरी और डिस्क स्पेस चेक करना" },
  "app.open": { english: "open apps", hinglish: "apps kholna", hindi: "ऐप खोलना" },
  "app.close": { english: "close apps", hinglish: "apps band karna", hindi: "ऐप बंद करना" },
  "media.control": { english: "control the volume and music", hinglish: "volume aur music control karna", hindi: "वॉल्यूम और म्यूज़िक कंट्रोल करना" },
  "reminder.set": { english: "set timers and reminders", hinglish: "timer aur reminder lagana", hindi: "टाइमर और रिमाइंडर लगाना" },
  "files.search": { english: "find files in Documents, Downloads and Desktop", hinglish: "Documents, Downloads aur Desktop mein files dhoondhna", hindi: "Documents, Downloads और Desktop में फ़ाइलें ढूँढना" },
  "files.list": { english: "list folders", hinglish: "folder dikhana", hindi: "फ़ोल्डर दिखाना" },
  "files.read": { english: "read PDFs, Word and text files", hinglish: "PDF, Word aur text files padhna", hindi: "PDF, Word और टेक्स्ट फ़ाइलें पढ़ना" },
  "clipboard.read": { english: "read your clipboard", hinglish: "clipboard padhna", hindi: "क्लिपबोर्ड पढ़ना" },
  "clipboard.write": { english: "copy text for you", hinglish: "text copy karna", hindi: "टेक्स्ट कॉपी करना" },
  "files.open": { english: "open files", hinglish: "files kholna", hindi: "फ़ाइलें खोलना" },
  "context.active": { english: "see which app you're in", hinglish: "aap kis app mein ho ye dekhna", hindi: "आप किस ऐप में हैं यह देखना" },
};

/** What a capability lets Totum do, or undefined if nobody wrote words for it. */
export const abilityWords = (capability: string, language: ReplyLanguage = "english"): string | undefined =>
  Object.hasOwn(ABILITIES, capability) ? ABILITIES[capability]![language] : undefined;

/** What a permission question says: a title in plain words, and one short line about it. */
export interface AskWords {
  title: string;
  about: string;
}

/** `exact` titles an approval, which shows the one thing it does, when that reads better. */
type AskText = Record<ReplyLanguage, { title: string | ((target: string) => string); exact?: string; about: string }>;

const ASKS: Record<string, AskText> = {
  "system.status": {
    english: { title: "Check this computer?", about: "Reads battery, CPU, memory, disk space and uptime." },
    hinglish: { title: "Computer check karu?", about: "Battery, CPU, memory, disk space aur uptime dekhta hai." },
    hindi: { title: "कंप्यूटर चेक करूँ?", about: "बैटरी, CPU, मेमोरी, डिस्क स्पेस और अपटाइम देखता है।" },
  },
  "app.open": {
    english: { title: (app) => `Open ${app}?`, about: "Opens this app from your Start menu." },
    hinglish: { title: (app) => `${app} kholu?`, about: "Start menu se ye app kholta hai." },
    hindi: { title: (app) => `${app} खोलूँ?`, about: "स्टार्ट मेन्यू से यह ऐप खोलता है।" },
  },
  "app.close": {
    english: { title: (app) => `Close ${app}?`, about: "Closes all its windows. The app can still ask you to save." },
    hinglish: { title: (app) => `${app} band karu?`, about: "Iski saari windows band karta hai. App save karne ka pooch sakta hai." },
    hindi: { title: (app) => `${app} बंद करूँ?`, about: "इसकी सारी विंडो बंद करता है। ऐप सेव करने का पूछ सकता है।" },
  },
  "media.control": {
    english: { title: "Use media controls?", about: "Changes the volume, mutes, plays, pauses and skips." },
    hinglish: { title: "Media control karu?", about: "Volume badalta hai, mute, play, pause aur skip karta hai." },
    hindi: { title: "मीडिया कंट्रोल करूँ?", about: "वॉल्यूम बदलता है, म्यूट, प्ले, पॉज़ और स्किप करता है।" },
  },
  "reminder.set": {
    english: { title: "Set reminders?", exact: "Set this reminder?", about: "Shows a Windows notification when one is due." },
    hinglish: { title: "Reminder lagau?", exact: "Ye reminder lagau?", about: "Time hone par Windows notification dikhata hai." },
    hindi: { title: "रिमाइंडर लगाऊँ?", exact: "यह रिमाइंडर लगाऊँ?", about: "समय होने पर Windows नोटिफिकेशन दिखाता है।" },
  },
  "files.search": {
    english: { title: "Search your files?", about: "Reads file names in Documents, Downloads and Desktop, not what's inside." },
    hinglish: { title: "Files dhoondhu?", about: "Documents, Downloads aur Desktop mein sirf file ke naam dekhta hai." },
    hindi: { title: "फ़ाइलें ढूँढूँ?", about: "Documents, Downloads और Desktop में सिर्फ़ फ़ाइलों के नाम देखता है।" },
  },
  "files.list": {
    english: { title: "Look in this folder?", about: "Reads the file names in it, not what's inside." },
    hinglish: { title: "Ye folder dekhu?", about: "Isme file ke naam dekhta hai, andar kya hai nahi." },
    hindi: { title: "यह फ़ोल्डर देखूँ?", about: "इसमें फ़ाइलों के नाम देखता है, अंदर क्या है नहीं।" },
  },
  "files.read": {
    english: { title: (file) => `Read ${file}?`, about: "Sends the text of files in this folder to the model." },
    hinglish: { title: (file) => `${file} padhu?`, about: "Is folder ki files ka text model ko bhejta hai." },
    hindi: { title: (file) => `${file} पढ़ूँ?`, about: "इस फ़ोल्डर की फ़ाइलों का टेक्स्ट मॉडल को भेजता है।" },
  },
  "clipboard.read": {
    english: { title: "Read your clipboard?", about: "Sends the text you copied to the model." },
    hinglish: { title: "Clipboard padhu?", about: "Aapka copy kiya hua text model ko bhejta hai." },
    hindi: { title: "क्लिपबोर्ड पढ़ूँ?", about: "आपका कॉपी किया टेक्स्ट मॉडल को भेजता है।" },
  },
  "clipboard.write": {
    english: { title: "Copy to your clipboard?", exact: "Copy this?", about: "Replaces what you copied last." },
    hinglish: { title: "Clipboard mein copy karu?", exact: "Ise copy karu?", about: "Pichhla copy kiya hua hat jayega." },
    hindi: { title: "क्लिपबोर्ड में कॉपी करूँ?", exact: "इसे कॉपी करूँ?", about: "पिछला कॉपी किया हुआ हट जाएगा।" },
  },
  "files.open": {
    english: { title: (file) => `Open ${file}?`, about: "Opens documents, pictures, music and video from this folder." },
    hinglish: { title: (file) => `${file} kholu?`, about: "Is folder se documents, pictures, music aur video kholta hai." },
    hindi: { title: (file) => `${file} खोलूँ?`, about: "इस फ़ोल्डर से डॉक्यूमेंट, तस्वीरें, संगीत और वीडियो खोलता है।" },
  },
  "context.active": {
    english: { title: "See which app you're in?", about: "Sends the app's name and window title to the model, not your screen." },
    hinglish: { title: "Dekhu aap kis app mein ho?", about: "App ka naam aur window title model ko bhejta hai, screen nahi." },
    hindi: { title: "देखूँ आप किस ऐप में हैं?", about: "ऐप का नाम और विंडो का टाइटल मॉडल को भेजता है, स्क्रीन नहीं।" },
  },
};

/** Words for a permission question, or undefined for a capability without any (or an app without its name). */
export function askWords(
  capability: string,
  target: string | undefined,
  language: ReplyLanguage = "english",
  kind: "grant" | "approval" = "grant",
): AskWords | undefined {
  if (!Object.hasOwn(ASKS, capability)) return undefined;
  const { title, exact, about } = ASKS[capability]![language];
  if (kind === "approval" && exact) return { title: exact, about };
  if (typeof title === "string") return { title, about };
  return target ? { title: title(target), about } : undefined;
}

/**
 * Capabilities whose every action Totum can undo. Not media.control: only its volume steps
 * can be, and one question covers them all. Host's tests check each one here really gives an undo.
 */
const UNDOABLE: ReadonlySet<string> = new Set(["reminder.set", "clipboard.write", "test.note"]);

/** Whether a question about this capability may say "can be undone". Unknown: no. */
export const canBeUndone = (capability: string): boolean => UNDOABLE.has(capability);

/** What untrusted content each capability brings in: completes "Uses ...". */
const SOURCES: Record<string, Words> = {
  "files.search": { english: "file names Totum found", hinglish: "Totum ko mile file ke naam", hindi: "Totum को मिले फ़ाइलों के नाम" },
  "files.list": { english: "file names Totum found", hinglish: "Totum ko mile file ke naam", hindi: "Totum को मिले फ़ाइलों के नाम" },
  "files.read": { english: "text from a file", hinglish: "ek file ka text", hindi: "एक फ़ाइल का टेक्स्ट" },
  "clipboard.read": { english: "text from your clipboard", hinglish: "aapke clipboard ka text", hindi: "आपके क्लिपबोर्ड का टेक्स्ट" },
  "app.open": { english: "app names from your Start menu", hinglish: "Start menu ke app names", hindi: "स्टार्ट मेन्यू के ऐप के नाम" },
  "app.close": { english: "app names from your Start menu", hinglish: "Start menu ke app names", hindi: "स्टार्ट मेन्यू के ऐप के नाम" },
  "context.active": { english: "the title of a window", hinglish: "ek window ka title", hindi: "एक विंडो का टाइटल" },
};
const OUTSIDE: Words = { english: "outside content Totum read", hinglish: "Totum ka padha hua bahar ka content", hindi: "Totum का पढ़ा हुआ बाहरी कंटेंट" };

/**
 * The cue on a step outside content may have shaped, from the capabilities that brought it in.
 * It says what was used, never who asked: Totum can't tell whether the user wanted the step.
 */
export function usesWords(sources: readonly string[], language: ReplyLanguage = "english"): string {
  const names = sources.map((id) => (Object.hasOwn(SOURCES, id) ? SOURCES[id]! : OUTSIDE)[language]);
  const parts = names.length > 0 ? [...new Set(names)] : [OUTSIDE[language]];
  switch (language) {
    case "english":
      return `Uses ${parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`}.`;
    case "hinglish":
      return `Isme istemal hua: ${parts.join(", ")}.`;
    case "hindi":
      return `इसमें इस्तेमाल हुआ: ${parts.join(", ")}।`;
  }
}

/** Starts a line that says what didn't happen: an error, or an action claimed but never tried. */
export const NOT_DONE: Words = { english: "Not done:", hinglish: "Nahi hua:", hindi: "नहीं हुआ:" };
