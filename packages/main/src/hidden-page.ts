// A hidden, sandboxed page run as a supervised child: the agent (ADR 0004) and
// the audio page (ADR 0017). Main talks to it over one MessagePort, handed in
// by its preload. This module owns the lockdown both share, and adapts the
// window to the supervisor's Child so restarts, timeouts and clean quit work.
import type { Log } from "@totum/shared";
import {
  BrowserWindow,
  MessageChannelMain,
  type BrowserWindowConstructorOptions,
  type MessagePortMain,
  type Session,
  type WebContents,
} from "electron";
import { isAllowedAgentRequest } from "./agent-request.js";
import type { Child } from "./supervisor.js";

export function hiddenWindowOptions(preloadPath: string, partition: string): BrowserWindowConstructorOptions {
  return {
    show: false,
    webPreferences: {
      preload: preloadPath,
      partition,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      nodeIntegrationInSubFrames: false,
      webviewTag: false,
      backgroundThrottling: false,
      spellcheck: false,
      devTools: false,
      enableWebSQL: false,
      navigateOnDragDrop: false,
    },
  };
}

/** Second layer behind the page CSP: the session cancels every request except the page's own files. */
export function onlyOwnFiles(name: string, ses: Session, dir: string, log: Log): void {
  ses.webRequest.onBeforeRequest((details, callback) => {
    const allowed = isAllowedAgentRequest(details.url, dir);
    if (!allowed) log("warn", `main: blocked ${name} request`, { scheme: schemeOf(details.url) });
    callback({ cancel: !allowed });
  });
}

function schemeOf(url: string): string {
  const colon = url.indexOf(":");
  return colon > 0 ? url.slice(0, colon) : "(none)";
}

export interface HiddenPageOptions {
  /** Names it in logs. */
  name: string;
  window: BrowserWindowConstructorOptions;
  pagePath: string;
  /** The preload channel that hands over the control port. */
  portChannel: string;
  log: Log;
}

/** The supervisor's view of the page, plus its webContents for tests. */
export interface HiddenPage extends Child {
  readonly webContents: WebContents;
}

const CONSOLE_LEVEL = { warning: "warn", error: "error" } as const;

/**
 * Creates the window. "Spawned" means the page loaded and holds its
 * port; a crash, failed load or destroyed window counts as exit; kill()
 * destroys the window, which ends its renderer process.
 */
export function createHiddenPage({ name, window, pagePath, portChannel, log }: HiddenPageOptions): HiddenPage {
  const win = new BrowserWindow(window);
  const contents = win.webContents;
  const spawnListeners: Array<() => void> = [];
  const messageListeners: Array<(message: unknown) => void> = [];
  const exitListeners: Array<(code: number) => void> = [];
  let port: MessagePortMain | undefined;
  let exited = false;

  const exit = (code: number) => {
    if (exited) return;
    exited = true;
    port?.close();
    if (!win.isDestroyed()) win.destroy();
    for (const listener of exitListeners) listener(code);
  };

  // The window only ever shows this page.
  contents.on("will-navigate", (event) => event.preventDefault());
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.setWindowOpenHandler(() => ({ action: "deny" }));

  contents.on("console-message", (details) => {
    const level = details.level === "warning" || details.level === "error" ? CONSOLE_LEVEL[details.level] : "info";
    log(level, `${name}: ${details.message}`);
  });
  contents.on("preload-error", (_event, _path, error) => {
    log("error", `main: ${name} preload failed`, { error: String(error) });
    exit(-1);
  });
  contents.on("did-fail-load", (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (!isMainFrame) return;
    log("error", `main: ${name} page failed to load`, { errorCode, errorDescription });
    exit(-2);
  });
  contents.on("render-process-gone", (_event, details) => {
    log("error", `main: ${name} renderer gone`, { reason: details.reason, exitCode: details.exitCode });
    exit(details.exitCode === 0 ? -3 : details.exitCode);
  });
  win.on("closed", () => exit(0));

  contents.once("did-finish-load", () => {
    if (exited) return;
    const { port1, port2 } = new MessageChannelMain();
    port = port1;
    port1.on("message", (event) => {
      for (const listener of messageListeners) listener(event.data);
    });
    port1.start();
    contents.postMessage(portChannel, null, [port2]);
    for (const listener of spawnListeners) listener();
  });

  win.loadFile(pagePath).catch(() => {
    // Reported through did-fail-load.
  });

  return {
    webContents: contents,
    get pid() {
      if (exited || contents.isDestroyed()) return undefined;
      const pid = contents.getOSProcessId();
      return pid > 0 ? pid : undefined;
    },
    postMessage: (message) => {
      if (!port) throw new Error(`${name} port not ready`);
      port.postMessage(message);
    },
    kill: () => exit(0),
    onSpawn: (listener) => spawnListeners.push(listener),
    onMessage: (listener) => messageListeners.push(listener),
    onExit: (listener) => exitListeners.push(listener),
  };
}
