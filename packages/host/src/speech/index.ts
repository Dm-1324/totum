// The speech process (ADR 0018): a second utility process, apart from host, that
// hears the microphone and writes down what was said. It has no database, no
// model key and no network code, keeps sound in memory only, and never logs words.
import { join } from "node:path";
import { MainToSpeech, SPEECH_MODELS_ARG, SPEECH_NATIVE_ARG, type SpeechToMain } from "@totum/shared";
import { SPEECH_MODELS } from "../models/catalogue.js";
import { createEngine, loadSherpa } from "./engine.js";
import { Listener } from "./listener.js";

interface SoundPort {
  on(event: "message", listener: (event: { data: unknown }) => void): void;
  start(): void;
  close(): void;
}
interface ParentPort {
  on(event: "message", listener: (event: { data: unknown; ports: SoundPort[] }) => void): void;
  postMessage(message: unknown): void;
}
const port = (process as unknown as { parentPort?: ParentPort }).parentPort;
if (!port) throw new Error("speech must run as an Electron utility process");
const post = (message: SpeechToMain) => port.postMessage(message);

const argument = (prefix: string) => {
  const value = process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
  if (!value) throw new Error(`speech needs ${prefix}<path> from main`);
  return value;
};
const modelsDir = argument(SPEECH_MODELS_ARG);
const folder = (name: (typeof SPEECH_MODELS)[number]["name"]) =>
  join(modelsDir, name, SPEECH_MODELS.find((model) => model.name === name)!.version);

const sherpa = loadSherpa(argument(SPEECH_NATIVE_ARG));
post({ type: "speech.engine", version: sherpa.version });

const started = Date.now();
const engine = createEngine(sherpa, { vad: folder("silero-vad"), hindi: folder("shruti-hi"), english: folder("parakeet-en") });
const listener = new Listener(engine, post);

let sound: SoundPort | undefined;
port.on("message", ({ data, ports }) => {
  const message = MainToSpeech.safeParse(data);
  if (!message.success) return console.warn("speech: ignored an invalid message");
  switch (message.data.type) {
    case "speech.listen":
      return listener.listen(message.data.id, message.data.language);
    case "speech.finish":
      return listener.finish(message.data.id);
    case "speech.cancel":
      return listener.cancel(message.data.id);
    case "speech.sound":
      // A restarted audio page gets a new port.
      sound?.close();
      sound = ports[0];
      sound?.on("message", (event) => listener.sound(event.data));
      sound?.start();
  }
});
post({ type: "speech.ready", loadMs: Date.now() - started });
