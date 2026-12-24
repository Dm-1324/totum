import { useId, useState, type KeyboardEvent } from "react";
import { Eyes } from "../island/Eyes.js";
import { useReducedMotion } from "../island/useReducedMotion.js";
import { SettingsNav, type SettingsNavId } from "../settings/SettingsNav.js";
import "../island/island.css";
import "../settings/settings.css";
import "./brain.css";

export interface MemorySuggestion {
  readonly id: string;
  readonly heading?: string | undefined;
  readonly text: string;
}

export interface ProfileField {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

export interface MemoryItem {
  readonly id: string;
  readonly text: string;
  readonly source: string;
  readonly date: string;
  readonly lastUsed?: string | undefined;
  readonly pinned: boolean;
}

export const FORGET_CONFIRM_WORD = "FORGET";

export interface MemoryPageProps {
  suggestion?: MemorySuggestion | null | undefined;
  aboutYou: readonly ProfileField[];
  memories: readonly MemoryItem[];
  /** Optional controlled search query. When omitted, search state is managed internally. */
  searchQuery?: string | undefined;
  onSearchChange?: ((query: string) => void) | undefined;
  onAcceptSuggestion?: ((suggestionId: string) => void) | undefined;
  onDismissSuggestion?: ((suggestionId: string) => void) | undefined;
  onNeverSuggestion?: ((suggestionId: string) => void) | undefined;
  onRedoSetup?: (() => void) | undefined;
  onTogglePin: (memoryId: string) => void;
  onEditMemory: (memoryId: string, newText: string) => void;
  onForgetMemory: (memoryId: string) => void;
  onImport: () => void;
  onExport: () => void;
  onForgetEverything: () => void;
  showNav?: boolean | undefined;
  onNavigate?: ((id: SettingsNavId) => void) | undefined;
  reducedMotion?: boolean | undefined;
}

function formatMeta(item: MemoryItem): string {
  return [item.source, item.date, item.lastUsed].filter(Boolean).join(" · ");
}

function matchesQuery(item: MemoryItem, needle: string): boolean {
  if (needle === "") return true;
  const hay = `${item.text} ${item.source} ${item.date} ${item.lastUsed ?? ""}`.toLowerCase();
  return hay.includes(needle);
}

function PinIcon({ pinned }: { pinned: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill={pinned ? "#7CF2D5" : "none"}
      stroke={pinned ? "#7CF2D5" : "#A9AEB7"}
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 3h6l-1 6 4 4H6l4-4z" />
      <path d="M12 13v8" />
    </svg>
  );
}

function PencilIcon() {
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
      <path d="M4 20h4L19 9l-4-4L4 16z" />
    </svg>
  );
}

function TrashIcon() {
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
      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />
    </svg>
  );
}

/**
 * Memory management page (docs/design/brain/Memory.dc.html).
 * Pure React component: props and callbacks only, with built-in type-to-confirm
 * protection for "Forget everything".
 */
export function MemoryPage({
  suggestion = null,
  aboutYou,
  memories,
  searchQuery,
  onSearchChange,
  onAcceptSuggestion,
  onDismissSuggestion,
  onNeverSuggestion,
  onRedoSetup,
  onTogglePin,
  onEditMemory,
  onForgetMemory,
  onImport,
  onExport,
  onForgetEverything,
  showNav = true,
  onNavigate,
  reducedMotion,
}: MemoryPageProps) {
  const isReducedMotion = useReducedMotion(reducedMotion);
  const uid = useId();
  const suggestHeadingId = `${uid}-suggest`;
  const aboutHeadingId = `${uid}-about`;
  const listHeadingId = `${uid}-list`;
  const searchId = `${uid}-search`;
  const confirmHeadingId = `${uid}-confirm`;

  const [internalSearch, setInternalSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [confirmingWipe, setConfirmingWipe] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  const query = searchQuery !== undefined ? searchQuery : internalSearch;
  const setQuery = (next: string) => {
    if (searchQuery === undefined) setInternalSearch(next);
    onSearchChange?.(next);
  };

  const trimmedQuery = query.trim();
  const needle = trimmedQuery.toLowerCase();
  const filteredMemories = memories.filter((item) => matchesQuery(item, needle));
  const wipeReady = confirmText.trim().toUpperCase() === FORGET_CONFIRM_WORD;

  const startEdit = (item: MemoryItem) => {
    setEditingId(item.id);
    setEditDraft(item.text);
  };

  const commitEdit = (memoryId: string) => {
    const trimmed = editDraft.trim();
    if (trimmed !== "") {
      onEditMemory(memoryId, trimmed);
    }
    setEditingId(null);
    setEditDraft("");
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditDraft("");
  };

  const handleEditKeyDown = (event: KeyboardEvent<HTMLInputElement>, memoryId: string) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitEdit(memoryId);
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelEdit();
    }
  };

  const closeWipeConfirm = () => {
    setConfirmingWipe(false);
    setConfirmText("");
  };

  const handleConfirmWipe = () => {
    if (!wipeReady) return;
    onForgetEverything();
    closeWipeConfirm();
  };

  const handleConfirmKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && wipeReady) {
      event.preventDefault();
      handleConfirmWipe();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeWipeConfirm();
    }
  };

  const countHeading =
    trimmedQuery !== ""
      ? `Memories · ${filteredMemories.length} of ${memories.length}`
      : `Memories · ${memories.length}`;

  return (
    <div
      className="totum-settings-shell"
      data-testid="totum-memory-page"
      data-reduced-motion={isReducedMotion ? "true" : "false"}
    >
      {showNav && (
        <SettingsNav active="memory" onNavigate={onNavigate} reducedMotion={isReducedMotion} />
      )}

      <main className="totum-settings-main">
        <div className="totum-settings-col totum-settings-col-wide">
          <div className="totum-mem-header">
            <div className="totum-mem-header-text">
              <h1 className="totum-settings-h1">What Totum knows about you</h1>
              <p className="totum-settings-lead">
                Only what you told it or approved. Encrypted on this laptop.
              </p>
            </div>
            <div className="totum-mem-header-actions">
              <button type="button" className="totum-mem-outline-btn" onClick={onImport}>
                Import from Claude or ChatGPT
              </button>
              <button type="button" className="totum-mem-outline-btn" onClick={onExport}>
                Export
              </button>
            </div>
          </div>

          {suggestion && (
            <section aria-labelledby={suggestHeadingId} className="totum-mem-suggest">
              <div className="totum-mem-suggest-avatar" aria-hidden="true">
                <Eyes mood="hello" scale={0.5} bg="transparent" reducedMotion={isReducedMotion} />
              </div>
              <div className="totum-mem-suggest-body">
                <h2 id={suggestHeadingId} className="totum-mem-suggest-title">
                  {suggestion.heading ?? "A suggestion from this week"}
                </h2>
                <div className="totum-mem-suggest-text">{suggestion.text}</div>
              </div>
              <div className="totum-mem-suggest-actions">
                <button
                  type="button"
                  className="totum-mem-btn-teal"
                  onClick={() => onAcceptSuggestion?.(suggestion.id)}
                >
                  Save it
                </button>
                <button
                  type="button"
                  className="totum-mem-outline-btn"
                  onClick={() => onDismissSuggestion?.(suggestion.id)}
                >
                  Not now
                </button>
                <button
                  type="button"
                  className="totum-mem-btn-ghost"
                  onClick={() => onNeverSuggestion?.(suggestion.id)}
                >
                  Never
                </button>
              </div>
            </section>
          )}

          <section aria-labelledby={aboutHeadingId} className="totum-settings-card">
            <div className="totum-mem-about-head">
              <h2 id={aboutHeadingId} className="totum-settings-h2">
                About you
              </h2>
              {onRedoSetup && (
                <button type="button" className="totum-mem-redo-btn" onClick={onRedoSetup}>
                  Redo setup
                </button>
              )}
            </div>
            <div className="totum-mem-about-grid">
              {aboutYou.map((field) => (
                <div key={field.id} className="totum-mem-about-tile">
                  <div className="totum-mem-about-label">{field.label}</div>
                  <div className="totum-mem-about-value">{field.value}</div>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby={listHeadingId} className="totum-settings-card totum-mem-list-card">
            <div className="totum-mem-list-head">
              <h2 id={listHeadingId} className="totum-settings-h2 totum-mem-list-title">
                {countHeading}
              </h2>
              <label htmlFor={searchId} className="totum-sr-only">
                Search memories
              </label>
              <input
                id={searchId}
                type="search"
                className="totum-mem-search"
                placeholder="Search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            {filteredMemories.length === 0 ? (
              <div className="totum-mem-empty">
                {memories.length === 0
                  ? "No saved memories yet."
                  : `No memories match "${trimmedQuery}".`}
              </div>
            ) : (
              filteredMemories.map((item) => {
                const isEditing = editingId === item.id;
                return (
                  <div key={item.id} className="totum-mem-row" data-testid="totum-memory-row">
                    <div className="totum-mem-row-body">
                      {isEditing ? (
                        <div className="totum-mem-row-edit">
                          <input
                            type="text"
                            className="totum-mem-row-input"
                            aria-label="Edit memory text"
                            value={editDraft}
                            onChange={(event) => setEditDraft(event.target.value)}
                            onKeyDown={(event) => handleEditKeyDown(event, item.id)}
                          />
                          <button
                            type="button"
                            className="totum-ob-fact-save"
                            onClick={() => commitEdit(item.id)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="totum-ob-fact-cancel"
                            onClick={cancelEdit}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="totum-mem-row-text">{item.text}</div>
                          <div className="totum-mem-row-meta">{formatMeta(item)}</div>
                        </>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="totum-mem-row-actions">
                        <button
                          type="button"
                          className="totum-mem-icon-btn"
                          aria-label={item.pinned ? "Unpin" : "Pin"}
                          aria-pressed={item.pinned}
                          onClick={() => onTogglePin(item.id)}
                        >
                          <PinIcon pinned={item.pinned} />
                        </button>
                        <button
                          type="button"
                          className="totum-mem-icon-btn"
                          aria-label="Edit memory"
                          onClick={() => startEdit(item)}
                        >
                          <PencilIcon />
                        </button>
                        <button
                          type="button"
                          className="totum-mem-icon-btn"
                          aria-label="Forget memory"
                          onClick={() => onForgetMemory(item.id)}
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>

          <div className="totum-mem-footer">
            <div className="totum-mem-footer-note">
              For each request Totum shares only the few notes that matter with the model. Nothing
              read from files, web pages or email becomes a memory without you.
            </div>
            {!confirmingWipe && (
              <button
                type="button"
                className="totum-mem-danger-btn"
                onClick={() => setConfirmingWipe(true)}
              >
                Forget everything
              </button>
            )}
          </div>

          {confirmingWipe && (
            <div
              role="alertdialog"
              aria-labelledby={confirmHeadingId}
              className="totum-mem-confirm-box"
            >
              <h3 id={confirmHeadingId} className="totum-mem-confirm-title">
                Forget everything?
              </h3>
              <p className="totum-mem-confirm-desc">
                {`This erases all saved memories and profile notes. Type ${FORGET_CONFIRM_WORD} to confirm.`}
              </p>
              <div className="totum-mem-confirm-controls">
                <input
                  type="text"
                  className="totum-mem-confirm-input"
                  aria-label={`Type ${FORGET_CONFIRM_WORD} to confirm`}
                  placeholder={`Type ${FORGET_CONFIRM_WORD}`}
                  value={confirmText}
                  onChange={(event) => setConfirmText(event.target.value)}
                  onKeyDown={handleConfirmKeyDown}
                />
                <button
                  type="button"
                  className="totum-mem-danger-solid"
                  disabled={!wipeReady}
                  onClick={handleConfirmWipe}
                >
                  Confirm forget everything
                </button>
                <button
                  type="button"
                  className="totum-mem-outline-btn"
                  onClick={closeWipeConfirm}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
