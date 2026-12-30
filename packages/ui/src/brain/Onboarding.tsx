import { useId, useState, type FormEvent, type KeyboardEvent } from "react";
import { Eyes, type EyeMood } from "../island/Eyes.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import "../island/island.css";
import "./brain.css";

export interface OnboardingQuickReply {
  readonly id: string;
  readonly label: string;
}

export interface OnboardingMessage {
  readonly id: string;
  readonly sender: "totum" | "user";
  readonly text: string;
  readonly mood?: EyeMood | undefined;
  /** Set to false on consecutive Totum lines to indent cleanly without repeating the avatar. */
  readonly showAvatar?: boolean | undefined;
  readonly quickReplies?: readonly OnboardingQuickReply[] | undefined;
}

export interface OnboardingFact {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly editAriaLabel?: string | undefined;
}

export interface OnboardingProps {
  step: number;
  totalSteps: number;
  messages: readonly OnboardingMessage[];
  facts: readonly OnboardingFact[];
  upcomingText?: string | undefined;
  micActive?: boolean | undefined;
  saving?: boolean | undefined;
  placeholder?: string | undefined;
  onSkipSetup: () => void;
  onSendMessage: (text: string) => void;
  onQuickReply?: ((chip: OnboardingQuickReply) => void) | undefined;
  onToggleMic?: (() => void) | undefined;
  onEditFact: (factId: string, newValue: string) => void;
  onSaveFacts: (facts: readonly OnboardingFact[]) => void;
  reducedMotion?: boolean | undefined;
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

function CheckIcon() {
  return (
    <svg
      className="totum-ob-fact-check"
      width="16"
      height="16"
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

function PencilIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#A9AEB7"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

/**
 * First-run setup chat (docs/design/brain/Onboarding.dc.html).
 * Pure React component: callbacks only; nothing is saved by itself.
 */
export function Onboarding({
  step,
  totalSteps,
  messages,
  facts,
  upcomingText = "Projects, apps and work hours come next",
  micActive = false,
  saving = false,
  placeholder = "Type, or just say it",
  onSkipSetup,
  onSendMessage,
  onQuickReply,
  onToggleMic,
  onEditFact,
  onSaveFacts,
  reducedMotion,
}: OnboardingProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const uid = useId();
  const inputId = `${uid}-ask`;
  const notesId = `${uid}-notes`;

  const [draft, setDraft] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");

  const safeTotal = Number.isFinite(totalSteps) && totalSteps > 0 ? Math.round(totalSteps) : 1;
  const clampedStep = Number.isFinite(step) ? Math.max(1, Math.min(safeTotal, Math.round(step))) : 1;
  const percent = Math.round((clampedStep / safeTotal) * 100);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.trim();
    if (trimmed === "") return;
    onSendMessage(trimmed);
    setDraft("");
  };

  const startEdit = (fact: OnboardingFact) => {
    setEditingId(fact.id);
    setEditValue(fact.value);
  };

  const commitEdit = (factId: string) => {
    const trimmed = editValue.trim();
    if (trimmed !== "") {
      onEditFact(factId, trimmed);
    }
    setEditingId(null);
    setEditValue("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValue("");
  };

  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>, factId: string) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitEdit(factId);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  };

  return (
    <div
      className="totum-ob-shell"
      data-testid="totum-onboarding"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <main className="totum-ob-main">
        <header className="totum-ob-header">
          <div className="totum-ob-eyes-pill">
            <Eyes mood="hello" scale={0.55} bg="transparent" reducedMotion={isReducedMotion} />
          </div>
          <h1 className="totum-ob-title">Getting to know you</h1>
          <div className="totum-ob-spacer" />
          <div className="totum-ob-step-text">{`${clampedStep} of ${safeTotal}`}</div>
          <div
            className="totum-ob-progress"
            role="progressbar"
            aria-label={`Step ${clampedStep} of ${safeTotal}`}
            aria-valuemin={1}
            aria-valuemax={safeTotal}
            aria-valuenow={clampedStep}
          >
            <div
              className="totum-ob-progress-fill"
              data-testid="totum-ob-progress-fill"
              style={{ width: `${percent}%` }}
            />
          </div>
          <button type="button" className="totum-ob-skip-btn" onClick={onSkipSetup}>
            Skip setup
          </button>
        </header>

        <div className="totum-ob-messages-wrap">
          <div className="totum-ob-messages" data-testid="totum-ob-messages">
            {messages.map((message) => {
              if (message.sender === "user") {
                return (
                  <div key={message.id} className="totum-ob-user-row">
                    <div className="totum-ob-user-bubble">{message.text}</div>
                  </div>
                );
              }

              const showAvatar = message.showAvatar !== false;
              return (
                <div key={message.id} className="totum-ob-totum-row">
                  {showAvatar ? (
                    <div className="totum-ob-avatar" aria-hidden="true">
                      <Eyes
                        mood={message.mood ?? "hello"}
                        scale={0.42}
                        bg="transparent"
                        reducedMotion={isReducedMotion}
                      />
                    </div>
                  ) : (
                    <div className="totum-ob-avatar-spacer" aria-hidden="true" />
                  )}

                  <div className="totum-ob-totum-body">
                    <div className="totum-ob-totum-text">{message.text}</div>
                    {message.quickReplies && message.quickReplies.length > 0 && (
                      <div className="totum-ob-chips">
                        {message.quickReplies.map((chip) => (
                          <button
                            key={chip.id}
                            type="button"
                            className="totum-ob-chip"
                            onClick={() => onQuickReply?.(chip)}
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="totum-ob-composer-wrap">
          <form className="totum-ob-composer" onSubmit={handleSubmit}>
            <label htmlFor={inputId} className="totum-sr-only">
              Your answer
            </label>
            <input
              id={inputId}
              className="totum-ob-input"
              type="text"
              placeholder={placeholder}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <button
              type="button"
              className={["totum-ob-mic-btn", micActive ? "totum-ob-mic-btn-active" : ""]
                .filter(Boolean)
                .join(" ")}
              aria-label={micActive ? "Stop voice answer" : "Answer by voice"}
              aria-pressed={micActive}
              onClick={onToggleMic}
            >
              <MicIcon />
            </button>
            <button
              type="submit"
              className="totum-ob-send-btn"
              aria-label="Send"
              disabled={draft.trim() === ""}
            >
              <SendIcon />
            </button>
          </form>
        </div>
      </main>

      <aside aria-labelledby={notesId} className="totum-ob-aside">
        <h2 id={notesId} className="totum-ob-aside-title">
          {"What I'll remember"}
        </h2>
        <p className="totum-ob-aside-sub">
          Check it before you save. You can change or delete any of it later in Memory.
        </p>

        <div className="totum-ob-facts">
          {facts.map((fact) => {
            const isEditing = editingId === fact.id;
            const editLabel = fact.editAriaLabel ?? `Edit ${fact.label.toLowerCase()}`;
            return (
              <div key={fact.id} className="totum-ob-fact">
                <CheckIcon />
                <div className="totum-ob-fact-content">
                  <div className="totum-ob-fact-label">{fact.label}</div>
                  {isEditing ? (
                    <div className="totum-ob-fact-edit">
                      <input
                        type="text"
                        className="totum-ob-fact-input"
                        aria-label={editLabel}
                        value={editValue}
                        onChange={(event) => setEditValue(event.target.value)}
                        onKeyDown={(event) => handleEditKeyDown(event, fact.id)}
                      />
                      <div className="totum-ob-fact-actions">
                        <button
                          type="button"
                          className="totum-ob-fact-save"
                          onClick={() => commitEdit(fact.id)}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="totum-ob-fact-cancel"
                          onClick={cancelEdit}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="totum-ob-fact-value">{fact.value}</div>
                  )}
                </div>
                {!isEditing && (
                  <button
                    type="button"
                    className="totum-ob-edit-btn"
                    aria-label={editLabel}
                    onClick={() => startEdit(fact)}
                  >
                    <PencilIcon />
                  </button>
                )}
              </div>
            );
          })}

          {upcomingText !== undefined && upcomingText !== "" && (
            <div className="totum-ob-upcoming">{upcomingText}</div>
          )}
        </div>

        <div className="totum-ob-aside-footer">
          <div className="totum-ob-privacy">
            Stored encrypted on this laptop. Only notes that matter for a request are shared with
            the model.
          </div>
          <button
            type="button"
            className="totum-ob-save-btn"
            disabled={facts.length === 0 || saving}
            onClick={() => onSaveFacts(facts)}
          >
            {saving ? "Saving…" : "Save what you know"}
          </button>
        </div>
      </aside>
    </div>
  );
}
