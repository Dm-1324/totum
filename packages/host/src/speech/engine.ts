// Speech to text (ADR 0018, 0020). Two models: Shruti writes Hindi and Hinglish,
// with Hindi in its own script; Parakeet is better at English. Shruti goes
// first: any Hindi script in its answer means Hindi or Hinglish, none means English.
import { createRequire } from "node:module";
import { join } from "node:path";
import { SAMPLE_RATE, type VoiceLanguage } from "@totum/shared";

/** The part of sherpa-onnx-node we use. */
interface Stream {
  acceptWaveform(wave: { samples: Float32Array; sampleRate: number }): void;
}
interface Recognizer {
  createStream(): Stream;
  decode(stream: Stream): void;
  getResult(stream: Stream): { text: string };
}
export interface Vad {
  acceptWaveform(samples: Float32Array): void;
  isDetected(): boolean;
  reset(): void;
}
export interface Sherpa {
  version: string;
  OfflineRecognizer: new (config: object) => Recognizer;
  Vad: new (config: object, bufferSeconds: number) => Vad;
}

/** Loads the native engine from the build's own copy, never from a node_modules folder found on the way. */
export function loadSherpa(nativeDir: string): Sherpa {
  return createRequire(join(nativeDir, "load.cjs"))("sherpa-onnx-node") as Sherpa;
}

export const hasHindiScript = (text: string): boolean => /\p{Script=Devanagari}/u.test(text);

export interface Engine {
  /** `quick`: a live preview while the user still talks, from the first model only. */
  transcribe(samples: Float32Array, language: VoiceLanguage, quick?: boolean): string;
  newVad(): Vad;
}

/** Words at the very end are cut without a little silence after them. */
const TAIL_SAMPLES = SAMPLE_RATE * 0.4;

export function createEngine(sherpa: Sherpa, dirs: { vad: string; hindi: string; english: string }): Engine {
  const base = { numThreads: 4, provider: "cpu", debug: 0 };
  const recognizer = (modelConfig: object) =>
    new sherpa.OfflineRecognizer({
      featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
      modelConfig: { ...base, ...modelConfig },
    });
  const hindi = recognizer({
    tokens: join(dirs.hindi, "tokens.txt"),
    moonshine: {
      preprocessor: join(dirs.hindi, "preprocess.onnx"),
      encoder: join(dirs.hindi, "encode.onnx"),
      uncachedDecoder: join(dirs.hindi, "uncached_decode.onnx"),
      cachedDecoder: join(dirs.hindi, "cached_decode.onnx"),
    },
  });
  const english = recognizer({
    tokens: join(dirs.english, "tokens.txt"),
    modelType: "nemo_transducer",
    transducer: {
      encoder: join(dirs.english, "encoder.int8.onnx"),
      decoder: join(dirs.english, "decoder.int8.onnx"),
      joiner: join(dirs.english, "joiner.int8.onnx"),
    },
  });
  const run = (recognizer: Recognizer, speech: Float32Array) => {
    const samples = new Float32Array(speech.length + TAIL_SAMPLES);
    samples.set(speech);
    const stream = recognizer.createStream();
    stream.acceptWaveform({ samples, sampleRate: SAMPLE_RATE });
    recognizer.decode(stream);
    return recognizer.getResult(stream).text.trim();
  };
  return {
    transcribe: (samples, language, quick = false) => {
      if (language === "en") return run(english, samples);
      const first = run(hindi, samples);
      if (quick || language === "hi-hinglish" || hasHindiScript(first)) return first;
      return run(english, samples) || first;
    },
    newVad: () =>
      new sherpa.Vad(
        {
          sileroVad: { model: join(dirs.vad, "silero_vad.onnx"), threshold: 0.5, minSilenceDuration: 0.3, minSpeechDuration: 0.15, windowSize: 512 },
          sampleRate: SAMPLE_RATE,
          numThreads: 1,
          provider: "cpu",
          debug: 0,
        },
        60,
      ),
  };
}
