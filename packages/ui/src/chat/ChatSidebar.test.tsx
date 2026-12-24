// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatSidebar, type ChatSummary } from "./ChatSidebar.js";

const SAMPLE_CHATS: readonly ChatSummary[] = [
  { id: "c1", title: "Battery, Notepad and a reminder", day: "Today" },
  { id: "c2", title: "Find last week's invoice PDF", day: "Today" },
  { id: "c3", title: "Coding mode setup", day: "Yesterday" },
  { id: "c4", title: "Why is the shop build failing", day: "Yesterday" },
];

afterEach(() => {
  cleanup();
});

describe("ChatSidebar", () => {
  it("groups chats by day, marks the active chat, and renders brand eyes", () => {
    const onNewChat = vi.fn();
    const onSelectChat = vi.fn();
    render(
      <ChatSidebar
        chats={SAMPLE_CHATS}
        activeChatId="c1"
        onNewChat={onNewChat}
        onSelectChat={onSelectChat}
      />,
    );

    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("rest");
    expect(screen.getByText("Today")).not.toBeNull();
    expect(screen.getByText("Yesterday")).not.toBeNull();

    const activeBtn = screen.getByRole("button", { name: "Battery, Notepad and a reminder" });
    expect(activeBtn.getAttribute("aria-current")).toBe("page");

    fireEvent.click(screen.getByRole("button", { name: "Coding mode setup" }));
    expect(onSelectChat).toHaveBeenCalledWith("c3");

    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    expect(onNewChat).toHaveBeenCalledTimes(1);
  });

  it("filters chats as the user searches and calls onSearchChange", () => {
    const onSearchChange = vi.fn();
    render(
      <ChatSidebar
        chats={SAMPLE_CHATS}
        onNewChat={vi.fn()}
        onSelectChat={vi.fn()}
        onSearchChange={onSearchChange}
      />,
    );

    const search = screen.getByLabelText("Search chats");
    fireEvent.change(search, { target: { value: "invoice" } });
    expect(onSearchChange).toHaveBeenCalledWith("invoice");
    expect(screen.queryByRole("button", { name: "Find last week's invoice PDF" })).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Coding mode setup" })).toBeNull();
    expect(screen.queryByText("Yesterday")).toBeNull();
  });

  it("shows Online/Offline brain indicator, Private mode switch, and Log link", () => {
    const onPrivateModeChange = vi.fn();
    const onOpenLog = vi.fn();
    const { rerender } = render(
      <ChatSidebar
        chats={SAMPLE_CHATS}
        brainMode="online"
        privateMode={false}
        onNewChat={vi.fn()}
        onSelectChat={vi.fn()}
        onPrivateModeChange={onPrivateModeChange}
        onOpenLog={onOpenLog}
      />,
    );

    expect(screen.getByTestId("totum-chat-brain").getAttribute("data-brain-mode")).toBe("online");
    expect(screen.getByText("Online brain")).not.toBeNull();

    const toggle = screen.getByRole<HTMLInputElement>("switch", { name: "Private mode" });
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);
    expect(onPrivateModeChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: "Log and permissions" }));
    expect(onOpenLog).toHaveBeenCalledTimes(1);

    rerender(
      <ChatSidebar
        chats={SAMPLE_CHATS}
        brainMode="offline"
        privateMode={true}
        onNewChat={vi.fn()}
        onSelectChat={vi.fn()}
        onPrivateModeChange={onPrivateModeChange}
        onOpenLog={onOpenLog}
      />,
    );
    expect(screen.getByTestId("totum-chat-brain").getAttribute("data-brain-mode")).toBe("offline");
    expect(screen.getByText("Offline brain")).not.toBeNull();
  });

  it("propagates reducedMotion to the sidebar and Eyes", () => {
    render(
      <ChatSidebar
        chats={SAMPLE_CHATS}
        reducedMotion={true}
        onNewChat={vi.fn()}
        onSelectChat={vi.fn()}
      />,
    );
    expect(screen.getByTestId("totum-chat-sidebar").getAttribute("data-reduced-motion")).toBe("true");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-reduced-motion")).toBe("true");
  });
});
