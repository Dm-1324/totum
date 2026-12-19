import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

export const SystemStatusInput = z.object({}).strict();
export type SystemStatusInput = z.infer<typeof SystemStatusInput>;

const Percent = z.number().min(0).max(100);
export const SystemStatusOutput = z
  .object({
    /** Null on a machine without a battery. */
    batteryPercent: Percent.nullable(),
    charging: z.boolean().nullable(),
    cpuLoadPercent: Percent,
    memoryUsedPercent: Percent,
    memoryTotalGb: z.number().nonnegative(),
    /** The system drive (usually C:). */
    diskFreeGb: z.number().nonnegative(),
    diskTotalGb: z.number().nonnegative(),
    uptimeHours: z.number().nonnegative(),
  })
  .strict();
export type SystemStatusOutput = z.infer<typeof SystemStatusOutput>;

export const systemStatusSpec: CapabilitySpec<SystemStatusInput, SystemStatusOutput> = {
  id: "system.status",
  tier: 0,
  description:
    "Reads this PC's battery (percent, charging), CPU load, memory use, free disk space on the system drive and uptime. " +
    "Use for questions like 'battery kitna hai' or 'is my disk full'. Example input: {}",
  input: SystemStatusInput,
  output: SystemStatusOutput,
};
