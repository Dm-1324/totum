// app.open (tier 1; tier 2 for risky entries, ADR 0009): opens an installed app by name. Host keeps its own index
// of what the Start menu lists (.lnk files plus packaged apps such as Windows 11
// Notepad) and launches only an entry from it; the model supplies a name,
// never a path (ADR 0008). Undo refuses honestly: closing by process name
// could close the user's other windows and lose work.
//
// Grants and dialogs name the exact target (shortcut path or packaged app id),
// not just a display name. Display names can come from third parties (a Store
// app picks its own), so they reach the model only marked untrusted.
import { open, readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { type AppOpenInput, type AppOpenOutput, appOpenSpec, type Capability, type Result, type Scope, type StopSignal } from "@totum/shared";
import { frontLauncher, type FrontLauncher } from "../os/front.js";
import { explorerExe, runPowerShell, runProgram } from "../os/powershell.js";

export type AppEntry =
  | { name: string; kind: "lnk"; path: string; risk?: string | undefined }
  | { name: string; kind: "packaged"; appId: string; risk?: string | undefined };

/** What host read from a .lnk file itself (see `readLnkHints`). */
export interface LnkHints {
  /** The shortcut's "Run as administrator" flag. */
  runsAsAdmin: boolean;
  /** Its target or arguments name a shell, terminal or the registry editor. */
  shellTarget: boolean;
}

export interface Shortcut {
  name: string;
  path: string;
  hints?: LnkHints | undefined;
}

export type LaunchOutcome = "launched" | "stopped" | "changed" | "failed";

/** Where the index comes from and how an entry is launched. Injectable for tests. */
export interface AppSource {
  shortcuts(): Promise<Shortcut[]>;
  packaged(): Promise<Array<{ name: string; appId: string }>>;
  /** Checks `signal` and the entry again right before launching: getting ready takes time. */
  launch(entry: AppEntry, signal: StopSignal): Promise<LaunchOutcome>;
}

/** How long a built index is reused before the next call rebuilds it. */
export const INDEX_TTL_MS = 5 * 60_000;

/** A packaged app id: `PackageFamilyName!AppId`, e.g. `Microsoft.WindowsNotepad_8wekyb3d8bbwe!App`. */
const PACKAGED_ID = /^[A-Za-z0-9.-]+_[a-z0-9]+![A-Za-z0-9._-]+$/;

export const normalizeName = (text: string) => text.toLowerCase().replace(/\.(exe|lnk)$/, "").replace(/[^a-z0-9]+/g, " ").trim();

export class AppIndex {
  #entries: AppEntry[] = [];
  #builtAt = -Infinity;
  #building: Promise<void> | undefined;

  constructor(
    private readonly source: AppSource,
    private readonly now: () => number = Date.now,
  ) {}

  /** True once the index has been built at least once. */
  get built(): boolean {
    return this.#builtAt !== -Infinity;
  }

  /** Entries as last built (possibly empty before the first build). */
  get entries(): readonly AppEntry[] {
    return this.#entries;
  }

  /** Rebuilds if stale (or `force`d). Never rejects; a failed source contributes nothing. */
  async refresh(force = false): Promise<void> {
    if (!force && this.now() - this.#builtAt < INDEX_TTL_MS) return;
    this.#building ??= this.#build().finally(() => (this.#building = undefined));
    return this.#building;
  }

  async #build(): Promise<void> {
    const [shortcuts, packaged] = await Promise.all([
      this.source.shortcuts().catch(() => []),
      this.source.packaged().catch(() => []),
    ]);
    // Only identical display names are merged (shortcuts first: a .lnk wins over a
    // packaged app of the same name). Names that differ, even only in symbols
    // ("Notepad" and "Notepad++"), stay separate entries.
    const byName = new Map<string, AppEntry>();
    for (const s of shortcuts) {
      const key = s.name.trim().toLowerCase();
      const words = normalizeName(s.name);
      if (words && !byName.has(key)) {
        byName.set(key, { name: s.name, kind: "lnk", path: s.path, risk: riskOf(s.name, undefined, s.hints) });
      }
    }
    for (const p of packaged) {
      const key = p.name.trim().toLowerCase();
      if (normalizeName(p.name) && PACKAGED_ID.test(p.appId) && !byName.has(key)) {
        byName.set(key, { name: p.name, kind: "packaged", appId: p.appId, risk: riskOf(p.name, p.appId, undefined) });
      }
    }
    this.#entries = [...byName.values()];
    this.#builtAt = this.now();
  }

  /** The best matches for what the user said: one entry, several equally good ones, or none. */
  match(query: string): AppEntry[] {
    const q = normalizeName(query);
    if (!q) return [];
    const exact = query.trim().toLowerCase();
    let best = 0;
    let found: AppEntry[] = [];
    for (const entry of this.#entries) {
      // The name exactly as written beats one that only matches without its symbols.
      const score = entry.name.trim().toLowerCase() === exact ? 110 : scoreName(normalizeName(entry.name), q);
      if (score > best) {
        best = score;
        found = [entry];
      } else if (score === best && score > 0) {
        found.push(entry);
      }
    }
    return found;
  }
}

/**
 * 100 exact, 80 name starts with it, 60 a word starts with it, 55 word by word
 * with initials ("vs code" = Visual Studio Code), 50 it contains the whole name.
 */
function scoreName(name: string, query: string): number {
  if (name === query) return 100;
  if (name.startsWith(query)) return 80;
  if (name.split(" ").some((word) => word.startsWith(query))) return 60;
  if (wordsMatch(name.split(" "), query.split(" "))) return 55;
  if (` ${query} `.includes(` ${name} `)) return 50;
  return 0;
}

/** Each query word starts the next name word, or is the initials of the next few name words. */
function wordsMatch(name: readonly string[], query: readonly string[], i = 0, j = 0): boolean {
  if (j === query.length) return true;
  if (i >= name.length) return false;
  const q = query[j]!;
  if (name[i]!.startsWith(q) && wordsMatch(name, query, i + 1, j + 1)) return true;
  if (q.length > 1 && i + q.length <= name.length) {
    const initials = name.slice(i, i + q.length).map((w) => w[0]).join("");
    if (initials === q && wordsMatch(name, query, i + q.length, j + 1)) return true;
  }
  return false;
}

const quote = (text: string) => JSON.stringify(text);

// Risky entries are tier 2: approval every time (ADR 0009). Matched on the
// normalized display name (words), the packaged app id, and the .lnk itself.
const RISKY_NAMES: ReadonlyArray<[RegExp, string]> = [
  [/\b(uninstall|uninstaller|install|installer|setup|remove|repair)\b/, "installer or uninstaller"],
  [/\b(cmd|command prompt|powershell|pwsh|terminal|wsl|bash|shell|ubuntu|debian|kali|opensuse)\b/, "terminal or shell"],
  [/\b(regedit|regedt32|registry editor)\b/, "registry editor"],
  [/\b(admin|administrator|elevated)\b/, "runs as administrator"],
];
const RISKY_APP_IDS: ReadonlyArray<[RegExp, string]> = [
  [/^Microsoft\.(WindowsTerminal|PowerShell)/i, "terminal or shell"],
  [/^(CanonicalGroupLimited|TheDebianProject|KaliLinux|46932SUSE)\./i, "terminal or shell"],
  // WSL as a whole id segment only ("windowslive" in Mail's id must not match).
  [/(^|[._!])(wsl|WindowsSubsystemForLinux)([._!]|$)/i, "terminal or shell"],
];

/** Why opening this entry needs approval every time, or undefined if it doesn't. */
export function riskOf(name: string, appId: string | undefined, hints: LnkHints | undefined): string | undefined {
  if (hints?.runsAsAdmin) return "runs as administrator";
  if (hints?.shellTarget) return "starts a shell, script host or the registry editor";
  const words = normalizeName(name);
  for (const [pattern, reason] of RISKY_NAMES) if (pattern.test(words)) return reason;
  if (appId) for (const [pattern, reason] of RISKY_APP_IDS) if (pattern.test(appId)) return reason;
  return undefined;
}

/** Programs that make a shortcut a shell, terminal or registry editor, wherever they appear in it. */
// .lnk strings are length-prefixed with no terminator, so the bytes around a name can be
// anything: no word boundaries or terminators are required. Over-matching only means
// tier 2 (fail closed).
const SHELL_PROGRAMS =
  /(cmd|powershell|powershell_ise|pwsh|wt|wsl|bash|regedit|regedt32|mshta|wscript|cscript|msiexec|rundll32|regsvr32|conhost|forfiles|schtasks|unins[a-z0-9_-]*)\.exe/i;
/** A script or installer file named as a path (after a slash), e.g. a shortcut to setup.msi or run.ps1. */
const SCRIPT_FILES = /[\\/][^\\/"\x00]*\.(bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|msi|msp|reg|scr)/i;
/** ShellLinkHeader: 0x4C bytes, LinkFlags at 0x14; RunAsUser = 0x2000 (MS-SHLLINK 2.1.1). */
const LNK_HEADER_SIZE = 0x4c;
const RUN_AS_USER = 0x2000;

/**
 * Decodes whole UTF-16 units only. Never decode an odd byte count: at an odd
 * address, Electron's Node (44.5.1) corrupts memory and host dies. Plain Node
 * doesn't, so only host-stall.process.test.ts (main) catches it.
 */
const utf16 = (bytes: Buffer) => bytes.subarray(0, bytes.length - (bytes.length % 2)).toString("utf16le");

/** Reads what a .lnk file says about itself. Unknown or malformed: treated as risky (fail closed). */
export function readLnkHints(bytes: Uint8Array): LnkHints {
  if (bytes.length < LNK_HEADER_SIZE || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) !== LNK_HEADER_SIZE) {
    return { runsAsAdmin: true, shellTarget: true };
  }
  const flags = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0x14, true);
  // Target paths and arguments are stored as ANSI or UTF-16 text; check both.
  const buffer = Buffer.from(bytes);
  const text = [buffer.toString("latin1"), utf16(buffer), utf16(buffer.subarray(1))].join("\n");
  // A list, not a parse of the target (ADR 0009); a full .lnk parser is on the milestone 9 list.
  return { runsAsAdmin: (flags & RUN_AS_USER) !== 0, shellTarget: SHELL_PROGRAMS.test(text) || SCRIPT_FILES.test(text) };
}

/** What actually launches: the shortcut file or the packaged app id. */
export const targetOf = (entry: AppEntry) => (entry.kind === "lnk" ? entry.path : entry.appId);

type Picked = { ok: true; entry: AppEntry } | Extract<Result<never>, { ok: false }>;

/** The one entry `name` means, out of the index's matches for it, or why there isn't one. */
export function pickApp(found: readonly AppEntry[], built: boolean, name: string, tool: string): Picked {
  if (!built) {
    return {
      ok: false,
      code: "app_index_loading",
      message: "Totum is still reading the Start menu.",
      hint: `Call ${tool} again with the same name in a moment.`,
      untrusted: false,
    };
  }
  if (found.length === 0) {
    return {
      ok: false,
      code: "app_not_found",
      message: `No installed app called ${quote(name)} is in the Start menu.`,
      hint: "Ask the user for the app's name as it appears in the Start menu.",
      untrusted: false,
    };
  }
  if (found.length > 1) {
    const names = found.slice(0, 5).map((e) => e.name);
    return {
      ok: false,
      code: "app_ambiguous",
      message: `Several apps match ${quote(name)}: ${names.join(", ")}.`,
      hint: "Ask the user which one, then call again with that exact name.",
      // The names come from the Start menu, which third-party apps write to.
      untrusted: true,
    };
  }
  return { ok: true, entry: found[0]! };
}

/** The parts of a call that name its app: the same for opening and closing it. */
export function namesApp(index: AppIndex) {
  /** The one entry a call is about, if the name picks exactly one. */
  const resolve = (input: { name: string }) => {
    const found = index.match(input.name);
    return found.length === 1 ? found[0] : undefined;
  };
  return {
    resolve,
    // Unresolved: a key no real target can have, so a grant on model text never covers a program.
    scopeOf: (input: { name: string }): Scope => {
      const entry = resolve(input);
      return { kind: "app", app: entry ? targetOf(entry) : `name:${input.name}` };
    },
    targetName: (input: { name: string }) => resolve(input)?.name ?? input.name,
    // The log also keeps which app the words picked: the request can say more than
    // the app's name ("notepad and ..."), so Recent shows this and never `name`.
    redact: (input: { name: string }) => {
      const entry = resolve(input);
      return entry ? { name: input.name, app: entry.name } : { name: input.name };
    },
  };
}

export function appOpen(index: AppIndex, source: AppSource): Capability<AppOpenInput, AppOpenOutput> {
  const { resolve, scopeOf, targetName, redact } = namesApp(index);

  return {
    ...appOpenSpec,
    // The grant is for the exact target that will launch. The engine re-checks
    // scope and description right before run, and run resolves against the same
    // index without awaiting first, so what launches is what the user was asked about.
    scopeOf,
    targetName,
    // Installers, terminals, the registry editor and admin shortcuts ask every time (ADR 0009).
    tierOf: (input) => (resolve(input)?.risk ? 2 : 1),
    describe: (input) => {
      const entry = resolve(input);
      if (!entry) return `Open the app called ${quote(input.name)} from your Start menu`;
      const what = entry.kind === "lnk" ? `shortcut ${entry.path}` : `installed app ${entry.appId}`;
      const risk = entry.risk ? `. Asks every time: ${entry.risk}` : "";
      return `Open ${quote(entry.name)} from your Start menu (${what})${risk}`;
    },
    redact,
    async run(input, { signal }): Promise<Result<AppOpenOutput>> {
      // Resolve first, synchronously: no index rebuild between the engine's check and the launch.
      const found = index.match(input.name);
      const built = index.built;
      // Keep the index fresh for later calls (rebuilds only when stale).
      void index.refresh();
      const picked = pickApp(found, built, input.name, "app_open");
      if (!picked.ok) return picked;
      const { entry } = picked;
      const outcome = await source.launch(entry, signal);
      if (outcome === "stopped") {
        return { ok: false, code: "stopped", message: "The task was stopped before this ran.", hint: "Don't continue the task.", untrusted: false };
      }
      if (outcome === "changed") {
        void index.refresh(true);
        return {
          ok: false,
          code: "changed_since_asked",
          message: `The shortcut for ${quote(input.name)} changed, so it wasn't opened.`,
          hint: "Tell the user it changed; they can ask again.",
          untrusted: false,
        };
      }
      if (outcome !== "launched") {
        return { ok: false, code: "launch_failed", message: `Windows couldn't open ${quote(input.name)}.`, hint: "Tell the user it didn't open.", untrusted: false };
      }
      // Echoes the model's own words, so no Start-menu text reaches it unlabelled.
      // No undo token: the log shows this step as not undoable.
      return { ok: true, untrusted: false, output: { opened: input.name } };
    },
    undo: async (): Promise<Result<null>> => ({
      ok: false,
      code: "not_undoable",
      message: "Totum doesn't close apps it opened (it could close your other windows). Close it yourself.",
      untrusted: false,
    }),
  };
}

/** The Start-menu folders: all users (ProgramData) and this user (roaming AppData from main). */
export function startMenuRoots(appData: string | undefined): string[] {
  const roots: string[] = [];
  const programData = process.env["ProgramData"];
  if (programData) roots.push(join(programData, "Microsoft", "Windows", "Start Menu", "Programs"));
  if (appData) roots.push(join(appData, "Microsoft", "Windows", "Start Menu", "Programs"));
  return roots;
}

const START_APPS_SCRIPT = "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress";

/** Parses Get-StartApps JSON (one object or an array). */
export function parseStartApps(stdout: string): Array<{ name: string; appId: string }> {
  const text = stdout.trim();
  if (!text) return [];
  const data: unknown = JSON.parse(text);
  const rows = Array.isArray(data) ? data : [data];
  return rows.flatMap((row) => {
    const r = row as { Name?: unknown; AppID?: unknown };
    return typeof r.Name === "string" && typeof r.AppID === "string" ? [{ name: r.Name, appId: r.AppID }] : [];
  });
}

/** Shortcuts are small; the first 64 KB hold the header, target and arguments. Unreadable: risky. */
async function lnkHintsOf(path: string): Promise<LnkHints> {
  try {
    const file = await open(path, "r");
    try {
      const { buffer, bytesRead } = await file.read({ buffer: Buffer.alloc(64 * 1024), position: 0 });
      return readLnkHints(buffer.subarray(0, bytesRead));
    } finally {
      await file.close();
    }
  } catch {
    return { runsAsAdmin: true, shellTarget: true };
  }
}

export function windowsAppSource(
  appData: string | undefined,
  toFront: FrontLauncher = frontLauncher(),
  run: typeof runProgram = runProgram,
  hintsOf: typeof lnkHintsOf = lnkHintsOf,
): AppSource {
  return {
    async shortcuts() {
      const found: Shortcut[] = [];
      for (const root of startMenuRoots(appData)) {
        const files = await readdir(root, { recursive: true }).catch(() => [] as string[]);
        for (const file of files) {
          if (!file.toLowerCase().endsWith(".lnk")) continue;
          const path = join(root, file);
          found.push({ name: basename(file).slice(0, -4), path, hints: await lnkHintsOf(path) });
        }
      }
      return found;
    },
    async packaged() {
      const result = await runPowerShell(START_APPS_SCRIPT, 15_000);
      return result.ok ? parseStartApps(result.stdout) : [];
    },
    async launch(entry, signal) {
      // explorer.exe opens a shortcut or a packaged app; its exit code is 1 even on success, so it isn't checked.
      const target = entry.kind === "lnk" ? entry.path : `shell:AppsFolder\\${entry.appId}`;
      // Then the app's window comes to the front, on the monitor with the cursor.
      let outcome: LaunchOutcome = "failed";
      await toFront(
        entry,
        async () => {
          // The helper took a while to get ready: the shortcut must still be as risky as
          // when the user was asked, and the task still wanted.
          const risk = entry.kind === "lnk" ? riskOf(entry.name, undefined, await hintsOf(entry.path)) : entry.risk;
          outcome = signal.aborted ? "stopped" : risk !== entry.risk ? "changed" : "launched";
          if (outcome !== "launched") return false;
          await run(explorerExe, [target]);
          return true;
        },
        signal,
      );
      return outcome;
    },
  };
}
