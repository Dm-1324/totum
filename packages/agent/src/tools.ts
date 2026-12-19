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
