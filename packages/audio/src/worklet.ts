// Runs on the audio thread: turns the microphone into frames for the page.
// Its own bundle (worklet.js), so it imports nothing from shared.
import { Framer } from "./framer.js";

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: unknown): void;

registerProcessor(
  "totum-frames",
  class extends AudioWorkletProcessor {
    readonly #framer: Framer;
    constructor(options: { processorOptions: { frameSamples: number } }) {
      super();
      this.#framer = new Framer(options.processorOptions.frameSamples);
    }
    process(inputs: Float32Array[][]): boolean {
      const samples = inputs[0]?.[0];
      if (samples) this.#framer.push(samples, (frame) => this.port.postMessage(frame, [frame.buffer]));
      return true;
    }
  },
);
