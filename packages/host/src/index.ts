// @totum/host: Utility process: permission engine, capabilities, audit log. The only package with OS access.
// Entry point when main forks this as an Electron utility process.
import { DEFAULT_VOICE_KEY_SETTINGS, HOST_APPDATA_ARG, HOST_DB_ARG, HOST_FOLDER_ARGS, type Log } from "@totum/shared";
import { AuditLog } from "./audit.js";
import { createTestCapabilities } from "./capabilities/test-capabilities.js";
import { openDb } from "./db.js";
import { PermissionEngine } from "./engine.js";
import { GrantStore } from "./grants.js";
import { type HostModel, HostHandler, readyMessage } from "./handler.js";
import { takeModelConfig, OpenAiCompatibleProvider, unconfiguredProvider } from "./model/openai-compatible.js";
import { SPEECH_MODELS } from "./models/catalogue.js";
import { ModelStore, modelsFolders } from "./models/store.js";
import { nodeFsProbe } from "./node-fs-probe.js";
import { watchFullscreen } from "./os/fullscreen.js";
import { watchHoldKeys } from "./os/hold-keys.js";
import { windowsVoice } from "./os/speech.js";
import { Speaker } from "./speaker.js";
import { Reminders } from "./capabilities/reminder-set.js";
import { productionCapabilities, windowsOs } from "./registry.js";

/** Set by the build: true in dev and test builds, false in production (electron.vite.config.ts). */
declare const __TOTUM_DEV__: boolean;

/** The part of Electron's process.parentPort we use. */
interface ParentPort {
  on(event: "message", listener: (event: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
}

const port = (process as unknown as { parentPort?: ParentPort }).parentPort;
if (!port) {
  throw new Error("host must run as an Electron utility process");
}

const log: Log = (level, message, data) => console[level](message, data ?? "");

const dbPath = process.argv.find((arg) => arg.startsWith(HOST_DB_ARG))?.slice(HOST_DB_ARG.length);
if (!dbPath) {
  throw new Error(`host needs ${HOST_DB_ARG}<path> from main`);
}
// If this throws (unreadable file, newer schema) the host exits and main's supervisor reports it.
const db = openDb(dbPath);
log("info", "host: database open");

// Test capabilities exist only in dev and test builds. Vite replaces the flag
// with a constant, so a production bundle drops the branch and the module.
const appData = process.argv.find((arg) => arg.startsWith(HOST_APPDATA_ARG))?.slice(HOST_APPDATA_ARG.length);
const argument = (prefix: string) => process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
const folders = {
  Documents: argument(HOST_FOLDER_ARGS.Documents),
  Downloads: argument(HOST_FOLDER_ARGS.Downloads),
  Desktop: argument(HOST_FOLDER_ARGS.Desktop),
};
// Reminder timers live here; main shows each one as a notification when it is due.
const reminders = new Reminders(db, (due) => port.postMessage({ type: "reminder.due", ...due }));
const capabilities = [...productionCapabilities(db, windowsOs(appData, folders), reminders), ...(__TOTUM_DEV__ ? createTestCapabilities(db) : [])];
const grants = new GrantStore(db);
const audit = new AuditLog(db);
const engine = new PermissionEngine({ capabilities, grants, audit, log, fs: nodeFsProbe });
log("info", "host: capabilities ready", { ids: engine.ids() });

// The model provider (ADR 0008): config from env, read here only; the key is then removed from it.
const modelConfig = takeModelConfig(process.env);
let model: HostModel;
if (modelConfig) {
  const provider = new OpenAiCompatibleProvider(modelConfig);
  model = { provider, label: provider.label };
  log("info", "host: model configured", provider.label);
  // A local model loads now, so the first request doesn't wait for a cold start. Remote: does nothing.
  void provider.warmUp().then((result) => {
    if (result) log(result.ok ? "info" : "warn", "host: model warm-up", result.ok ? { ok: true } : { code: result.code });
  });
} else {
  model = { provider: unconfiguredProvider, label: { host: "none", model: "none" } };
  log("warn", "host: no model configured (TOTUM_MODEL_BASE_URL, TOTUM_MODEL)");
}

const speaker = new Speaker(db, windowsVoice(), (active) => port.postMessage({ type: "speech.changed", active }), log);
const models = new ModelStore({
  folders: modelsFolders(),
  models: SPEECH_MODELS,
  changed: (status) => port.postMessage({ type: "models.changed", status }),
  log,
});
const handler = new HostHandler({ engine, grants, audit, log, model, speaker, models, post: (message) => port.postMessage(message) });
port.on("message", ({ data }) => handler.handle(data));
port.postMessage(readyMessage());
// After ready: reminders that came due while Totum was closed fire now, marked late.
reminders.start();
// Main hides the island while a full-screen app runs.
watchFullscreen({ log, onChange: (active) => port.postMessage({ type: "fullscreen.changed", active }) });
// The keys held to talk or dictate; main opens the microphone.
watchHoldKeys({
  keys: DEFAULT_VOICE_KEY_SETTINGS,
  log,
  onChange: (hold, cancelled) => {
    log("info", "host: hold.changed", { hold, cancelled });
    port.postMessage({ type: "hold.changed", hold, ...(cancelled ? { cancelled } : {}) });
  },
});
// Reads every model file once to check it; main starts the speech process when they are all right.
void models.check();
