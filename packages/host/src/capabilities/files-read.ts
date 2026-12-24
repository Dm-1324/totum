// files.read (tier 0): the text of one file inside Documents, Downloads or
// Desktop. Contents are outside content: always untrusted. What is read is the
// same file the grant was checked for: the open handle is compared with the path
// again, so a link swapped in between fails instead of being followed.
import { lstat, open } from "node:fs/promises";
import { win32 } from "node:path";
import { type Capability, type FilesReadInput, type FilesReadOutput, filesReadSpec, MAX_READ_CHARS, type Result, type Scope } from "@totum/shared";
import { nodeFsProbe } from "../node-fs-probe.js";
import type { UserFolders } from "../user-folders.js";

/** Bigger files aren't read at all. */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const TEXT_TYPES = new Set([".txt", ".md", ".csv", ".json"]);

const refuse = (code: string, message: string, hint: string) => ({ ok: false, code, message, hint, untrusted: false }) as const;
const changed = refuse("changed_since_asked", "That file changed while Totum was opening it, so it wasn't read.", "Ask the user whether to try again.");

/** The whole file, or a refusal. Never reads more than MAX_FILE_BYTES. */
async function contents(path: string): Promise<Buffer | ReturnType<typeof refuse>> {
  const handle = await open(path, "r");
  try {
    const info = await handle.stat({ bigint: true });
    const now = await lstat(path, { bigint: true });
    if (!info.isFile() || now.ino !== info.ino || now.dev !== info.dev || nodeFsProbe.realpath(path) !== path) return changed;
    if (info.size > BigInt(MAX_FILE_BYTES)) {
      return refuse("file_too_big", "That file is over 10 MB, too big for Totum to read.", "Tell the user; offer to open it instead.");
    }
    const buffer = Buffer.alloc(Number(info.size));
    let read = 0;
    while (read < buffer.length) {
      const { bytesRead } = await handle.read(buffer, read, buffer.length - read, read);
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    return buffer.subarray(0, read);
  } finally {
    await handle.close();
  }
}

/** UTF-8, or UTF-16 when it says so (Notepad and Excel write both). Null for a binary file. */
function decode(bytes: Buffer): string | null {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes.includes(0)) return null;
  return new TextDecoder("utf-8").decode(bytes);
}

export function filesRead(folders: UserFolders): Capability<FilesReadInput, FilesReadOutput> {
  return {
    ...filesReadSpec,
    // The grant is for the folder the file really is in.
    scopeOf: (input): Scope => {
      const found = folders.locate(input.path);
      if (!found) throw new Error("not a file inside Documents, Downloads or Desktop");
      return { kind: "folder", path: win32.dirname(found.real) };
    },
    describe: (input) => `Read the text of ${folders.locate(input.path)?.real ?? input.path} and send it to the model`,
    async run(input, { signal }): Promise<Result<FilesReadOutput>> {
      const found = folders.locate(input.path);
      if (!found) return refuse("file_not_found", "That file isn't there.", "Use files_search to find it.");
      const type = win32.extname(found.real).toLowerCase();
      if (!TEXT_TYPES.has(type)) {
        return refuse("unsupported_type", "Totum can't read that kind of file.", "It reads .txt, .md, .csv and .json. Tell the user.");
      }
      try {
        const bytes = await contents(found.real);
        if (!Buffer.isBuffer(bytes)) return bytes;
        const text = decode(bytes);
        if (text === null) return refuse("unsupported_type", "That file isn't text.", "Tell the user.");
        if (signal.aborted) return refuse("stopped", "The task was stopped.", "Don't continue the task.");
        return { ok: true, untrusted: true, output: { path: found.shown, text: text.slice(0, MAX_READ_CHARS), truncated: text.length > MAX_READ_CHARS } };
      } catch {
        return refuse("read_failed", "Windows couldn't read that file.", "Tell the user it may be open elsewhere or protected.");
      }
    },
  };
}
