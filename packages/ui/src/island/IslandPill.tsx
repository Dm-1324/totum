import type { CSSProperties, ReactNode } from "react";
import { Eyes, type EyeMood } from "./Eyes.js";
import { useReducedMotion } from "./useReducedMotion.js";
import "./island.css";

export interface PillSize {
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

/** Exact pill sizes from docs/design/island/README.md and Live.dc.html. */
export const PILL_SIZES = {
  rest: { width: 124, height: 34, radius: 17 },
  listen: { width: 172, height: 34, radius: 17 },
  think: { width: 124, height: 34, radius: 17 },
  approved: { width: 124, height: 34, radius: 17 },
  speak: { width: 160, height: 34, radius: 17 },
  act: { width: 320, height: 34, radius: 17 },
  done: { width: 320, height: 34, radius: 17 },
  muted: { width: 132, height: 34, radius: 17 },
  ask: { width: 360, height: 168, radius: 26 },
  open: { width: 600, height: 276, radius: 28 },
} as const satisfies Record<string, PillSize>;

export type IslandState = keyof typeof PILL_SIZES;

export const COMPACT_ISLAND_STATES = [
  "rest",
  "listen",
  "think",
  "act",
  "done",
  "speak",
  "muted",
  "approved",
] as const;

export type CompactIslandState = (typeof COMPACT_ISLAND_STATES)[number];

export const ISLAND_TOP_MARGIN = 10;
export const ISLAND_SIZE_TRANSITION_MS = 280;

const LISTEN_BARS = [
  { height: 10, delay: "0s" },
  { height: 16, delay: "0.15s" },
  { height: 18, delay: "0.3s" },
  { height: 12, delay: "0.45s" },
  { height: 8, delay: "0.6s" },
] as const;

const SPEAK_BARS = [
  { height: 8, delay: "0s" },
  { height: 14, delay: "0.2s" },
  { height: 10, delay: "0.4s" },
] as const;

const DEFAULT_ARIA_LABELS: Record<CompactIslandState, string> = {
  rest: "Open Totum",
  listen: "Totum is listening",
  think: "Totum is thinking",
  act: "Totum is working",
  done: "Totum finished; click to open",
  speak: "Totum is speaking",
  muted: "Totum is muted; click to open",
  approved: "Approved",
};

export type PillRing = "none" | "teal" | "teal-soft";

export interface IslandPillProps {
  state: IslandState;
  /** A question was set aside: amber eyes until it's answered. */
  needsYou?: boolean | undefined;
  /** The `done` result is a failure or refusal: neutral eyes, not the happy arcs. */
  failed?: boolean | undefined;
  /** Explicit width override (`"auto"` sizes to fit content, e.g. live voice transcripts). */
  width?: number | "auto" | undefined;
  /** Height override (for expanded views or taller voice pills). */
  height?: number | undefined;
  /** Border radius override in pixels. */
  radius?: number | undefined;
  /** Subtle outer ring highlight. Use teal only when the mic is open. */
  ring?: PillRing | undefined;
  /** The microphone really is open, whatever this state is showing: a small steady teal dot. */
  micOpen?: boolean | undefined;
  /** Extra CSS class on the pill shell. */
  className?: string | undefined;
  /** Current step text shown in `act` state. */
  stepText?: string | undefined;
  /** Optional compact step counter shown in `act` state, e.g. "2/4". */
  stepProgress?: string | undefined;
  /** One-line result shown in `done` state. */
  resultText?: string | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  /** Called when the compact pill is clicked. */
  onClick?: (() => void) | undefined;
  /** Accessible label for the compact pill button. */
  ariaLabel?: string | undefined;
  /** Content rendered inside the pill when `state` is `"ask"` or `"open"`, or when `customCompact` is set. */
  children?: ReactNode;
  /** When true, renders `children` directly inside the pill shell (used by voice island variants). */
  customCompact?: boolean | undefined;
}

function isCompactState(state: IslandState): state is CompactIslandState {
  return state !== "ask" && state !== "open";
}

function MicOffIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#8A8F98"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Microphone off"
    >
      <path d="M9 9v3a3 3 0 0 0 5.1 2.1" />
      <path d="M15 9.3V5a3 3 0 0 0-5.9-.8" />
      <path d="M19 11a7 7 0 0 1-1 3.6" />
      <path d="M5 11a7 7 0 0 0 11 5.7" />
      <path d="M12 18v3" />
      <path d="M3 3l18 18" />
    </svg>
  );
}

/**
 * The Totum island pill. Animates width, height and border-radius across every
 * state in 280 ms using cubic-bezier(0.2, 0.8, 0.2, 1).
 */
export function IslandPill({
  state,
  needsYou = false,
  failed = false,
  width,
  height,
  radius,
  ring = "none",
  micOpen = false,
  className,
  stepText,
  stepProgress,
  resultText,
  lookX = 0,
  lookY = 0,
  reducedMotion,
  onClick,
  ariaLabel,
  children,
  customCompact = false,
}: IslandPillProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const size = PILL_SIZES[state];
  const compact = isCompactState(state);
  const lineText = state === "act" ? stepText : state === "done" ? resultText : undefined;

  const resolvedWidth = width === undefined ? `${size.width}px` : width === "auto" ? "auto" : `${width}px`;
  const resolvedHeight =
    height !== undefined && (state === "ask" || state === "open" || customCompact) ? height : size.height;
  const resolvedRadius = radius ?? size.radius;

  const pillStyle: CSSProperties = {
    width: resolvedWidth,
    borderRadius: `${resolvedRadius}px`,
    height: `${resolvedHeight}px`,
  };

  const ringClass =
    ring === "teal" ? "totum-pill-ring-teal" : ring === "teal-soft" ? "totum-pill-ring-teal-soft" : "";
  const pillClass = ["totum-pill", compact ? "" : "totum-pill-expanded", ringClass, className ?? ""]
    .filter(Boolean)
    .join(" ");
  const enterClass = isReducedMotion ? "" : "totum-pill-in";
  const barClass = ["totum-pill-bar", isReducedMotion ? "" : "totum-wave"].filter(Boolean).join(" ");

  return (
    <div
      className={pillClass}
      data-testid="totum-pill"
      data-state={state}
      data-ring={ring}
      data-reduced-motion={isReducedMotion ? "true" : "false"}
      style={pillStyle}
    >
      {micOpen && <span className="totum-pill-mic" data-testid="totum-mic-dot" role="img" aria-label="The microphone is on" />}
      {customCompact ? (
        onClick ? (
          <button
            type="button"
            className="totum-pill-row totum-pill-row-custom"
            onClick={onClick}
            aria-label={ariaLabel ?? (compact ? DEFAULT_ARIA_LABELS[state] : undefined)}
          >
            {children}
          </button>
        ) : (
          <div className="totum-pill-row totum-pill-row-custom" aria-label={ariaLabel}>
            {children}
          </div>
        )
      ) : compact ? (
        <button
          type="button"
          className="totum-pill-row"
          onClick={onClick}
          aria-label={
            needsYou
              ? "Totum needs you; click to open"
              : (ariaLabel ?? (state === "done" && failed ? "Not done; click to open" : DEFAULT_ARIA_LABELS[state]))
          }
        >
          <Eyes
            mood={needsYou ? "ask" : state === "done" && failed ? "rest" : (state as EyeMood)}
            scale={1}
            bg="transparent"
            lookX={lookX}
            lookY={lookY}
            reducedMotion={isReducedMotion}
          />
          {state === "listen" && (
            <div
              className={["totum-pill-bars", enterClass].filter(Boolean).join(" ")}
              data-testid="totum-listen-bars"
              aria-hidden="true"
            >
              {LISTEN_BARS.map((bar, index) => (
                <div
                  key={index}
                  className={barClass}
                  style={{
                    height: `${bar.height}px`,
                    backgroundColor: "#7CF2D5",
                    animationDelay: isReducedMotion ? undefined : bar.delay,
                  }}
                />
              ))}
            </div>
          )}
          {state === "speak" && (
            <div
              className={["totum-pill-bars", enterClass].filter(Boolean).join(" ")}
              data-testid="totum-speak-bars"
              aria-hidden="true"
            >
              {SPEAK_BARS.map((bar, index) => (
                <div
                  key={index}
                  className={barClass}
                  style={{
                    height: `${bar.height}px`,
                    backgroundColor: "#FFFFFF",
                    animationDelay: isReducedMotion ? undefined : bar.delay,
                  }}
                />
              ))}
            </div>
          )}
          {state === "muted" && <MicOffIcon />}
          {lineText !== undefined && lineText !== "" && (
            <span className={["totum-pill-line", enterClass].filter(Boolean).join(" ")}>
              {lineText}
            </span>
          )}
          {state === "act" && stepProgress !== undefined && stepProgress !== "" && (
            <span className="totum-pill-progress">{stepProgress}</span>
          )}
        </button>
      ) : (
        <div className={enterClass}>{children}</div>
      )}
    </div>
  );
}
