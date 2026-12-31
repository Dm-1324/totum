// The Recent list: this session's tasks in the user's own words (kept in memory
// only), then older tasks from the audit log, which never holds those words, by
// the capabilities they used.
import type { AuditEntry } from "@totum/shared";
import type { RecentItem } from "./IslandOpen.js";

export const RECENT_LIMIT = 4;

export interface SessionTask {
  id: number;
  text: string;
  /** ms since the epoch. */
  at: number;
  ok: boolean;
}

export function ago(at: number, now: number): string {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
}

/** Outcomes where the capability actually ran. */
const RAN = new Set(["ok", "verify_failed"]);

/** A string field of a row's stored input, if it has one. */
function inputField(entry: AuditEntry, key: string): string | undefined {
  try {
    const value = (JSON.parse(entry.input) as Record<string, unknown> | null)?.[key];
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}

/** A Start-menu name (third parties write those), made safe for one short line. */
const appName = (name: string) => name.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").trim().slice(0, 40);

/** What one call did. An app is named from what host resolved, never from the request's words. */
function ran(entry: AuditEntry): string {
  switch (entry.capability) {
    case "system.status":
      return "Checked battery";
    case "reminder.set":
      return "Set a reminder";
    case "media.control":
      return inputField(entry, "action")?.startsWith("volume") ? "Changed the volume" : "Used media controls";
    case "app.open": {
      const name = appName(inputField(entry, "app") ?? "");
      return name ? `Opened ${name}` : "Opened an app";
    }
    case "app.close": {
      const name = appName(inputField(entry, "app") ?? "");
      return name ? `Closed ${name}` : "Closed an app";
    }
    case "files.search":
      return "Searched your files";
    case "files.list":
      return "Looked in a folder";
    case "files.read":
      return "Read a file";
    case "clipboard.read":
      return "Read your clipboard";
    case "clipboard.write":
      return "Copied text";
    case "files.open":
      return "Opened a file";
    case "context.active":
      return "Checked the active window";
    default:
      return `Ran ${entry.capability}`;
  }
}

/** One row per older task that ran something. `entries` come newest first. */
function olderTasks(entries: readonly AuditEntry[], before: number, now: number): RecentItem[] {
  const tasks = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    // Model calls, undos and calls that never ran aren't things Totum did.
    if (entry.capability === "model.complete" || entry.undoOf !== null || entry.taskId === "none") continue;
    if (!RAN.has(entry.outcome)) continue;
    if (Date.parse(entry.time) >= before) continue;
    tasks.set(entry.taskId, [...(tasks.get(entry.taskId) ?? []), entry]);
  }
  return [...tasks].map(([taskId, rows]) => {
    const labels = [...new Set(rows.reverse().map(ran))];
    const text = labels.map((label, i) => (i === 0 ? label : label.charAt(0).toLowerCase() + label.slice(1))).join(", ");
    return {
      id: taskId,
      text,
      time: ago(Date.parse(rows.at(-1)!.time), now),
      ok: rows.every((row) => row.outcome === "ok"),
    };
  });
}

export function recentItems(
  session: readonly SessionTask[],
  entries: readonly AuditEntry[],
  /** When this window started: later audit rows are already in `session`. */
  since: number,
  now: number,
): RecentItem[] {
  const current = [...session].reverse().map((t) => ({ id: `s${t.id}`, text: t.text, time: ago(t.at, now), ok: t.ok }));
  return [...current, ...olderTasks(entries, since, now)].slice(0, RECENT_LIMIT);
}
