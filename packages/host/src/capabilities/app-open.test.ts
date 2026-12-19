import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, call, makeEngine, scriptedUser, settle } from "../engine.fixture.js";
import { type AppEntry, AppIndex, type AppSource, appOpen, INDEX_TTL_MS, parseStartApps } from "./app-open.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const NOTEPAD_ID = "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App";

function fakeSource(
  shortcuts = [
    { name: "Google Chrome", path: "C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\Google Chrome.lnk" },
    { name: "Visual Studio Code", path: "C:\\Users\\u\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Visual Studio Code.lnk" },
    { name: "Uninstall Visual Studio Code", path: "C:\\x\\Uninstall.lnk" },
    { name: "Paint 3D", path: "C:\\x\\Paint 3D.lnk" },
  ],
  packaged = [
    { name: "Notepad", appId: NOTEPAD_ID },
    { name: "Paint", appId: "Microsoft.Paint_8wekyb3d8bbwe!App" },
    { name: "Google Chrome", appId: "Chrome" }, // a .lnk app: not a packaged id, and the .lnk already wins
    { name: "Evil", appId: "C:\\evil.exe" },
  ],
) {
  const launched: AppEntry[] = [];
  let builds = 0;
  const source: AppSource = {
    shortcuts: async () => (builds++, shortcuts),
    packaged: async () => packaged,
    launch: async (entry) => (launched.push(entry), true),
  };
  return { source, launched, builds: () => builds };
}

const shared = fakeSource();
const prebuilt = new AppIndex(shared.source);
await prebuilt.refresh();

requiredCapabilityTests({
  id: "app.open",
  tier: 1,
  input: { name: "notepad" },
  // The grant names the exact target that will open.
  scope: { kind: "app", app: NOTEPAD_ID },
  make: () => [erase(appOpen(prebuilt, shared.source))],
  undoable: false, // undo refuses honestly (ADR 0008)
  effects: () => shared.launched.length,
});

async function setup(source = fakeSource()) {
  const index = new AppIndex(source.source);
  await index.refresh();
  const f = makeEngine({ capabilities: () => [erase(appOpen(index, source.source))] });
  const open = (name: string) => f.engine.call(call("app.open", { name }), scriptedUser([allowSession]).ask);
  return { ...source, index, f, open };
}

describe("app.open", () => {
  it("opens Windows 11 Notepad, a packaged app with no .lnk, by its app id", async () => {
    const s = await setup();
    expect(await s.open("notepad")).toMatchObject({ ok: true, output: { opened: "notepad" }, untrusted: false });
    expect(s.launched).toEqual([{ name: "Notepad", kind: "packaged", appId: NOTEPAD_ID }]);
  });

  it("opens a .lnk app and prefers the .lnk over a same-named packaged entry", async () => {
    const s = await setup();
    await s.open("chrome");
    expect(s.launched).toEqual([expect.objectContaining({ name: "Google Chrome", kind: "lnk" })]);
  });

  it("grants and describes the app that will open", async () => {
    const s = await setup();
    const user = scriptedUser([allowSession]);
    await s.f.engine.call(call("app.open", { name: "vs code" }), user.ask);
    const vsCode = s.index.entries.find((e) => e.name === "Visual Studio Code");
    expect(user.asks[0]).toMatchObject({ kind: "grant", scope: { kind: "app", app: vsCode && "path" in vsCode ? vsCode.path : "?" } });
    const capability = appOpen(s.index, s.source);
    expect(capability.describe({ name: "Notepad" })).toBe(`Open "Notepad" from your Start menu (installed app ${NOTEPAD_ID})`);
    expect(s.index.match("vscode")).toEqual([]); // initials need the space: "vs code"
    expect(s.index.match("visual studio").map((e) => e.name)).toEqual(["Visual Studio Code"]);
  });

  it("keeps names that differ only in symbols apart, and prefers the exact one", async () => {
    const s = await setup(fakeSource([{ name: "Notepad++", path: "C:\npp.lnk" }], [{ name: "Notepad", appId: NOTEPAD_ID }]));
    expect(s.index.entries.map((e) => e.name).sort()).toEqual(["Notepad", "Notepad++"]);
    await s.open("notepad");
    await s.open("Notepad++");
    expect(s.launched.map((e) => e.name)).toEqual(["Notepad", "Notepad++"]);
  });

  it("prefers an exact name over a longer one", async () => {
    const s = await setup();
    await s.open("paint");
    expect(s.launched).toEqual([expect.objectContaining({ name: "Paint", kind: "packaged" })]);
  });

  it("asks which one when several match equally, and opens nothing", async () => {
    const s = await setup(
      fakeSource([
        { name: "Word 2016", path: "C:\\a.lnk" },
        { name: "Word Viewer", path: "C:\\b.lnk" },
      ], []),
    );
    expect(await s.open("word")).toMatchObject({
      ok: false,
      code: "app_ambiguous",
      message: expect.stringContaining("Word 2016, Word Viewer"),
      hint: expect.stringMatching(/which one/),
      untrusted: true, // Start-menu names are outside text
    });
    expect(s.launched).toEqual([]);
  });

  it("says when no app matches, and never launches a path the model gives", async () => {
    const s = await setup();
    expect(await s.open("C:\\Windows\\System32\\cmd.exe")).toMatchObject({ ok: false, code: "app_not_found" });
    expect(await s.open("evil")).toMatchObject({ ok: false, code: "app_not_found" }); // its id isn't a packaged id
    expect(await s.open("uninstall visual studio code")).toMatchObject({ ok: true, output: { opened: "uninstall visual studio code" } });
    expect(s.launched.map((e) => e.name)).toEqual(["Visual Studio Code"]);
  });

  it("never launches on a grant asked before the index was built; the next call works", async () => {
    const source = fakeSource();
    const index = new AppIndex(source.source); // not built yet
    const f = makeEngine({ capabilities: () => [erase(appOpen(index, source.source))] });
    const user = scriptedUser([allowSession, allowSession]);
    const first = await f.engine.call(call("app.open", { name: "notepad" }), user.ask);
    expect(user.asks[0]).toMatchObject({ scope: { kind: "app", app: "notepad" } });
    expect(first).toMatchObject({ ok: false, code: "app_index_loading", hint: expect.stringMatching(/again/) });
    expect(source.launched).toEqual([]);
    await settle(); // the refresh run started finishes
    expect(await f.engine.call(call("app.open", { name: "notepad" }), user.ask)).toMatchObject({ ok: true });
    expect(source.launched).toHaveLength(1);
  });

  it("refuses when the name means a different app by the time the user answers", async () => {
    let now = 0;
    let shortcuts = [{ name: "Word 2016", path: "C:\a.lnk" }];
    const launched: AppEntry[] = [];
    const source: AppSource = {
      shortcuts: async () => shortcuts,
      packaged: async () => [],
      launch: async (entry) => (launched.push(entry), true),
    };
    const index = new AppIndex(source, () => now);
    await index.refresh();
    const f = makeEngine({ capabilities: () => [erase(appOpen(index, source))] });
    const user = scriptedUser(); // answers by hand
    const result = f.engine.call(call("app.open", { name: "word" }), user.ask);
    await settle();
    expect(user.pending[0]!.ask).toMatchObject({ kind: "grant", scope: { kind: "app", app: shortcuts[0]!.path } });
    // While the question is open, the Start menu changes and the index is rebuilt.
    shortcuts = [{ name: "Word 2016", path: "C:\a.lnk" }, { name: "Word Viewer", path: "C:\b.lnk" }];
    now = INDEX_TTL_MS;
    await index.refresh();
    user.pending[0]!.answer(allowSession);
    expect(await result).toMatchObject({ ok: false, code: "changed_since_asked" });
    expect(launched).toEqual([]);
  });

  it("has no undo token, so the log shows it as not undoable", async () => {
    const s = await setup();
    await s.open("notepad");
    const [entry] = s.f.audit.list();
    expect(entry!.undoable).toBe(false);
    expect(await s.f.engine.undo(entry!.id)).toMatchObject({ ok: false, code: "not_undoable" });
  });

  it("refuses an empty or overlong name before anything runs", async () => {
    const s = await setup();
    expect(await s.open("   ")).toMatchObject({ ok: false, code: "invalid_input" });
    expect(await s.open("x".repeat(81))).toMatchObject({ ok: false, code: "invalid_input" });
    expect(s.launched).toEqual([]);
  });
});

describe("AppIndex", () => {
  it("reuses a built index until it is stale", async () => {
    let now = 0;
    const source = fakeSource();
    const index = new AppIndex(source.source, () => now);
    await index.refresh();
    await index.refresh();
    expect(source.builds()).toBe(1);
    now = INDEX_TTL_MS;
    await index.refresh();
    expect(source.builds()).toBe(2);
  });

  it("survives a failing source", async () => {
    const index = new AppIndex({
      shortcuts: () => Promise.reject(new Error("no folder")),
      packaged: async () => [{ name: "Notepad", appId: NOTEPAD_ID }],
      launch: async () => true,
    });
    await index.refresh();
    expect(index.entries.map((e) => e.name)).toEqual(["Notepad"]);
  });
});

describe("parseStartApps", () => {
  it("reads one object or an array", () => {
    expect(parseStartApps(`{"Name":"Notepad","AppID":"${NOTEPAD_ID}"}`)).toEqual([{ name: "Notepad", appId: NOTEPAD_ID }]);
    expect(parseStartApps(`[{"Name":"A","AppID":"a"},{"Name":5}]`)).toEqual([{ name: "A", appId: "a" }]);
    expect(parseStartApps("")).toEqual([]);
  });
});
