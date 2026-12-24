import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

export const ContextActiveInput = z.object({}).strict();
export type ContextActiveInput = z.infer<typeof ContextActiveInput>;

export const ContextActiveOutput = z
  .object({
    /** The app's own name for itself, e.g. "Google Chrome". */
    app: z.string().max(100),
    title: z.string().max(300),
  })
  .strict();
export type ContextActiveOutput = z.infer<typeof ContextActiveOutput>;

export const contextActiveSpec: CapabilitySpec<ContextActiveInput, ContextActiveOutput> = {
  id: "context.active",
  tier: 0,
  description:
    "Tells which app the user is in and its window title (often the page or document name), not what is on the screen. " +
    "Use when the user asks about 'this app', 'this window' or what they have open. Example input: {}",
  input: ContextActiveInput,
  output: ContextActiveOutput,
};
