// What the island says about a capability. Fixed words chosen here, never the
// model's, so outside content can't write on the island. No zod: the ui bundles this.

/** What a reply is written in: English, Hindi in Latin letters, or Hindi in Devanagari. */
export const REPLY_LANGUAGES = ["english", "hinglish", "hindi"] as const;
export type ReplyLanguage = (typeof REPLY_LANGUAGES)[number];

type Words = Record<ReplyLanguage, string>;

const LABELS: Record<string, Words> = {
  "system.status": { english: "Checking your computer", hinglish: "Computer check ho raha hai", hindi: "कंप्यूटर चेक हो रहा है" },
  "app.open": { english: "Opening an app", hinglish: "App khul raha hai", hindi: "ऐप खुल रहा है" },
  "media.control": { english: "Using media controls", hinglish: "Media control ho raha hai", hindi: "मीडिया कंट्रोल हो रहा है" },
  "reminder.set": { english: "Setting a reminder", hinglish: "Reminder lag raha hai", hindi: "रिमाइंडर लग रहा है" },
};

const OTHER: Words = { english: "Working", hinglish: "Kaam ho raha hai", hindi: "काम हो रहा है" };

export const capabilityLabel = (capability: string, language: ReplyLanguage = "english"): { doing: string } => ({
  doing: (Object.hasOwn(LABELS, capability) ? LABELS[capability]! : OTHER)[language],
});

/** Starts the line of a reply that says what didn't happen; the pill shows that line. */
export const NOT_DONE: Words = { english: "Not done:", hinglish: "Nahi hua:", hindi: "नहीं हुआ:" };
