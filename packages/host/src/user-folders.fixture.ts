// Test fixture: real Documents, Downloads and Desktop folders in a temp directory.
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { nodeFsProbe } from "./node-fs-probe.js";
import { UserFolders } from "./user-folders.js";

export interface Sandbox {
  home: string;
  documents: string;
  downloads: string;
  desktop: string;
  folders: UserFolders;
  fs: typeof nodeFsProbe;
  /** Writes a file under home, e.g. "Downloads/a.txt". */
  write: (path: string, content?: string | Buffer, modified?: Date) => string;
  /** A junction at `from` (under home) pointing at the folder `to`. */
  link: (from: string, to: string) => void;
}

export function sandbox(): Sandbox {
  const home = realpathSync.native(mkdtempSync(join(tmpdir(), "totum-files-")));
  const [documents, downloads, desktop] = ["Documents", "Downloads", "Desktop"].map((name) => {
    const path = join(home, name);
    mkdirSync(path);
    return path;
  }) as [string, string, string];
  return {
    home,
    documents,
    downloads,
    desktop,
    folders: new UserFolders({ Documents: documents, Downloads: downloads, Desktop: desktop }),
    fs: nodeFsProbe,
    write: (path, content = "x", modified) => {
      const full = join(home, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
      if (modified) utimesSync(full, modified, modified);
      return full;
    },
    link: (from, to) => symlinkSync(to, join(home, from), "junction"),
  };
}
