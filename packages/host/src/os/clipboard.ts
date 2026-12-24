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
  /** Windows refused, or the clipboard kept changing while it was read. */
  | { kind: "failed" };

export interface ClipboardOs {
  read(): Promise<ClipState>;
  write(text: string): Promise<boolean>;
}

const MAX_KEPT_CHARS = 500_000;

const STOP = "$ErrorActionPreference = 'Stop'; ";
const FORMS = "Add-Type -AssemblyName System.Windows.Forms; $c = [System.Windows.Forms.Clipboard]; ";
/** What the read script reads from; the race tests swap in a fake with the same names. */
export const CLIPBOARD_SOURCE =
  FORMS +
  `Add-Type -Namespace Totum -Name Clip -MemberDefinition '[DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();'; ` +
  "function Get-Sequence { [Totum.Clip]::GetClipboardSequenceNumber() }; ";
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
/**
 * Windows numbers every clipboard change. Text is returned only if nothing changed
 * from before the marker check until after a second one; otherwise it is dropped
 * and read again. Several tries, as an app that renders its text late also counts
 * as a change. A number of 0 means Windows won't say, so nothing is read.
 */
const READ =
  STOP +
  CLIPBOARD_SOURCE +
  IS_PRIVATE +
  "$answer = 'changing'; foreach ($try in 1..5) { " +
  "$before = Get-Sequence; if ($before -eq 0) { break }; " +
  "$d = $c::GetDataObject(); if (Test-Private $d) { $answer = 'private'; break }; " +
  "if ($c::ContainsText()) { $t = $c::GetText(); $k = 'text'; " +
  `if ($t.Length -gt ${MAX_KEPT_CHARS}) { $t = $t.Substring(0, ${MAX_KEPT_CHARS}); $k = 'big' }; ` +
  "$now = $k + ':' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($t)) } " +
  "elseif ($d.GetFormats().Count -eq 0) { $now = 'empty' } else { $now = 'other' }; " +
  "$d = $c::GetDataObject(); if (Test-Private $d) { $answer = 'private'; break }; " +
  "if ((Get-Sequence) -eq $before) { $answer = $now; break }; " +
  "Start-Sleep -Milliseconds 50 }; $answer";
const WRITE =
  STOP +
  FORMS +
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
