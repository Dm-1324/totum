import { describe, expect, it, vi } from "vitest";
import { IslandVisibility } from "./visibility.js";

function setup() {
  let needed: string | undefined;
  const log = vi.fn();
  const island = new IslandVisibility({ needed: () => needed, log });
  return { island, log, need: (why: string | undefined) => (needed = why) };
}

describe("IslandVisibility", () => {
  it("hides for a full-screen app and comes back after it, saying why once", () => {
    const { island, log } = setup();
    expect(island.visible()).toBe(true);
    island.setFullscreen(true);
    expect([island.visible(), island.visible()]).toEqual([false, false]);
    island.setFullscreen(false);
    expect(island.visible()).toBe(true);
    const said = log.mock.calls.map((call) => call[1] as string);
    expect(said).toEqual(["main: fullscreen.changed", "main: island hidden", "main: fullscreen.changed", "main: island shown"]);
  });

  it("a question or a running talk keeps it there", () => {
    const { island, need } = setup();
    island.setFullscreen(true);
    need("a question");
    expect(island.visible()).toBe(true);
    need(undefined);
    expect(island.visible()).toBe(false);
  });

  it("a talk over a full-screen app stays until its answer has been shown", () => {
    const { island, need } = setup();
    island.setFullscreen(true);
    island.summon();
    need("talking");
    // Let go: reading, then the task. The thinking pill is as small as the resting one.
    need("reading");
    island.rested();
    need("a task");
    island.rested();
    need(undefined);
    // The answer is on the island now, which says nothing until it shrinks again.
    expect(island.visible()).toBe(true);
    island.rested();
    expect(island.visible()).toBe(false);
  });

  it("an app going full-screen ends a summons, but not a talk", () => {
    const { island, need } = setup();
    island.summon();
    island.setFullscreen(true);
    expect(island.visible()).toBe(false);
    island.setFullscreen(false);
    island.summon();
    need("talking");
    island.setFullscreen(true);
    need(undefined);
    expect(island.visible()).toBe(true);
  });
});
