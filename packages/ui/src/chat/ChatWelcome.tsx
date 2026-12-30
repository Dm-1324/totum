import { useState } from "react";
import { Eyes } from "../island/Eyes.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import "../island/island.css";
import { ChatComposer } from "./ChatComposer.js";
import { pickGreeting } from "./greetings.js";
import "./chat.css";

export const DEFAULT_CHAT_SUGGESTIONS: readonly string[] = [
  "Find a PDF I downloaded this week",
  "10 minute ka reminder laga do",
  "Start coding mode",
  "What's draining my battery?",
];

export const DEFAULT_CHAT_FOOTNOTE =
  "Totum asks before anything risky, and everything it does is in the Log.";

export interface ChatWelcomeProps {
  /** User's first name for personalized greetings (e.g. "Dhruv"). */
  userName?: string | undefined;
  /** Change this value on every new chat to pick a fresh greeting. */
  chatKey?: string | number | undefined;
  /** Explicit greeting override; defaults to pickGreeting(). */
  greeting?: string | undefined;
  /** Optional Date for deterministic time-of-day greetings. */
  now?: Date | undefined;
  /** Optional roll in [0, 1) for deterministic greeting selection in tests. */
  roll?: number | undefined;
  /** Up to 4 quick-start suggestions; defaults to the design's 4 suggestions. */
  suggestions?: readonly string[] | undefined;
  footnote?: string | undefined;
  draft?: string | undefined;
  useScreen?: boolean | undefined;
  disabled?: boolean | undefined;
  micDisabled?: boolean | undefined;
  lookX?: number | undefined;
  lookY?: number | undefined;
  reducedMotion?: boolean | undefined;
  onDraftChange?: ((value: string) => void) | undefined;
  onSend: (text: string) => void;
  onSelectSuggestion?: ((text: string) => void) | undefined;
  onAttach?: (() => void) | undefined;
  onUseScreen?: (() => void) | undefined;
  onMic?: (() => void) | undefined;
}

interface GreetingState {
  chatKey: string | number | undefined;
  hour: number;
  userName: string | undefined;
  roll: number | undefined;
  text: string;
}

/**
 * New-chat welcome screen: smiling face (reusing island Eyes), rotating
 * time-of-day + name + any-time greeting, composer, and 4 suggestions.
 * Pure component: props and callbacks only.
 */
export function ChatWelcome({
  userName,
  chatKey = 0,
  greeting,
  now,
  roll,
  suggestions = DEFAULT_CHAT_SUGGESTIONS,
  footnote = DEFAULT_CHAT_FOOTNOTE,
  draft,
  useScreen = false,
  disabled = false,
  micDisabled = false,
  lookX = 0,
  lookY = 0,
  reducedMotion,
  onDraftChange,
  onSend,
  onSelectSuggestion,
  onAttach,
  onUseScreen,
  onMic,
}: ChatWelcomeProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const hour = (now ?? new Date()).getHours();

  const [picked, setPicked] = useState<GreetingState>(() => ({
    chatKey,
    hour,
    userName,
    roll,
    text: pickGreeting({ name: userName, hour, roll }),
  }));

  if (
    picked.chatKey !== chatKey ||
    picked.hour !== hour ||
    picked.userName !== userName ||
    picked.roll !== roll
  ) {
    const rotating = picked.chatKey !== chatKey;
    setPicked({
      chatKey,
      hour,
      userName,
      roll,
      text: pickGreeting({
        name: userName,
        hour,
        roll,
        previous: rotating ? picked.text : undefined,
      }),
    });
  }

  const resolvedGreeting = greeting ?? picked.text;

  return (
    <div
      className="totum-chat-welcome"
      data-testid="totum-chat-welcome"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      <div className="totum-chat-welcome-hero">
        <div className="totum-chat-face" role="img" aria-label="Totum, smiling">
          <Eyes
            mood="hello"
            scale={1.4}
            bg="transparent"
            lookX={lookX}
            lookY={lookY}
            reducedMotion={isReducedMotion}
          />
          <div className="totum-chat-smile" aria-hidden="true" />
        </div>

        <h1
          key={String(chatKey)}
          className="totum-chat-greet"
          data-testid="totum-chat-greeting"
          data-reduced-motion={isReducedMotion ? "true" : "false"}
        >
          {resolvedGreeting}
        </h1>
      </div>

      <div className="totum-chat-welcome-stack">
        <ChatComposer
          variant="welcome"
          rows={2}
          value={draft}
          useScreen={useScreen}
          disabled={disabled}
          micDisabled={micDisabled}
          reducedMotion={isReducedMotion}
          onChange={onDraftChange}
          onSend={onSend}
          onAttach={onAttach}
          onUseScreen={onUseScreen}
          onMic={onMic}
        />

        <div className="totum-chat-suggestions" role="group" aria-label="Suggestions">
          {suggestions.slice(0, 4).map((text) => (
            <button
              key={text}
              type="button"
              className="totum-chat-suggestion"
              disabled={disabled}
              onClick={() => (onSelectSuggestion ?? onSend)(text)}
            >
              {text}
            </button>
          ))}
        </div>

        {footnote !== "" && <p className="totum-chat-footnote">{footnote}</p>}
      </div>
    </div>
  );
}
