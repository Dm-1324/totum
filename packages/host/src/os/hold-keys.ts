// Are the talk and dictate keys down? One long-lived PowerShell process asks
// Windows about those keys only (GetAsyncKeyState), about 60 times a second.
// There is no keyboard hook, and no other key is ever looked at, except Esc
// (cancel) while one of them is down. It prints a line
// when the answer changes and once a second as a sign of life. If it dies or
// stops printing, the hold counts as cancelled, which closes the microphone.
import { spawn } from "node:child_process";
import type { Hold, HoldKey, Log, VoiceKeySettings } from "@totum/shared";
import { HoldTracker } from "../hold-tracker.js";
import type { WatchedProcess } from "./fullscreen.js";
import { childEnv, powerShellExe, system32, windowsDir } from "./powershell.js";

const VIRTUAL_KEYS: Record<HoldKey, number> = {
  "Right Ctrl": 0xa3,
  "Right Shift": 0xa1,
  "Right Alt": 0xa5,
  "Left Ctrl": 0xa2,
  "Left Shift": 0xa0,
  "Left Alt": 0xa4,
  Menu: 0x5d,
  Pause: 0x13,
  "Scroll Lock": 0x91,
  Insert: 0x2d,
  F8: 0x77,
  F9: 0x78,
  F10: 0x79,
};

/** No line for this long means the process is stuck. The first one waits for a compile. */
export const FIRST_LINE_MS = 20_000;
export const SILENCE_MS = 3_000;
export const RESTART_MS = 2_000;
/** Give up after this many runs in a row that never answered. */
export const MAX_FAILURES = 5;

/** Only numbers from the table above go into the script. The write fails when host is gone, which ends it. */
export const holdScript = (codes: readonly number[]) => `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;
public static class TotumKeys {
  [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
  static bool Down(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }
  public static void Watch(int[] keys) {
    int last = -1, quiet = 0;
    while (true) {
      int down = 0;
      for (int i = 0; i < keys.Length; i++) if (Down(keys[i])) down |= 1 << i;
      if (down != 0 && Down(0x1B)) down |= 1 << keys.Length;
      if (down != last || ++quiet >= 60) {
        Console.Out.WriteLine(down);
        Console.Out.Flush();
        last = down;
        quiet = 0;
      }
      Thread.Sleep(15);
    }
  }
}
'@
[TotumKeys]::Watch(@(${codes.join(",")}))
`;

export function spawnHoldProbe(codes: readonly number[]): WatchedProcess {
  const dir = windowsDir();
  if (!dir) throw new Error("SystemRoot is not set to an absolute path");
  const encoded = Buffer.from(holdScript(codes), "utf16le").toString("base64");
  return spawn(powerShellExe(dir), ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    cwd: system32(dir),
    env: childEnv(),
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

export interface HoldWatcherOptions {
  keys: Pick<VoiceKeySettings, "talk" | "dictate">;
  /** Called only when the answer changes. Starts as null. `cancelled`: it ended, but the user didn't let go. */
  onChange: (hold: Hold | null, cancelled: boolean) => void;
  log: Log;
  spawn?: (codes: readonly number[]) => WatchedProcess;
}

export function watchHoldKeys({ keys, onChange, log, spawn: start = spawnHoldProbe }: HoldWatcherOptions): { stop(): void } {
  const watched = [...new Set([...keys.talk, ...keys.dictate])];
  const codes = watched.map((key) => VIRTUAL_KEYS[key]);
  let current: Hold | null = null;
  let failures = 0;
  let stopped = false;
  let child: WatchedProcess | undefined;
  let silence: ReturnType<typeof setTimeout> | undefined;
  let restart: ReturnType<typeof setTimeout> | undefined;

  const report = (next: Hold | null, cancelled = false) => {
    if (next === current) return;
    current = next;
    onChange(next, cancelled);
  };

  const drop = (run: WatchedProcess, why: string) => {
    if (child !== run) return;
    child = undefined;
    clearTimeout(silence);
    run.kill();
    report(null, true);
    failures++;
    const again = !stopped && failures < MAX_FAILURES;
    log(again ? "warn" : "error", `host: the hold-key check ${why}${again ? "; restarting it" : "; push-to-talk is off until Totum restarts"}`);
    if (again) restart = setTimeout(launch, RESTART_MS);
  };

  function launch(): void {
    const tracker = new HoldTracker(keys);
    let run: WatchedProcess;
    try {
      run = start(codes);
    } catch (error) {
      log("error", "host: the hold-key check didn't start; push-to-talk is off", { error: String(error) });
      return;
    }
    child = run;
    const wait = (ms: number) => {
      clearTimeout(silence);
      silence = setTimeout(() => drop(run, "stopped answering"), ms);
    };
    wait(FIRST_LINE_MS);
    let rest = "";
    run.stdout?.on("data", (chunk) => {
      if (child !== run) return;
      const lines = (rest + String(chunk)).split("\n");
      rest = (lines.pop() ?? "").slice(-16);
      for (const line of lines.map((l) => l.trim())) {
        if (!/^\d{1,3}$/.test(line)) continue;
        failures = 0;
        wait(SILENCE_MS);
        const bits = Number(line);
        if ((bits >> watched.length) & 1) {
          tracker.cancel();
          report(null, true);
          continue;
        }
        report(tracker.update(new Set(watched.filter((_, i) => (bits >> i) & 1))));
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
      report(null, true);
    },
  };
}
