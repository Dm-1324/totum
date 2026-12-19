// The capabilities every build ships (specs: PRODUCTION_CAPABILITY_SPECS in shared).
// Test capabilities are not here: index.ts adds them behind __TOTUM_DEV__ so
// production bundles never contain them (production-build.test.ts).
import type { Db } from "./db.js";
import { type AnyCapability, erase } from "./engine.js";
import { type KeySender, mediaControl, powerShellKeySender } from "./capabilities/media-control.js";
import { nodeSystemProbe, type SystemProbe, systemStatus } from "./capabilities/system-status.js";

/** Everything the capabilities touch on the machine; tests pass fakes. */
export interface HostOs {
  system: SystemProbe;
  keys: KeySender;
}

export const realOs: HostOs = {
  system: nodeSystemProbe,
  keys: powerShellKeySender,
};

export function productionCapabilities(_db: Db, os: HostOs = realOs): AnyCapability[] {
  return [erase(systemStatus(os.system)), erase(mediaControl(os.keys))];
}
