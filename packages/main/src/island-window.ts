// The island: one frameless, transparent, always-on-top window at the top
// centre of the display under the cursor. It is only as big as the pill plus
// room for its shadow, and lets clicks through except over the pill. The
// renderer can't see the screen, so main watches the cursor for it.
import { ISLAND_LOOK, type IslandLook, type IslandSize } from "@totum/shared";

export const TOP_MARGIN = 10;
/** Room around the pill for its shadow. */
export const PAD_X = 32;
export const PAD_BOTTOM = 44;
export const CURSOR_POLL_MS = 50;
/** A shrinking window waits for the pill's 280 ms size animation. */
export const SHRINK_DELAY_MS = 300;
export const REST_SIZE: IslandSize = { width: 124, height: 34 };
/** How close the cursor must be to the pill's centre before the eyes follow it. */
const NEAR = 380;

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  width: number;
  height: number;
}
export interface Display {
  id: number;
  workArea: Rect;
}

export interface IslandWindow {
  isDestroyed(): boolean;
  hide(): void;
  /** Shows without taking focus. */
  showInactive(): void;
  setBounds(bounds: Rect): void;
  setIgnoreMouseEvents(ignore: boolean, options?: { forward: boolean }): void;
  send(channel: string, payload: unknown): void;
}

export interface IslandDeps {
  window: IslandWindow;
  cursor: () => Point;
  displayNearest: (point: Point) => Display;
  /** False hides the island (a full-screen app, with nothing to ask). */
  visible?: () => boolean;
  /** The hidden island came back on screen. */
  onShown?: () => void;
}

/** The window's bounds for a pill of `size` on `display`. */
export function islandBounds(display: Display, size: IslandSize): Rect {
  const area = display.workArea;
  const width = Math.min(size.width + 2 * PAD_X, area.width);
  const height = Math.min(TOP_MARGIN + size.height + PAD_BOTTOM, area.height);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y, width, height };
}

/** Where the pill itself is on screen. */
export function pillRect(display: Display, size: IslandSize): Rect {
  const area = display.workArea;
  return { x: area.x + Math.round((area.width - size.width) / 2), y: area.y + TOP_MARGIN, ...size };
}

/** A window of `size` centred on `display`, no larger than its work area. */
export function centredOn(display: Display, size: IslandSize): Rect {
  const area = display.workArea;
  const width = Math.min(size.width, area.width);
  const height = Math.min(size.height, area.height);
  return { x: area.x + Math.round((area.width - width) / 2), y: area.y + Math.round((area.height - height) / 2), width, height };
}

export const isInside = (p: Point, r: Rect): boolean =>
  p.x >= r.x && p.x < r.x + r.width && p.y >= r.y && p.y < r.y + r.height;

/** The eyes' offsets toward the cursor (docs/design/island/Live.dc.html). */
export function lookAt(cursor: Point, pill: Rect): IslandLook {
  const dx = cursor.x - (pill.x + pill.width / 2);
  const dy = cursor.y - (pill.y + 18);
  if (Math.hypot(dx, dy) >= NEAR) return { x: 0, y: 0 };
  return { x: Math.max(-3, Math.min(3, dx / 70)), y: Math.max(-2, Math.min(3, dy / 60)) };
}

export class IslandController {
  readonly #deps: IslandDeps;
  #size: IslandSize = REST_SIZE;
  #display: Display;
  #look: IslandLook = { x: 0, y: 0 };
  #ignoring: boolean | undefined;
  #hidden = false;
  #shrink: ReturnType<typeof setTimeout> | undefined;
  #poll: ReturnType<typeof setInterval> | undefined;

  constructor(deps: IslandDeps) {
    this.#deps = deps;
    this.#display = deps.displayNearest(deps.cursor());
  }

  start(): void {
    this.#deps.window.setBounds(islandBounds(this.#display, this.#size));
    this.#setIgnoring(true);
    this.#poll = setInterval(() => this.tick(), CURSOR_POLL_MS);
  }

  stop(): void {
    clearInterval(this.#poll);
    clearTimeout(this.#shrink);
  }

  /** The pill is about to be `size`: grow the window first, shrink it after the animation. */
  resize(size: IslandSize): void {
    if (this.#deps.window.isDestroyed()) return;
    clearTimeout(this.#shrink);
    const room = {
      width: Math.max(size.width, this.#size.width),
      height: Math.max(size.height, this.#size.height),
    };
    this.#size = size;
    this.#deps.window.setBounds(islandBounds(this.#display, room));
    if (room.width !== size.width || room.height !== size.height) {
      this.#shrink = setTimeout(() => {
        if (!this.#deps.window.isDestroyed()) this.#deps.window.setBounds(islandBounds(this.#display, this.#size));
      }, SHRINK_DELAY_MS);
    }
    this.tick();
  }

  /** Moves the island, whatever its size, to the display the user is on: a new question, or a summons. */
  toCursor(): void {
    const { window, cursor, displayNearest } = this.#deps;
    if (window.isDestroyed()) return;
    const display = displayNearest(cursor());
    if (display.id !== this.#display.id) this.#moveTo(display);
  }

  #moveTo(display: Display): void {
    this.#display = display;
    const bounds = islandBounds(display, this.#size);
    this.#deps.window.setBounds(bounds);
    // Again: with another scale factor, Windows resizes the window as it crosses over.
    this.#deps.window.setBounds(bounds);
  }

  /** Follows the cursor: which display, whether clicks pass through, where the eyes look. */
  tick(): void {
    const { window, cursor, displayNearest } = this.#deps;
    if (window.isDestroyed()) return this.stop();
    const hide = this.#deps.visible?.() === false;
    if (hide !== this.#hidden) {
      this.#hidden = hide;
      if (hide) window.hide();
      else {
        window.showInactive();
        this.#deps.onShown?.();
      }
    }
    const point = cursor();
    const display = displayNearest(point);
    // An expanded island (a question, the open view) stays where the user is reading it.
    const moved = display.id !== this.#display.id && this.#size.height <= REST_SIZE.height;
    const changed = display.id === this.#display.id && !sameRect(display.workArea, this.#display.workArea);
    if (moved || changed) this.#moveTo(display);
    const pill = pillRect(this.#display, this.#size);
    this.#setIgnoring(!isInside(point, pill));
    const look = lookAt(point, pill);
    const rested = look.x === 0 && look.y === 0;
    if (
      Math.abs(look.x - this.#look.x) > 0.25 ||
      Math.abs(look.y - this.#look.y) > 0.25 ||
      (rested && (this.#look.x !== 0 || this.#look.y !== 0))
    ) {
      this.#look = look;
      window.send(ISLAND_LOOK, look);
    }
  }

  #setIgnoring(ignore: boolean): void {
    if (ignore === this.#ignoring) return;
    this.#ignoring = ignore;
    this.#deps.window.setIgnoreMouseEvents(ignore, { forward: true });
  }
}

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
