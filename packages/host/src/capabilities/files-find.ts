// files.search and files.list (tier 0): names, sizes and dates inside Documents,
// Downloads and Desktop. File names are outside content (a download picks its
// own), so both are untrusted. Links are never followed while walking.
import { readdir, stat } from "node:fs/promises";
import { win32 } from "node:path";
import {
  type Capability,
  type FilesListInput,
  type FilesListOutput,
  filesListSpec,
  type FilesSearchInput,
  type FilesSearchOutput,
  filesSearchSpec,
  type Result,
  type Scope,
  type StopSignal,
} from "@totum/shared";
import { CallRefused } from "../refusal.js";
import type { UserFolders } from "../user-folders.js";

/** Searching all three folders is one grant; it reads names, never contents. */
export const SEARCH_SCOPE: Scope = { kind: "app", app: "totum-user-files" };
export const DEFAULT_LIMIT = 20;
const LIST_LIMIT = 50;
const MAX_SCANNED = 20_000;
const MAX_DEPTH = 8;
const SKIPPED = /^(?:\.|node_modules$|\$)|^desktop\.ini$/i;

const pad = (n: number) => String(n).padStart(2, "0");
export const day = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const stopped = { ok: false, code: "stopped", message: "The task was stopped.", hint: "Don't continue the task.", untrusted: false } as const;

interface Found {
  path: string;
  bytes: number;
  at: number;
}

/** A download keeps the server's "modified" date, so the day it arrived (created) counts too. */
const changedAt = (info: { mtimeMs: number; birthtimeMs: number }) => Math.max(info.mtimeMs, info.birthtimeMs);

export function filesSearch(folders: UserFolders, now: () => number = Date.now): Capability<FilesSearchInput, FilesSearchOutput> {
  return {
    ...filesSearchSpec,
    scopeOf: () => SEARCH_SCOPE,
    describe: (input) => {
      const what = [input.name ? `named like ${JSON.stringify(input.name)}` : "", input.extension ? `of type ${input.extension}` : ""]
        .filter(Boolean)
        .join(" ");
      const age = input.modifiedWithinDays ? ` from the last ${input.modifiedWithinDays} days` : "";
      return `Look for files ${what}${age} in ${input.folder ?? "Documents, Downloads and Desktop"} (names only)`;
    },
    async run(input, { signal }): Promise<Result<FilesSearchOutput>> {
      const name = input.name?.toLowerCase() ?? "";
      const extension = input.extension?.toLowerCase().replace(/^\*?\./, "") ?? "";
      const since = input.modifiedWithinDays ? now() - input.modifiedWithinDays * 86_400_000 : 0;
      const found: Found[] = [];
      let scanned = 0;
      let cut = false;
      const walk = async (dir: string, shown: string, depth: number, stop: StopSignal): Promise<void> => {
        const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
        for (const entry of entries) {
          if (stop.aborted || scanned >= MAX_SCANNED) return void (cut = true);
          scanned++;
          if (SKIPPED.test(entry.name) || entry.isSymbolicLink()) continue;
          const path = win32.join(dir, entry.name);
          const label = win32.join(shown, entry.name);
          if (entry.isDirectory()) {
            if (depth < MAX_DEPTH) await walk(path, label, depth + 1, stop);
            else cut = true;
            continue;
          }
          const lower = entry.name.toLowerCase();
          if (!lower.includes(name) || (extension && !lower.endsWith(`.${extension}`))) continue;
          const info = await stat(path).catch(() => undefined);
          if (info && changedAt(info) >= since) found.push({ path: label, bytes: info.size, at: changedAt(info) });
        }
      };
      for (const root of folders.roots()) {
        if (!input.folder || root.name === input.folder) await walk(root.real, root.name, 0, signal);
      }
      if (signal.aborted) return stopped;
      found.sort((a, b) => b.at - a.at);
      const limit = input.limit ?? DEFAULT_LIMIT;
      return {
        ok: true,
        untrusted: true,
        output: {
          files: found.slice(0, limit).map((f) => ({ path: f.path, bytes: f.bytes, modified: day(new Date(f.at)) })),
          more: cut || found.length > limit,
        },
      };
    },
  };
}

export function filesList(folders: UserFolders): Capability<FilesListInput, FilesListOutput> {
  return {
    ...filesListSpec,
    // Throwing (outside the three folders, or missing) makes the engine refuse before asking anything.
    scopeOf: (input): Scope => {
      const found = folders.locate(input.folder);
      if (!found) {
        throw new CallRefused("folder_not_found", "There is no such folder in Documents, Downloads or Desktop.", "Use files_search to find it.");
      }
      return { kind: "folder", path: found.real };
    },
    describe: (input) => `List the files in ${folders.locate(input.folder)?.real ?? input.folder}`,
    async run(input, { signal }): Promise<Result<FilesListOutput>> {
      const found = folders.locate(input.folder);
      const entries = found ? await readdir(found.real, { withFileTypes: true }).catch(() => undefined) : undefined;
      if (!found || !entries) {
        return { ok: false, code: "folder_not_found", message: "That isn't a folder Totum can list.", hint: "Use files_search to find it.", untrusted: false };
      }
      const rows: Array<{ name: string; type: "file" | "folder"; bytes: number; at: number }> = [];
      for (const entry of entries.slice(0, MAX_SCANNED)) {
        if (signal.aborted) return stopped;
        if (SKIPPED.test(entry.name) || entry.isSymbolicLink()) continue;
        const info = await stat(win32.join(found.real, entry.name)).catch(() => undefined);
        if (!info) continue;
        const folder = entry.isDirectory();
        rows.push({ name: entry.name, type: folder ? "folder" : "file", bytes: folder ? 0 : info.size, at: changedAt(info) });
      }
      rows.sort((a, b) => b.at - a.at);
      return {
        ok: true,
        untrusted: true,
        output: {
          entries: rows.slice(0, LIST_LIMIT).map(({ at, ...row }) => ({ ...row, modified: day(new Date(at)) })),
          more: rows.length > LIST_LIMIT || entries.length > MAX_SCANNED,
        },
      };
    },
  };
}
