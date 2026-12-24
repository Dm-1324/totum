// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  Onboarding,
  type OnboardingFact,
  type OnboardingMessage,
  type OnboardingProps,
} from "./Onboarding.js";

const SAMPLE_MESSAGES: readonly OnboardingMessage[] = [
  {
    id: "m1",
    sender: "totum",
    mood: "hello",
    text: "Hi, I'm Totum. A few quick questions so I can actually be useful.",
  },
  {
    id: "m2",
    sender: "totum",
    showAvatar: false,
    text: "What should I call you?",
  },
  { id: "m3", sender: "user", text: "Dhruv" },
  {
    id: "m4",
    sender: "totum",
    mood: "done",
    text: "Nice to meet you, Dhruv. Which projects are you on right now?",
    quickReplies: [
      { id: "pick", label: "Pick folders" },
      { id: "skip", label: "Skip this" },
    ],
  },
];

const SAMPLE_FACTS: readonly OnboardingFact[] = [
  { id: "name", label: "Name", value: "Dhruv", editAriaLabel: "Edit name" },
  {
    id: "uses",
    label: "Uses this laptop for",
    value: "Coding, content creation",
    editAriaLabel: "Edit uses",
  },
  {
    id: "replies",
    label: "Replies",
    value: "In the language I write, short",
    editAriaLabel: "Edit reply style",
  },
];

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

function makeProps(overrides: Partial<OnboardingProps> = {}): OnboardingProps {
  return {
    step: 3,
    totalSteps: 7,
    messages: SAMPLE_MESSAGES,
    facts: SAMPLE_FACTS,
    onSkipSetup: vi.fn(),
    onSendMessage: vi.fn(),
    onQuickReply: vi.fn(),
    onToggleMic: vi.fn(),
    onEditFact: vi.fn(),
    onSaveFacts: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Onboarding", () => {
  it("renders header step x of n, progressbar, Skip setup, chat messages with Eyes and quick replies", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<Onboarding {...props} />);

    expect(screen.getByRole("heading", { name: "Getting to know you" })).toBeTruthy();
    expect(screen.getByText("3 of 7")).toBeTruthy();
    const progress = screen.getByRole("progressbar", { name: "Step 3 of 7" });
    expect(progress.getAttribute("aria-valuenow")).toBe("3");
    expect(progress.getAttribute("aria-valuemax")).toBe("7");
    expect(screen.getByTestId("totum-ob-progress-fill").style.width).toBe("43%");

    // 1 header eyes + 2 totum message avatars (m2 has showAvatar: false)
    expect(screen.getAllByTestId("totum-eyes")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Skip setup" }));
    expect(props.onSkipSetup).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Pick folders" }));
    expect(props.onQuickReply).toHaveBeenCalledWith({ id: "pick", label: "Pick folders" });
  });

  it("submits typed answers from composer, toggles mic, and ignores blank messages", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<Onboarding {...props} />);

    const input = screen.getByLabelText("Your answer") as HTMLInputElement;
    const sendBtn = screen.getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(sendBtn.disabled).toBe(true);

    fireEvent.change(input, { target: { value: "  Totum and Tiny Reason  " } });
    expect(sendBtn.disabled).toBe(false);
    fireEvent.click(sendBtn);

    expect(props.onSendMessage).toHaveBeenCalledWith("Totum and Tiny Reason");
    expect(input.value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Answer by voice" }));
    expect(props.onToggleMic).toHaveBeenCalledOnce();
  });

  it("allows editing fact rows via callback and fires Save what you know only on click", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<Onboarding {...props} />);

    expect(props.onSaveFacts).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Edit name" }));
    const editInput = screen.getByRole("textbox", { name: "Edit name" });
    fireEvent.change(editInput, { target: { value: "Dhruv S." } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onEditFact).toHaveBeenCalledWith("name", "Dhruv S.");

    // Cancel edit via Escape does not invoke callback
    fireEvent.click(screen.getByRole("button", { name: "Edit uses" }));
    const usesInput = screen.getByRole("textbox", { name: "Edit uses" });
    fireEvent.change(usesInput, { target: { value: "Something else" } });
    fireEvent.keyDown(usesInput, { key: "Escape" });
    expect(props.onEditFact).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Save what you know" }));
    expect(props.onSaveFacts).toHaveBeenCalledWith(SAMPLE_FACTS);
  });

  it("propagates reduced motion and renders untrusted message/fact strings as literal text", () => {
    mockReducedMotion(true);
    const hostile = '<img src=x onerror="window.pwned=1">';
    render(
      <Onboarding
        {...makeProps({
          messages: [{ id: "x", sender: "user", text: hostile }],
          facts: [{ id: "f", label: "Name", value: hostile }],
        })}
      />,
    );

    expect(screen.getByTestId("totum-onboarding").getAttribute("data-reduced-motion")).toBe("true");
    for (const eyes of screen.getAllByTestId("totum-eyes")) {
      expect(eyes.getAttribute("data-reduced-motion")).toBe("true");
    }
    expect(screen.getByTestId("totum-onboarding").querySelector("img")).toBeNull();
    expect(screen.getAllByText(hostile)).toHaveLength(2);
  });
});
