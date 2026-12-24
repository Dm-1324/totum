import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, approve, call, makeEngine, scriptedUser } from "../engine.fixture.js";
import { sandbox } from "../user-folders.fixture.js";
import { filesList, filesSearch, SEARCH_SCOPE } from "./files-find.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const s = sandbox();
s.write("Downloads/invoice.pdf");
s.write("Downloads/notes.txt");
s.write("Documents/Work/invoice-old.pdf");
s.write("Desktop/.hidden/invoice.pdf");
s.write("Secret/invoice-secret.pdf");
s.link("Documents/out", `${s.home}\\Secret`);

let ran = 0;
const counted = () => {
  const search = filesSearch(s.folders);
  return erase({ ...search, run: (input, ctx) => (ran++, search.run(input, ctx)) });
};
requiredCapabilityTests({
  id: "files.search",
  tier: 0,
  input: { extension: "pdf" },
  scope: SEARCH_SCOPE,
  make: () => [counted()],
  effects: () => ran,
});

const engine = (now?: () => number) =>
  makeEngine({ capabilities: () => [erase(filesSearch(s.folders, now)), erase(filesList(s.folders))], fs: s.fs });

async function search(input: object, now?: () => number) {
  const result = await engine(now).engine.call(call("files.search", input), scriptedUser([allowSession]).ask);
  if (!result.ok) throw new Error(result.code);
  return result;
}
const paths = (result: { output: unknown }) => (result.output as { files: Array<{ path: string }> }).files.map((f) => f.path).sort();

describe("files.search", () => {
  it("finds by extension in the three folders only, never through a link or a hidden folder", async () => {
    const result = await search({ extension: ".pdf" });
    expect(paths(result)).toEqual(["Documents\\Work\\invoice-old.pdf", "Downloads\\invoice.pdf"]);
    expect(result.untrusted).toBe(true);
  });

  it("narrows by name, folder and limit, and says when there is more", async () => {
    expect(paths(await search({ name: "INVOICE", folder: "Downloads" }))).toEqual(["Downloads\\invoice.pdf"]);
    expect((await search({ limit: 1 })).output).toMatchObject({ more: true, files: [expect.anything()] });
  });

  it("counts a file by when it arrived or changed, and leaves out older ones", async () => {
    const later = () => Date.now() + 30 * 86_400_000;
    expect(paths(await search({ modifiedWithinDays: 7 }, later))).toEqual([]);
    expect(paths(await search({ modifiedWithinDays: 7 }))).toContain("Downloads\\invoice.pdf");
  });
});

describe("files.list", () => {
  const list = (folder: string, f = engine(), user = scriptedUser([allowSession])) =>
    f.engine.call(call("files.list", { folder }), user.ask);

  it("lists one folder, without links, marked untrusted", async () => {
    const result = await list("documents");
    expect(result).toMatchObject({ ok: true, untrusted: true, output: { entries: [{ name: "Work", type: "folder" }] } });
  });

  it("asks for the real folder, and a grant for one folder doesn't cover its parent", async () => {
    const f = engine();
    const user = scriptedUser([allowSession, allowSession]);
    await list("Documents/Work", f, user);
    await list("Documents", f, user);
    expect(user.asks.map((a) => a.scope)).toEqual([
      { kind: "folder", path: `${s.documents}\\Work`.toLowerCase() },
      { kind: "folder", path: s.documents.toLowerCase() },
    ]);
  });

  it.each(["Documents\\out", "Documents\\..\\Secret", "C:\\Windows", "Secret", "Downloads\\a:stream", "Downloads\\gone"])(
    "refuses %s without asking",
    async (folder) => {
      const user = scriptedUser([]);
      expect(await list(folder, engine(), user)).toMatchObject({ ok: false, code: "folder_not_found" });
      expect(user.asks).toEqual([]);
    },
  );

  it("after untrusted content it needs approval even with a grant", async () => {
    const f = engine();
    f.grants.add({ capability: "files.list", scope: { kind: "folder", path: s.downloads }, lifetime: "session" });
    const user = scriptedUser([approve]);
    await f.engine.call(call("files.list", { folder: "Downloads" }, { shapedByUntrusted: true }), user.ask);
    expect(user.asks).toMatchObject([{ kind: "approval" }]);
  });
});
