// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatPreview } from "./ChatPreview.js";

afterEach(() => {
  cleanup();
});

describe("ChatPreview", () => {
  it("starts on Welcome, rotates greeting on New chat, and opens conversations from the sidebar", () => {
    render(<ChatPreview />);

    expect(screen.getByTestId("totum-chat-welcome")).not.toBeNull();
    const firstGreeting = screen.getByTestId("totum-chat-greeting").textContent;

    fireEvent.click(screen.getByRole("button", { name: "New chat" }));
    const secondGreeting = screen.getByTestId("totum-chat-greeting").textContent;
    expect(secondGreeting).not.toBe(firstGreeting);

    fireEvent.click(screen.getByRole("button", { name: "Battery, Notepad and a reminder" }));
    expect(screen.getByTestId("totum-chat-thread")).not.toBeNull();
    expect(screen.getByTestId("totum-chat-approval")).not.toBeNull();
  });

  it("handles inline approval via real pointer click and propagates reduced motion", () => {
    render(<ChatPreview />);

    fireEvent.click(screen.getByLabelText("Simulate reduced motion"));
    expect(screen.getByTestId("totum-chat-sidebar").getAttribute("data-reduced-motion")).toBe(
      "true",
    );
    expect(screen.getByTestId("totum-chat-welcome").getAttribute("data-reduced-motion")).toBe(
      "true",
    );

    fireEvent.click(screen.getByRole("button", { name: "Conversation view" }));
    const approve = screen.getByRole("button", { name: "Approve" });
    fireEvent.pointerDown(approve, { button: 0, pointerType: "mouse" });
    fireEvent.click(approve, { detail: 1 });

    expect(screen.queryByTestId("totum-chat-approval")).toBeNull();
    expect(screen.getByText("Approved")).not.toBeNull();
  });
});
