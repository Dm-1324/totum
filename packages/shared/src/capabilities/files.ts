import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

/** The only folders the files capabilities see. */
export const USER_FOLDERS = ["Documents", "Downloads", "Desktop"] as const;

/** `Downloads\report.pdf`: one of USER_FOLDERS, then the path inside it. */
const UserPath = z.string().trim().min(1).max(400);

const FileInfo = z.object({
  path: z.string().max(500),
  bytes: z.number().nonnegative(),
  /** Local date, YYYY-MM-DD. */
  modified: z.string().max(10),
});

export const FilesSearchInput = z
  .object({
    /** Part of the file name; leave out to match every name. */
    name: z.string().trim().max(100).optional(),
    /** e.g. "pdf" or ".docx". */
    extension: z.string().trim().max(12).optional(),
    /** Changed within this many days: today 1, this week 7. */
    modifiedWithinDays: z.number().int().min(1).max(3650).optional(),
    folder: z.enum(USER_FOLDERS).optional(),
    limit: z.number().int().min(1).max(50).optional(),
  })
  .strict();
export type FilesSearchInput = z.infer<typeof FilesSearchInput>;

export const FilesSearchOutput = z
  .object({
    /** Newest first. */
    files: z.array(FileInfo.strict()).max(50),
    /** More matched than are listed, or the folders were too big to read fully. */
    more: z.boolean(),
  })
  .strict();
export type FilesSearchOutput = z.infer<typeof FilesSearchOutput>;

export const filesSearchSpec: CapabilitySpec<FilesSearchInput, FilesSearchOutput> = {
  id: "files.search",
  tier: 0,
  description:
    "Finds files by name, extension and age in Documents, Downloads and Desktop, newest first. Downloaded files are dated when they arrived. " +
    'Returns paths for files_read and files_open. Example: {"extension":"pdf","folder":"Downloads","modifiedWithinDays":7}',
  input: FilesSearchInput,
  output: FilesSearchOutput,
};

export const FilesListInput = z.object({ folder: UserPath }).strict();
export type FilesListInput = z.infer<typeof FilesListInput>;

export const FilesListOutput = z
  .object({
    entries: z
      .array(z.object({ name: z.string().max(300), type: z.enum(["file", "folder"]), bytes: z.number().nonnegative(), modified: z.string().max(10) }).strict())
      .max(50),
    more: z.boolean(),
  })
  .strict();
export type FilesListOutput = z.infer<typeof FilesListOutput>;

export const filesListSpec: CapabilitySpec<FilesListInput, FilesListOutput> = {
  id: "files.list",
  tier: 0,
  description:
    "Lists one folder inside Documents, Downloads or Desktop, newest first. " +
    'Use to see what is in a folder. Example: {"folder":"Documents\\\\Work"}',
  input: FilesListInput,
  output: FilesListOutput,
};

/** Most of a file's text that one read returns. */
export const MAX_READ_CHARS = 8_000;

export const FilesReadInput = z.object({ path: UserPath }).strict();
export type FilesReadInput = z.infer<typeof FilesReadInput>;

export const FilesReadOutput = z
  .object({
    path: z.string().max(500),
    text: z.string().max(MAX_READ_CHARS),
    /** Only the start of the file is in `text`. */
    truncated: z.boolean(),
  })
  .strict();
export type FilesReadOutput = z.infer<typeof FilesReadOutput>;

export const filesReadSpec: CapabilitySpec<FilesReadInput, FilesReadOutput> = {
  id: "files.read",
  tier: 0,
  description:
    "Reads the text of a .pdf, .docx, .txt, .md, .csv or .json file in Documents, Downloads or Desktop. " +
    'Use the path files_search gave. Example: {"path":"Downloads\\\\notes.txt"}',
  input: FilesReadInput,
  output: FilesReadOutput,
};

export const FilesOpenInput = z.object({ path: UserPath }).strict();
export type FilesOpenInput = z.infer<typeof FilesOpenInput>;

export const FilesOpenOutput = z.object({ opened: z.string().min(1).max(500) }).strict();
export type FilesOpenOutput = z.infer<typeof FilesOpenOutput>;

export const filesOpenSpec: CapabilitySpec<FilesOpenInput, FilesOpenOutput> = {
  id: "files.open",
  tier: 1,
  description:
    "Opens a document, picture, song or video from Documents, Downloads or Desktop in its usual app, for the user to look at. " +
    'To learn what is in a file use files_read. Use the path files_search gave. Example: {"path":"Downloads\\\\report.pdf"}',
  input: FilesOpenInput,
  output: FilesOpenOutput,
};
