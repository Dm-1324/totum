// Is a full-screen app running? One long-lived PowerShell process asks Windows
// (SHQueryUserNotificationState) every 2 s and prints 0 or 1. It runs beside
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

// States 2 (full screen), 3 (full-screen Direct3D) and 4 (presentation mode).
// The write fails when host is gone, which ends the loop.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Totum -Name Shell -MemberDefinition '[DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);'
while ($true) {
  $state = 0
  [void][Totum.Shell]::SHQueryUserNotificationState([ref]$state)
  $full = if ($state -ge 2 -and $state -le 4) { 1 } else { 0 }
  [Console]::Out.WriteLine($full)
  [Console]::Out.Flush()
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
  return spawn(powerShellExe(dir), ["-NoProfile", "-NonInteractive", "-Command", SCRIPT], {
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
