// The three folders the files capabilities may see (main passes their real
// locations from app.getPath; they may be redirected, e.g. into OneDrive). The
// model names a file as `Downloads\a.pdf`, so it never learns the user's name.
import { win32 } from "node:path";
import { USER_FOLDERS } from "@totum/shared";
import { normalizeFolder } from "./grants.js";
import { nodeFsProbe } from "./node-fs-probe.js";

export type UserFolderName = (typeof USER_FOLDERS)[number];
export type UserFolderPaths = Partial<Record<UserFolderName, string | undefined>>;

export interface Located {
  /** The real path, links and junctions resolved. */
  real: string;
  /** `Downloads\sub\a.pdf`, as the model and the audit log name it. */
  shown: string;
}

const real = (path: string): string | undefined => {
  // A path Windows would read differently from its text (or a UNC share) is never touched.
  if (normalizeFolder(path) === undefined) return undefined;
  try {
    // Refuses links that leave the computer before following any.
    const resolved = nodeFsProbe.realpath(path);
    return normalizeFolder(resolved) === undefined ? undefined : resolved;
  } catch {
    return undefined;
  }
};

const inside = (root: string, path: string) => {
  const a = root.toLowerCase();
  const b = path.toLowerCase();
  return b === a || b.startsWith(a.endsWith("\\") ? a : `${a}\\`);
};

export class UserFolders {
  constructor(private readonly paths: UserFolderPaths) {}

  /** The folders that exist, by name, resolved now. */
  roots(): Array<{ name: UserFolderName; real: string }> {
    return USER_FOLDERS.flatMap((name) => {
      const path = this.paths[name];
      const found = path ? real(path) : undefined;
      return found ? [{ name, real: found }] : [];
    });
  }

  /**
   * The existing file or folder `text` names, if it really is inside one of the
   * three folders after every link is followed. Undefined otherwise: outside,
   * missing, or a path Windows would read differently from its text.
   */
  locate(text: string): Located | undefined {
    const parts = text.replaceAll("/", "\\").split("\\").filter((part) => part.length > 0);
    const [first, ...rest] = parts;
    const name = USER_FOLDERS.find((folder) => folder.toLowerCase() === first?.toLowerCase());
    // "." and ".." end in a dot, ":" names a stream: none of them is a name here.
    if (!name || rest.some((part) => /[. ]$|:/.test(part))) return undefined;
    const root = this.roots().find((r) => r.name === name);
    if (!root) return undefined;
    const found = real(win32.join(root.real, ...rest));
    if (!found) return undefined;
    // A link from one of the three folders into another is fine; anywhere else is not.
    const home = this.roots().find((r) => inside(r.real, found));
    if (!home) return undefined;
    return { real: found, shown: win32.join(home.name, win32.relative(home.real, found)) };
  }
}
