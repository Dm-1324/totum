// The provider-neutral model contract (ADR 0008). The agent builds requests,
// host sends them to whatever provider the env names and hands back the reply.
// Pure schemas and types: no network here.
import { z } from "zod";
import { type CapabilitySpec, ErrorCode } from "./capability.js";
import { MAX_TEXT_LENGTH } from "./ipc/constants.js";
import { MessageText } from "./ipc/common.js";

/** A tool name the model sees: a capability id with dots as underscores (`app.open` -> `app_open`). */
export const ModelToolName = z
  .string()
  .max(64)
  .regex(/^[a-z][a-zA-Z0-9_]*$/);

/** Message content may be empty (an assistant turn that only calls tools). */
const Content = z.string().max(MAX_TEXT_LENGTH);

/** A tool call as the model wrote it. `arguments` is the model's raw JSON text: parse it, never trust it. */
export const ModelToolCall = z
  .object({
    id: z.string().min(1).max(100),
    /** Not checked against ModelToolName: a malformed name is the agent's to correct. */
    name: z.string().max(200),
    arguments: z.string().max(MAX_TEXT_LENGTH),
  })
  .strict();
export type ModelToolCall = z.infer<typeof ModelToolCall>;

export const ModelMessage = z.discriminatedUnion("role", [
  z.object({ role: z.literal("system"), content: MessageText }).strict(),
  z.object({ role: z.literal("user"), content: MessageText }).strict(),
  z.object({ role: z.literal("assistant"), content: Content, toolCalls: z.array(ModelToolCall).max(10) }).strict(),
  z.object({ role: z.literal("tool"), toolCallId: z.string().min(1).max(100), content: Content }).strict(),
]);
export type ModelMessage = z.infer<typeof ModelMessage>;

/** One tool offered to the model. `parameters` is a JSON Schema object. */
export const ModelToolDef = z
  .object({
    name: ModelToolName,
    description: z.string().min(1).max(400),
    parameters: z.record(z.string(), z.unknown()),
  })
  .strict();
export type ModelToolDef = z.infer<typeof ModelToolDef>;

export const ModelRequest = z
  .object({
    messages: z.array(ModelMessage).min(1).max(60),
    tools: z.array(ModelToolDef).max(30),
  })
  .strict();
export type ModelRequest = z.infer<typeof ModelRequest>;

export const ModelUsage = z
  .object({ promptTokens: z.number().int().nonnegative(), completionTokens: z.number().int().nonnegative() })
  .strict();
export type ModelUsage = z.infer<typeof ModelUsage>;

export const ModelReply = z
  .object({ text: Content, toolCalls: z.array(ModelToolCall).max(10), usage: ModelUsage })
  .strict();
export type ModelReply = z.infer<typeof ModelReply>;

/** Why a model call failed. `message` is fit to show the user. */
export const ModelErrorCode = z.enum([
  "model_not_configured",
  "model_unreachable",
  "model_timeout",
  "model_error",
  "model_rate_limited",
  "model_bad_reply",
  "no_task",
  "model_call_limit",
  "host_unavailable",
]);
export type ModelErrorCode = z.infer<typeof ModelErrorCode>;

export const ModelResult = z.discriminatedUnion("ok", [
  z.object({ ok: z.literal(true), reply: ModelReply }).strict(),
  z.object({ ok: z.literal(false), code: ErrorCode, message: MessageText }).strict(),
]);
export type ModelResult = z.infer<typeof ModelResult>;

/** What host's provider implements. Never rejects: failures are a ModelResult. */
export interface ModelProvider {
  complete(request: ModelRequest): Promise<ModelResult>;
}

/** `app.open` -> `app_open`. Capability ids have no underscores, so this is reversible. */
export const toToolName = (capabilityId: string): string => capabilityId.replaceAll(".", "_");
/** `app_open` -> `app.open`. */
export const fromToolName = (toolName: string): string => toolName.replaceAll("_", ".");

/** A capability spec as a model tool: its id as a tool name, its input schema as JSON Schema. */
export function toolDefFor(spec: CapabilitySpec<unknown, unknown>): ModelToolDef {
  const { $schema: _drop, ...parameters } = z.toJSONSchema(spec.input, { io: "input", unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
  return { name: toToolName(spec.id), description: spec.description, parameters };
}
