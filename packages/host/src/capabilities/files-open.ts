// files.open (tier 1): opens a file from Documents, Downloads or Desktop in its
// default app. Only types on a short list: anything else could run code, in the
// shell (.exe, .bat, .lnk...), in the browser (.html, .svg, .url) or as a macro
// (.docm), and is refused before the user is asked. Undo refuses honestly, like
// app.open: closing the app could lose the user's work.
import { lstatSync } from "node:fs";
import { win32 } from "node:path";
import { type Capability, type FilesOpenInput, type FilesOpenOutput, filesOpenSpec, type Result, type Scope } from "@totum/shared";
import type { FileOpener } from "../os/open-file.js";
import { CallRefused, NO_SUCH_FILE } from "../refusal.js";
import type { Located, UserFolders } from "../user-folders.js";

export const OPENABLE_TYPES: ReadonlySet<string> = new Set(
  ["pdf", "txt", "md", "csv", "json", "docx", "xlsx", "pptx", "png", "jpg", "jpeg", "gif", "webp", "mp3", "mp4"].map((type) => `.${type}`),
);

export function filesOpen(folders: UserFolders, open: FileOpener): Capability<FilesOpenInput, FilesOpenOutput> {
  /** The file as it is now; its type is judged on the real name, after links. */
  const resolve = (input: FilesOpenInput): Located => {
    const found = folders.locate(input.path);
    if (!found || !lstatSync(found.real, { throwIfNoEntry: false })?.isFile()) throw NO_SUCH_FILE();
    if (!OPENABLE_TYPES.has(win32.extname(found.real).toLowerCase())) {
      throw new CallRefused(
        "type_not_opened",
        "Totum doesn't open that kind of file, because it could run code.",
        "Tell the user they can open it themselves. Don't look for another way to open it.",
      );
    }
    return found;
  };

  return {
    ...filesOpenSpec,
    scopeOf: (input): Scope => ({ kind: "folder", path: win32.dirname(resolve(input).real) }),
    targetName: (input) => win32.basename(resolve(input).real),
    describe: (input) => `Open ${resolve(input).real} in its usual app`,
    async run(input, { signal }): Promise<Result<FilesOpenOutput>> {
      const file = resolve(input);
      const outcome = await open(
        file.real,
        () => {
          // Getting ready took a while: it must still be the same file.
          try {
            return resolve(input).real === file.real;
          } catch {
            return false;
          }
        },
        signal,
      );
      switch (outcome) {
        case "opened":
          // The model's own path back, so no file name reaches it unlabelled. No undo token.
          return { ok: true, untrusted: false, output: { opened: input.path } };
        case "stopped":
          return { ok: false, code: "stopped", message: "The task was stopped before this ran.", hint: "Don't continue the task.", untrusted: false };
        case "changed":
          return { ok: false, code: "changed_since_asked", message: "That file changed, so it wasn't opened.", hint: "Tell the user; they can ask again.", untrusted: false };
        case "failed":
          return { ok: false, code: "launch_failed", message: "Windows couldn't open that file.", hint: "Tell the user it didn't open.", untrusted: false };
      }
    },
    undo: async (): Promise<Result<null>> => ({
      ok: false,
      code: "not_undoable",
      message: "Totum doesn't close files it opened (you could lose changes). Close it yourself.",
      untrusted: false,
    }),
  };
}
