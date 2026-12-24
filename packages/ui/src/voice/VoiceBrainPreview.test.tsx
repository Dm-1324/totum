// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VoiceBrainPreview } from "./VoiceBrainPreview.js";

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

describe("VoiceBrainPreview", () => {
  it("switches across all four preview screens with interactive fake data", () => {
    mockReducedMotion(false);
    render(<VoiceBrainPreview />);

    // 1. Voice island shows all 6 voice states
    expect(screen.getAllByTestId("totum-voice-island")).toHaveLength(6);

    // 2. Voice settings
    fireEvent.click(screen.getByRole("tab", { name: "Voice settings" }));
    expect(screen.getByTestId("totum-voice-settings")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Say it once more" }));
    expect(screen.getByRole("img", { name: "Recorded 3 of 3 times" })).toBeTruthy();

    // 3. Onboarding
    fireEvent.click(screen.getByRole("tab", { name: "Onboarding" }));
    expect(screen.getByTestId("totum-onboarding")).toBeTruthy();
    expect(screen.getByText("What I'll remember")).toBeTruthy();

    // 4. Memory
    fireEvent.click(screen.getByRole("tab", { name: "Memory" }));
    expect(screen.getByTestId("totum-memory-page")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Memories · 6" })).toBeTruthy();
  });

  it("propagates Simulate reduced motion toggle to the active preview screen", () => {
    mockReducedMotion(false);
    render(<VoiceBrainPreview />);

    fireEvent.click(screen.getByLabelText("Simulate reduced motion"));
    for (const island of screen.getAllByTestId("totum-voice-island")) {
      expect(island.getAttribute("data-reduced-motion")).toBe("true");
    }
  });
});
