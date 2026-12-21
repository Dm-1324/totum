import { type AuditEntry, capabilityLabel, IslandLook, IslandStep, type PermissionDecision, type TotumApi } from "@totum/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { IslandApproval } from "./island/IslandApproval.js";
import { IslandOpen, type OpenReply } from "./island/IslandOpen.js";
import { IslandPill, PILL_SIZES } from "./island/IslandPill.js";
import { islandState } from "./island/island-state.js";
import { RECENT_LIMIT, recentItems, type SessionTask } from "./island/recent.js";
import type { PermissionAsks } from "./permission-asks.js";

export const APPROVED_MS = 800;
export const DONE_MS = 4_000;
const UNREACHABLE = "Couldn't reach Totum. Try again, or restart Totum if this keeps happening.";

/** The pill's one line: the reply, or for a task that didn't get done, what wasn't. */
function resultLine({ text, failed }: OpenReply): string {
  if (!failed) return text;
  return text.split("\n").filter((line) => line.startsWith("Not done:")).pop() ?? `Not done: ${text}`;
}

interface Answering {
  id: string;
  sending: boolean;
  error: string | undefined;
}

/**
 * The island: everything the user sees. Each message starts a task; host's
 * questions take the island over one at a time. Every piece of text is a React
 * text node, never HTML.
 */
export function App({ api, asks }: { api: TotumApi; asks: PermissionAsks }) {
  const pending = useSyncExternalStore(asks.subscribe, asks.current);
  const first = pending[0];
  const [open, setOpen] = useState(false);
  const [focusSignal, setFocusSignal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | undefined>();
  const [done, setDone] = useState<OpenReply | undefined>();
  const [approved, setApproved] = useState(false);
  const [reply, setReply] = useState<OpenReply | undefined>();
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [answering, setAnswering] = useState<Answering | undefined>();
  const [contentHeight, setContentHeight] = useState(0);
  const [notice, setNotice] = useState<string | undefined>();
  const contentBox = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const busyRef = useRef(false);
  /** The question the user clicked away from; it waits as amber eyes. */
  const [asideId, setAsideId] = useState<string | undefined>();
  const [session, setSession] = useState<readonly SessionTask[]>([]);
  const [entries, setEntries] = useState<readonly AuditEntry[]>([]);
  const [startedAt] = useState(() => Date.now());
  const nextTask = useRef(0);

  const waiting = first !== undefined && first.id === asideId;
  const state = islandState({ asking: first !== undefined && !waiting, approved, open, busy, step, done: done !== undefined });

  useEffect(() => {
    const offs = [
      api.onLook((payload) => {
        const parsed = IslandLook.safeParse(payload);
        if (parsed.success) setLook(parsed.data);
      }),
      api.onStep((payload) => {
        const parsed = IslandStep.safeParse(payload);
        if (parsed.success) setStep(parsed.data.label);
      }),
      api.onOpen(() => {
        setOpen(true);
        setFocusSignal((n) => n + 1);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [api]);

  // Clicking away or Escape puts the open view back into the pill. Clicking
  // away from a question sets it aside; it answers nothing.
  useEffect(() => {
    const collapse = () => setOpen(false);
    const onBlur = () => {
      setOpen(false);
      setAsideId(asks.current()[0]?.id);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) collapse();
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("keydown", onKey);
    };
  }, [asks]);

  useEffect(() => {
    if (!approved) return;
    const timer = setTimeout(() => setApproved(false), APPROVED_MS);
    return () => clearTimeout(timer);
  }, [approved]);

  useEffect(() => {
    if (done === undefined) return;
    const timer = setTimeout(() => setDone(undefined), DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);

  // A question and the open view grow past the design's height when their
  // content needs it, as far as the screen allows.
  const askId = first?.id;
  useLayoutEffect(() => {
    const box = contentBox.current;
    if (!box) return;
    const measure = () => setContentHeight(Math.ceil(box.offsetHeight));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [askId, state]);

  // Every time it comes on screen, so main's too-soon guard counts from then.
  const asking = state === "ask";
  useEffect(() => {
    if (asking && askId !== undefined) void api.askShown(askId);
  }, [api, asking, askId]);

  useEffect(() => {
    if (state !== "open") return;
    let stale = false;
    void api.hotkeyStatus().then(
      (status) => {
        if (stale || !status.ok) return;
        setNotice(
          status.registered
            ? undefined
            : `The shortcut ${status.hotkey.replace("Control", "Ctrl")} couldn't be set up; another program may use it. ` +
                "Click the island or the tray icon, or set TOTUM_HOTKEY and restart.",
        );
      },
      () => {},
    );
    void api.listAudit().then(
      (answer) => {
        if (!stale && answer.ok) setEntries(answer.entries);
      },
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [api, state]);

  const { width } = PILL_SIZES[state];
  // Room below the top margin and the shadow; main accepts at most 1000.
  const maxHeight = Math.min(1000, Math.max(PILL_SIZES.open.height, window.screen.availHeight - 54));
  const height =
    state === "ask" || state === "open"
      ? Math.min(maxHeight, Math.max(PILL_SIZES[state].height, contentHeight))
      : PILL_SIZES[state].height;
  useEffect(() => {
    void api.setIslandSize({ width, height });
  }, [api, width, height]);

  const finish = useCallback((next: OpenReply) => {
    setReply(next);
    // The open view already shows it.
    if (!openRef.current) setDone(next);
  }, []);

  const send = useCallback(
    async (text: string) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setStep(undefined);
      setDone(undefined);
      setReply(undefined);
      setOpen(false);
      openRef.current = false;
      const end = (next: OpenReply) => {
        finish(next);
        setSession((tasks) => [...tasks, { id: nextTask.current++, text, at: Date.now(), ok: !next.failed }]);
      };
      try {
        const answer = await api.sendMessage(text);
        end(
          answer.ok
            ? { text: answer.text, error: false, failed: answer.failed === true }
            : { text: answer.message, error: true, failed: true },
        );
      } catch {
        end({ text: UNREACHABLE, error: true, failed: true });
      } finally {
        busyRef.current = false;
        setBusy(false);
        setStep(undefined);
      }
    },
    [api, finish],
  );

  const newConversation = useCallback(async () => {
    if (busyRef.current) return;
    try {
      const answer = await api.resetConversation();
      if (answer.ok) setReply(undefined);
      else setReply({ text: answer.message, error: true, failed: true });
    } catch {
      setReply({ text: "Couldn't start a new conversation. Try again.", error: true, failed: true });
    }
  }, [api]);

  const decide = useCallback(
    async (id: string, decision: PermissionDecision) => {
      setAnswering({ id, sending: true, error: undefined });
      try {
        const answer = await api.answerPermission(id, decision);
        if (answer.ok || answer.code === "unknown_ask") {
          asks.remove(id);
          setAnswering(undefined);
          if (answer.ok && decision.decision !== "deny") setApproved(true);
          return;
        }
        setAnswering({ id, sending: false, error: answer.message });
      } catch {
        setAnswering({ id, sending: false, error: UNREACHABLE });
      }
    },
    [api, asks],
  );

  const current = first && answering?.id === first.id ? answering : undefined;
  const recent = state === "open" ? recentItems(session, entries, startedAt, Date.now()) : [];
  const items = waiting
    ? [{ id: first.id, text: `${capabilityLabel(first.ask.capability).doing}: waiting for you`, needsYou: true }, ...recent]
    : recent;
  const rows = items.slice(0, RECENT_LIMIT);

  return (
    <div className="totum-stage">
      <IslandPill
        state={state}
        needsYou={waiting}
        height={height}
        stepText={step}
        resultText={done && resultLine(done)}
        failed={done?.failed}
        lookX={look.x}
        lookY={look.y}
        onClick={() => setOpen(true)}
      >
        {state === "ask" && first && (
          <div ref={contentBox}>
            <IslandApproval
              embedded
              askId={first.id}
              ask={first.ask}
              disabled={current?.sending}
              error={current?.error}
              lookX={look.x}
              lookY={look.y}
              onDecide={(id, decision) => void decide(id, decision)}
            />
          </div>
        )}
        {state === "open" && (
          <div ref={contentBox}>
            <IslandOpen
              embedded
              maxHeight={maxHeight}
              items={rows}
              onReview={() => {
                setAsideId(undefined);
                setOpen(false);
              }}
              reply={reply}
            notice={notice}
              busy={busy}
              focusSignal={focusSignal}
              lookX={look.x}
              lookY={look.y}
              onSend={(text) => void send(text)}
              onStop={() => void api.stopTask()}
              onNewConversation={() => void newConversation()}
              onOpenLog={() => void api.openLog()}
              onCollapse={() => setOpen(false)}
            />
          </div>
        )}
      </IslandPill>
    </div>
  );
}
