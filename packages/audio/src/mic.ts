// The microphone. Open means a live track exists; closed means every track is
// stopped, so Windows' own microphone icon goes off too.
import type { MicProblem, MicState } from "@totum/shared";

/** A running capture; stop() ends its tracks. */
export interface Capture {
  stop(): void;
}
/** Opens the device and calls `frame` for each piece of sound; `lost` if the device goes away. */
export type OpenCapture = (frame: (sound: Int16Array) => void, lost: () => void) => Promise<Capture>;

export function problemOf(error: unknown): MicProblem {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "no_device";
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "failed";
}

export class Mic {
  #capture: Capture | undefined;
  /** Bumped by every open and close: a device that opens late, after a close, is stopped unheard. */
  #turn = 0;
  #wanted = false;

  constructor(
    private readonly openCapture: OpenCapture,
    private readonly sound: (frame: Int16Array) => void,
    private readonly report: (state: MicState) => void,
  ) {}

  async open(): Promise<void> {
    if (this.#wanted) return;
    this.#wanted = true;
    const turn = ++this.#turn;
    const current = () => turn === this.#turn;
    try {
      const capture = await this.openCapture(
        (frame) => {
          if (current()) this.sound(frame);
        },
        () => {
          if (current()) this.#end("no_device");
        },
      );
      if (!current()) return capture.stop();
      this.#capture = capture;
      this.report({ type: "mic.state", open: true });
    } catch (error) {
      if (current()) this.#end(problemOf(error));
    }
  }

  /** Always answers with the state, so main knows the microphone is off. */
  close(): void {
    this.#end();
  }

  #end(problem?: MicProblem): void {
    this.#turn++;
    this.#wanted = false;
    this.#capture?.stop();
    this.#capture = undefined;
    this.report({ type: "mic.state", open: false, ...(problem ? { problem } : {}) });
  }
}
