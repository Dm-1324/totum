import { useId, useMemo, useState } from "react";
import { Eyes } from "../island/Eyes.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import "../island/island.css";
import "./chat.css";

export interface ChatSummary {
  readonly id: string;
  readonly title: string;
  /** Day group label, e.g. "Today", "Yesterday", "Earlier". */
  readonly day: string;
}

export type BrainMode = "online" | "offline";

export interface ChatSidebarProps {
  chats: readonly ChatSummary[];
  activeChatId?: string | null | undefined;
  searchQuery?: string | undefined;
  brainMode?: BrainMode | undefined;
  privateMode?: boolean | undefined;
  reducedMotion?: boolean | undefined;
  onNewChat: () => void;
  onSelectChat: (chatId: string) => void;
  onSearchChange?: ((query: string) => void) | undefined;
  onPrivateModeChange?: ((enabled: boolean) => void) | undefined;
  onOpenLog?: (() => void) | undefined;
}

function PlusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#FFFFFF"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function LogIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="#A9AEB7"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6h16M4 12h16M4 18h10" />
    </svg>
  );
}

/**
 * Chat app sidebar: Totum brand with Eyes, New chat button, search box,
 * chats grouped by day, Online/Offline brain indicator, Private mode switch,
 * and Log and permissions button. Pure component: props and callbacks only.
 */
export function ChatSidebar({
  chats,
  activeChatId = null,
  searchQuery,
  brainMode = "online",
  privateMode = false,
  reducedMotion,
  onNewChat,
  onSelectChat,
  onSearchChange,
  onPrivateModeChange,
  onOpenLog,
}: ChatSidebarProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const [uncontrolledQuery, setUncontrolledQuery] = useState("");
  const searchId = useId();
  const privateId = useId();

  const query = searchQuery !== undefined ? searchQuery : uncontrolledQuery;

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? chats.filter((chat) => chat.title.toLowerCase().includes(needle))
      : chats;
    const groups: Array<{ day: string; items: ChatSummary[] }> = [];
    const byDay = new Map<string, ChatSummary[]>();
    for (const chat of filtered) {
      let bucket = byDay.get(chat.day);
      if (!bucket) {
        bucket = [];
        byDay.set(chat.day, bucket);
        groups.push({ day: chat.day, items: bucket });
      }
      bucket.push(chat);
    }
    return groups;
  }, [chats, query]);

  function handleSearchChange(next: string) {
    if (searchQuery === undefined) {
      setUncontrolledQuery(next);
    }
    onSearchChange?.(next);
  }

  return (
    <nav
      className="totum-chat-sidebar"
      aria-label="Conversations"
      data-testid="totum-chat-sidebar"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <div className="totum-chat-brand">
        <div className="totum-chat-brand-eyes" aria-hidden="true">
          <Eyes mood="rest" scale={0.55} bg="transparent" reducedMotion={isReducedMotion} />
        </div>
        <div className="totum-chat-brand-name">Totum</div>
      </div>

      <button type="button" className="totum-chat-new-btn" onClick={onNewChat}>
        <PlusIcon />
        New chat
      </button>

      <div className="totum-chat-search-wrap">
        <label htmlFor={searchId} className="totum-sr-only">
          Search chats
        </label>
        <input
          id={searchId}
          className="totum-chat-search"
          type="search"
          placeholder="Search chats"
          value={query}
          onChange={(event) => handleSearchChange(event.target.value)}
        />
      </div>

      <div className="totum-chat-list" role="region" aria-label="Chat history">
        {grouped.length === 0 ? (
          <div className="totum-chat-empty">
            {query.trim() ? "No matching chats" : "No chats yet"}
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.day}>
              <div className="totum-chat-day">{group.day}</div>
              {group.items.map((chat) => {
                const active = chat.id === activeChatId;
                return (
                  <button
                    key={chat.id}
                    type="button"
                    className={[
                      "totum-chat-item",
                      active ? "totum-chat-item-active" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    aria-current={active ? "page" : undefined}
                    onClick={() => onSelectChat(chat.id)}
                  >
                    {chat.title}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>

      <div className="totum-chat-sidebar-footer">
        <div
          className="totum-chat-brain"
          data-testid="totum-chat-brain"
          data-brain-mode={brainMode}
        >
          <span
            className={[
              "totum-chat-brain-dot",
              brainMode === "offline" ? "totum-chat-brain-dot-offline" : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-hidden="true"
          />
          {brainMode === "online" ? "Online brain" : "Offline brain"}
        </div>

        <label htmlFor={privateId} className="totum-chat-private">
          Private mode
          <input
            id={privateId}
            type="checkbox"
            role="switch"
            className="totum-chat-private-input"
            checked={privateMode}
            onChange={(event) => onPrivateModeChange?.(event.target.checked)}
          />
        </label>

        <button type="button" className="totum-chat-log-btn" onClick={onOpenLog}>
          <LogIcon />
          Log and permissions
        </button>
      </div>
    </nav>
  );
}
