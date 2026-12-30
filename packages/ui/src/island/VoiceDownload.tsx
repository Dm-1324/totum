import type { ModelsNotice } from "../models-notice.js";

/** The one-time voice download in the open view: what it is, how far it is, and its button. */
export function VoiceDownload({ notice, onDownload, onCancel }: { notice: ModelsNotice; onDownload?: (() => void) | undefined; onCancel?: (() => void) | undefined }) {
  const { text, error, progress, button } = notice;
  return (
    <div className="totum-open-voice" data-testid="totum-voice-download">
      <p className={error ? "totum-open-notice totum-open-voice-error" : "totum-open-notice"} role={error ? "alert" : undefined}>
        {text}
      </p>
      {progress && <progress className="totum-open-voice-progress" aria-label="Voice download" value={progress.done} max={progress.total} />}
      {button && (
        <button
          type="button"
          className={button.action === "cancel" ? "totum-open-link" : "totum-open-voice-button"}
          onClick={button.action === "cancel" ? onCancel : onDownload}
        >
          {button.label}
        </button>
      )}
    </div>
  );
}
