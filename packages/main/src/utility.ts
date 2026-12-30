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

/** Forks an Electron utility process and adapts it to the supervisor's Child. */
export function forkUtility(modulePath: string, serviceName: string, args: string[] = [], env?: Record<string, string>): UtilityChild {
  const proc = utilityProcess.fork(modulePath, args, { serviceName, stdio: "inherit", ...(env ? { env } : {}) });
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
