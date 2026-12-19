// reminder.set (tier 1): a timer or reminder stored in Totum's database. Host
// keeps the timers; when one is due it tells main, which shows a notification.
// Undo cancels a reminder that hasn't gone off.
import {
  type Capability,
  type ReminderDue,
  type ReminderSetInput,
  type ReminderSetOutput,
  reminderSetSpec,
  type Result,
  type Scope,
} from "@totum/shared";
import type { Db } from "../db.js";

export const REMINDER_SCOPE: Scope = { kind: "app", app: "totum-reminders" };
export const DEFAULT_REMINDER_TEXT = "Timer";

type Due = Omit<ReminderDue, "type">;

/** Stored reminders and their timers. One per host process. */
export class Reminders {
  readonly #timers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly db: Db,
    private readonly notify: (due: Due) => void,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** At host start: fires what came due while Totum was closed (marked late), schedules the rest. */
  start(): void {
    const rows = this.db.prepare("select id, due from reminders where status = 'pending' order by due").all();
    for (const row of rows) {
      const id = Number(row["id"]);
      const due = new Date(String(row["due"]));
      if (due.getTime() <= this.now().getTime()) this.#fire(id, true);
      else this.#schedule(id, due);
    }
  }

  add(text: string, due: Date): number {
    const result = this.db
      .prepare("insert into reminders (text, due, created) values (?, ?, ?)")
      .run(text, due.toISOString(), this.now().toISOString());
    const id = Number(result.lastInsertRowid);
    this.#schedule(id, due);
    return id;
  }

  /** Cancels a pending reminder. False if it already went off, was cancelled, or doesn't exist. */
  cancel(id: number): boolean {
    const changed = this.db.prepare("update reminders set status = 'cancelled' where id = ? and status = 'pending'").run(id).changes;
    clearTimeout(this.#timers.get(id));
    this.#timers.delete(id);
    return Number(changed) === 1;
  }

  status(id: number): string | undefined {
    const row = this.db.prepare("select status from reminders where id = ?").get(id);
    return typeof row?.["status"] === "string" ? row["status"] : undefined;
  }

  /** Stops every timer (host shutting down); reminders stay pending in the database. */
  stop(): void {
    for (const timer of this.#timers.values()) clearTimeout(timer);
    this.#timers.clear();
  }

  #schedule(id: number, due: Date): void {
    const delay = Math.max(0, due.getTime() - this.now().getTime());
    this.#timers.set(
      id,
      setTimeout(() => this.#fire(id, false), delay),
    );
  }

  #fire(id: number, late: boolean): void {
    this.#timers.delete(id);
    const row = this.db.prepare("select text from reminders where id = ? and status = 'pending'").get(id);
    if (!row) return; // cancelled meanwhile
    this.db.prepare("update reminders set status = 'fired' where id = ?").run(id);
    this.notify({ reminderId: id, text: String(row["text"]), late });
  }
}

/** When a reminder is due: minutes from now, or the next HH:MM (today, else tomorrow). */
export function dueTime(input: ReminderSetInput, now: Date): Date {
  if (input.inMinutes !== undefined) return new Date(now.getTime() + input.inMinutes * 60_000);
  const [hours, minutes] = (input.at ?? "0:00").split(":").map(Number) as [number, number];
  const due = new Date(now);
  due.setHours(hours, minutes, 0, 0);
  if (due.getTime() <= now.getTime()) due.setDate(due.getDate() + 1);
  return due;
}

const localTime = (date: Date) => date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function reminderSet(reminders: Reminders, now: () => Date = () => new Date()): Capability<ReminderSetInput, ReminderSetOutput> {
  const textOf = (input: ReminderSetInput) => input.text ?? DEFAULT_REMINDER_TEXT;

  return {
    ...reminderSetSpec,
    scopeOf: () => REMINDER_SCOPE,
    describe: (input) => {
      const when = input.inMinutes !== undefined ? `in ${input.inMinutes} minute${input.inMinutes === 1 ? "" : "s"}` : `at ${input.at}`;
      return `Remind you ${when}: ${JSON.stringify(textOf(input))}`;
    },
    async run(input): Promise<Result<ReminderSetOutput>> {
      const due = dueTime(input, now());
      const text = textOf(input);
      const reminderId = reminders.add(text, due);
      return {
        ok: true,
        untrusted: false,
        output: { reminderId, text, due: due.toISOString(), dueLocal: localTime(due) },
        undo: { reminderId },
      };
    },
    verify: async (_input, output) => reminders.status(output.reminderId) === "pending",
    async undo({ token }): Promise<Result<null>> {
      const id = typeof token === "object" && token !== null && !Array.isArray(token) ? token["reminderId"] : undefined;
      if (typeof id !== "number") return { ok: false, code: "undo_failed", message: "This entry's undo record is unreadable.", untrusted: false };
      if (reminders.cancel(id)) return { ok: true, output: null, untrusted: false };
      const status = reminders.status(id);
      return {
        ok: false,
        code: "changed_since",
        message: status === "fired" ? "That reminder already went off." : "That reminder is already cancelled.",
        untrusted: false,
      };
    },
  };
}
