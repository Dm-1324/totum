// Which window the user is in: the foreground one or, as Totum itself is in front
// while they type to it, the next one behind Totum. Read once per call; nothing
// watches windows.
import { powerShellExe, runProgram } from "./powershell.js";

export interface ActiveWindow {
  app: string;
  title: string;
}
/** Null: no app window is open. Undefined: Windows couldn't say. */
export type ActiveWindowReader = () => Promise<ActiveWindow | null | undefined>;

const CSHARP = String.raw`
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class TotumActive {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int value, int size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder name, ref int size);

  static string Title(IntPtr h) {
    var text = new StringBuilder(301);
    GetWindowText(h, text, text.Capacity);
    return text.ToString();
  }

  static string Program(IntPtr h) {
    int pid;
    GetWindowThreadProcessId(h, out pid);
    IntPtr process = OpenProcess(0x1000, false, pid);
    if (process == IntPtr.Zero) return "";
    var path = new StringBuilder(1024);
    int size = path.Capacity;
    bool ok = QueryFullProcessImageName(process, 0, path, ref size);
    CloseHandle(process);
    return ok ? path.ToString() : "";
  }

  /** An ordinary app window that isn't Totum's. */
  static bool Fits(IntPtr h, string self) {
    int cloaked;
    return IsWindowVisible(h) && !IsIconic(h) && (GetWindowLong(h, -20) & 0x80) == 0 && Title(h) != "" && Title(h) != "Program Manager"
      && (DwmGetWindowAttribute(h, 14, out cloaked, 4) != 0 || cloaked == 0)
      && !string.Equals(Program(h), self, StringComparison.OrdinalIgnoreCase);
  }

  static string Encode(string text) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(text)); }

  public static string Read(string self) {
    IntPtr found = GetForegroundWindow(), floating = IntPtr.Zero;
    if (found == IntPtr.Zero || !Fits(found, self)) {
      found = IntPtr.Zero;
      // Front to back. Always-on-top windows (widgets, players) only if there is nothing else.
      EnumWindows(delegate(IntPtr h, IntPtr l) {
        if (!Fits(h, self)) return true;
        if ((GetWindowLong(h, -20) & 0x8) != 0) { if (floating == IntPtr.Zero) floating = h; return true; }
        found = h;
        return false;
      }, IntPtr.Zero);
      if (found == IntPtr.Zero) found = floating;
    }
    if (found == IntPtr.Zero) return "none";
    string title = Title(found), path = Program(found), app = "";
    if (path != "") {
      try { app = FileVersionInfo.GetVersionInfo(path).FileDescription ?? ""; } catch (Exception) { }
      if (app.Trim() == "") app = System.IO.Path.GetFileNameWithoutExtension(path);
      // Store apps share one frame process; their window title is the app's name.
      if (path.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase)) app = title;
    }
    return "window:" + Encode(app) + ":" + Encode(title);
  }
}
`;

const SCRIPT = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${CSHARP}
'@
[TotumActive]::Read([Console]::In.ReadToEnd())
`;

/** Window titles come from any app or web page: one line, no control characters, cut. */
const clean = (base64: string, max: number) =>
  Buffer.from(base64, "base64").toString("utf8").replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").trim().slice(0, max);

export function parseActive(stdout: string): ActiveWindow | null | undefined {
  const line = stdout.trim();
  if (line === "none") return null;
  const match = /^window:([A-Za-z0-9+/]*={0,2}):([A-Za-z0-9+/]*={0,2})$/.exec(line);
  return match ? { app: clean(match[1]!, 100), title: clean(match[2]!, 300) } : undefined;
}

export function windowsActiveWindow(run: typeof runProgram = runProgram): ActiveWindowReader {
  // Base64 because the script is far longer than quoting survives.
  const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
  return async () => {
    // Totum's own windows are never the answer.
    const result = await run(powerShellExe, ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], 10_000, process.execPath);
    return result.ok ? parseActive(result.stdout) : undefined;
  };
}
