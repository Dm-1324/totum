import type { Scope, Tier } from "@totum/shared";
import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { scopeLabel, tierLabel } from "../format.js";
import { Eyes } from "./Eyes.js";
import { useReducedMotion } from "./useReducedMotion.js";
import "./island.css";

const UNTRUSTED_NOTE = "This step was suggested by content Totum read, not by you.";
const DEFAULT_META_NOTE = "Asked by you · will be logged";
const SAFETY_HINT = "Enter and Esc both reject. Only a click on Approve runs it.";

export interface IslandApprovalProps {
  title: string;
  subtitle?: string | undefined;
  /** Exact action text to show verbatim (never truncated or rendered as HTML). */
  action: string;
  /** Exact scope text or structured Scope from @totum/shared. */
  scope: string | Scope;
  /** Capability risk tier (0-3) or pre-formatted tier label. */
  tier: Tier | string;
  /** Optional override for the tier badge text (e.g. "Tier 2 · can't be undone"). */
  tierText?: string | undefined;
  /** Show the untrusted-content warning note when the step came from outside content. */
  shapedByUntrusted?: boolean | undefined;
  /** Secondary note beside the tier badge. */
  metaNote?: string | undefined;
  /** Optional error text shown if answering failed. */
  error?: string | undefined;
  /** Disable actions while a decision is being sent. */
  disabled?: boolean | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  /** Set true when rendered inside IslandPill so the pill supplies the outer shell. */
  embedded?: boolean | undefined;
  onApprove: () => void;
  onReject: () => void;
}

/**
 * Pure approval view for the island (props in, callbacks out; no IPC).
 * Reject receives focus on mount; Enter and Escape call `onReject`;
 * only an explicit click on Approve calls `onApprove`.
 */
export function IslandApproval({
  title,
  subtitle,
  action,
  scope,
  tier,
  tierText,
  shapedByUntrusted = false,
  metaNote = DEFAULT_META_NOTE,
  error,
  disabled = false,
  lookX = 0,
  lookY = 0,
  reducedMotion,
  embedded = false,
  onApprove,
  onReject,
}: IslandApprovalProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const rejectRef = useRef<HTMLButtonElement>(null);
  const onRejectRef = useRef(onReject);
  const disabledRef = useRef(disabled);
  onRejectRef.current = onReject;
  disabledRef.current = disabled;

  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    rejectRef.current?.focus();
  }, []);

  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || disabledRef.current) return;
      if (event.key === "Escape" || event.key === "Enter") {
        event.preventDefault();
        onRejectRef.current();
      }
    };
    window.addEventListener("keydown", onWindowKeyDown);
    return () => window.removeEventListener("keydown", onWindowKeyDown);
  }, []);

  function triggerReject() {
    if (disabled) return;
    onReject();
  }

  function triggerApprove() {
    if (disabled) return;
    onApprove();
  }

  function handleDialogKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    if (event.key === "Escape" || event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      onReject();
    }
  }

  function blockKeyboardApprove(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === " " || event.key === "Spacebar" || event.key === "Enter") {
      event.preventDefault();
    }
  }

  const formattedScope = typeof scope === "string" ? scope : scopeLabel(scope);
  const formattedTier = tierText ?? (typeof tier === "string" ? tier : tierLabel(tier));

  return (
    <div
      className={["totum-approval", embedded ? "totum-approval-embedded" : ""].filter(Boolean).join(" ")}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-reduced-motion={isReducedMotion ? "true" : "false"}
      onKeyDown={handleDialogKeyDown}
    >
      <div className="totum-approval-head">
        <Eyes
          mood="ask"
          scale={1}
          bg="transparent"
          lookX={lookX}
          lookY={lookY}
          reducedMotion={isReducedMotion}
        />
        <div className="totum-approval-titles">
          <h2 id={titleId} className="totum-approval-title">
            {title}
          </h2>
          {subtitle !== undefined && subtitle !== "" && (
            <div className="totum-approval-subtitle">{subtitle}</div>
          )}
        </div>
      </div>

      <div id={bodyId}>
        {shapedByUntrusted && (
          <p className="totum-approval-warning" role="note">
            {UNTRUSTED_NOTE}
          </p>
        )}
        <div className="totum-approval-box">
          <pre className="totum-approval-action" aria-label="Action">
            {action}
          </pre>
          <div className="totum-approval-scope" aria-label="Scope">
            {formattedScope}
          </div>
        </div>
      </div>

      <div className="totum-approval-meta">
        <span className="totum-approval-tier" data-testid="totum-approval-tier">
          {formattedTier}
        </span>
        {metaNote !== "" && <span className="totum-approval-note">{metaNote}</span>}
      </div>

      {error !== undefined && error !== "" && (
        <p className="totum-approval-error" role="alert">
          {error}
        </p>
      )}

      <div className="totum-approval-actions">
        <button
          ref={rejectRef}
          type="button"
          className="totum-approval-reject"
          onClick={triggerReject}
          disabled={disabled}
          autoFocus
        >
          Reject
        </button>
        <button
          type="button"
          className="totum-approval-approve"
          onClick={triggerApprove}
          onKeyDown={blockKeyboardApprove}
          onKeyUp={blockKeyboardApprove}
          disabled={disabled}
        >
          Approve
        </button>
      </div>

      <div className="totum-approval-hint">{SAFETY_HINT}</div>
    </div>
  );
}
