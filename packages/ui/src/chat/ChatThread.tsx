import type { PermissionDecision, UiPermissionAsk } from "@totum/shared";
import { Eyes, type EyeMood } from "../island/Eyes.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import "../island/island.css";
import { ChatApproval } from "./ChatApproval.js";
import "./chat.css";

export type ChatStepStatus = "ok" | "running" | "failed";

export interface ChatStep {
  readonly id?: string | undefined;
  /** Capability id; step chips come from fixed capability labels, never model prose. */
  readonly capability: string;
  /** Optional safe structured detail (e.g. resolved app name or reminder time). */
  readonly detail?: string | undefined;
  readonly status?: ChatStepStatus | undefined;
}

export interface ChatInlineApproval {
  readonly askId: string;
  readonly ask: UiPermissionAsk["ask"];
  readonly title?: string | undefined;
  readonly error?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly outcome?: "approved" | "rejected" | undefined;
}

export interface ChatUserMessage {
  readonly id: string;
  readonly role: "user";
  readonly text: string;
}

export interface ChatTotumMessage {
  readonly id: string;
  readonly role: "totum";
  readonly mood: EyeMood;
  readonly text?: string | undefined;
  readonly steps?: readonly ChatStep[] | undefined;
  readonly approval?: ChatInlineApproval | undefined;
}

export type ChatMessage = ChatUserMessage | ChatTotumMessage;

export interface ChatThreadProps {
  title?: string | undefined;
  languageNote?: string | undefined;
  messages: readonly ChatMessage[];
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  onDecide?: ((askId: string, decision: PermissionDecision) => void) | undefined;
  onShowIsland?: (() => void) | undefined;
}

const cleanDetail = (value: string | undefined): string =>
  (value ?? "").replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, "").trim().slice(0, 40);

/**
 * Fixed human-readable label for a capability step chip.
 * Never uses free-form model prose (docs/design/chat/README.md).
 */
export function stepChipLabel(step: ChatStep): string {
  const detail = cleanDetail(step.detail);
  switch (step.capability) {
    case "system.status":
      return "Checked battery";
    case "app.open":
      return detail ? `Opened ${detail}` : "Opened an app";
    case "app.close":
      return detail ? `Closed ${detail}` : "Closed an app";
    case "reminder.set":
      return detail ? `Set a reminder for ${detail}` : "Set a reminder";
    case "media.control":
      return detail === "volume" ? "Changed the volume" : "Used media controls";
    case "files.find":
    case "files.list":
      return "Searched files";
    case "files.read":
      return "Read a file";
    case "files.write":
      return "Saved a file";
    case "files.delete":
    case "files.trash":
      return detail ? `Moved ${detail} to Recycle Bin` : "Moved files to Recycle Bin";
    case "clipboard.read":
      return "Read clipboard";
    case "clipboard.write":
      return "Copied to clipboard";
    case "screen.read":
      return "Looked at your screen";
    case "shell.run":
      return "Ran a command";
    default: {
      const safeCap = cleanDetail(step.capability) || "step";
      return `Ran ${safeCap}`;
    }
  }
}

function CheckIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#7CF2D5"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#8A8F98"
      strokeWidth="2.5"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function IslandIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#C9CDD4"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="5" y="4" width="14" height="6" rx="3" />
      <path d="M5 15h14M5 19h9" />
    </svg>
  );
}

const noopDecide = () => {};

/**
 * Conversation thread: header bar (title, language pill, Show the island),
 * right-aligned user bubbles, left-aligned Totum messages with Eyes avatar
 * by mood, fixed-label step chips, and inline ChatApproval cards.
 * Pure component: props and callbacks only.
 */
export function ChatThread({
  title,
  languageNote = "Replies in your language",
  messages,
  lookX = 0,
  lookY = 0,
  reducedMotion,
  onDecide,
  onShowIsland,
}: ChatThreadProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);

  return (
    <div
      className="totum-chat-thread-wrap"
      data-testid="totum-chat-thread"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      {title !== undefined && (
        <header className="totum-chat-header">
          <h1 className="totum-chat-header-title">{title}</h1>
          <div className="totum-chat-spacer" />
          {languageNote !== "" && <div className="totum-chat-lang-pill">{languageNote}</div>}
          {onShowIsland !== undefined && (
            <button
              type="button"
              className="totum-chat-icon-btn"
              aria-label="Show the island"
              onClick={onShowIsland}
            >
              <IslandIcon />
            </button>
          )}
        </header>
      )}

      <div className="totum-chat-messages-outer">
        <div className="totum-chat-messages" role="log" aria-label="Conversation">
          {messages.map((message) => {
            if (message.role === "user") {
              return (
                <div
                  key={message.id}
                  className="totum-chat-user-row"
                  data-testid={`chat-msg-${message.id}`}
                >
                  <div className="totum-chat-user-bubble">{message.text}</div>
                </div>
              );
            }

            const hasApproval = message.approval !== undefined;
            return (
              <div
                key={message.id}
                className="totum-chat-totum-row"
                data-testid={`chat-msg-${message.id}`}
              >
                <div className="totum-chat-avatar" aria-hidden="true">
                  <Eyes
                    mood={message.mood}
                    scale={0.42}
                    bg="transparent"
                    lookX={lookX}
                    lookY={lookY}
                    reducedMotion={isReducedMotion}
                  />
                </div>

                <div
                  className={[
                    "totum-chat-totum-body",
                    hasApproval ? "totum-chat-totum-body-has-approval" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {message.steps !== undefined && message.steps.length > 0 && (
                    <div className="totum-chat-steps" aria-label="Steps run">
                      {message.steps.map((step, index) => {
                        const status = step.status ?? "ok";
                        return (
                          <div
                            key={step.id ?? `${step.capability}-${index}`}
                            className="totum-chat-step-chip"
                            data-capability={step.capability}
                            data-status={status}
                          >
                            {status === "ok" ? (
                              <CheckIcon />
                            ) : status === "failed" ? (
                              <CrossIcon />
                            ) : (
                              <span className="totum-chat-step-dot" aria-hidden="true" />
                            )}
                            {stepChipLabel(step)}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {message.text !== undefined && message.text !== "" && (
                    <div className="totum-chat-totum-text">{message.text}</div>
                  )}

                  {message.approval !== undefined &&
                    (message.approval.outcome === undefined ? (
                      <ChatApproval
                        askId={message.approval.askId}
                        ask={message.approval.ask}
                        title={message.approval.title}
                        error={message.approval.error}
                        disabled={message.approval.disabled}
                        reducedMotion={isReducedMotion}
                        onDecide={onDecide ?? noopDecide}
                      />
                    ) : (
                      <div
                        className={[
                          "totum-chat-resolved",
                          message.approval.outcome === "approved"
                            ? "totum-chat-resolved-approved"
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        role="status"
                      >
                        <span className="totum-chat-resolved-dot" aria-hidden="true" />
                        {message.approval.outcome === "approved" ? "Approved" : "Rejected"}
                      </div>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
