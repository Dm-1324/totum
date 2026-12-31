import type { PermissionDecision, UiPermissionAsk } from "@totum/shared";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { lifetimeLabel, scopeLabel, tierLabel } from "../format.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import { visibleText } from "../visible.js";
import "./chat.css";

const UNTRUSTED_NOTE = "This step was suggested by content Totum read, not by you.";
const HIDDEN_NOTE = "This text has hidden characters, shown as [U+…].";
const APPROVAL_HINT = "Enter and Esc both reject. Only a click on Approve runs it.";
const GRANT_HINT = "Enter and Esc don't allow. Only a click allows.";

export interface ChatApprovalProps {
  /** Main's id for this question. A new id resets focus, scroll, and click state. */
  askId: string;
  /** Exactly what host asked. */
  ask: UiPermissionAsk["ask"];
  /** Optional plain heading override (defaults to "Run/Allow <capability>?"). */
  title?: string | undefined;
  /** Why the last answer didn't go through. */
  error?: string | undefined;
  /** True while an answer is being sent. */
  disabled?: boolean | undefined;
  reducedMotion?: boolean | undefined;
  onDecide: (askId: string, decision: PermissionDecision) => void;
}

/**
 * Inline approval card inside the chat thread, enforcing the island's rules:
 * Reject is focused; Enter and Esc both reject; only a real mouse/touch/pen
 * click approves or allows; one answer per question; hidden chars shown.
 */
export function ChatApproval(props: ChatApprovalProps) {
  return <InlineQuestion key={props.askId} {...props} />;
}

function InlineQuestion({
  askId,
  ask,
  title,
  error,
  disabled = false,
  reducedMotion,
  onDecide,
}: ChatApprovalProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const refuseRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLPreElement>(null);
  const answered = useRef(false);
  /** The button a primary pointer went down on. */
  const pressed = useRef<EventTarget | null>(null);
  const [readAll, setReadAll] = useState(true);
  const [needsScroll, setNeedsScroll] = useState(false);

  const titleId = useId();
  const bodyId = useId();

  const heading = visibleText(
    title ?? `${ask.kind === "approval" ? "Run" : "Allow"} ${ask.capability}?`,
  );
  const detail = visibleText(ask.kind === "approval" ? ask.action : ask.summary);
  const scope = visibleText(scopeLabel(ask.scope));

  const decide = useCallback(
    (decision: PermissionDecision) => {
      if (answered.current || disabled) return;
      answered.current = true;
      onDecide(askId, decision);
    },
    [askId, disabled, onDecide],
  );

  useEffect(() => {
    refuseRef.current?.focus();
  }, []);

  const wasDisabled = useRef(disabled);
  useEffect(() => {
    if (!disabled && (wasDisabled.current || error)) {
      answered.current = false;
      refuseRef.current?.focus();
    }
    wasDisabled.current = disabled;
  }, [disabled, error]);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => {
      if (box.scrollHeight > box.clientHeight + 1) {
        setNeedsScroll(true);
        setReadAll(box.scrollTop + box.clientHeight >= box.scrollHeight - 2);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  function onScroll() {
    const box = boxRef.current;
    if (box && box.scrollTop + box.clientHeight >= box.scrollHeight - 2) setReadAll(true);
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === " ") {
        if (event.target !== refuseRef.current) event.preventDefault();
        return;
      }
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      if (!event.repeat) decide({ decision: "deny" });
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === " " && event.target !== refuseRef.current) event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keyup", onKeyUp, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
    };
  }, [decide]);

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    pressed.current =
      event.button === 0 && (event.pointerType as string) !== "" ? event.currentTarget : null;
  }

  function onAllow(event: MouseEvent<HTMLButtonElement>, decision: PermissionDecision) {
    const real = event.detail > 0 && pressed.current === event.currentTarget;
    pressed.current = null;
    if (real) decide(decision);
  }

  return (
    <div
      className="totum-chat-approval"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-testid="totum-chat-approval"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <div className="totum-chat-approval-head">
        <span className="totum-chat-approval-dot" aria-hidden="true" />
        <h3 id={titleId} className="totum-chat-approval-title">
          {heading.text}
        </h3>
      </div>

      <div id={bodyId}>
        {ask.shapedByUntrusted && (
          <p className="totum-chat-approval-warning" role="note">
            {UNTRUSTED_NOTE}
          </p>
        )}

        <div className="totum-chat-approval-box">
          <pre
            ref={boxRef}
            className="totum-chat-approval-action"
            aria-label={ask.kind === "approval" ? "Action" : "What it does"}
            onScroll={onScroll}
          >
            {detail.text}
          </pre>
          <div className="totum-chat-approval-scope" aria-label="Scope">
            {scope.text}
          </div>
        </div>

        {(heading.hidden || detail.hidden || scope.hidden) && (
          <p className="totum-chat-approval-cue">{HIDDEN_NOTE}</p>
        )}
        {needsScroll && (
          <p className="totum-chat-approval-cue">
            {detail.text.split("\n").length} lines.{" "}
            {readAll ? "You've reached the end." : "Scroll to the end first."}
          </p>
        )}
      </div>

      <div className="totum-chat-approval-meta">
        <span className="totum-chat-approval-tier" data-testid="totum-chat-approval-tier">
          {tierLabel(ask.tier, ask.capability)}
        </span>
        <span className="totum-chat-approval-note">
          {ask.shapedByUntrusted ? "Will be logged" : "Asked by you · will be logged"}
        </span>
      </div>

      {error !== undefined && error !== "" && (
        <p className="totum-chat-approval-error" role="alert">
          {error}
        </p>
      )}

      <div className="totum-chat-approval-actions">
        <button
          ref={refuseRef}
          type="button"
          className="totum-chat-approval-reject"
          onClick={() => decide({ decision: "deny" })}
          disabled={disabled}
        >
          {ask.kind === "approval" ? "Reject" : "Don't allow"}
        </button>
        {ask.kind === "approval" ? (
          <button
            type="button"
            className="totum-chat-approval-approve"
            onPointerDown={onPointerDown}
            onClick={(event) => onAllow(event, { decision: "approve" })}
            disabled={disabled || !readAll}
          >
            Approve
          </button>
        ) : (
          ask.lifetimes.map((lifetime) => (
            <button
              key={lifetime}
              type="button"
              className="totum-chat-approval-approve"
              onPointerDown={onPointerDown}
              onClick={(event) => onAllow(event, { decision: "allow", lifetime })}
              disabled={disabled || !readAll}
            >
              {lifetime === "always"
                ? "Always allow"
                : `Allow (${lifetimeLabel(lifetime).toLowerCase()})`}
            </button>
          ))
        )}
      </div>

      <div className="totum-chat-approval-hint">
        {ask.kind === "approval" ? APPROVAL_HINT : GRANT_HINT}
      </div>
    </div>
  );
}
