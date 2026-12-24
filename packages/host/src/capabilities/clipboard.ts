// clipboard.read (tier 0, untrusted: anything may have put it there) and
// clipboard.write (tier 1). The text a write replaces is kept in memory only,
// never in the database: a clipboard often holds a password.
import {
  type Capability,
  type ClipboardReadInput,
  type ClipboardReadOutput,
  clipboardReadSpec,
  type ClipboardWriteInput,
  type ClipboardWriteOutput,
  clipboardWriteSpec,
  MAX_CLIPBOARD_CHARS,
  type Result,
  type Scope,
} from "@totum/shared";
import type { ClipboardOs } from "../os/clipboard.js";

export const CLIPBOARD_SCOPE: Scope = { kind: "app", app: "windows-clipboard" };
const MAX_UNDOS = 20;

const refuse = (code: string, message: string, hint: string) => ({ ok: false, code, message, hint, untrusted: false }) as const;
const lines = (text: string) => text.replaceAll("\r\n", "\n");

export function clipboardRead(clipboard: ClipboardOs): Capability<ClipboardReadInput, ClipboardReadOutput> {
  return {
    ...clipboardReadSpec,
    scopeOf: () => CLIPBOARD_SCOPE,
    describe: () => "Read the text on your clipboard and send it to the model",
    async run(): Promise<Result<ClipboardReadOutput>> {
      const state = await clipboard.read();
      if (state.kind === "failed") return refuse("clipboard_failed", "Windows didn't let Totum read the clipboard.", "Tell the user.");
      if (state.kind === "other") return refuse("clipboard_not_text", "The clipboard holds something other than text.", "Tell the user.");
      if (state.kind === "private") {
        return refuse("clipboard_private", "The app that copied this marked it private (a password, perhaps), so Totum didn't read it.", "Tell the user. Don't retry.");
      }
      const text = state.kind === "text" ? state.text : "";
      return { ok: true, untrusted: true, output: { text: text.slice(0, MAX_CLIPBOARD_CHARS), truncated: text.length > MAX_CLIPBOARD_CHARS } };
    },
  };
}

export function clipboardWrite(clipboard: ClipboardOs): Capability<ClipboardWriteInput, ClipboardWriteOutput> {
  const undos = new Map<string, { before: string; written: string }>();

  return {
    ...clipboardWriteSpec,
    scopeOf: () => CLIPBOARD_SCOPE,
    describe: (input) => `Put this on your clipboard, replacing what is there:\n${input.text}`,
    // The log keeps the size, not the text.
    redact: (input) => ({ characters: input.text.length }),
    async run(input): Promise<Result<ClipboardWriteOutput>> {
      const old = await clipboard.read();
      if (!(await clipboard.write(input.text))) {
        return refuse("clipboard_failed", "Windows didn't let Totum write to the clipboard.", "Tell the user it wasn't copied.");
      }
      const result: Result<ClipboardWriteOutput> = { ok: true, untrusted: false, output: { characters: input.text.length } };
      // No undo where the old content can't be put back.
      if (old.kind !== "empty" && !(old.kind === "text" && old.whole)) return result;
      const token = crypto.randomUUID();
      undos.set(token, { before: old.kind === "text" ? old.text : "", written: input.text });
      if (undos.size > MAX_UNDOS) undos.delete(undos.keys().next().value!);
      return { ...result, undo: token };
    },
    async verify(input) {
      const now = await clipboard.read();
      return now.kind === "text" && lines(now.text) === lines(input.text);
    },
    async undo(record): Promise<Result<null>> {
      const kept = undos.get(String(record.token));
      if (!kept) return refuse("not_undoable", "Totum no longer has what was on the clipboard before.", "It is kept only until Totum closes.");
      const now = await clipboard.read();
      if (now.kind !== "text" || lines(now.text) !== lines(kept.written)) {
        return refuse("changed_since", "The clipboard has changed since, so Totum left it alone.", "Nothing to do.");
      }
      if (!(await clipboard.write(kept.before))) return refuse("clipboard_failed", "Windows didn't let Totum restore the clipboard.", "Try again.");
      undos.delete(String(record.token));
      return { ok: true, output: null, untrusted: false };
    },
  };
}
