// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatComposer } from "./ChatComposer.js";

afterEach(() => {
  cleanup();
});

describe("ChatComposer", () => {
  it("sends on Enter and clears the textarea", () => {
    const onSend = vi.fn();
    render(<ChatComposer onSend={onSend} />);

    const box = screen.getByLabelText<HTMLTextAreaElement>("Message Totum");
    fireEvent.change(box, { target: { value: "  Open Notepad  " } });
    const notPrevented = fireEvent.keyDown(box, { key: "Enter", shiftKey: false });

    expect(notPrevented).toBe(false);
    expect(onSend).toHaveBeenCalledWith("Open Notepad");
    expect(box.value).toBe("");
  });

  it("does not send on Shift+Enter and leaves default newline behavior intact", () => {
    const onSend = vi.fn();
    render(<ChatComposer onSend={onSend} />);

    const box = screen.getByLabelText<HTMLTextAreaElement>("Message Totum");
    fireEvent.change(box, { target: { value: "Line 1" } });
    const notPrevented = fireEvent.keyDown(box, { key: "Enter", shiftKey: true });

    expect(notPrevented).toBe(true);
    expect(onSend).not.toHaveBeenCalled();
    expect(box.value).toBe("Line 1");
  });

  it("does not send blank or whitespace-only text", () => {
    const onSend = vi.fn();
    render(<ChatComposer onSend={onSend} />);

    const box = screen.getByLabelText<HTMLTextAreaElement>("Message Totum");
    fireEvent.change(box, { target: { value: "   \n  " } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).disabled).toBe(true);
  });

  it("fires attach, use screen, mic, and send callbacks", () => {
    const onSend = vi.fn();
    const onAttach = vi.fn();
    const onUseScreen = vi.fn();
    const onMic = vi.fn();
    render(
      <ChatComposer
        onSend={onSend}
        onAttach={onAttach}
        onUseScreen={onUseScreen}
        onMic={onMic}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Attach a file" }));
    expect(onAttach).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Use what's on my screen" }));
    expect(onUseScreen).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Talk to Totum" }));
    expect(onMic).toHaveBeenCalledTimes(1);

    const box = screen.getByLabelText("Message Totum");
    fireEvent.change(box, { target: { value: "Check battery" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(onSend).toHaveBeenCalledWith("Check battery");
  });
});
