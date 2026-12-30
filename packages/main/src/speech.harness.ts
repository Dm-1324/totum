// Runs inside Electron for speech.process.test.ts (not a test file itself).
// Starts the built speech process as main does and prints one JSON line. With
// --clips=<folder with index.json of {file,kind,text}> it also plays them in at
// the speed of speech: that needs the real models (--models).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FRAME_SAMPLES, SAMPLE_RATE, SPEECH_MODELS_ARG, SPEECH_NATIVE_ARG, SpeechToMain } from "@totum/shared";
import { app, MessageChannelMain } from "electron";
import { bareEnv, forkUtility } from "./utility.js";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The samples of a 16 kHz mono 16-bit WAV. */
function samplesOf(path: string): Int16Array {
  const bytes = readFileSync(path);
  const data = bytes.indexOf("data") + 8;
  return new Int16Array(bytes.buffer.slice(bytes.byteOffset + data, bytes.byteOffset + bytes.length - ((bytes.length - data) % 2)));
}

async function run() {
  const messages: SpeechToMain[] = [];
  let exit: number | undefined;
  const speech = forkUtility(arg("speech")!, "speech-test", [SPEECH_NATIVE_ARG + arg("native")!, SPEECH_MODELS_ARG + arg("models")!], bareEnv());
  speech.onMessage((m) => messages.push(SpeechToMain.parse(m)));
  speech.onExit((code) => (exit = code));
  const until = async (check: () => boolean, what: string) => {
    const start = performance.now();
    while (!check()) {
      if (performance.now() - start > 30_000) throw new Error(`timed out waiting for ${what}`);
      await sleep(5);
    }
    return performance.now() - start;
  };
  await until(() => exit !== undefined || messages.some((m) => m.type === "speech.ready"), "the engine");
  const clipsDir = arg("clips");
  const clips = [];
  let unexpected = false;
  if (clipsDir && exit === undefined) {
    const { port1, port2 } = new MessageChannelMain();
    speech.sendPort({ type: "speech.sound" }, port2);
    const frame = (samples: Int16Array, at: number) => {
      const out = new Int16Array(FRAME_SAMPLES);
      out.set(samples.subarray(at, at + FRAME_SAMPLES));
      port1.postMessage(out);
    };
    for (const clip of JSON.parse(readFileSync(join(clipsDir, "index.json"), "utf8")) as Array<{ file: string; kind: string; text: string }>) {
      const samples = samplesOf(join(clipsDir, clip.file));
      const id = crypto.randomUUID();
      const from = messages.length;
      speech.postMessage({ type: "speech.listen", id, language: "auto" });
      const start = performance.now();
      for (let at = 0; at < samples.length; at += FRAME_SAMPLES) {
        frame(samples, at);
        const due = start + ((at + FRAME_SAMPLES) / SAMPLE_RATE) * 1000;
        if (due > performance.now()) await sleep(due - performance.now());
      }
      speech.postMessage({ type: "speech.finish", id });
      const finalMs = Math.round(await until(() => messages.some((m) => m.type === "speech.final" && m.id === id), "the text"));
      const partials = messages.slice(from).flatMap((m) => (m.type === "speech.partial" ? [m.text] : []));
      const final = messages.at(-1) as { text: string };
      clips.push({ ...clip, out: final.text, seconds: samples.length / SAMPLE_RATE, finalMs, partials });
    }
    await sleep(1_600);
    frame(new Int16Array(FRAME_SAMPLES), 0);
    await until(() => messages.some((m) => m.type === "speech.unexpected_sound"), "the unexpected sound");
    unexpected = true;
  }
  const memoryMb = Math.round((app.getAppMetrics().find((m) => m.pid === speech.pid)?.memory.workingSetSize ?? 0) / 1024);
  if (exit === undefined) speech.kill();
  await until(() => exit !== undefined, "the exit");
  return { started: messages.slice(0, 2), exit, memoryMb, unexpected, clips };
}

app.whenReady().then(run).then(
  (result) => (console.log(`HARNESS_RESULT ${JSON.stringify(result)}`), app.exit(0)),
  (error: unknown) => (console.log(`HARNESS_ERROR ${String(error)}`), app.exit(1)),
);
