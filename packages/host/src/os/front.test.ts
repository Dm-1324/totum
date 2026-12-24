import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FRONT_MS, frontLauncher, type FrontProcess, type FrontTarget, READY_MS, spawnFrontHelper } from "./front.js";

afterEach(() => vi.useRealTimers());

const notepad: FrontTarget = { kind: "packaged", appId: "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App" };

function setup() {
  vi.useFakeTimers();
  const helpers: Array<EventEmitter & { stdout: EventEmitter; kill: ReturnType<typeof vi.fn>; target: FrontTarget }> = [];
  const launch = vi.fn(async () => true);
  const stop = new AbortController();
  const launcher = frontLauncher((target) => {
    const helper = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), kill: vi.fn(), target });
    helpers.push(helper);
    return helper as unknown as FrontProcess;
  });
  const open = (target: FrontTarget, go: () => Promise<boolean>) => launcher(target, go, stop.signal);
  const say = (text: string) => helpers.at(-1)!.stdout.emit("data", Buffer.from(text));
  const settle = () => vi.advanceTimersByTimeAsync(0);
  return { helpers, launch, open, say, settle, stop };
}

describe("frontLauncher", () => {
  it("launches only once the helper knows the windows already there, then waits for the app's", async () => {
    const { helpers, launch, open, say, settle } = setup();
    const result = open(notepad, launch);
    await settle();
    expect(helpers[0]!.target).toEqual(notepad);
    expect(launch).not.toHaveBeenCalled();
    say("rea");
    say("dy\r\n");
    await settle();
    expect(launch).toHaveBeenCalledOnce();
    say("front\r\n");
    expect(await result).toBe("front");
  });

  it("does the same for a second open of the same app", async () => {
    const { helpers, launch, open, say } = setup();
    for (let i = 0; i < 2; i++) {
      const result = open(notepad, launch);
      say("ready\n");
      say("front\n");
      expect(await result).toBe("front");
    }
    expect(launch).toHaveBeenCalledTimes(2);
    // The first helper may still be looking; it must not grab the second window.
    expect(helpers[0]!.kill).toHaveBeenCalled();
  });

  it("launches anyway when the helper is slow, dies or can't start", async () => {
    const slow = setup();
    const result = slow.open(notepad, slow.launch);
    await vi.advanceTimersByTimeAsync(READY_MS);
    expect(slow.launch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(FRONT_MS);
    expect(await result).toBe("none");

    const dead = setup();
    const died = dead.open(notepad, dead.launch);
    dead.helpers[0]!.emit("exit");
    expect(await died).toBe("none");
    expect(dead.launch).toHaveBeenCalledOnce();

    const launch = vi.fn(async () => true);
    const none = frontLauncher(() => {
      throw new Error("no Windows folder");
    });
    expect(await none(notepad, launch, new AbortController().signal)).toBe("none");
    expect(launch).toHaveBeenCalledOnce();
  });
});

describe("frontLauncher: nothing launched", () => {
  it("stops waiting for the helper on Stop, and kills it when launch refuses", async () => {
    const { helpers, open, settle, stop } = setup();
    const launch = vi.fn(async () => !stop.signal.aborted);
    const result = open(notepad, launch);
    await settle();
    stop.abort();
    expect(await result).toBe("none"); // no timer was advanced
    expect(launch).toHaveBeenCalledOnce();
    expect(helpers[0]!.kill).toHaveBeenCalled();
  });
});

describe("the real helper", () => {
  it("compiles and gets ready (it launches and moves nothing here)", async () => {
    const helper = spawnFrontHelper({ kind: "packaged", appId: "Totum.NoSuchApp_0!App" });
    try {
      const line = await new Promise<string>((resolve, reject) => {
        helper.stdout!.on("data", (chunk) => resolve(String(chunk).trim()));
        helper.on("exit", () => reject(new Error("the helper ended before it was ready")));
      });
      expect(line).toBe("ready");
    } finally {
      helper.kill();
    }
  }, 30_000);
});
