import { describe, expect, it, vi } from "vitest";
import { erase } from "../engine.js";
import { allowAlways, allowSession, approve, call, deny, makeEngine, scriptedUser, settle } from "../engine.fixture.js";
import {
  type AppEntry,
  AppIndex,
  type AppSource,
  appOpen,
  INDEX_TTL_MS,
  parseStartApps,
  readLnkHints,
  riskOf,
  type Shortcut,
  windowsAppSource,
} from "./app-open.js";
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
    launch: async (entry) => (launched.push(entry), "launched"),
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
  logged: { name: "notepad", app: "Notepad" },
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
    expect(user.asks[0]).toMatchObject({ kind: "grant", target: "Visual Studio Code", scope: { kind: "app", app: vsCode && "path" in vsCode ? vsCode.path : "?" } });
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
    expect(s.launched).toEqual([]);
  });

  it("never launches on a grant asked before the index was built; the next call works", async () => {
    const source = fakeSource();
    const index = new AppIndex(source.source); // not built yet
    const f = makeEngine({ capabilities: () => [erase(appOpen(index, source.source))] });
    const user = scriptedUser([allowSession, allowSession]);
    const first = await f.engine.call(call("app.open", { name: "notepad" }), user.ask);
    // A name-only key: a grant on it can never cover a real shortcut path or app id.
    expect(user.asks[0]).toMatchObject({ scope: { kind: "app", app: "name:notepad" } });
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
      launch: async (entry) => (launched.push(entry), "launched"),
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

const plain = { runsAsAdmin: false, shellTarget: false };

describe("windowsAppSource.launch", () => {
  it.each([
    ["stopped", { ...plain }, true],
    ["changed", { ...plain, shellTarget: true }, false],
  ] as const)("runs nothing when it was %s while the helper got ready", async (outcome, hints, abort) => {
    const stop = new AbortController();
    const run = vi.fn(async () => ({ ok: true, stdout: "", stderr: "" }));
    const source = windowsAppSource(
      undefined,
      async (_target, launch) => {
        if (abort) stop.abort();
        expect(await launch()).toBe(false);
        return "none";
      },
      run,
      async () => hints,
    );
    expect(await source.launch({ name: "Paint 3D", kind: "lnk", path: "C:/x/Paint 3D.lnk" }, stop.signal)).toBe(outcome);
    expect(run).not.toHaveBeenCalled();
  });

  it.each([["stopped", "stopped"], ["changed", "changed_since_asked"], ["failed", "launch_failed"]] as const)("reports %s as %s", async (outcome, code) => {
    const fake = fakeSource();
    const s = await setup({ ...fake, source: { ...fake.source, launch: async () => outcome } });
    expect(await s.open("notepad")).toMatchObject({ ok: false, code });
  });

  it("launches every entry, a repeat too, through the bring-to-front step", async () => {
    const targets: unknown[] = [];
    const ran: string[][] = [];
    const source = windowsAppSource(
      undefined,
      async (target, launch) => (targets.push(target), await launch(), "front"),
      async (_program, args) => (ran.push([...args]), { ok: false, stdout: "", stderr: "" }), // explorer exits 1 on success
      async () => plain,
    );
    const notepad: AppEntry = { name: "Notepad", kind: "packaged", appId: NOTEPAD_ID };
    const chrome: AppEntry = { name: "Google Chrome", kind: "lnk", path: "C:\\x\\Google Chrome.lnk" };
    for (const entry of [notepad, notepad, chrome]) expect(await source.launch(entry, new AbortController().signal)).toBe("launched");
    expect(targets).toEqual([notepad, notepad, chrome]);
    expect(ran).toEqual([[`shell:AppsFolder\\${NOTEPAD_ID}`], [`shell:AppsFolder\\${NOTEPAD_ID}`], ["C:\\x\\Google Chrome.lnk"]]);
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
      launch: async () => "launched",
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

describe("app.open: risky entries ask every time (ADR 0009)", () => {
  const risky: Shortcut[] = [
    { name: "Uninstall Visual Studio Code", path: "C:/x/Uninstall Code.lnk" },
    { name: "Python 3.12 Setup", path: "C:/x/setup.lnk" },
    { name: "Command Prompt", path: "C:/x/Command Prompt.lnk" },
    { name: "Windows PowerShell", path: "C:/x/Windows PowerShell.lnk" },
    { name: "Git Bash", path: "C:/x/Git Bash.lnk" },
    { name: "Registry Editor", path: "C:/x/Registry Editor.lnk" },
    { name: "Tools", path: "C:/x/Tools.lnk", hints: { runsAsAdmin: true, shellTarget: false } },
    { name: "Helper", path: "C:/x/Helper.lnk", hints: { runsAsAdmin: false, shellTarget: true } },
  ];
  const packaged = [
    { name: "Terminal", appId: "Microsoft.WindowsTerminal_8wekyb3d8bbwe!App" },
    { name: "Ubuntu", appId: "CanonicalGroupLimited.Ubuntu_79rhkp1fndgsc!ubuntu" },
    { name: "Notepad", appId: NOTEPAD_ID },
  ];

  async function world() {
    const s = fakeSource(risky, packaged);
    const index = new AppIndex(s.source);
    await index.refresh();
    const f = makeEngine({ capabilities: () => [erase(appOpen(index, s.source))] });
    return { ...s, f, index };
  }

  it.each(["uninstall visual studio code", "python 3.12 setup", "command prompt", "windows powershell", "git bash", "registry editor", "tools", "helper", "terminal", "ubuntu"])(
    "%s needs approval even with an always grant; rejecting launches nothing",
    async (name) => {
      const w = await world();
      const user = scriptedUser([allowSession, deny]);
      expect(await w.f.engine.call(call("app.open", { name }), user.ask)).toMatchObject({ ok: false, code: "rejected" });
      expect(user.asks.map((a) => [a.kind, a.tier])).toEqual([
        ["grant", 2],
        ["approval", 2],
      ]);
      expect(user.asks[0]).toMatchObject({ lifetimes: ["session"] }); // never "always" for tier 2
      expect(w.launched).toEqual([]);

      const again = scriptedUser([approve]);
      expect(await w.f.engine.call(call("app.open", { name }), again.ask)).toMatchObject({ ok: true });
      expect(again.asks).toEqual([expect.objectContaining({ kind: "approval" })]);
      expect(w.f.audit.list()[0]).toMatchObject({ tier: 2, outcome: "ok", approver: "user" });
    },
  );

  it("says why in the approval text", async () => {
    const w = await world();
    const user = scriptedUser([allowSession, deny]);
    await w.f.engine.call(call("app.open", { name: "command prompt" }), user.ask);
    expect(user.asks[1]).toMatchObject({ kind: "approval", action: expect.stringMatching(/Asks every time: terminal or shell$/) });
  });

  it("keeps ordinary apps at tier 1: one grant, then no questions", async () => {
    const w = await world();
    const user = scriptedUser([allowAlways]);
    await w.f.engine.call(call("app.open", { name: "notepad" }), user.ask);
    await w.f.engine.call(call("app.open", { name: "notepad" }), user.ask);
    expect(user.asks.map((a) => [a.kind, a.tier])).toEqual([["grant", 1]]);
    expect(w.launched).toHaveLength(2);
  });

  it("logs which app the words picked, not only the words", async () => {
    const w = await world();
    await w.f.engine.call(call("app.open", { name: "notepad your PC is infected" }), scriptedUser([allowAlways]).ask);
    expect(w.launched).toHaveLength(1);
    expect(JSON.parse(w.f.audit.list()[0]!.input)).toEqual({ name: "notepad your PC is infected", app: "Notepad" });
    await w.f.engine.call(call("app.open", { name: "no such thing" }), scriptedUser([allowAlways]).ask);
    expect(JSON.parse(w.f.audit.list()[0]!.input)).toEqual({ name: "no such thing" });
  });

  it("rates names and ids", () => {
    expect(riskOf("Visual Studio Code", undefined, undefined)).toBeUndefined();
    expect(riskOf("Notepad", NOTEPAD_ID, undefined)).toBeUndefined();
    expect(riskOf("Developer Command Prompt for VS 2022", undefined, undefined)).toBe("terminal or shell");
    expect(riskOf("Paint (Admin)", undefined, undefined)).toBe("runs as administrator");
    expect(riskOf("Arch", "Some.WSL.Distro_abc!App", undefined)).toBe("terminal or shell");
    // False positives seen on a real PC: Mail/Calendar's id contains "windowslive"; "Audio Console".
    expect(riskOf("Mail", "microsoft.windowscommunicationsapps_8wekyb3d8bbwe!microsoft.windowslive.mail", undefined)).toBeUndefined();
    expect(riskOf("Realtek Audio Console", "RealtekSemiconductorCorp.RealtekAudioControl_dt26b99r8h8gj!App", undefined)).toBeUndefined();
    expect(riskOf("Helper", undefined, { runsAsAdmin: false, shellTarget: true })).toBe("starts a shell, script host or the registry editor");
  });
});

describe("readLnkHints", () => {
  function lnk(flags: number, text = "") {
    const body = Buffer.concat([Buffer.alloc(0x4c), Buffer.from(text, "utf16le")]);
    body.writeUInt32LE(0x4c, 0);
    body.writeUInt32LE(flags, 0x14);
    return new Uint8Array(body);
  }

  it("reads the run-as-administrator flag", () => {
    expect(readLnkHints(lnk(0x2000))).toEqual({ runsAsAdmin: true, shellTarget: false });
    expect(readLnkHints(lnk(0x0001))).toEqual({ runsAsAdmin: false, shellTarget: false });
  });

  it("finds a shell named in the target or arguments, as UTF-16 or ANSI text", () => {
    expect(readLnkHints(lnk(0, "C:/Windows/System32/cmd.exe /k evil")).shellTarget).toBe(true);
    // UTF-16 text that starts at an odd byte offset.
    const odd = Buffer.concat([Buffer.from(lnk(0)), Buffer.from([0x20]), Buffer.from(" powershell.exe -c x", "utf16le")]);
    expect(readLnkHints(new Uint8Array(odd)).shellTarget).toBe(true);
    const ansi = Buffer.concat([Buffer.from(lnk(0)), Buffer.from("C:/Windows/regedit.exe", "latin1")]);
    expect(readLnkHints(new Uint8Array(ansi)).shellTarget).toBe(true);
    expect(readLnkHints(lnk(0, "C:/Program Files/App/app.exe")).shellTarget).toBe(false);
  });

  it.each([
    "C:/Tools/reset.bat",
    "C:/Tools/x.cmd",
    'C:/Tools/run.ps1 "arg"',
    "C:/Tools/x.vbs",
    "C:/Tools/x.js",
    "C:/Tools/x.hta",
    "C:/Downloads/setup.msi",
    "C:/Tools/fix.reg",
    "C:/Windows/System32/msiexec.exe /x {1234}",
    "C:/Windows/System32/rundll32.exe shell32.dll,Control_RunDLL",
    "C:/Windows/System32/regsvr32.exe x.dll",
    "C:/Windows/System32/conhost.exe cmd",
    "C:/Windows/System32/schtasks.exe /run",
    "C:/Windows/System32/forfiles.exe /c x",
    "C:/Program Files/App/unins000.exe",
    "C:/Windows/System32/WindowsPowerShell/v1.0/powershell_ise.exe",
  ])("rates a shortcut to %s as risky", (target) => {
    expect(readLnkHints(lnk(0, target)).shellTarget).toBe(true);
  });

  it("finds them in StringData layout: length-prefixed, no terminator, next field right after", () => {
    // MS-SHLLINK StringData: uint16 character count, then UTF-16 text, then the next string.
    const field = (text: string) => {
      const count = Buffer.alloc(2);
      count.writeUInt16LE(text.length);
      return Buffer.concat([count, Buffer.from(text, "utf16le")]);
    };
    const shortcut = (...strings: string[]) => {
      const header = Buffer.from(lnk(0));
      // ExtraData block after the strings: a size and signature that aren't text.
      return new Uint8Array(Buffer.concat([header, ...strings.map(field), Buffer.from([0x60, 0, 0, 0, 0x02, 0, 0, 0xa0])]));
    };
    // Arguments ending in a script, followed by ICON_LOCATION.
    expect(readLnkHints(shortcut("C:/Tools", "/c C:/Tools/reset.bat", "C:/Tools/icon.ico")).shellTarget).toBe(true);
    // A program whose 'A'-sized (0x41) count sits right before its name.
    expect(readLnkHints(shortcut("x".repeat(0x30), "cmd.exe" + " ".repeat(0x41 - 7))).shellTarget).toBe(true);
    // A script as the last string, followed directly by the ExtraData block.
    expect(readLnkHints(shortcut("C:/Tools/run.ps1")).shellTarget).toBe(true);
    expect(readLnkHints(shortcut("C:/Program Files/App", "--profile 1", "C:/Program Files/App/app.ico")).shellTarget).toBe(false);
  });

  it("doesn't flag ordinary apps whose names contain a script extension", () => {
    expect(readLnkHints(lnk(0, "Node.js C:/Program Files/nodejs/node.exe")).shellTarget).toBe(false);
  });

  it("rates Remove and Repair shortcuts as installers", () => {
    expect(riskOf("Remove Foo", undefined, undefined)).toBe("installer or uninstaller");
    expect(riskOf("Repair Office", undefined, undefined)).toBe("installer or uninstaller");
  });

  it("treats a file that isn't a shortcut as risky", () => {
    expect(readLnkHints(new Uint8Array(10))).toEqual({ runsAsAdmin: true, shellTarget: true });
  });
});
