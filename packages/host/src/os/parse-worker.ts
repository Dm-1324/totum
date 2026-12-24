// Runs in a worker thread (see parse.ts): turns a PDF or .docx into text. The
// bytes are outside content and may be broken or hostile; the thread can be
// killed without taking host with it. Self-contained on purpose: it is its own
// bundle, and tests run this .ts file directly.
import { parentPort, workerData } from "node:worker_threads";
import { inflateRawSync } from "node:zlib";

export interface ParseJob {
  type: ".pdf" | ".docx";
  bytes: Uint8Array;
  maxChars: number;
  maxPages: number;
}

export type Parsed = { ok: true; text: string; truncated: boolean } | { ok: false; code: "parse_failed" | "encrypted" | "no_text" | "file_too_big" };

/** Unpacked size of a .docx body we will look at. */
const MAX_XML_BYTES = 20 * 1024 * 1024;

async function pdf(job: ParseJob): Promise<{ text: string; cut: boolean }> {
  const { getDocumentProxy } = await import("unpdf");
  const document = await getDocumentProxy(new Uint8Array(job.bytes), { verbosity: 0 });
  let text = "";
  let page = 1;
  for (; page <= Math.min(document.numPages, job.maxPages) && text.length <= job.maxChars; page++) {
    const content = await (await document.getPage(page)).getTextContent();
    for (const item of content.items) if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
    text += "\n";
  }
  return { text, cut: page <= document.numPages };
}

/** One entry of a zip file, unpacked, or undefined if it isn't there. */
function unzip(zip: Buffer, wanted: string): Buffer | undefined {
  // End of central directory: the last 22 bytes, or earlier if the zip has a comment.
  let end = zip.length - 22;
  while (end >= 0 && end > zip.length - 22 - 65_536 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || zip.readUInt32LE(end) !== 0x06054b50) throw new Error("not a zip file");
  let at = zip.readUInt32LE(end + 16);
  for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("broken zip directory");
    const nameLength = zip.readUInt16LE(at + 28);
    if (zip.toString("utf8", at + 46, at + 46 + nameLength) === wanted) {
      const method = zip.readUInt16LE(at + 10);
      const size = zip.readUInt32LE(at + 20);
      const local = zip.readUInt32LE(at + 42);
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 8) return inflateRawSync(data, { maxOutputLength: MAX_XML_BYTES });
      if (method === 0 && data.length <= MAX_XML_BYTES) return data;
      throw new Error("unsupported zip entry");
    }
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return undefined;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decodeEntities = (text: string) =>
  text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/g, (whole, name: string) => {
    if (!name.startsWith("#")) return ENTITIES[name]!;
    const code = Number(name.startsWith("#x") ? `0${name.slice(1)}` : name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

function docx(job: ParseJob): { text: string; cut: boolean } {
  const xml = unzip(Buffer.from(job.bytes), "word/document.xml")?.toString("utf8");
  if (xml === undefined) throw new Error("no document in this file");
  let text = "";
  // Only the text runs and the things that break lines; everything else is formatting.
  for (const [tag, run] of xml.matchAll(/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>|<\/w:p>|<w:tab\/>|<w:br\/>/g)) {
    text += run !== undefined ? decodeEntities(run) : tag === "<w:tab/>" ? "\t" : "\n";
    if (text.length > job.maxChars) break;
  }
  return { text, cut: false };
}

export async function parse(job: ParseJob): Promise<Parsed> {
  try {
    const { text, cut } = job.type === ".pdf" ? await pdf(job) : docx(job);
    const trimmed = text.trim();
    if (!trimmed) return { ok: false, code: "no_text" };
    return { ok: true, text: trimmed.slice(0, job.maxChars), truncated: cut || trimmed.length > job.maxChars };
  } catch (error) {
    return { ok: false, code: error instanceof Error && error.name === "PasswordException" ? "encrypted" : "parse_failed" };
  }
}

if (parentPort) {
  const port = parentPort;
  void parse(workerData as ParseJob).then((result) => port.postMessage(result));
}
