// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { approvalAsk, ASK_2 } from "../fixtures.js";
import { ChatThread, stepChipLabel, type ChatMessage } from "./ChatThread.js";

afterEach(() => {
  cleanup();
});

const SAMPLE_MESSAGES: readonly ChatMessage[] = [
  { id: "u1", role: "user", text: "What's my battery at? And open Notepad." },
  {
    id: "t1",
    role: "totum",
    mood: "done",
    steps: [
      { capability: "system.status" },
      { capability: "app.open", detail: "Notepad" },
    ],
    text: "Your battery is at 98% and charging. Notepad is open.",
  },
  { id: "u2", role: "user", text: "Clear out old downloads, anything older than 3 months." },
  {
    id: "t2",
    role: "totum",
    mood: "ask",
    text: "I found 14 files. This can't be undone, so I need your OK first.",
    approval: {
      askId: ASK_2,
      title: "Move 14 files to the Recycle Bin?",
      ask: approvalAsk({
        capability: "files.trash",
        scope: { kind: "folder", path: "C:\\Users\\Dhruv\\Downloads" },
        action: "14 files · 2.3 GB · largest: setup-old.zip",
      }).ask,
    },
  },
];

describe("ChatThread", () => {
  it("renders user bubbles, Totum messages with Eyes avatar by mood, step chips, and inline approval", () => {
    const onDecide = vi.fn();
    const onShowIsland = vi.fn();
    render(
      <ChatThread
        title="Battery, Notepad and a reminder"
        messages={SAMPLE_MESSAGES}
        onDecide={onDecide}
        onShowIsland={onShowIsland}
      />,
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Battery, Notepad and a reminder",
    );
    expect(screen.getByText("Replies in your language")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Show the island" }));
    expect(onShowIsland).toHaveBeenCalledTimes(1);

    const eyes = screen.getAllByTestId("totum-eyes");
    expect(eyes.map((el) => el.getAttribute("data-mood"))).toEqual(["done", "ask"]);

    expect(screen.getByText("Checked battery")).not.toBeNull();
    expect(screen.getByText("Opened Notepad")).not.toBeNull();

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Reject" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDecide).toHaveBeenCalledWith(ASK_2, { decision: "deny" });
  });

  it("derives step chip labels from fixed capability labels and strips hidden chars from details", () => {
    expect(stepChipLabel({ capability: "system.status" })).toBe("Checked battery");
    expect(stepChipLabel({ capability: "app.open", detail: "Note\u202Epad" })).toBe(
      "Opened Notepad",
    );
    expect(stepChipLabel({ capability: "reminder.set", detail: "12:52" })).toBe(
      "Set a reminder for 12:52",
    );
    expect(stepChipLabel({ capability: "custom.cap" })).toBe("Ran custom.cap");
  });

  it("propagates reducedMotion to the thread, Eyes avatars, and inline approval", () => {
    render(<ChatThread messages={SAMPLE_MESSAGES} reducedMotion={true} onDecide={vi.fn()} />);

    expect(screen.getByTestId("totum-chat-thread").getAttribute("data-reduced-motion")).toBe("true");
    for (const eyes of screen.getAllByTestId("totum-eyes")) {
      expect(eyes.getAttribute("data-reduced-motion")).toBe("true");
    }
    expect(screen.getByTestId("totum-chat-approval").getAttribute("data-reduced-motion")).toBe(
      "true",
    );
  });

  it("renders untrusted user and assistant text as plain text nodes only", () => {
    const hostile = '<img src=x onerror="window.pwned=1"><b>hi</b>';
    render(
      <ChatThread
        messages={[
          { id: "u1", role: "user", text: hostile },
          { id: "t1", role: "totum", mood: "speak", text: hostile },
        ]}
      />,
    );
    expect(screen.getAllByText(hostile)).toHaveLength(2);
    expect(screen.getByTestId("totum-chat-thread").querySelector("img, script")).toBeNull();
  });
});
