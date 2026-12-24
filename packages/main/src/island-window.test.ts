import { ISLAND_LOOK } from "@totum/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { centredOn, type Display, IslandController, islandBounds, lookAt, pillRect, type Point, type Rect, SHRINK_DELAY_MS } from "./island-window.js";

const main: Display = { id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
const second: Display = { id: 2, workArea: { x: 1920, y: 0, width: 1280, height: 984 } };

function setup(visible: () => boolean = () => true) {
  const shown: Array<boolean | string> = [];
  let cursor: Point = { x: 100, y: 900 };
  const bounds: Rect[] = [];
  const ignored: boolean[] = [];
  const sent: unknown[] = [];
  const controller = new IslandController({
    window: {
      isDestroyed: () => false,
      hide: () => shown.push(false),
      showInactive: () => shown.push(true),
      setBounds: (b) => bounds.push(b),
      setIgnoreMouseEvents: (ignore) => ignored.push(ignore),
      send: (channel, payload) => sent.push([channel, payload]),
    },
    cursor: () => cursor,
    displayNearest: (p) => (p.x >= 1920 ? second : main),
    visible,
    onShown: () => shown.push("onShown"),
  });
  controller.start();
  const move = (p: Point) => {
    cursor = p;
    controller.tick();
  };
  return { controller, bounds, ignored, sent, shown, move };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("island window", () => {
  it("sits top centre with room for the shadow, the pill 10 px down", () => {
    expect(islandBounds(main, { width: 124, height: 34 })).toEqual({ x: 866, y: 0, width: 188, height: 88 });
    expect(pillRect(main, { width: 124, height: 34 })).toEqual({ x: 898, y: 10, width: 124, height: 34 });
    expect(islandBounds(second, { width: 600, height: 2000 }).height).toBe(984);
  });

  it("passes clicks through except over the pill", () => {
    const { ignored, move } = setup();
    expect(ignored).toEqual([true]);
    move({ x: 960, y: 20 });
    move({ x: 961, y: 21 });
    expect(ignored).toEqual([true, false]);
    move({ x: 880, y: 20 }); // inside the window, outside the pill
    expect(ignored).toEqual([true, false, true]);
  });

  it("grows at once and shrinks only after the animation", () => {
    const { controller, bounds } = setup();
    controller.resize({ width: 600, height: 276 });
    expect(bounds.at(-1)).toMatchObject({ width: 664, height: 330 });
    controller.resize({ width: 124, height: 34 });
    expect(bounds.at(-1)).toMatchObject({ width: 664, height: 330 });
    vi.advanceTimersByTime(SHRINK_DELAY_MS);
    expect(bounds.at(-1)).toMatchObject({ width: 188, height: 88 });
  });

  it("follows the cursor's display while small, and stays put while expanded", () => {
    const { controller, bounds, move } = setup();
    move({ x: 2500, y: 500 });
    expect(bounds.at(-1)).toMatchObject({ x: 1920 + 546, width: 188 });
    controller.resize({ width: 360, height: 168 });
    const before = bounds.length;
    move({ x: 100, y: 500 });
    expect(bounds).toHaveLength(before);
  });

  it("goes to the cursor's display for a question or a summons, even while expanded", () => {
    const { controller, bounds, move } = setup();
    controller.resize({ width: 600, height: 276 });
    move({ x: 2500, y: 500 });
    expect(bounds.at(-1)).toMatchObject({ x: 628 }); // still where it was being read
    controller.toCursor();
    expect(bounds.at(-1)).toEqual({ x: 1920 + 308, y: 0, width: 664, height: 330 });
    controller.resize({ width: 360, height: 168 }); // the question's own size, same display
    expect(bounds.at(-1)).toMatchObject({ x: 1920 + 308 });
    const before = bounds.length;
    controller.toCursor();
    expect(bounds).toHaveLength(before);
  });

  it("centres the Log window on a display, displays left of the main one too", () => {
    expect(centredOn(second, { width: 760, height: 520 })).toEqual({ x: 2180, y: 232, width: 760, height: 520 });
    const left: Display = { id: 3, workArea: { x: -1280, y: 0, width: 1280, height: 400 } };
    expect(centredOn(left, { width: 760, height: 520 })).toEqual({ x: -1020, y: 0, width: 760, height: 400 });
  });

  it("hides while told to and comes back without taking focus", () => {
    let visible = true;
    const { controller, shown } = setup(() => visible);
    visible = false;
    controller.tick();
    controller.tick();
    visible = true;
    controller.tick();
    expect(shown).toEqual([false, true, "onShown"]);
  });

  it("turns the eyes toward a near cursor and rests them when it leaves", () => {
    const { sent, move } = setup();
    move({ x: 1100, y: 60 });
    move({ x: 1101, y: 60 }); // too small a change to send
    move({ x: 100, y: 900 });
    expect(sent).toEqual([
      [ISLAND_LOOK, { x: 2, y: expect.closeTo(0.53, 1) }],
      [ISLAND_LOOK, { x: 0, y: 0 }],
    ]);
    expect(lookAt({ x: 1200, y: 300 }, pillRect(main, { width: 124, height: 34 }))).toEqual({ x: 3, y: 3 });
  });
});
