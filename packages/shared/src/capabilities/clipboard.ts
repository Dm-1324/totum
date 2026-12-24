import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

/** Most text one clipboard call reads or writes. */
export const MAX_CLIPBOARD_CHARS = 8_000;

export const ClipboardReadInput = z.object({}).strict();
export type ClipboardReadInput = z.infer<typeof ClipboardReadInput>;

export const ClipboardReadOutput = z
  .object({ text: z.string().max(MAX_CLIPBOARD_CHARS), truncated: z.boolean() })
  .strict();
export type ClipboardReadOutput = z.infer<typeof ClipboardReadOutput>;

export const clipboardReadSpec: CapabilitySpec<ClipboardReadInput, ClipboardReadOutput> = {
  id: "clipboard.read",
  tier: 0,
  description:
    "Reads the text on the clipboard. Use only when the user asks about what they copied ('what did I copy', 'summarise my clipboard'). Example input: {}",
  input: ClipboardReadInput,
  output: ClipboardReadOutput,
};

export const ClipboardWriteInput = z.object({ text: z.string().min(1).max(MAX_CLIPBOARD_CHARS) }).strict();
export type ClipboardWriteInput = z.infer<typeof ClipboardWriteInput>;

export const ClipboardWriteOutput = z.object({ characters: z.number().int().nonnegative() }).strict();
export type ClipboardWriteOutput = z.infer<typeof ClipboardWriteOutput>;

export const clipboardWriteSpec: CapabilitySpec<ClipboardWriteInput, ClipboardWriteOutput> = {
  id: "clipboard.write",
  tier: 1,
  description:
    "Puts text on the clipboard so the user can paste it. Use for 'copy that'. Pass the full text to copy, e.g. your last answer. " +
    'Example: {"text":"The report says sales rose."}',
  input: ClipboardWriteInput,
  output: ClipboardWriteOutput,
};
