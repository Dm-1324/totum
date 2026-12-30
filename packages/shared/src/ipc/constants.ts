// Plain constants with no zod import, so the preload and renderer can use
// them without bundling the schemas.

/** Longest message text accepted at any process boundary, in UTF-16 code units. */
export const MAX_TEXT_LENGTH = 10_000;

/** The host's command-line argument carrying its database path: `--db=<path>`. */
export const HOST_DB_ARG = "--db=";
export const hostDbArg = (path: string): string => HOST_DB_ARG + path;

/** The user's roaming AppData folder (app.getPath("appData")), for the Start-menu index. */
export const HOST_APPDATA_ARG = "--appdata=";
export const hostAppDataArg = (path: string): string => HOST_APPDATA_ARG + path;

/** The real Documents, Downloads and Desktop folders (app.getPath), the only ones the files capabilities see. */
export const HOST_FOLDER_ARGS = { Documents: "--documents=", Downloads: "--downloads=", Desktop: "--desktop=" } as const;

/** ui -> main request/reply channel; see chat.ts. */
export const CHAT_SEND = "chat.send";
/** ui -> main: start a new conversation (restarts the agent with an empty memory). */
export const CHAT_RESET = "chat.reset";

/** main -> ui events and ui -> main request/reply channels for permissions, the log and grants; see ui.ts. */
export const PERMISSION_ASK = "permission.ask";
export const PERMISSION_CLOSED = "permission.closed";
export const PERMISSION_ANSWER = "permission.answer";
export const AUDIT_LIST = "audit.list";
export const AUDIT_UNDO = "audit.undo";
export const GRANTS_LIST = "grants.list";
export const GRANTS_REVOKE = "grants.revoke";

/**
 * main -> agent preload -> agent page: hands over the MessagePort that carries
 * MainToAgent / AgentToMain (see agent.ts). The handshake has no payload; the
 * port is the only thing transferred, and the page accepts only the first one.
 */
export const AGENT_PORT_CHANNEL = "agent.port";

/** The island: main -> ui events and ui -> main request/reply channels; see island.ts. */
export const ISLAND_STEP = "island.step";
export const ISLAND_LOOK = "island.look";
export const ISLAND_OPEN = "island.open";
export const ISLAND_SIZE = "island.size";
export const LOG_OPEN = "log.open";
export const TASK_STOP = "task.stop";
export const PERMISSION_SHOWN = "permission.shown";
/** ui -> main: which shortcut opens Totum, and whether Windows gave it to us. */
export const HOTKEY_STATUS = "hotkey.status";
/** "Speak replies": ui -> main requests to read, set and silence it; main -> ui event while Totum talks. */
export const SPEECH_GET = "speech.get";
export const SPEECH_SET = "speech.set";
export const SPEECH_STOP = "speech.stop";
export const SPEECH_CHANGED = "speech.changed";

/**
 * main -> audio page preload -> audio page (ADR 0017): the control port, and the port
 * that carries sound straight to the speech process. Only the ports are transferred.
 */
export const AUDIO_PORT_CHANNEL = "audio.port";
export const AUDIO_SOUND_CHANNEL = "audio.sound";
/** Voice: ui -> main request for the current state; main -> ui event when it changes. */
export const VOICE_GET = "voice.get";
export const VOICE_STATE = "voice.state";
/** main -> ui event: what the user said. */
export const VOICE_HEARD = "voice.heard";
/** Speech models: ui -> main requests to read their state and to download them; main -> ui event. */
export const MODELS_GET = "models.get";
export const MODELS_DOWNLOAD = "models.download";
export const MODELS_CANCEL = "models.cancel";
export const MODELS_STATE = "models.state";
/** The speech process's command line: where the native engine and the models are. */
export const SPEECH_NATIVE_ARG = "--native=";
export const SPEECH_MODELS_ARG = "--models=";
