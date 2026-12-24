// The fixed words around a permission question, in the user's language. The exact
// action an approval shows is written by host, in English.
import type { GrantLifetime, ReplyLanguage, Tier } from "@totum/shared";
import { lifetimeLabel, tierLabel } from "../format.js";

export interface ApprovalWords {
  /** Title for a capability with no words of its own. */
  allow: (capability: string) => string;
  run: (capability: string) => string;
  untrusted: string;
  hidden: string;
  /** Under text that needs scrolling. */
  lines: (count: number, readAll: boolean) => string;
  tier: (tier: Tier) => string;
  logged: string;
  askedByYou: string;
  /** Approving also grants this for the session. */
  grantsSession: string;
  refuse: string;
  allowFor: (lifetime: GrantLifetime) => string;
  hint: string;
  reject: string;
  approve: string;
  approveHint: string;
}

const HINGLISH_TIERS: Record<Tier, string> = {
  0: "Tier 0 · sirf dekhta hai",
  1: "Tier 1 · wapas ho sakta hai",
  2: "Tier 2 · wapas karna mushkil",
  3: "Tier 3 · computer se bahar jata hai",
};
const HINDI_TIERS: Record<Tier, string> = {
  0: "टियर 0 · सिर्फ़ देखता है",
  1: "टियर 1 · वापस हो सकता है",
  2: "टियर 2 · वापस करना मुश्किल",
  3: "टियर 3 · कंप्यूटर से बाहर जाता है",
};

export const APPROVAL_WORDS: Record<ReplyLanguage, ApprovalWords> = {
  english: {
    allow: (capability) => `Allow ${capability}?`,
    run: (capability) => `Run ${capability}?`,
    untrusted: "This step was suggested by content Totum read, not by you.",
    hidden: "This text has hidden characters, shown as [U+…].",
    lines: (count, readAll) => `${count} lines. ${readAll ? "You've reached the end." : "Scroll to the end first."}`,
    tier: tierLabel,
    logged: "Will be logged",
    askedByYou: "Asked by you · will be logged",
    grantsSession: "Approving also allows this here until Totum closes.",
    refuse: "Don't allow",
    allowFor: (lifetime) => (lifetime === "always" ? "Always allow" : `Allow (${lifetimeLabel(lifetime).toLowerCase()})`),
    hint: "Enter and Esc don't allow. Only a click allows.",
    reject: "Reject",
    approve: "Approve",
    approveHint: "Enter and Esc both reject. Only a click on Approve runs it.",
  },
  hinglish: {
    allow: (capability) => `${capability} allow karein?`,
    run: (capability) => `${capability} chalaun?`,
    untrusted: "Ye step Totum ke padhe hue content se aaya hai, aapse nahi.",
    hidden: "Is text mein chhupe characters hain, [U+…] ki tarah dikhaye gaye.",
    lines: (count, readAll) => `${count} lines. ${readAll ? "Aap end tak pahunch gaye." : "Pehle end tak scroll karo."}`,
    tier: (tier) => HINGLISH_TIERS[tier],
    logged: "Log mein likha jayega",
    askedByYou: "Aapne kaha · log mein likha jayega",
    grantsSession: "Haan karne se ye Totum band hone tak yahan allow rahega.",
    refuse: "Mat karo",
    allowFor: (lifetime) => (lifetime === "always" ? "Hamesha allow" : "Allow (is session)"),
    hint: "Enter aur Esc se allow nahi hota. Sirf click se hota hai.",
    reject: "Mat karo",
    approve: "Haan, karo",
    approveHint: "Enter aur Esc se nahi hota. Sirf \"Haan, karo\" par click se hota hai.",
  },
  hindi: {
    allow: (capability) => `${capability} की अनुमति दें?`,
    run: (capability) => `${capability} चलाऊँ?`,
    untrusted: "यह स्टेप Totum के पढ़े हुए कंटेंट से आया है, आपसे नहीं।",
    hidden: "इस टेक्स्ट में छिपे अक्षर हैं, [U+…] की तरह दिखाए गए।",
    lines: (count, readAll) => `${count} लाइनें। ${readAll ? "आप अंत तक पहुँच गए।" : "पहले अंत तक स्क्रॉल करें।"}`,
    tier: (tier) => HINDI_TIERS[tier],
    logged: "लॉग में लिखा जाएगा",
    askedByYou: "आपने कहा · लॉग में लिखा जाएगा",
    grantsSession: "हाँ करने से Totum बंद होने तक यहाँ इसकी अनुमति रहेगी।",
    refuse: "अनुमति न दें",
    allowFor: (lifetime) => (lifetime === "always" ? "हमेशा अनुमति दें" : "अनुमति दें (यह सेशन)"),
    hint: "Enter और Esc से अनुमति नहीं मिलती। सिर्फ़ क्लिक से मिलती है।",
    reject: "मत करो",
    approve: "हाँ, करो",
    approveHint: "Enter और Esc से नहीं होता। सिर्फ़ \"हाँ, करो\" पर क्लिक से होता है।",
  },
};
