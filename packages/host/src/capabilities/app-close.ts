// app.close (tier 1; tier 2 for the entries app.open calls risky: closing a terminal ends
// what runs in it, unasked): asks an app's windows to close, by name, like their X button. The
// app can still ask to save. It never ends a process, and refuses Totum and the programs
// Windows runs on. The name picks a Start-menu entry, exactly as in app.open.
// No undo: opening the app again wouldn't bring back what was in it (ADR 0009).
import { type AppCloseInput, type AppCloseOutput, appCloseSpec, type Capability, type Result } from "@totum/shared";
import type { AppCloser, CloseOutcome } from "../os/close-app.js";
import { CallRefused } from "../refusal.js";
import { type AppIndex, namesApp, normalizeName, pickApp, targetOf } from "./app-open.js";

type Refusal = Extract<Result<never>, { ok: false }>;

const OWN_APP = { code: "own_app", message: "Totum doesn't close itself.", hint: "Tell the user they can quit Totum themselves." };
const SYSTEM_APP = { code: "system_app", message: "Totum doesn't close that: Windows itself runs on it.", hint: "Tell the user. Don't look for another way." };

/** Names refused before the user is asked. The windows are checked again when it runs. */
const OWN_NAME = /^totum\b/;
const SYSTEM_NAME = /^(?:(?:file|windows) )?explorer$|^(?:taskbar|start menu|desktop)$/;

const FAILED: Record<Exclude<CloseOutcome, "closed">, Omit<Refusal, "ok" | "untrusted">> = {
  open: {
    code: "still_open",
    message: "The app was asked to close but is still open. It may be asking the user to save.",
    hint: "Tell the user to look at the app. Don't try again.",
  },
  none: { code: "app_not_running", message: "Totum found no open window of that app.", hint: "Tell the user it doesn't seem to be open." },
  system: SYSTEM_APP,
  self: OWN_APP,
  blocked: { code: "close_blocked", message: "Windows didn't let Totum close that app: it runs as administrator.", hint: "Tell the user to close it themselves." },
  stopped: { code: "stopped", message: "The task was stopped while this ran.", hint: "Don't continue the task." },
  failed: { code: "close_failed", message: "Windows couldn't close that app.", hint: "Tell the user it didn't work." },
};

export function appClose(index: AppIndex, close: AppCloser): Capability<AppCloseInput, AppCloseOutput> {
  const { resolve, scopeOf, targetName, redact } = namesApp(index);
  const refuse = (input: AppCloseInput) => {
    const names = [normalizeName(input.name), normalizeName(resolve(input)?.name ?? "")];
    for (const [pattern, why] of [[OWN_NAME, OWN_APP], [SYSTEM_NAME, SYSTEM_APP]] as const) {
      if (names.some((name) => pattern.test(name))) throw new CallRefused(why.code, why.message, why.hint);
    }
  };

  return {
    ...appCloseSpec,
    scopeOf: (input) => {
      refuse(input);
      return scopeOf(input);
    },
    targetName,
    redact,
    tierOf: (input) => (resolve(input)?.risk ? 2 : 1),
    describe: (input) => {
      const entry = resolve(input);
      if (!entry) return `Ask the app called ${JSON.stringify(input.name)} to close`;
      const what = entry.kind === "lnk" ? "shortcut" : "installed app";
      const risk = entry.risk ? `. Asks every time: ${entry.risk}` : "";
      return `Ask every window of ${JSON.stringify(entry.name)} to close (${what} ${targetOf(entry)})${risk}`;
    },
    async run(input, { signal }): Promise<Result<AppCloseOutput>> {
      const found = index.match(input.name);
      const built = index.built;
      void index.refresh();
      const picked = pickApp(found, built, input.name, "app_close");
      if (!picked.ok) return picked;
      const outcome = await close(picked.entry, signal);
      if (outcome !== "closed") return { ok: false, untrusted: false, ...FAILED[outcome] };
      // The model's own words back, so no Start-menu text reaches it unlabelled. No undo token.
      return { ok: true, untrusted: false, output: { closed: input.name } };
    },
    undo: async (): Promise<Result<null>> => ({
      ok: false,
      code: "not_undoable",
      message: "Totum can't bring back what was open in an app it closed. Open the app again yourself.",
      untrusted: false,
    }),
  };
}
