// Downloads the speech models after the user asks, and checks every file
// against its SHA-256: when it arrives, and again each time Totum starts, as
// the folder may be one other programs can write to (ADR 0019).
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, open, rename, rm, rmdir, stat, statfs } from "node:fs/promises";
import { dirname, isAbsolute, join } from "node:path";
import type { Log, ModelsProblem, ModelsStatus } from "@totum/shared";
import { lockFolder } from "../os/lock-folder.js";
import type { Model, ModelFile } from "./catalogue.js";

export interface ModelsFolder {
  dir: string;
  /** Other accounts may write there by default: it must be locked before use. */
  lock: boolean;
}

/** Where models may live, best first: D:\Totum\models, then the user's local app data. */
export function modelsFolders(env: Record<string, string | undefined> = process.env, exists: (path: string) => boolean = existsSync): ModelsFolder[] {
  const folders: ModelsFolder[] = [];
  if (exists("D:\\")) folders.push({ dir: join("D:\\", "Totum", "models"), lock: true });
  const local = env["LOCALAPPDATA"];
  if (local && isAbsolute(local)) folders.push({ dir: join(local, "Totum", "models"), lock: false });
  return folders;
}

const REPORT_MS = 250;
/** Left free on the drive after the download. */
const SPARE_BYTES = 500 * 1024 * 1024;
/** No data for this long: the connection is dead. */
const STALL_MS = 30_000;

class ModelsError extends Error {
  constructor(readonly problem: ModelsProblem) {
    super(problem);
  }
}

/** The user pressed Cancel: not a problem. */
class Cancelled extends Error {}

export interface ModelStoreOptions {
  folders: readonly ModelsFolder[];
  models: readonly Model[];
  changed: (status: ModelsStatus) => void;
  log: Log;
  fetch?: typeof fetch;
  freeBytes?: (dir: string) => Promise<number>;
  lock?: (dir: string) => Promise<boolean>;
}

export class ModelStore {
  readonly #o: ModelStoreOptions;
  readonly #total: number;
  #status: ModelsStatus;
  #working: Promise<void> | undefined;
  /** The running download's; aborted by cancel(). */
  #stop: AbortController | undefined;

  constructor(options: ModelStoreOptions) {
    this.#o = options;
    this.#total = options.models.flatMap((m) => m.files).reduce((sum, f) => sum + f.bytes, 0);
    this.#status = { state: "checking", doneBytes: 0, totalBytes: this.#total, dir: options.folders[0]?.dir ?? "" };
  }

  get status(): ModelsStatus {
    return this.#status;
  }

  /** Are all the files here and right? Downloads nothing. */
  check(): Promise<void> {
    return this.#run(async () => {
      await this.#choose(false);
      const missing = await this.#missing();
      this.#set({ state: missing.length === 0 ? "ready" : "missing", doneBytes: this.#total - bytesOf(missing) });
    });
  }

  /** Fetches what is missing or wrong. The user asked for it. */
  download(): Promise<void> {
    return this.#run(async () => {
      const { signal } = (this.#stop = new AbortController());
      let done = this.#status.doneBytes;
      const goOn = () => {
        if (signal.aborted) throw new Cancelled();
      };
      try {
        // At once: choosing and checking take a moment, and the click should show.
        this.#set({ state: "downloading" });
        await this.#choose(true);
        goOn();
        const missing = await this.#missing();
        done = this.#total - bytesOf(missing);
        await this.#room(bytesOf(missing));
        const of = this.#o.models.reduce((sum, m) => sum + m.files.length, 0);
        for (const [i, { dir, file }] of missing.entries()) {
          goOn();
          this.#set({ state: "downloading", doneBytes: done, file: { name: file.name, number: of - missing.length + i + 1, of } });
          await this.#fetch(dir, file, signal, (bytes) => this.#progress(done + bytes));
          done += file.bytes;
        }
        this.#set({ state: "ready", doneBytes: this.#total });
      } catch (error) {
        // Whole files stay; the one under way was deleted.
        this.#status = { ...this.#status, doneBytes: done };
        if (!signal.aborted) throw error;
        this.#set({ state: "missing" });
      } finally {
        this.#stop = undefined;
      }
    });
  }

  /** Stops the download. What arrived whole is kept. */
  cancel(): void {
    this.#stop?.abort();
  }

  /** One thing at a time; asking again while it works joins in. */
  #run(work: () => Promise<void>): Promise<void> {
    this.#working ??= work()
      .catch((error: unknown) => {
        const problem = error instanceof ModelsError ? error.problem : "failed";
        this.#o.log("warn", "host: speech models", { problem, error: String(error) });
        this.#set({ state: "failed", problem });
      })
      .finally(() => (this.#working = undefined));
    return this.#working;
  }

  #set(change: Pick<ModelsStatus, "state"> & Partial<ModelsStatus>): void {
    const { problem: _old, file, ...rest } = this.#status;
    this.#status = { ...rest, ...(file && change.state === "downloading" ? { file } : {}), ...change };
    this.#o.changed(this.#status);
  }

  #reported = 0;
  #progress(doneBytes: number): void {
    const now = Date.now();
    if (now - this.#reported < REPORT_MS) return;
    this.#reported = now;
    this.#set({ state: "downloading", doneBytes });
  }

  /**
   * Picks the first folder that is there (or can be made) and is safe to use.
   * One that can't be locked is passed over, and the island says so.
   */
  async #choose(create: boolean): Promise<void> {
    let refused = false;
    for (const { dir, lock } of this.#o.folders) {
      if (!create && !existsSync(dir)) continue;
      if (await this.#open(dir, lock)) return this.#use(dir, refused);
      this.#o.log("warn", "host: a models folder can't be used", { dir });
      refused = true;
    }
    if (create) throw new ModelsError("no_folder");
    // None there yet: a download goes to the first that wasn't refused.
    const next = this.#o.folders[refused ? 1 : 0];
    this.#use(next?.dir ?? "", refused);
  }

  #use(dir: string, fallback: boolean): void {
    const { fallback: _old, ...rest } = this.#status;
    this.#status = { ...rest, dir, ...(fallback ? { fallback } : {}) };
  }

  /** Makes the folder if needed, and locks it (and a parent made for it) when it has to be. */
  async #open(dir: string, lock: boolean): Promise<boolean> {
    const parent = dirname(dir);
    const newDir = !existsSync(dir);
    const newParent = !existsSync(parent);
    try {
      await mkdir(dir, { recursive: true });
      if (!lock) return true;
      const lockIt = this.#o.lock ?? lockFolder;
      // A parent others can rename would let them swap the whole folder.
      if ((!newParent || (await lockIt(parent))) && (await lockIt(dir))) return true;
    } catch {
      // Not usable; tidied up below.
    }
    // Only folders made just now, and only while empty.
    if (newDir) await rmdir(dir).catch(() => {});
    if (newParent) await rmdir(parent).catch(() => {});
    return false;
  }

  #dirOf(model: Model): string {
    if (!this.#status.dir) throw new ModelsError("no_folder");
    return join(this.#status.dir, model.name, model.version);
  }

  async #missing(): Promise<Array<{ dir: string; file: ModelFile }>> {
    const missing: Array<{ dir: string; file: ModelFile }> = [];
    for (const model of this.#o.models) {
      const dir = this.#dirOf(model);
      for (const file of model.files) if (!(await isRight(join(dir, file.name), file))) missing.push({ dir, file });
    }
    return missing;
  }

  async #room(bytes: number): Promise<void> {
    const free = await (this.#o.freeBytes ?? freeBytes)(this.#status.dir);
    if (free < bytes + SPARE_BYTES) throw new ModelsError("no_space");
  }

  async #fetch(dir: string, file: ModelFile, cancel: AbortSignal, progress: (bytes: number) => void): Promise<void> {
    await mkdir(dir, { recursive: true });
    const target = join(dir, file.name);
    const partial = `${target}.partial`;
    const stall = new AbortController();
    let timer = setTimeout(() => stall.abort(), STALL_MS);
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => stall.abort(), STALL_MS);
    };
    const out = await open(partial, "w");
    try {
      const response = await (this.#o.fetch ?? fetch)(file.url, { signal: AbortSignal.any([stall.signal, cancel]), redirect: "follow" }).catch(() => {
        throw new ModelsError("offline");
      });
      if (!response.ok || !response.body) throw new ModelsError("offline");
      const hash = createHash("sha256");
      let got = 0;
      const reader = response.body.getReader();
      for (;;) {
        const chunk = await reader.read().catch(() => {
          throw new ModelsError("offline");
        });
        if (chunk.done) break;
        alive();
        got += chunk.value.length;
        if (got > file.bytes) {
          stall.abort();
          throw new ModelsError("wrong_file");
        }
        hash.update(chunk.value);
        await out.write(chunk.value);
        progress(got);
      }
      if (got !== file.bytes) throw new ModelsError("offline");
      if (hash.digest("hex") !== file.sha256) throw new ModelsError("wrong_file");
      await out.close();
      await rename(partial, target);
    } catch (error) {
      await out.close().catch(() => {});
      await rm(partial, { force: true }).catch(() => {});
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

const bytesOf = (missing: ReadonlyArray<{ file: ModelFile }>) => missing.reduce((sum, { file }) => sum + file.bytes, 0);

const freeBytes = async (dir: string) => {
  const { bavail, bsize } = await statfs(dir);
  return bavail * bsize;
};

async function isRight(path: string, file: ModelFile): Promise<boolean> {
  try {
    if ((await stat(path)).size !== file.bytes) return false;
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024 })) hash.update(chunk as Buffer);
    return hash.digest("hex") === file.sha256;
  } catch {
    return false;
  }
}
