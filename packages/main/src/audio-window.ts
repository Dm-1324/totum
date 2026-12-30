// The audio page (ADR 0017): the one window that may use the microphone, and
// only while main has asked for it. Otherwise locked down like the agent.
import { dirname } from "node:path";
import { AUDIO_PORT_CHANNEL, AUDIO_SOUND_CHANNEL, type Log } from "@totum/shared";
import { session, type BrowserWindowConstructorOptions, type MessagePortMain, type Session } from "electron";
import { createHiddenPage, hiddenWindowOptions, onlyOwnFiles, type HiddenPage } from "./hidden-page.js";

/** In-memory session used only by the audio window (no "persist:" prefix). */
export const AUDIO_PARTITION = "totum-audio";

export const audioWindowOptions = (preloadPath: string): BrowserWindowConstructorOptions =>
  hiddenWindowOptions(preloadPath, AUDIO_PARTITION);

const hardened = new WeakSet<Session>();

/** `micWanted`: is main asking for the microphone right now? Never the camera or the screen. */
export function hardenAudioSession(ses: Session, audioDir: string, micWanted: () => boolean, log: Log): void {
  if (hardened.has(ses)) return;
  hardened.add(ses);
  onlyOwnFiles("audio", ses, audioDir, log);
  ses.setPermissionRequestHandler((_contents, permission, callback, details) => {
    const types = "mediaTypes" in details ? details.mediaTypes : undefined;
    const micOnly = permission === "media" && types?.length === 1 && types[0] === "audio";
    const allowed = micOnly && micWanted();
    if (!allowed) log("warn", "main: refused the audio page a permission", { permission, types });
    callback(allowed);
  });
  ses.setPermissionCheckHandler((_contents, permission, _origin, details) =>
    permission === "media" && details.mediaType === "audio" && micWanted(),
  );
  ses.setDisplayMediaRequestHandler(null);
}

export interface AudioChildOptions {
  /** out/audio/index.html */
  pagePath: string;
  /** out/audio-preload/audio.cjs */
  preloadPath: string;
  micWanted: () => boolean;
  log: Log;
}

export interface AudioChild extends HiddenPage {
  /** Hands the page the port its sound goes to. */
  sendSoundTo(port: MessagePortMain): void;
}

export function createAudioChild({ pagePath, preloadPath, micWanted, log }: AudioChildOptions): AudioChild {
  hardenAudioSession(session.fromPartition(AUDIO_PARTITION), dirname(pagePath), micWanted, log);
  const page = createHiddenPage({ name: "audio", window: audioWindowOptions(preloadPath), pagePath, portChannel: AUDIO_PORT_CHANNEL, log });
  return Object.assign(page, {
    sendSoundTo: (port: MessagePortMain) => page.webContents.postMessage(AUDIO_SOUND_CHANNEL, null, [port]),
  });
}
