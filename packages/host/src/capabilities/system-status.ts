// system.status (tier 0): battery, CPU, memory, disk, uptime. Numbers from the
// OS only, so the output is trusted.
import { statfs } from "node:fs/promises";
import { cpus, freemem, totalmem, uptime } from "node:os";
import { join } from "node:path";
import {
  type Capability,
  type Result,
  type Scope,
  type SystemStatusInput,
  type SystemStatusOutput,
  systemStatusSpec,
} from "@totum/shared";
import { runPowerShell } from "../os/powershell.js";

export const SYSTEM_SCOPE: Scope = { kind: "app", app: "windows-system" };

/** The OS readings system.status needs; injectable for tests. */
export interface SystemProbe {
  /** Undefined when the machine has no battery. */
  battery(): Promise<{ percent: number; charging: boolean } | undefined>;
  cpuLoadPercent(): Promise<number>;
  memory(): { totalBytes: number; freeBytes: number };
  disk(): Promise<{ totalBytes: number; freeBytes: number }>;
  uptimeSeconds(): number;
}

const GB = 1024 ** 3;
const round1 = (n: number) => Math.round(n * 10) / 10;
const clampPercent = (n: number) => Math.min(100, Math.max(0, Math.round(n)));

export function systemStatus(probe: SystemProbe): Capability<SystemStatusInput, SystemStatusOutput> {
  return {
    ...systemStatusSpec,
    scopeOf: () => SYSTEM_SCOPE,
    describe: () => "Read this PC's battery, CPU load, memory use, free disk space and uptime",
    async run(): Promise<Result<SystemStatusOutput>> {
      try {
        // The battery query runs PowerShell and can fail on its own; the rest still answers (battery null).
        const [battery, cpu, disk] = await Promise.all([
          probe.battery().catch(() => undefined),
          probe.cpuLoadPercent(),
          probe.disk(),
        ]);
        const memory = probe.memory();
        return {
          ok: true,
          untrusted: false,
          output: {
            batteryPercent: battery ? clampPercent(battery.percent) : null,
            charging: battery ? battery.charging : null,
            cpuLoadPercent: clampPercent(cpu),
            memoryUsedPercent: clampPercent(((memory.totalBytes - memory.freeBytes) / memory.totalBytes) * 100),
            memoryTotalGb: round1(memory.totalBytes / GB),
            diskFreeGb: round1(disk.freeBytes / GB),
            diskTotalGb: round1(disk.totalBytes / GB),
            uptimeHours: round1(probe.uptimeSeconds() / 3600),
          },
        };
      } catch (error) {
        return {
          ok: false,
          code: "status_unavailable",
          message: `Totum couldn't read the system status (${error instanceof Error ? error.message : String(error)}).`,
          hint: "Tell the user the status couldn't be read right now.",
          untrusted: false,
        };
      }
    },
  };
}

// Win32_Battery: BatteryStatus 1 = discharging; 2 and 6-9 = on AC / charging.
const BATTERY_SCRIPT =
  "$b = Get-CimInstance -ClassName Win32_Battery | Select-Object -First 1; " +
  "if ($b) { @{ percent = [int]$b.EstimatedChargeRemaining; status = [int]$b.BatteryStatus } | ConvertTo-Json -Compress }";

/** Parses the battery script's output. Undefined when there is no battery. */
export function parseBattery(stdout: string): { percent: number; charging: boolean } | undefined {
  const text = stdout.trim();
  if (!text) return undefined;
  const data = JSON.parse(text) as { percent?: unknown; status?: unknown };
  if (typeof data.percent !== "number") return undefined;
  const status = typeof data.status === "number" ? data.status : 0;
  return { percent: data.percent, charging: status === 2 || (status >= 6 && status <= 9) };
}

function cpuTimes(): { idle: number; total: number } {
  let idle = 0;
  let total = 0;
  for (const cpu of cpus()) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

/** The real readings: node:os, statfs on the system drive, PowerShell for the battery. */
export const nodeSystemProbe: SystemProbe = {
  async battery() {
    const result = await runPowerShell(BATTERY_SCRIPT);
    if (!result.ok) throw new Error("the battery query failed");
    return parseBattery(result.stdout);
  },
  async cpuLoadPercent() {
    const a = cpuTimes();
    await new Promise((resolve) => setTimeout(resolve, 250));
    const b = cpuTimes();
    const total = b.total - a.total;
    return total > 0 ? (1 - (b.idle - a.idle) / total) * 100 : 0;
  },
  memory: () => ({ totalBytes: totalmem(), freeBytes: freemem() }),
  async disk() {
    const stats = await statfs(join(process.env["SystemDrive"] ?? "C:", "\\"));
    return { totalBytes: stats.blocks * stats.bsize, freeBytes: stats.bavail * stats.bsize };
  },
  uptimeSeconds: () => uptime(),
};
