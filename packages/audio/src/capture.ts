import { FRAME_SAMPLES, SAMPLE_RATE } from "@totum/shared";
import type { Capture } from "./mic.js";

const WORKLET_URL = "./worklet.js";

/**
 * Chromium stops its audio service after a few idle seconds, and starting it again
 * takes ~0.15 s. Asking for the list of devices keeps it up without opening one.
 */
const KEEP_AWAKE_MS = 3_000;
let awake: ReturnType<typeof setInterval> | undefined;
const listDevices = () => void navigator.mediaDevices.enumerateDevices().catch(() => {});

/** Everything but the microphone, ready before the key is pressed. */
let ready: Promise<AudioContext> | undefined;

/**
 * Builds the sound graph and wakes the audio service. Doing this at the key press
 * lost the first sound of a short command: "Close Notepad" was read as "Loes
 * Notepad". It opens no device: no microphone, and no speaker either.
 */
export function prepare(): Promise<AudioContext> {
  return (ready ??= (async () => {
    listDevices();
    awake ??= setInterval(listDevices, KEEP_AWAKE_MS);
    // The context's rate makes Chromium resample the device for us.
    const context = new AudioContext({ sampleRate: SAMPLE_RATE, sinkId: { type: "none" } } as AudioContextOptions);
    await context.audioWorklet.addModule(WORKLET_URL);
    return context;
  })().catch((error: unknown) => {
    // Tried again at the next key press.
    ready = undefined;
    throw error;
  }));
}

/** The default microphone, with Chromium's echo cancellation so Totum doesn't hear itself. */
export async function openMicrophone(frame: (sound: Int16Array) => void, lost: () => void): Promise<Capture> {
  const preparing = prepare();
  // Handled below; a refused microphone must not leave it unhandled.
  preparing.catch(() => {});
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
  const tracks = stream.getTracks();
  let node: AudioWorkletNode | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  const stop = () => {
    for (const track of tracks) track.stop();
    source?.disconnect();
    if (!node) return;
    node.port.onmessage = null;
    // The graph stays for the next time, so this part has to be told to end.
    node.port.postMessage("end");
  };
  try {
    const context = await preparing;
    if (context.state !== "running") await context.resume();
    node = new AudioWorkletNode(context, "totum-frames", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
      processorOptions: { frameSamples: FRAME_SAMPLES },
    });
    node.port.onmessage = (event: MessageEvent<Int16Array>) => frame(event.data);
    source = context.createMediaStreamSource(stream);
    source.connect(node);
    for (const track of tracks) track.addEventListener("ended", lost);
    return { stop };
  } catch (error) {
    stop();
    ready = undefined;
    throw error;
  }
}
