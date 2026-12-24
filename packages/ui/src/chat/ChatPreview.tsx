import type { PermissionDecision, UiPermissionAsk } from "@totum/shared";
import { useRef, useState } from "react";
import { ChatComposer } from "./ChatComposer.js";
import { ChatSidebar, type BrainMode, type ChatSummary } from "./ChatSidebar.js";
import { ChatThread, type ChatMessage } from "./ChatThread.js";
import { ChatWelcome, DEFAULT_CHAT_FOOTNOTE } from "./ChatWelcome.js";
import "../island/island.css";
import "./chat.css";
import "./preview.css";

interface PreviewConversation {
  readonly summary: ChatSummary;
  readonly messages: readonly ChatMessage[];
}

const RECYCLE_BIN_ASK_ID = "00000000-0000-4000-8000-000000000101";

function recycleBinAsk(): UiPermissionAsk["ask"] {
  return {
    kind: "approval",
    taskId: "preview-downloads",
    capability: "files.trash",
    tier: 2,
    scope: { kind: "folder", path: "Downloads, files older than 90 days" },
    action: "14 files · 2.3 GB · largest: setup-old.zip",
    shapedByUntrusted: false,
  };
}

function initialConversations(): readonly PreviewConversation[] {
  return [
    {
      summary: { id: "c1", title: "Battery, Notepad and a reminder", day: "Today" },
      messages: [
        { id: "c1-u1", role: "user", text: "What's my battery at? And open Notepad." },
        {
          id: "c1-t1",
          role: "totum",
          mood: "done",
          steps: [
            { capability: "system.status" },
            { capability: "app.open", detail: "Notepad" },
          ],
          text: "Your battery is at 98% and charging. Notepad is open.",
        },
        {
          id: "c1-u2",
          role: "user",
          text: "accha, 10 minute baad standup ka reminder laga do",
        },
        {
          id: "c1-t2",
          role: "totum",
          mood: "done",
          steps: [{ capability: "reminder.set", detail: "12:52" }],
          text: "Ho gaya. 12:52 pe standup ka reminder aa jayega.",
        },
        {
          id: "c1-u3",
          role: "user",
          text: "Clear out old downloads, anything older than 3 months.",
        },
        {
          id: "c1-t3",
          role: "totum",
          mood: "ask",
          text: "I found 14 files. This can't be undone, so I need your OK first.",
          approval: {
            askId: RECYCLE_BIN_ASK_ID,
            title: "Move 14 files to the Recycle Bin?",
            ask: recycleBinAsk(),
          },
        },
      ],
    },
    {
      summary: { id: "c2", title: "Find last week's invoice PDF", day: "Today" },
      messages: [
        { id: "c2-u1", role: "user", text: "Find last week's invoice PDF in Downloads." },
        {
          id: "c2-t1",
          role: "totum",
          mood: "done",
          steps: [{ capability: "files.find" }],
          text: "Found invoice-2026-12-15.pdf (148 KB) in Downloads.",
        },
      ],
    },
    {
      summary: { id: "c3", title: "Coding mode setup", day: "Yesterday" },
      messages: [
        { id: "c3-u1", role: "user", text: "Start coding mode" },
        {
          id: "c3-t1",
          role: "totum",
          mood: "done",
          steps: [
            { capability: "app.open", detail: "VS Code" },
            { capability: "app.open", detail: "Windows Terminal" },
          ],
          text: "VS Code and Windows Terminal are open.",
        },
      ],
    },
    {
      summary: { id: "c4", title: "Why is the shop build failing", day: "Yesterday" },
      messages: [
        { id: "c4-u1", role: "user", text: "Why is the shop build failing?" },
        {
          id: "c4-t1",
          role: "totum",
          mood: "speak",
          steps: [{ capability: "shell.run" }],
          text: "There is a missing import in src/cart.ts on line 14.",
        },
      ],
    },
  ];
}

/**
 * Dev-only interactive preview of the Totum Chat UI with fake data.
 * Pure React component: no IPC or window.totum access.
 */
export function ChatPreview() {
  const [conversations, setConversations] = useState<readonly PreviewConversation[]>(() =>
    initialConversations(),
  );
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [welcomeKey, setWelcomeKey] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [brainMode, setBrainMode] = useState<BrainMode>("online");
  const [privateMode, setPrivateMode] = useState(false);
  const [useScreen, setUseScreen] = useState(false);
  const [simulateReducedMotion, setSimulateReducedMotion] = useState(false);
  const [lastEvent, setLastEvent] = useState("Ready");

  const nextIdRef = useRef(10);

  const activeConversation = conversations.find((c) => c.summary.id === activeChatId) ?? null;
  const effectiveBrainMode: BrainMode = privateMode ? "offline" : brainMode;
  const reducedMotionOverride = simulateReducedMotion ? true : undefined;

  function handleNewChat() {
    setActiveChatId(null);
    setWelcomeKey((k) => k + 1);
    setLastEvent("Started a new chat");
  }

  function handleSelectChat(chatId: string) {
    setActiveChatId(chatId);
    setLastEvent(`Opened chat ${chatId}`);
  }

  function handleSend(text: string) {
    const id = nextIdRef.current++;
    const userMsg: ChatMessage = { id: `u-${id}`, role: "user", text };
    const replyMsg: ChatMessage = {
      id: `t-${id}`,
      role: "totum",
      mood: "speak",
      text: `Preview reply (${effectiveBrainMode} brain): received "${text}".`,
    };

    if (!activeConversation) {
      const chatId = `chat-${id}`;
      const title = text.length > 42 ? `${text.slice(0, 41)}…` : text;
      const created: PreviewConversation = {
        summary: { id: chatId, title, day: "Today" },
        messages: [userMsg, replyMsg],
      };
      setConversations((prev) => [created, ...prev]);
      setActiveChatId(chatId);
    } else {
      const targetId = activeConversation.summary.id;
      setConversations((prev) =>
        prev.map((c) =>
          c.summary.id === targetId
            ? { ...c, messages: [...c.messages, userMsg, replyMsg] }
            : c,
        ),
      );
    }
    setLastEvent(`Sent: ${text}`);
  }

  function handleDecide(askId: string, decision: PermissionDecision) {
    const approved = decision.decision === "approve" || decision.decision === "allow";
    setConversations((prev) =>
      prev.map((conv) => ({
        ...conv,
        messages: conv.messages.map((msg) => {
          if (msg.role !== "totum" || msg.approval?.askId !== askId) return msg;
          return {
            ...msg,
            mood: approved ? "approved" : "rest",
            approval: {
              ...msg.approval,
              outcome: approved ? "approved" : "rejected",
            },
          };
        }),
      })),
    );
    setLastEvent(approved ? "Approved inline request" : "Rejected inline request");
  }

  function handleResetApproval() {
    const freshAskId = `00000000-0000-4000-8000-${String(nextIdRef.current++).padStart(12, "0")}`;
    setConversations((prev) =>
      prev.map((conv) => {
        if (conv.summary.id !== "c1") return conv;
        return {
          ...conv,
          messages: conv.messages.map((msg) => {
            if (msg.role !== "totum" || msg.id !== "c1-t3") return msg;
            return {
              ...msg,
              mood: "ask",
              approval: {
                askId: freshAskId,
                title: "Move 14 files to the Recycle Bin?",
                ask: recycleBinAsk(),
              },
            };
          }),
        };
      }),
    );
    setActiveChatId("c1");
    setLastEvent("Reset inline approval card");
  }

  return (
    <div className="totum-chat-preview-root">
      <div className="totum-chat-preview-bar" role="region" aria-label="Preview controls">
        <span className="totum-chat-preview-badge">Chat Preview (Dev Only)</span>

        <button
          type="button"
          className="totum-chat-preview-btn"
          aria-pressed={activeConversation === null}
          onClick={handleNewChat}
        >
          Welcome view
        </button>

        <button
          type="button"
          className="totum-chat-preview-btn"
          aria-pressed={activeChatId === "c1"}
          onClick={() => handleSelectChat("c1")}
        >
          Conversation view
        </button>

        <button
          type="button"
          className="totum-chat-preview-btn"
          onClick={handleResetApproval}
        >
          Reset approval
        </button>

        <label className="totum-chat-preview-check">
          <input
            type="checkbox"
            checked={brainMode === "offline"}
            onChange={(event) => setBrainMode(event.target.checked ? "offline" : "online")}
          />
          Offline brain
        </label>

        <label className="totum-chat-preview-check">
          <input
            type="checkbox"
            checked={simulateReducedMotion}
            onChange={(event) => setSimulateReducedMotion(event.target.checked)}
          />
          Simulate reduced motion
        </label>

        <span className="totum-chat-preview-status" role="status" aria-live="polite">
          {lastEvent}
        </span>
      </div>

      <div className="totum-chat-shell totum-chat-preview-shell">
        <ChatSidebar
          chats={conversations.map((c) => c.summary)}
          activeChatId={activeChatId}
          searchQuery={searchQuery}
          brainMode={effectiveBrainMode}
          privateMode={privateMode}
          reducedMotion={reducedMotionOverride}
          onNewChat={handleNewChat}
          onSelectChat={handleSelectChat}
          onSearchChange={setSearchQuery}
          onPrivateModeChange={(enabled) => {
            setPrivateMode(enabled);
            setLastEvent(enabled ? "Private mode enabled" : "Private mode disabled");
          }}
          onOpenLog={() => setLastEvent("Opened Log and permissions")}
        />

        <main className="totum-chat-main">
          {activeConversation === null ? (
            <ChatWelcome
              userName="Dhruv"
              chatKey={welcomeKey}
              useScreen={useScreen}
              reducedMotion={reducedMotionOverride}
              onSend={handleSend}
              onAttach={() => setLastEvent("Clicked Attach a file")}
              onUseScreen={() => {
                setUseScreen((v) => !v);
                setLastEvent(useScreen ? "Screen context off" : "Screen context on");
              }}
              onMic={() => setLastEvent("Clicked Talk to Totum")}
            />
          ) : (
            <>
              <ChatThread
                title={activeConversation.summary.title}
                messages={activeConversation.messages}
                reducedMotion={reducedMotionOverride}
                onDecide={handleDecide}
                onShowIsland={() => setLastEvent("Clicked Show the island")}
              />
              <div className="totum-chat-composer-dock">
                <div className="totum-chat-composer-dock-inner">
                  <ChatComposer
                    variant="thread"
                    useScreen={useScreen}
                    reducedMotion={reducedMotionOverride}
                    onSend={handleSend}
                    onAttach={() => setLastEvent("Clicked Attach a file")}
                    onUseScreen={() => {
                      setUseScreen((v) => !v);
                      setLastEvent(useScreen ? "Screen context off" : "Screen context on");
                    }}
                    onMic={() => setLastEvent("Clicked Talk to Totum")}
                  />
                  <p className="totum-chat-footnote">{DEFAULT_CHAT_FOOTNOTE}</p>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
