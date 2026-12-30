// The agent runs in a hidden, sandboxed renderer (ADR 0004). This module owns
// what is particular to it: its session, and that it is refused every permission.
import { dirname } from "node:path";
import { AGENT_PORT_CHANNEL, type Log } from "@totum/shared";
import { session, type BrowserWindowConstructorOptions, type Session } from "electron";
import { createHiddenPage, hiddenWindowOptions, onlyOwnFiles, type HiddenPage } from "./hidden-page.js";

/** In-memory session used only by the agent window (no "persist:" prefix). */
export const AGENT_PARTITION = "totum-agent";

/**
 * The agent window's options. main and the sandbox test both build the window
 * from this function, so the test checks exactly what ships.
 */
export const agentWindowOptions = (preloadPath: string): BrowserWindowConstructorOptions =>
  hiddenWindowOptions(preloadPath, AGENT_PARTITION);

const hardened = new WeakSet<Session>();

export function hardenAgentSession(ses: Session, agentDir: string, log: Log): void {
  if (hardened.has(ses)) return;
  hardened.add(ses);
  onlyOwnFiles("agent", ses, agentDir, log);
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
}

export interface AgentChildOptions {
  /** out/agent/index.html */
  pagePath: string;
  /** out/agent-preload/agent.cjs */
  preloadPath: string;
  log: Log;
}

export type AgentChild = HiddenPage;

export function createAgentChild({ pagePath, preloadPath, log }: AgentChildOptions): AgentChild {
  hardenAgentSession(session.fromPartition(AGENT_PARTITION), dirname(pagePath), log);
  return createHiddenPage({ name: "agent", window: agentWindowOptions(preloadPath), pagePath, portChannel: AGENT_PORT_CHANNEL, log });
}
