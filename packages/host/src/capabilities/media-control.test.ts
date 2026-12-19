import type { MediaAction } from "@totum/shared";
import { describe, expect, it } from "vitest";
import { erase } from "../engine.js";
import { allowSession, call, makeEngine, scriptedUser } from "../engine.fixture.js";
import { type KeySender, MEDIA_SCOPE, mediaControl } from "./media-control.js";
import { requiredCapabilityTests } from "./required.fixture.js";

const pressed: Array<[MediaAction, number]> = [];
const keys: KeySender = async (action, presses) => (pressed.push([action, presses]), true);

requiredCapabilityTests({
  id: "media.control",
  tier: 1,
  input: { action: "volume_down", steps: 5 },
  scope: MEDIA_SCOPE,
  make: () => [erase(mediaControl(keys))],
  effects: () => pressed.length,
});

function setup(send: KeySender = keys) {
  const f = makeEngine({ capabilities: () => [erase(mediaControl(send))] });
  f.grants.add({ capability: "media.control", scope: MEDIA_SCOPE, lifetime: "session" });
  const press = (input: unknown) => f.engine.call(call("media.control", input), scriptedUser([]).ask);
  return { f, press };
}

describe("media.control", () => {
  it("presses volume keys the requested number of times, 5 by default", async () => {
    const { press } = setup();
    pressed.length = 0;
    expect(await press({ action: "volume_up", steps: 3 })).toMatchObject({ ok: true, output: { action: "volume_up", presses: 3 } });
    await press({ action: "volume_down" });
    await press({ action: "play_pause", steps: 9 }); // steps only apply to volume
    expect(pressed).toEqual([
      ["volume_up", 3],
      ["volume_down", 5],
      ["play_pause", 1],
    ]);
  });

  it.each(["mute", "play_pause", "next", "previous"] as const)("%s can't be undone honestly, so the log shows it as not undoable", async (action) => {
    const { f, press } = setup();
    await press({ action });
    pressed.length = 0;
    const [entry] = f.audit.list();
    expect(entry!.undoable).toBe(false);
    expect(await f.engine.undo(entry!.id)).toMatchObject({ ok: false, code: "not_undoable" });
    expect(pressed).toEqual([]);
  });

  it.each([
    ["volume_up", 3, "volume_down"],
    ["volume_down", 4, "volume_up"],
  ] as const)("undo of %s presses the inverse key", async (action, steps, inverse) => {
    const { f, press } = setup();
    await press({ action, steps });
    pressed.length = 0;
    const [entry] = f.audit.list();
    expect(entry!.undoable).toBe(true);
    expect(await f.engine.undo(entry!.id)).toMatchObject({ ok: true });
    expect(pressed).toEqual([[inverse, steps]]);
  });

  it("describes the exact action for the approval dialog", () => {
    const capability = mediaControl(keys);
    expect(capability.describe({ action: "volume_down", steps: 5 })).toBe("Turn the volume down by 5 steps (about 10%)");
    expect(capability.describe({ action: "next" })).toBe("Skip to the next track");
  });

  it("refuses an unknown action or too many steps before anything runs", async () => {
    const { press } = setup();
    pressed.length = 0;
    expect(await press({ action: "shutdown" })).toMatchObject({ ok: false, code: "invalid_input" });
    expect(await press({ action: "volume_up", steps: 1000 })).toMatchObject({ ok: false, code: "invalid_input" });
    expect(pressed).toEqual([]);
  });

  it("fails with a hint when Windows rejects the key", async () => {
    const { press } = setup(async () => false);
    expect(await press({ action: "mute" })).toMatchObject({ ok: false, code: "key_failed", hint: expect.any(String) });
  });
});
