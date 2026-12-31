import type { StopSignal } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, approve, call, makeEngine, scriptedUser } from "../engine.fixture.js";
import type { CloseOutcome, CloseTarget } from "../os/close-app.js";
import { appClose } from "./app-close.js";
import { AppIndex, type AppSource } from "./app-open.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const NOTEPAD_ID = "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App";
const lnk = (name: string) => ({ name, path: `C:\\Start\\${name}.lnk` });

const source: AppSource = {
  shortcuts: async () => ["Brave", "Word 2016", "Word Viewer", "Command Prompt", "File Explorer", "Totum"].map(lnk),
  packaged: async () => [{ name: "Notepad", appId: NOTEPAD_ID }],
  launch: async () => "failed",
};
const index = new AppIndex(source);
await index.refresh();

function fakeCloser(outcome: CloseOutcome = "closed") {
  const asked: Array<{ target: CloseTarget; signal: StopSignal }> = [];
  return { asked, close: async (target: CloseTarget, signal: StopSignal) => (asked.push({ target, signal }), outcome) };
}

const shared = fakeCloser();
requiredCapabilityTests({
  id: "app.close",
  tier: 1,
  input: { name: "notepad" },
  logged: { name: "notepad", app: "Notepad" },
  scope: { kind: "app", app: NOTEPAD_ID },
  make: () => [erase(appClose(index, shared.close))],
  undoable: false, // opening it again wouldn't bring back what was in it
  effects: () => shared.asked.length,
});

async function run(name: string, outcome?: CloseOutcome, answer = allowSession) {
  const closer = fakeCloser(outcome);
  const f = makeEngine({ capabilities: () => [erase(appClose(index, closer.close))] });
  const user = scriptedUser([answer]);
  return { result: await f.engine.call(call("app.close", { name }), user.ask), asks: user.asks, asked: closer.asked };
}

describe("app.close", () => {
  it("asks first, naming the app, then asks exactly that app's windows", async () => {
    const { result, asks, asked } = await run("brave");
    expect(asks).toMatchObject([{ kind: "grant", tier: 1, target: "Brave", scope: { kind: "app", app: "C:\\Start\\Brave.lnk" } }]);
    expect(asked.map((a) => a.target)).toEqual([expect.objectContaining({ kind: "lnk", name: "Brave", path: "C:\\Start\\Brave.lnk" })]);
    expect(result).toMatchObject({ ok: true, output: { closed: "brave" }, untrusted: false });
  });

  it.each([
    ["open", "still_open"],
    ["none", "app_not_running"],
    ["system", "system_app"],
    ["self", "own_app"],
    ["blocked", "close_blocked"],
    ["stopped", "stopped"],
    ["failed", "close_failed"],
  ] as const)("when the windows say %s, it says %s and never that it closed", async (outcome, code) => {
    expect((await run("notepad", outcome)).result).toMatchObject({ ok: false, code, hint: expect.any(String), untrusted: false });
  });

  it.each([
    ["totum", "own_app"],
    ["Totum.exe", "own_app"],
    ["file explorer", "system_app"],
    ["explorer.exe", "system_app"],
    ["taskbar", "system_app"],
  ])("refuses %s without asking the user", async (name, code) => {
    const { result, asks, asked } = await run(name);
    expect(result).toMatchObject({ ok: false, code });
    expect(asks).toEqual([]);
    expect(asked).toEqual([]);
  });

  it("closes only what the Start menu lists: no process names, no paths", async () => {
    for (const name of ["svchost", "winlogon.exe", "C:\\Windows\\System32\\lsass.exe"]) {
      const { result, asked } = await run(name);
      expect(result).toMatchObject({ ok: false, code: "app_not_found" });
      expect(asked).toEqual([]);
    }
  });

  it("asks which one when several match, and closes nothing", async () => {
    const { result, asked } = await run("word");
    expect(result).toMatchObject({ ok: false, code: "app_ambiguous", untrusted: true });
    expect(asked).toEqual([]);
  });

  it("a terminal needs approval every time: closing it ends what runs in it", async () => {
    const { result, asks } = await run("command prompt", "closed", approve);
    expect(asks[0]).toMatchObject({ kind: "approval", tier: 2 });
    expect(result).toMatchObject({ ok: true });
  });
});
