import { ChatResetRequest, type ChatResetReply, ChatSendRequest, describeIssues, type ChatSendReply, type Log } from "@totum/shared";
import { AgentRequestError, type AgentClient } from "./agent-client.js";
import type { HostClient } from "./host-client.js";
import { isTrustedSender, type SenderInfo, type TrustedRenderer } from "./sender.js";

export interface ChatSendDeps {
  agent: Pick<AgentClient, "sendTask">;
  /** Host, for speaking the reply (it decides whether to). */
  speech?: Pick<HostClient, "say" | "stopSpeech">;
  log: Log;
  /** Our window and page; undefined until the window exists. */
  trusted: () => TrustedRenderer | undefined;
}

/**
 * Handles chat.send from a renderer. Always resolves with a ChatSendReply;
 * the UI never sees a thrown error or a request that never settles.
 */
export async function handleChatSend(sender: SenderInfo, raw: unknown, deps: ChatSendDeps): Promise<ChatSendReply> {
  const { agent, log } = deps;

  if (!isTrustedSender(sender, deps.trusted())) {
    log("warn", "main: rejected chat.send from untrusted sender", {
      webContentsId: sender.webContentsId,
      isMainFrame: sender.isMainFrame,
      urlLength: sender.url?.length ?? 0,
    });
    return {
      ok: false,
      code: "untrusted_sender",
      message: "Request refused: it didn't come from the Totum window.",
    };
  }

  const parsed = ChatSendRequest.safeParse(raw);
  if (!parsed.success) {
    log("warn", "main: rejected invalid chat.send", {
      issues: describeIssues(parsed.error),
    });
    return {
      ok: false,
      code: "invalid_request",
      message: "That message couldn't be sent: it was empty, too long or malformed.",
    };
  }

  // A new message: Totum stops talking about the last one.
  deps.speech?.stopSpeech();
  try {
    const { text, failed, language } = await agent.sendTask(parsed.data.text);
    deps.speech?.say(text, language ?? "english");
    return { ok: true, text, ...(failed ? { failed } : {}) };
  } catch (error) {
    if (error instanceof AgentRequestError) {
      return { ok: false, code: error.code, message: error.message };
    }
    log("error", "main: unexpected error in chat.send", { error: String(error) });
    return { ok: false, code: "agent_unavailable", message: "Something went wrong talking to the agent." };
  }
}

export interface ChatResetDeps {
  /** Restarts the agent with an empty memory; resolves once it is back (supervisor.restart). */
  restartAgent: () => Promise<boolean>;
  log: Log;
  trusted: () => TrustedRenderer | undefined;
}

/**
 * Handles chat.reset: a new conversation. The agent process is replaced, so it
 * keeps nothing it read; its fresh start clears the untrusted taint (index.ts onUp).
 */
export async function handleChatReset(sender: SenderInfo, raw: unknown, deps: ChatResetDeps): Promise<ChatResetReply> {
  if (!isTrustedSender(sender, deps.trusted())) {
    deps.log("warn", "main: rejected chat.reset from untrusted sender", { webContentsId: sender.webContentsId });
    return { ok: false, code: "untrusted_sender", message: "Request refused: it didn't come from the Totum window." };
  }
  if (!ChatResetRequest.safeParse(raw).success) {
    return { ok: false, code: "invalid_request", message: "That request was malformed." };
  }
  const up = await deps.restartAgent();
  if (!up) deps.log("warn", "main: agent not back after a conversation reset");
  // Either way the old memory is gone; if the agent is slow, the next message says it's starting.
  return { ok: true };
}
