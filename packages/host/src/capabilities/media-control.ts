// media.control (tier 1): presses media keys. Volume steps can be undone (the
// inverse key; approximate if the volume hit 0% or 100%). Mute, play/pause and
// track skips get no undo: a toggle can't tell whether the user changed it
// since, and "previous" usually restarts the track instead of going back.
import {
  type Capability,
  type MediaAction,
  MediaAction as MediaActionSchema,
  type MediaControlInput,
  type MediaControlOutput,
  mediaControlSpec,
  type Result,
  type Scope,
} from "@totum/shared";
import { runPowerShell } from "../os/powershell.js";

export const MEDIA_SCOPE: Scope = { kind: "app", app: "windows-media" };
export const DEFAULT_VOLUME_STEPS = 5;

/** Presses a media key `presses` times. Injectable for tests. */
export type KeySender = (action: MediaAction, presses: number) => Promise<boolean>;

const isVolume = (action: MediaAction) => action === "volume_up" || action === "volume_down";

const INVERSE: Record<MediaAction, MediaAction> = {
  volume_up: "volume_down",
  volume_down: "volume_up",
  mute: "mute",
  play_pause: "play_pause",
  next: "previous",
  previous: "next",
};

const WORDS: Record<MediaAction, string> = {
  volume_up: "Turn the volume up",
  volume_down: "Turn the volume down",
  mute: "Mute or unmute the sound",
  play_pause: "Play or pause the media that's playing",
  next: "Skip to the next track",
  previous: "Go back to the previous track",
};

const pressesFor = (input: MediaControlInput) => (isVolume(input.action) ? (input.steps ?? DEFAULT_VOLUME_STEPS) : 1);

export function mediaControl(send: KeySender): Capability<MediaControlInput, MediaControlOutput> {
  return {
    ...mediaControlSpec,
    scopeOf: () => MEDIA_SCOPE,
    describe: (input) => {
      const presses = pressesFor(input);
      return isVolume(input.action) ? `${WORDS[input.action]} by ${presses} steps (about ${presses * 2}%)` : WORDS[input.action];
    },
    async run(input): Promise<Result<MediaControlOutput>> {
      const presses = pressesFor(input);
      if (!(await send(input.action, presses))) {
        return { ok: false, code: "key_failed", message: "Windows didn't accept the media key.", hint: "Tell the user it didn't work.", untrusted: false };
      }
      const output = { action: input.action, presses };
      return isVolume(input.action)
        ? { ok: true, untrusted: false, output, undo: { action: input.action, presses } }
        : { ok: true, untrusted: false, output };
    },
    async undo({ token }): Promise<Result<null>> {
      const record = typeof token === "object" && token !== null && !Array.isArray(token) ? token : {};
      const action = MediaActionSchema.safeParse(record["action"]);
      const presses = record["presses"];
      if (!action.success || !isVolume(action.data) || typeof presses !== "number" || !Number.isInteger(presses) || presses < 1 || presses > 25) {
        return { ok: false, code: "undo_failed", message: "This entry's undo record is unreadable.", untrusted: false };
      }
      if (!(await send(INVERSE[action.data], presses))) {
        return { ok: false, code: "undo_failed", message: "Windows didn't accept the media key.", untrusted: false };
      }
      return { ok: true, output: null, untrusted: false };
    },
  };
}

// Virtual-key codes for the media keys; SendKeys sends a char with that code as the key.
const VK: Record<MediaAction, number> = {
  mute: 173,
  volume_down: 174,
  volume_up: 175,
  next: 176,
  previous: 177,
  play_pause: 179,
};

/** The real key sender. Only numbers from the table above reach the script. */
export const powerShellKeySender: KeySender = async (action, presses) => {
  const code = VK[action];
  const count = Math.min(25, Math.max(1, Math.trunc(presses)));
  const script = `$w = New-Object -ComObject WScript.Shell; for ($i = 0; $i -lt ${count}; $i++) { $w.SendKeys([char]${code}) }`;
  return (await runPowerShell(script)).ok;
};
