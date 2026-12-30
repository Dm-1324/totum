// Makes a folder the current user's (and Windows' own SYSTEM's) alone, so no
// other account on the PC can change what is in it.
import { join } from "node:path";
import { type ExecResult, runProgram, system32 } from "./powershell.js";

type Run = (exe: string, args: readonly string[]) => Promise<ExecResult>;
const run: Run = (exe, args) => runProgram((dir) => join(system32(dir), exe), args);
const SYSTEM = "S-1-5-18";

/** False when it couldn't be done, or Windows doesn't show it as done (a drive without permissions, such as exFAT). */
export async function lockFolder(dir: string, exec: Run = run): Promise<boolean> {
  const who = await exec("whoami.exe", ["/user", "/fo", "csv", "/nh"]);
  const user = /"(S-1-[\d-]+)"\s*$/.exec(who.stdout)?.[1];
  if (!who.ok || !user) return false;
  // Whatever was set on it or in it goes first; then nothing is inherited from the drive.
  if (!(await exec("icacls.exe", [dir, "/reset", "/T", "/Q"])).ok) return false;
  const grants = [`*${user}:(OI)(CI)F`, `*${SYSTEM}:(OI)(CI)F`];
  if (!(await exec("icacls.exe", [dir, "/inheritance:r", "/grant:r", ...grants, "/Q"])).ok) return false;
  const now = await exec("icacls.exe", [dir]);
  const entries = now.stdout.match(/:\([^\r\n]*/g) ?? [];
  return now.ok && entries.length === 2 && entries.every((entry) => entry.trim() === ":(OI)(CI)(F)");
}
