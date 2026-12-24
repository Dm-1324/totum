// Runs inside Electron for host-stall.process.test.ts (not a test file itself).
// Forks the built host with a fake model whose first request (the warm-up)
// takes 36 s, waits until host has indexed the Start menu, then times one
// capability call, one audit.list and one model request. Prints one JSON line.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { HOST_FOLDER_ARGS, type HostToMain, hostAppDataArg, hostDbArg, type MainToHost } from "@totum/shared";
import { app, utilityProcess } from "electron";

const WARM_UP_MS = 36_000;

function arg(name: string): string {
  const prefix = `--${name}=`;
  const value = process.argv.find((a) => a.startsWith(prefix))?.slice(prefix.length);
  if (!value) throw new Error(`missing ${prefix}`);
  return value;
}

/** The warm-up is the first request; later ones answer at once. */
async function slowModel() {
  const state = { requests: 0, warmUpAnswered: false };
  const server = createServer((request, response) => {
    const first = state.requests++ === 0;
    request.resume();
    setTimeout(
      () => {
        if (first) state.warmUpAnswered = true;
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "ok" } }] }));
      },
      first ? WARM_UP_MS : 0,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { state, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
}

async function run(): Promise<unknown> {
  const model = await slowModel();
  const host = utilityProcess.fork(arg("host"), [hostDbArg(arg("db")), hostAppDataArg(arg("appdata")), HOST_FOLDER_ARGS.Downloads + arg("downloads")], {
    serviceName: "host-stall-test",
    stdio: "inherit",
    env: { ...process.env, TOTUM_MODEL_BASE_URL: model.url, TOTUM_MODEL: "fake", TOTUM_MODEL_KEY: "" },
  });

  return new Promise((resolve, reject) => {
    const waiting = new Map<string, { settle: (value: unknown) => void; sent: number }>();
    const send = (message: MainToHost & { id: string }) =>
      new Promise<{ value: unknown; ms: number }>((done) => {
        const sent = Date.now();
        waiting.set(message.id, { sent, settle: (value) => done({ value, ms: Date.now() - sent }) });
        host.postMessage(message);
      });
    const call = (capability: string, input: Record<string, unknown>) =>
      send({
        type: "capability.request",
        id: crypto.randomUUID(),
        origin: "agent",
        call: { taskId: "stall-test", capability, input, shapedByUntrusted: false },
      });

    const timer = setTimeout(() => reject(new Error(`host didn't answer; ${waiting.size} requests open`)), 25_000);
    host.on("exit", (code) => reject(new Error(`host exited with ${code} (0x${(code >>> 0).toString(16)})`)));

    const measure = async () => {
      // Host refuses app.open with app_index_loading until it has read every shortcut.
      for (;;) {
        const { value } = await call("app.open", { name: "no app has this name" });
        if ((value as { code?: string }).code !== "app_index_loading") break;
        await new Promise((next) => setTimeout(next, 100));
      }
      const [echo, audit, reply] = await Promise.all([
        call("test.echo", { text: "hi" }),
        send({ type: "host.query", id: crypto.randomUUID(), origin: "ui", query: { kind: "audit.list" } }),
        send({
          type: "model.request",
          id: crypto.randomUUID(),
          taskId: "stall-test",
          request: { messages: [{ role: "user", content: "hi" }], tools: [] },
        }),
      ]);
      // PDF and .docx parsing in a worker thread, in Electron's Node (ADR 0013).
      const documents = [];
      for (const name of ["plan.pdf", "plan.docx", "broken.pdf"]) documents.push(await call("files.read", { path: `Downloads\\${name}` }));
      const after = await call("test.echo", { text: "still here" });
      clearTimeout(timer);
      resolve({ documents, after, echo, audit, reply, requests: model.state.requests, warmUpAnswered: model.state.warmUpAnswered });
    };

    host.on("message", (raw: HostToMain) => {
      if (raw.type === "host.ready") return void measure();
      if (raw.type === "permission.ask") {
        host.postMessage({ type: "permission.answer", id: raw.id, decision: { decision: "allow", lifetime: "session" } });
        return;
      }
      if (raw.type === "capability.result" || raw.type === "model.result") waiting.get(raw.id)?.settle(raw.result);
      if (raw.type === "host.reply") waiting.get(raw.id)?.settle(raw.reply);
    });
  });
}

app.on("window-all-closed", () => {});
app
  .whenReady()
  .then(run)
  .then((result) => {
    console.log(`HARNESS_RESULT ${JSON.stringify(result)}`);
    app.exit(0);
  })
  .catch((error: unknown) => {
    console.log(`HARNESS_ERROR ${error instanceof Error ? error.stack : String(error)}`);
    app.exit(1);
  });
