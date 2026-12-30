// @totum/main: Electron main process: windows, hotkey, push-to-talk, IPC routing, utility processes.
import { join } from "node:path";
import {
  AUDIT_LIST,
  AUDIT_UNDO,
  CHAT_RESET,
  CHAT_SEND,
  GRANTS_LIST,
  GRANTS_REVOKE,
  HOST_FOLDER_ARGS,
  ISLAND_SIZE,
  ISLAND_STEP,
  LOG_OPEN,
  PERMISSION_SHOWN,
  TASK_STOP,
  hostAppDataArg,
  hostDbArg,
  type Log,
  HOTKEY_STATUS,
  ISLAND_OPEN,
  PERMISSION_ANSWER,
  PERMISSION_ASK,
  PERMISSION_CLOSED,
  SPEECH_CHANGED,
  SPEECH_GET,
  SPEECH_SET,
  SPEECH_STOP,
  MODELS_CANCEL,
  MODELS_DOWNLOAD,
  MODELS_GET,
  MODELS_STATE,
  type ModelsStatus,
  SPEECH_MODELS_ARG,
  SPEECH_NATIVE_ARG,
  SpeechToMain,
  VOICE_GET,
  VOICE_HEARD,
  type VoiceProblem,
  VOICE_STATE,
  DEFAULT_VOICE_KEY_SETTINGS,
} from "@totum/shared";
import {
  app,
  globalShortcut,
  ipcMain,
  MessageChannelMain,
  Notification,
  powerMonitor,
  screen,
  session,
  type IpcMainInvokeEvent,
  type Tray,
} from "electron";
import { AgentClient } from "./agent-client.js";
import { createAgentChild } from "./agent-window.js";
import { createAudioChild, type AudioChild } from "./audio-window.js";
import { handleChatReset, handleChatSend } from "./chat.js";
import { HostClient } from "./host-client.js";
import { DEFAULT_HOTKEY, registerHotkey, type HotkeyStatus } from "./hotkey.js";
import { centredOn, IslandController, REST_SIZE } from "./island-window.js";
import { PermissionBroker } from "./permissions.js";
import {
  abandonTask,
  trustFor,
  handleAskShown,
  handleAuditList,
  handleHotkeyStatus,
  handleIslandSize,
  handleOpenLog,
  handleTaskStop,
  handleSpeechSetting,
  handleSpeechStop,
  handleModels,
  handleVoiceGet,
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
import { bareEnv, forkUtility, type UtilityChild } from "./utility.js";
import { IslandVisibility } from "./visibility.js";
import { VoiceController } from "./voice.js";
import { createIslandWindow, createLogWindow, createTray, LOG_SIZE, type UiWindow } from "./windows.js";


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
      speak: (taskId, language) => broker.speak(taskId, language),
    }),
  onCapabilityRefused: (message) => relayCapabilityRefused(message, { agent: agentClient, host: hostClient }),
  // A timed-out task may still be running in the agent: replace it so it can't act later.
  onTimeout: () => void agent.restart("The agent took too long and is restarting."),
  // A finished task keeps no open question and runs nothing more.
  onSettled: (taskId) => abandonTask(taskId, { host: hostClient, broker }),
  onModelRequest: (message) =>
    relayModelRequest(message, { agent: agentClient, host: hostClient, budget: modelBudget, log }),
});

/** The island: the only window main takes chat and permission answers from. */
let island: UiWindow | undefined;
let controller: IslandController | undefined;
/** The Log and Grants window, when open. It may read and undo, never chat or approve. */
let logView: UiWindow | undefined;
let tray: Tray | undefined;
let hotkey: HotkeyStatus = { hotkey: DEFAULT_HOTKEY, registered: false };
const visibility = new IslandVisibility({
  log,
  needed: () => {
    if (broker.openCount > 0) return "a question";
    const { mode, mic, reading } = voice.status;
    if (mode !== "idle" || mic || reading) return "talking";
    return undefined;
  },
});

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
  show: (payload) => {
    if (!island || island.window.isDestroyed()) return false;
    // A new question appears where the user is; a queued one stays where they are reading.
    if (broker.openCount === 0) controller?.toCursor();
    // Still loading: the question waits, and did-finish-load shows it (reshow).
    toIsland(PERMISSION_ASK, payload);
    return true;
  },
  closed: (id) => void toIsland(PERMISSION_CLOSED, { id }),
  sources: () => taint.sources,
  hold: () => {
    const releases = [agentClient.hold(), hostClient.hold()];
    return () => releases.forEach((release) => release());
  },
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
  onSpeaking: (active) => void toIsland(SPEECH_CHANGED, { active }),
  onHold: (hold, cancelled) => {
    log("info", "main: hold.changed", { hold, cancelled });
    voice.held(hold, cancelled);
  },
  onModels: (status) => modelsChanged(status),
  onFullscreen: (active) => visibility.setFullscreen(active),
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
  onDown: (reason) => agentClient.markDown(reason),
});

const host = new Supervisor({
  name: "host",
  // Host has no `app`, so main tells it where its database lives.
  spawn: () =>
    forkUtility(join(import.meta.dirname, "host.js"), "Totum host", [
      hostDbArg(join(app.getPath("userData"), "totum.db")),
      hostAppDataArg(app.getPath("appData")),
      HOST_FOLDER_ARGS.Documents + app.getPath("documents"),
      HOST_FOLDER_ARGS.Downloads + app.getPath("downloads"),
      HOST_FOLDER_ARGS.Desktop + app.getPath("desktop"),
    ]),
  log,
  onMessage: (message) => hostClient.receive(message),
  onUp: () => hostClient.markUp(),
  onDown: (reason) => hostClient.markDown(reason),
});

const voice: VoiceController = new VoiceController({
  post: (message) => audio.post(message),
  speech: (message) => speech?.post(message) ?? false,
  blocked: voiceBlocked,
  hush: () => hostClient.stopSpeech(),
  heard: (text) => {
    // The island sends it on as if it was typed: same checks, same task flow.
    if (!toIsland(VOICE_HEARD, { text })) log("warn", "main: the island wasn't there to take what was said");
  },
  watchEscape: (on) => {
    if (on) globalShortcut.register("Escape", () => voice.cancel());
    else globalShortcut.unregister("Escape");
  },
  killPage: (reason) => void audio.restart(reason),
  // Now, not at the next cursor poll: the microphone opens right after this.
  showIsland: () => {
    visibility.summon();
    controller?.toCursor();
    controller?.tick();
  },
  changed: (status) => void toIsland(VOICE_STATE, status),
  keys: () => DEFAULT_VOICE_KEY_SETTINGS,
  log,
});

let audioChild: AudioChild | undefined;
let speechChild: UtilityChild | undefined;
/** Joins the microphone page to the speech process directly, so sound never passes through here. */
function connectSound(): void {
  if (audio.state !== "running" || speech?.state !== "running") return;
  const { port1, port2 } = new MessageChannelMain();
  audioChild?.sendSoundTo(port1);
  speechChild?.sendPort({ type: "speech.sound" }, port2);
}

/** The hidden page that holds the microphone (ADR 0017). */
const audio: Supervisor = new Supervisor({
  name: "audio",
  spawn: () =>
    (audioChild = createAudioChild({
      pagePath: join(import.meta.dirname, "../audio/index.html"),
      preloadPath: join(import.meta.dirname, "../audio-preload/audio.cjs"),
      micWanted: () => voice.mode !== "idle",
      log,
    })),
  log,
  onMessage: (message) => voice.receive(message),
  onUp: connectSound,
  onDown: () => voice.pageDown(),
});

/** The speech process (ADR 0018), started once host has checked the models. */
let speech: Supervisor | undefined;
let speechReady = false;
let models: ModelsStatus | undefined;

function voiceBlocked(): VoiceProblem | undefined {
  if (models?.state === "missing" || models?.state === "failed") return "no_models";
  if (models?.state === "downloading") return "downloading";
  if (speech?.state === "down") return "reader_failed";
  if (!speechReady) return "starting";
  return agentClient.pendingTaskIds().length > 0 ? "working" : undefined;
}

function modelsChanged(status: ModelsStatus): void {
  models = status;
  toIsland(MODELS_STATE, status);
  if (status.state !== "ready" || speech) return;
  speech = new Supervisor({
    name: "speech",
    spawn: () =>
      (speechChild = forkUtility(
        join(import.meta.dirname, "speech.js"),
        "Totum speech",
        [SPEECH_NATIVE_ARG + join(import.meta.dirname, "../native"), SPEECH_MODELS_ARG + status.dir],
        bareEnv(),
      )),
    log,
    onUp: connectSound,
    onDown: () => {
      speechReady = false;
      voice.speechDown();
    },
    onMessage: (raw) => {
      const message = SpeechToMain.safeParse(raw);
      if (!message.success) return log("warn", "main: dropped invalid message from speech");
      switch (message.data.type) {
        case "speech.partial":
        case "speech.final":
          return voice.read(message.data);
        case "speech.unexpected_sound":
          return voice.unexpectedSound();
        case "speech.ready":
          speechReady = true;
          return log("info", "main: speech is ready", { loadMs: message.data.loadMs });
        case "speech.engine":
          return log("info", "main: speech engine loaded", { version: message.data.version });
      }
    },
  });
  speech.start();
}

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
    visible: () => visibility.visible(),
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
  visibility.summon();
  controller?.toCursor();
  island.window.show();
  island.window.focus();
  toIsland(ISLAND_OPEN, {});
}

function openLogWindow(): void {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  if (logView && !logView.window.isDestroyed()) {
    const { window } = logView;
    if (window.isMinimized()) window.restore();
    // Already open on another monitor: bring it to the one the user is on.
    if (screen.getDisplayMatching(window.getBounds()).id !== display.id) {
      window.unmaximize();
      window.setBounds(centredOn(display, LOG_SIZE));
    }
    return window.focus();
  }
  logView = createLogWindow(centredOn(display, LOG_SIZE));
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
  handleChatSend(senderInfo(event), raw, { agent: agentClient, speech: hostClient, log, trusted: () => island?.trusted }),
);

ipcMain.handle(CHAT_RESET, (event, raw: unknown) =>
  handleChatReset(senderInfo(event), raw, {
    restartAgent: () => {
      hostClient.stopSpeech();
      return agent.restart("New conversation: the agent is restarting.");
    },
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
    // A task from a talk or a message may still be running behind the thinking face.
    if (size.width === REST_SIZE.width && size.height === REST_SIZE.height && agentClient.pendingTaskIds().length === 0) visibility.rested();
    controller?.resize(size);
  },
  openLog: openLogWindow,
  log,
};
ipcMain.handle(ISLAND_SIZE, (event, raw: unknown) => handleIslandSize(senderInfo(event), raw, islandDeps));
ipcMain.handle(LOG_OPEN, (event, raw: unknown) => handleOpenLog(senderInfo(event), raw, islandDeps));
ipcMain.handle(PERMISSION_SHOWN, (event, raw: unknown) => handleAskShown(senderInfo(event), raw, islandDeps));
ipcMain.handle(TASK_STOP, (event, raw: unknown) => handleTaskStop(senderInfo(event), raw, islandDeps));

ipcMain.handle(SPEECH_STOP, (event, raw: unknown) => handleSpeechStop(senderInfo(event), raw, islandDeps));

ipcMain.handle(VOICE_GET, (event, raw: unknown) =>
  handleVoiceGet(senderInfo(event), raw, { trusted: () => island?.trusted, log, status: () => voice.status }),
);

ipcMain.handle(HOTKEY_STATUS, (event, raw: unknown) =>
  handleHotkeyStatus(senderInfo(event), raw, { trusted: () => island?.trusted, log, status: () => hotkey }),
);

const uiDeps: UiDeps = { trusted: () => island?.trusted, broker, host: hostClient, log };
ipcMain.handle(SPEECH_GET, (event, raw: unknown) => handleSpeechSetting(SPEECH_GET, senderInfo(event), raw, uiDeps));
ipcMain.handle(SPEECH_SET, (event, raw: unknown) => handleSpeechSetting(SPEECH_SET, senderInfo(event), raw, uiDeps));
ipcMain.handle(MODELS_GET, (event, raw: unknown) => handleModels(MODELS_GET, senderInfo(event), raw, uiDeps));
ipcMain.handle(MODELS_DOWNLOAD, (event, raw: unknown) => handleModels(MODELS_DOWNLOAD, senderInfo(event), raw, uiDeps));
ipcMain.handle(MODELS_CANCEL, (event, raw: unknown) => handleModels(MODELS_CANCEL, senderInfo(event), raw, uiDeps));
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
  audio.start();
  showIsland();
  tray = createTray({ open: openIsland, log: openLogWindow });
  hotkey = registerHotkey((accelerator) => globalShortcut.register(accelerator, openIsland), process.env);
  if (!hotkey.registered) log("warn", "main: couldn't register the hotkey", { hotkey: hotkey.hotkey });
  if (!globalShortcut.register(DEFAULT_VOICE_KEY_SETTINGS.mute, () => voice.toggleMute())) {
    log("warn", "main: couldn't register the mute key");
  }
  // Two facts: a PC that wakes up is usually still locked.
  const away = { locked: false, asleep: false };
  const setAway = (change: Partial<typeof away>) => {
    Object.assign(away, change);
    log("info", "main: PC locked or asleep", { ...away });
    voice.setLocked(away.locked || away.asleep);
  };
  powerMonitor.on("lock-screen", () => setAway({ locked: true }));
  powerMonitor.on("unlock-screen", () => setAway({ locked: false }));
  powerMonitor.on("suspend", () => setAway({ asleep: true }));
  powerMonitor.on("resume", () => setAway({ asleep: false }));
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
  // Ahead of host's stop, so nothing keeps talking after Totum closes.
  hostClient.stopSpeech();
  voice.stop();
  controller?.stop();
  tray?.destroy();
  void Promise.all([agent.stop(), host.stop(), audio.stop(), speech?.stop()]).finally(() => {
    stopped = true;
    app.quit();
  });
});
