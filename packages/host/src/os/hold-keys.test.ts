import { EventEmitter } from "node:events";
import { DEFAULT_VOICE_KEY_SETTINGS, type Hold } from "@totum/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { WatchedProcess } from "./fullscreen.js";
import { FIRST_LINE_MS, holdScript, MAX_FAILURES, RESTART_MS, SILENCE_MS, spawnHoldProbe, watchHoldKeys } from "./hold-keys.js";

afterEach(() => vi.useRealTimers());

function setup() {
  vi.useFakeTimers();
  const runs: Array<EventEmitter & { stdout: EventEmitter; kill: ReturnType<typeof vi.fn> }> = [];
  const changes: Array<Hold | "cancelled" | null> = [];
  let codes: readonly number[] = [];
  const watcher = watchHoldKeys({
    keys: DEFAULT_VOICE_KEY_SETTINGS,
    onChange: (hold, cancelled) => changes.push(cancelled ? "cancelled" : hold),
    log: () => {},
    spawn: (asked) => {
      codes = asked;
      const run = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: vi.fn() });
      runs.push(run);
      return run as unknown as WatchedProcess;
    },
  });
  return { runs, changes, watcher, codes: () => codes, say: (text: string) => runs.at(-1)!.stdout.emit("data", text) };
}

describe("watchHoldKeys", () => {
  it("looks at the configured keys only", () => {
    expect(setup().codes()).toEqual([0xa3, 0xa1]);
    expect(holdScript([0xa3, 0xa1])).toContain("Watch(@(163,161))");
  });

  it("reports holds, across split chunks and noise", () => {
    const { changes, say } = setup();
    say("0\r\n1\r");
    say("\n1\r\nnoise\r\n3\r\n");
    say("0\r\n");
    expect(changes).toEqual(["talk", "dictate", null]);
  });

  it("Esc during a hold cancels it, until every key is up", () => {
    const { changes, say } = setup();
    say("1\n5\n1\n3\n0\n1\n0\n");
    expect(changes).toEqual(["talk", "cancelled", "talk", null]);
  });

  it("a stuck or dead process means nothing is held, and it is restarted", async () => {
    const { runs, changes, say } = setup();
    say("1\n");
    await vi.advanceTimersByTimeAsync(SILENCE_MS);
    expect(changes).toEqual(["talk", "cancelled"]);
    expect(runs[0]!.kill).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(RESTART_MS);
    expect(runs).toHaveLength(2);
    say("1\n");
    runs[1]!.emit("exit");
    expect(changes).toEqual(["talk", "cancelled", "talk", "cancelled"]);
  });

  it("gives up after repeated failures", async () => {
    const { runs } = setup();
    for (let i = 0; i < MAX_FAILURES + 3; i++) await vi.advanceTimersByTimeAsync(FIRST_LINE_MS + RESTART_MS);
    expect(runs).toHaveLength(MAX_FAILURES);
  });

  it("stop() lets go of everything", () => {
    const { runs, changes, say, watcher } = setup();
    say("1\n");
    watcher.stop();
    expect(changes).toEqual(["talk", "cancelled"]);
    expect(runs[0]!.kill).toHaveBeenCalled();
  });
});

describe.runIf(process.platform === "win32")("the real check", () => {
  it("compiles, answers and keeps answering", async () => {
    const probe = spawnHoldProbe([0xa3, 0xa1]);
    try {
      const lines = await new Promise<string[]>((resolve, reject) => {
        let text = "";
        probe.on("exit", () => reject(new Error("exited early")));
        probe.stdout!.on("data", (chunk) => {
          text += String(chunk);
          const got = text.split("\n").slice(0, -1);
          if (got.length >= 2) resolve(got.map((l) => l.trim()));
        });
      });
      for (const line of lines) expect(line).toMatch(/^[0-7]$/);
    } finally {
      probe.kill();
    }
  }, 30_000);
});
