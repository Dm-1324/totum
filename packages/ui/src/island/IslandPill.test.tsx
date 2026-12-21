// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COMPACT_ISLAND_STATES,
  IslandPill,
  PILL_SIZES,
  type CompactIslandState,
} from "./IslandPill.js";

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
  vi.restoreAllMocks();
});

describe("IslandPill", () => {
  it.each(COMPACT_ISLAND_STATES)(
    "renders %s with exact design pill size and border radius",
    (state: CompactIslandState) => {
      mockReducedMotion(false);
      render(
        <IslandPill
          state={state}
          stepText="Rerunning the build"
          stepProgress="2/4"
          resultText="Found it: a missing import"
        />,
      );
      const pill = screen.getByTestId("totum-pill");
      const expected = PILL_SIZES[state];
      expect(pill.getAttribute("data-state")).toBe(state);
      expect(pill.style.width).toBe(`${expected.width}px`);
      expect(pill.style.height).toBe(`${expected.height}px`);
      expect(pill.style.borderRadius).toBe(`${expected.radius}px`);
      expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe(state);
    },
  );

  it("shows 5 teal bars in listen and 3 white bars in speak", () => {
    mockReducedMotion(false);
    const { rerender } = render(<IslandPill state="listen" />);
    const listenBars = screen.getByTestId("totum-listen-bars").children;
    expect(listenBars).toHaveLength(5);
    expect((listenBars[0] as HTMLElement).style.backgroundColor).toBe("rgb(124, 242, 213)");
    expect((listenBars[0] as HTMLElement).className).toContain("totum-wave");

    rerender(<IslandPill state="speak" />);
    const speakBars = screen.getByTestId("totum-speak-bars").children;
    expect(speakBars).toHaveLength(3);
    expect((speakBars[0] as HTMLElement).style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect((speakBars[0] as HTMLElement).className).toContain("totum-wave");
  });

  it("shows step text and progress in act, one-line result in done, and mic-off icon in muted", () => {
    mockReducedMotion(false);
    const { rerender } = render(<IslandPill state="act" stepText="Rerunning the build" stepProgress="2/4" />);
    expect(screen.getByText("Rerunning the build")).toBeTruthy();
    expect(screen.getByText("2/4")).toBeTruthy();

    rerender(<IslandPill state="done" resultText="Found it: a missing import" />);
    expect(screen.getByText("Found it: a missing import")).toBeTruthy();

    rerender(<IslandPill state="muted" />);
    expect(screen.getByRole("img", { name: "Microphone off" })).toBeTruthy();
  });

  it("renders expanded ask and open states with README sizes and radii", () => {
    mockReducedMotion(false);
    const { rerender } = render(<IslandPill state="ask">Ask body</IslandPill>);
    const pill = screen.getByTestId("totum-pill");
    expect(pill.style.width).toBe("360px");
    expect(pill.style.minHeight).toBe("168px");
    expect(pill.style.borderRadius).toBe("26px");
    expect(screen.getByText("Ask body")).toBeTruthy();

    rerender(<IslandPill state="open">Open body</IslandPill>);
    expect(pill.style.width).toBe("600px");
    expect(pill.style.height).toBe("276px");
    expect(pill.style.borderRadius).toBe("28px");
    expect(screen.getByText("Open body")).toBeTruthy();
  });

  it("calls onClick when the compact pill is clicked", () => {
    mockReducedMotion(false);
    const onClick = vi.fn();
    render(<IslandPill state="rest" onClick={onClick} />);
    fireEvent.click(screen.getByRole("button", { name: "Open Totum" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("stops voice-bar wave animation when prefers-reduced-motion is enabled", () => {
    mockReducedMotion(true);
    render(<IslandPill state="listen" />);
    const bars = screen.getByTestId("totum-listen-bars").children;
    expect((bars[0] as HTMLElement).className).not.toContain("totum-wave");
    expect(screen.getByTestId("totum-pill").getAttribute("data-reduced-motion")).toBe("true");
  });

  it("renders hostile step/result text literally as text nodes", () => {
    mockReducedMotion(false);
    const hostile = '<img src=x onerror="window.pwned=1">';
    render(<IslandPill state="act" stepText={hostile} />);
    const text = screen.getByText(hostile);
    expect(text.children).toHaveLength(0);
    expect(screen.getByTestId("totum-pill").querySelector("img")).toBeNull();
  });
});
