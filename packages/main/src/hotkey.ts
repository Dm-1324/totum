// The global shortcut that opens the island. TOTUM_HOTKEY overrides it, as an
// Electron accelerator ("Control+Alt+K").
export const DEFAULT_HOTKEY = "Control+Shift+Space";

export interface HotkeyStatus {
  hotkey: string;
  /** False when another program holds it, or it isn't a valid shortcut. */
  registered: boolean;
}

export function registerHotkey(
  register: (accelerator: string) => boolean,
  env: Record<string, string | undefined>,
): HotkeyStatus {
  const hotkey = env["TOTUM_HOTKEY"]?.trim().slice(0, 64) || DEFAULT_HOTKEY;
  try {
    return { hotkey, registered: register(hotkey) };
  } catch {
    // Electron throws on a string it can't read as a shortcut.
    return { hotkey, registered: false };
  }
}
