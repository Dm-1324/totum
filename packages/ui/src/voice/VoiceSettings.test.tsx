// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  VoiceSettings,
  type VoiceLanguage,
  type VoiceOption,
  type VoiceSettingsProps,
} from "./VoiceSettings.js";

const VOICES: readonly VoiceOption[] = [
  { id: "kabir", name: "Kabir", description: "Hindi, Hinglish and English" },
  { id: "aria", name: "Aria", description: "English" },
  { id: "windows", name: "Windows voice", description: "Backup, always available" },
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

function makeProps(overrides: Partial<VoiceSettingsProps> = {}): VoiceSettingsProps {
  return {
    heyTotumEnabled: true,
    onHeyTotumChange: vi.fn(),
    customPhrase: "Oye Totum",
    onCustomPhraseChange: vi.fn(),
    recordProgress: 2,
    onRecordPhrase: vi.fn(),
    doubleClapEnabled: false,
    onDoubleClapChange: vi.fn(),
    onTestDoubleClap: vi.fn(),
    voices: VOICES,
    selectedVoiceId: "kabir",
    onSelectVoice: vi.fn(),
    onPlaySample: vi.fn(),
    speed: 1,
    onSpeedChange: vi.fn(),
    followUpSeconds: 8,
    onFollowUpSecondsChange: vi.fn(),
    interruptOnSpeech: true,
    onInterruptOnSpeechChange: vi.fn(),
    language: "auto",
    onLanguageChange: vi.fn(),
    ...overrides,
  };
}

function StatefulLanguageSettings({ onLanguageChange }: { onLanguageChange: (lang: VoiceLanguage) => void }) {
  const [language, setLanguage] = useState<VoiceLanguage>("auto");
  return (
    <VoiceSettings
      {...makeProps({
        language,
        onLanguageChange: (next) => {
          setLanguage(next);
          onLanguageChange(next);
        },
      })}
    />
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VoiceSettings", () => {
  it("renders wake options, read-only keys, voices, sliders, interrupt toggle and language group", () => {
    mockReducedMotion(false);
    render(<VoiceSettings {...makeProps()} />);

    expect(screen.getByRole("heading", { name: "Voice", level: 1 })).toBeTruthy();
    expect(screen.getByText("Right Ctrl")).toBeTruthy();
    expect(screen.getByText("Right Ctrl + Right Shift")).toBeTruthy();
    expect(screen.getByText("Ctrl + Alt + Shift + M")).toBeTruthy();
    expect(screen.getByText("Speed: 1.0x")).toBeTruthy();
    // Honest about what leaves the laptop, and about why waking is off.
    expect(screen.getByText(/Your voice stays on this laptop\. The words go to Totum's model, like typing\./)).toBeTruthy();
    expect(screen.queryByText(/Nothing is recorded or sent/)).toBeNull();
    expect(screen.getAllByText(/off until Totum has a paid model provider/i)).toHaveLength(2);
    expect(screen.getByText("Keep listening after a reply: 8 s")).toBeTruthy();
    expect(screen.getByRole("radiogroup", { name: "Language" })).toBeTruthy();
  });

  it("displays record progress 0 through 3 with filled dots and Say it once more at 2", () => {
    mockReducedMotion(false);
    const onRecordPhrase = vi.fn();
    const { rerender } = render(
      <VoiceSettings {...makeProps({ recordProgress: 0, onRecordPhrase })} />,
    );

    const expectDots = (filled: number, buttonLabel: string) => {
      const progress = screen.getByRole("img", { name: `Recorded ${filled} of 3 times` });
      expect(progress.getAttribute("data-count")).toBe(String(filled));
      const dots = Array.from(progress.children);
      expect(dots).toHaveLength(3);
      expect(dots.filter((d) => d.getAttribute("data-filled") === "true")).toHaveLength(filled);
      expect(screen.getByRole("button", { name: buttonLabel })).toBeTruthy();
    };

    expectDots(0, "Record phrase");

    rerender(<VoiceSettings {...makeProps({ recordProgress: 1, onRecordPhrase })} />);
    expectDots(1, "Say it twice more");

    rerender(<VoiceSettings {...makeProps({ recordProgress: 2, onRecordPhrase })} />);
    expectDots(2, "Say it once more");
    fireEvent.click(screen.getByRole("button", { name: "Say it once more" }));
    expect(onRecordPhrase).toHaveBeenCalledOnce();

    rerender(<VoiceSettings {...makeProps({ recordProgress: 3, onRecordPhrase })} />);
    expectDots(3, "Record again");
  });

  it("handles language radio group keyboard navigation (arrows, wrap, Home, End, roving tabIndex)", () => {
    mockReducedMotion(false);
    const onLanguageChange = vi.fn();
    render(<StatefulLanguageSettings onLanguageChange={onLanguageChange} />);

    const auto = screen.getByRole("radio", { name: "Auto" });
    const en = screen.getByRole("radio", { name: "English only" });
    const hi = screen.getByRole("radio", { name: "Hindi / Hinglish" });

    expect(auto.getAttribute("aria-checked")).toBe("true");
    expect(auto.getAttribute("tabindex")).toBe("0");
    expect(en.getAttribute("tabindex")).toBe("-1");
    expect(hi.getAttribute("tabindex")).toBe("-1");

    auto.focus();
    fireEvent.keyDown(auto, { key: "ArrowRight" });
    expect(document.activeElement).toBe(en);
    expect(en.getAttribute("aria-checked")).toBe("true");
    expect(en.getAttribute("tabindex")).toBe("0");
    expect(auto.getAttribute("tabindex")).toBe("-1");
    expect(onLanguageChange).toHaveBeenLastCalledWith("en");

    fireEvent.keyDown(en, { key: "ArrowDown" });
    expect(document.activeElement).toBe(hi);
    expect(hi.getAttribute("aria-checked")).toBe("true");
    expect(onLanguageChange).toHaveBeenLastCalledWith("hi-hinglish");

    // Wraps from last to first on ArrowRight
    fireEvent.keyDown(hi, { key: "ArrowRight" });
    expect(document.activeElement).toBe(auto);
    expect(auto.getAttribute("aria-checked")).toBe("true");
    expect(onLanguageChange).toHaveBeenLastCalledWith("auto");

    // Wraps from first to last on ArrowLeft
    fireEvent.keyDown(auto, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(hi);
    expect(hi.getAttribute("aria-checked")).toBe("true");
    expect(onLanguageChange).toHaveBeenLastCalledWith("hi-hinglish");

    // Home jumps to first, End jumps to last
    fireEvent.keyDown(hi, { key: "Home" });
    expect(document.activeElement).toBe(auto);
    expect(onLanguageChange).toHaveBeenLastCalledWith("auto");

    fireEvent.keyDown(auto, { key: "End" });
    expect(document.activeElement).toBe(hi);
    expect(onLanguageChange).toHaveBeenLastCalledWith("hi-hinglish");

    // ArrowUp moves backward
    fireEvent.keyDown(hi, { key: "ArrowUp" });
    expect(document.activeElement).toBe(en);
    expect(onLanguageChange).toHaveBeenLastCalledWith("en");
  });

  it("fires callbacks for wake toggles, phrase input, double clap test, voice select, play sample and sliders", () => {
    mockReducedMotion(false);
    const props = makeProps();
    render(<VoiceSettings {...props} />);

    fireEvent.click(screen.getByLabelText(/"Hey Totum"/i));
    expect(props.onHeyTotumChange).toHaveBeenCalledWith(false);

    fireEvent.change(screen.getByLabelText("Your own phrase"), { target: { value: "Suno Totum" } });
    expect(props.onCustomPhraseChange).toHaveBeenCalledWith("Suno Totum");

    fireEvent.click(screen.getByRole("button", { name: "Test it" }));
    expect(props.onTestDoubleClap).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByLabelText(/Double clap/i));
    expect(props.onDoubleClapChange).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole("button", { name: /^Aria/i }));
    expect(props.onSelectVoice).toHaveBeenCalledWith("aria");

    fireEvent.click(screen.getByRole("button", { name: "Play sample for Kabir" }));
    expect(props.onPlaySample).toHaveBeenCalledWith("kabir");
    // Play sample must not also trigger voice selection.
    expect(props.onSelectVoice).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText(/Speed:/i), { target: { value: "1.15" } });
    expect(props.onSpeedChange).toHaveBeenCalledWith(1.15);

    fireEvent.change(screen.getByLabelText(/Keep listening after a reply:/i), { target: { value: "12" } });
    expect(props.onFollowUpSecondsChange).toHaveBeenCalledWith(12);

    fireEvent.click(screen.getByLabelText(/Stop talking when I talk/i));
    expect(props.onInterruptOnSpeechChange).toHaveBeenCalledWith(false);
  });

  it("propagates reduced motion preference to root and SettingsNav eyes", () => {
    mockReducedMotion(true);
    render(<VoiceSettings {...makeProps()} />);

    expect(screen.getByTestId("totum-voice-settings").getAttribute("data-reduced-motion")).toBe("true");
    expect(screen.getByTestId("totum-eyes").getAttribute("data-reduced-motion")).toBe("true");
  });
});
