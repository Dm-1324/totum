// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { greetingForHour, IslandOpen, type RecentItem } from "./IslandOpen.js";

afterEach(cleanup);

const SAMPLE_ITEMS: RecentItem[] = [
  { id: 1, text: "Approve the draft to Rahul", needsYou: true },
  { id: 2, text: "Found the build error in shop", time: "10 min", ok: true },
  { id: 3, text: "Rejected: delete old downloads", time: "3 h", ok: false },
];

describe("IslandOpen", () => {
  it("computes greetings by time of day", () => {
    expect(greetingForHour(8)).toBe("Good morning");
    expect(greetingForHour(14)).toBe("Good afternoon");
    expect(greetingForHour(20)).toBe("Good evening");
    expect(greetingForHour(23)).toBe("Good evening");
    expect([0, 2, 4].map(greetingForHour)).toEqual(["Up late?", "Up late?", "Up late?"]);
    expect(greetingForHour(5)).toBe("Good morning");
  });

  it("renders smiling face, greeting, Recent items and Review button", () => {
    const onReview = vi.fn();
    render(
      <IslandOpen
        items={SAMPLE_ITEMS}
        now={new Date(2026, 11, 21, 14, 0, 0)}
        onSend={vi.fn()}
        onReview={onReview}
      />,
    );

    expect(screen.getByRole("img", { name: "Totum, smiling" })).toBeTruthy();
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("hello");
    expect(screen.getByText("Good afternoon")).toBeTruthy();
    expect(screen.getByText("Approve the draft to Rahul")).toBeTruthy();
    expect(screen.getByText("Found the build error in shop")).toBeTruthy();
    expect(screen.getByText("10 min")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    expect(onReview).toHaveBeenCalledWith(SAMPLE_ITEMS[0], 0);
  });

  it("sends trimmed message on Enter and clears the input", () => {
    const onSend = vi.fn();
    render(<IslandOpen items={[]} onSend={onSend} />);
    const input = screen.getByLabelText<HTMLInputElement>("Message Totum");

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  check battery  " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("check battery");
    expect(input.value).toBe("");
  });

  it("the mic button says which key to hold", () => {
    render(<IslandOpen items={[]} onSend={vi.fn()} />);
    const mic = screen.getByRole<HTMLButtonElement>("button", { name: "Hold Right Ctrl to talk" });
    expect(mic.disabled).toBe(true);
    expect(mic.getAttribute("title")).toBe("Hold Right Ctrl to talk");
  });

  it("shows Stop only when busy and calls onStop, onNewConversation and onOpenLog", () => {
    const onSend = vi.fn();
    const onStop = vi.fn();
    const onNewConversation = vi.fn();
    const onOpenLog = vi.fn();

    const { rerender } = render(
      <IslandOpen
        items={SAMPLE_ITEMS}
        busy={false}
        onSend={onSend}
        onStop={onStop}
        onNewConversation={onNewConversation}
        onOpenLog={onOpenLog}
      />,
    );

    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "New conversation" }));
    expect(onNewConversation).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Log" }));
    expect(onOpenLog).toHaveBeenCalledOnce();

    rerender(
      <IslandOpen
        items={SAMPLE_ITEMS}
        busy
        onSend={onSend}
        onStop={onStop}
        onNewConversation={onNewConversation}
        onOpenLog={onOpenLog}
      />,
    );

    const stop = screen.getByRole("button", { name: "Stop" });
    fireEvent.click(stop);
    expect(onStop).toHaveBeenCalledOnce();

    // Busy also blocks sending another message on Enter.
    const input = screen.getByLabelText<HTMLInputElement>("Message Totum");
    fireEvent.change(input, { target: { value: "more" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("renders hostile item text as plain text nodes", () => {
    const hostile = '<img src=x onerror="window.pwned=1">';
    render(<IslandOpen items={[{ text: hostile, time: "now" }]} onSend={vi.fn()} />);
    const text = screen.getByText(hostile);
    expect(text.children).toHaveLength(0);
    expect(screen.getByTestId("totum-open").querySelector("img")).toBeNull();
  });
});
