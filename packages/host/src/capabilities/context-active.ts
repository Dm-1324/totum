// context.active (tier 0): the app and window title the user is in, read only
// when asked. Any app or web page writes its own title, so it is untrusted.
import { type Capability, type ContextActiveInput, type ContextActiveOutput, contextActiveSpec, type Result, type Scope } from "@totum/shared";
import type { ActiveWindowReader } from "../os/active-window.js";

export const ACTIVE_WINDOW_SCOPE: Scope = { kind: "app", app: "windows-active-window" };

export function contextActive(read: ActiveWindowReader): Capability<ContextActiveInput, ContextActiveOutput> {
  return {
    ...contextActiveSpec,
    scopeOf: () => ACTIVE_WINDOW_SCOPE,
    describe: () => "Read the name and window title of the app you are in and send them to the model",
    async run(): Promise<Result<ContextActiveOutput>> {
      const window = await read();
      if (window === undefined) {
        return { ok: false, code: "window_unreadable", message: "Windows couldn't say which window is active.", hint: "Tell the user.", untrusted: false };
      }
      if (window === null) {
        return { ok: false, code: "no_window", message: "No app window is open.", hint: "Tell the user.", untrusted: false };
      }
      return { ok: true, untrusted: true, output: window };
    },
  };
}
