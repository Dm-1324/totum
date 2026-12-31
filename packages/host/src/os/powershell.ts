// Runs fixed Windows programs by absolute path (never a PATH lookup or the
// current folder). Scripts are constants in host code; model text is never
// interpolated into them (numbers and enum values only, checked by the
// capability's zod schema first).
import { execFile } from "node:child_process";
import { isAbsolute, join } from "node:path";
import type { StopSignal } from "@totum/shared";

/** The Windows folder, or undefined if the environment doesn't name an absolute one (then nothing runs). */
export function windowsDir(env: Record<string, string | undefined> = process.env): string | undefined {
  const dir = env["SystemRoot"] ?? env["windir"];
  return dir && isAbsolute(dir) && /^[A-Za-z]:\\/.test(dir) ? dir : undefined;
}

export const system32 = (dir: string) => join(dir, "System32");
export const powerShellExe = (dir: string) => join(system32(dir), "WindowsPowerShell", "v1.0", "powershell.exe");
export const explorerExe = (dir: string) => join(dir, "explorer.exe");

/** Names that hold secrets, by convention: API keys, tokens, passwords. */
const SECRET_NAME = /KEY|TOKEN|SECRET|PASS|CREDENTIAL/i;

/**
 * Host's environment minus Totum's own settings and anything named like a secret.
 * The rest stays: an app opened through PowerShell inherits it and may need it.
 */
export function childEnv(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined && !/^TOTUM_/i.test(key) && !SECRET_NAME.test(key)) out[key] = value;
  }
  return out;
}

export interface ExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

const noWindows: ExecResult = { ok: false, stdout: "", stderr: "SystemRoot is not set to an absolute path" };

/** Runs `program(windowsDir)` with `args`. Fails without running when the Windows folder is unknown. */
/** `input`, when given, is written to the program's stdin. Aborting `signal` ends the program early. */
export function runProgram(program: (dir: string) => string, args: readonly string[], timeoutMs = 10_000, input?: string, signal?: StopSignal): Promise<ExecResult> {
  const dir = windowsDir();
  if (!dir) return Promise.resolve(noWindows);
  return new Promise((resolve) => {
    const child = execFile(
      program(dir),
      args,
      { cwd: system32(dir), env: childEnv(), timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout, stderr) => resolve({ ok: error === null, stdout: String(stdout), stderr: String(stderr) }),
    );
    signal?.addEventListener("abort", () => child.kill());
    if (input !== undefined) {
      // A program that ended early closes the pipe; its result already says so.
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    }
  });
}

export function runPowerShell(script: string, timeoutMs = 10_000): Promise<ExecResult> {
  return runProgram(powerShellExe, ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], timeoutMs);
}
