// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MemoryPage,
  type MemoryItem,
  type MemoryPageProps,
  type ProfileField,
} from "./MemoryPage.js";

const ABOUT_YOU: readonly ProfileField[] = [
  { id: "name", label: "Name", value: "Dhruv" },
  { id: "work", label: "Work", value: "Coding, content creation" },
  { id: "replies", label: "Replies", value: "Your language, short" },
  { id: "projects", label: "Projects", value: "Totum, Tiny Reason, reel channels" },
  { id: "apps", label: "Main apps", value: "VS Code, Brave, Claude" },
  { id: "hours", label: "Work hours", value: "Evenings and late nights" },
];

const MEMORIES: readonly MemoryItem[] = [
  {
    id: "m1",
    text: "Totum's repo is in Projects\\totum",
    source: "You told me",
    date: "22 Dec",
    lastUsed: "used today",
    pinned: true,
  },
  {
    id: "m2",
    text: "Prefers Brave over Edge for browsing",
    source: "You told me",
    date: "22 Dec",
    lastUsed: "used 3 days ago",
    pinned: false,
  },
  {
    id: "m3",
    text: "Posts reels for Mildly Mind-Blown every night",
    source: "Imported from Claude",
    date: "22 Dec",
    pinned: false,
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

function makeProps(overrides: Partial<MemoryPageProps> = {}): MemoryPageProps {
  return {
    suggestion: {
      id: "s1",
      text: 'You open VS Code with the Totum folder and lo-fi music most mornings. Save it as "Coding mode"?',
    },
    aboutYou: ABOUT_YOU,
    memories: MEMORIES,
    onAcceptSuggestion: vi.fn(),
    onDismissSuggestion: vi.fn(),
    onNeverSuggestion: vi.fn(),
    onRedoSetup: vi.fn(),
    onTogglePin: vi.fn(),
    onEditMemory: vi.fn(),
    onForgetMemory: vi.fn(),
    onImport: vi.fn(),
    onExport: vi.fn(),
    onForgetEverything: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("MemoryPage", () => {
  it("renders suggestion card, About you grid, memories with source/date/lastUsed, Import and Export", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<MemoryPage {...props} />);

    expect(screen.getByRole("heading", { name: "What Totum knows about you" })).toBeTruthy();
    expect(screen.getByText("A suggestion from this week")).toBeTruthy();
    expect(screen.getByText("Dhruv")).toBeTruthy();
    expect(screen.getByText("VS Code, Brave, Claude")).toBeTruthy();
    expect(screen.getByText("You told me · 22 Dec · used today")).toBeTruthy();
    expect(screen.getByText("You told me · 22 Dec · used 3 days ago")).toBeTruthy();
    expect(screen.getByText("Imported from Claude · 22 Dec")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save it" }));
    expect(props.onAcceptSuggestion).toHaveBeenCalledWith("s1");
    fireEvent.click(screen.getByRole("button", { name: "Not now" }));
    expect(props.onDismissSuggestion).toHaveBeenCalledWith("s1");
    fireEvent.click(screen.getByRole("button", { name: "Never" }));
    expect(props.onNeverSuggestion).toHaveBeenCalledWith("s1");

    fireEvent.click(screen.getByRole("button", { name: "Import from Claude or ChatGPT" }));
    expect(props.onImport).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(props.onExport).toHaveBeenCalledOnce();
  });

  it("filters memories by search query across text and source, and shows empty state when none match", () => {
    mockReducedMotion(false);
    render(<MemoryPage {...makeProps()} />);

    expect(screen.getAllByTestId("totum-memory-row")).toHaveLength(3);
    expect(screen.getByRole("heading", { name: "Memories · 3" })).toBeTruthy();

    const search = screen.getByLabelText("Search memories");
    fireEvent.change(search, { target: { value: "brave" } });
    expect(screen.getAllByTestId("totum-memory-row")).toHaveLength(1);
    expect(screen.getByText("Prefers Brave over Edge for browsing")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Memories · 1 of 3" })).toBeTruthy();

    // Matches source metadata too
    fireEvent.change(search, { target: { value: "claude" } });
    expect(screen.getAllByTestId("totum-memory-row")).toHaveLength(1);
    expect(screen.getByText("Posts reels for Mildly Mind-Blown every night")).toBeTruthy();

    // No matches
    fireEvent.change(search, { target: { value: "nonexistent-xyz" } });
    expect(screen.queryAllByTestId("totum-memory-row")).toHaveLength(0);
    expect(screen.getByText('No memories match "nonexistent-xyz".')).toBeTruthy();
  });

  it("exposes pin, edit, and forget buttons with aria-labels and fires their callbacks", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<MemoryPage {...props} />);

    // First memory is pinned -> Unpin; others -> Pin
    const unpinBtn = screen.getByRole("button", { name: "Unpin" });
    expect(unpinBtn.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(unpinBtn);
    expect(props.onTogglePin).toHaveBeenCalledWith("m1");

    const pinBtns = screen.getAllByRole("button", { name: "Pin" });
    expect(pinBtns).toHaveLength(2);
    fireEvent.click(pinBtns[0]!);
    expect(props.onTogglePin).toHaveBeenCalledWith("m2");

    // Inline edit
    const editBtns = screen.getAllByRole("button", { name: "Edit memory" });
    fireEvent.click(editBtns[1]!);
    const input = screen.getByRole("textbox", { name: "Edit memory text" });
    fireEvent.change(input, { target: { value: "Prefers Brave for browsing" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(props.onEditMemory).toHaveBeenCalledWith("m2", "Prefers Brave for browsing");

    // Forget individual memory
    const forgetBtns = screen.getAllByRole("button", { name: "Forget memory" });
    fireEvent.click(forgetBtns[2]!);
    expect(props.onForgetMemory).toHaveBeenCalledWith("m3");
  });

  it("requires explicit type-to-confirm before firing Forget everything", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<MemoryPage {...props} />);

    // First click opens confirmation dialog and does NOT wipe
    fireEvent.click(screen.getByRole("button", { name: "Forget everything" }));
    expect(props.onForgetEverything).not.toHaveBeenCalled();

    const confirmBtn = screen.getByRole("button", {
      name: "Confirm forget everything",
    }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    // Wrong text keeps confirmation disabled
    const input = screen.getByLabelText("Type FORGET to confirm");
    fireEvent.change(input, { target: { value: "DELETE" } });
    expect(confirmBtn.disabled).toBe(true);
    fireEvent.click(confirmBtn);
    expect(props.onForgetEverything).not.toHaveBeenCalled();

    // Cancel closes without wiping
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(props.onForgetEverything).not.toHaveBeenCalled();

    // Open again, type FORGET, then confirm
    fireEvent.click(screen.getByRole("button", { name: "Forget everything" }));
    fireEvent.change(screen.getByLabelText("Type FORGET to confirm"), {
      target: { value: "FORGET" },
    });
    const enabledConfirm = screen.getByRole("button", {
      name: "Confirm forget everything",
    }) as HTMLButtonElement;
    expect(enabledConfirm.disabled).toBe(false);
    fireEvent.click(enabledConfirm);
    expect(props.onForgetEverything).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("propagates reduced motion and renders untrusted memory text as literal text", () => {
    mockReducedMotion(true);
    const hostile = '<img src=x onerror="window.pwned=1">';
    render(
      <MemoryPage
        {...makeProps({
          memories: [{ id: "h1", text: hostile, source: "You told me", date: "24 Dec", pinned: false }],
        })}
      />,
    );

    expect(screen.getByTestId("totum-memory-page").getAttribute("data-reduced-motion")).toBe("true");
    for (const eyes of screen.getAllByTestId("totum-eyes")) {
      expect(eyes.getAttribute("data-reduced-motion")).toBe("true");
    }
    expect(screen.getByTestId("totum-memory-page").querySelector("img")).toBeNull();
    expect(screen.getByText(hostile)).toBeTruthy();
  });
});
