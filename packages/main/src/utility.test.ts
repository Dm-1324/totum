import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";

const proc = Object.assign(new EventEmitter(), { stdout: new PassThrough(), stderr: new PassThrough() });
const fork = vi.fn((..._args: unknown[]) => proc);
vi.mock("electron", () => ({ utilityProcess: { fork: (...args: unknown[]) => fork(...args) } }));
const { forkUtility } = await import("./utility.js");

afterEach(() => vi.restoreAllMocks());

it("prints what the process prints, whole lines at a time", async () => {
  const out = vi.spyOn(console, "log").mockImplementation(() => {});
  const err = vi.spyOn(console, "error").mockImplementation(() => {});
  forkUtility("host.js", "Totum host");
  expect(fork.mock.calls[0]![2]).toMatchObject({ stdio: "pipe" });
  proc.stdout.write("host: hold.ch");
  proc.stdout.write("anged talk\r\nhost: ready\nlast");
  proc.stdout.end();
  proc.stderr.write("host: no model\n");
  await vi.waitFor(() => {
    expect(out.mock.calls.flat()).toEqual(["host: hold.changed talk", "host: ready", "last"]);
    expect(err.mock.calls.flat()).toEqual(["host: no model"]);
  });
});
