import type { AuditEntry } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { ago, recentItems } from "./recent.js";

const NOW = Date.parse("2026-12-22T12:00:00.000Z");
let id = 100;
const row = (taskId: string, capability: string, time: string, over: Partial<AuditEntry> = {}): AuditEntry => ({
  id: id--,
  time,
  taskId,
  capability,
  tier: 1,
  scope: null,
  input: "{}",
  outcome: "ok",
  approver: "grant",
  untrusted: false,
  undoable: false,
  undone: false,
  undoOf: null,
  ...over,
});

describe("recentItems", () => {
  const entries = [
    row("new", "system.status", "2026-12-22T11:59:00.000Z"),
    row("b", "reminder.set", "2026-12-22T11:00:01.000Z"),
    row("b", "app.open", "2026-12-22T11:00:00.000Z"),
    row("b", "model.complete", "2026-12-22T10:59:00.000Z"),
    row("b", "test.note", "2026-12-22T10:00:00.000Z", { undoOf: 3 }),
    row("a", "app.open", "2026-12-20T11:00:00.000Z", { outcome: "rejected" }),
    row("chat", "model.complete", "2026-12-19T11:00:00.000Z"),
    row("none", "app.open", "2026-12-19T11:00:00.000Z"),
  ];

  it("shows this session in the user's words, then older tasks by what they did", () => {
    const since = Date.parse("2026-12-22T11:30:00.000Z");
    const items = recentItems([{ id: 1, text: "battery?", at: NOW - 30_000, ok: true }], entries, since, NOW);
    expect(items).toEqual([
      { id: "s1", text: "battery?", time: "now", ok: true },
      { id: "b", text: "Opened an app, set a reminder", time: "59 min", ok: true },
      { id: "a", text: "Opened an app", time: "2 d", ok: false },
    ]);
  });

  it("counts time in minutes, hours and days", () => {
    expect([ago(NOW, NOW), ago(NOW - 600_000, NOW), ago(NOW - 7_200_000, NOW)]).toEqual(["now", "10 min", "2 h"]);
  });
});
