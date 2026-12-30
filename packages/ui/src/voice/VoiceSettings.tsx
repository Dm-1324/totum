import { useId, useRef, type KeyboardEvent } from "react";
import { useReducedMotion } from "../island/useReducedMotion.js";
import { SettingsNav, type SettingsNavId } from "../settings/SettingsNav.js";
import "../island/island.css";
import "../settings/settings.css";
import "./voice.css";

export const VOICE_LANGUAGES = [
  { id: "auto", label: "Auto" },
  { id: "en", label: "English only" },
  { id: "hi-hinglish", label: "Hindi / Hinglish" },
] as const;

export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]["id"];

export interface VoiceKeys {
  readonly holdToTalk: string;
  readonly holdToDictate: string;
  readonly muteEverything: string;
}

export const DEFAULT_VOICE_KEYS: VoiceKeys = {
  holdToTalk: "Right Ctrl",
  holdToDictate: "Right Ctrl + Right Shift",
  muteEverything: "Ctrl + Alt + Shift + M",
};

export interface VoiceOption {
  readonly id: string;
  readonly name: string;
  readonly description: string;
}

/** Waking and following up can pick up words not meant for Totum, and a free model may keep them. */
export const PAID_NOTE =
  "Off until Totum has a paid model provider: a free one may use what it overhears. Holding the talk key is always fine.";

export const RECORD_GOAL = 3;

export interface VoiceSettingsProps {
  heyTotumEnabled: boolean;
  onHeyTotumChange: (enabled: boolean) => void;
  customPhrase: string;
  onCustomPhraseChange: (phrase: string) => void;
  /** Number of custom-phrase recordings completed (0 to 3). */
  recordProgress: number;
  onRecordPhrase: () => void;
  recordingPhrase?: boolean | undefined;
  doubleClapEnabled: boolean;
  onDoubleClapChange: (enabled: boolean) => void;
  onTestDoubleClap: () => void;
  testingDoubleClap?: boolean | undefined;
  /** Read-only shortcut labels shown in the Keys card. */
  keys?: VoiceKeys | undefined;
  voices: readonly VoiceOption[];
  selectedVoiceId: string;
  onSelectVoice: (voiceId: string) => void;
  onPlaySample: (voiceId: string) => void;
  playingSampleId?: string | null | undefined;
  /** Speech speed multiplier (0.8 to 1.3). */
  speed: number;
  onSpeedChange: (speed: number) => void;
  /** Seconds Totum keeps listening after a reply (0 to 15). */
  followUpSeconds: number;
  onFollowUpSecondsChange: (seconds: number) => void;
  interruptOnSpeech: boolean;
  onInterruptOnSpeechChange: (enabled: boolean) => void;
  language: VoiceLanguage;
  onLanguageChange: (language: VoiceLanguage) => void;
  showNav?: boolean | undefined;
  onNavigate?: ((id: SettingsNavId) => void) | undefined;
  reducedMotion?: boolean | undefined;
}

export function clampRecordProgress(progress: number): number {
  if (!Number.isFinite(progress)) return 0;
  return Math.max(0, Math.min(RECORD_GOAL, Math.round(progress)));
}

export function recordButtonLabel(progress: number, recording = false): string {
  if (recording) return "Listening…";
  const count = clampRecordProgress(progress);
  if (count === 0) return "Record phrase";
  if (count === 1) return "Say it twice more";
  if (count === 2) return "Say it once more";
  return "Record again";
}

function formatSpeed(speed: number): string {
  const safe = Number.isFinite(speed) ? speed : 1;
  const tenths = Math.round(safe * 100);
  return tenths % 10 === 0 ? `${safe.toFixed(1)}x` : `${safe.toFixed(2)}x`;
}

/**
 * Voice settings page (docs/design/voice/VoiceSettings.dc.html).
 * Pure React component: props and callbacks only, no IPC.
 */
export function VoiceSettings({
  heyTotumEnabled,
  onHeyTotumChange,
  customPhrase,
  onCustomPhraseChange,
  recordProgress,
  onRecordPhrase,
  recordingPhrase = false,
  doubleClapEnabled,
  onDoubleClapChange,
  onTestDoubleClap,
  testingDoubleClap = false,
  keys = DEFAULT_VOICE_KEYS,
  voices,
  selectedVoiceId,
  onSelectVoice,
  onPlaySample,
  playingSampleId = null,
  speed,
  onSpeedChange,
  followUpSeconds,
  onFollowUpSecondsChange,
  interruptOnSpeech,
  onInterruptOnSpeechChange,
  language,
  onLanguageChange,
  showNav = true,
  onNavigate,
  reducedMotion,
}: VoiceSettingsProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const uid = useId();
  const wakeHeadingId = `${uid}-wake`;
  const phraseId = `${uid}-phrase`;
  const clapId = `${uid}-clap`;
  const keysHeadingId = `${uid}-keys`;
  const voiceHeadingId = `${uid}-voice`;
  const langHeadingId = `${uid}-lang`;

  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const clampedRecord = clampRecordProgress(recordProgress);

  const handleLanguageKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const count = VOICE_LANGUAGES.length;
    let nextIndex: number | undefined;

    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      nextIndex = (index + 1) % count;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      nextIndex = (index - 1 + count) % count;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = count - 1;
    } else if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      const current = VOICE_LANGUAGES[index];
      if (current) onLanguageChange(current.id);
      return;
    }

    if (nextIndex !== undefined) {
      event.preventDefault();
      const target = VOICE_LANGUAGES[nextIndex];
      if (target) {
        onLanguageChange(target.id);
        radioRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <div
      className="totum-settings-shell"
      data-testid="totum-voice-settings"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      {showNav && (
        <SettingsNav active="voice" onNavigate={onNavigate} reducedMotion={isReducedMotion} />
      )}

      <main className="totum-settings-main">
        <div className="totum-settings-col">
          <div>
            <h1 className="totum-settings-h1">Voice</h1>
            <p className="totum-settings-lead">
              {"Your voice stays on this laptop. The words go to Totum's model, like typing."}
            </p>
          </div>

          <section aria-labelledby={wakeHeadingId} className="totum-settings-card">
            <h2 id={wakeHeadingId} className="totum-settings-h2">
              Wake Totum
            </h2>
            <p className="totum-vs-label-sub">{PAID_NOTE}</p>

            <label className="totum-vs-toggle-row">
              <span>
                <span className="totum-vs-label-title">{'"Hey Totum"'}</span>
                <span className="totum-vs-label-sub">{"Say it any time the mic isn't muted"}</span>
              </span>
              <input
                type="checkbox"
                className="totum-vs-checkbox"
                checked={heyTotumEnabled}
                onChange={(event) => onHeyTotumChange(event.target.checked)}
              />
            </label>

            <div className="totum-settings-divider" />

            <div className="totum-vs-phrase-row">
              <div className="totum-vs-phrase-field">
                <label htmlFor={phraseId} className="totum-vs-label-title">
                  Your own phrase
                </label>
                <input
                  id={phraseId}
                  type="text"
                  className="totum-vs-input"
                  value={customPhrase}
                  onChange={(event) => onCustomPhraseChange(event.target.value)}
                />
              </div>

              <div className="totum-vs-record-controls">
                <div
                  className="totum-vs-dots"
                  role="img"
                  aria-label={`Recorded ${clampedRecord} of ${RECORD_GOAL} times`}
                  data-testid="totum-record-progress"
                  data-count={clampedRecord}
                >
                  {Array.from({ length: RECORD_GOAL }, (_, idx) => (
                    <div
                      key={idx}
                      className={[
                        "totum-vs-dot",
                        idx < clampedRecord ? "totum-vs-dot-filled" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      data-filled={idx < clampedRecord ? "true" : "false"}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className={[
                    "totum-vs-record-btn",
                    clampedRecord === RECORD_GOAL && !recordingPhrase
                      ? "totum-vs-record-btn-done"
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  disabled={customPhrase.trim() === "" || recordingPhrase}
                  onClick={onRecordPhrase}
                >
                  {recordButtonLabel(clampedRecord, recordingPhrase)}
                </button>
              </div>
            </div>

            <div className="totum-settings-divider" />

            <div className="totum-vs-clap-row">
              <label htmlFor={clapId} className="totum-vs-clap-label">
                <span className="totum-vs-label-title">Double clap</span>
                <span className="totum-vs-label-sub">Two quick claps, like a light switch</span>
              </label>
              <div className="totum-vs-clap-controls">
                <button
                  type="button"
                  className="totum-vs-outline-btn"
                  aria-pressed={testingDoubleClap}
                  onClick={onTestDoubleClap}
                >
                  {testingDoubleClap ? "Listening…" : "Test it"}
                </button>
                <input
                  id={clapId}
                  type="checkbox"
                  className="totum-vs-checkbox"
                  checked={doubleClapEnabled}
                  onChange={(event) => onDoubleClapChange(event.target.checked)}
                />
              </div>
            </div>
          </section>

          <section aria-labelledby={keysHeadingId} className="totum-settings-card totum-vs-keys-grid">
            <h2 id={keysHeadingId} className="totum-settings-h2 totum-vs-keys-title">
              Keys
            </h2>
            <div className="totum-vs-key-item">
              <div className="totum-vs-key-label">Hold to talk</div>
              <div className="totum-vs-key-box">{keys.holdToTalk}</div>
            </div>
            <div className="totum-vs-key-item">
              <div className="totum-vs-key-label">Hold to dictate</div>
              <div className="totum-vs-key-box">{keys.holdToDictate}</div>
            </div>
            <div className="totum-vs-key-item">
              <div className="totum-vs-key-label">Mute everything</div>
              <div className="totum-vs-key-box">{keys.muteEverything}</div>
            </div>
          </section>

          <section aria-labelledby={voiceHeadingId} className="totum-settings-card">
            <h2 id={voiceHeadingId} className="totum-settings-h2">
              {"Totum's voice"}
            </h2>

            <div className="totum-vs-voices-grid">
              {voices.map((voice) => {
                const selected = voice.id === selectedVoiceId;
                const playing = playingSampleId === voice.id;
                return (
                  <div
                    key={voice.id}
                    className={[
                      "totum-vs-voice-card",
                      selected ? "totum-vs-voice-card-selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    <button
                      type="button"
                      className="totum-vs-voice-pick"
                      aria-pressed={selected}
                      onClick={() => onSelectVoice(voice.id)}
                    >
                      <span className="totum-vs-voice-name">{voice.name}</span>
                      <span className="totum-vs-voice-desc">{voice.description}</span>
                    </button>
                    <button
                      type="button"
                      className="totum-vs-voice-sample"
                      aria-label={`Play sample for ${voice.name}`}
                      onClick={() => onPlaySample(voice.id)}
                    >
                      {playing ? "Playing…" : "Play sample"}
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="totum-vs-sliders-grid">
              <label className="totum-vs-slider-label">
                <span>{`Speed: ${formatSpeed(speed)}`}</span>
                <input
                  type="range"
                  className="totum-vs-range"
                  min={0.8}
                  max={1.3}
                  step={0.05}
                  value={speed}
                  onChange={(event) => onSpeedChange(Number(event.target.value))}
                />
              </label>

              <label className="totum-vs-slider-label">
                <span>{`Keep listening after a reply: ${followUpSeconds} s`}</span>
                <input
                  type="range"
                  className="totum-vs-range"
                  min={0}
                  max={15}
                  step={1}
                  value={followUpSeconds}
                  onChange={(event) => onFollowUpSecondsChange(Number(event.target.value))}
                />
              </label>
            </div>
            <p className="totum-vs-label-sub">{`Keep listening: ${PAID_NOTE.charAt(0).toLowerCase()}${PAID_NOTE.slice(1)}`}</p>

            <label className="totum-vs-toggle-row">
              <span>
                <span className="totum-vs-label-title">Stop talking when I talk</span>
                <span className="totum-vs-label-sub">Interrupt Totum just by speaking</span>
              </span>
              <input
                type="checkbox"
                className="totum-vs-checkbox"
                checked={interruptOnSpeech}
                onChange={(event) => onInterruptOnSpeechChange(event.target.checked)}
              />
            </label>
          </section>

          <section aria-labelledby={langHeadingId} className="totum-settings-card totum-vs-lang-card">
            <div>
              <h2 id={langHeadingId} className="totum-settings-h2">
                Language
              </h2>
              <div className="totum-vs-lang-sub">
                Totum answers in the language you spoke, sentence by sentence.
              </div>
            </div>

            <div role="radiogroup" aria-labelledby={langHeadingId} className="totum-vs-radiogroup">
              {VOICE_LANGUAGES.map((option, index) => {
                const checked = option.id === language;
                return (
                  <button
                    key={option.id}
                    ref={(el) => {
                      radioRefs.current[index] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={checked}
                    tabIndex={checked ? 0 : -1}
                    className={[
                      "totum-vs-radio",
                      checked ? "totum-vs-radio-checked" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => onLanguageChange(option.id)}
                    onKeyDown={(event) => handleLanguageKeyDown(event, index)}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
