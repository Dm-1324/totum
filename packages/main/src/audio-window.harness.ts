// Runs inside Electron for audio-window.process.test.ts (not a test file itself).
// Builds the audio page exactly as main does, with Chromium's fake microphone,
// and prints one JSON line.
import { isSoundFrame, type MicState } from "@totum/shared";
import { app, MessageChannelMain, type WebContents } from "electron";
import { createAudioChild, type AudioChild } from "./audio-window.js";
import { Supervisor } from "./supervisor.js";

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))!.slice(name.length + 3);
const logs: string[] = [];
const states: MicState[] = [];
let wanted = false;
let current: AudioChild | undefined;

async function until(check: () => boolean, what: string, timeoutMs = 10_000): Promise<number> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}: ${logs.join(" | ")}`);
    await new Promise((r) => setTimeout(r, 10));
  }
  return Date.now() - start;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const inPage = (contents: WebContents, code: string) => contents.executeJavaScript(`(async () => { ${code} })()`, true) as Promise<unknown>;
const tryMedia = (contents: WebContents, constraints: string) =>
  inPage(contents, `try { (await navigator.mediaDevices.getUserMedia(${constraints})).getTracks().forEach((t) => t.stop()); return "opened"; } catch (e) { return e.name; }`);

async function run() {
  const audio = new Supervisor({
    name: "audio",
    spawn: () => (current = createAudioChild({ pagePath: arg("page"), preloadPath: arg("preload"), micWanted: () => wanted, log: (level, message) => logs.push(`${level} ${message}`) })),
    log: (level, message) => logs.push(`${level} ${message}`),
    onMessage: (m) => states.push(m as MicState),
    restartDelayMs: () => 20,
  });
  audio.start();
  await until(() => audio.state === "running", "the page");
  const page = current!;

  const node = await inPage(page.webContents, `return ["require", "process", "Buffer", "module"].map((n) => typeof globalThis[n]);`);
  const fetched = await inPage(page.webContents, `try { await fetch("https://example.com/"); return "ok"; } catch (e) { return "failed"; }`);
  const worker = await inPage(page.webContents, `return await new Promise((r) => { try { const w = new Worker("./worklet.js"); w.onerror = () => r("blocked"); setTimeout(() => r("ran"), 1500); } catch { r("blocked"); } });`);

  // Not asked for: the page can't open anything by itself.
  const unasked = await tryMedia(page.webContents, "{ audio: true }");
  wanted = true;
  const camera = await tryMedia(page.webContents, "{ video: true }");
  const both = await tryMedia(page.webContents, "{ audio: true, video: true }");
  const screen = await inPage(page.webContents, `try { await navigator.mediaDevices.getDisplayMedia({ audio: true }); return "opened"; } catch (e) { return e.name; }`);

  const { port1, port2 } = new MessageChannelMain();
  let frames = 0;
  let bad = 0;
  let loud = 0;
  port1.on("message", ({ data }) => {
    if (!isSoundFrame(data)) return void bad++;
    frames++;
    if (data.some((s) => Math.abs(s) > 500)) loud++;
  });
  port1.start();
  page.sendSoundTo(port2);

  audio.post({ type: "mic.open" });
  const openMs = await until(() => states.at(-1)?.open === true, "the microphone");
  const firstMs = await until(() => frames > 0, "sound");
  const from = frames;
  await sleep(1_500);
  const perSecond = (frames - from) / 1.5;
  audio.post({ type: "mic.close" });
  const closeMs = await until(() => states.at(-1)?.open === false, "the close");
  await sleep(100);
  const atClose = frames;
  await sleep(400);
  const afterClose = frames - atClose;

  audio.post({ type: "camera.open" });
  audio.post({ type: "mic.open" });
  await until(() => states.at(-1)?.open === true, "the microphone again");
  // The page keeps its sound graph between holds: the last one must not play along.
  const again = frames;
  await until(() => frames > again, "sound again");
  const fromAgain = frames;
  await sleep(1_000);
  const perSecondAgain = frames - fromAgain;
  page.webContents.forcefullyCrashRenderer();
  await until(() => current !== page && audio.state === "running", "a new page");
  await audio.stop();
  return { node, fetched, worker, unasked, camera, both, screen, bad, loud, openMs, firstMs, perSecond, perSecondAgain, closeMs, afterClose, frames, states, logs };
}

app.on("window-all-closed", () => {});
app.whenReady().then(run).then(
  (result) => (console.log(`HARNESS_RESULT ${JSON.stringify(result)}`), app.exit(0)),
  (error: unknown) => (console.log(`HARNESS_ERROR ${String(error)}`), app.exit(1)),
);
