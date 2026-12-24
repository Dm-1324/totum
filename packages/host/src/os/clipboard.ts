// The Windows clipboard, through PowerShell (a utility process has no Electron
// clipboard). Text travels as base64, and in on stdin: it is never part of a
// command line or a script.
import { powerShellExe, runProgram } from "./powershell.js";

export type ClipState =
  /** `whole` is false when the text was too long to read all of. */
  | { kind: "text"; text: string; whole: boolean }
  | { kind: "empty" }
  /** An image, files and the like: Totum can't put these back. */
  | { kind: "other" }
  /** Marked by its app as not to be kept or shared (password managers do): never read. */
  | { kind: "private" }
  | { kind: "failed" };

export interface ClipboardOs {
  read(): Promise<ClipState>;
  write(text: string): Promise<boolean>;
}

const MAX_KEPT_CHARS = 500_000;

const PREAMBLE = "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Windows.Forms; $c = [System.Windows.Forms.Clipboard]; ";
/**
 * Whether the data object `$d` carries one of the markers Windows and password
 * managers use for secrets. A history or cloud flag that isn't clearly "yes" counts.
 */
export const IS_PRIVATE =
  "function Test-Private($d) { " +
  "foreach ($f in 'ExcludeClipboardContentFromMonitorProcessing', 'Clipboard Viewer Ignore') { if ($d.GetDataPresent($f)) { return $true } }; " +
  "foreach ($f in 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard') { if ($d.GetDataPresent($f)) { " +
  "$v = $d.GetData($f); if (-not ($v -is [IO.MemoryStream] -and $v.Length -ge 4 -and [BitConverter]::ToInt32($v.ToArray(), 0) -ne 0)) { return $true } } }; " +
  "return $false }; ";
const READ =
  PREAMBLE +
  IS_PRIVATE +
  "if (Test-Private $c::GetDataObject()) { 'private' } elseif ($c::ContainsText()) { $t = $c::GetText(); $k = 'text'; " +
  `if ($t.Length -gt ${MAX_KEPT_CHARS}) { $t = $t.Substring(0, ${MAX_KEPT_CHARS}); $k = 'big' }; ` +
  "$k + ':' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t)) } " +
  "elseif ($c::GetDataObject().GetFormats().Count -eq 0) { 'empty' } else { 'other' }";
const WRITE =
  PREAMBLE +
  "$t = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd())); " +
  "if ($t.Length -eq 0) { $c::Clear() } else { $c::SetText($t) }";

const args = (script: string) => ["-NoProfile", "-NonInteractive", "-STA", "-Command", script];

export function parseClip(stdout: string): ClipState {
  const line = stdout.trim();
  if (line === "empty" || line === "other" || line === "private") return { kind: line };
  const match = /^(text|big):([A-Za-z0-9+/]*={0,2})$/.exec(line);
  if (!match) return { kind: "failed" };
  return { kind: "text", text: Buffer.from(match[2]!, "base64").toString("utf8"), whole: match[1] === "text" };
}

export function windowsClipboard(run: typeof runProgram = runProgram): ClipboardOs {
  return {
    async read() {
      const result = await run(powerShellExe, args(READ));
      return result.ok ? parseClip(result.stdout) : { kind: "failed" };
    },
    async write(text) {
      return (await run(powerShellExe, args(WRITE), 10_000, Buffer.from(text, "utf8").toString("base64"))).ok;
    },
  };
}
