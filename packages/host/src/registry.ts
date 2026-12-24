// The capabilities every build ships (specs: PRODUCTION_CAPABILITY_SPECS in shared).
// Test capabilities are not here: index.ts adds them behind __TOTUM_DEV__ so
// production bundles never contain them (production-build.test.ts).
import { AppIndex, type AppSource, appOpen, windowsAppSource } from "./capabilities/app-open.js";
import { type KeySender, mediaControl, powerShellKeySender } from "./capabilities/media-control.js";
import { type Reminders, reminderSet } from "./capabilities/reminder-set.js";
import { nodeSystemProbe, type SystemProbe, systemStatus } from "./capabilities/system-status.js";
import type { Db } from "./db.js";
import { type AnyCapability, erase } from "./engine.js";

/** Everything the capabilities touch on the machine; tests pass fakes. */
export interface HostOs {
  system: SystemProbe;
  keys: KeySender;
  apps: AppSource;
}

/** The real machine. `appData` is the user's roaming AppData folder, from main. */
export function windowsOs(appData: string | undefined): HostOs {
  return { system: nodeSystemProbe, keys: powerShellKeySender, apps: windowsAppSource(appData) };
}

const noApps: AppSource = { shortcuts: async () => [], packaged: async () => [], launch: async () => "failed" };
/** For tests that only need the list of capabilities: touches nothing. */
export const inertOs: HostOs = { system: nodeSystemProbe, keys: async () => false, apps: noApps };

/** `reminders` keeps reminder timers for the host's lifetime (index.ts starts it). */
export function productionCapabilities(_db: Db, os: HostOs, reminders: Reminders): AnyCapability[] {
  const apps = new AppIndex(os.apps);
  // Build the app index now, so the first "open notepad" is quick and its grant names the real app.
  void apps.refresh();
  return [
    erase(systemStatus(os.system)),
    erase(appOpen(apps, os.apps)),
    erase(mediaControl(os.keys)),
    erase(reminderSet(reminders)),
  ];
}
