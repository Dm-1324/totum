// The audio page in real Electron (ADR 0017), with Chromium's fake microphone:
// what it can't do, that it opens and closes when told, and what it sends.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MicState } from "@totum/shared";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const mainDir = join(import.meta.dirname, "..");
const electronPath = createRequire(import.meta.url)("electron") as string;

interface Result {
  node: string[];
  fetched: string;
  worker: string;
  unasked: string;
  camera: string;
  both: string;
  screen: string;
  bad: number;
  loud: number;
  openMs: number;
  perSecond: number;
  perSecondAgain: number;
  closeMs: number;
  afterClose: number;
  states: MicState[];
  logs: string[];
}
let result: Result;
let harnessDir: string;

beforeAll(async () => {
  harnessDir = mkdtempSync(join(tmpdir(), "totum-audio-window-"));
  await Promise.all([
    build({ configFile: join(mainDir, "audio.vite.config.ts") }),
    build({ configFile: join(mainDir, "audio-preload.vite.config.ts") }),
    build({
      configFile: false,
      logLevel: "warn",
      build: {
        ssr: join(import.meta.dirname, "audio-window.harness.ts"),
        outDir: harnessDir,
        target: "esnext",
        rollupOptions: { external: ["electron"], output: { format: "es", entryFileNames: "harness.mjs" } },
      },
      ssr: { noExternal: true, external: ["electron"] },
    }),
  ]);
  const run = spawnSync(
    electronPath,
    [
      "--use-fake-device-for-media-stream",
      join(harnessDir, "harness.mjs"),
      `--page=${join(mainDir, "out", "audio", "index.html")}`,
      `--preload=${join(mainDir, "out", "audio-preload", "audio.cjs")}`,
    ],
    { encoding: "utf8", timeout: 60_000 },
  );
  const line = run.stdout.split(/\r?\n/).find((l) => l.startsWith("HARNESS_RESULT "));
  if (!line) throw new Error(`harness failed (exit ${run.status}):\n${run.stdout}\n${run.stderr}`);
  result = JSON.parse(line.slice("HARNESS_RESULT ".length)) as Result;
}, 90_000);

afterAll(() => {
  if (harnessDir) rmSync(harnessDir, { recursive: true, force: true });
});

describe("the audio page (real window)", () => {
  it("has no Node, no network and no workers", () => {
    expect(result.node).toEqual(["undefined", "undefined", "undefined", "undefined"]);
    expect(result.fetched).toBe("failed");
    expect(result.worker).toBe("blocked");
  });

  it("can't open the microphone unless main asked for it; never the camera or the screen", () => {
    expect(result.unasked).toBe("NotAllowedError");
    expect(result.camera).toBe("NotAllowedError");
    expect(result.both).toBe("NotAllowedError");
    expect(result.screen).not.toBe("opened");
  });

  it("opens when told, sends whole frames of real sound at the right rate", () => {
    expect(result.states[0]).toEqual({ type: "mic.state", open: true });
    expect(result.bad).toBe(0);
    expect(result.loud).toBeGreaterThan(0);
    // 16,000 samples a second in frames of 512 is 31.25.
    expect(result.perSecond).toBeGreaterThan(26);
    expect(result.perSecond).toBeLessThan(37);
  });

  it("opens again at the same rate: nothing is left over from the last hold", () => {
    expect(result.perSecondAgain).toBeGreaterThan(24);
    expect(result.perSecondAgain).toBeLessThan(39);
  });

  it("closes when told: says so, and no sound follows", () => {
    expect(result.states[1]).toEqual({ type: "mic.state", open: false });
    expect(result.closeMs).toBeLessThan(1_000);
    expect(result.afterClose).toBe(0);
  });

  it("ignores anything but open and close, and is restarted after a crash", () => {
    expect(result.logs).toContain("warn audio: ignored an invalid message");
    expect(result.logs.some((l) => l.startsWith("error main: audio renderer gone"))).toBe(true);
  });
});
