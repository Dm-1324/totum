import { MAX_TEXT_LENGTH } from "@totum/shared";
import { useId, useState, type KeyboardEvent } from "react";
import { useReducedMotion } from "../island/useReducedMotion.js";
import "../island/island.css";
import "./chat.css";

export interface ChatComposerProps {
  /** Controlled draft value; omit for uncontrolled state. */
  value?: string | undefined;
  placeholder?: string | undefined;
  rows?: number | undefined;
  variant?: "thread" | "welcome" | undefined;
  disabled?: boolean | undefined;
  useScreen?: boolean | undefined;
  micDisabled?: boolean | undefined;
  reducedMotion?: boolean | undefined;
  onChange?: ((value: string) => void) | undefined;
  onSend: (text: string) => void;
  onAttach?: (() => void) | undefined;
  onUseScreen?: (() => void) | undefined;
  onMic?: (() => void) | undefined;
}

function PaperclipIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#C9CDD4"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12.5l-8.5 8.5a5 5 0 0 1-7-7L14 5.5a3.5 3.5 0 0 1 5 5L10.5 19a2 2 0 0 1-3-3L15 8.5" />
    </svg>
  );
}

function ScreenIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#C9CDD4"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="14" rx="2" />
      <path d="M8 21h8" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#0B0B0F"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5 11a7 7 0 0 0 14 0" />
      <path d="M12 18v3" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#0B0B0F"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}

/**
 * Chat composer: textarea, Attach a file, "Use what's on my screen", teal Mic,
 * and Send. Enter sends; Shift+Enter inserts a new line.
 * Pure component: props and callbacks only.
 */
export function ChatComposer({
  value,
  placeholder = "Message Totum",
  rows,
  variant = "thread",
  disabled = false,
  useScreen = false,
  micDisabled = false,
  reducedMotion,
  onChange,
  onSend,
  onAttach,
  onUseScreen,
  onMic,
}: ChatComposerProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const [uncontrolled, setUncontrolled] = useState("");
  const inputId = useId();

  const text = value !== undefined ? value : uncontrolled;
  const resolvedRows = rows ?? (variant === "welcome" ? 2 : 1);
  const trimmed = text.trim();
  const canSend = !disabled && trimmed.length > 0;

  function setDraft(next: string) {
    if (value === undefined) {
      setUncontrolled(next);
    }
    onChange?.(next);
  }

  function submit() {
    if (!canSend) return;
    setDraft("");
    onSend(trimmed);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) {
      return;
    }
    event.preventDefault();
    submit();
  }

  return (
    <div
      className={[
        "totum-chat-composer",
        variant === "welcome" ? "totum-chat-composer-welcome" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      data-testid="totum-chat-composer"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <label htmlFor={inputId} className="totum-sr-only">
        Message Totum
      </label>
      <textarea
        id={inputId}
        className="totum-chat-composer-input"
        rows={resolvedRows}
        maxLength={MAX_TEXT_LENGTH}
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={handleKeyDown}
      />

      <div className="totum-chat-composer-actions">
        <button
          type="button"
          className="totum-chat-icon-btn"
          aria-label="Attach a file"
          disabled={disabled}
          onClick={onAttach}
        >
          <PaperclipIcon />
        </button>

        <button
          type="button"
          className="totum-chat-screen-btn"
          aria-pressed={useScreen}
          disabled={disabled}
          onClick={onUseScreen}
        >
          <ScreenIcon />
          Use what&apos;s on my screen
        </button>

        <div className="totum-chat-spacer" />

        <button
          type="button"
          className="totum-chat-mic-btn"
          aria-label="Talk to Totum"
          disabled={disabled || micDisabled}
          onClick={onMic}
        >
          <MicIcon />
        </button>

        <button
          type="button"
          className="totum-chat-send-btn"
          aria-label="Send"
          disabled={!canSend}
          onClick={submit}
        >
          <SendIcon />
        </button>
      </div>
    </div>
  );
}
