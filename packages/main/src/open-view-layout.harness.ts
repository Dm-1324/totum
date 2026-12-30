// Runs inside Electron for open-view-layout.process.test.ts (not a test file
// itself). Loads the built island in a hidden window as big as main makes it,
// opens it, and measures the voice download in each state. Prints one JSON line.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { IslandSize, ModelsStatus } from "@totum/shared";
import { app, BrowserWindow, ipcMain } from "electron";
import { islandBounds } from "./island-window.js";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const DISPLAY = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const base = { doneBytes: 0, totalBytes: 715_254_612, dir: "D:\\Totum\\models" };
const LOCAL = "C:\\Users\\a-rather-long-user-name\\AppData\\Local\\Totum\\models";
const STATES: Record<string, ModelsStatus> = {
  missing: { ...base, state: "missing" },
  downloading: { ...base, state: "downloading", doneBytes: 120_500_000, file: { name: "uncached_decode.onnx", number: 5, of: 10 } },
  failed: { ...base, state: "failed", problem: "wrong_file", doneBytes: 54_000_000 },
  fallback: { ...base, state: "missing", dir: LOCAL, fallback: true },
};

/** Runs in the page. */
const measure = `(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }; };
  const column = document.querySelector(".totum-open-right");
  const button = column.querySelector(".totum-open-voice button");
  const b = box(button);
  const hit = document.elementFromPoint((b.left + b.right) / 2, (b.top + b.bottom) / 2);
  return {
    window: { width: innerWidth, height: innerHeight },
    column: box(column),
    overflow: column.scrollWidth - column.clientWidth,
    text: box(column.querySelector(".totum-open-voice p")),
    button: { ...b, label: button.textContent, reachable: hit === button },
    input: box(column.querySelector("input[type=text]")),
    outside: [...column.querySelectorAll("*")].filter((e) => e.getBoundingClientRect().right > column.getBoundingClientRect().right + 0.5).map((e) => e.className),
  };
})()`;

async function run() {
  const window = new BrowserWindow({
    ...islandBounds(DISPLAY, { width: 124, height: 34 }),
    show: false,
    frame: false,
    webPreferences: { preload: arg("preload")!, sandbox: true, contextIsolation: true, backgroundThrottling: false },
  });
  ipcMain.on("size", (_event, size: IslandSize) => window.setBounds(islandBounds(DISPLAY, size)));
  window.webContents.on("console-message", ({ level, message }) => level === "error" && console.log(`page: ${message}`));
  await window.loadFile(arg("page")!);
  const js = (code: string) => window.webContents.executeJavaScript(code) as Promise<unknown>;
  const settle = () => new Promise((r) => setTimeout(r, 600));
  await js(`document.querySelector('button[aria-label="Open Totum"]').click()`);
  // On a busy PC the open view takes longer than a fixed wait. If it never comes, the test's width check says so.
  for (let i = 0; i < 100 && ((await js("innerWidth")) as number) < 400; i++) await new Promise((r) => setTimeout(r, 100));
  const out: Record<string, unknown> = {};
  for (const [name, status] of Object.entries(STATES)) {
    window.webContents.send("models", status);
    await settle();
    out[name] = await js(measure);
    const shots = arg("shots");
    if (shots) {
      mkdirSync(shots, { recursive: true });
      writeFileSync(join(shots, `${name}.png`), (await window.webContents.capturePage()).toPNG());
    }
  }
  return out;
}

app.whenReady().then(run).then(
  (result) => (console.log(`HARNESS_RESULT ${JSON.stringify(result)}`), app.exit(0)),
  (error: unknown) => (console.log(`HARNESS_ERROR ${String(error)}`), app.exit(1)),
);
