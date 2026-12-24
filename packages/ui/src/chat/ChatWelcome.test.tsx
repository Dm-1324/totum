// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatWelcome, DEFAULT_CHAT_SUGGESTIONS } from "./ChatWelcome.js";
import { greetingPool } from "./greetings.js";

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

describe("ChatWelcome", () => {
  it("renders the smiling face with hello eyes, a greeting, composer, and 4 suggestions", () => {
    const onSend = vi.fn();
    render(
      <ChatWelcome
        userName="Dhruv"
        now={new Date(2026, 11, 24, 9, 0)}
        roll={0}
        onSend={onSend}
      />,
    );

    expect(screen.getByRole("img", { name: "Totum, smiling" })).not.toBeNull();
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("hello");
    expect(screen.getByTestId("totum-chat-greeting").textContent).toBe("Good morning, Dhruv");

    for (const suggestion of DEFAULT_CHAT_SUGGESTIONS) {
      expect(screen.getByRole("button", { name: suggestion })).not.toBeNull();
    }

    fireEvent.click(screen.getByRole("button", { name: DEFAULT_CHAT_SUGGESTIONS[1]! }));
    expect(onSend).toHaveBeenCalledWith(DEFAULT_CHAT_SUGGESTIONS[1]);
  });

  it("rotates the greeting when chatKey changes for a new chat", () => {
    const now = new Date(2026, 11, 24, 19, 0);
    const pool = greetingPool(19, "Dhruv");

    const { rerender } = render(
      <ChatWelcome userName="Dhruv" chatKey={1} now={now} roll={0} onSend={vi.fn()} />,
    );
    const first = screen.getByTestId("totum-chat-greeting").textContent ?? "";
    expect(pool).toContain(first);

    rerender(<ChatWelcome userName="Dhruv" chatKey={2} now={now} roll={0} onSend={vi.fn()} />);
    const second = screen.getByTestId("totum-chat-greeting").textContent ?? "";
    expect(pool).toContain(second);
    expect(second).not.toBe(first);
  });

  it("respects prefers-reduced-motion on the welcome greeting and Eyes", () => {
    mockReducedMotion(true);
    render(<ChatWelcome userName="Dhruv" onSend={vi.fn()} />);

    expect(screen.getByTestId("totum-chat-welcome").getAttribute("data-reduced-motion")).toBe("true");
    expect(screen.getByTestId("totum-chat-greeting").getAttribute("data-reduced-motion")).toBe("true");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-reduced-motion")).toBe("true");
  });
});
