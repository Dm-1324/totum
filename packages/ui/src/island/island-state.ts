// Which face of the island shows. One pure function, so the order is in one place:
// a question beats everything, then the green flash, then what the user opened,
// then the running task, then its result.
import type { IslandState } from "./IslandPill.js";

export interface IslandInputs {
  asking: boolean;
  approved: boolean;
  open: boolean;
  busy: boolean;
  speaking: boolean;
  /** What the user said is being turned into text. */
  reading: boolean;
  muted: boolean;
  step: string | undefined;
  done: boolean;
}

export function islandState(i: IslandInputs): IslandState {
  if (i.asking) return "ask";
  if (i.approved) return "approved";
  if (i.open) return "open";
  if (i.busy) return i.step === undefined ? "think" : "act";
  if (i.reading) return "think";
  if (i.speaking) return "speak";
  if (i.done) return "done";
  return i.muted ? "muted" : "rest";
}
