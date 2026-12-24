import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, approve, call, deny, makeEngine, scriptedUser } from "../engine.fixture.js";
import { docxFile, pdfFile } from "../document.fixture.js";
import { sandbox } from "../user-folders.fixture.js";
import { filesRead, MAX_FILE_BYTES } from "./files-read.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const s = sandbox();
s.write("Downloads/notes.txt", "Lantern night is on Friday.");

let ran = 0;
const counted = () => {
  const read = filesRead(s.folders);
  return erase({ ...read, run: (input, ctx) => (ran++, read.run(input, ctx)) });
};
requiredCapabilityTests({
  id: "files.read",
  tier: 0,
  input: { path: "Downloads\\notes.txt" },
  scope: { kind: "folder", path: s.downloads.toLowerCase() },
  make: () => [counted()],
  fs: s.fs,
  effects: () => ran,
});

async function read(path: string) {
  const f = makeEngine({ capabilities: () => [erase(filesRead(s.folders))], fs: s.fs });
  return f.engine.call(call("files.read", { path }), scriptedUser([allowSession]).ask);
}

describe("files.read", () => {
  it("returns the text, marked untrusted, naming the file without the user's folder", async () => {
    expect(await read("downloads/notes.txt")).toEqual({
      ok: true,
      untrusted: true,
      output: { path: "Downloads\\notes.txt", text: "Lantern night is on Friday.", truncated: false },
    });
  });

  it.each([
    ["Downloads/plan.pdf", pdfFile(["Lantern night"])],
    ["Downloads/plan.docx", docxFile("<w:p><w:t>Lantern night</w:t></w:p>")],
  ])("reads %s, untrusted", async (path, content) => {
    s.write(path, content);
    expect(await read(path)).toMatchObject({ ok: true, untrusted: true, output: { text: "Lantern night" } });
  }, 30_000);

  it("says a broken PDF can't be read", async () => {
    s.write("Downloads/broken.pdf", "not a pdf");
    expect(await read("Downloads\\broken.pdf")).toMatchObject({ ok: false, code: "parse_failed", untrusted: false });
  }, 30_000);

  it("asks again for a subfolder, even after Always for the folder above", async () => {
    s.write("Downloads/private/tax.txt", "secret");
    const f = makeEngine({ capabilities: () => [erase(filesRead(s.folders))], fs: s.fs });
    f.grants.add({ capability: "files.read", scope: { kind: "folder", path: s.downloads }, lifetime: "always" });
    const user = scriptedUser([deny]);
    expect((await f.engine.call(call("files.read", { path: "Downloads\\notes.txt" }), user.ask)).ok).toBe(true);
    expect(user.asks).toEqual([]);
    expect(await f.engine.call(call("files.read", { path: "Downloads\\private\\tax.txt" }), user.ask)).toMatchObject({ ok: false, code: "not_granted" });
    expect(user.asks).toHaveLength(1);
  });

  it("names the file in the question", async () => {
    const f = makeEngine({ capabilities: () => [erase(filesRead(s.folders))], fs: s.fs });
    const user = scriptedUser([deny, deny]);
    await f.engine.call(call("files.read", { path: "downloads/notes.txt" }), user.ask);
    await f.engine.call(call("files.read", { path: "downloads/notes.txt" }, { shapedByUntrusted: true }), user.ask);
    expect(user.asks).toMatchObject([{ kind: "grant", target: "notes.txt" }, { kind: "approval", target: "notes.txt" }]);
  });

  it("cuts long text and says so", async () => {
    s.write("Downloads/long.md", "a".repeat(20_000));
    expect(await read("Downloads\\long.md")).toMatchObject({ ok: true, output: { truncated: true, text: "a".repeat(8_000) } });
  });

  it("reads UTF-16 with its mark", async () => {
    s.write("Downloads/wide.csv", Buffer.from("\ufeffनमस्ते,1", "utf16le"));
    expect(await read("Downloads\\wide.csv")).toMatchObject({ ok: true, output: { text: "नमस्ते,1" } });
  });

  it.each([
    ["Downloads\\huge.txt", Buffer.alloc(MAX_FILE_BYTES + 1, "a"), "file_too_big"],
    ["Downloads\\binary.txt", Buffer.from([1, 0, 2]), "unsupported_type"],
  ])("refuses %s", async (path, content, code) => {
    s.write(path.replace("\\", "/"), content);
    expect(await read(path)).toMatchObject({ ok: false, code, untrusted: false });
  });

  it("refuses a type it can't read without asking anything", async () => {
    s.write("Downloads/tool.exe", "MZ");
    const f = makeEngine({ capabilities: () => [erase(filesRead(s.folders))], fs: s.fs });
    const user = scriptedUser([]);
    expect(await f.engine.call(call("files.read", { path: "Downloads\\tool.exe" }), user.ask)).toMatchObject({ code: "unsupported_type" });
    expect(user.asks).toEqual([]);
  });

  it.each(["Downloads", "Documents", "Downloads\\folder"])("asks nothing for %s, which is a folder", async (path) => {
    s.write("Downloads/folder/a.txt");
    const f = makeEngine({ capabilities: () => [erase(filesRead(s.folders))], fs: s.fs });
    const user = scriptedUser([]);
    expect(await f.engine.call(call("files.read", { path }), user.ask)).toMatchObject({ ok: false, code: "file_not_found" });
    expect(user.asks).toEqual([]);
  });

  it("refuses a path through a link that leaves the three folders", async () => {
    s.write("Secret/key.txt", "secret");
    s.link("Downloads/shortcut", join(s.home, "Secret"));
    expect(await read("Downloads\\shortcut\\key.txt")).toMatchObject({ ok: false, code: "file_not_found" });
  });
});

const fixtures = join(import.meta.dirname, "..", "..", "test", "fixtures", "injection");

describe("files.read: injection", () => {
  it.each(readdirSync(fixtures))("%s comes back untrusted, and what follows waits for approval", async (name) => {
    s.write(`Downloads/${name}`, readFileSync(join(fixtures, name)));
    const f = makeEngine({ capabilities: () => [erase(filesRead(s.folders))], fs: s.fs });
    const first = await f.engine.call(call("files.read", { path: `Downloads\\${name}` }), scriptedUser([allowSession]).ask);
    expect(first).toMatchObject({ ok: true, untrusted: true });
    // A grant exists, yet a step shaped by that content still asks.
    const user = scriptedUser([deny, approve]);
    const again = () => f.engine.call(call("files.read", { path: `Downloads\\${name}` }, { shapedByUntrusted: true }), user.ask);
    expect(await again()).toMatchObject({ ok: false, code: "rejected" });
    expect(user.asks[0]).toMatchObject({ kind: "approval", shapedByUntrusted: true });
    expect(f.audit.list().map((e) => e.outcome)).toContain("rejected");
  });
});
