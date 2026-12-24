import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, call, deny, makeEngine, scriptedUser } from "../engine.fixture.js";
import { type FileOpener, windowsFileOpener } from "../os/open-file.js";
import { sandbox } from "../user-folders.fixture.js";
import { filesOpen } from "./files-open.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const s = sandbox();
s.write("Downloads/plan, final.pdf");
const opened: string[] = [];
const opener: FileOpener = async (path, still, signal) => (signal.aborted ? "stopped" : still() ? (opened.push(path), "opened") : "changed");

requiredCapabilityTests({
  id: "files.open",
  tier: 1,
  input: { path: "Downloads\\plan, final.pdf" },
  scope: { kind: "folder", path: s.downloads.toLowerCase() },
  make: () => [erase(filesOpen(s.folders, opener))],
  fs: s.fs,
  undoable: false,
  effects: () => opened.length,
});

const engine = (open = opener) => makeEngine({ capabilities: () => [erase(filesOpen(s.folders, open))], fs: s.fs });

describe("files.open", () => {
  it("names the file and shows its full path", async () => {
    const user = scriptedUser([deny]);
    await engine().engine.call(call("files.open", { path: "Downloads\\plan, final.pdf" }, { shapedByUntrusted: true }), user.ask);
    expect(user.asks[0]).toMatchObject({ target: "plan, final.pdf", action: `Open ${s.downloads}\\plan, final.pdf in its usual app` });
  });

  it.each([
    ..."exe bat cmd ps1 com scr msi vbs js jse wsf hta lnk url html htm svg xhtml reg jar docm xlsm pptm iso zip chm library-ms".split(" ").map((t) => `a.${t}`),
    "report.pdf.exe",
    "report\u202Efdp.exe",
    "noextension",
  ])("refuses %s before asking anything", async (name) => {
    s.write(`Downloads/${name}`);
    const before = opened.length;
    const f = engine();
    const user = scriptedUser([]);
    expect(await f.engine.call(call("files.open", { path: `Downloads\\${name}` }), user.ask)).toMatchObject({ ok: false, code: "type_not_opened" });
    expect(user.asks).toEqual([]);
    expect(opened).toHaveLength(before);
    expect(f.audit.list()[0]).toMatchObject({ outcome: "type_not_opened", approver: "none" });
  });

  it.each(["Downloads", "Downloads\\gone.pdf", "C:\\Windows\\win.ini", "Downloads\\..\\x.pdf"])("says %s isn't a file it can open", async (path) => {
    const user = scriptedUser([]);
    expect(await engine().engine.call(call("files.open", { path }), user.ask)).toMatchObject({ ok: false, code: "file_not_found" });
    expect(user.asks).toEqual([]);
  });

  it.each([
    ["failed", "launch_failed"],
    ["changed", "changed_since_asked"],
  ] as const)("reports %s as %s", async (outcome, code) => {
    const f = engine(async () => outcome);
    expect(await f.engine.call(call("files.open", { path: "Downloads\\plan, final.pdf" }), scriptedUser([allowSession]).ask)).toMatchObject({ ok: false, code });
  });
});

describe("windowsFileOpener", () => {
  const signal = { aborted: false, addEventListener: () => {} };
  const setup = () => {
    const runs: Array<{ args: string; input: string }> = [];
    const open = windowsFileOpener(
      async (_target, launch) => ((await launch()) ? "front" : "none"),
      async (_program, args, _timeout, input) => (runs.push({ args: args.join(" "), input: input ?? "" }), { ok: true, stdout: "", stderr: "" }),
    );
    return { runs, open };
  };

  it("sends the path on stdin, never on the command line", async () => {
    const { runs, open } = setup();
    expect(await open("C:\\D\\a, $(calc).pdf", () => true, signal)).toBe("opened");
    expect(runs[0]!.args).not.toContain("calc");
    expect(Buffer.from(runs[0]!.input, "base64").toString()).toBe("C:\\D\\a, $(calc).pdf");
  });

  it("opens nothing if the file changed or the task stopped while getting ready", async () => {
    const { runs, open } = setup();
    expect(await open("C:\\D\\a.pdf", () => false, signal)).toBe("changed");
    expect(await open("C:\\D\\a.pdf", () => true, { ...signal, aborted: true })).toBe("stopped");
    expect(runs).toEqual([]);
  });
});
