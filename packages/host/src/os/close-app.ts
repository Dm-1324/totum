// Asks an app's windows to close, the way their X button does (WM_CLOSE): the app
// may ask to save, or stay open. Nothing here can end a process. It then looks
// whether the windows are really gone, so nobody is told "closed" about an app that
// is still asking. One short PowerShell process per call.
import type { StopSignal } from "@totum/shared";
import type { FrontTarget } from "./front.js";
import { powerShellExe, runProgram } from "./powershell.js";
import { OWNER_CSHARP } from "./window-owner.js";

/**
 * `open`: asked, but a window is still there. `none`: it has no window. `system`: Windows
 * itself runs on it. `self`: it is Totum. `blocked`: Windows didn't let Totum ask (it runs
 * as administrator). For `none`, `system` and `self`, no window was asked anything.
 */
const OUTCOMES = ["closed", "open", "none", "system", "self", "blocked"] as const;
export type CloseOutcome = (typeof OUTCOMES)[number] | "stopped" | "failed";
export type CloseTarget = { name: string } & Exclude<FrontTarget, { kind: "any" }>;
export type AppCloser = (target: CloseTarget, signal: StopSignal) => Promise<CloseOutcome>;

/** How long an app has to close before it counts as still open. */
const WAIT_MS = 4_000;

/** Programs Windows itself runs on. Closing their windows can end the session or the taskbar. */
export const SYSTEM_PROGRAMS: readonly string[] = [
  "explorer", "csrss", "winlogon", "wininit", "services", "lsass", "smss", "svchost", "dwm", "sihost", "ctfmon", "fontdrvhost",
  "taskhostw", "runtimebroker", "shellexperiencehost", "shellhost", "startmenuexperiencehost", "searchhost", "searchapp", "textinputhost",
  "lockapp", "logonui", "consent", "userinit", "dllhost", "conhost", "spoolsv", "securityhealthservice", "securityhealthsystray", "sechealthui",
];

const CSHARP = String.raw`
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
${OWNER_CSHARP}
public static class TotumClose {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder name, int max);
  [DllImport("user32.dll", SetLastError = true)] static extern bool PostMessage(IntPtr h, int message, IntPtr w, IntPtr l);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int value, int size);

  static string Class(IntPtr h) {
    var name = new StringBuilder(256);
    GetClassName(h, name, name.Capacity);
    return name.ToString();
  }

  /** Ordinary app windows, minimized ones and ones on another virtual desktop too. */
  static List<IntPtr> Windows() {
    var found = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      if (!IsWindowVisible(h) || GetWindow(h, 4) != IntPtr.Zero || (GetWindowLong(h, -20) & 0x80) != 0 || GetWindowTextLength(h) == 0) return true;
      int cloaked;
      if (DwmGetWindowAttribute(h, 14, out cloaked, 4) == 0 && cloaked != 0) {
        // Cloaked by the shell is another desktop, or a Store app that is already closed.
        string kind = Class(h);
        if (cloaked != 2 || kind == "ApplicationFrameWindow" || kind == "Windows.UI.Core.CoreWindow") return true;
      }
      found.Add(h);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  static bool Same(string a, string b) { return a != "" && string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

  /** The program calls itself exactly this: for shortcuts that start a launcher (Discord's points at Update.exe). */
  static bool Named(string path, string name) {
    if (path == "") return false;
    if (Same(Path.GetFileNameWithoutExtension(path), name)) return true;
    try { return Same((FileVersionInfo.GetVersionInfo(path).FileDescription ?? "").Trim(), name); } catch (Exception) { return false; }
  }

  public static string Run(string appId, string exe, string name, string self, string[] system, int wait) {
    var exact = new Dictionary<IntPtr, string>();
    var named = new Dictionary<IntPtr, string>();
    foreach (IntPtr h in Windows()) {
      string path, id;
      TotumOwner.Of(h, out path, out id);
      // A website installed as an app runs in the browser's program, but isn't the browser.
      bool site = id.Contains("_crx_");
      if (Same(id, appId) || (Same(path, exe) && !site)) exact[h] = path;
      else if (Named(path, name) && !site) named[h] = path;
    }
    var ours = exact.Count > 0 ? exact : named;
    if (ours.Count == 0) return "none";
    foreach (string path in ours.Values) {
      if (Same(path, self)) return "self";
      if (Array.IndexOf(system, Path.GetFileNameWithoutExtension(path).ToLowerInvariant()) >= 0) return "system";
    }
    int blocked = 0;
    foreach (IntPtr h in ours.Keys) {
      // Its own question is open ("Save changes?"): that one is for the user.
      if (!IsWindowEnabled(h)) continue;
      if (!PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero) && Marshal.GetLastWin32Error() == 5) blocked++;
    }
    if (blocked == ours.Count) return "blocked";
    int start = Environment.TickCount;
    while (true) {
      if (!Windows().Exists(ours.ContainsKey)) return "closed";
      if (Environment.TickCount - start > wait) return "open";
      Thread.Sleep(100);
    }
  }
}
`;

// Constant text: what to close comes in on stdin, as base64 lines, never spliced into the script.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$in = [Console]::In.ReadToEnd().Split("\`n") | ForEach-Object { [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($_.Trim())) }
Add-Type -TypeDefinition @'
${CSHARP}
'@
$exe = ''
if ($in[1]) {
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($in[1])
  $exe = $link.TargetPath
  # A program told what to run (cmd /k ..., python tool.py): its other windows aren't this
  # app, and weren't what the user approved. The app id or the exact name must match instead.
  if ($link.Arguments) { $exe = '' }
}
[TotumClose]::Run($in[0], $exe, $in[2], $in[3], $in[4].Split(','), ${WAIT_MS})
`;

export function windowsAppCloser(run: typeof runProgram = runProgram): AppCloser {
  const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
  return async (target, signal) => {
    if (signal.aborted) return "stopped";
    const lines = [
      target.kind === "packaged" ? target.appId : "",
      target.kind === "lnk" ? target.path : "",
      target.name,
      process.execPath,
      SYSTEM_PROGRAMS.join(","),
    ];
    const input = lines.map((line) => Buffer.from(line, "utf8").toString("base64")).join("\n");
    const result = await run(powerShellExe, ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], 15_000, input, signal);
    const said = OUTCOMES.find((outcome) => outcome === result.stdout.trim());
    if (result.ok && said) return said;
    return signal.aborted ? "stopped" : "failed";
  };
}
