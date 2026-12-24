// Parses a document in a worker thread, so a huge or broken file can't freeze
// or crash host: the thread has a memory limit and is killed after a timeout.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { MAX_READ_CHARS, type StopSignal } from "@totum/shared";
import type { ParseJob, Parsed } from "./parse-worker.js";

export const PARSE_TIMEOUT_MS = 15_000;
export const MAX_PAGES = 30;
const MAX_HEAP_MB = 256;
/**
 * The heap limit doesn't count buffers (what a decompression bomb fills), so the
 * whole process is watched too and the worker killed if it grows this much.
 */
const MAX_GROWTH_BYTES = 512 * 1024 * 1024;
const WATCH_MS = 50;

export type ParseOutcome = Parsed | { ok: false; code: "parse_timeout" | "stopped" };
export type DocumentParser = (type: ParseJob["type"], bytes: Uint8Array, signal: StopSignal) => Promise<ParseOutcome>;

/** The built worker sits beside host's bundle; tests run the source. */
function workerFile(): string {
  const built = join(import.meta.dirname, "parse-worker.js");
  return existsSync(built) ? built : join(import.meta.dirname, "parse-worker.ts");
}

export function documentParser(
  file: string = workerFile(),
  timeoutMs = PARSE_TIMEOUT_MS,
  memory: () => number = () => process.memoryUsage.rss(),
): DocumentParser {
  return (type, bytes, signal) =>
    new Promise((resolve) => {
      if (signal.aborted) return resolve({ ok: false, code: "stopped" });
      const job: ParseJob = { type, bytes, maxChars: MAX_READ_CHARS, maxPages: MAX_PAGES };
      let done = false;
      let worker: Worker;
      const finish = (outcome: ParseOutcome) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        clearInterval(watch);
        void worker?.terminate();
        resolve(outcome);
      };
      const timer = setTimeout(() => finish({ ok: false, code: "parse_timeout" }), timeoutMs);
      const limit = memory() + MAX_GROWTH_BYTES;
      const watch = setInterval(() => {
        if (memory() > limit) finish({ ok: false, code: "file_too_big" });
      }, WATCH_MS);
      try {
        // An empty environment: a hostile document must find no key in it.
        worker = new Worker(file, { workerData: job, env: {}, resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB } });
      } catch {
        return finish({ ok: false, code: "parse_failed" });
      }
      worker.on("message", (parsed: Parsed) => finish(parsed));
      worker.on("error", () => finish({ ok: false, code: "parse_failed" }));
      worker.on("exit", () => finish({ ok: false, code: "parse_failed" }));
      signal.addEventListener("abort", () => finish({ ok: false, code: "stopped" }));
    });
}
