// Every program host starts gets an environment without secrets.
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { spawnFrontHelper } from "./front.js";
import { spawnFullscreenProbe } from "./fullscreen.js";
import { runProgram } from "./powershell.js";
import { windowsVoice } from "./speech.js";

const seen = vi.hoisted(() => ({ envs: [] as unknown[] }));

vi.mock("node:child_process", () => {
  const start = (_program: string, _args: string[], options: { env?: unknown }) => {
    seen.envs.push(options.env);
    return Object.assign(new EventEmitter(), { stdin: null, stdout: null, kill: () => {} });
  };
  return { spawn: start, execFile: start };
});

beforeEach(() => {
  seen.envs = [];
  vi.stubEnv("SystemRoot", "C:\\Windows");
  vi.stubEnv("ORDINARY", "kept");
  vi.stubEnv("TOTUM_MODEL_KEY", "sk-canary");
  vi.stubEnv("OTHER_API_KEY", "sk-canary");
});
afterEach(() => vi.unstubAllEnvs());

it.each([
  // Clipboard, active window, media keys, battery, app list and launch, opening files.
  ["runProgram", () => void runProgram(() => "x.exe", [])],
  ["speech", () => void windowsVoice()("hello", false, () => {})],
  ["the full-screen check", () => void spawnFullscreenProbe()],
  ["the bring-to-front helper", () => void spawnFrontHelper({ kind: "any" })],
])("%s starts its program without secrets", (_name, start) => {
  start();
  // Undefined would mean "inherit everything".
  expect(seen.envs).toEqual([expect.objectContaining({ ORDINARY: "kept" })]);
  expect(JSON.stringify(seen.envs)).not.toContain("sk-canary");
});
