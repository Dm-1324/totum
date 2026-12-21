import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { IslandApproval } from "./IslandApproval.js";
import { IslandOpen, type RecentItem } from "./IslandOpen.js";
import { IslandPill, type IslandState } from "./IslandPill.js";
import "./island.css";

const FAKE_ASK = {
  kind: "approval",
  taskId: "preview",
  capability: "shell.run",
  tier: 2,
  scope: { kind: "folder", path: "C:\\Users\\you\\Projects\\shop" },
  action: "npm run build",
  shapedByUntrusted: false,
} as const;

const STATE_BUTTONS: ReadonlyArray<readonly [IslandState, string]> = [
  ["rest", "Resting"],
  ["open", "Open"],
  ["listen", "Listening"],
  ["think", "Thinking"],
  ["act", "Acting"],
  ["ask", "Asking you"],
  ["approved", "Approved"],
  ["speak", "Speaking"],
  ["done", "Done"],
  ["muted", "Muted"],
];

const INITIAL_RECENT: readonly RecentItem[] = [
  { id: 1, text: "Approve the draft to Rahul", needsYou: true },
  { id: 2, text: "Found the build error in shop", time: "10 min", ok: true },
  { id: 3, text: "Attached your resume to a draft", time: "1 h", ok: true },
  { id: 4, text: "Rejected: delete old downloads", time: "3 h", ok: false },
];

const DEFAULT_ACT_STEP = "Rerunning the build";
const DEFAULT_ACT_PROGRESS = "2/4";
const DEFAULT_DONE_TEXT = "Found it: a missing import";

/** Duration of the green approved flash before transitioning to act (docs/design/island/README.md). */
export const APPROVED_FLASH_MS = 800;

/**
 * Dev-only interactive preview of every island state with fake data (inspired by Live.dc.html).
 * Pure React component: no IPC or window.totum access.
 */
export function IslandPreview() {
  const [state, setState] = useState<IslandState>("rest");
  const [stepText, setStepText] = useState(DEFAULT_ACT_STEP);
  const [stepProgress, setStepProgress] = useState<string | undefined>(DEFAULT_ACT_PROGRESS);
  const [resultText, setResultText] = useState(DEFAULT_DONE_TEXT);
  const [recent, setRecent] = useState<readonly RecentItem[]>(INITIAL_RECENT);
  const [busy, setBusy] = useState(false);
  const [simulateReducedMotion, setSimulateReducedMotion] = useState(false);
  const [look, setLook] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [lastEvent, setLastEvent] = useState("");

  const timersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const nextIdRef = useRef(100);

  const clearTimers = useCallback(() => {
    for (const timer of timersRef.current) clearTimeout(timer);
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const schedule = useCallback((ms: number, fn: () => void) => {
    const timer = setTimeout(fn, ms);
    timersRef.current.push(timer);
  }, []);

  const pickState = useCallback(
    (next: IslandState) => {
      clearTimers();
      setState(next);
      if (next === "act") {
        setStepText(DEFAULT_ACT_STEP);
        setStepProgress(DEFAULT_ACT_PROGRESS);
      } else if (next === "done") {
        setResultText(DEFAULT_DONE_TEXT);
      }
    },
    [clearTimers],
  );

  const handleTrackPointer = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const centerX = rect.width / 2;
    const dx = event.clientX - rect.left - centerX;
    const dy = event.clientY - rect.top - 28;
    const near = Math.hypot(dx, dy) < 380;
    const x = near ? Math.max(-3, Math.min(3, dx / 70)) : 0;
    const y = near ? Math.max(-2, Math.min(3, dy / 60)) : 0;
    if (Math.abs(x - look.x) > 0.25 || Math.abs(y - look.y) > 0.25) {
      setLook({ x, y });
    }
  };

  const handlePillClick = () => {
    if (state === "rest" || state === "done" || state === "muted") {
      pickState("open");
    }
  };

  const handleSend = (text: string) => {
    clearTimers();
    const short = text.length > 26 ? `${text.slice(0, 25)}…` : text;
    setBusy(true);
    setState("think");
    setLastEvent(`Sent: ${text}`);

    schedule(1_600, () => {
      setState("act");
      setStepText(`Working on: ${short}`);
      setStepProgress("1/2");
    });
    schedule(3_200, () => {
      setBusy(false);
      setState("done");
      setResultText(`Done: ${short}`);
      const id = nextIdRef.current++;
      setRecent((current) => [{ id, text, time: "now", ok: true }, ...current].slice(0, 4));
    });
    schedule(5_800, () => {
      setState("rest");
    });
  };

  const handleStop = () => {
    clearTimers();
    setBusy(false);
    setState("rest");
    setLastEvent("Stopped task");
  };

  const handleApprove = () => {
    clearTimers();
    setState("approved");
    setLastEvent("Approved command");
    schedule(APPROVED_FLASH_MS, () => {
      setState("act");
      setStepText(DEFAULT_ACT_STEP);
      setStepProgress(DEFAULT_ACT_PROGRESS);
    });
    schedule(APPROVED_FLASH_MS + 1_600, () => {
      setState("done");
      setResultText(DEFAULT_DONE_TEXT);
    });
    schedule(APPROVED_FLASH_MS + 4_200, () => {
      setState("rest");
    });
  };

  const handleReject = () => {
    clearTimers();
    setState("rest");
    setLastEvent("Rejected command");
  };

  const handleNewConversation = () => {
    setRecent([]);
    setLastEvent("Started new conversation");
  };

  const handleOpenLog = () => {
    setLastEvent("Opened Log");
  };

  const reducedMotionOverride = simulateReducedMotion ? true : undefined;

  return (
    <div className="totum-preview-stage" onMouseMove={handleTrackPointer}>
      <div className="totum-preview-island-slot">
        <IslandPill
          state={state}
          stepText={stepText}
          stepProgress={stepProgress}
          resultText={resultText}
          lookX={look.x}
          lookY={look.y}
          reducedMotion={reducedMotionOverride}
          onClick={handlePillClick}
        >
          {state === "ask" && (
            <IslandApproval
              embedded
              askId="preview"
              ask={FAKE_ASK}
              lookX={look.x}
              lookY={look.y}
              reducedMotion={reducedMotionOverride}
              onDecide={(_id, decision) => (decision.decision === "approve" ? handleApprove() : handleReject())}
            />
          )}
          {state === "open" && (
            <IslandOpen
              embedded
              items={recent}
              busy={busy}
              lookX={look.x}
              lookY={look.y}
              reducedMotion={reducedMotionOverride}
              onSend={handleSend}
              onReview={() => pickState("ask")}
              onStop={handleStop}
              onNewConversation={handleNewConversation}
              onOpenLog={handleOpenLog}
              onCollapse={() => pickState("rest")}
            />
          )}
        </IslandPill>
      </div>

      <div className="totum-preview-controls">
        <div className="totum-preview-caption">
          Click the island to open it. The eyes follow your pointer. Or pick a state:
        </div>
        <div className="totum-preview-buttons" role="group" aria-label="Island states">
          {STATE_BUTTONS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className="totum-preview-state-btn"
              aria-pressed={state === id}
              onClick={() => pickState(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="totum-preview-toggles">
          <label>
            <input
              type="checkbox"
              checked={busy}
              onChange={(event) => setBusy(event.target.checked)}
            />
            Busy (show Stop in Open)
          </label>
          <label>
            <input
              type="checkbox"
              checked={simulateReducedMotion}
              onChange={(event) => setSimulateReducedMotion(event.target.checked)}
            />
            Simulate reduced motion
          </label>
        </div>
        <div className="totum-preview-event" role="status" aria-live="polite">
          {lastEvent}
        </div>
      </div>
    </div>
  );
}
