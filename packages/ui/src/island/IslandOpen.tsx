import { MAX_TEXT_LENGTH } from "@totum/shared";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Eyes } from "./Eyes.js";
import { useReducedMotion } from "./useReducedMotion.js";
import "./island.css";

export interface RecentItem {
  readonly id?: string | number | undefined;
  readonly text: string;
  readonly time?: string | undefined;
  readonly needsYou?: boolean | undefined;
  /** True or omitted = completed (teal dot); false = rejected/failed (muted grey dot). */
  readonly ok?: boolean | undefined;
}

/** Totum's latest reply (or why there is none). */
export interface OpenReply {
  readonly text: string;
  readonly error: boolean;
  /** Something asked for didn't happen. */
  readonly failed: boolean;
}

export interface IslandOpenProps {
  items: readonly RecentItem[];
  /** The screen's room: past it, the reply scrolls. */
  maxHeight?: number | undefined;
  reply?: OpenReply | undefined;
  /** Something the user should know about Totum itself. */
  notice?: string | undefined;
  /** The speech models: what they need, and the button that fetches them. */
  voiceNotice?: { readonly text: string; readonly button?: string | undefined } | undefined;
  onDownloadVoice?: (() => void) | undefined;
  /** The key to hold to talk. */
  talkKey?: string | undefined;
  /** Change it to put the cursor in the message box again. */
  focusSignal?: number | undefined;
  busy?: boolean | undefined;
  /** Totum is reading a reply aloud: Stop silences it. */
  speaking?: boolean | undefined;
  /** The "Speak replies" setting; the toggle shows only once it is known. */
  speakReplies?: boolean | undefined;
  onSpeakReplies?: ((on: boolean) => void) | undefined;
  /** Explicit greeting override; defaults to greetingForHour based on `now` or local time. */
  greeting?: string | undefined;
  /** Optional Date for deterministic greeting rendering. */
  now?: Date | undefined;
  subtitle?: string | undefined;
  placeholder?: string | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  autoFocusInput?: boolean | undefined;
  /** Set true when rendered inside IslandPill so the pill supplies the outer shell. */
  embedded?: boolean | undefined;
  onSend: (text: string) => void;
  onReview?: ((item: RecentItem, index: number) => void) | undefined;
  onStop?: (() => void) | undefined;
  onNewConversation?: (() => void) | undefined;
  onOpenLog?: (() => void) | undefined;
  onCollapse?: (() => void) | undefined;
}

export function greetingForHour(hour: number): string {
  if (hour < 5) return "Up late?";
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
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

function ChevronUpIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#C9CDD4"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 15l6-6 6 6" />
    </svg>
  );
}

/**
 * The expanded open view of the Totum island (600x276, radius 28).
 * Pure component: props in, callbacks out; no IPC.
 */
export function IslandOpen({
  items,
  maxHeight,
  reply,
  notice,
  voiceNotice,
  onDownloadVoice,
  talkKey = "Right Ctrl",
  focusSignal,
  busy = false,
  speaking = false,
  speakReplies,
  onSpeakReplies,
  greeting,
  now,
  subtitle,
  placeholder = "Type a message",
  lookX = 0,
  lookY = 0,
  reducedMotion,
  autoFocusInput = true,
  embedded = false,
  onSend,
  onReview,
  onStop,
  onNewConversation,
  onOpenLog,
  onCollapse,
}: IslandOpenProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const [draft, setDraft] = useState("");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusSignal) inputRef.current?.focus();
  }, [focusSignal]);

  const resolvedGreeting = greeting ?? greetingForHour((now ?? new Date()).getHours());
  const resolvedSubtitle = subtitle ?? (busy ? "Working…" : speaking ? "Speaking…" : "Ready when you are");

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    onSend(text);
  }

  return (
    <div
      className={["totum-open", embedded ? "totum-open-embedded" : ""].filter(Boolean).join(" ")}
      data-testid="totum-open"
      style={maxHeight === undefined ? undefined : { maxHeight: `${maxHeight}px` }}
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <div className="totum-open-left">
        <div className="totum-open-face" role="img" aria-label={reply?.failed ? "Totum" : "Totum, smiling"}>
          <Eyes
            mood={reply?.failed ? "rest" : "hello"}
            scale={1.6}
            bg="transparent"
            lookX={lookX}
            lookY={lookY}
            reducedMotion={isReducedMotion}
          />
          {!reply?.failed && <div className="totum-open-smile" aria-hidden="true" />}
        </div>
        <div className="totum-open-greeting-wrap">
          <div className="totum-open-greeting">{resolvedGreeting}</div>
          <div className="totum-open-subtitle">{resolvedSubtitle}</div>
        </div>
      </div>

      <div className="totum-open-right">
        <div className="totum-open-header">
          <div className="totum-open-heading">Recent</div>
          <div className="totum-open-links">
            {speakReplies !== undefined && (
              <label className="totum-open-link totum-open-speak">
                <input type="checkbox" checked={speakReplies} onChange={(event) => onSpeakReplies?.(event.target.checked)} />
                Speak replies
              </label>
            )}
            <button
              type="button"
              className="totum-open-link"
              onClick={onNewConversation}
              disabled={busy}
            >
              New conversation
            </button>
            <button type="button" className="totum-open-link" onClick={onOpenLog}>
              Log
            </button>
            {onCollapse !== undefined && (
              <button
                type="button"
                className="totum-open-collapse"
                onClick={onCollapse}
                aria-label="Collapse Totum"
              >
                <ChevronUpIcon />
              </button>
            )}
          </div>
        </div>

        {notice !== undefined && (
          <p className="totum-open-notice" role="status">
            {notice}
          </p>
        )}

        {voiceNotice !== undefined && (
          <div className="totum-open-voice-notice">
            <p className="totum-open-notice">{voiceNotice.text}</p>
            {voiceNotice.button !== undefined && (
              <button type="button" className="totum-open-review" onClick={onDownloadVoice}>
                {voiceNotice.button}
              </button>
            )}
          </div>
        )}

        {reply && (
          <p
            className={reply.error ? "totum-open-reply totum-open-reply-error" : "totum-open-reply"}
            aria-label="Totum's reply"
            tabIndex={0}
          >
            {reply.text}
          </p>
        )}

        <ul className="totum-open-recent" aria-label="Recent tasks">
          {items.length === 0 ? (
            <li className="totum-open-empty">No recent tasks yet</li>
          ) : (
            items.map((item, index) => {
              const needsYou = Boolean(item.needsYou);
              const dotColor = needsYou ? "#FFC266" : item.ok === false ? "#5A5F69" : "#7CF2D5";
              const textColor = needsYou ? "#FFFFFF" : item.ok === false ? "#A9AEB7" : "#E8E8EC";
              return (
                <li
                  key={item.id ?? `${index}-${item.text}`}
                  className={["totum-open-row", needsYou ? "totum-open-row-needs-you" : ""]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <span
                    className="totum-open-dot"
                    style={{ backgroundColor: dotColor }}
                    aria-hidden="true"
                  />
                  <span className="totum-open-row-text" style={{ color: textColor }}>
                    {item.text}
                  </span>
                  {needsYou ? (
                    <button
                      type="button"
                      className="totum-open-review"
                      onClick={() => onReview?.(item, index)}
                    >
                      Review
                    </button>
                  ) : (
                    item.time !== undefined &&
                    item.time !== "" && <span className="totum-open-row-time">{item.time}</span>
                  )}
                </li>
              );
            })
          )}
        </ul>

        <div className="totum-open-composer">
          <label htmlFor={inputId} className="totum-sr-only">
            Message Totum
          </label>
          <input
            ref={inputRef}
            id={inputId}
            className="totum-open-input"
            type="text"
            value={draft}
            maxLength={MAX_TEXT_LENGTH}
            placeholder={placeholder}
            autoFocus={autoFocusInput}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
          />
          {(busy || speaking) && (
            <button type="button" className="totum-open-stop" onClick={onStop}>
              Stop
            </button>
          )}
          <button
            type="button"
            className="totum-open-mic"
            disabled
            title={`Hold ${talkKey} to talk`}
            aria-label={`Hold ${talkKey} to talk`}
          >
            <MicIcon />
          </button>
        </div>
      </div>
    </div>
  );
}
