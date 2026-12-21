// What the island says about a capability. Fixed words chosen here, never the
// model's, so outside content can't write on the island. No zod: the ui bundles this.

const LABELS: Record<string, { doing: string; done: string }> = {
  "system.status": { doing: "Checking your computer", done: "Checked your computer" },
  "app.open": { doing: "Opening an app", done: "Opened an app" },
  "media.control": { doing: "Using media controls", done: "Used media controls" },
  "reminder.set": { doing: "Setting a reminder", done: "Set a reminder" },
};

const OTHER = { doing: "Working", done: "Ran a step" };

export const capabilityLabel = (capability: string): { doing: string; done: string } =>
  Object.hasOwn(LABELS, capability) ? LABELS[capability]! : OTHER;
