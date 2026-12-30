import type { Scope } from "./capability.js";
import type { ChatResetReply, ChatSendReply } from "./ipc/chat.js";
import type { HotkeyStatusReply, IslandReply, IslandSize } from "./ipc/island.js";
import type {
  AuditListReply,
  AuditUndoReply,
  GrantsListReply,
  GrantsRevokeReply,
  PermissionAnswerReply,
  SpeechReply,
} from "./ipc/ui.js";
import type { ModelsReply, VoiceGetReply } from "./ipc/voice.js";
import type { PermissionDecision } from "./permission.js";

/**
 * What the preload exposes to the renderer as `window.totum`. One named,
 * typed function per action; never a generic send(channel, data).
 * Event payloads arrive unvalidated: the UI parses them with the shared schemas.
 */
export interface TotumApi {
  sendMessage(text: string): Promise<ChatSendReply>;
  /** Starts a new conversation: the agent forgets everything said and read so far. */
  resetConversation(): Promise<ChatResetReply>;
  /** Calls `listener` for each permission question from host. Returns an unsubscribe function. */
  onPermissionAsk(listener: (payload: unknown) => void): () => void;
  /** Calls `listener` when a question is over without this window answering it. */
  onPermissionClosed(listener: (payload: unknown) => void): () => void;
  answerPermission(id: string, decision: PermissionDecision): Promise<PermissionAnswerReply>;
  listAudit(): Promise<AuditListReply>;
  undo(entryId: number): Promise<AuditUndoReply>;
  listGrants(): Promise<GrantsListReply>;
  revokeGrant(capability: string, scope: Scope): Promise<GrantsRevokeReply>;
  /** What the running task is doing now. */
  onStep(listener: (payload: unknown) => void): () => void;
  /** Where the eyes should look (the cursor, which only main can see). */
  onLook(listener: (payload: unknown) => void): () => void;
  /** The hotkey or tray asked for the open view. */
  onOpen(listener: (payload: unknown) => void): () => void;
  setIslandSize(size: IslandSize): Promise<IslandReply>;
  openLog(): Promise<IslandReply>;
  hotkeyStatus(): Promise<HotkeyStatusReply>;
  stopTask(): Promise<IslandReply>;
  /** A permission question is on screen now. */
  askShown(id: string): Promise<IslandReply>;
  getSpeakReplies(): Promise<SpeechReply>;
  setSpeakReplies(on: boolean): Promise<SpeechReply>;
  stopSpeech(): Promise<IslandReply>;
  /** Totum started or stopped speaking. */
  onSpeaking(listener: (payload: unknown) => void): () => void;
  /** The microphone and what it is open for. */
  getVoice(): Promise<VoiceGetReply>;
  onVoice(listener: (payload: unknown) => void): () => void;
  /** The user said something: send it like a typed message. */
  onHeard(listener: (payload: unknown) => void): () => void;
  /** The speech models: are they here, and fetch them. */
  getModels(): Promise<ModelsReply>;
  downloadModels(): Promise<ModelsReply>;
  cancelModels(): Promise<ModelsReply>;
  onModels(listener: (payload: unknown) => void): () => void;
}
