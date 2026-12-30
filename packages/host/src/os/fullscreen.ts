// Is a full-screen app running? One long-lived PowerShell process asks Windows
// every 2 s and prints 0 or 1. It runs beside
// host's event loop: nothing here blocks, and if it dies or stops printing the
// answer is "no", so the island simply stays visible.
import { spawn } from "node:child_process";
import type { Log } from "@totum/shared";
import { childEnv, powerShellExe, system32, windowsDir } from "./powershell.js";

export const POLL_SECONDS = 2;
/** No line for this long means the process is stuck (the first one waits for a compile). */
export const SILENCE_MS = 20_000;
export const RESTART_MS = 30_000;
/** Give up after this many runs in a row that never answered. */
export const MAX_FAILURES = 3;

// States 3 (full-screen Direct3D) and 4 (presentation mode) are taken as they
// are. State 2 only says that some window covers a screen, and that includes the
// see-through ones that screenshot, recording and automation tools lay over
// everything. So the window in front must itself cover its screen and be an
// ordinary one. Two looks in a row have to agree before the answer is 1.
// The write fails when host is gone, which ends the loop.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class TotumScreen {
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct Info { public int Size; public Rect Monitor, Work; public int Flags; }
  [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int state);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, int flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr monitor, ref Info info);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder name, int size);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  public static bool Full() {
    int state;
    SHQueryUserNotificationState(out state);
    if (state == 3 || state == 4) return true;
    if (state != 2) return false;
    SetThreadDpiAwarenessContext(new IntPtr(-4));
    IntPtr front = GetForegroundWindow();
    Rect r;
    if (front == IntPtr.Zero || !GetWindowRect(front, out r)) return false;
    // Click-through, tool and never-active windows are overlays.
    if ((GetWindowLong(front, -20) & 0x080000A0) != 0) return false;
    StringBuilder name = new StringBuilder(64);
    GetClassName(front, name, 64);
    if (name.ToString() == "Progman" || name.ToString() == "WorkerW") return false;
    Info info = new Info();
    info.Size = Marshal.SizeOf(typeof(Info));
    if (!GetMonitorInfo(MonitorFromWindow(front, 2), ref info)) return false;
    Rect m = info.Monitor;
    return r.L <= m.L && r.T <= m.T && r.R >= m.R && r.B >= m.B;
  }
}
'@
$before = $false
while ($true) {
  $now = [TotumScreen]::Full()
  [Console]::Out.WriteLine($(if ($now -and $before) { 1 } else { 0 }))
  [Console]::Out.Flush()
  $before = $now
  Start-Sleep -Seconds ${POLL_SECONDS}
}
`;

/** The part of a child process the watcher uses. */
export interface WatchedProcess {
  stdout: { on(event: "data", listener: (chunk: unknown) => void): unknown } | null;
  on(event: "exit" | "error", listener: () => void): unknown;
  kill(): unknown;
}

export function spawnFullscreenProbe(): WatchedProcess {
  const dir = windowsDir();
  if (!dir) throw new Error("SystemRoot is not set to an absolute path");
  return spawn(powerShellExe(dir), ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(SCRIPT, "utf16le").toString("base64")], {
    cwd: system32(dir),
    env: childEnv(),
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

export interface WatcherOptions {
  /** Called only when the answer changes. Starts as false. */
  onChange: (active: boolean) => void;
  log: Log;
  spawn?: () => WatchedProcess;
}

export function watchFullscreen({ onChange, log, spawn: start = spawnFullscreenProbe }: WatcherOptions): { stop(): void } {
  let active = false;
  let failures = 0;
  let stopped = false;
  let child: WatchedProcess | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let restart: ReturnType<typeof setTimeout> | undefined;

  const report = (next: boolean) => {
    if (next === active) return;
    active = next;
    onChange(next);
  };

  /** This run is over, however it ended. */
  const drop = (run: WatchedProcess, why: string) => {
    if (child !== run) return;
    child = undefined;
    clearTimeout(silence);
    run.kill();
    report(false);
    failures++;
    log("warn", `host: full-screen check ${why}; the island stays visible`);
    if (!stopped && failures < MAX_FAILURES) restart = setTimeout(launch, RESTART_MS);
  };

  function launch(): void {
    let run: WatchedProcess;
    try {
      run = start();
    } catch (error) {
      log("warn", "host: full-screen check didn't start; the island stays visible", { error: String(error) });
      return;
    }
    child = run;
    const wait = () => {
      clearTimeout(silence);
      silence = setTimeout(() => drop(run, "stopped answering"), SILENCE_MS);
    };
    wait();
    let rest = "";
    run.stdout?.on("data", (chunk) => {
      if (child !== run) return;
      const lines = (rest + String(chunk)).split("\n");
      rest = (lines.pop() ?? "").slice(-16);
      for (const line of lines.map((l) => l.trim())) {
        if (line !== "0" && line !== "1") continue;
        failures = 0;
        wait();
        report(line === "1");
      }
    });
    run.on("exit", () => drop(run, "exited"));
    run.on("error", () => drop(run, "failed"));
  }

  launch();
  return {
    stop() {
      stopped = true;
      clearTimeout(silence);
      clearTimeout(restart);
      child?.kill();
      child = undefined;
    },
  };
}
