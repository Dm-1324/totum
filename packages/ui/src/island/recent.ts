// The Recent list: this session's tasks in the user's own words (kept in memory
// only), then older tasks from the audit log, which never holds those words, in
// fixed labels.
import { type AuditEntry, capabilityLabel } from "@totum/shared";
import type { RecentItem } from "./IslandOpen.js";

export const RECENT_LIMIT = 8;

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

/** One row per older task: what it did. `entries` come newest first. */
function olderTasks(entries: readonly AuditEntry[], before: number, now: number): RecentItem[] {
  const tasks = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    // Model calls, undos and refusals outside a task aren't things the user asked for.
    if (entry.capability === "model.complete" || entry.undoOf !== null || entry.taskId === "none") continue;
    if (Date.parse(entry.time) >= before) continue;
    tasks.set(entry.taskId, [...(tasks.get(entry.taskId) ?? []), entry]);
  }
  return [...tasks].map(([taskId, rows]) => {
    const labels = [...new Set(rows.reverse().map((row) => capabilityLabel(row.capability).done))];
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
