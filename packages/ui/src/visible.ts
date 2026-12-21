// Approval text must not be able to hide or reorder what will run, so control,
// bidi and zero-width characters are written out instead of drawn.
const HIDDEN = /(?![\n\t])[\p{Cc}\p{Cf}\u2028\u2029]/gu;

export function visibleText(text: string): { text: string; hidden: boolean } {
  let hidden = false;
  const shown = text.replace(/\r\n/g, "\n").replace(HIDDEN, (ch) => {
    hidden = true;
    return `[U+${ch.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}]`;
  });
  return { text: shown, hidden };
}
