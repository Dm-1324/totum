import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ModelsStatus } from "@totum/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Model, SPEECH_MODELS } from "./catalogue.js";
import { type ModelsFolder, ModelStore, modelsFolders } from "./store.js";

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

function setup(options: { body?: string; sha256?: string; free?: number; folders?: ModelsFolder[]; lock?: (dir: string) => Promise<boolean> } = {}) {
  const seen: ModelsStatus[] = [];
  const get = vi.fn(async () => new Response(options.body ?? BODY));
  const store = new ModelStore({
    folders: options.folders ?? [{ dir, lock: false }],
    lock: options.lock ?? (async () => true),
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
    const none = setup({ folders: [] });
    await none.store.download();
    expect(none.store.status.problem).toBe("no_folder");
    expect(full.get).not.toHaveBeenCalled();
    expect(none.get).not.toHaveBeenCalled();
  });

  it("names the file under way, and shows the click at once", async () => {
    const { store, seen } = setup();
    const running = store.download();
    expect(store.status.state).toBe("downloading");
    await running;
    expect(seen.find((s) => s.file)?.file).toEqual({ name: "a.onnx", number: 1, of: 1 });
    expect(store.status.file).toBeUndefined();
  });

  it("Cancel stops it, keeps whole files, deletes the half one, and it can go on later", async () => {
    let part: ReadableStreamDefaultController<Uint8Array> | undefined;
    const bytes = new TextEncoder().encode(BODY);
    let hang = true;
    const get = vi.fn(async (url: string, init: RequestInit) => {
      if (url.endsWith("a.onnx") || !hang) return new Response(BODY);
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            part = controller;
            controller.enqueue(bytes.slice(0, 4));
            init.signal!.addEventListener("abort", () => controller.error(new Error("aborted")));
          },
        }),
      );
    });
    const two = { ...model(), files: [...model().files, { ...model().files[0]!, name: "b.onnx", url: "https://example.com/b.onnx" }] };
    const store = new ModelStore({
      folders: [{ dir, lock: false }],
      models: [two],
      changed: () => {},
      log: () => {},
      fetch: get as unknown as typeof fetch,
      freeBytes: async () => 1e12,
    });
    const running = store.download();
    await vi.waitFor(() => expect(part).toBeDefined());
    store.cancel();
    await running;
    expect(store.status).toMatchObject({ state: "missing", doneBytes: BODY.length });
    expect(store.status.problem).toBeUndefined();
    expect(readdirSync(join(dir, "m", "1"))).toEqual(["a.onnx"]);
    hang = false;
    await store.download();
    expect(store.status.state).toBe("ready");
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("Cancel with nothing running does nothing", async () => {
    const { store } = setup();
    store.cancel();
    await store.download();
    expect(store.status.state).toBe("ready");
  });

  it("two requests at once share one download", async () => {
    const { store, get } = setup();
    await Promise.all([store.download(), store.download()]);
    expect(get).toHaveBeenCalledOnce();
  });
});

describe("the folder on D:", () => {
  const first = () => join(dir, "Totum", "models");
  const second = () => join(dir, "local", "models");
  const folders = () => [{ dir: first(), lock: true }, { dir: second(), lock: false }];

  it("is locked, with the parent made for it, before anything is written there", async () => {
    const locked: string[] = [];
    const lock = async (path: string) => {
      expect(readdirSync(first())).toEqual([]);
      return locked.push(path) > 0;
    };
    const { store } = setup({ folders: folders(), lock });
    await store.download();
    expect(locked).toEqual([join(dir, "Totum"), first()]);
    expect(store.status).toMatchObject({ state: "ready", dir: first() });
    expect(store.status.fallback).toBeUndefined();
  });

  it("leaves a parent that was already there alone", async () => {
    mkdirSync(join(dir, "Totum"));
    const lock = vi.fn(async () => true);
    await setup({ folders: folders(), lock }).store.download();
    expect(lock.mock.calls).toEqual([[first()]]);
  });

  it("that can't be locked is given up for the next one, and the status says so", async () => {
    const { store, seen } = setup({ folders: folders(), lock: async () => false });
    await store.download();
    expect(store.status).toMatchObject({ state: "ready", dir: second(), fallback: true });
    expect(seen.find((s) => s.file !== undefined)).toMatchObject({ dir: second(), fallback: true });
    expect(existsSync(join(dir, "Totum"))).toBe(false);
    // The next start finds the files there, without trying the first again.
    const again = setup({ folders: folders(), lock: async () => false });
    await again.store.check();
    expect(again.store.status).toMatchObject({ state: "ready", dir: second() });
    expect(again.get).not.toHaveBeenCalled();
  });

  it("isn't trusted at a later start if it can't be locked any more, and its files are kept", async () => {
    await setup({ folders: folders() }).store.download();
    const { store } = setup({ folders: folders(), lock: async () => false });
    await store.check();
    expect(store.status).toMatchObject({ state: "missing", dir: second(), fallback: true });
    expect(existsSync(join(first(), "m", "1", "a.onnx"))).toBe(true);
  });
});

describe("where and what", () => {
  it("prefers D:, and falls back to local app data", () => {
    const env = { LOCALAPPDATA: "C:\\Users\\x\\AppData\\Local" };
    const local = { dir: "C:\\Users\\x\\AppData\\Local\\Totum\\models", lock: false };
    expect(modelsFolders(env, () => true)).toEqual([{ dir: "D:\\Totum\\models", lock: true }, local]);
    expect(modelsFolders(env, () => false)).toEqual([local]);
    expect(modelsFolders({}, () => false)).toEqual([]);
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
