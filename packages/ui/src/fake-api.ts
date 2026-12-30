// Test helper: a window.totum with harmless defaults; override what a test needs
// (pass vi.fn() spies from the test itself).
import type { TotumApi } from "@totum/shared";

export function fakeApi(overrides: Partial<TotumApi> = {}): TotumApi {
  return {
    sendMessage: async () => ({ ok: true, text: "" }),
    resetConversation: async () => ({ ok: true }),
    onPermissionAsk: () => () => {},
    onPermissionClosed: () => () => {},
    answerPermission: async () => ({ ok: true }),
    listAudit: async () => ({ ok: true, entries: [] }),
    undo: async () => ({ ok: true, result: { ok: true, output: null, untrusted: false } }),
    listGrants: async () => ({ ok: true, grants: [] }),
    revokeGrant: async () => ({ ok: true }),
    onStep: () => () => {},
    onLook: () => () => {},
    onOpen: () => () => {},
    setIslandSize: async () => ({ ok: true }),
    openLog: async () => ({ ok: true }),
    hotkeyStatus: async () => ({ ok: true, hotkey: "Control+Shift+Space", registered: true }),
    stopTask: async () => ({ ok: true }),
    askShown: async () => ({ ok: true }),
    getSpeakReplies: async () => ({ ok: true, on: false }),
    setSpeakReplies: async (on) => ({ ok: true, on }),
    stopSpeech: async () => ({ ok: true }),
    onSpeaking: () => () => {},
    getVoice: async () => ({
      ok: true,
      status: { mic: false, muted: false, mode: "idle", reading: false, talkKey: "Right Ctrl", muteKey: "Ctrl + Alt + Shift + M" },
    }),
    onVoice: () => () => {},
    onHeard: () => () => {},
    getModels: async () => ({ ok: true, status: { state: "ready", doneBytes: 1, totalBytes: 1, dir: "D:\\Totum\\models" } }),
    downloadModels: async () => ({ ok: true, status: { state: "downloading", doneBytes: 0, totalBytes: 1, dir: "D:\\Totum\\models" } }),
    cancelModels: async () => ({ ok: true, status: { state: "missing", doneBytes: 0, totalBytes: 1, dir: "D:\\Totum\\models" } }),
    onModels: () => () => {},
    ...overrides,
  };
}

/** Permission events a test can fire by hand, as main would through the preload. */
export function fakeAskEvents() {
  const asks = new Set<(payload: unknown) => void>();
  const closed = new Set<(payload: unknown) => void>();
  const on = (set: Set<(payload: unknown) => void>) => (listener: (payload: unknown) => void) => {
    set.add(listener);
    return () => void set.delete(listener);
  };
  return {
    api: { onPermissionAsk: on(asks), onPermissionClosed: on(closed) } satisfies Partial<TotumApi>,
    ask: (payload: unknown) => asks.forEach((l) => l(payload)),
    close: (payload: unknown) => closed.forEach((l) => l(payload)),
    listeners: () => asks.size + closed.size,
  };
}
