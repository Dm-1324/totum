// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceIsland, isVoiceMicOpen } from "./VoiceIsland.js";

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

function expectNoTeal(container: HTMLElement) {
  for (const el of Array.from(container.querySelectorAll("*"))) {
    const style = (el as HTMLElement).getAttribute("style") ?? "";
    expect(style.toLowerCase()).not.toContain("7cf2d5");
    expect(style).not.toContain("124, 242, 213");
  }
  expect(container.querySelector(".totum-voice-bar-teal")).toBeNull();
  expect(container.querySelector(".totum-pill-ring-teal")).toBeNull();
  expect(container.querySelector(".totum-pill-ring-teal-soft")).toBeNull();
  expect(container.querySelector(".totum-voice-badge")).toBeNull();
  expect(container.querySelector(".totum-voice-cursor")).toBeNull();
  expect(container.querySelector(".totum-voice-countdown-fill")).toBeNull();
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VoiceIsland", () => {
  it("renders woken state with teal eyes, 4 teal bars, teal ring and live transcript", () => {
    mockReducedMotion(false);
    render(<VoiceIsland state="woken" transcript="battery kitna hai, aur" />);

    const wrap = screen.getByTestId("totum-voice-island");
    expect(wrap.getAttribute("data-mic-open")).toBe("true");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("listen");
    expect(screen.getByTestId("totum-pill").getAttribute("data-ring")).toBe("teal");

    const bars = screen.getByTestId("totum-voice-listen-bars").children;
    expect(bars).toHaveLength(4);
    expect((bars[0] as HTMLElement).className).toContain("totum-voice-bar-teal");
    expect((bars[0] as HTMLElement).className).toContain("totum-wave");

    expect(screen.getByTestId("totum-voice-transcript").textContent).toBe("battery kitna hai, aur|");
  });

  it("renders push-to-talk with listening text and Hold hotkey hint", () => {
    mockReducedMotion(false);
    render(<VoiceIsland state="push-to-talk" pushToTalkKey="Right Ctrl" />);

    expect(screen.getByTestId("totum-voice-island").getAttribute("data-mic-open")).toBe("true");
    expect(screen.getByText("Listening while you hold")).toBeTruthy();
    expect(screen.getByText("Right Ctrl")).toBeTruthy();
    expect(screen.getByTestId("totum-pill").getAttribute("data-ring")).toBe("teal");
  });

  it("renders speaking with white bars, talk-to-interrupt hint and zero teal", () => {
    mockReducedMotion(false);
    const { container } = render(
      <VoiceIsland state="speaking" spokenText="Battery 98% hai, charging pe hai." />,
    );

    expect(isVoiceMicOpen("speaking")).toBe(false);
    expect(screen.getByTestId("totum-voice-island").getAttribute("data-mic-open")).toBe("false");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("speak");
    expect(screen.getByTestId("totum-pill").getAttribute("data-ring")).toBe("none");

    const bars = screen.getByTestId("totum-voice-speak-bars").children;
    expect(bars).toHaveLength(3);
    expect((bars[0] as HTMLElement).className).toContain("totum-voice-bar-white");
    expect(screen.getByText("Battery 98% hai, charging pe hai.")).toBeTruthy();
    expect(screen.getByText("Talk over it to interrupt")).toBeTruthy();

    // Teal only when the mic is open.
    expectNoTeal(container);
  });

  it("renders followup countdown bar with exact width and progressbar values", () => {
    mockReducedMotion(false);
    const { rerender } = render(<VoiceIsland state="followup" secondsLeft={5} totalSeconds={8} />);

    const bar = screen.getByRole("progressbar", { name: "About 5 seconds left" });
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("8");
    expect(bar.getAttribute("aria-valuenow")).toBe("5");
    expect(screen.getByTestId("totum-voice-countdown-fill").style.width).toBe("62.5%");
    expect(screen.getByText("Still listening")).toBeTruthy();
    expect(screen.getByText('Say "bas" or "that\'s all" to end')).toBeTruthy();

    // Clamps out-of-range values cleanly.
    rerender(<VoiceIsland state="followup" secondsLeft={12} totalSeconds={8} />);
    expect(screen.getByTestId("totum-voice-countdown-fill").style.width).toBe("100%");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("8");

    rerender(<VoiceIsland state="followup" secondsLeft={-2} totalSeconds={8} />);
    expect(screen.getByTestId("totum-voice-countdown-fill").style.width).toBe("0%");
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("0");
  });

  it("renders dictation with target app name and Dictation badge", () => {
    mockReducedMotion(false);
    render(<VoiceIsland state="dictation" targetApp="Notepad" />);

    expect(screen.getByTestId("totum-voice-island").getAttribute("data-mic-open")).toBe("true");
    expect(screen.getByText("Typing into Notepad")).toBeTruthy();
    expect(screen.getByText("Dictation")).toBeTruthy();
    expect(screen.getByText("Let go to type. Nothing is sent.")).toBeTruthy();
  });

  it("renders muted with muted eyes, mic-off icon, unmute hint and zero teal", () => {
    mockReducedMotion(false);
    const { container } = render(<VoiceIsland state="muted" muteKey="Ctrl + Alt + Shift + M" />);

    expect(isVoiceMicOpen("muted")).toBe(false);
    expect(screen.getByTestId("totum-voice-island").getAttribute("data-mic-open")).toBe("false");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("muted");
    expect(screen.getByTestId("totum-pill").getAttribute("data-ring")).toBe("none");
    expect(screen.getByTestId("totum-pill").style.height).toBe("46px");
    expect(screen.getByRole("img", { name: "Microphone off" })).toBeTruthy();
    expect(screen.getByText("Ctrl + Alt + Shift + M to unmute")).toBeTruthy();

    // Teal only when the mic is open.
    expectNoTeal(container);
  });

  it("stops bar animation and marks reduced motion when prefers-reduced-motion is enabled", () => {
    mockReducedMotion(true);
    const { rerender } = render(<VoiceIsland state="woken" transcript="hello" />);
    expect(screen.getByTestId("totum-voice-island").getAttribute("data-reduced-motion")).toBe("true");
    expect((screen.getByTestId("totum-voice-listen-bars").children[0] as HTMLElement).className).not.toContain(
      "totum-wave",
    );

    rerender(<VoiceIsland state="speaking" spokenText="hi" />);
    expect((screen.getByTestId("totum-voice-speak-bars").children[0] as HTMLElement).className).not.toContain(
      "totum-wave",
    );
  });

  it("fires onClick callback when provided and renders hostile transcript as literal text", () => {
    mockReducedMotion(false);
    const onClick = vi.fn();
    const hostile = '<img src=x onerror="window.pwned=1">';
    render(<VoiceIsland state="woken" transcript={hostile} onClick={onClick} />);

    fireEvent.click(screen.getByRole("button", { name: "Totum is listening" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByTestId("totum-voice-transcript").querySelector("img")).toBeNull();
    expect(screen.getByTestId("totum-voice-transcript").textContent).toBe(`${hostile}|`);
  });
});
