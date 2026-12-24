// "What can you do?" is answered here, from the tools this build really offers,
// not by the model: small models invent abilities or claim to have used one.
import { abilityWords, type ModelToolDef, type ReplyLanguage } from "@totum/shared";
import { capabilityFor } from "./tools.js";

const set = (words: string) => new Set(words.split(" "));

/** How to answer, greetings and the like: they don't change the question. */
const ASIDE = set(
  "hi hello hey ok okay so please pls totum briefly brief short shortly quick quickly simple simply tell explain just in a one two line lines sentence sentences word words " +
    "mein mai me batao bata batana bataiye bolo bol samjhao zara jara yaar bhai accha acha mujhe mujhko do dijiye ek " +
    "में बताओ बता बताइए बताना बोलो ज़रा जरा यार भाई अच्छा मुझे दो संक्षेप छोटा शॉर्ट एक लाइन हैलो नमस्ते",
);
/** Everything such a question is made of. Any other word makes it about something else. */
const ENGLISH = set("what which can could you u your are is the all else things thing stuff kind kinds of sort able capable to for me my with on pc computer help do features feature capabilities abilities skills actually really exactly everything");
const HINDI = set(
  "tum aap tu tumhare aapke tumse aapse kya kaun kaunse konse kar karte karta karti kr sakte sakta sakti ho hai hain h kaam cheez cheezein cheeze sab sabhi kuch aur mere meri liye madad help features " +
    "तुम आप तू क्या कौन कौनसे से कर करते करता करती सकते सकता सकती हो है हैं काम चीज़ें चीजें सब कुछ और मेरे मेरी लिए मदद",
);

const has = (words: readonly string[], options: string) => words.some((w) => set(options).has(w));

/** Whether the whole message only asks what Totum can do. */
export function asksAbilities(text: string): boolean {
  const all = text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{M}\p{N}']+/gu) ?? [];
  // "do" and "me" are asides in Hinglish and part of the question in English.
  if (has(all, "what which") && all.every((w) => ENGLISH.has(w) || ASIDE.has(w))) {
    return has(all, "features feature capabilities abilities skills") || (has(all, "you u") && has(all, "can could able capable") && has(all, "do help of"));
  }
  const words = all.filter((w) => !ASIDE.has(w));
  return (
    words.length > 0 &&
    words.every((w) => HINDI.has(w)) &&
    has(words, "kya kaun kaunse konse क्या कौन कौनसे") &&
    has(words, "tum aap tu tumhare aapke तुम आप तू sakte sakta sakti सकते सकता सकती") &&
    has(words, "kar karte karta karti kr madad help features कर करते करता करती मदद")
  );
}

/** What the offered tools can do, in one sentence; undefined when none has words. */
export function abilitiesAnswer(tools: readonly ModelToolDef[], language: ReplyLanguage): string | undefined {
  const items = tools.flatMap((tool) => abilityWords(capabilityFor(tool.name, tools) ?? "", language) ?? []);
  if (items.length === 0) return undefined;
  const list = (and: string) => (items.length === 1 ? items[0]! : `${items.slice(0, -1).join(", ")} ${and} ${items.at(-1)!}`);
  switch (language) {
    case "english":
      return `I can ${list("and")}.`;
    case "hinglish":
      return `Main ye kar sakta hoon: ${list("aur")}.`;
    case "hindi":
      return `मैं ये कर सकता हूँ: ${list("और")}।`;
  }
}
