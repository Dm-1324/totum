// @vitest-environment jsdom
import { MAX_ACTION_LENGTH, type UiPermissionAsk } from "@totum/shared";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { approvalAsk, ASK_1, ASK_2, grantAsk } from "../fixtures.js";
import { IslandApproval, type IslandApprovalProps } from "./IslandApproval.js";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function setup(item: UiPermissionAsk = approvalAsk(), extra: Partial<IslandApprovalProps> = {}) {
  const onDecide = vi.fn();
  const props = { askId: item.id, ask: item.ask, onDecide, ...extra };
  const view = render(<IslandApproval {...props} />);
  return { onDecide, props, ...view };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const key = (target: Element | Window, k: string, repeat = false) => fireEvent.keyDown(target, { key: k, repeat });
/** A mouse click as a browser sends it. */
function click(target: Element) {
  fireEvent.pointerDown(target, { button: 0, pointerType: "mouse" });
  fireEvent.click(target, { detail: 1 });
}

describe("IslandApproval", () => {
  it("shows the capability, exact action, scope, tier and amber eyes", () => {
    setup(approvalAsk({ scope: { kind: "folder", path: "C:\\My  Docs" }, action: "npm run build" }));
    expect(screen.getByRole("heading").textContent).toBe("Run test.danger?");
    expect(screen.getByLabelText("Action").textContent).toBe("npm run build");
    expect(screen.getByLabelText("Scope").textContent).toBe("Folder C:\\My  Docs");
    expect(screen.getByTestId("totum-approval-tier").textContent).toBe("Tier 2 · hard to undo");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-mood")).toBe("ask");
  });

  it("focuses Reject on mount", () => {
    setup();
    expect(document.activeElement).toBe(button("Reject"));
  });

  it.each(["Enter", "Escape"])("%s rejects from Approve, the dialog and the window", (k) => {
    for (const target of [() => button("Approve"), () => screen.getByRole("alertdialog"), () => window]) {
      const { onDecide, unmount } = setup();
      key(target(), k);
      expect(onDecide.mock.calls).toEqual([[ASK_2, { decision: "deny" }]]);
      unmount();
    }
  });

  it("ignores a held key", () => {
    const { onDecide } = setup();
    key(window, "Enter", true);
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("approves only on a real pointer click", () => {
    const { onDecide } = setup();
    const approve = button("Approve");
    expect(fireEvent.keyDown(approve, { key: " " })).toBe(false);
    expect(fireEvent.keyUp(approve, { key: " " })).toBe(false);
    fireEvent.click(approve); // element.click(), UI Automation invoke: detail 0
    fireEvent.click(approve, { detail: 1 }); // no pointer went down
    fireEvent.pointerDown(approve, { button: 2, pointerType: "mouse" });
    fireEvent.click(approve, { detail: 1 });
    fireEvent.pointerDown(approve, { button: 0, pointerType: "" });
    fireEvent.click(approve, { detail: 1 });
    expect(onDecide).not.toHaveBeenCalled();
    click(approve);
    expect(onDecide.mock.calls).toEqual([[ASK_2, { decision: "approve" }]]);
  });

  it("sends one answer, however many clicks and keys follow", () => {
    const { onDecide } = setup();
    click(button("Approve"));
    click(button("Approve"));
    key(window, "Escape");
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  it("is disabled while sending, then open again with Reject focused", () => {
    const { onDecide, props, rerender } = setup();
    click(button("Approve"));
    rerender(<IslandApproval {...props} disabled />);
    expect(button("Reject").disabled).toBe(true);
    button("Reject").blur();
    rerender(<IslandApproval {...props} error="That answer came too quickly." />);
    expect(screen.getByRole("alert").textContent).toBe("That answer came too quickly.");
    expect(document.activeElement).toBe(button("Reject"));
    click(button("Approve"));
    expect(onDecide).toHaveBeenCalledTimes(2);
  });

  it("starts over when another question takes its place", () => {
    const { onDecide, rerender, props } = setup();
    const oldApprove = button("Approve");
    oldApprove.focus();
    fireEvent.pointerDown(oldApprove, { button: 0, pointerType: "mouse" });
    const next = approvalAsk({ action: "Another thing." }, ASK_1);
    rerender(<IslandApproval {...props} askId={next.id} ask={next.ask} />);
    expect(button("Approve")).not.toBe(oldApprove);
    expect(document.activeElement).toBe(button("Reject"));
    fireEvent.click(button("Approve"), { detail: 1 }); // the mouse comes up on the new dialog
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("says Asked by you only when no outside content shaped the step", () => {
    const { unmount } = setup();
    expect(screen.queryByText(/Asked by you/)).not.toBeNull();
    unmount();
    setup(approvalAsk({ shapedByUntrusted: true }));
    expect(screen.queryByText(/Asked by you/)).toBeNull();
    expect(screen.getByRole("note").textContent).toBe("Uses outside content Totum read.");
  });

  it.each([
    [["files.search"], undefined, "Uses file names Totum found."],
    [["files.search", "files.list", "files.read"], undefined, "Uses file names Totum found and text from a file."],
    [["files.read"], "hinglish", "Isme istemal hua: ek file ka text."],
    [["files.read"], "hindi", "इसमें इस्तेमाल हुआ: एक फ़ाइल का टेक्स्ट।"],
    [["test.echo"], undefined, "Uses outside content Totum read."],
  ] as const)("says what outside content shaped it, never that the user didn't ask: %s", (shapedBy, language, cue) => {
    setup(approvalAsk({ shapedByUntrusted: true }), { shapedBy, language });
    expect(screen.getByRole("note").textContent).toBe(cue);
    expect(screen.getByRole("alertdialog").textContent).not.toMatch(/not by you|suggested/);
  });

  it("one question for grant and approval: exact action, says it grants, no Always, only a click approves", () => {
    const { onDecide } = setup(approvalAsk({ grantsSession: true, shapedByUntrusted: true, tier: 0 }));
    expect(screen.getByLabelText("Action").textContent).toBe("Delete every note.");
    expect(screen.queryByText("Approving also allows this here until Totum closes.")).not.toBeNull();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Reject", "Approve"]);
    expect(document.activeElement).toBe(button("Reject"));
    fireEvent.click(button("Approve"));
    expect(onDecide).not.toHaveBeenCalled();
    click(button("Approve"));
    expect(onDecide.mock.calls).toEqual([[ASK_2, { decision: "approve" }]]);
  });

  it.each([
    ["files.read", "a.pdf", undefined, "Read a.pdf?", ["Reject", "Approve"]],
    ["files.read", "a.pdf", "hinglish", "a.pdf padhu?", ["Mat karo", "Haan, karo"]],
    ["files.read", "a.pdf", "hindi", "a.pdf पढ़ूँ?", ["मत करो", "हाँ, करो"]],
    ["clipboard.write", undefined, undefined, "Copy this?", ["Reject", "Approve"]],
    ["clipboard.write", undefined, "hinglish", "Ise copy karu?", ["Mat karo", "Haan, karo"]],
    ["app.open", "Terminal", undefined, "Open Terminal?", ["Reject", "Approve"]],
  ] as const)("titles an approval in plain words: %s %s (%s)", (capability, target, language, title, buttons) => {
    setup(approvalAsk({ capability, ...(target ? { target } : {}) }), { language });
    expect(screen.getByRole("heading").textContent).toBe(title);
    expect(screen.getByRole("alertdialog").textContent).not.toContain(capability);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(buttons);
    expect(screen.getByLabelText("Action").textContent).toBe("Delete every note.");
  });

  it("writes out hidden characters in a file's name, title included", () => {
    setup(approvalAsk({ capability: "files.read", target: "a\u202Efdp.exe" }));
    expect(screen.getByRole("heading").textContent).toBe("Read a[U+202E]fdp.exe?");
    expect(screen.queryByText(/hidden characters/)).not.toBeNull();
  });

  it("doesn't mention a grant when one already covers the step", () => {
    setup();
    expect(screen.queryByText(/also allows/)).toBeNull();
  });

  it("writes out hidden and bidi characters", () => {
    setup(approvalAsk({ action: "del a\u202Etxt.exe\u200B\r\nnext\u0007" }));
    expect(screen.getByLabelText("Action").textContent).toBe("del a[U+202E]txt.exe[U+200B]\nnext[U+0007]");
    expect(screen.queryByText(/hidden characters/)).not.toBeNull();
  });

  it("keeps the whole of a long action and holds Approve until its end was seen", () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(140);
    const action = "a".repeat(MAX_ACTION_LENGTH - 1) + "!";
    const { onDecide } = setup(approvalAsk({ action }));
    const box = screen.getByLabelText("Action");
    expect(box.textContent).toBe(action);
    expect(button("Approve").disabled).toBe(true);
    expect(screen.queryByText(/Scroll to the end first/)).not.toBeNull();
    box.scrollTop = 760;
    fireEvent.scroll(box);
    expect(button("Approve").disabled).toBe(false);
    click(button("Approve"));
    expect(onDecide).toHaveBeenCalledTimes(1);
  });

  describe("the scroll gate", () => {
    /** The box's text height and visible height, changeable between measurements. */
    function heights(scroll: number, client: number) {
      const size = { scroll, client };
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(() => size.scroll);
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.client);
      return size;
    }
    afterEach(() => {
      vi.unstubAllGlobals();
      Reflect.deleteProperty(document, "fonts");
    });

    it.each([0, 1, 3])("text that fits, %i px over, can be allowed at once", (over) => {
      heights(19 + over, 19);
      setup(grantAsk());
      expect(button("Always allow").disabled).toBe(false);
      expect(screen.queryByText(/Scroll to the end/)).toBeNull();
    });

    it("text that really overflows waits for its end", () => {
      heights(200, 140);
      setup(grantAsk());
      const box = screen.getByLabelText("What it does");
      expect(button("Always allow").disabled).toBe(true);
      box.scrollTop = 40;
      fireEvent.scroll(box);
      expect(button("Always allow").disabled).toBe(true);
      box.scrollTop = 59.4;
      fireEvent.scroll(box);
      expect(button("Always allow").disabled).toBe(false);
    });

    it("opens when a later measurement finds no overflow", () => {
      const size = heights(38, 19);
      let resized = () => {};
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: () => void) {
            resized = callback;
          }
          observe() {}
          disconnect() {}
        },
      );
      setup(grantAsk());
      expect(button("Always allow").disabled).toBe(true);
      size.client = 38;
      act(() => resized());
      expect(button("Always allow").disabled).toBe(false);
      expect(screen.queryByText(/lines\./)).toBeNull();
    });

    it.each([
      ["closes", 140, 200, true],
      ["opens", 200, 140, false],
    ])("%s after fonts load, if the text's height changed", async (_name, before, after, disabled) => {
      const size = heights(before, 140);
      let loaded = () => {};
      Object.defineProperty(document, "fonts", { configurable: true, value: { ready: new Promise<void>((r) => (loaded = r)) } });
      setup(grantAsk());
      expect(button("Always allow").disabled).toBe(!disabled);
      size.scroll = after;
      await act(async () => loaded());
      expect(button("Always allow").disabled).toBe(disabled);
    });
  });

  it("asks for a grant with Don't allow focused and one button per offered lifetime", () => {
    const { onDecide } = setup(grantAsk());
    expect(screen.getByRole("heading").textContent).toBe("Allow test.note?");
    expect(screen.getByLabelText("What it does").textContent).toBe("Writes a note.");
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Don't allow",
      "Allow (this session)",
      "Always allow",
    ]);
    expect(document.activeElement).toBe(button("Don't allow"));
    fireEvent.click(button("Always allow"));
    expect(onDecide).not.toHaveBeenCalled();
    click(button("Always allow"));
    expect(onDecide.mock.calls).toEqual([[ASK_1, { decision: "allow", lifetime: "always" }]]);
  });

  it.each([
    [undefined, "Open Camera?", "Opens this app from your Start menu.", ["Don't allow", "Allow (this session)", "Always allow"]],
    ["hinglish", "Camera kholu?", "Start menu se ye app kholta hai.", ["Mat karo", "Allow (is session)", "Hamesha allow"]],
    ["hindi", "Camera खोलूँ?", "स्टार्ट मेन्यू से यह ऐप खोलता है।", ["अनुमति न दें", "अनुमति दें (यह सेशन)", "हमेशा अनुमति दें"]],
  ] as const)("says in plain words what a grant opens (%s)", (language, title, about, buttons) => {
    const app = "Microsoft.WindowsCamera_8wekyb3d8bbwe!App";
    const summary = `Use for 'notepad khol do'. Example input: {"name":"notepad"}`;
    setup(grantAsk({ capability: "app.open", scope: { kind: "app", app }, target: "Camera", summary }), { language });
    expect(screen.getByRole("heading").textContent).toBe(title);
    expect(screen.getByLabelText("Opens or uses").textContent).toBe("Camera");
    expect(screen.getByLabelText("Scope").textContent).toBe(`App ${app}`);
    expect(screen.queryByText(about)).not.toBeNull();
    expect(screen.getByRole("alertdialog").textContent).not.toMatch(/notepad|app\.open/);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(buttons);
  });

  it("says in short what a grant without a target covers", () => {
    setup(grantAsk({ capability: "media.control", summary: "Presses a media key" }));
    expect(screen.getByRole("heading").textContent).toBe("Use media controls?");
    expect(screen.getByLabelText("What it does").textContent).toBe("Changes the volume, mutes, plays, pauses and skips.");
  });

  it("writes out hidden characters in an app's name, title included", () => {
    setup(grantAsk({ capability: "app.open", target: "Cam\u202Eera" }));
    expect(screen.getByRole("heading").textContent).toBe("Open Cam[U+202E]era?");
    expect(screen.queryByText(/hidden characters/)).not.toBeNull();
  });

  it("offers no Always when host didn't", () => {
    setup(grantAsk({ lifetimes: ["session"] }));
    expect(screen.queryByRole("button", { name: "Always allow" })).toBeNull();
  });

  it("never answers on its own", async () => {
    const { onDecide } = setup();
    await new Promise((r) => setTimeout(r, 20));
    expect(onDecide).not.toHaveBeenCalled();
  });

  it("renders hostile text as plain text", () => {
    const hostile = '<img src=x onerror="window.pwned=1"><button>Approve</button>';
    setup(approvalAsk({ action: hostile, scope: { kind: "app", app: hostile } }));
    expect(screen.getByLabelText("Action").textContent).toBe(hostile);
    expect(screen.getByRole("alertdialog").querySelector("img, script")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });
});
