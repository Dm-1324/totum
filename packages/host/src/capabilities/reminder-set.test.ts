import type { ReminderDue } from "@totum/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb } from "../db.js";
import { erase } from "../engine.js";
import { allowSession, call, makeEngine, scriptedUser } from "../engine.fixture.js";
import { dueTime, REMINDER_SCOPE, Reminders, reminderSet } from "./reminder-set.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const START = new Date(2026, 11, 20, 21, 30, 0);
let added = 0;

requiredCapabilityTests({
  id: "reminder.set",
  tier: 1,
  input: { text: "Timer", inMinutes: 2 },
  scope: REMINDER_SCOPE,
  make: (db) => {
    const reminders = new Reminders(db, () => {});
    const original = reminders.add.bind(reminders);
    reminders.add = (text, due) => (added++, original(text, due));
    return [erase(reminderSet(reminders))];
  },
  effects: () => added,
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});
afterEach(() => vi.useRealTimers());

function setup() {
  const fired: Array<Omit<ReminderDue, "type">> = [];
  let reminders!: Reminders;
  const f = makeEngine({
    capabilities: (db) => {
      reminders = new Reminders(db, (due) => fired.push(due));
      return [erase(reminderSet(reminders))];
    },
  });
  f.grants.add({ capability: "reminder.set", scope: REMINDER_SCOPE, lifetime: "session" });
  const set = (input: unknown) => f.engine.call(call("reminder.set", input), scriptedUser([]).ask);
  return { f, fired, set, reminders: () => reminders };
}

describe("reminder.set", () => {
  it("'2 minute ka timer': stores it, fires once after 2 minutes, not before", async () => {
    const { set, fired } = setup();
    const result = await set({ inMinutes: 2 });
    expect(result).toMatchObject({ ok: true, untrusted: false, output: { reminderId: 1, text: "Timer", dueLocal: "21:32" } });
    vi.advanceTimersByTime(2 * 60_000 - 1);
    expect(fired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(fired).toEqual([{ reminderId: 1, text: "Timer", late: false }]);
    vi.advanceTimersByTime(10 * 60_000);
    expect(fired).toHaveLength(1);
  });

  it("undo cancels a pending reminder, which then never fires", async () => {
    const { f, set, fired } = setup();
    await set({ text: "call mom", inMinutes: 5 });
    const [entry] = f.audit.list();
    expect(entry!.undoable).toBe(true);
    expect(await f.engine.undo(entry!.id)).toMatchObject({ ok: true });
    vi.advanceTimersByTime(10 * 60_000);
    expect(fired).toEqual([]);
  });

  it("undo refuses once the reminder went off", async () => {
    const { f, set } = setup();
    await set({ inMinutes: 1 });
    vi.advanceTimersByTime(60_000);
    const [entry] = f.audit.list();
    expect(await f.engine.undo(entry!.id)).toMatchObject({ ok: false, code: "changed_since", message: "That reminder already went off." });
  });

  it("describes exactly what will be set", () => {
    const capability = reminderSet(new Reminders(openDb(":memory:"), () => {}));
    expect(capability.describe({ inMinutes: 2 })).toBe('Remind you in 2 minutes: "Timer"');
    expect(capability.describe({ text: "call mom", at: "17:30" })).toBe('Remind you at 17:30: "call mom"');
  });

  it.each([
    ["neither time", { text: "x" }],
    ["both times", { inMinutes: 2, at: "17:30" }],
    ["a bad time", { at: "25:00" }],
    ["zero minutes", { inMinutes: 0 }],
    ["fractional minutes", { inMinutes: 1.5 }],
    ["over a week", { inMinutes: 20_000 }],
    ["an extra field", { inMinutes: 2, sound: "loud" }],
  ])("refuses %s before anything is stored", async (_name, input) => {
    const { f, set } = setup();
    expect(await set(input)).toMatchObject({ ok: false, code: "invalid_input" });
    expect(f.db.prepare("select count(*) as n from reminders").get()?.["n"]).toBe(0);
  });
});

describe("Reminders across a restart", () => {
  it("fires what came due while closed (late) and reschedules the rest", () => {
    const db = openDb(":memory:");
    const first = new Reminders(db, () => {});
    first.add("missed", new Date(START.getTime() + 60_000));
    first.add("later", new Date(START.getTime() + 60 * 60_000));
    first.stop(); // Totum quits

    vi.setSystemTime(new Date(START.getTime() + 5 * 60_000)); // starts again 5 minutes later
    const fired: Array<Omit<ReminderDue, "type">> = [];
    new Reminders(db, (due) => fired.push(due)).start();
    expect(fired).toEqual([{ reminderId: 1, text: "missed", late: true }]);
    vi.advanceTimersByTime(55 * 60_000);
    expect(fired).toEqual([
      { reminderId: 1, text: "missed", late: true },
      { reminderId: 2, text: "later", late: false },
    ]);
  });
});

describe("dueTime", () => {
  it("handles minutes and HH:MM today or tomorrow", () => {
    expect(dueTime({ inMinutes: 2 }, START)).toEqual(new Date(2026, 11, 20, 21, 32));
    expect(dueTime({ at: "22:00" }, START)).toEqual(new Date(2026, 11, 20, 22, 0));
    expect(dueTime({ at: "7:15" }, START)).toEqual(new Date(2026, 11, 21, 7, 15));
    expect(dueTime({ at: "21:30" }, START)).toEqual(new Date(2026, 11, 21, 21, 30));
  });
});
