import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_FAILURES, RESTART_MS, SILENCE_MS, spawnFullscreenProbe, watchFullscreen, type WatchedProcess } from "./fullscreen.js";

afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  const runs: Array<EventEmitter & { stdout: EventEmitter; kill: ReturnType<typeof vi.fn> }> = [];
  const changes: boolean[] = [];
  const watcher = watchFullscreen({
    onChange: (active) => changes.push(active),
    log: () => {},
    spawn: () => {
      const run = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: vi.fn() });
      runs.push(run);
      return run as unknown as WatchedProcess;
    },
  });
  const say = (text: string) => runs.at(-1)!.stdout.emit("data", Buffer.from(text));
  return { runs, changes, watcher, say };
}

describe("watchFullscreen", () => {
  it("reports changes only, across split chunks", () => {
    const { changes, say } = setup();
    say("0\r\n0\r\n1");
    expect(changes).toEqual([]);
    say("\r\n1\r\nnoise\r\n");
    say("0\r\n");
    expect(changes).toEqual([true, false]);
  });

  it("says no when the process hangs, and tries again", async () => {
    const { runs, changes, say } = setup();
    say("1\n");
    await vi.advanceTimersByTimeAsync(SILENCE_MS);
    expect(changes).toEqual([true, false]);
    expect(runs[0]!.kill).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RESTART_MS);
    expect(runs).toHaveLength(2);
  });

  it("says no when the process dies, and gives up after repeated failures", async () => {
    const { runs, changes, say } = setup();
    say("1\n");
    for (let i = 0; i < MAX_FAILURES + 2; i++) {
      runs.at(-1)!.emit("exit");
      await vi.advanceTimersByTimeAsync(RESTART_MS);
    }
    expect(changes).toEqual([true, false]);
    expect(runs).toHaveLength(MAX_FAILURES);
  });

  it("carries on when the process can't start at all", () => {
    const log = vi.fn();
    expect(() =>
      watchFullscreen({
        onChange: () => {},
        log,
        spawn: () => {
          throw new Error("no powershell");
        },
      }),
    ).not.toThrow();
    expect(log).toHaveBeenCalled();
  });

  it("stops for good", async () => {
    const { runs, watcher } = setup();
    watcher.stop();
    await vi.advanceTimersByTimeAsync(SILENCE_MS + RESTART_MS);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.kill).toHaveBeenCalled();
  });

  it.runIf(process.platform === "win32")(
    "the real probe prints 0 or 1 without blocking the event loop",
    async () => {
      let ticks = 0;
      const beat = setInterval(() => ticks++, 20);
      const child = spawnFullscreenProbe();
      try {
        const line = await new Promise<string>((resolve) => child.stdout!.on("data", (c) => resolve(String(c))));
        expect(line.trim()).toMatch(/^[01]$/);
        expect(ticks).toBeGreaterThan(0);
      } finally {
        clearInterval(beat);
        child.kill();
      }
    },
    30_000,
  );
});
