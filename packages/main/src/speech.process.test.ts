// The speech process in real Electron (ADR 0018): the native engine loads from
// the build's own copy, in a process that is given no key. The models aren't in
// the repo, so what it hears is measured by scripts/voice-phrases.mjs instead.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpeechToMain } from "@totum/shared";
import { pathToFileURL } from "node:url";
import { build, type Plugin } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bareEnv } from "./utility.js";

// Build code, outside this package's source root: loaded by path, like the build configs.
const { nativeSpeechEngine } = (await import(pathToFileURL(join(import.meta.dirname, "../native-speech-engine.ts")).href)) as {
  nativeSpeechEngine: () => Plugin;
};
const electronPath = createRequire(import.meta.url)("electron") as string;
let dir: string;
let result: { started: SpeechToMain[]; exit: number };

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "totum-speech-"));
  await build({
    configFile: false,
    logLevel: "error",
    plugins: [nativeSpeechEngine()],
    build: {
      ssr: true,
      outDir: join(dir, "main"),
      target: "esnext",
      rollupOptions: {
        input: { harness: join(import.meta.dirname, "speech.harness.ts"), speech: join(import.meta.dirname, "../../host/src/speech/index.ts") },
        external: ["electron"],
        output: { format: "es", entryFileNames: "[name].mjs" },
      },
    },
    ssr: { noExternal: true, external: ["electron"] },
  });
  const run = spawnSync(
    electronPath,
    [join(dir, "main", "harness.mjs"), `--speech=${join(dir, "main", "speech.mjs")}`, `--native=${join(dir, "native")}`, `--models=${join(dir, "none")}`],
    { encoding: "utf8", timeout: 45_000 },
  );
  const line = run.stdout.split(/\r?\n/).find((l) => l.startsWith("HARNESS_RESULT "));
  if (!line) throw new Error(`harness failed (exit ${run.status}):\n${run.stdout}\n${run.stderr}`);
  result = JSON.parse(line.slice("HARNESS_RESULT ".length)) as typeof result;
}, 60_000);

afterAll(() => {
  // Windows can hold the engine's files for a moment after its process ends.
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

describe("the speech process (real Electron)", () => {
  it("loads the native engine from the build's copy", () => {
    expect(result.started[0]).toEqual({ type: "speech.engine", version: "2.0.4" });
  });

  it("without the models it ends instead of claiming to be ready", () => {
    expect(result.started.some((m) => m.type === "speech.ready")).toBe(false);
    expect(result.exit).not.toBe(0);
  });

  it("is given no key and none of Totum's settings", () => {
    const env = bareEnv({ SystemRoot: "C:\\Windows", TEMP: "t", TOTUM_MODEL_KEY: "secret", NVIDIA_API_KEY: "secret", PATH: "p", USERNAME: "u" });
    expect(env).toEqual({ SystemRoot: "C:\\Windows", TEMP: "t" });
  });
});
