// What a step did, or why it didn't, in plain words of the user's language:
// "Didn't open Camera - you said no", never "app.open (not_granted)".
import type { ReplyLanguage } from "@totum/shared";
import { baseName, type Step } from "./claims.js";

interface Words {
  did: string;
  didnt: string;
}

interface OutcomeWords {
  step: (step: Step) => Words;
  /** By result code. */
  because: Record<string, string>;
  /** For any other code. */
  unknown: string;
  /** It ran, but its result couldn't be checked. */
  unsure: string;
  stop: string;
}

/** On one short line. */
const short = (raw: unknown) => (typeof raw === "string" ? raw.replace(/[\p{Cc}\p{Cf}\s\u2028\u2029]+/gu, " ").trim().slice(0, 40) : "");

/** The app's name as this call had it. */
function appName(step: Step): string {
  const name = short(step.input["name"]);
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const fileName = (step: Step) => short(baseName(step.input["path"]));

const isVolume = (step: Step) => /^(?:volume|mute)/.test(String(step.input["action"]));

const OUTCOMES: Record<ReplyLanguage, OutcomeWords> = {
  english: {
    step: (step) => {
      switch (step.capability) {
        case "app.open": {
          const app = appName(step) || "the app";
          return { did: `Opened ${app}`, didnt: `Didn't open ${app}` };
        }
        case "app.close": {
          const app = appName(step) || "the app";
          return { did: `Closed ${app}`, didnt: `Didn't close ${app}` };
        }
        case "reminder.set":
          return { did: "Set the reminder", didnt: "Didn't set the reminder" };
        case "media.control":
          return isVolume(step)
            ? { did: "Changed the volume", didnt: "Didn't change the volume" }
            : { did: "Used the media controls", didnt: "Didn't use the media controls" };
        case "system.status":
          return { did: "Checked the computer", didnt: "Didn't check the computer" };
        case "files.search":
          return { did: "Searched your files", didnt: "Didn't search your files" };
        case "files.list":
          return { did: "Looked in the folder", didnt: "Didn't look in the folder" };
        case "files.read":
          return { did: "Read the file", didnt: "Didn't read the file" };
        case "clipboard.read":
          return { did: "Read your clipboard", didnt: "Didn't read your clipboard" };
        case "clipboard.write":
          return { did: "Copied it", didnt: "Didn't copy it" };
        case "files.open": {
          const file = fileName(step) || "the file";
          return { did: `Opened ${file}`, didnt: `Didn't open ${file}` };
        }
        case "context.active":
          return { did: "Checked the active window", didnt: "Didn't check the active window" };
        default:
          return { did: `Ran ${step.capability}`, didnt: `Didn't run ${step.capability}` };
      }
    },
    because: {
      not_granted: "you said no",
      rejected: "you said no",
      approval_reject_limit: "too many steps were turned down",
      approval_timeout: "nobody answered the question",
      grant_prompt_limit: "it would have taken too many permission questions",
      approval_busy: "other questions were still open",
      app_not_found: "it isn't in the Start menu",
      app_ambiguous: "several apps match that name",
      app_index_loading: "Totum is still reading the Start menu",
      changed_since_asked: "it changed in the meantime",
      launch_failed: "Windows couldn't open it",
      app_not_running: "it has no open window",
      still_open: "it's still open and may be asking you to save",
      system_app: "Windows itself runs on it",
      own_app: "that's Totum itself",
      close_blocked: "it runs as administrator",
      close_failed: "Windows couldn't close it",
      key_failed: "Windows didn't accept it",
      stopped: "the task was stopped",
      host_unavailable: "Totum's host didn't answer",
      file_not_found: "it isn't there",
      file_too_big: "it's over 10 MB",
      unsupported_type: "Totum can't read that kind of file",
      read_failed: "Windows couldn't read it",
      parse_failed: "it's broken or too complex",
      parse_timeout: "reading it took too long",
      encrypted: "it's password protected",
      no_text: "it has no text in it",
      clipboard_failed: "Windows didn't allow it",
      clipboard_private: "it was marked private",
      clipboard_not_text: "there's something other than text on it",
      type_not_opened: "that kind of file could run code",
      no_window: "no app window is open",
      window_unreadable: "Windows couldn't say which one it is",
      folder_not_found: "there's no such folder",
    },
    unknown: "something went wrong",
    unsure: "but Totum couldn't confirm it",
    stop: ".",
  },
  hinglish: {
    step: (step) => {
      switch (step.capability) {
        case "app.open": {
          const app = appName(step) || "App";
          return { did: `${app} khola`, didnt: `${app} nahi khola` };
        }
        case "app.close": {
          const app = appName(step) || "App";
          return { did: `${app} band kiya`, didnt: `${app} band nahi kiya` };
        }
        case "reminder.set":
          return { did: "Reminder lagaya", didnt: "Reminder nahi lagaya" };
        case "media.control":
          return isVolume(step)
            ? { did: "Volume badla", didnt: "Volume nahi badla" }
            : { did: "Media control kiya", didnt: "Media control nahi kiya" };
        case "system.status":
          return { did: "Computer check kiya", didnt: "Computer check nahi kiya" };
        case "files.search":
          return { did: "Files dhoondhi", didnt: "Files nahi dhoondhi" };
        case "files.list":
          return { did: "Folder dekha", didnt: "Folder nahi dekha" };
        case "files.read":
          return { did: "File padhi", didnt: "File nahi padhi" };
        case "clipboard.read":
          return { did: "Clipboard padha", didnt: "Clipboard nahi padha" };
        case "clipboard.write":
          return { did: "Copy kiya", didnt: "Copy nahi kiya" };
        case "files.open": {
          const file = fileName(step) || "File";
          return { did: `${file} kholi`, didnt: `${file} nahi kholi` };
        }
        case "context.active":
          return { did: "Active window dekhi", didnt: "Active window nahi dekhi" };
        default:
          return { did: `${step.capability} chalaya`, didnt: `${step.capability} nahi chalaya` };
      }
    },
    because: {
      not_granted: "aapne mana kiya",
      rejected: "aapne mana kiya",
      approval_reject_limit: "bahut saare steps mana hue",
      approval_timeout: "sawaal ka jawab nahi mila",
      grant_prompt_limit: "bahut zyada permission maangni padti",
      approval_busy: "dusre sawaal abhi khule the",
      app_not_found: "ye Start menu mein nahi hai",
      app_ambiguous: "is naam ke kai apps hain",
      app_index_loading: "Totum abhi Start menu padh raha hai",
      changed_since_asked: "is beech ye badal gaya",
      launch_failed: "Windows ise khol nahi paya",
      app_not_running: "iski koi window khuli nahi hai",
      still_open: "ye abhi khula hai, shayad save karne ka pooch raha hai",
      system_app: "Windows khud ispar chalta hai",
      own_app: "ye Totum khud hai",
      close_blocked: "ye administrator ki tarah chal raha hai",
      close_failed: "Windows ise band nahi kar paya",
      key_failed: "Windows ne ise nahi maana",
      stopped: "task rok diya gaya",
      host_unavailable: "Totum ke host ne jawab nahi diya",
      file_not_found: "ye file nahi mili",
      file_too_big: "ye 10 MB se badi hai",
      unsupported_type: "Totum is tarah ki file nahi padh sakta",
      read_failed: "Windows ise padh nahi paya",
      parse_failed: "file kharab ya bahut complex hai",
      parse_timeout: "padhne mein bahut time lag raha tha",
      encrypted: "ispar password laga hai",
      no_text: "isme koi text nahi hai",
      clipboard_failed: "Windows ne ise nahi hone diya",
      clipboard_private: "usko private mark kiya gaya hai",
      clipboard_not_text: "usme text nahi hai",
      type_not_opened: "is tarah ki file code chala sakti hai",
      no_window: "koi app window khuli nahi hai",
      window_unreadable: "Windows bata nahi paya",
      folder_not_found: "aisa koi folder nahi hai",
    },
    unknown: "kuch gadbad ho gayi",
    unsure: "par Totum confirm nahi kar paya",
    stop: ".",
  },
  hindi: {
    step: (step) => {
      switch (step.capability) {
        case "app.open": {
          const app = appName(step) || "ऐप";
          return { did: `${app} खोला`, didnt: `${app} नहीं खोला` };
        }
        case "app.close": {
          const app = appName(step) || "ऐप";
          return { did: `${app} बंद किया`, didnt: `${app} बंद नहीं किया` };
        }
        case "reminder.set":
          return { did: "रिमाइंडर लगाया", didnt: "रिमाइंडर नहीं लगाया" };
        case "media.control":
          return isVolume(step)
            ? { did: "वॉल्यूम बदला", didnt: "वॉल्यूम नहीं बदला" }
            : { did: "मीडिया कंट्रोल किया", didnt: "मीडिया कंट्रोल नहीं किया" };
        case "system.status":
          return { did: "कंप्यूटर चेक किया", didnt: "कंप्यूटर चेक नहीं किया" };
        case "files.search":
          return { did: "फ़ाइलें ढूँढीं", didnt: "फ़ाइलें नहीं ढूँढीं" };
        case "files.list":
          return { did: "फ़ोल्डर देखा", didnt: "फ़ोल्डर नहीं देखा" };
        case "files.read":
          return { did: "फ़ाइल पढ़ी", didnt: "फ़ाइल नहीं पढ़ी" };
        case "clipboard.read":
          return { did: "क्लिपबोर्ड पढ़ा", didnt: "क्लिपबोर्ड नहीं पढ़ा" };
        case "clipboard.write":
          return { did: "कॉपी किया", didnt: "कॉपी नहीं किया" };
        case "files.open": {
          const file = fileName(step) || "फ़ाइल";
          return { did: `${file} खोली`, didnt: `${file} नहीं खोली` };
        }
        case "context.active":
          return { did: "एक्टिव विंडो देखी", didnt: "एक्टिव विंडो नहीं देखी" };
        default:
          return { did: `${step.capability} चलाया`, didnt: `${step.capability} नहीं चलाया` };
      }
    },
    because: {
      not_granted: "आपने मना किया",
      rejected: "आपने मना किया",
      approval_reject_limit: "बहुत सारे स्टेप मना हुए",
      approval_timeout: "सवाल का जवाब नहीं मिला",
      grant_prompt_limit: "बहुत ज़्यादा अनुमति माँगनी पड़ती",
      approval_busy: "दूसरे सवाल अभी खुले थे",
      app_not_found: "यह स्टार्ट मेन्यू में नहीं है",
      app_ambiguous: "इस नाम के कई ऐप हैं",
      app_index_loading: "Totum अभी स्टार्ट मेन्यू पढ़ रहा है",
      changed_since_asked: "इस बीच यह बदल गया",
      launch_failed: "Windows इसे खोल नहीं पाया",
      app_not_running: "इसकी कोई विंडो खुली नहीं है",
      still_open: "यह अभी खुला है, शायद सेव करने का पूछ रहा है",
      system_app: "Windows खुद इस पर चलता है",
      own_app: "यह Totum खुद है",
      close_blocked: "यह एडमिनिस्ट्रेटर की तरह चल रहा है",
      close_failed: "Windows इसे बंद नहीं कर पाया",
      key_failed: "Windows ने इसे नहीं माना",
      stopped: "टास्क रोक दिया गया",
      host_unavailable: "Totum के होस्ट ने जवाब नहीं दिया",
      file_not_found: "यह फ़ाइल नहीं मिली",
      file_too_big: "यह 10 MB से बड़ी है",
      unsupported_type: "Totum इस तरह की फ़ाइल नहीं पढ़ सकता",
      read_failed: "Windows इसे पढ़ नहीं पाया",
      parse_failed: "फ़ाइल ख़राब या बहुत जटिल है",
      parse_timeout: "पढ़ने में बहुत समय लग रहा था",
      encrypted: "इस पर पासवर्ड लगा है",
      no_text: "इसमें कोई टेक्स्ट नहीं है",
      clipboard_failed: "Windows ने ऐसा नहीं होने दिया",
      clipboard_private: "उसे निजी के रूप में चिह्नित किया गया है",
      clipboard_not_text: "उसमें टेक्स्ट नहीं है",
      type_not_opened: "इस तरह की फ़ाइल कोड चला सकती है",
      no_window: "कोई ऐप विंडो खुली नहीं है",
      window_unreadable: "Windows बता नहीं पाया",
      folder_not_found: "ऐसा कोई फ़ोल्डर नहीं है",
    },
    unknown: "कुछ गड़बड़ हो गई",
    unsure: "पर Totum पक्का नहीं कर पाया",
    stop: "।",
  },
};

/** One step's outcome, without a full stop. */
export function outcomeOf(step: Step, language: ReplyLanguage): string {
  const words = OUTCOMES[language];
  const { did, didnt } = words.step(step);
  if (step.ok) return did;
  const code = step.code ?? "";
  if (code === "verify_failed") return `${did} - ${words.unsure}`;
  return `${didnt} - ${Object.hasOwn(words.because, code) ? words.because[code]! : words.unknown}`;
}

/** The steps that failed, one sentence each, all on one line (the pill shows a reply's last line). */
export function failuresOf(steps: readonly Step[], language: ReplyLanguage): string {
  const sentences = steps.filter((s) => !s.ok).map((s) => outcomeOf(s, language) + OUTCOMES[language].stop);
  return [...new Set(sentences)].join(" ");
}
