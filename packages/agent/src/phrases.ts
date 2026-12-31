// Totum's own fixed lines (not the model's), in each reply language.
import type { ModelResult, ReplyLanguage } from "@totum/shared";
import type { ClaimKind } from "./claims.js";

interface Phrases {
  done: string;
  noAnswer: string;
  tooManySteps: string;
  outOfSteps: (steps: number) => string;
  confused: string;
  rejected: string;
  /** An action the model claimed and Totum could do, but no step tried. */
  untried: (what: string) => string;
  /** A question about the PC right now that no tool was asked. */
  unchecked: (what: string) => string;
  /** A question whose only answer was an action nobody asked for. */
  noReply: string;
  /** What a claim was about. */
  kinds: Record<ClaimKind, string>;
  /** What a tool does, by capability, for one the model wrongly said Totum lacks. */
  tools: Record<string, string>;
}

export const PHRASES: Record<ReplyLanguage, Phrases> = {
  english: {
    done: "Done.",
    noAnswer: "The model gave no answer, and nothing was done. Try again.",
    tooManySteps: "I stopped: this took too many steps.",
    outOfSteps: (steps) => `I stopped after ${steps} steps without finishing.`,
    confused: "I couldn't work out the right steps for that. Try saying it another way.",
    rejected: "I stopped this task: too many steps were rejected or left unanswered.",
    untried: (what) => `I didn't try ${what}. Ask me again.`,
    unchecked: (what) => `I didn't check: ${what}. Ask me again.`,
    noReply: "I don't have a good answer to that. Try asking it another way.",
    kinds: {
      app: "opening an app",
      close: "closing an app",
      reminder: "setting a reminder",
      media: "using media controls",
      other: "something Totum has no tool for",
      task: "what you asked",
    },
    tools: {
      "app.open": "opening an app",
      "app.close": "closing an app",
      "files.read": "reading the file",
      "files.search": "searching your files",
      "files.list": "looking in the folder",
      "clipboard.read": "reading your clipboard",
      "clipboard.write": "copying it",
      "files.open": "opening the file",
      "context.active": "checking the active window",
      "reminder.set": "setting a reminder",
      "media.control": "using media controls",
      "system.status": "checking the computer",
    },
  },
  hinglish: {
    done: "Ho gaya.",
    noAnswer: "Model ne jawab nahi diya, aur kuch nahi hua. Phir se try karo.",
    tooManySteps: "Ruk gaya: isme bahut zyada steps lag rahe the.",
    outOfSteps: (steps) => `${steps} steps ke baad ruk gaya, kaam poora nahi hua.`,
    confused: "Sahi steps samajh nahi aaye. Dusre tareeke se bolo.",
    rejected: "Task rok diya: bahut saare steps reject hue ya unka jawab nahi mila.",
    untried: (what) => `Abhi try nahi kiya: ${what}. Phir se bolo.`,
    unchecked: (what) => `Check nahi kiya: ${what}. Phir se bolo.`,
    noReply: "Iska sahi jawab nahi de paya. Dusre tareeke se poocho.",
    kinds: {
      app: "app kholna",
      close: "app band karna",
      reminder: "reminder lagana",
      media: "media control",
      other: "aisa kaam jiska Totum ke paas tool nahi hai",
      task: "jo aapne kaha",
    },
    tools: {
      "app.open": "app kholna",
      "app.close": "app band karna",
      "files.read": "file padhna",
      "files.search": "files dhoondhna",
      "files.list": "folder dekhna",
      "clipboard.read": "clipboard padhna",
      "clipboard.write": "copy karna",
      "files.open": "file kholna",
      "context.active": "active window dekhna",
      "reminder.set": "reminder lagana",
      "media.control": "media control",
      "system.status": "computer check karna",
    },
  },
  hindi: {
    done: "हो गया।",
    noAnswer: "मॉडल ने जवाब नहीं दिया, और कुछ नहीं हुआ। फिर से कोशिश करें।",
    tooManySteps: "रुक गया: इसमें बहुत ज़्यादा स्टेप लग रहे थे।",
    outOfSteps: (steps) => `${steps} स्टेप के बाद रुक गया, काम पूरा नहीं हुआ।`,
    confused: "सही स्टेप समझ नहीं आए। दूसरे तरीके से कहें।",
    rejected: "टास्क रोक दिया: बहुत सारे स्टेप रिजेक्ट हुए या उनका जवाब नहीं मिला।",
    untried: (what) => `अभी कोशिश नहीं की: ${what}। फिर से कहें।`,
    unchecked: (what) => `चेक नहीं किया: ${what}। फिर से कहें।`,
    noReply: "इसका सही जवाब नहीं दे पाया। दूसरे तरीके से पूछें।",
    kinds: {
      app: "ऐप खोलना",
      close: "ऐप बंद करना",
      reminder: "रिमाइंडर लगाना",
      media: "मीडिया कंट्रोल",
      other: "ऐसा काम जिसका Totum के पास टूल नहीं है",
      task: "जो आपने कहा",
    },
    tools: {
      "app.open": "ऐप खोलना",
      "app.close": "ऐप बंद करना",
      "files.read": "फ़ाइल पढ़ना",
      "files.search": "फ़ाइलें ढूँढना",
      "files.list": "फ़ोल्डर देखना",
      "clipboard.read": "क्लिपबोर्ड पढ़ना",
      "clipboard.write": "कॉपी करना",
      "files.open": "फ़ाइल खोलना",
      "context.active": "एक्टिव विंडो देखना",
      "reminder.set": "रिमाइंडर लगाना",
      "media.control": "मीडिया कंट्रोल",
      "system.status": "कंप्यूटर चेक करना",
    },
  },
};

const PROBLEMS: Record<Exclude<ReplyLanguage, "english">, Record<string, string> & { other: string }> = {
  hinglish: {
    model_unreachable: "Model tak pahunch nahi paya. Internet ya model check karo.",
    model_timeout: "Model ne time par jawab nahi diya. Phir se try karo.",
    model_rate_limited: "Model abhi busy hai. Thodi der baad try karo.",
    model_not_configured: "Koi model set nahi hai (TOTUM_MODEL_BASE_URL, TOTUM_MODEL).",
    other: "Model se jawab nahi mila.",
  },
  hindi: {
    model_unreachable: "मॉडल तक पहुँच नहीं पाया। इंटरनेट या मॉडल चेक करें।",
    model_timeout: "मॉडल ने समय पर जवाब नहीं दिया। फिर से कोशिश करें।",
    model_rate_limited: "मॉडल अभी व्यस्त है। थोड़ी देर बाद कोशिश करें।",
    model_not_configured: "कोई मॉडल सेट नहीं है (TOTUM_MODEL_BASE_URL, TOTUM_MODEL)।",
    other: "मॉडल से जवाब नहीं मिला।",
  },
};

/** Why a model call failed. Host's own message (English, with details) or the same in short. */
export function modelProblem(result: Extract<ModelResult, { ok: false }>, language: ReplyLanguage): string {
  if (language === "english") return result.message;
  const problems = PROBLEMS[language];
  return Object.hasOwn(problems, result.code) ? problems[result.code]! : problems.other;
}
