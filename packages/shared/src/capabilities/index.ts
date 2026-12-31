import type { CapabilitySpec } from "../capability.js";
import { appCloseSpec, appOpenSpec } from "./app.js";
import { clipboardReadSpec, clipboardWriteSpec } from "./clipboard.js";
import { contextActiveSpec } from "./context.js";
import { filesListSpec, filesOpenSpec, filesReadSpec, filesSearchSpec } from "./files.js";
import { mediaControlSpec } from "./media.js";
import { reminderSetSpec } from "./reminder.js";
import { systemStatusSpec } from "./system.js";
import { testDangerSpec, testEchoSpec, testNoteSpec, testSendSpec } from "./test.js";

export * from "./app.js";
export * from "./clipboard.js";
export * from "./context.js";
export * from "./files.js";
export * from "./media.js";
export * from "./reminder.js";
export * from "./system.js";
export * from "./test.js";

/**
 * The capabilities every build ships, as the model sees them. Host's
 * `productionCapabilities` implements exactly these ids (registry.test.ts).
 */
export const PRODUCTION_CAPABILITY_SPECS: ReadonlyArray<CapabilitySpec<unknown, unknown>> = [
  systemStatusSpec,
  appOpenSpec,
  appCloseSpec,
  mediaControlSpec,
  reminderSetSpec,
  filesSearchSpec,
  filesListSpec,
  filesReadSpec,
  clipboardReadSpec,
  clipboardWriteSpec,
  filesOpenSpec,
  contextActiveSpec,
];

/**
 * Test capability specs (milestone 2). Only dev and test builds may use them:
 * reference this list solely behind `__TOTUM_DEV__` at a process entry point,
 * so production bundles tree-shake it away (checked by production-build.test.ts).
 */
export const TEST_CAPABILITY_SPECS: ReadonlyArray<CapabilitySpec<unknown, unknown>> = [
  testEchoSpec,
  testNoteSpec,
  testDangerSpec,
  testSendSpec,
];
