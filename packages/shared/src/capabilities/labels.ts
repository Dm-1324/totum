// What the island says about a capability. Fixed words chosen here, never the
// model's, so outside content can't write on the island. No zod: the ui bundles this.

const LABELS: Record<string, { doing: string }> = {
  "system.status": { doing: "Checking your computer" },
  "app.open": { doing: "Opening an app" },
  "media.control": { doing: "Using media controls" },
  "reminder.set": { doing: "Setting a reminder" },
};

const OTHER = { doing: "Working" };

export const capabilityLabel = (capability: string): { doing: string } =>
  Object.hasOwn(LABELS, capability) ? LABELS[capability]! : OTHER;
