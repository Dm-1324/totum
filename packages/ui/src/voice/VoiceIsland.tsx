import { Eyes, type EyeMood } from "../island/Eyes.js";
import { IslandPill, type IslandState, type PillRing } from "../island/IslandPill.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import "../island/island.css";
import "./voice.css";

export const VOICE_ISLAND_STATES = [
  "woken",
  "push-to-talk",
  "speaking",
  "followup",
  "dictation",
  "muted",
] as const;

/** `opening`: the key is down, the microphone isn't open yet. No teal. */
export type VoiceIslandState = (typeof VOICE_ISLAND_STATES)[number] | "opening";

const WOKEN_BAR_DELAYS = ["0s", "0.15s", "0.3s", "0.45s"] as const;
const SPEAKING_BAR_DELAYS = ["0s", "0.2s", "0.4s"] as const;

const VOICE_PILL_HEIGHT = 56;
const VOICE_PILL_RADIUS = 28;
const MUTED_PILL_HEIGHT = 46;
const MUTED_PILL_RADIUS = 23;

export interface VoiceIslandProps {
  state: VoiceIslandState;
  /** Live speech-to-text transcript shown in `woken` (and optionally `push-to-talk` / `followup`). */
  transcript?: string | undefined;
  /** Text Totum is currently speaking aloud in `speaking` state. */
  spokenText?: string | undefined;
  /** Whether the user can barge in by speaking during `speaking` state. Defaults to true. */
  canInterrupt?: boolean | undefined;
  /** Remaining seconds in `followup` conversation window. */
  secondsLeft?: number | undefined;
  /** Total seconds of the `followup` conversation window. Defaults to 8. */
  totalSeconds?: number | undefined;
  /** Active target app name shown in `dictation` state (e.g. "Notepad"). */
  targetApp?: string | undefined;
  /** Hotkey displayed in the `push-to-talk` hint. Defaults to "Right Ctrl". */
  pushToTalkKey?: string | undefined;
  /** Hotkey displayed in the `muted` hint. Defaults to "Ctrl + Alt + Shift + M". */
  muteKey?: string | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  onClick?: (() => void) | undefined;
  ariaLabel?: string | undefined;
}

/** True when the microphone is open; teal is shown on the island only in these states. */
export function isVoiceMicOpen(state: VoiceIslandState): boolean {
  return state === "woken" || state === "push-to-talk" || state === "followup" || state === "dictation";
}

function clampCountdown(secondsLeft: number, totalSeconds: number): {
  left: number;
  total: number;
  percent: number;
} {
  const total = Number.isFinite(totalSeconds) && totalSeconds > 0 ? totalSeconds : 0;
  const rawLeft = Number.isFinite(secondsLeft) ? secondsLeft : 0;
  const left = total > 0 ? Math.max(0, Math.min(total, rawLeft)) : 0;
  const percent = total > 0 ? Math.round((left / total) * 1000) / 10 : 0;
  return { left, total, percent };
}

function pillStateFor(state: VoiceIslandState): IslandState {
  if (state === "speaking") return "speak";
  if (state === "muted") return "muted";
  if (state === "opening") return "rest";
  return "listen";
}

function eyeMoodFor(state: VoiceIslandState): EyeMood {
  if (state === "speaking") return "speak";
  if (state === "muted") return "muted";
  if (state === "opening") return "rest";
  return "listen";
}

function ringFor(state: VoiceIslandState): PillRing {
  if (state === "woken" || state === "push-to-talk") return "teal";
  if (state === "followup") return "teal-soft";
  return "none";
}

function defaultAriaLabel(state: VoiceIslandState, targetApp?: string): string {
  switch (state) {
    case "opening":
      return "Opening the microphone";
    case "woken":
      return "Totum is listening";
    case "push-to-talk":
      return "Listening while you hold push to talk";
    case "speaking":
      return "Totum is speaking";
    case "followup":
      return "Still listening for follow-up";
    case "dictation":
      return targetApp ? `Dictating into ${targetApp}` : "Dictation active";
    case "muted":
      return "Totum is muted";
  }
}

function VoiceMicOffIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#8A8F98"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="img"
      aria-label="Microphone off"
    >
      <path d="M3 3l18 18" />
      <path d="M9 9v3a3 3 0 0 0 5.1 2.1" />
      <path d="M15 9.3V6a3 3 0 0 0-5.7-1.3" />
      <path d="M19 11a7 7 0 0 1-1.2 3.9M5 11a7 7 0 0 0 10.6 6" />
      <path d="M12 18v3" />
    </svg>
  );
}

/**
 * Voice states of the Totum island (docs/design/voice/Voice.dc.html).
 * Reuses Eyes, IslandPill and useReducedMotion; teal appears only when the mic is open.
 */
export function VoiceIsland({
  state,
  transcript,
  spokenText,
  canInterrupt = true,
  secondsLeft = 5,
  totalSeconds = 8,
  targetApp,
  pushToTalkKey = "Right Ctrl",
  muteKey = "Ctrl + Alt + Shift + M",
  lookX = 0,
  lookY = 0,
  reducedMotion,
  onClick,
  ariaLabel,
}: VoiceIslandProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const micOpen = isVoiceMicOpen(state);
  const isMuted = state === "muted";
  const barAnimClass = isReducedMotion ? "" : "totum-wave";
  const countdown = clampCountdown(secondsLeft, totalSeconds);
  const roundedLeft = Math.ceil(countdown.left);
  const countdownLabel = `About ${roundedLeft} ${roundedLeft === 1 ? "second" : "seconds"} left`;

  const trimmedTranscript = transcript?.trim() ?? "";

  return (
    <div
      className="totum-voice-wrap"
      data-testid="totum-voice-island"
      data-voice-state={state}
      data-mic-open={micOpen ? "true" : "false"}
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <IslandPill
        state={pillStateFor(state)}
        customCompact
        width="auto"
        height={isMuted ? MUTED_PILL_HEIGHT : VOICE_PILL_HEIGHT}
        radius={isMuted ? MUTED_PILL_RADIUS : VOICE_PILL_RADIUS}
        ring={ringFor(state)}
        className={["totum-voice-pill", isMuted ? "totum-voice-pill-muted" : ""].filter(Boolean).join(" ")}
        reducedMotion={isReducedMotion}
        onClick={onClick}
        ariaLabel={ariaLabel ?? defaultAriaLabel(state, targetApp)}
      >
        <Eyes
          mood={eyeMoodFor(state)}
          scale={0.8}
          bg="transparent"
          lookX={lookX}
          lookY={lookY}
          reducedMotion={isReducedMotion}
        />

        {state === "woken" && (
          <>
            <div className="totum-voice-bars" data-testid="totum-voice-listen-bars" aria-hidden="true">
              {WOKEN_BAR_DELAYS.map((delay, idx) => (
                <div
                  key={idx}
                  className={["totum-voice-bar", "totum-voice-bar-teal", barAnimClass].filter(Boolean).join(" ")}
                  style={{ animationDelay: isReducedMotion ? undefined : delay }}
                />
              ))}
            </div>
            <div className="totum-voice-text" data-testid="totum-voice-transcript">
              {transcript ?? ""}
              <span className="totum-voice-cursor" aria-hidden="true">
                |
              </span>
            </div>
          </>
        )}

        {state === "opening" && <div className="totum-voice-text totum-voice-text-soft">Opening the microphone…</div>}

        {state === "push-to-talk" && (
          <div className="totum-voice-text">
            {trimmedTranscript !== "" ? transcript : "Listening while you hold"}
          </div>
        )}

        {state === "speaking" && (
          <>
            <div className="totum-voice-bars" data-testid="totum-voice-speak-bars" aria-hidden="true">
              {SPEAKING_BAR_DELAYS.map((delay, idx) => (
                <div
                  key={idx}
                  className={["totum-voice-bar", "totum-voice-bar-white", barAnimClass].filter(Boolean).join(" ")}
                  style={{ animationDelay: isReducedMotion ? undefined : delay }}
                />
              ))}
            </div>
            {spokenText !== undefined && spokenText !== "" && (
              <div className="totum-voice-text totum-voice-text-soft">{spokenText}</div>
            )}
          </>
        )}

        {state === "followup" && (
          <>
            <div className="totum-voice-text totum-voice-text-soft">
              {trimmedTranscript !== "" ? transcript : "Still listening"}
            </div>
            <div
              className="totum-voice-countdown"
              role="progressbar"
              aria-label={countdownLabel}
              aria-valuemin={0}
              aria-valuemax={countdown.total}
              aria-valuenow={countdown.left}
            >
              <div
                className="totum-voice-countdown-fill"
                data-testid="totum-voice-countdown-fill"
                style={{ width: `${countdown.percent}%` }}
              />
            </div>
          </>
        )}

        {state === "dictation" && (
          <>
            <div className="totum-voice-text">
              {targetApp ? `Typing into ${targetApp}` : "Typing at cursor"}
            </div>
            <div className="totum-voice-badge">Dictation</div>
          </>
        )}

        {state === "muted" && <VoiceMicOffIcon />}
      </IslandPill>

      {(state === "push-to-talk" || state === "opening") && (
        <div className="totum-voice-hint-chip">
          Hold <span className="totum-voice-hint-key">{pushToTalkKey}</span>
        </div>
      )}

      {state === "speaking" && canInterrupt && (
        <div className="totum-voice-hint">Talk over it to interrupt</div>
      )}

      {state === "followup" && (
        <div className="totum-voice-hint">{'Say "bas" or "that\'s all" to end'}</div>
      )}

      {state === "dictation" && (
        <div className="totum-voice-hint">Let go to type. Nothing is sent.</div>
      )}

      {state === "muted" && (
        <div className="totum-voice-hint">{`${muteKey} to unmute`}</div>
      )}
    </div>
  );
}
