// Downloads the speech models after the user asks, and checks every file
// against its SHA-256: when it arrives, and again each time Totum starts, as
// the folder may be one other programs can write to (ADR 0019).
import { createHash } from "node:crypto";
import { createReadStream, existsSync } from "node:fs";
import { mkdir, open, rename, rm, stat, statfs } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type { Log, ModelsProblem, ModelsStatus } from "@totum/shared";
import type { Model, ModelFile } from "./catalogue.js";

/** D:\Totum\models, or the user's local app data when there is no D: drive. */
export function defaultModelsDir(env: Record<string, string | undefined> = process.env, exists: (path: string) => boolean = existsSync): string | undefined {
  if (exists("D:\\")) return join("D:\\", "Totum", "models");
  const local = env["LOCALAPPDATA"];
  return local && isAbsolute(local) ? join(local, "Totum", "models") : undefined;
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

export interface ModelStoreOptions {
  dir: string | undefined;
  models: readonly Model[];
  changed: (status: ModelsStatus) => void;
  log: Log;
  fetch?: typeof fetch;
  freeBytes?: (dir: string) => Promise<number>;
}

export class ModelStore {
  readonly #o: ModelStoreOptions;
  readonly #total: number;
  #status: ModelsStatus;
  #working: Promise<void> | undefined;

  constructor(options: ModelStoreOptions) {
    this.#o = options;
    this.#total = options.models.flatMap((m) => m.files).reduce((sum, f) => sum + f.bytes, 0);
    this.#status = { state: "checking", doneBytes: 0, totalBytes: this.#total, dir: options.dir ?? "" };
  }

  get status(): ModelsStatus {
    return this.#status;
  }

  /** Are all the files here and right? Downloads nothing. */
  check(): Promise<void> {
    return this.#run(async () => {
      const missing = await this.#missing();
      this.#set({ state: missing.length === 0 ? "ready" : "missing", doneBytes: this.#total - bytesOf(missing) });
    });
  }

  /** Fetches what is missing or wrong. The user asked for it. */
  download(): Promise<void> {
    return this.#run(async () => {
      const missing = await this.#missing();
      let done = this.#total - bytesOf(missing);
      this.#set({ state: "downloading", doneBytes: done });
      await this.#room(bytesOf(missing));
      for (const { dir, file } of missing) {
        await this.#fetch(dir, file, (bytes) => this.#progress(done + bytes));
        done += file.bytes;
      }
      this.#set({ state: "ready", doneBytes: this.#total });
    });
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
    const { problem: _old, ...rest } = this.#status;
    this.#status = { ...rest, ...change };
    this.#o.changed(this.#status);
  }

  #reported = 0;
  #progress(doneBytes: number): void {
    const now = Date.now();
    if (now - this.#reported < REPORT_MS) return;
    this.#reported = now;
    this.#set({ state: "downloading", doneBytes });
  }

  #dirOf(model: Model): string {
    if (!this.#o.dir) throw new ModelsError("no_folder");
    return join(this.#o.dir, model.name, model.version);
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
    const dir = this.#o.dir;
    if (!dir) throw new ModelsError("no_folder");
    try {
      await mkdir(dir, { recursive: true });
    } catch {
      throw new ModelsError("no_folder");
    }
    const free = await (this.#o.freeBytes ?? freeBytes)(dir);
    if (free < bytes + SPARE_BYTES) throw new ModelsError("no_space");
  }

  async #fetch(dir: string, file: ModelFile, progress: (bytes: number) => void): Promise<void> {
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
      const response = await (this.#o.fetch ?? fetch)(file.url, { signal: stall.signal, redirect: "follow" }).catch(() => {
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
