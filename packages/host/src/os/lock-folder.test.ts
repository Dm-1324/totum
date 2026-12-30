import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lockFolder } from "./lock-folder.js";
import { runProgram, system32 } from "./powershell.js";

const ok = (stdout = "") => ({ ok: true, stdout, stderr: "" });
const WHO = ok('"pc\\user","S-1-5-21-1-2-3-1001"\r\n');
const GOOD = ok("D:\\x pc\\user:(OI)(CI)(F)\r\n     NT AUTHORITY\\SYSTEM:(OI)(CI)(F)\r\n");

function fake(answers: Array<{ ok: boolean; stdout: string; stderr: string }>) {
  const calls: Array<[string, readonly string[]]> = [];
  return { calls, exec: async (exe: string, args: readonly string[]) => (calls.push([exe, args]), answers[calls.length - 1]!) };
}

describe("lockFolder", () => {
  it("passes the folder as one argument, whatever is in its name", async () => {
    const dir = 'D:\\a b & "c"';
    const { calls, exec } = fake([WHO, ok(), ok(), GOOD]);
    expect(await lockFolder(dir, exec)).toBe(true);
    expect(calls.slice(1).map(([exe, args]) => [exe, args[0]])).toEqual(Array(3).fill(["icacls.exe", dir]));
    expect(calls[2]![1]).toEqual([dir, "/inheritance:r", "/grant:r", "*S-1-5-21-1-2-3-1001:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F", "/Q"]);
  });

  it("fails when a step fails, or when the result isn't what was asked for", async () => {
    const bad = { ...ok(), ok: false };
    expect(await lockFolder("D:\\x", fake([bad]).exec)).toBe(false);
    expect(await lockFolder("D:\\x", fake([WHO, bad]).exec)).toBe(false);
    expect(await lockFolder("D:\\x", fake([WHO, ok(), bad]).exec)).toBe(false);
    expect(await lockFolder("D:\\x", fake([WHO, ok(), ok(), ok("No permissions are set.")]).exec)).toBe(false);
    const extra = ok(`${GOOD.stdout}     BUILTIN\\Users:(I)(OI)(CI)(M)\r\n`);
    expect(await lockFolder("D:\\x", fake([WHO, ok(), ok(), extra]).exec)).toBe(false);
  });
});

describe.runIf(process.platform === "win32")("on a real folder", () => {
  let dir: string;
  beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "totum-lock-"))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const icacls = (...args: string[]) => runProgram((win) => join(system32(win), "icacls.exe"), args);

  it("takes write access away from everyone else, for files already there too", async () => {
    const target = join(dir, "a b");
    mkdirSync(target);
    const file = join(target, "old.onnx");
    writeFileSync(file, "x");
    // As on D:, where every signed-in account may change files; plus one set on the file itself.
    expect((await icacls(target, "/grant", "*S-1-5-11:(OI)(CI)M")).ok).toBe(true);
    expect((await icacls(file, "/grant", "*S-1-5-32-545:M")).ok).toBe(true);
    expect(await lockFolder(target)).toBe(true);
    writeFileSync(join(target, "new.onnx"), "x");
    for (const path of [target, file, join(target, "new.onnx")]) {
      const { stdout } = await icacls(path);
      expect(stdout.match(/:\(/g), path).toHaveLength(2);
      expect(stdout).toContain("SYSTEM");
    }
  }, 20_000);

  it("fails for a folder that isn't there", async () => {
    expect(await lockFolder(join(dir, "none"))).toBe(false);
  });
});
