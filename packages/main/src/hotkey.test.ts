import { describe, expect, it, vi } from "vitest";
import { DEFAULT_HOTKEY, registerHotkey } from "./hotkey.js";

describe("registerHotkey", () => {
  it("registers Ctrl+Shift+Space unless TOTUM_HOTKEY says otherwise", () => {
    const register = vi.fn(() => true);
    expect(registerHotkey(register, {})).toEqual({ hotkey: "Control+Shift+Space", registered: true });
    expect(registerHotkey(register, { TOTUM_HOTKEY: "  " }).hotkey).toBe(DEFAULT_HOTKEY);
    expect(registerHotkey(register, { TOTUM_HOTKEY: " Control+Alt+K " }).hotkey).toBe("Control+Alt+K");
    expect(register).toHaveBeenLastCalledWith("Control+Alt+K");
  });

  it("reports a taken or unreadable shortcut instead of failing", () => {
    expect(registerHotkey(() => false, {}).registered).toBe(false);
    expect(
      registerHotkey(() => {
        throw new TypeError("bad accelerator");
      }, {}).registered,
    ).toBe(false);
  });
});
