import { describe, expect, it } from "vitest";
import { assertLocalLinks, type LinkProbe } from "./node-fs-probe.js";

/** A disk where only the given paths are links; records what was looked at. */
function disk(targets: Record<string, string>) {
  const seen: string[] = [];
  const probe: LinkProbe = {
    isLink: (path) => (seen.push(path), path in targets),
    target: (path) => targets[path]!,
  };
  return { probe, seen };
}

describe("assertLocalLinks", () => {
  it.each(["\\\\attacker\\share", "\\\\?\\UNC\\attacker\\share", "\\\\.\\pipe\\x"])("refuses a link to %s without touching it", (target) => {
    const d = disk({ "C:\\U\\Downloads\\x": target });
    expect(() => assertLocalLinks("C:\\U\\Downloads\\x\\a.txt", d.probe)).toThrow(/off this computer/);
    expect(d.seen.every((path) => path.startsWith("C:\\"))).toBe(true);
  });

  it("follows local links, also to another link that leaves the computer", () => {
    const local = disk({ "C:\\U\\a": "\\\\?\\C:\\U\\b" });
    expect(() => assertLocalLinks("C:\\U\\a\\file", local.probe)).not.toThrow();
    const chain = disk({ "C:\\U\\a": "b", "C:\\U\\b": "\\\\attacker\\share" });
    expect(() => assertLocalLinks("C:\\U\\a", chain.probe)).toThrow();
  });

  it("gives up on a loop", () => {
    expect(() => assertLocalLinks("C:\\U\\a", disk({ "C:\\U\\a": "C:\\U\\a" }).probe)).toThrow();
  });
});
