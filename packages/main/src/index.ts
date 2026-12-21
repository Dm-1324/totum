// @totum/main: Electron main process: windows, hotkey, push-to-talk, IPC routing, utility processes.
import { join } from "node:path";
import {
  AUDIT_LIST,
  AUDIT_UNDO,
  CHAT_RESET,
  CHAT_SEND,
  GRANTS_LIST,
  GRANTS_REVOKE,
  ISLAND_SIZE,
  ISLAND_STEP,
  LOG_OPEN,
  PERMISSION_SHOWN,
  TASK_STOP,
  hostAppDataArg,
  hostDbArg,
  type Log,
  ISLAND_OPEN,
  PERMISSION_ANSWER,
  PERMISSION_ASK,
  PERMISSION_CLOSED,
} from "@totum/shared";
import {
  app,
  globalShortcut,
  ipcMain,
  Notification,
  screen,
  session,
  type IpcMainInvokeEvent,
  type Tray,
} from "electron";
import { AgentClient } from "./agent-client.js";
import { createAgentChild } from "./agent-window.js";
import { handleChatReset, handleChatSend } from "./chat.js";
import { HostClient } from "./host-client.js";
import { IslandController, REST_SIZE } from "./island-window.js";
import { PermissionBroker } from "./permissions.js";
import {
  abandonTask,
  trustFor,
  handleAskShown,
  handleAuditList,
  handleIslandSize,
  handleOpenLog,
  handleTaskStop,
  type IslandDeps,
  handleAuditUndo,
  handleGrantsList,
  handleGrantsRevoke,
  handlePermissionAnswer,
  relayCapabilityRefused,
  relayCapabilityRequest,
  relayModelRequest,
  AgentTaint,
  ModelBudget,
  type UiDeps,
} from "./router.js";
import type { SenderInfo, TrustedRenderer } from "./sender.js";
import { Supervisor } from "./supervisor.js";
import { forkUtility } from "./utility.js";
import { createIslandWindow, createLogWindow, createTray, type UiWindow } from "./windows.js";

const HOTKEY = "Control+Alt+Space";

const log: Log = (level, message, data) => console[level](message, data ?? "");

const taint = new AgentTaint();
const modelBudget = new ModelBudget();

const agentClient = new AgentClient({
  post: (message) => agent.post(message),
  log,
  onCapabilityRequest: (message) => relayCapabilityRequest(message, {
      agent: agentClient,
      host: hostClient,
      taint,
      log,
      step: (label) => void toIsland(ISLAND_STEP, { label }),
    }),
  onCapabilityRefused: (message) => relayCapabilityRefused(message, { agent: agentClient, host: hostClient }),
  // A timed-out task may still be running in the agent: replace it so it can't act later.
  onTimeout: (taskId) => {
    abandonTask(taskId, { host: hostClient, broker });
    void agent.restart("The agent took too long and is restarting.");
  },
  onModelRequest: (message) =>
    relayModelRequest(message, { agent: agentClient, host: hostClient, budget: modelBudget, log }),
});

/** The island: the only window main takes chat and permission answers from. */
let island: UiWindow | undefined;
let controller: IslandController | undefined;
/** The Log and Grants window, when open. It may read and undo, never chat or approve. */
let logView: UiWindow | undefined;
let tray: Tray | undefined;
/** A full-screen app hides the island, unless it has a question or the user summoned it. */
let fullscreen = false;
let summoned = false;

const toIsland = (channel: string, payload: unknown): boolean => {
  const window = island?.window;
  if (!window || window.isDestroyed() || window.webContents.isLoading()) return false;
  window.webContents.send(channel, payload);
  return true;
};

const broker = new PermissionBroker({
  answer: (id, decision) => {
    if (!hostClient.answer(id, decision)) log("warn", "main: host gone before the user's answer arrived", { id });
  },
  show: (payload) => toIsland(PERMISSION_ASK, payload),
  closed: (id) => void toIsland(PERMISSION_CLOSED, { id }),
  hold: () => agentClient.hold(),
  log,
});

const hostClient = new HostClient({
  post: (message) => host.post(message),
  log,
  onAsk: (id, ask) => broker.open(id, ask),
  // Host keeps reminders and their timers; main only shows them.
  onReminder: (reminder) => {
    if (!Notification.isSupported()) return log("warn", "main: notifications unsupported; reminder not shown");
    const title = reminder.late ? "Totum reminder (missed while closed)" : "Totum reminder";
    new Notification({ title, body: reminder.text }).show();
  },
  onDown: () => broker.dropAll(),
  onFullscreen: (active) => {
    fullscreen = active;
    summoned = false;
  },
});

const agent = new Supervisor({
  name: "agent",
  // A hidden sandboxed renderer, not a utility process (ADR 0004).
  spawn: () =>
    createAgentChild({
      pagePath: join(import.meta.dirname, "../agent/index.html"),
      preloadPath: join(import.meta.dirname, "../agent-preload/agent.cjs"),
      log,
    }),
  log,
  onMessage: (message) => agentClient.receive(message),
  onUp: () => {
    // A fresh agent process starts with no memory of anything it read.
    taint.reset();
    agentClient.markUp();
  },
  onDown: (reason) => {
    // Before markDown forgets which task it was.
    abandonTask(agentClient.taskId(), { host: hostClient, broker });
    agentClient.markDown(reason);
  },
});

const host = new Supervisor({
  name: "host",
  // Host has no `app`, so main tells it where its database lives.
  spawn: () =>
    forkUtility(join(import.meta.dirname, "host.js"), "Totum host", [
      hostDbArg(join(app.getPath("userData"), "totum.db")),
      hostAppDataArg(app.getPath("appData")),
    ]),
  log,
  onMessage: (message) => hostClient.receive(message),
  onUp: () => hostClient.markUp(),
  onDown: (reason) => hostClient.markDown(reason),
});

function showIsland(): void {
  const created = createIslandWindow();
  island = created;
  const win = created.window;
  // A reload drops the page's dialogs; show the open questions again.
  win.webContents.on("did-finish-load", () => broker.reshow());
  controller = new IslandController({
    window: {
      isDestroyed: () => win.isDestroyed(),
      setBounds: (bounds) => win.setBounds(bounds),
      setIgnoreMouseEvents: (ignore, options) => win.setIgnoreMouseEvents(ignore, options),
      send: (channel, payload) => void toIsland(channel, payload),
      hide: () => win.hide(),
      showInactive: () => win.showInactive(),
    },
    cursor: () => screen.getCursorScreenPoint(),
    displayNearest: (point) => screen.getDisplayNearestPoint(point),
    visible: () => !fullscreen || summoned || broker.openCount > 0,
    onShown: () => broker.shownAll(),
  });
  controller.start();
  // The hidden agent window doesn't count: closing the island quits the app.
  win.on("closed", () => {
    controller?.stop();
    island = undefined;
    app.quit();
  });
}

/** The hotkey and the tray: bring the island forward with the message box ready. */
function openIsland(): void {
  if (!island || island.window.isDestroyed()) return;
  summoned = true;
  island.window.show();
  island.window.focus();
  toIsland(ISLAND_OPEN, {});
}

function openLogWindow(): void {
  if (logView && !logView.window.isDestroyed()) return logView.window.focus();
  logView = createLogWindow();
  logView.window.on("closed", () => (logView = undefined));
}

function senderInfo(event: IpcMainInvokeEvent): SenderInfo {
  const frame = event.senderFrame;
  return {
    webContentsId: event.sender.id,
    isMainFrame: frame !== null && frame.parent === null,
    url: frame?.url,
  };
}

ipcMain.handle(CHAT_SEND, (event, raw: unknown) =>
  handleChatSend(senderInfo(event), raw, { agent: agentClient, log, trusted: () => island?.trusted }),
);

ipcMain.handle(CHAT_RESET, (event, raw: unknown) =>
  handleChatReset(senderInfo(event), raw, {
    restartAgent: () => agent.restart("New conversation: the agent is restarting."),
    log,
    trusted: () => island?.trusted,
  }),
);

const islandDeps: IslandDeps = {
  trusted: () => island?.trusted,
  broker,
  host: hostClient,
  agent: agentClient,
  restartAgent: (reason) => agent.restart(reason),
  resize: (size) => {
    // Back at rest: a summoned island may hide again.
    if (size.width === REST_SIZE.width && size.height === REST_SIZE.height) summoned = false;
    controller?.resize(size);
  },
  openLog: openLogWindow,
  log,
};
ipcMain.handle(ISLAND_SIZE, (event, raw: unknown) => handleIslandSize(senderInfo(event), raw, islandDeps));
ipcMain.handle(LOG_OPEN, (event, raw: unknown) => handleOpenLog(senderInfo(event), raw, islandDeps));
ipcMain.handle(PERMISSION_SHOWN, (event, raw: unknown) => handleAskShown(senderInfo(event), raw, islandDeps));
ipcMain.handle(TASK_STOP, (event, raw: unknown) => handleTaskStop(senderInfo(event), raw, islandDeps));

const uiDeps: UiDeps = { trusted: () => island?.trusted, broker, host: hostClient, log };
ipcMain.handle(PERMISSION_ANSWER, (event, raw: unknown) => handlePermissionAnswer(senderInfo(event), raw, uiDeps));
/** The Log and Grants are readable from either window (trustFor); everything else only from the island. */
const viewDeps = (event: IpcMainInvokeEvent, channel: string): UiDeps => ({
  ...uiDeps,
  trusted: () => trustFor(channel, event.sender.id, island?.trusted, logView?.trusted),
});
ipcMain.handle(AUDIT_LIST, (event, raw: unknown) => handleAuditList(senderInfo(event), raw, viewDeps(event, AUDIT_LIST)));
ipcMain.handle(AUDIT_UNDO, (event, raw: unknown) => handleAuditUndo(senderInfo(event), raw, viewDeps(event, AUDIT_UNDO)));
ipcMain.handle(GRANTS_LIST, (event, raw: unknown) => handleGrantsList(senderInfo(event), raw, viewDeps(event, GRANTS_LIST)));
ipcMain.handle(GRANTS_REVOKE, (event, raw: unknown) => handleGrantsRevoke(senderInfo(event), raw, viewDeps(event, GRANTS_REVOKE)));

void app.whenReady().then(() => {
  // Windows shows notifications (reminders) only for an app with an id; in dev, the Electron binary's path.
  app.setAppUserModelId(app.isPackaged ? "com.totum.app" : process.execPath);
  // The UI window gets no permissions (camera, mic, notifications, ...).
  // Grant one only when a milestone needs it, and only to the trusted window.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);

  agent.start();
  host.start();
  showIsland();
  tray = createTray({ open: openIsland, log: openLogWindow });
  if (!globalShortcut.register(HOTKEY, openIsland)) {
    log("warn", "main: the hotkey is taken by another program; open Totum from the tray", { hotkey: HOTKEY });
  }
});

app.on("window-all-closed", () => {
  app.quit();
});

// Stop both utility processes and wait for them to exit before quitting,
// so nothing outlives the app.
let stopped = false;
app.on("will-quit", (event) => {
  if (stopped) return;
  event.preventDefault();
  globalShortcut.unregisterAll();
  controller?.stop();
  tray?.destroy();
  void Promise.all([agent.stop(), host.stop()]).finally(() => {
    stopped = true;
    app.quit();
  });
});
