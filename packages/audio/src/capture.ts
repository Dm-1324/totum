import { FRAME_SAMPLES, SAMPLE_RATE } from "@totum/shared";
import type { Capture } from "./mic.js";

const WORKLET_URL = "./worklet.js";

/** The default microphone, with Chromium's echo cancellation so Totum doesn't hear itself. */
export async function openMicrophone(frame: (sound: Int16Array) => void, lost: () => void): Promise<Capture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: false,
  });
  const tracks = stream.getTracks();
  let context: AudioContext | undefined;
  const stop = () => {
    for (const track of tracks) track.stop();
    void context?.close().catch(() => {});
  };
  try {
    // The context's rate makes Chromium resample the device for us.
    context = new AudioContext({ sampleRate: SAMPLE_RATE });
    await context.audioWorklet.addModule(WORKLET_URL);
    const node = new AudioWorkletNode(context, "totum-frames", {
      numberOfInputs: 1,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: "explicit",
      processorOptions: { frameSamples: FRAME_SAMPLES },
    });
    node.port.onmessage = (event: MessageEvent<Int16Array>) => frame(event.data);
    context.createMediaStreamSource(stream).connect(node);
    for (const track of tracks) track.addEventListener("ended", lost);
    return { stop };
  } catch (error) {
    stop();
    throw error;
  }
}
