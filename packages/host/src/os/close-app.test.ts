import { describe, expect, it } from "vitest";
import { type CloseTarget, SYSTEM_PROGRAMS, windowsAppCloser } from "./close-app.js";
import type { ExecResult, runProgram } from "./powershell.js";

const BRAVE: CloseTarget = { kind: "lnk", name: "Brave", path: "C:\\Start\\Bräve, é.lnk" };
const live = () => new AbortController().signal;

function fake(result: Partial<ExecResult>) {
  const calls: Array<Parameters<typeof runProgram>> = [];
  const run: typeof runProgram = async (...args) => (calls.push(args), { ok: true, stdout: "", stderr: "", ...result });
  return { calls, close: windowsAppCloser(run) };
}
const script = (args: readonly string[]) => Buffer.from(args.at(-1)!, "base64").toString("utf16le");

describe("windowsAppCloser", () => {
  it("passes the app on stdin, never in the script, along with what must not close", async () => {
    const f = fake({ stdout: "closed\r\n" });
    expect(await f.close(BRAVE, live())).toBe("closed");
    const [, args, , input] = f.calls[0]!;
    expect(script(args)).not.toContain("Start");
    const lines = input!.split("\n").map((line) => Buffer.from(line, "base64").toString("utf8"));
    expect(lines).toEqual(["", BRAVE.kind === "lnk" ? BRAVE.path : "", "Brave", process.execPath, SYSTEM_PROGRAMS.join(",")]);
  });

  it("asks windows to close and has no way to end a process", async () => {
    const f = fake({ stdout: "closed" });
    await f.close(BRAVE, live());
    const text = script(f.calls[0]![1]);
    expect(text).toContain("PostMessage(h, 0x10,");
    expect(text).not.toMatch(/TerminateProcess|\.Kill\(|Stop-Process|taskkill|CloseMainWindow|EndTask/i);
    // CreateProcess refuses a longer command line.
    expect(f.calls[0]![1].join(" ").length).toBeLessThan(32_000);
  });

  it("doesn't take every window of a program for a shortcut that passes it arguments", async () => {
    const f = fake({ stdout: "none" });
    await f.close(BRAVE, live());
    expect(script(f.calls[0]![1])).toContain("if ($link.Arguments) { $exe = '' }");
  });

  it("anything but a known answer is a failure, never closed", async () => {
    for (const result of [{ ok: false, stdout: "closed" }, { stdout: "" }, { stdout: "Closed it" }]) {
      expect(await fake(result).close(BRAVE, live())).toBe("failed");
    }
  });

  it("a stopped task asks nothing", async () => {
    const f = fake({ stdout: "closed" });
    expect(await f.close(BRAVE, AbortSignal.abort())).toBe("stopped");
    expect(f.calls).toEqual([]);
  });
});
