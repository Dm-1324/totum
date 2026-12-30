// The voice download in the open island, laid out by real Chromium at the size
// main gives the window: jsdom has no layout, and missed a button off the edge.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { islandBounds } from "./island-window.js";

const electronPath = createRequire(import.meta.url)("electron") as string;
const ui = join(import.meta.dirname, "../../ui");

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
}
interface Layout {
  window: { width: number; height: number };
  column: Box;
  overflow: number;
  text: Box;
  button: Box & { label: string; reachable: boolean };
  input: Box;
  outside: string[];
}
let dir: string;
let result: Record<"missing" | "downloading" | "failed" | "fallback", Layout>;

/** window.totum with nothing behind it; the harness pushes the models' state. */
const PRELOAD = `
const { contextBridge, ipcRenderer } = require("electron");
const ok = async () => ({ ok: true });
const off = () => () => {};
const api = Object.fromEntries(["sendMessage", "resetConversation", "answerPermission", "undo", "revokeGrant", "openLog", "stopTask", "askShown", "stopSpeech", "downloadModels", "cancelModels"].map((n) => [n, ok]));
for (const n of ["onPermissionAsk", "onPermissionClosed", "onStep", "onLook", "onOpen", "onSpeaking", "onVoice", "onHeard"]) api[n] = off;
contextBridge.exposeInMainWorld("totum", {
  ...api,
  listAudit: async () => ({ ok: true, entries: [] }),
  listGrants: async () => ({ ok: true, grants: [] }),
  hotkeyStatus: async () => ({ ok: true, hotkey: "Control+Shift+Space", registered: true }),
  getSpeakReplies: async () => ({ ok: true, on: true }),
  getVoice: async () => ({ ok: false }),
  getModels: async () => ({ ok: false }),
  setIslandSize: async (size) => (ipcRenderer.send("size", size), { ok: true }),
  onModels: (listener) => (ipcRenderer.on("models", (_e, status) => listener(status)), () => {}),
});`;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "totum-layout-"));
  writeFileSync(join(dir, "preload.cjs"), PRELOAD);
  await Promise.all([
    build({
      configFile: false,
      root: ui,
      base: "./",
      logLevel: "error",
      esbuild: { jsx: "automatic" },
      build: { outDir: join(dir, "page"), assetsInlineLimit: 0, rollupOptions: { input: join(ui, "index.html") } },
    }),
    build({
      configFile: false,
      logLevel: "error",
      build: {
        ssr: join(import.meta.dirname, "open-view-layout.harness.ts"),
        outDir: join(dir, "harness"),
        target: "esnext",
        rollupOptions: { external: ["electron"], output: { format: "es", entryFileNames: "harness.mjs" } },
      },
      ssr: { noExternal: true, external: ["electron"] },
    }),
  ]);
  const shots = process.env["TOTUM_LAYOUT_SHOTS"];
  const run = spawnSync(
    electronPath,
    [
      join(dir, "harness", "harness.mjs"),
      `--user-data-dir=${join(dir, "profile")}`,
      `--page=${join(dir, "page", "index.html")}`,
      `--preload=${join(dir, "preload.cjs")}`,
      ...(shots ? [`--shots=${shots}`] : []),
    ],
    { encoding: "utf8", timeout: 45_000 },
  );
  const line = run.stdout.split(/\r?\n/).find((l) => l.startsWith("HARNESS_RESULT "));
  if (!line) throw new Error(`harness failed (exit ${run.status}):\n${run.stdout}\n${run.stderr}`);
  result = JSON.parse(line.slice("HARNESS_RESULT ".length)) as typeof result;
}, 60_000);

afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
});

describe("the voice download at the island's real size", () => {
  it.each(["missing", "downloading", "failed", "fallback"] as const)("%s: stays inside the column, with a button that can be clicked", (state) => {
    const { window, column, overflow, text, button, input, outside } = result[state];
    expect(window.width).toBe(islandBounds({ id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }, { width: 600, height: 276 }).width);
    expect(outside).toEqual([]);
    expect(overflow).toBe(0);
    expect(text.right).toBeLessThanOrEqual(column.right);
    expect(button.reachable).toBe(true);
    expect(button.top).toBeGreaterThanOrEqual(text.bottom);
    expect(button.right).toBeLessThanOrEqual(column.right);
    // The message box still fits below it, inside the window.
    expect(input.top).toBeGreaterThanOrEqual(button.bottom);
    expect(input.bottom).toBeLessThanOrEqual(window.height);
  });

  it("the text wraps and the button says what it does", () => {
    expect(result.missing.text.bottom - result.missing.text.top).toBeGreaterThan(30);
    expect(result.missing.button.label).toBe("Download voice files (716 MB)");
    expect(result.downloading.button.label).toBe("Cancel");
    expect(result.failed.button.label).toBe("Retry");
  });
});
