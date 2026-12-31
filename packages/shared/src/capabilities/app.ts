import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

export const AppOpenInput = z
  .object({
    /** The app's name as the user said it, e.g. "notepad", "chrome", "vs code". Never a path. */
    name: z.string().trim().min(1).max(80),
  })
  .strict();
export type AppOpenInput = z.infer<typeof AppOpenInput>;

export const AppOpenOutput = z.object({ opened: z.string().min(1).max(200) }).strict();
export type AppOpenOutput = z.infer<typeof AppOpenOutput>;

export const appOpenSpec: CapabilitySpec<AppOpenInput, AppOpenOutput> = {
  id: "app.open",
  tier: 1,
  description:
    "Opens an installed app from the Start menu by name (not a path or website). Use for 'notepad khol do', 'open chrome'. " +
    'If several apps match it lists them: ask the user which one. Example input: {"name":"notepad"}',
  input: AppOpenInput,
  output: AppOpenOutput,
};

export const AppCloseInput = z
  .object({
    /** The app's name as the user said it, as for app.open. Never a path, a process or a window title. */
    name: z.string().trim().min(1).max(80),
  })
  .strict();
export type AppCloseInput = z.infer<typeof AppCloseInput>;

export const AppCloseOutput = z.object({ closed: z.string().min(1).max(200) }).strict();
export type AppCloseOutput = z.infer<typeof AppCloseOutput>;

export const appCloseSpec: CapabilitySpec<AppCloseInput, AppCloseOutput> = {
  id: "app.close",
  tier: 1,
  description:
    "Closes an open app by name: all its windows, like clicking X, so it can still ask the user to save. Never forces it. " +
    "Use for 'close notepad', 'chrome band karo'. Not for one tab, a file, the computer, timers or music. " +
    'If it stays open, tell the user to look at it. Example input: {"name":"notepad"}',
  input: AppCloseInput,
  output: AppCloseOutput,
};
