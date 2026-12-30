// Picks the speech-to-text model with your own voice (ADR 0020).
//   node scripts/voice-phrases.mjs record    asks for 20 phrases, one at a time (needs ffmpeg)
//   node scripts/voice-phrases.mjs measure   word errors, speed and memory per model
//   node scripts/voice-phrases.mjs delete    deletes the recordings
// Recordings stay in voice-test/, which git ignores. Nothing is sent anywhere.
// Options: --mic="name", --clips=<folder>, --models=<folder>
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const clipsDir = resolve(arg("clips") ?? join(root, "voice-test"));

/** Hindi in its own script and English words in Latin letters: how the Hindi model writes. */
const PHRASES = [
  ["en", "Open Notepad and Spotify"],
  ["en", "What's my battery level?"],
  ["en", "Remind me to call mum at seven"],
  ["en", "Find the invoice in my downloads folder"],
  ["en", "Set the volume to thirty percent"],
  ["en", "What's on my screen right now?"],
  ["en", "Summarise this page in three lines"],
  ["hindi", "आज मौसम कैसा है"],
  ["hindi", "मुझे पाँच मिनट बाद याद दिलाना"],
  ["hindi", "यह क्या लिखा है"],
  ["hindi", "आवाज़ थोड़ी कम कर दो"],
  ["hindi", "कल सुबह सात बजे मुझे जगा देना"],
  ["hindi", "बस इतना ही"],
  ["hing", "battery कितनी है"],
  ["hing", "notepad और spotify खोलो"],
  ["hing", "मेरा order कब आएगा"],
  ["hing", "downloads folder में invoice ढूंढो"],
  ["hing", "volume तीस percent कर दो"],
  ["hing", "ये email professional बना दो"],
  ["hing", "screen पर जो error है वो समझाओ"],
];

function microphone() {
  if (arg("mic")) return arg("mic");
  const { stderr, error } = spawnSync("ffmpeg", ["-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"], { encoding: "utf8" });
  if (error) throw new Error("ffmpeg isn't installed: winget install Gyan.FFmpeg");
  const name = /"([^"]+)" \(audio\)/.exec(stderr)?.[1];
  if (!name) throw new Error("No microphone found.");
  return name;
}

async function record() {
  const mic = microphone();
  mkdirSync(clipsDir, { recursive: true });
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  console.log(`Microphone: ${mic}\nSpeak as you normally would. Enter starts and stops each one.\n`);
  const index = [];
  for (const [i, [kind, text]] of PHRASES.entries()) {
    const file = `${String(i + 1).padStart(2, "0")}.wav`;
    await ask.question(`${i + 1}/${PHRASES.length}  ${text}\n   Enter to start `);
    const recorder = spawn("ffmpeg", ["-v", "error", "-y", "-f", "dshow", "-i", `audio=${mic}`, "-ar", "16000", "-ac", "1", join(clipsDir, file)], {
      stdio: ["pipe", "inherit", "inherit"],
    });
    const ended = new Promise((done) => recorder.on("exit", done));
    await ask.question("   Recording. Enter to stop ");
    recorder.stdin.write("q");
    if ((await ended) !== 0) throw new Error("ffmpeg couldn't record.");
    index.push({ file, kind, text });
    writeFileSync(join(clipsDir, "index.json"), JSON.stringify(index, null, 2));
  }
  ask.close();
  console.log("\nDone. Next: node scripts/voice-phrases.mjs measure");
}

const words = (text) => text.toLowerCase().normalize("NFC").replace(/['’]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

/** Words to add, drop or change to get from `a` to `b`. */
function errors(a, b) {
  let row = b.map((_, j) => j + 1);
  row.unshift(0);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next.push(Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    row = next;
  }
  return row[b.length];
}

async function measure() {
  if (!existsSync(join(clipsDir, "index.json"))) throw new Error(`No recordings in ${clipsDir}. Record first.`);
  const clips = JSON.parse(readFileSync(join(clipsDir, "index.json"), "utf8"));
  const require = createRequire(join(root, "packages/main/package.json"));
  const viteDir = resolve(require.resolve("vite/package.json"), "..");
  const { createServer } = await import(pathToFileURL(join(viteDir, "dist/node/index.js")).href);
  // Totum's own engine code, not a copy of its settings.
  const vite = await createServer({ configFile: false, root, logLevel: "error", server: { middlewareMode: true, ws: false, watch: null }, appType: "custom", optimizeDeps: { noDiscovery: true } });
  const { createEngine } = await vite.ssrLoadModule("/packages/host/src/speech/engine.ts");
  const { SPEECH_MODELS } = await vite.ssrLoadModule("/packages/host/src/models/catalogue.ts");
  const { modelsFolders } = await vite.ssrLoadModule("/packages/host/src/models/store.ts");
  const modelsDir = arg("models") ?? modelsFolders().find(({ dir }) => existsSync(dir))?.dir ?? "Totum's models folder";
  const folder = (name) => join(modelsDir, name, SPEECH_MODELS.find((m) => m.name === name).version);
  for (const { name, files } of SPEECH_MODELS) {
    for (const file of files) if (!existsSync(join(folder(name), file.name))) throw new Error(`${name} isn't in ${modelsDir}. Download the voice models in Totum first.`);
  }
  const sherpa = createRequire(join(root, "packages/host/package.json"))("sherpa-onnx-node");
  const before = process.memoryUsage.rss();
  const engine = createEngine(sherpa, { vad: folder("silero-vad"), hindi: folder("shruti-hi"), english: folder("parakeet-en") });
  const sounds = clips.map((clip) => sherpa.readWave(join(clipsDir, clip.file), false).samples);
  engine.transcribe(sounds[0], "auto");

  const table = [];
  for (const [name, language] of [["Shruti", "hi-hinglish"], ["Parakeet", "en"], ["Auto", "auto"]]) {
    const total = {};
    let ms = 0;
    for (const [i, clip] of clips.entries()) {
      const started = performance.now();
      const heard = engine.transcribe(sounds[i], language);
      ms += performance.now() - started;
      const said = words(clip.text);
      const wrong = errors(said, words(heard));
      const sum = (total[clip.kind] ??= [0, 0]);
      sum[0] += wrong;
      sum[1] += said.length;
      if (language === "auto" && wrong > 0) console.log(`${clip.kind.padEnd(6)} said  ${clip.text}\n       heard ${heard}`);
    }
    const row = { reader: name };
    for (const [kind, [wrong, count]] of Object.entries(total)) row[`${kind} errors`] = `${Math.round((100 * wrong) / count)}%`;
    table.push({ ...row, "ms per phrase": Math.round(ms / clips.length) });
  }
  console.table(table);
  console.log(`Memory: ${Math.round((process.memoryUsage.rss() - before) / 1e6)} MB for both models. ${clips.length} phrases.`);
  await vite.close();
}

const commands = {
  record,
  measure,
  delete: () => {
    if (arg("clips")) throw new Error("delete only removes voice-test/.");
    rmSync(clipsDir, { recursive: true, force: true });
    console.log("Recordings deleted.");
  },
};
const command = commands[process.argv[2]];
if (!command) console.log("Use: record, measure or delete");
else await Promise.resolve().then(command).catch((error) => ((process.exitCode = 1), console.error(error.message)));
