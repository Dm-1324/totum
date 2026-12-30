/// <reference lib="dom" />
// Preload for the hidden audio window (ADR 0017). Its only job: hand two
// MessagePorts from main to the page, one for control, one for sound. It
// exposes nothing: no contextBridge API, no ipcRenderer, no other channel.
import { AUDIO_PORT_CHANNEL, AUDIO_SOUND_CHANNEL } from "@totum/shared";
import { ipcRenderer } from "electron";

for (const channel of [AUDIO_PORT_CHANNEL, AUDIO_SOUND_CHANNEL]) {
  ipcRenderer.on(channel, (event) => {
    const [port] = event.ports;
    if (port) window.postMessage(channel, "*", [port]);
  });
}
