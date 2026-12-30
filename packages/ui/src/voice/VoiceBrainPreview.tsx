import { useState } from "react";
import {
  MemoryPage,
  Onboarding,
  type MemoryItem,
  type MemorySuggestion,
  type OnboardingFact,
  type OnboardingMessage,
  type OnboardingQuickReply,
  type ProfileField,
} from "../brain/index.js";
import type { SettingsNavId } from "../settings/SettingsNav.js";
import { VoiceIsland } from "./VoiceIsland.js";
import { VoiceSettings, type VoiceLanguage, type VoiceOption } from "./VoiceSettings.js";
import "./preview.css";

export type PreviewTab = "voice-island" | "voice-settings" | "onboarding" | "memory";

const PREVIEW_TABS: ReadonlyArray<readonly [PreviewTab, string]> = [
  ["voice-island", "Voice island"],
  ["voice-settings", "Voice settings"],
  ["onboarding", "Onboarding"],
  ["memory", "Memory"],
];

const FAKE_VOICES: readonly VoiceOption[] = [
  { id: "kabir", name: "Kabir", description: "Hindi, Hinglish and English" },
  { id: "aria", name: "Aria", description: "English" },
  { id: "windows", name: "Windows voice", description: "Backup, always available" },
];

const INITIAL_ONBOARDING_MESSAGES: readonly OnboardingMessage[] = [
  {
    id: "m1",
    sender: "totum",
    mood: "hello",
    text: "Hi, I'm Totum. A few quick questions so I can actually be useful. Skip anything you like, and nothing is saved until you say so.",
  },
  {
    id: "m2",
    sender: "totum",
    showAvatar: false,
    text: "What should I call you?",
  },
  { id: "m3", sender: "user", text: "Dhruv" },
  {
    id: "m4",
    sender: "totum",
    mood: "done",
    text: "Nice to meet you, Dhruv. What do you mostly use this laptop for?",
  },
  { id: "m5", sender: "user", text: "Coding and content creation" },
  {
    id: "m6",
    sender: "totum",
    mood: "hello",
    text: 'Got it. Which projects are you on right now? I\'ll learn their folders so "open my project" just works.',
    quickReplies: [
      { id: "pick-folders", label: "Pick folders" },
      { id: "skip-this", label: "Skip this" },
    ],
  },
];

const INITIAL_ONBOARDING_FACTS: readonly OnboardingFact[] = [
  { id: "name", label: "Name", value: "Dhruv", editAriaLabel: "Edit name" },
  {
    id: "uses",
    label: "Uses this laptop for",
    value: "Coding, content creation",
    editAriaLabel: "Edit uses",
  },
  {
    id: "replies",
    label: "Replies",
    value: "In the language I write, short",
    editAriaLabel: "Edit reply style",
  },
];

const INITIAL_SUGGESTION: MemorySuggestion = {
  id: "coding-mode",
  heading: "A suggestion from this week",
  text: 'You open VS Code with the Totum folder and lo-fi music most mornings. Save it as "Coding mode"?',
};

const INITIAL_ABOUT_YOU: readonly ProfileField[] = [
  { id: "name", label: "Name", value: "Dhruv" },
  { id: "work", label: "Work", value: "Coding, content creation" },
  { id: "replies", label: "Replies", value: "Your language, short" },
  { id: "projects", label: "Projects", value: "Totum, Tiny Reason, reel channels" },
  { id: "apps", label: "Main apps", value: "VS Code, Brave, Claude" },
  { id: "hours", label: "Work hours", value: "Evenings and late nights" },
];

const INITIAL_MEMORIES: readonly MemoryItem[] = [
  {
    id: "mem-1",
    text: "Totum's repo is in Projects\\totum",
    source: "You told me",
    date: "22 Dec",
    lastUsed: "used today",
    pinned: true,
  },
  {
    id: "mem-2",
    text: "Prefers Brave over Edge for browsing",
    source: "You told me",
    date: "22 Dec",
    lastUsed: "used 3 days ago",
    pinned: false,
  },
  {
    id: "mem-3",
    text: "Daily standup at 10:00 on weekdays",
    source: "Suggested, you approved",
    date: "23 Dec",
    pinned: false,
  },
  {
    id: "mem-4",
    text: "Posts reels for Mildly Mind-Blown every night",
    source: "Imported from Claude",
    date: "22 Dec",
    pinned: false,
  },
  {
    id: "mem-5",
    text: "Likes short answers, details only when asked",
    source: "You told me",
    date: "22 Dec",
    pinned: false,
  },
  {
    id: "mem-6",
    text: "Coding mode: VS Code, Totum folder, lo-fi at 30%",
    source: "Routine · suggested, you approved",
    date: "23 Dec",
    pinned: false,
  },
];

/**
 * Dev-only interactive preview of all Voice and Brain components with fake data.
 * Pure React component: no IPC or window.totum access.
 */
export function VoiceBrainPreview({ initialTab = "voice-island" }: { initialTab?: PreviewTab }) {
  const [tab, setTab] = useState<PreviewTab>(initialTab);
  const [simulateReducedMotion, setSimulateReducedMotion] = useState(false);
  const [lastEvent, setLastEvent] = useState("");

  // Voice island showcase controls
  const [transcript, setTranscript] = useState("battery kitna hai, aur");
  const [spokenText, setSpokenText] = useState("Battery 98% hai, charging pe hai.");
  const [secondsLeft, setSecondsLeft] = useState(5);
  const [targetApp, setTargetApp] = useState("Notepad");

  // Voice settings fake state
  const [heyTotumEnabled, setHeyTotumEnabled] = useState(true);
  const [customPhrase, setCustomPhrase] = useState("Oye Totum");
  const [recordProgress, setRecordProgress] = useState(2);
  const [doubleClapEnabled, setDoubleClapEnabled] = useState(false);
  const [testingDoubleClap, setTestingDoubleClap] = useState(false);
  const [selectedVoiceId, setSelectedVoiceId] = useState("kabir");
  const [playingSampleId, setPlayingSampleId] = useState<string | null>(null);
  const [speed, setSpeed] = useState(1);
  const [followUpSeconds, setFollowUpSeconds] = useState(8);
  const [interruptOnSpeech, setInterruptOnSpeech] = useState(true);
  const [language, setLanguage] = useState<VoiceLanguage>("auto");

  // Onboarding fake state
  const [step, setStep] = useState(3);
  const [messages, setMessages] = useState<readonly OnboardingMessage[]>(INITIAL_ONBOARDING_MESSAGES);
  const [facts, setFacts] = useState<readonly OnboardingFact[]>(INITIAL_ONBOARDING_FACTS);
  const [micActive, setMicActive] = useState(false);

  // Memory fake state
  const [suggestion, setSuggestion] = useState<MemorySuggestion | null>(INITIAL_SUGGESTION);
  const [aboutYou, setAboutYou] = useState<readonly ProfileField[]>(INITIAL_ABOUT_YOU);
  const [memories, setMemories] = useState<readonly MemoryItem[]>(INITIAL_MEMORIES);

  const reducedMotionOverride = simulateReducedMotion ? true : undefined;

  const handleSettingsNav = (id: SettingsNavId) => {
    if (id === "voice") setTab("voice-settings");
    else if (id === "memory") setTab("memory");
    setLastEvent(`Navigated to ${id}`);
  };

  const handleOnboardingSend = (text: string) => {
    setMessages((prev) => [...prev, { id: `user-${prev.length + 1}`, sender: "user", text }]);
    setStep((s) => Math.min(7, s + 1));
    setLastEvent(`Sent onboarding answer: ${text}`);
  };

  const handleQuickReply = (chip: OnboardingQuickReply) => {
    setLastEvent(`Clicked quick reply: ${chip.label}`);
  };

  const handleEditFact = (factId: string, newValue: string) => {
    setFacts((prev) => prev.map((f) => (f.id === factId ? { ...f, value: newValue } : f)));
    setLastEvent(`Edited fact ${factId}: ${newValue}`);
  };

  return (
    <div
      className="totum-vb-preview"
      data-testid="totum-voice-brain-preview"
      data-reduced-motion={simulateReducedMotion ? "true" : "false"}
    >
      <div className="totum-vb-toolbar">
        <div className="totum-vb-tabs" role="tablist" aria-label="Preview screens">
          {PREVIEW_TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className="totum-vb-tab"
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>

        <label className="totum-vb-toggle">
          <input
            type="checkbox"
            checked={simulateReducedMotion}
            onChange={(event) => setSimulateReducedMotion(event.target.checked)}
          />
          Simulate reduced motion
        </label>

        <div className="totum-vb-event" role="status" aria-live="polite">
          {lastEvent}
        </div>
      </div>

      <div className="totum-vb-content">
        {tab === "voice-island" && (
          <div className="totum-vb-voice-board">
            <div className="totum-vb-voice-head">
              <h1>How Totum listens and talks</h1>
              <p>Teal means the mic is open. It is never open without the island showing it.</p>
            </div>

            <div className="totum-vb-voice-controls">
              <label className="totum-vb-field">
                Live transcript
                <input
                  type="text"
                  value={transcript}
                  onChange={(event) => setTranscript(event.target.value)}
                />
              </label>
              <label className="totum-vb-field">
                Spoken reply
                <input
                  type="text"
                  value={spokenText}
                  onChange={(event) => setSpokenText(event.target.value)}
                />
              </label>
              <label className="totum-vb-field">
                {`Follow-up left: ${secondsLeft} / 8 s`}
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={secondsLeft}
                  onChange={(event) => setSecondsLeft(Number(event.target.value))}
                />
              </label>
              <label className="totum-vb-field">
                Dictation target app
                <input
                  type="text"
                  value={targetApp}
                  onChange={(event) => setTargetApp(event.target.value)}
                />
              </label>
            </div>

            <div className="totum-vb-voice-grid">
              <div className="totum-vb-voice-card">
                <div className="totum-vb-voice-stage">
                  <VoiceIsland
                    state="woken"
                    transcript={transcript}
                    reducedMotion={reducedMotionOverride}
                    onClick={() => setLastEvent("Clicked woken pill")}
                  />
                </div>
                <div className="totum-vb-voice-title">{'Woken: "Hey Totum"'}</div>
                <div className="totum-vb-voice-desc">
                  Your words appear live as you speak. Also wakes on your own phrase or a double
                  clap.
                </div>
              </div>

              <div className="totum-vb-voice-card">
                <div className="totum-vb-voice-stage">
                  <VoiceIsland state="push-to-talk" reducedMotion={reducedMotionOverride} />
                </div>
                <div className="totum-vb-voice-title">Push to talk</div>
                <div className="totum-vb-voice-desc">
                  Hold the key (or the mic button) and talk. Let go and Totum starts. Works with the
                  wake word off.
                </div>
              </div>

              <div className="totum-vb-voice-card">
                <div className="totum-vb-voice-stage">
                  <VoiceIsland
                    state="speaking"
                    spokenText={spokenText}
                    reducedMotion={reducedMotionOverride}
                  />
                </div>
                <div className="totum-vb-voice-title">Speaking</div>
                <div className="totum-vb-voice-desc">
                  Replies aloud in the language you used. Start talking and it stops to listen.
                </div>
              </div>

              <div className="totum-vb-voice-card">
                <div className="totum-vb-voice-stage">
                  <VoiceIsland
                    state="followup"
                    secondsLeft={secondsLeft}
                    totalSeconds={8}
                    reducedMotion={reducedMotionOverride}
                  />
                </div>
                <div className="totum-vb-voice-title">Conversation</div>
                <div className="totum-vb-voice-desc">
                  After each reply Totum keeps listening for about 8 seconds, so you can just
                  answer.
                </div>
              </div>

              <div className="totum-vb-voice-card">
                <div className="totum-vb-voice-stage">
                  <VoiceIsland
                    state="dictation"
                    targetApp={targetApp}
                    reducedMotion={reducedMotionOverride}
                  />
                </div>
                <div className="totum-vb-voice-title">Dictation</div>
                <div className="totum-vb-voice-desc">
                  Hold the dictation key in any app, speak, and the text appears at your cursor.
                </div>
              </div>

              <div className="totum-vb-voice-card">
                <div className="totum-vb-voice-stage">
                  <VoiceIsland state="muted" reducedMotion={reducedMotionOverride} />
                </div>
                <div className="totum-vb-voice-title">Muted</div>
                <div className="totum-vb-voice-desc">
                  The mic is fully off, wake word included. Typing still works.
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "voice-settings" && (
          <VoiceSettings
            heyTotumEnabled={heyTotumEnabled}
            onHeyTotumChange={(enabled) => {
              setHeyTotumEnabled(enabled);
              setLastEvent(`Hey Totum: ${enabled ? "on" : "off"}`);
            }}
            customPhrase={customPhrase}
            onCustomPhraseChange={(phrase) => {
              setCustomPhrase(phrase);
              setRecordProgress(0);
              setLastEvent(`Custom phrase changed to "${phrase}"`);
            }}
            recordProgress={recordProgress}
            onRecordPhrase={() => {
              setRecordProgress((prev) => (prev >= 3 ? 1 : prev + 1));
              setLastEvent("Recorded custom wake phrase sample");
            }}
            doubleClapEnabled={doubleClapEnabled}
            onDoubleClapChange={(enabled) => {
              setDoubleClapEnabled(enabled);
              setLastEvent(`Double clap: ${enabled ? "on" : "off"}`);
            }}
            testingDoubleClap={testingDoubleClap}
            onTestDoubleClap={() => {
              setTestingDoubleClap((prev) => !prev);
              setLastEvent("Toggled double-clap test");
            }}
            voices={FAKE_VOICES}
            selectedVoiceId={selectedVoiceId}
            onSelectVoice={(id) => {
              setSelectedVoiceId(id);
              setLastEvent(`Selected voice: ${id}`);
            }}
            playingSampleId={playingSampleId}
            onPlaySample={(id) => {
              setPlayingSampleId((prev) => (prev === id ? null : id));
              setLastEvent(`Play sample: ${id}`);
            }}
            speed={speed}
            onSpeedChange={(next) => {
              setSpeed(next);
              setLastEvent(`Speed: ${next}x`);
            }}
            followUpSeconds={followUpSeconds}
            onFollowUpSecondsChange={(next) => {
              setFollowUpSeconds(next);
              setLastEvent(`Follow-up window: ${next} s`);
            }}
            interruptOnSpeech={interruptOnSpeech}
            onInterruptOnSpeechChange={(enabled) => {
              setInterruptOnSpeech(enabled);
              setLastEvent(`Interrupt on speech: ${enabled ? "on" : "off"}`);
            }}
            language={language}
            onLanguageChange={(next) => {
              setLanguage(next);
              setLastEvent(`Language: ${next}`);
            }}
            onNavigate={handleSettingsNav}
            reducedMotion={reducedMotionOverride}
          />
        )}

        {tab === "onboarding" && (
          <Onboarding
            step={step}
            totalSteps={7}
            messages={messages}
            facts={facts}
            micActive={micActive}
            onSkipSetup={() => setLastEvent("Skipped setup")}
            onSendMessage={handleOnboardingSend}
            onQuickReply={handleQuickReply}
            onToggleMic={() => {
              setMicActive((prev) => !prev);
              setLastEvent("Toggled onboarding mic");
            }}
            onEditFact={handleEditFact}
            onSaveFacts={(saved) => setLastEvent(`Saved ${saved.length} onboarding facts`)}
            reducedMotion={reducedMotionOverride}
          />
        )}

        {tab === "memory" && (
          <MemoryPage
            suggestion={suggestion}
            aboutYou={aboutYou}
            memories={memories}
            onAcceptSuggestion={(id) => {
              setSuggestion(null);
              setLastEvent(`Saved suggestion: ${id}`);
            }}
            onDismissSuggestion={(id) => {
              setSuggestion(null);
              setLastEvent(`Dismissed suggestion: ${id}`);
            }}
            onNeverSuggestion={(id) => {
              setSuggestion(null);
              setLastEvent(`Muted suggestion forever: ${id}`);
            }}
            onRedoSetup={() => {
              setTab("onboarding");
              setLastEvent("Reopened setup chat");
            }}
            onTogglePin={(id) => {
              setMemories((prev) =>
                prev.map((m) => (m.id === id ? { ...m, pinned: !m.pinned } : m)),
              );
              setLastEvent(`Toggled pin on ${id}`);
            }}
            onEditMemory={(id, newText) => {
              setMemories((prev) => prev.map((m) => (m.id === id ? { ...m, text: newText } : m)));
              setLastEvent(`Edited memory ${id}`);
            }}
            onForgetMemory={(id) => {
              setMemories((prev) => prev.filter((m) => m.id !== id));
              setLastEvent(`Forgot memory ${id}`);
            }}
            onImport={() => setLastEvent("Opened Import from Claude or ChatGPT")}
            onExport={() => setLastEvent("Exported memories JSON")}
            onForgetEverything={() => {
              setMemories([]);
              setAboutYou([]);
              setSuggestion(null);
              setLastEvent("Forgot everything");
            }}
            onNavigate={handleSettingsNav}
            reducedMotion={reducedMotionOverride}
          />
        )}
      </div>
    </div>
  );
}
