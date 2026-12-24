// Opens a file the way a double-click does. The path goes in on stdin as base64:
// it is never part of a command line or a script (explorer.exe splits its
// argument at commas, which a file name may hold).
import type { StopSignal } from "@totum/shared";
import { frontLauncher, type FrontLauncher } from "./front.js";
import { powerShellExe, runProgram } from "./powershell.js";

export type OpenOutcome = "opened" | "stopped" | "changed" | "failed";
/** `still` is asked right before opening: false means the file is no longer the one approved. */
export type FileOpener = (path: string, still: () => boolean, signal: StopSignal) => Promise<OpenOutcome>;

const OPEN =
  "$ErrorActionPreference = 'Stop'; " +
  "$path = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())); " +
  "$start = New-Object System.Diagnostics.ProcessStartInfo $path; $start.UseShellExecute = $true; " +
  "[void][System.Diagnostics.Process]::Start($start)";

export function windowsFileOpener(toFront: FrontLauncher = frontLauncher(), run: typeof runProgram = runProgram): FileOpener {
  return async (path, still, signal) => {
    let outcome: OpenOutcome = "failed";
    // Whatever app opens it, its new window comes to the front.
    await toFront(
      { kind: "any" },
      async () => {
        if (signal.aborted || !still()) {
          outcome = signal.aborted ? "stopped" : "changed";
          return false;
        }
        const input = Buffer.from(path, "utf8").toString("base64");
        const result = await run(powerShellExe, ["-NoProfile", "-NonInteractive", "-Command", OPEN], 10_000, input);
        outcome = result.ok ? "opened" : "failed";
        return result.ok;
      },
      signal,
    );
    return outcome;
  };
}
