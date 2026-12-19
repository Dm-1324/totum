import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

// One required time field: small local models mix up "minutes" and "clock time"
// fields when both exist (M3 live run). A clock time is turned into minutes by
// the model, which has the local time in its system prompt.
export const ReminderSetInput = z
  .object({
    /** What to remind about. Default "Timer". */
    text: z.string().trim().min(1).max(200).optional(),
    /** Minutes from now. */
    inMinutes: z.number().int().min(1).max(10_080),
  })
  .strict();
export type ReminderSetInput = z.infer<typeof ReminderSetInput>;

export const ReminderSetOutput = z
  .object({
    reminderId: z.number().int().positive(),
    text: z.string().min(1).max(200),
    /** ISO 8601. */
    due: z.string().max(40),
    /** The due time as the user reads it, e.g. "21:32". */
    dueLocal: z.string().max(40),
  })
  .strict();
export type ReminderSetOutput = z.infer<typeof ReminderSetOutput>;

export const reminderSetSpec: CapabilitySpec<ReminderSetInput, ReminderSetOutput> = {
  id: "reminder.set",
  tier: 1,
  description:
    "Sets a timer or reminder; Windows shows a notification when it is due. inMinutes = minutes from now " +
    '(for a clock time, count the minutes from the local time). Use for "2 minute ka timer lagao". Example input: {"text":"Timer","inMinutes":2}',
  input: ReminderSetInput,
  output: ReminderSetOutput,
};
