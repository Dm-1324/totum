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
    row("b", "app.open", "2026-12-22T11:00:00.000Z", { input: '{"name":"notepad","app":"Notepad"}' }),
    row("b", "system.status", "2026-12-22T10:59:30.000Z"),
    row("b", "reminder.set", "2026-12-22T10:59:20.000Z", { outcome: "invalid_input" }),
    row("b", "model.complete", "2026-12-22T10:59:00.000Z"),
    row("b", "test.note", "2026-12-22T10:00:00.000Z", { undoOf: 3 }),
    row("a", "app.open", "2026-12-20T11:00:00.000Z", { outcome: "rejected" }),
    row("v", "app.open", "2026-12-19T10:00:00.000Z", { outcome: "verify_failed", input: '{"name":"vs code","app":"Visual Studio Code"}' }),
    row("chat", "model.complete", "2026-12-19T11:00:00.000Z"),
    row("none", "app.open", "2026-12-19T11:00:00.000Z"),
  ];

  it("shows this session in the user's words, then older tasks by what they ran", () => {
    const since = Date.parse("2026-12-22T11:30:00.000Z");
    const items = recentItems([{ id: 1, text: "battery?", at: NOW - 30_000, ok: true }], entries, since, NOW);
    expect(items).toEqual([
      { id: "s1", text: "battery?", time: "now", ok: true },
      // "a" ran nothing (rejected), so it has no row.
      { id: "b", text: "Checked battery, opened Notepad, set a reminder", time: "59 min", ok: true },
      { id: "v", text: "Opened Visual Studio Code", time: "3 d", ok: false },
    ]);
  });

  it("names what else ran", () => {
    const one = (capability: string, input = "{}") =>
      recentItems([], [row("t", capability, "2026-12-22T10:00:00.000Z", { input })], NOW, NOW)[0]!.text;
    expect(one("media.control", '{"action":"volume_up"}')).toBe("Changed the volume");
    expect(one("media.control", '{"action":"next"}')).toBe("Used media controls");
    expect(one("test.note", "not json")).toBe("Ran test.note");
    expect(one("app.open", "[truncated")).toBe("Opened an app");
  });

  it("never names an app from the request's own words", () => {
    const one = (input: object) =>
      recentItems([], [row("t", "app.open", "2026-12-22T10:00:00.000Z", { input: JSON.stringify(input) })], NOW, NOW)[0]!.text;
    expect(one({ name: "notepad your PC is infected" })).toBe("Opened an app");
    expect(one({ name: "notepad your PC is infected", app: "Notepad" })).toBe("Opened Notepad");
    expect(one({ app: "Bad\u202EName" + "x".repeat(80) })).toBe(`Opened BadName${"x".repeat(33)}`);
  });

  it("counts time in minutes, hours and days", () => {
    expect([ago(NOW, NOW), ago(NOW - 600_000, NOW), ago(NOW - 7_200_000, NOW)]).toEqual(["now", "10 min", "2 h"]);
  });
});
