// Runs fixed Windows programs by absolute path (never a PATH lookup or the
// current folder). Scripts are constants in host code; model text is never
// interpolated into them (numbers and enum values only, checked by the
// capability's zod schema first).
import { execFile } from "node:child_process";
import { join } from "node:path";

const windowsDir = () => process.env["SystemRoot"] ?? process.env["windir"] ?? "C:\Windows";
export const system32 = () => join(windowsDir(), "System32");
export const powerShellExe = () => join(system32(), "WindowsPowerShell", "v1.0", "powershell.exe");
export const explorerExe = () => join(windowsDir(), "explorer.exe");

export interface ExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

export function runProgram(file: string, args: readonly string[], timeoutMs = 10_000): Promise<ExecResult> {
  return new Promise((resolve) => {
    execFile(
      file,
      args,
      { cwd: system32(), timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: error === null, stdout: String(stdout), stderr: String(stderr) }),
    );
  });
}

export function runPowerShell(script: string, timeoutMs = 10_000): Promise<ExecResult> {
  return runProgram(powerShellExe(), ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], timeoutMs);
}
