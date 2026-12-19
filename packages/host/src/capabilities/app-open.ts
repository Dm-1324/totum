// app.open (tier 1): opens an installed app by name. Host keeps its own index
// of what the Start menu lists (.lnk files plus packaged apps such as Windows 11
// Notepad) and launches only an entry from it; the model supplies a name,
// never a path (ADR 0008). Undo refuses honestly: closing by process name
// could close the user's other windows and lose work.
//
// App names come from the machine's own Start menu. Putting a name there needs
// local write access (already full control), so names are treated as trusted.
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import { type AppOpenInput, type AppOpenOutput, appOpenSpec, type Capability, type Result, type Scope } from "@totum/shared";
import { explorerExe, runPowerShell, runProgram } from "../os/powershell.js";

export type AppEntry =
  | { name: string; kind: "lnk"; path: string }
  | { name: string; kind: "packaged"; appId: string };

/** Where the index comes from and how an entry is launched. Injectable for tests. */
export interface AppSource {
  shortcuts(): Promise<Array<{ name: string; path: string }>>;
  packaged(): Promise<Array<{ name: string; appId: string }>>;
  launch(entry: AppEntry): Promise<boolean>;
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

  /** Entries as last built (possibly empty before the first build). */
  get entries(): readonly AppEntry[] {
    return this.#entries;
  }

  /** Rebuilds if stale. Never rejects; a failed source contributes nothing. */
  async refresh(): Promise<void> {
    if (this.now() - this.#builtAt < INDEX_TTL_MS) return;
    this.#building ??= this.#build().finally(() => (this.#building = undefined));
    return this.#building;
  }

  async #build(): Promise<void> {
    const [shortcuts, packaged] = await Promise.all([
      this.source.shortcuts().catch(() => []),
      this.source.packaged().catch(() => []),
    ]);
    const byName = new Map<string, AppEntry>();
    // Shortcuts first: a .lnk wins over a packaged app of the same name.
    for (const s of shortcuts) {
      const key = normalizeName(s.name);
      if (key && !/\buninstall\b/.test(key) && !byName.has(key)) byName.set(key, { name: s.name, kind: "lnk", path: s.path });
    }
    for (const p of packaged) {
      const key = normalizeName(p.name);
      if (key && PACKAGED_ID.test(p.appId) && !byName.has(key)) byName.set(key, { name: p.name, kind: "packaged", appId: p.appId });
    }
    this.#entries = [...byName.values()];
    this.#builtAt = this.now();
  }

  /** The best matches for what the user said: one entry, several equally good ones, or none. */
  match(query: string): AppEntry[] {
    const q = normalizeName(query);
    if (!q) return [];
    let best = 0;
    let found: AppEntry[] = [];
    for (const entry of this.#entries) {
      const score = scoreName(normalizeName(entry.name), q);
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

const sameEntry = (a: AppEntry, b: AppEntry) =>
  a.kind === b.kind && a.name === b.name && (a.kind === "lnk" ? a.path === (b as typeof a).path : a.appId === (b as typeof a).appId);

export function appOpen(index: AppIndex, source: AppSource): Capability<AppOpenInput, AppOpenOutput> {
  /** The one entry a call opens, if the name picks exactly one. */
  /** Per asked-for name: the entry its grant or approval was for (undefined: unresolved at the time). */
  const authorized = new Map<string, AppEntry | undefined>();
  const resolve = (input: AppOpenInput) => {
    const found = index.match(input.name);
    return found.length === 1 ? found[0] : undefined;
  };

  return {
    ...appOpenSpec,
    // The grant is for the app that will open; before the index is built, for the name asked.
    // The grant is for the app that will open. What it resolved to is remembered,
    // and run launches only that entry (the index may change in between).
    scopeOf: (input): Scope => {
      const entry = resolve(input);
      authorized.set(normalizeName(input.name), entry);
      return { kind: "app", app: entry?.name ?? input.name };
    },
    describe: (input) => {
      const entry = resolve(input);
      return entry ? `Open ${quote(entry.name)} from your Start menu` : `Open the app called ${quote(input.name)} from your Start menu`;
    },
    async run(input): Promise<Result<AppOpenOutput>> {
      await index.refresh();
      const found = index.match(input.name);
      if (found.length === 0) {
        return {
          ok: false,
          code: "app_not_found",
          message: `No installed app called ${quote(input.name)} is in the Start menu.`,
          hint: "Ask the user for the app's name as it appears in the Start menu.",
          untrusted: false,
        };
      }
      if (found.length > 1) {
        const names = found.slice(0, 5).map((e) => e.name);
        return {
          ok: false,
          code: "app_ambiguous",
          message: `Several apps match ${quote(input.name)}: ${names.join(", ")}.`,
          hint: "Ask the user which one, then call again with that exact name.",
          untrusted: false,
        };
      }
      const entry = found[0]!;
      const allowed = authorized.get(normalizeName(input.name));
      if (!allowed || !sameEntry(allowed, entry)) {
        // Asked while the index was still loading, or the Start menu changed since: never launch unasked.
        return {
          ok: false,
          code: "app_index_changed",
          message: `Totum was still reading the Start menu when it asked about ${quote(input.name)}.`,
          hint: "Call app_open again with the same name.",
          untrusted: false,
        };
      }
      if (!(await source.launch(entry))) {
        return { ok: false, code: "launch_failed", message: `Windows couldn't open ${entry.name}.`, hint: "Tell the user it didn't open.", untrusted: false };
      }
      // No undo token: the log shows this step as not undoable.
      return { ok: true, untrusted: false, output: { opened: entry.name } };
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

export function windowsAppSource(appData: string | undefined): AppSource {
  return {
    async shortcuts() {
      const found: Array<{ name: string; path: string }> = [];
      for (const root of startMenuRoots(appData)) {
        const files = await readdir(root, { recursive: true }).catch(() => [] as string[]);
        for (const file of files) {
          if (file.toLowerCase().endsWith(".lnk")) found.push({ name: basename(file).slice(0, -4), path: join(root, file) });
        }
      }
      return found;
    },
    async packaged() {
      const result = await runPowerShell(START_APPS_SCRIPT, 15_000);
      return result.ok ? parseStartApps(result.stdout) : [];
    },
    async launch(entry) {
      // explorer.exe opens a shortcut or a packaged app; its exit code is 1 even on success, so it isn't checked.
      const target = entry.kind === "lnk" ? entry.path : `shell:AppsFolder\\${entry.appId}`;
      await runProgram(explorerExe(), [target]);
      return true;
    },
  };
}
