// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BLINK_DURATION_MS,
  BLINK_MAX_MS,
  BLINK_MIN_MS,
  EYE_MOODS,
  EYE_MOOD_SPECS,
  Eyes,
  type EyeMood,
} from "./Eyes.js";

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)" ? matches : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Eyes", () => {
  it.each(EYE_MOODS)("renders mood %s with exact design dimensions", (mood: EyeMood) => {
    mockReducedMotion(false);
    render(<Eyes mood={mood} scale={2} />);
    const box = screen.getByTestId("totum-eyes");
    expect(box.getAttribute("data-mood")).toBe(mood);
    expect(box.style.width).toBe("120px");
    expect(box.style.height).toBe("56px");

    const spec = EYE_MOOD_SPECS[mood];
    const left = box.querySelector<HTMLElement>('[data-eye="left"]')!;
    const right = box.querySelector<HTMLElement>('[data-eye="right"]')!;
    expect(left.style.width).toBe(`${spec.w}px`);
    expect(left.style.height).toBe(`${spec.h}px`);
    expect(right.style.width).toBe(`${spec.w}px`);
    expect(right.style.height).toBe(`${spec.h}px`);
    expect(left.style.borderRadius).toBe(spec.radius);
  });

  it("animates think by squeezing the right eye after the left (no spinner)", () => {
    mockReducedMotion(false);
    render(<Eyes mood="think" />);
    const box = screen.getByTestId("totum-eyes");
    const left = box.querySelector<HTMLElement>('[data-eye="left"]')!;
    const right = box.querySelector<HTMLElement>('[data-eye="right"]')!;
    expect(box.getAttribute("data-thinking")).toBe("true");
    expect(left.className).toContain("totum-think");
    expect(left.className).not.toContain("totum-think-late");
    expect(right.className).toContain("totum-think");
    expect(right.className).toContain("totum-think-late");
  });

  it("clamps lookX to -3..3 and lookY to -2..3, and ignores look offsets when done or muted", () => {
    mockReducedMotion(false);
    const { rerender } = render(<Eyes mood="listen" lookX={10} lookY={-10} />);
    let track = screen.getByTestId("totum-eyes").querySelector<HTMLElement>(".totum-eye-track")!;
    expect(track.style.transform).toBe("translate(3px, -2px)");

    rerender(<Eyes mood="listen" lookX={-10} lookY={10} />);
    track = screen.getByTestId("totum-eyes").querySelector<HTMLElement>(".totum-eye-track")!;
    expect(track.style.transform).toBe("translate(-3px, 3px)");

    rerender(<Eyes mood="done" lookX={3} lookY={3} />);
    track = screen.getByTestId("totum-eyes").querySelector<HTMLElement>(".totum-eye-track")!;
    expect(track.style.transform).toBe("translate(0px, 2px)");

    rerender(<Eyes mood="muted" lookX={3} lookY={3} />);
    track = screen.getByTestId("totum-eyes").querySelector<HTMLElement>(".totum-eye-track")!;
    expect(track.style.transform).toBe("translate(0px, 2px)");
  });

  it("blinks at random intervals between 4 and 6 seconds, never in rhythm", () => {
    mockReducedMotion(false);
    vi.useFakeTimers();
    const random = vi.spyOn(Math, "random").mockReturnValueOnce(0.1).mockReturnValueOnce(0.9);
    const firstDelay = BLINK_MIN_MS + 0.1 * (BLINK_MAX_MS - BLINK_MIN_MS); // 4200 ms
    const secondDelay = BLINK_MIN_MS + 0.9 * (BLINK_MAX_MS - BLINK_MIN_MS); // 5800 ms

    render(<Eyes mood="rest" reducedMotion={false} />);
    const box = screen.getByTestId("totum-eyes");
    expect(box.getAttribute("data-blinking")).toBe("false");

    act(() => {
      vi.advanceTimersByTime(firstDelay - 1);
    });
    expect(box.getAttribute("data-blinking")).toBe("false");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(box.getAttribute("data-blinking")).toBe("true");
    expect(box.querySelector('[data-eye="left"]')!.className).toContain("totum-eye-blink");

    act(() => {
      vi.advanceTimersByTime(BLINK_DURATION_MS);
    });
    expect(box.getAttribute("data-blinking")).toBe("false");

    act(() => {
      vi.advanceTimersByTime(secondDelay - 1);
    });
    expect(box.getAttribute("data-blinking")).toBe("false");

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(box.getAttribute("data-blinking")).toBe("true");
    expect(random).toHaveBeenCalledTimes(2);
  });

  it("does not blink in moods that should hold still (ask, approved, done, muted)", () => {
    mockReducedMotion(false);
    vi.useFakeTimers();
    for (const mood of ["ask", "approved", "done", "muted"] as const) {
      render(<Eyes mood={mood} />);
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.getByTestId("totum-eyes").getAttribute("data-blinking")).toBe("false");
      cleanup();
    }
  });

  it("stops blinking and think animation when prefers-reduced-motion is enabled", () => {
    mockReducedMotion(true);
    vi.useFakeTimers();

    const { rerender } = render(<Eyes mood="rest" />);
    const box = screen.getByTestId("totum-eyes");
    expect(box.getAttribute("data-reduced-motion")).toBe("true");

    act(() => {
      vi.advanceTimersByTime(12_000);
    });
    expect(box.getAttribute("data-blinking")).toBe("false");

    rerender(<Eyes mood="think" />);
    expect(box.getAttribute("data-thinking")).toBe("false");
    expect(box.querySelector('[data-eye="left"]')!.className).not.toContain("totum-think");
    expect(box.querySelector('[data-eye="right"]')!.className).not.toContain("totum-think");
  });

  it("leaves no timer behind when unmounted", () => {
    vi.useFakeTimers();
    const { unmount } = render(<Eyes mood="rest" reducedMotion={false} />);
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});
