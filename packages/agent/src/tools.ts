// Capability specs (from @totum/shared, never a second copy) as model tools.
// Tool names can't contain dots: `app.open` is offered as `app_open`.
import { type CapabilitySpec, fromToolName, type ModelToolDef, toolDefFor } from "@totum/shared";

export function toolDefs(specs: ReadonlyArray<CapabilitySpec<unknown, unknown>>): ModelToolDef[] {
  return specs.map(toolDefFor);
}

/** The capability a tool name stands for, or undefined if it isn't one we offered. */
export function capabilityFor(toolName: string, offered: ReadonlyArray<ModelToolDef>): string | undefined {
  return offered.some((tool) => tool.name === toolName) ? fromToolName(toolName) : undefined;
}

/**
 * Small models often write numbers as strings ({"inMinutes":"2"}). Where the
 * tool's schema says a top-level field is a number or integer, a string that is
 * exactly a number becomes that number. Host still validates everything.
 */
export function coerceArgs(input: Record<string, unknown>, tool: ModelToolDef): Record<string, unknown> {
  const properties = tool.parameters["properties"];
  if (typeof properties !== "object" || properties === null) return input;
  const out: Record<string, unknown> = { ...input };
  const required = Array.isArray(tool.parameters["required"]) ? (tool.parameters["required"] as unknown[]) : [];
  for (const [key, value] of Object.entries(input)) {
    // An optional field left empty ("" or null) means the model didn't mean to set it.
    if ((value === "" || value === null) && !required.includes(key)) {
      delete out[key];
      continue;
    }
    const type = (properties as Record<string, { type?: unknown }>)[key]?.type;
    if ((type === "integer" || type === "number") && typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value.trim())) {
      out[key] = Number(value.trim());
    }
  }
  return out;
}
