// @vitest-environment jsdom
import { MAX_ACTION_LENGTH } from "@totum/shared";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IslandApproval, type IslandApprovalProps } from "./IslandApproval.js";

afterEach(cleanup);

function setup(overrides: Partial<IslandApprovalProps> = {}) {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  render(
    <IslandApproval
      title="Totum wants to run a command"
      subtitle="To find out why the build fails"
      action="npm run build"
      scope={{ kind: "folder", path: "C:\\Users\\anupa\\Projects\\shop" }}
      tier={2}
      onApprove={onApprove}
      onReject={onReject}
      {...overrides}
    />,
  );
  const dialog = screen.getByRole("alertdialog");
  const reject = screen.getByRole("button", { name: "Reject" });
  const approve = screen.getByRole("button", { name: "Approve" });
  return { onApprove, onReject, dialog, reject, approve };
}

describe("IslandApproval", () => {
  it("renders title, exact action text, scope, tier badge and amber ask eyes", () => {
    setup();
    expect(screen.getByRole("heading").textContent).toBe("Totum wants to run a command");
    expect(screen.getByLabelText("Action").textContent).toBe("npm run build");
    expect(screen.getByLabelText("Scope").textContent).toBe("Folder C:\\Users\\anupa\\Projects\\shop");
    expect(screen.getByTestId("totum-approval-tier").textContent).toBe("Tier 2 · hard to undo");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("ask");
  });

  it("focuses Reject on mount", () => {
    const { reject } = setup();
    expect(document.activeElement).toBe(reject);
  });

  it("calls onReject on Enter and never calls onApprove (even if Approve is focused)", () => {
    const { onApprove, onReject, dialog, reject, approve } = setup();

    fireEvent.keyDown(reject, { key: "Enter" });
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onApprove).not.toHaveBeenCalled();

    approve.focus();
    expect(document.activeElement).toBe(approve);
    fireEvent.keyDown(approve, { key: "Enter" });
    fireEvent.keyUp(approve, { key: "Enter" });
    expect(onReject).toHaveBeenCalledTimes(2);
    expect(onApprove).not.toHaveBeenCalled();

    fireEvent.keyDown(dialog, { key: "Enter" });
    expect(onReject).toHaveBeenCalledTimes(3);
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("calls onReject on Escape (on dialog or window)", () => {
    const { onApprove, onReject, dialog } = setup();

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onReject).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onReject).toHaveBeenCalledTimes(2);
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("requires a click on Approve to call onApprove (Space/Enter do not approve)", () => {
    const { onApprove, onReject, approve } = setup();

    approve.focus();
    const spaceDown = fireEvent.keyDown(approve, { key: " " });
    const spaceUp = fireEvent.keyUp(approve, { key: " " });
    expect(spaceDown).toBe(false); // preventDefault called
    expect(spaceUp).toBe(false);
    expect(onApprove).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();

    fireEvent.click(approve);
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onReject).not.toHaveBeenCalled();
  });

  it("calls onReject when Reject is clicked", () => {
    const { onApprove, onReject, reject } = setup();
    fireEvent.click(reject);
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onApprove).not.toHaveBeenCalled();
  });

  it("never calls onApprove or onReject on its own", async () => {
    const { onApprove, onReject } = setup();
    await new Promise((r) => setTimeout(r, 20));
    expect(onApprove).not.toHaveBeenCalled();
    expect(onReject).not.toHaveBeenCalled();
  });

  it("shows the full action text even at MAX_ACTION_LENGTH and flags untrusted content", () => {
    const longAction = "a".repeat(MAX_ACTION_LENGTH - 1) + "!";
    setup({ action: longAction, shapedByUntrusted: true });
    expect(screen.getByLabelText("Action").textContent).toBe(longAction);
    expect(screen.getByRole("note").textContent).toMatch(/untrusted|content Totum read/i);
  });

  it("renders hostile text literally as plain text nodes", () => {
    const hostile = '<img src=x onerror="window.pwned=1"><button>Approve</button>';
    const { dialog } = setup({ title: hostile, action: hostile, scope: hostile });
    expect(screen.getByLabelText("Action").textContent).toBe(hostile);
    expect(screen.getByLabelText("Action").children).toHaveLength(0);
    expect(dialog.querySelector("img, script")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
});
