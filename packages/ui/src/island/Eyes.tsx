import { useEffect, useState, type CSSProperties } from "react";
import { useReducedMotion } from "./useReducedMotion.js";
import "./island.css";

export const EYE_MOODS = [
  "rest",
  "listen",
  "think",
  "act",
  "ask",
  "approved",
  "speak",
  "done",
  "hello",
  "muted",
] as const;

export type EyeMood = (typeof EYE_MOODS)[number];

export interface EyeMoodSpec {
  readonly w: number;
  readonly h: number;
  readonly fill: string;
  readonly border: string;
  readonly borderBottom: string;
  readonly radius: string;
  readonly glow: string;
  readonly x: number;
  readonly y: number;
  readonly blinks: boolean;
  readonly thinks?: boolean;
}

/** Exact per-mood geometry from docs/design/island/Eyes.dc.html. */
export const EYE_MOOD_SPECS: Readonly<Record<EyeMood, EyeMoodSpec>> = {
  rest: {
    w: 14,
    h: 8,
    fill: "#E8E8EC",
    border: "none",
    borderBottom: "none",
    radius: "6px",
    glow: "none",
    x: 0,
    y: 2,
    blinks: true,
  },
  listen: {
    w: 14,
    h: 20,
    fill: "#7CF2D5",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "0 0 8px rgba(124,242,213,0.75)",
    x: 0,
    y: 0,
    blinks: true,
  },
  think: {
    w: 14,
    h: 18,
    fill: "#FFFFFF",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "none",
    x: 0,
    y: -2,
    blinks: false,
    thinks: true,
  },
  act: {
    w: 14,
    h: 18,
    fill: "#FFFFFF",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "none",
    x: 3,
    y: 0,
    blinks: true,
  },
  ask: {
    w: 15,
    h: 20,
    fill: "#FFC266",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "0 0 8px rgba(255,194,102,0.7)",
    x: 0,
    y: 0,
    blinks: false,
  },
  done: {
    w: 14,
    h: 9,
    fill: "transparent",
    border: "3px solid #FFFFFF",
    borderBottom: "none",
    radius: "10px 10px 0 0",
    glow: "none",
    x: 0,
    y: 2,
    blinks: false,
  },
  approved: {
    w: 14,
    h: 20,
    fill: "#4ADE80",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "0 0 10px rgba(74,222,128,0.8)",
    x: 0,
    y: 0,
    blinks: false,
  },
  speak: {
    w: 14,
    h: 18,
    fill: "#FFFFFF",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "0 0 6px rgba(255,255,255,0.35)",
    x: 0,
    y: 0,
    blinks: true,
  },
  hello: {
    w: 14,
    h: 20,
    fill: "#FFFFFF",
    border: "none",
    borderBottom: "none",
    radius: "7px",
    glow: "0 0 6px rgba(255,255,255,0.35)",
    x: 0,
    y: 0,
    blinks: true,
  },
  muted: {
    w: 14,
    h: 3,
    fill: "#8A8F98",
    border: "none",
    borderBottom: "none",
    radius: "2px",
    glow: "none",
    x: 0,
    y: 2,
    blinks: false,
  },
};

export const BLINK_MIN_MS = 4_000;
export const BLINK_MAX_MS = 6_000;
export const BLINK_DURATION_MS = 150;

const BASE_WIDTH = 60;
const BASE_HEIGHT = 28;
const BASE_RADIUS = 14;

function clamp(value: number | undefined, lo: number, hi: number): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.max(lo, Math.min(hi, n));
}

export interface EyesProps {
  mood: EyeMood;
  scale?: number | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  bg?: string | undefined;
  blink?: boolean | undefined;
  reducedMotion?: boolean | undefined;
}

/**
 * Totum's eyes: base 60x28 box, two eyes 12 px apart, scaled uniformly.
 * Random blink every 4-6 s (never in rhythm); `think` squeezes the eyes one
 * after the other (no spinner); respects `prefers-reduced-motion`.
 */
export function Eyes({
  mood,
  scale = 1,
  lookX = 0,
  lookY = 0,
  bg = "transparent",
  blink = true,
  reducedMotion,
}: EyesProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const spec = EYE_MOOD_SPECS[mood];
  const canBlink = blink && spec.blinks && !isReducedMotion;
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    if (!canBlink) {
      setBlinking(false);
      return;
    }

    let cancelled = false;
    let waitTimer: ReturnType<typeof setTimeout> | undefined;
    let blinkTimer: ReturnType<typeof setTimeout> | undefined;

    const scheduleNext = () => {
      const delay = BLINK_MIN_MS + Math.random() * (BLINK_MAX_MS - BLINK_MIN_MS);
      waitTimer = setTimeout(() => {
        if (cancelled) return;
        setBlinking(true);
        blinkTimer = setTimeout(() => {
          if (cancelled) return;
          setBlinking(false);
          scheduleNext();
        }, BLINK_DURATION_MS);
      }, delay);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (waitTimer !== undefined) clearTimeout(waitTimer);
      if (blinkTimer !== undefined) clearTimeout(blinkTimer);
    };
  }, [canBlink]);

  const safeScale = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const follows = mood !== "done" && mood !== "muted";
  const lx = follows ? clamp(lookX, -3, 3) : 0;
  const ly = follows ? clamp(lookY, -2, 3) : 0;
  const tx = spec.x + lx;
  const ty = spec.y + ly;

  const isThinking = Boolean(spec.thinks) && !isReducedMotion;
  const leftClass = [
    "totum-eye",
    isThinking ? "totum-think" : "",
    blinking ? "totum-eye-blink" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const rightClass = [
    "totum-eye",
    isThinking ? "totum-think totum-think-late" : "",
    blinking ? "totum-eye-blink" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const trackStyle: CSSProperties = {
    transform: `translate(${tx}px, ${ty}px)`,
  };

  const eyeStyle: CSSProperties = {
    width: `${spec.w}px`,
    height: `${spec.h}px`,
    backgroundColor: spec.fill,
    borderTop: spec.border,
    borderRight: spec.border,
    borderLeft: spec.border,
    borderBottom: spec.borderBottom,
    borderRadius: spec.radius,
    boxShadow: spec.glow,
  };

  return (
    <div
      className="totum-eyes-box"
      data-testid="totum-eyes"
      data-mood={mood}
      data-blinking={blinking ? "true" : "false"}
      data-thinking={isThinking ? "true" : "false"}
      data-reduced-motion={isReducedMotion ? "true" : "false"}
      aria-hidden="true"
      style={{
        width: `${BASE_WIDTH * safeScale}px`,
        height: `${BASE_HEIGHT * safeScale}px`,
        background: bg,
        borderRadius: `${BASE_RADIUS * safeScale}px`,
      }}
    >
      <div
        className="totum-eyes-stage"
        style={{
          transform: `scale(${safeScale})`,
        }}
      >
        <div className="totum-eye-track" style={trackStyle}>
          <div className={leftClass} data-eye="left" style={eyeStyle} />
        </div>
        <div className="totum-eye-track" style={trackStyle}>
          <div className={rightClass} data-eye="right" style={eyeStyle} />
        </div>
      </div>
    </div>
  );
}
