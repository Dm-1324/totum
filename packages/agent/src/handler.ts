import { type AgentToMain, describeIssues, type Log, MainToAgent, MAX_TEXT_LENGTH, type ModelToolDef } from "@totum/shared";
import { CapabilityClient } from "./capability-client.js";
import { Conversation } from "./loop.js";
import { ModelClient } from "./model/model-client.js";

/** A chat command that may use capabilities: its reply, or undefined if the text isn't one. */
export type Command = (text: string, capabilities: CapabilityClient) => Promise<string> | undefined;

export interface AgentOptions {
  post: (message: AgentToMain) => void;
  log: Log;
  /** The tools the model is offered (production capability specs). */
  tools: readonly ModelToolDef[];
  /** Dev builds only: the `/call` command (index.ts wires it behind __TOTUM_DEV__). */
  command?: Command | undefined;
  newId?: (() => string) | undefined;
  now?: (() => Date) | undefined;
}

/**
 * The agent's side of its port to main. A user message starts a task in the
 * one conversation this process holds (a new conversation is a new process).
 * Invalid messages are logged, never answered.
 */
export function createAgent(options: AgentOptions) {
  const { post, log } = options;
  const capabilities = new CapabilityClient({ post, log, newId: options.newId });
  const model = new ModelClient({ post, log, newId: options.newId });
  const conversation = new Conversation({
    model,
    capabilities,
    tools: options.tools,
    ...(options.now ? { now: options.now } : {}),
  });

  function receive(raw: unknown): void {
    const parsed = MainToAgent.safeParse(raw);
    if (!parsed.success) {
      log("warn", "agent: rejected invalid message", { issues: describeIssues(parsed.error) });
      return;
    }
    const message = parsed.data;
    switch (message.type) {
      case "agent.message": {
        const reply = (text: string) => post({ type: "agent.reply", id: message.id, text: cap(text) });
        const running = options.command?.(message.text, capabilities) ?? conversation.run(message.text);
        running.then(reply, (error: unknown) => {
          log("error", "agent: task failed", { error: String(error) });
          reply("Something went wrong inside Totum's agent.");
        });
        return;
      }
      case "capability.result":
        capabilities.receive(message);
        return;
      case "model.result":
        model.receive(message);
        return;
    }
  }

  return { receive, capabilities, model, conversation };
}

const cap = (text: string) => (text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH) : text);
