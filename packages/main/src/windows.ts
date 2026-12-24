// The two windows the user sees: the island, and a normal window for the Log
// and Grants. Both are sandboxed, load only our renderer page and go nowhere else.
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, Menu, nativeImage, Tray } from "electron";
import type { TrustedRenderer } from "./sender.js";

export interface UiWindow {
  window: BrowserWindow;
  trusted: TrustedRenderer;
}

function uiWindow(options: Electron.BrowserWindowConstructorOptions, hash = ""): UiWindow {
  const window = new BrowserWindow({
    ...options,
    webPreferences: {
      preload: join(import.meta.dirname, "../preload/index.cjs"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // electron-vite sets this in dev (never honoured when packaged); in a build the renderer is a local file.
  const devUrl = app.isPackaged ? undefined : process.env["ELECTRON_RENDERER_URL"];
  const url = devUrl ?? pathToFileURL(join(import.meta.dirname, "../renderer/index.html")).href;
  const trusted = { webContentsId: window.webContents.id, url };

  // The window only ever shows our page: no navigation, no pop-ups.
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  void window.loadURL(url + hash);
  return { window, trusted };
}

export function createIslandWindow(): UiWindow {
  const island = uiWindow({
    width: 188,
    height: 88,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
  });
  island.window.setAlwaysOnTop(true, "screen-saver");
  // Never steal focus at startup.
  island.window.once("ready-to-show", () => island.window.showInactive());
  return island;
}

export const LOG_SIZE = { width: 760, height: 520 };

export function createLogWindow(bounds: Electron.Rectangle): UiWindow {
  return uiWindow({ ...bounds, title: "Totum log", autoHideMenuBar: true }, "#log");
}

/** A 16x16 pill with two eyes, drawn here so there is no image file to ship. */
function trayIcon(): Electron.NativeImage {
  const size = 16;
  const pixels = Buffer.alloc(size * size * 4); // BGRA
  for (let y = 4; y < 12; y++) {
    for (let x = 0; x < size; x++) {
      const corner = (x === 0 || x === size - 1) && (y === 4 || y === 11);
      if (corner) continue;
      const eye = (x === 5 || x === 6 || x === 9 || x === 10) && y >= 6 && y < 10;
      pixels.set(eye ? [255, 255, 255, 255] : [15, 11, 11, 255], (y * size + x) * 4);
    }
  }
  return nativeImage.createFromBitmap(pixels, { width: size, height: size });
}

/** With no ordinary window left, the tray is how to reach the Log and quit. */
export function createTray(actions: { open: () => void; log: () => void }): Tray {
  const tray = new Tray(trayIcon());
  tray.setToolTip("Totum");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Totum", click: actions.open },
      { label: "Log", click: actions.log },
      { type: "separator" },
      { label: "Quit Totum", click: () => app.quit() },
    ]),
  );
  tray.on("click", actions.open);
  return tray;
}
