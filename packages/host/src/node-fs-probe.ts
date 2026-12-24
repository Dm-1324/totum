import { lstatSync, readlinkSync, realpathSync } from "node:fs";
import { win32 } from "node:path";
import { normalizeFolder, type PathProbe } from "./grants.js";

/** The two calls that look at a link without following it. */
export interface LinkProbe {
  isLink(path: string): boolean;
  target(path: string): string;
}

const links: LinkProbe = {
  isLink: (path) => lstatSync(path).isSymbolicLink(),
  target: (path) => readlinkSync(path),
};

const MAX_LINK_DEPTH = 8;
const refused = () => Object.assign(new Error("a link leads off this computer"), { code: "EUNSAFE" });

/**
 * Throws unless every link on the way to `path` points at a local `C:\...`
 * path. Following a link to a network share (even to resolve it) makes Windows
 * connect there and offer the user's credentials, so each link is read, never
 * followed, before anything goes past it.
 */
export function assertLocalLinks(path: string, probe: LinkProbe = links, depth = 0): void {
  if (depth > MAX_LINK_DEPTH || normalizeFolder(path) === undefined) throw refused();
  const resolved = win32.resolve(path);
  let current = win32.parse(resolved).root;
  for (const part of resolved.slice(current.length).split("\\").filter(Boolean)) {
    current = win32.join(current, part);
    if (!probe.isLink(current)) continue;
    // `\\?\C:\...` is a local path written long; `\\?\UNC\...` stays refused.
    const target = probe.target(current).replace(/^\\\\\?\\(?=[a-zA-Z]:\\)/, "");
    current = win32.resolve(win32.dirname(current), target);
    assertLocalLinks(current, probe, depth + 1);
  }
}

/** The real file system for canonicalFolder: native realpath (follows junctions), lstat that doesn't follow links. */
export const nodeFsProbe: PathProbe = {
  realpath: (path) => {
    assertLocalLinks(path);
    return realpathSync.native(path);
  },
  exists: (path) => lstatSync(path, { throwIfNoEntry: false }) !== undefined,
};
