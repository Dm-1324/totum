import { type MessagePortMain, utilityProcess } from "electron";
import type { Child } from "./supervisor.js";

export interface UtilityChild extends Child {
  /** Posts a message together with a port the process may keep. */
  sendPort(message: unknown, port: MessagePortMain): void;
}

/** What the speech process gets of our environment: enough for Windows to run it, no key or setting of Totum's. */
export function bareEnv(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of ["SystemRoot", "SystemDrive", "windir", "TEMP", "TMP"]) {
    const value = env[name];
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/**
 * What the process prints, printed by main. Inheriting main's output loses it on
 * Windows: Electron is a windowed program, so its children get no console.
 */
function forward(stream: NodeJS.ReadableStream | null, print: (text: string) => void): void {
  if (!stream) return;
  stream.setEncoding("utf8");
  let rest = "";
  stream.on("data", (chunk) => {
    const lines = (rest + String(chunk)).split(/\r?\n/);
    rest = lines.pop() ?? "";
    for (const line of lines) print(line);
  });
  stream.on("end", () => {
    if (rest) print(rest);
  });
}

/** Forks an Electron utility process and adapts it to the supervisor's Child. */
export function forkUtility(modulePath: string, serviceName: string, args: string[] = [], env?: Record<string, string>): UtilityChild {
  const proc = utilityProcess.fork(modulePath, args, { serviceName, stdio: "pipe", ...(env ? { env } : {}) });
  forward(proc.stdout, (line) => console.log(line));
  forward(proc.stderr, (line) => console.error(line));
  return {
    get pid() {
      return proc.pid;
    },
    postMessage: (message) => proc.postMessage(message),
    sendPort: (message, port) => proc.postMessage(message, [port]),
    kill: () => {
      proc.kill();
    },
    onSpawn: (listener) => proc.on("spawn", listener),
    onMessage: (listener) => proc.on("message", listener),
    onExit: (listener) => proc.on("exit", listener),
  };
}
