// The capabilities every build ships (specs: PRODUCTION_CAPABILITY_SPECS in shared).
// Test capabilities are not here: index.ts adds them behind __TOTUM_DEV__ so
// production bundles never contain them (production-build.test.ts).
import { appClose } from "./capabilities/app-close.js";
import { AppIndex, type AppSource, appOpen, windowsAppSource } from "./capabilities/app-open.js";
import { clipboardRead, clipboardWrite } from "./capabilities/clipboard.js";
import { contextActive } from "./capabilities/context-active.js";
import { filesList, filesSearch } from "./capabilities/files-find.js";
import { filesOpen } from "./capabilities/files-open.js";
import { filesRead } from "./capabilities/files-read.js";
import { type KeySender, mediaControl, powerShellKeySender } from "./capabilities/media-control.js";
import { type Reminders, reminderSet } from "./capabilities/reminder-set.js";
import { nodeSystemProbe, type SystemProbe, systemStatus } from "./capabilities/system-status.js";
import type { Db } from "./db.js";
import { type AnyCapability, erase } from "./engine.js";
import { type ActiveWindowReader, windowsActiveWindow } from "./os/active-window.js";
import { type ClipboardOs, windowsClipboard } from "./os/clipboard.js";
import { type AppCloser, windowsAppCloser } from "./os/close-app.js";
import { type FileOpener, windowsFileOpener } from "./os/open-file.js";
import { type UserFolderPaths, UserFolders } from "./user-folders.js";

/** Everything the capabilities touch on the machine; tests pass fakes. */
export interface HostOs {
  system: SystemProbe;
  keys: KeySender;
  apps: AppSource;
  closeApp: AppCloser;
  folders: UserFolders;
  clipboard: ClipboardOs;
  openFile: FileOpener;
  activeWindow: ActiveWindowReader;
}

/** The real machine. `appData` is the user's roaming AppData folder, from main. */
export function windowsOs(appData: string | undefined, folders: UserFolderPaths): HostOs {
  return { system: nodeSystemProbe, keys: powerShellKeySender, apps: windowsAppSource(appData), closeApp: windowsAppCloser(), folders: new UserFolders(folders), clipboard: windowsClipboard(), openFile: windowsFileOpener(), activeWindow: windowsActiveWindow() };
}

const noApps: AppSource = { shortcuts: async () => [], packaged: async () => [], launch: async () => "failed" };
/** For tests that only need the list of capabilities: touches nothing. */
export const inertOs: HostOs = { system: nodeSystemProbe, keys: async () => false, apps: noApps, closeApp: async () => "failed", folders: new UserFolders({}), clipboard: { read: async () => ({ kind: "failed" }), write: async () => false }, openFile: async () => "failed", activeWindow: async () => undefined };

/** `reminders` keeps reminder timers for the host's lifetime (index.ts starts it). */
export function productionCapabilities(_db: Db, os: HostOs, reminders: Reminders): AnyCapability[] {
  const apps = new AppIndex(os.apps);
  // Build the app index now, so the first "open notepad" is quick and its grant names the real app.
  void apps.refresh();
  return [
    erase(systemStatus(os.system)),
    erase(appOpen(apps, os.apps)),
    erase(appClose(apps, os.closeApp)),
    erase(mediaControl(os.keys)),
    erase(reminderSet(reminders)),
    erase(filesSearch(os.folders)),
    erase(filesList(os.folders)),
    erase(filesRead(os.folders)),
    erase(clipboardRead(os.clipboard)),
    erase(clipboardWrite(os.clipboard)),
    erase(filesOpen(os.folders, os.openFile)),
    erase(contextActive(os.activeWindow)),
  ];
}
