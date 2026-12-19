import { SystemStatusOutput } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, call, makeEngine, scriptedUser } from "../engine.fixture.js";
import { requiredCapabilityTests } from "./required.fixture.js";
import { parseBattery, SYSTEM_SCOPE, type SystemProbe, systemStatus } from "./system-status.js";

const GB = 1024 ** 3;
let reads = 0;
const probe = (battery: { percent: number; charging: boolean } | null = { percent: 80, charging: false }): SystemProbe => ({
  battery: async () => (reads++, battery ?? undefined),
  cpuLoadPercent: async () => 23.4,
  memory: () => ({ totalBytes: 16 * GB, freeBytes: 4 * GB }),
  disk: async () => ({ totalBytes: 512 * GB, freeBytes: 100.04 * GB }),
  uptimeSeconds: () => 5 * 3600 + 30 * 60,
});

requiredCapabilityTests({
  id: "system.status",
  tier: 0,
  input: {},
  scope: SYSTEM_SCOPE,
  make: () => [erase(systemStatus(probe()))],
  // Tier 0 changes nothing; count reads to prove a refused call never ran.
  effects: () => reads,
});

async function run(p: SystemProbe) {
  const f = makeEngine({ capabilities: () => [erase(systemStatus(p))] });
  return f.engine.call(call("system.status", {}), scriptedUser([allowSession]).ask);
}

describe("system.status", () => {
  it("reports battery, CPU, memory, disk and uptime as trusted numbers", async () => {
    const result = await run(probe());
    expect(result).toEqual({
      ok: true,
      untrusted: false,
      output: {
        batteryPercent: 80,
        charging: false,
        cpuLoadPercent: 23,
        memoryUsedPercent: 75,
        memoryTotalGb: 16,
        diskFreeGb: 100,
        diskTotalGb: 512,
        uptimeHours: 5.5,
      },
    });
    expect(SystemStatusOutput.safeParse(result.ok && result.output).success).toBe(true);
  });

  it("reports null battery on a desktop", async () => {
    expect(await run(probe(null))).toMatchObject({ ok: true, output: { batteryPercent: null, charging: null } });
  });

  it("still answers with battery null when only the battery query fails", async () => {
    const noBattery = { ...probe(), battery: () => Promise.reject(new Error("CIM failed")) };
    expect(await run(noBattery)).toMatchObject({ ok: true, output: { batteryPercent: null, charging: null, cpuLoadPercent: 23 } });
  });

  it("fails with a hint when a reading fails", async () => {
    const broken = { ...probe(), disk: () => Promise.reject(new Error("statfs failed")) };
    expect(await run(broken)).toMatchObject({ ok: false, code: "status_unavailable", hint: expect.any(String) });
  });
});

describe("parseBattery", () => {
  it("reads percent and charging from Win32_Battery", () => {
    expect(parseBattery('{"percent":64,"status":1}')).toEqual({ percent: 64, charging: false });
    expect(parseBattery('{"percent":64,"status":2}')).toEqual({ percent: 64, charging: true });
    expect(parseBattery('{"percent":90,"status":6}')).toEqual({ percent: 90, charging: true });
  });

  it("is undefined with no battery", () => {
    expect(parseBattery("")).toBeUndefined();
    expect(parseBattery("\r\n")).toBeUndefined();
  });
});
