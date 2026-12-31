// C# shared by the window helpers (front.ts, close-app.ts): which program, and which
// packaged app, a window belongs to. Needs System, System.Text and System.Runtime.InteropServices.
export const OWNER_CSHARP = String.raw`
public static class TotumOwner {
  [StructLayout(LayoutKind.Sequential)] struct PROPERTYKEY { public Guid Id; public int Pid; }
  [StructLayout(LayoutKind.Sequential)] struct PROPVARIANT { public short Type; public short R1, R2, R3; public IntPtr P1, P2; }
  [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out int count);
    [PreserveSig] int GetAt(int index, out PROPERTYKEY key);
    [PreserveSig] int GetValue(ref PROPERTYKEY key, out PROPVARIANT value);
  }
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int access, bool inherit, int pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder name, ref int size);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr p, ref int size, StringBuilder id);
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr h, ref Guid iid, out IPropertyStore store);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref PROPVARIANT value);

  public static void Of(IntPtr h, out string path, out string id) {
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
}
`;
