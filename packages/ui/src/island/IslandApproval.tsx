import { askWords, type PermissionDecision, type ReplyLanguage, type UiPermissionAsk, usesWords } from "@totum/shared";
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
import { scopeLabel } from "../format.js";
import { visibleText } from "../visible.js";
import { APPROVAL_WORDS } from "./approval-words.js";
import { Eyes } from "./Eyes.js";
import { useReducedMotion } from "./useReducedMotion.js";
import "./island.css";

/** Rounding and font metrics can leave a few px over; a hidden line is ~19 px. */
const OVERFLOW_SLACK_PX = 4;

const atEnd = (box: HTMLElement) => box.scrollHeight - box.clientHeight - box.scrollTop < OVERFLOW_SLACK_PX;

export interface IslandApprovalProps {
  /** Main's id for this question. A new id is a new dialog: nothing carries over. */
  askId: string;
  /** Exactly what host asked. */
  ask: UiPermissionAsk["ask"];
  /** The user's language, for the fixed words. Default English. */
  language?: ReplyLanguage | undefined;
  /** Where the outside content that shaped this step came from. */
  shapedBy?: readonly string[] | undefined;
  /** Why the last answer didn't go through. */
  error?: string | undefined;
  /** True while an answer is being sent. */
  disabled?: boolean | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  /** Set true when rendered inside IslandPill so the pill supplies the outer shell. */
  embedded?: boolean | undefined;
  onDecide: (askId: string, decision: PermissionDecision) => void;
}

/**
 * One permission question in the island (props in, callbacks out; no IPC).
 * The refusing button has focus; Enter and Escape refuse; only a real mouse,
 * touch or pen click can allow or approve. One answer per question.
 */
export function IslandApproval(props: IslandApprovalProps) {
  // Keyed, so a replacement question can't inherit focus, scroll or a half-made click.
  return <Question key={props.askId} {...props} />;
}

function Question({
  askId,
  ask,
  language = "english",
  shapedBy = [],
  error,
  disabled = false,
  lookX = 0,
  lookY = 0,
  reducedMotion,
  embedded = false,
  onDecide,
}: IslandApprovalProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const refuseRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLPreElement>(null);
  const answered = useRef(false);
  /** The button a primary pointer went down on. */
  const pressed = useRef<EventTarget | null>(null);
  /** False while part of the action has never been on screen. */
  const [readAll, setReadAll] = useState(true);
  const [needsScroll, setNeedsScroll] = useState(false);

  const titleId = useId();
  const bodyId = useId();

  const words = APPROVAL_WORDS[language];
  const target = ask.target ? visibleText(ask.target) : undefined;
  const plain = askWords(ask.capability, target?.text, language, ask.kind);
  const title = plain?.title ?? (ask.kind === "approval" ? words.run : words.allow)(ask.capability);
  // A grant shows what it acts on, or in short what it does; the model's description
  // only for a capability nobody wrote words for.
  const detail = ask.kind === "approval" ? visibleText(ask.action) : (target ?? visibleText(plain?.about ?? ask.summary));
  // An approval's exact action says it all, unless it grants more than that one step.
  const about =
    ask.kind === "approval" ? ask.grantsSession && plain?.about : target && (plain?.about ?? visibleText(ask.summary).text);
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

  // The answer didn't go through: the question is open again, refusal focused.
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
      const overflows = box.scrollHeight - box.clientHeight >= OVERFLOW_SLACK_PX;
      setNeedsScroll(overflows);
      setReadAll(!overflows || atEnd(box));
    };
    measure();
    // A late font changes the text's height without resizing the box. (jsdom has no document.fonts.)
    let gone = false;
    const fonts = (document as Partial<Pick<Document, "fonts">>).fonts;
    void fonts?.ready.then(() => {
      if (!gone) measure();
    });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(box);
    return () => {
      gone = true;
      observer?.disconnect();
    };
  }, []);

  function onScroll() {
    const box = boxRef.current;
    if (box && atEnd(box)) setReadAll(true);
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === " ") {
        // Space may press the refusing button, never an allowing one.
        if (event.target !== refuseRef.current) event.preventDefault();
        return;
      }
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      // A held key must not refuse the next question too.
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
    // Simulated (accessibility, automation) pointers have no pointer type.
    pressed.current = event.button === 0 && (event.pointerType as string) !== "" ? event.currentTarget : null;
  }

  /** Allowing needs a real click: pointer down and up on this button. */
  function onAllow(event: MouseEvent<HTMLButtonElement>, decision: PermissionDecision) {
    const real = event.detail > 0 && pressed.current === event.currentTarget;
    pressed.current = null;
    if (real) decide(decision);
  }

  return (
    <div
      className={["totum-approval", embedded ? "totum-approval-embedded" : ""].filter(Boolean).join(" ")}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <div className="totum-approval-head">
        <Eyes mood="ask" lookX={lookX} lookY={lookY} reducedMotion={isReducedMotion} />
        <h2 id={titleId} className="totum-approval-title">
          {title}
        </h2>
      </div>

      <div id={bodyId}>
        {ask.shapedByUntrusted && (
          <p className="totum-approval-warning" role="note">
            {usesWords(shapedBy, language)}
          </p>
        )}
        <div className="totum-approval-box">
          <pre
            ref={boxRef}
            className="totum-approval-action"
            aria-label={ask.kind === "approval" ? "Action" : target ? "Opens or uses" : "What it does"}
            onScroll={onScroll}
          >
            {detail.text}
          </pre>
          <div className="totum-approval-scope" aria-label="Scope">
            {scope.text}
          </div>
        </div>
        {about && <p className="totum-approval-cue">{about}</p>}
        {ask.kind === "approval" && ask.grantsSession && <p className="totum-approval-cue">{words.grantsSession}</p>}
        {(detail.hidden || scope.hidden || target?.hidden) && <p className="totum-approval-cue">{words.hidden}</p>}
        {needsScroll && (
          <p className="totum-approval-cue">
            {words.lines(detail.text.split("\n").length, readAll)}
          </p>
        )}
      </div>

      <div className="totum-approval-meta">
        <span className="totum-approval-tier" data-testid="totum-approval-tier">
          {words.tier(ask.tier, ask.capability)}
        </span>
        <span className="totum-approval-note">
          {ask.shapedByUntrusted ? words.logged : words.askedByYou}
        </span>
      </div>

      {error !== undefined && error !== "" && (
        <p className="totum-approval-error" role="alert">
          {error}
        </p>
      )}

      <div className="totum-approval-actions">
        <button
          ref={refuseRef}
          type="button"
          className="totum-approval-reject"
          onClick={() => decide({ decision: "deny" })}
          disabled={disabled}
        >
          {ask.kind === "approval" ? words.reject : words.refuse}
        </button>
        {ask.kind === "approval" ? (
          <button
            type="button"
            className="totum-approval-approve"
            onPointerDown={onPointerDown}
            onClick={(event) => onAllow(event, { decision: "approve" })}
            disabled={disabled || !readAll}
          >
            {words.approve}
          </button>
        ) : (
          ask.lifetimes.map((lifetime) => (
            <button
              key={lifetime}
              type="button"
              className="totum-approval-approve"
              onPointerDown={onPointerDown}
              onClick={(event) => onAllow(event, { decision: "allow", lifetime })}
              disabled={disabled || !readAll}
            >
              {words.allowFor(lifetime)}
            </button>
          ))
        )}
      </div>

      <div className="totum-approval-hint">{ask.kind === "approval" ? words.approveHint : words.hint}</div>
    </div>
  );
}
