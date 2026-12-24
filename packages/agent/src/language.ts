// Which language to answer in, from the user's latest message alone. A small
// fixed check rather than the model's judgement: models drift toward the
// language of earlier turns.
import type { ReplyLanguage } from "@totum/shared";

const set = (words: string) => new Set(words.split(" "));

/** Hindi words in Latin letters that aren't English words too. */
const HINGLISH = set(
  "hai hain hoon hun kya kyu kyun kyon karo karna karke kar kardo karde karta karti kiya khol kholo kholna kholdo khul band chalu chalao chala lagao laga lagana lagado " +
    "mein mai maine mera meri mere mujhe mujhko hum hamara tum tumhara tera aap aapka aapki apna apni ka ki ke ko se ne aur ya lekin magar phir fir " +
    "nahi nahin nhi mat batao bata bolo bol dikhao dikha sunao suno accha acha achha theek thik haan haa ji kitna kitni kitne kaun kaunsa kab kahan kaha kaise kaisa kaisi " +
    "yeh ye woh wo yaar bhai abhi baad pehle ek teen chaar paanch minat ghanta ghante gaana gana gaane awaz awaaz badhao badha kam zyada thoda dena dedo chahiye raha rahi rahe gaya gayi " +
    "tha thi wala wali kuch sab bhi shukriya dhanyavad dhanyawad namaste yaad dilana rok roko",
);
/** Everyday English grammar words. Left out: "do", "me", "to", "is", "main", which are Hinglish words as well. */
const ENGLISH = set(
  "the a an and or but are was were be been am i i'm i'll you your my mine we our he she they them it its it's this that these those " +
    "what what's when where who why how which can could would should will shall may did does don't doesn't have has had not " +
    "of in on at for from with about into by as if then than please tell show there here some any all",
);
/** Says nothing about the language: the last one stays. */
const NEUTRAL = set("ok okay okey k kk thanks thank thankyou thx ty you so much very yes no yeah yep yup nope sure fine cool great nice good perfect done hmm hm");

/**
 * Devanagari, Hinglish or English, whichever the message is mostly made of. App
 * names and other loanwords count for none. `previous` is used only for "ok",
 * "thanks" and messages with no words.
 */
export function detectLanguage(text: string, previous: ReplyLanguage = "english"): ReplyLanguage {
  const words = text.toLowerCase().replace(/[’‘]/g, "'").match(/[\p{L}\p{M}']+/gu) ?? [];
  if (words.every((w) => NEUTRAL.has(w))) return previous;
  const devanagari = words.filter((w) => /\p{Script=Devanagari}/u.test(w)).length;
  const hinglish = words.filter((w) => HINGLISH.has(w)).length;
  const english = words.filter((w) => ENGLISH.has(w)).length;
  // On a tie the Hindi words decide: "timer set karo for 5 minutes" is Hinglish.
  if (devanagari > 0 && devanagari >= Math.max(hinglish, english)) return "hindi";
  return hinglish > 0 && hinglish >= english ? "hinglish" : "english";
}
