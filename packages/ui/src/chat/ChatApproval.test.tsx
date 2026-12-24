// @vitest-environment jsdom
import { MAX_ACTION_LENGTH, type UiPermissionAsk } from "@totum/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { approvalAsk, ASK_1, ASK_2, grantAsk } from "../fixtures.js";
import { ChatApproval, type ChatApprovalProps } from "./ChatApproval.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(item: UiPermissionAsk = approvalAsk(), extra: Partial<ChatApprovalProps> = {}) {
  const onDecide = vi.fn();
  const props = { askId: item.id, ask: item.ask, onDecide, ...extra };
  const view = render(<ChatApproval {...props} />);
  return { onDecide, props, ...view };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const key = (target: Element | Window, k: string, repeat = false) =>
  fireEvent.keyDown(target, { key: k, repeat });

function pointerClick(target: Element) {
  fireEvent.pointerDown(target, { button: 0, pointerType: "mouse" });
  fireEvent.click(target, { detail: 1 });
}

describe("ChatApproval", () => {
  it("shows exact action, scope, tier badge, and focuses Reject on mount", () => {
    setup(
      approvalAsk({
        scope: { kind: "folder", path: "C:\\Users\\Dhruv\\Downloads" },
        action: "14 files · 2.3 GB · largest: setup-old.zip",
      }),
      { title: "Move 14 files to the Recycle Bin?" },
    );

    expect(screen.getByRole("heading").textContent).toBe("Move 14 files to the Recycle Bin?");
    expect(screen.getByLabelText("Action").textContent).toBe(
      "14 files · 2.3 GB · largest: setup-old.zip",
    );
    expect(screen.getByLabelText("Scope").textContent).toBe("Folder C:\\Users\\Dhruv\\Downloads");
    expect(screen.getByTestId("totum-chat-approval-tier").textContent).toBe(
      "Tier 2 · hard to undo",
    );
    expect(document.activeElement).toBe(button("Reject"));
  });

  it.each(["Enter", "Escape"])("%s rejects from Approve, the card, and the window", (k) => {
    for (const target of [
      () => button("Approve"),
      () => screen.getByRole("alertdialog"),
      () => window,
    ]) {
      const { onDecide, unmount } = setup();
      key(target(), k);
      expect(onDecide.mock.calls).toEqual([[ASK_2, { decision: "deny" }]]);
      unmount();
    }
  });

  it("ignores a held key and blocks Space or synthetic clicks on Approve", () => {
    const { onDecide } = setup();
    key(window, "Enter", true);
    const approve = button("Approve");
    expect(fireEvent.keyDown(approve, { key: " " })).toBe(false);
    expect(fireEvent.keyUp(approve, { key: " " })).toBe(false);
    fireEvent.click(approve); // synthetic detail 0
    fireEvent.click(approve, { detail: 1 }); // no pointerDown
    fireEvent.pointerDown(approve, { button: 2, pointerType: "mouse" });
    fireEvent.click(approve, { detail: 1 });
    fireEvent.pointerDown(approve, { button: 0, pointerType: "" });
    fireEvent.click(approve, { detail: 1 });
    expect(onDecide).not.toHaveBeenCalled();

    pointerClick(approve);
    expect(onDecide.mock.calls).toEqual([[ASK_2, { decision: "approve" }]]);
  });

  it("sends only one answer and resets cleanly when askId changes", () => {
    const { onDecide, rerender, props } = setup();
    const oldApprove = button("Approve");
    fireEvent.pointerDown(oldApprove, { button: 0, pointerType: "mouse" });

    const next = approvalAsk({ action: "Another action" }, ASK_1);
    rerender(<ChatApproval {...props} askId={next.id} ask={next.ask} />);
    expect(document.activeElement).toBe(button("Reject"));
    fireEvent.click(button("Approve"), { detail: 1 });
    expect(onDecide).not.toHaveBeenCalled();

    pointerClick(button("Approve"));
    pointerClick(button("Approve"));
    key(window, "Escape");
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(onDecide).toHaveBeenCalledWith(ASK_1, { decision: "approve" });
  });

  it("reveals hidden/bidi chars, warns on untrusted shaping, and gates long actions on scroll", () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(140);
    const longAction = "x".repeat(MAX_ACTION_LENGTH - 3) + "\u202E!";
    const { onDecide } = setup(
      approvalAsk({ action: longAction, shapedByUntrusted: true }),
    );

    expect(screen.getByRole("note").textContent).toMatch(/content Totum read/);
    expect(screen.queryByText(/Asked by you/)).toBeNull();
    expect(screen.queryByText(/hidden characters/)).not.toBeNull();
    expect(button("Approve").disabled).toBe(true);

    const box = screen.getByLabelText("Action");
    box.scrollTop = 660;
    fireEvent.scroll(box);
    expect(button("Approve").disabled).toBe(false);

    pointerClick(button("Approve"));
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  it("supports grant asks with Don't allow focused and per-lifetime allow buttons", () => {
    const { onDecide } = setup(grantAsk());
    expect(document.activeElement).toBe(button("Don't allow"));
    pointerClick(button("Allow (this session)"));
    expect(onDecide.mock.calls).toEqual([[ASK_1, { decision: "allow", lifetime: "session" }]]);
  });
});
