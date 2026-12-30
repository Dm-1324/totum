import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelsStatus } from "@totum/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Model, SPEECH_MODELS } from "./catalogue.js";
import { defaultModelsDir, ModelStore } from "./store.js";

let dir: string;
beforeEach(() => (dir = mkdtempSync(join(tmpdir(), "totum-models-"))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const BODY = "model weights";
const model = (sha256 = createHash("sha256").update(BODY).digest("hex")): Model => ({
  name: "m",
  version: "1",
  licence: "MIT",
  credit: "x",
  files: [{ name: "a.onnx", url: "https://example.com/a.onnx", bytes: BODY.length, sha256 }],
});

function setup(options: { body?: string; sha256?: string; free?: number; dir?: string | undefined } = {}) {
  const seen: ModelsStatus[] = [];
  const get = vi.fn(async () => new Response(options.body ?? BODY));
  const store = new ModelStore({
    dir: "dir" in options ? options.dir : dir,
    models: [model(options.sha256)],
    changed: (status) => seen.push(status),
    log: () => {},
    fetch: get as unknown as typeof fetch,
    freeBytes: async () => options.free ?? 1e12,
  });
  return { store, seen, get };
}
const target = () => join(dir, "m", "1", "a.onnx");

describe("the model store", () => {
  it("checking downloads nothing", async () => {
    const { store, get } = setup();
    await store.check();
    expect(store.status).toMatchObject({ state: "missing", doneBytes: 0, totalBytes: BODY.length, dir });
    expect(get).not.toHaveBeenCalled();
  });

  it("downloads into <name>/<version>, then a check finds it ready", async () => {
    const { store, seen, get } = setup();
    await store.download();
    expect(readFileSync(target(), "utf8")).toBe(BODY);
    expect(seen.map((s) => s.state)).toContain("downloading");
    expect(store.status.state).toBe("ready");
    await store.check();
    expect(store.status.state).toBe("ready");
    await store.download();
    expect(get).toHaveBeenCalledOnce();
  });

  it("a file with the wrong contents is thrown away and never becomes ready", async () => {
    const { store } = setup({ body: "model wEights" });
    await store.download();
    expect(store.status).toMatchObject({ state: "failed", problem: "wrong_file" });
    expect(readdirSync(join(dir, "m", "1"))).toEqual([]);
  });

  it("stops at the expected size instead of filling the drive", async () => {
    const { store } = setup({ body: BODY + " and much more" });
    await store.download();
    expect(store.status.problem).toBe("wrong_file");
    expect(existsSync(target())).toBe(false);
  });

  it("a file changed on disk later is noticed and fetched again", async () => {
    const { store, get } = setup();
    await store.download();
    writeFileSync(target(), "model wEights");
    await store.check();
    expect(store.status.state).toBe("missing");
    await store.download();
    expect(store.status.state).toBe("ready");
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("a cut-off download is a connection problem, and leaves nothing behind", async () => {
    const { store } = setup({ body: "model" });
    await store.download();
    expect(store.status.problem).toBe("offline");
    expect(readdirSync(join(dir, "m", "1"))).toEqual([]);
  });

  it("says when there is no room or no folder, without asking the network", async () => {
    const full = setup({ free: 1000 });
    await full.store.download();
    expect(full.store.status.problem).toBe("no_space");
    const none = setup({ dir: undefined });
    await none.store.download();
    expect(none.store.status.problem).toBe("no_folder");
    expect(full.get).not.toHaveBeenCalled();
    expect(none.get).not.toHaveBeenCalled();
  });

  it("two requests at once share one download", async () => {
    const { store, get } = setup();
    await Promise.all([store.download(), store.download()]);
    expect(get).toHaveBeenCalledOnce();
  });
});

describe("where and what", () => {
  it("prefers D:, and falls back to local app data", () => {
    const env = { LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local" };
    expect(defaultModelsDir(env, () => true)).toBe("D:\\Totum\\models");
    expect(defaultModelsDir(env, () => false)).toBe("C:\\Users\\x\\AppData\\Local\\Totum\\models");
    expect(defaultModelsDir({}, () => false)).toBeUndefined();
  });

  it("every file has a pinned https address, a size and a SHA-256", () => {
    for (const { files } of SPEECH_MODELS) {
      for (const file of files) {
        expect(file.url).toMatch(/^https:\/\/(github\.com|huggingface\.co)\//);
        expect(file.url).not.toContain("/main/");
        expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(file.bytes).toBeGreaterThan(0);
      }
    }
  });
});
