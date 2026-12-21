import { IslandLook, IslandStep, type PermissionDecision, type TotumApi } from "@totum/shared";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { IslandApproval } from "./island/IslandApproval.js";
import { IslandOpen, type OpenReply } from "./island/IslandOpen.js";
import { IslandPill, PILL_SIZES } from "./island/IslandPill.js";
import { islandState } from "./island/island-state.js";
import type { PermissionAsks } from "./permission-asks.js";

export const APPROVED_MS = 800;
export const DONE_MS = 4_000;
const UNREACHABLE = "Couldn't reach Totum. Try again, or restart Totum if this keeps happening.";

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
  const [done, setDone] = useState<string | undefined>();
  const [approved, setApproved] = useState(false);
  const [reply, setReply] = useState<OpenReply | undefined>();
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [answering, setAnswering] = useState<Answering | undefined>();
  const [askHeight, setAskHeight] = useState<number>(PILL_SIZES.ask.height);
  const askBox = useRef<HTMLDivElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const busyRef = useRef(false);

  const state = islandState({ asking: first !== undefined, approved, open, busy, step, done: done !== undefined });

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

  // Clicking away or Escape puts the open view back into the pill.
  useEffect(() => {
    const collapse = () => setOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) collapse();
    };
    window.addEventListener("blur", collapse);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("blur", collapse);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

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

  // A question grows past the design's 168 px when its text needs it.
  const askId = first?.id;
  useLayoutEffect(() => {
    const box = askBox.current;
    if (askId === undefined || !box) return;
    const measure = () => setAskHeight(Math.max(PILL_SIZES.ask.height, Math.ceil(box.offsetHeight)));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, [askId, state]);

  useEffect(() => {
    if (askId !== undefined) void api.askShown(askId);
  }, [api, askId]);

  const { width } = PILL_SIZES[state];
  const height = state === "ask" ? askHeight : PILL_SIZES[state].height;
  useEffect(() => {
    void api.setIslandSize({ width, height });
  }, [api, width, height]);

  const finish = useCallback((next: OpenReply) => {
    setReply(next);
    // The open view already shows it.
    if (!openRef.current) setDone(next.text);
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
      try {
        const answer = await api.sendMessage(text);
        finish(answer.ok ? { text: answer.text, error: false } : { text: answer.message, error: true });
      } catch {
        finish({ text: UNREACHABLE, error: true });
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
      else setReply({ text: answer.message, error: true });
    } catch {
      setReply({ text: "Couldn't start a new conversation. Try again.", error: true });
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

  return (
    <div className="totum-stage">
      <IslandPill
        state={state}
        height={height}
        stepText={step}
        resultText={done}
        lookX={look.x}
        lookY={look.y}
        onClick={() => setOpen(true)}
      >
        {state === "ask" && first && (
          <div ref={askBox}>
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
          <IslandOpen
            embedded
            items={[]}
            reply={reply}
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
        )}
      </IslandPill>
    </div>
  );
}
