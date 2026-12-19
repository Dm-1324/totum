// Runs a fixed PowerShell script. Scripts are constants in host code; model
// text is never interpolated into them (numbers and enum values only, checked
// by the capability's zod schema first).
import { execFile } from "node:child_process";

export interface PowerShellResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export function runPowerShell(script: string, timeoutMs = 10_000): Promise<PowerShellResult> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: error === null, stdout: String(stdout), stderr: String(stderr) }),
    );
  });
}
