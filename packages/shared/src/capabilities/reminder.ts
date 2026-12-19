import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

export const ReminderSetInput = z
  .object({
    /** What to remind about. Default "Timer". */
    text: z.string().trim().min(1).max(200).optional(),
    /** Minutes from now (a timer). Give this or `at`. */
    inMinutes: z.number().int().min(1).max(10_080).optional(),
    /** A local time today (or tomorrow if passed), 24-hour "HH:MM". */
    at: z
      .string()
      .regex(/^([01]?\d|2[0-3]):[0-5]\d$/)
      .optional(),
  })
  .strict()
  .refine((input) => (input.inMinutes === undefined) !== (input.at === undefined), {
    message: "Give exactly one of inMinutes or at.",
  });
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
    "Sets a timer or reminder; Windows shows a notification when it is due. For a timer give only inMinutes. " +
    'Give only at (24-hour HH:MM) for a clock time, e.g. "remind me at 17:30". Never both. Example input: {"text":"Timer","inMinutes":2}',
  input: ReminderSetInput,
  output: ReminderSetOutput,
};
