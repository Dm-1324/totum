// @totum/audio: the hidden page that holds the microphone (ADR 0017). It opens
// and closes it when main says so and passes the sound on to the speech process.
// It keeps no sound, sees no text and can reach nothing else.
import { AUDIO_PORT_CHANNEL, AUDIO_SOUND_CHANNEL, MainToAudio, type MicState } from "@totum/shared";
import { openMicrophone, prepare } from "./capture.js";
import { Mic } from "./mic.js";

let control: MessagePort | undefined;
let soundPort: MessagePort | undefined;

const mic = new Mic(
  openMicrophone,
  // With nobody listening, sound is dropped here.
  (frame) => soundPort?.postMessage(frame),
  (state: MicState) => control?.postMessage(state),
);

void prepare().catch((error: unknown) => console.warn("the sound graph couldn't be prepared", String(error)));

window.addEventListener("message", (event) => {
  // Only our preload posts to this page: it has no frames and opens no windows.
  if (event.source !== window) return;
  const [port] = event.ports;
  if (!port) return;
  if (event.data === AUDIO_PORT_CHANNEL && !control) {
    control = port;
    port.onmessage = ({ data }) => {
      const message = MainToAudio.safeParse(data);
      if (!message.success) return console.warn("ignored an invalid message");
      if (message.data.type === "mic.open") void mic.open();
      else mic.close();
    };
  } else if (event.data === AUDIO_SOUND_CHANNEL) {
    // A restarted speech process gets a new port.
    soundPort?.close();
    soundPort = port;
    port.start();
  }
});
