import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { powerShellExe, windowsDir } from "./powershell.js";
import { MAX_FAILURES, RESTART_MS, SILENCE_MS, spawnFullscreenProbe, watchFullscreen, type WatchedProcess } from "./fullscreen.js";

afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  const runs: Array<EventEmitter & { stdout: EventEmitter; kill: ReturnType<typeof vi.fn> }> = [];
  const changes: boolean[] = [];
  const watcher = watchFullscreen({
    onChange: (active) => changes.push(active),
    log: () => {},
    spawn: () => {
      const run = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: vi.fn() });
      runs.push(run);
      return run as unknown as WatchedProcess;
    },
  });
  const say = (text: string) => runs.at(-1)!.stdout.emit("data", Buffer.from(text));
  return { runs, changes, watcher, say };
}

describe("watchFullscreen", () => {
  it("reports changes only, across split chunks", () => {
    const { changes, say } = setup();
    say("0\r\n0\r\n1");
    expect(changes).toEqual([]);
    say("\r\n1\r\nnoise\r\n");
    say("0\r\n");
    expect(changes).toEqual([true, false]);
  });

  it("says no when the process hangs, and tries again", async () => {
    const { runs, changes, say } = setup();
    say("1\n");
    await vi.advanceTimersByTimeAsync(SILENCE_MS);
    expect(changes).toEqual([true, false]);
    expect(runs[0]!.kill).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RESTART_MS);
    expect(runs).toHaveLength(2);
  });

  it("says no when the process dies, and gives up after repeated failures", async () => {
    const { runs, changes, say } = setup();
    say("1\n");
    for (let i = 0; i < MAX_FAILURES + 2; i++) {
      runs.at(-1)!.emit("exit");
      await vi.advanceTimersByTimeAsync(RESTART_MS);
    }
    expect(changes).toEqual([true, false]);
    expect(runs).toHaveLength(MAX_FAILURES);
  });

  it("carries on when the process can't start at all", () => {
    const log = vi.fn();
    expect(() =>
      watchFullscreen({
        onChange: () => {},
        log,
        spawn: () => {
          throw new Error("no powershell");
        },
      }),
    ).not.toThrow();
    expect(log).toHaveBeenCalled();
  });

  it("stops for good", async () => {
    const { runs, watcher } = setup();
    watcher.stop();
    await vi.advanceTimersByTimeAsync(SILENCE_MS + RESTART_MS);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.kill).toHaveBeenCalled();
  });

  it.runIf(process.platform === "win32")(
    "the real probe prints 0 or 1 without blocking the event loop",
    async () => {
      let ticks = 0;
      const beat = setInterval(() => ticks++, 20);
      const child = spawnFullscreenProbe();
      try {
        const line = await new Promise<string>((resolve) => child.stdout!.on("data", (c) => resolve(String(c))));
        expect(line.trim()).toMatch(/^[01]$/);
        expect(ticks).toBeGreaterThan(0);
      } finally {
        clearInterval(beat);
        child.kill();
      }
    },
    30_000,
  );

  // Such a window made the island vanish: screenshot and automation tools draw them.
  it.runIf(process.platform === "win32")(
    "a see-through window over the whole screen isn't a full-screen app",
    async () => {
      const overlay = spawn(powerShellExe(windowsDir()!), ["-NoProfile", "-NonInteractive", "-Command", OVERLAY], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
      const child = spawnFullscreenProbe();
      try {
        await new Promise((resolve) => overlay.stdout.once("data", resolve));
        const answers = await new Promise<string[]>((resolve) => {
          const seen: string[] = [];
          child.stdout!.on("data", (c) => {
            // A line and its line break can come in separate chunks.
            seen.push(...(String(c).match(/[01]/g) ?? []));
            if (seen.length >= 4) resolve(seen.slice(-3));
          });
        });
        expect(answers).toEqual(["0", "0", "0"]);
      } finally {
        overlay.kill();
        child.kill();
      }
    },
    30_000,
  );
});

/** Nearly invisible, click-through, never active. */
const OVERLAY = `
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing @'
using System.Windows.Forms;
public class Overlay : Form {
  public Overlay() { FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.Manual; Bounds = Screen.PrimaryScreen.Bounds; TopMost = true; ShowInTaskbar = false; Opacity = 0.01; }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { CreateParams c = base.CreateParams; c.ExStyle |= 0x080800A0; return c; } }
  protected override void OnShown(System.EventArgs e) { System.Console.WriteLine("up"); System.Console.Out.Flush(); }
}
'@
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::Run((New-Object Overlay))
`;
