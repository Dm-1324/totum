// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { APPROVED_FLASH_MS, IslandPreview } from "./IslandPreview.js";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("IslandPreview", () => {
  it("starts resting and lets a user click through every state", () => {
    render(<IslandPreview />);
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("rest");

    const states = [
      ["Listening", "listen"],
      ["Thinking", "think"],
      ["Acting", "act"],
      ["Asking you", "ask"],
      ["Approved", "approved"],
      ["Speaking", "speak"],
      ["Done", "done"],
      ["Muted", "muted"],
      ["Open", "open"],
      ["Resting", "rest"],
    ] as const;

    for (const [label, expected] of states) {
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe(expected);
    }
  });

  it("runs approved (0.8 s) -> act -> done -> rest when Approve is clicked", () => {
    vi.useFakeTimers();
    render(<IslandPreview />);

    fireEvent.click(screen.getByRole("button", { name: "Asking you" }));
    const approve = screen.getByRole("button", { name: "Approve" });
    fireEvent.pointerDown(approve, { button: 0, pointerType: "mouse" });
    fireEvent.click(approve, { detail: 1 });
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("approved");

    act(() => {
      vi.advanceTimersByTime(APPROVED_FLASH_MS);
    });
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("act");

    act(() => {
      vi.advanceTimersByTime(1_600);
    });
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("done");

    act(() => {
      vi.advanceTimersByTime(2_600);
    });
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("rest");
  });

  it("opens from rest on pill click, and Review jumps into the approval state", () => {
    render(<IslandPreview />);
    fireEvent.click(screen.getByRole("button", { name: "Open Totum" }));
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("open");

    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(screen.getByTestId("totum-pill").getAttribute("data-state")).toBe("ask");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Reject" }));
  });

  it("propagates the reduced-motion toggle to the island", () => {
    render(<IslandPreview />);
    fireEvent.click(screen.getByLabelText("Simulate reduced motion"));
    expect(screen.getByTestId("totum-pill").getAttribute("data-reduced-motion")).toBe("true");
  });
});
