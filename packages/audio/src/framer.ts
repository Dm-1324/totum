/** Cuts a stream of float samples into fixed frames of 16-bit ones. Holds less than one frame. */
export class Framer {
  readonly #size: number;
  #frame: Int16Array;
  #filled = 0;

  constructor(size: number) {
    this.#size = size;
    this.#frame = new Int16Array(size);
  }

  push(samples: Float32Array, emit: (frame: Int16Array) => void): void {
    for (const sample of samples) {
      const clipped = Math.max(-1, Math.min(1, sample));
      this.#frame[this.#filled++] = Math.round(clipped * 32767);
      if (this.#filled === this.#size) {
        const full = this.#frame;
        this.#frame = new Int16Array(this.#size);
        this.#filled = 0;
        emit(full);
      }
    }
  }
}
