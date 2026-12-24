// Brings the app host just launched to the front, on the monitor with the
// cursor. Windows doesn't let a background program's launch take the focus, so
// a second "open Notepad" used to stay behind. One short PowerShell process per
// launch: it notes which windows exist, says "ready", host launches the app, and
// it then looks for the app's window. Opening never depends on it: if it fails or
// is slow, the app is launched anyway and only the bringing forward is lost.
import { spawn } from "node:child_process";
import type { StopSignal } from "@totum/shared";
import { childEnv, powerShellExe, system32, windowsDir } from "./powershell.js";

/** Launch anyway if the helper isn't ready by now (its first step is a compile). */
export const READY_MS = 4_000;
/** The reply doesn't wait longer than this for a window; the helper goes on looking. */
export const FRONT_MS = 4_000;
/** The helper ends itself after this. */
const WATCH_SECONDS = 15;

/** What was launched, so its window can be told from others. `any`: a file, whichever app opens it. */
export type FrontTarget = { kind: "lnk"; path: string } | { kind: "packaged"; appId: string } | { kind: "any" };

const CSHARP = String.raw`
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class TotumFront {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [StructLayout(LayoutKind.Sequential)] struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int Size; public RECT Monitor, Work; public int Flags; }
  [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT { public int X, Y, Data, Flags, Time; public IntPtr Extra; }
  [StructLayout(LayoutKind.Sequential)] struct INPUT { public int Type; public MOUSEINPUT Mouse; }
  [StructLayout(LayoutKind.Sequential)] struct PROPERTYKEY { public Guid Id; public int Pid; }
  [StructLayout(LayoutKind.Sequential)] struct PROPVARIANT { public short Type; public short R1, R2, R3; public IntPtr P1, P2; }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetAt(int index, out PROPERTYKEY key);
    [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
  }

  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int index);
  [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT p, int flags);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, int flags);
  [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO info);
  [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int cmd);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int t, int flags);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern int SendInput(int n, ref INPUT input, int size);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attribute, out int value, int size);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder name, ref int size);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr p, ref int size, StringBuilder id);
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, out IPropertyStore store);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT value);

  static string appId = "", exe = "", self = "";

  /** Ordinary app windows, front to back. */
  static List<IntPtr> Windows() {
    var found = new List<IntPtr>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      int cloaked;
      if (IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero && (GetWindowLong(h, -20) & 0x80) == 0 && GetWindowTextLength(h) > 0
          && (DwmGetWindowAttribute(h, 14, out cloaked, 4) != 0 || cloaked == 0)) found.Add(h);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  static void Owner(IntPtr h, out string path, out string id) {
    path = ""; id = "";
    int pid;
    GetWindowThreadProcessId(h, out pid);
    IntPtr process = OpenProcess(0x1000, false, pid);
    if (process != IntPtr.Zero) {
      var text = new StringBuilder(1024);
      int size = text.Capacity;
      if (QueryFullProcessImageName(process, 0, text, ref size)) path = text.ToString();
      text = new StringBuilder(1024);
      size = text.Capacity;
      if (GetApplicationUserModelId(process, ref size, text) == 0) id = text.ToString();
      CloseHandle(process);
    }
    // Store apps share one frame process; the window itself says which app it is.
    Guid iid = typeof(IPropertyStore).GUID;
    IPropertyStore store;
    if (id == "" && SHGetPropertyStoreForWindow(h, ref iid, out store) == 0 && store != null) {
      var key = new PROPERTYKEY { Id = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), Pid = 5 };
      PROPVARIANT value;
      if (store.GetValue(ref key, out value) == 0) {
        if (value.Type == 31) id = Marshal.PtrToStringUni(value.P1) ?? "";
        PropVariantClear(ref value);
      }
      Marshal.ReleaseComObject(store);
    }
  }

  static bool Same(string a, string b) { return a != "" && string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }

  static void MoveTo(IntPtr h, IntPtr monitor) {
    IntPtr from = MonitorFromWindow(h, 2);
    if (from == monitor) return;
    var info = new MONITORINFO { Size = Marshal.SizeOf(typeof(MONITORINFO)) };
    RECT r;
    // A window covering its whole monitor chose it (a game, a presentation).
    if (GetMonitorInfo(from, ref info) && GetWindowRect(h, out r) && !IsZoomed(h)
        && r.L <= info.Monitor.L && r.T <= info.Monitor.T && r.R >= info.Monitor.R && r.B >= info.Monitor.B) return;
    bool zoomed = IsZoomed(h);
    if (zoomed) { ShowWindowAsync(h, 9); Thread.Sleep(80); }
    if (!GetMonitorInfo(monitor, ref info)) return;
    // Twice: a monitor with another scale makes the app resize itself after the first move.
    for (int i = 0; i < 2 && GetWindowRect(h, out r); i++) {
      int w = Math.Min(r.R - r.L, info.Work.R - info.Work.L), t = Math.Min(r.B - r.T, info.Work.B - info.Work.T);
      int x = info.Work.L + (info.Work.R - info.Work.L - w) / 2, y = info.Work.T + (info.Work.B - info.Work.T - t) / 2;
      SetWindowPos(h, IntPtr.Zero, x, y, w, t, 0x4 | 0x10 | 0x4000);
      Thread.Sleep(80);
    }
    if (zoomed) ShowWindowAsync(h, 3);
  }

  static bool Bring(IntPtr h, IntPtr monitor) {
    if (IsIconic(h)) { ShowWindowAsync(h, 9); Thread.Sleep(80); }
    MoveTo(h, monitor);
    for (int i = 0; i < 6; i++) {
      // Windows lets the program behind the last input event set the foreground: an empty mouse event that moves nothing.
      var nothing = new INPUT();
      SendInput(1, ref nothing, Marshal.SizeOf(typeof(INPUT)));
      SetForegroundWindow(h);
      Thread.Sleep(50);
      if (GetForegroundWindow() == h) return true;
    }
    return false;
  }

  static void Say(string line) { Console.Out.WriteLine(line); Console.Out.Flush(); }

  public static void Run(string appIdArg, string exeArg, string selfArg, int seconds) {
    appId = appIdArg ?? ""; exe = exeArg ?? ""; self = selfArg ?? "";
    try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) { }
    POINT cursor;
    GetCursorPos(out cursor);
    IntPtr monitor = MonitorFromPoint(cursor, 2);
    var before = new HashSet<IntPtr>(Windows());
    var firstSeen = new Dictionary<IntPtr, int>();
    var tried = new HashSet<IntPtr>();
    IntPtr fronted = IntPtr.Zero;
    Say("ready");
    int start = Environment.TickCount;
    while (Environment.TickCount - start < seconds * 1000) {
      int now = Environment.TickCount - start;
      IntPtr pick = IntPtr.Zero, old = IntPtr.Zero, stranger = IntPtr.Zero;
      foreach (IntPtr h in Windows()) {
        string path, id;
        Owner(h, out path, out id);
        if (Same(path, self)) continue;
        bool ours = Same(id, appId) || Same(path, exe);
        if (before.Contains(h)) { if (ours && old == IntPtr.Zero) old = h; continue; }
        if (tried.Contains(h)) continue;
        if (ours) { pick = h; break; }
        if (!firstSeen.ContainsKey(h)) firstSeen[h] = now;
        // Some shortcuts start a launcher that starts the real app under another name.
        else if (now - firstSeen[h] > 1500 && stranger == IntPtr.Zero) stranger = h;
      }
      if (fronted == IntPtr.Zero) {
        if (pick == IntPtr.Zero) pick = stranger;
        // No new window: an app that keeps to one window shows the one it has.
        if (pick == IntPtr.Zero && now > 2000 && firstSeen.Count == 0) pick = old;
      } else if (pick != IntPtr.Zero && IsWindow(fronted) && GetForegroundWindow() != fronted) {
        // The user has moved on to another window: leave them there.
        return;
      }
      if (pick != IntPtr.Zero) {
        tried.Add(pick);
        bool ok = Bring(pick, monitor);
        if (fronted == IntPtr.Zero) Say(ok ? "front" : "behind");
        fronted = pick;
      }
      Thread.Sleep(100);
    }
    if (fronted == IntPtr.Zero) Say("none");
  }
}
`;

// Constant text: what to look for comes in through the environment, never spliced into the script.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
${CSHARP}
'@
$exe = ''
if ($env:TOTUM_FRONT_LNK) { try { $exe = (New-Object -ComObject WScript.Shell).CreateShortcut($env:TOTUM_FRONT_LNK).TargetPath } catch { } }
[TotumFront]::Run($env:TOTUM_FRONT_APPID, $exe, $env:TOTUM_FRONT_SELF, ${WATCH_SECONDS})
`;

/** The part of a child process this uses. */
export interface FrontProcess {
  stdout: { on(event: "data", listener: (chunk: unknown) => void): unknown } | null;
  on(event: "exit" | "error", listener: () => void): unknown;
  kill(): unknown;
}

export function spawnFrontHelper(target: FrontTarget): FrontProcess {
  const dir = windowsDir();
  if (!dir) throw new Error("SystemRoot is not set to an absolute path");
  const env = {
    ...childEnv(),
    TOTUM_FRONT_APPID: target.kind === "packaged" ? target.appId : "",
    TOTUM_FRONT_LNK: target.kind === "lnk" ? target.path : "",
    // Totum's own windows are never the app.
    TOTUM_FRONT_SELF: process.execPath,
  };
  // Base64 because the script is far longer than quoting survives.
  const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
  return spawn(powerShellExe(dir), ["-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
    cwd: system32(dir),
    env,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
}

/** How it went: on top, still behind another window, or no window seen in time (or no helper). */
export type FrontOutcome = "front" | "behind" | "none";

/** `launch` says whether it launched; it does its own last checks, as nothing waits after it. */
export type FrontLauncher = (target: FrontTarget, launch: () => Promise<boolean>, signal: StopSignal) => Promise<FrontOutcome>;

/**
 * Launches through `launch` and brings the app forward. Calls `launch` exactly
 * once, whatever happens to the helper; a stopped task ends the wait for it early.
 */
export function frontLauncher(start: (target: FrontTarget) => FrontProcess = spawnFrontHelper): FrontLauncher {
  let last: FrontProcess | undefined;
  return async (target, launch, signal) => {
    // An earlier launch's helper must not mistake this app's window for its own.
    last?.kill();
    last = undefined;

    let helper: FrontProcess;
    try {
      helper = start(target);
    } catch {
      await launch();
      return "none";
    }
    last = helper;

    let onReady = () => {};
    let onOutcome = (_: FrontOutcome) => {};
    const ready = new Promise<void>((resolve) => (onReady = resolve));
    const outcome = new Promise<FrontOutcome>((resolve) => (onOutcome = resolve));
    let rest = "";
    helper.stdout?.on("data", (chunk) => {
      const lines = (rest + String(chunk)).split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines.map((l) => l.trim())) {
        if (line === "ready") onReady();
        if (line === "front" || line === "behind" || line === "none") onOutcome(line);
      }
    });
    const gone = () => {
      if (last === helper) last = undefined;
      onReady();
      onOutcome("none");
    };
    helper.on("exit", gone);
    helper.on("error", gone);

    signal.addEventListener("abort", onReady);
    if (!signal.aborted) await within(READY_MS, ready, undefined);
    if (!(await launch())) {
      helper.kill();
      return "none";
    }
    return within(FRONT_MS, outcome, "none");
  };
}

async function within<T>(ms: number, promise: Promise<T>, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => (timer = setTimeout(() => resolve(late), ms)));
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
