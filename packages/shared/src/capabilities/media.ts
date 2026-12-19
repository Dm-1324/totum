import { z } from "zod";
import type { CapabilitySpec } from "../capability.js";

export const MediaAction = z.enum(["volume_up", "volume_down", "mute", "play_pause", "next", "previous"]);
export type MediaAction = z.infer<typeof MediaAction>;

export const MediaControlInput = z
  .object({
    action: MediaAction,
    /** Volume key presses (each about 2%). Ignored for other actions. */
    steps: z.number().int().min(1).max(25).optional(),
  })
  .strict();
export type MediaControlInput = z.infer<typeof MediaControlInput>;

export const MediaControlOutput = z.object({ action: MediaAction, presses: z.number().int().min(1).max(25) }).strict();
export type MediaControlOutput = z.infer<typeof MediaControlOutput>;

export const mediaControlSpec: CapabilitySpec<MediaControlInput, MediaControlOutput> = {
  id: "media.control",
  tier: 1,
  description:
    "Presses a media key: volume_up, volume_down, mute (toggles), play_pause, next, previous. " +
    "steps = volume presses, about 2% each (default 5). Use for 'volume kam karo', 'gaana roko'. " +
    'Example input: {"action":"volume_down","steps":5}',
  input: MediaControlInput,
  output: MediaControlOutput,
};
