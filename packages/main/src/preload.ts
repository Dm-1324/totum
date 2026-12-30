// Preload for the sandboxed renderer. Exposes exactly one named function per
// action as window.totum; never ipcRenderer itself or a generic send.
import {
  AUDIT_LIST,
  AUDIT_UNDO,
  type AuditListReply,
  type AuditUndoReply,
  CHAT_RESET,
  CHAT_SEND,
  type ChatResetReply,
  type ChatSendReply,
  GRANTS_LIST,
  GRANTS_REVOKE,
  HOTKEY_STATUS,
  type HotkeyStatusReply,
  ISLAND_LOOK,
  ISLAND_OPEN,
  ISLAND_SIZE,
  ISLAND_STEP,
  type IslandReply,
  LOG_OPEN,
  PERMISSION_SHOWN,
  TASK_STOP,
  SPEECH_CHANGED,
  SPEECH_GET,
  SPEECH_SET,
  SPEECH_STOP,
  type SpeechReply,
  MODELS_CANCEL,
  MODELS_DOWNLOAD,
  MODELS_GET,
  MODELS_STATE,
  type ModelsReply,
  VOICE_GET,
  VOICE_HEARD,
  VOICE_STATE,
  type VoiceGetReply,
  type GrantsListReply,
  type GrantsRevokeReply,
  PERMISSION_ANSWER,
  PERMISSION_ASK,
  PERMISSION_CLOSED,
  type PermissionAnswerReply,
  type TotumApi,
} from "@totum/shared";
import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";

/** Subscribes to a main -> ui event, handing the page only the payload (never the event or its sender). */
function subscribe(channel: string, listener: (payload: unknown) => void): () => void {
  const wrapped = (_event: IpcRendererEvent, payload: unknown) => listener(payload);
  ipcRenderer.on(channel, wrapped);
  return () => {
    ipcRenderer.removeListener(channel, wrapped);
  };
}

const api: TotumApi = {
  sendMessage: (text) => ipcRenderer.invoke(CHAT_SEND, { text }) as Promise<ChatSendReply>,
  resetConversation: () => ipcRenderer.invoke(CHAT_RESET, {}) as Promise<ChatResetReply>,
  onPermissionAsk: (listener) => subscribe(PERMISSION_ASK, listener),
  onPermissionClosed: (listener) => subscribe(PERMISSION_CLOSED, listener),
  answerPermission: (id, decision) =>
    ipcRenderer.invoke(PERMISSION_ANSWER, { id, decision }) as Promise<PermissionAnswerReply>,
  listAudit: () => ipcRenderer.invoke(AUDIT_LIST, {}) as Promise<AuditListReply>,
  undo: (entryId) => ipcRenderer.invoke(AUDIT_UNDO, { entryId }) as Promise<AuditUndoReply>,
  listGrants: () => ipcRenderer.invoke(GRANTS_LIST, {}) as Promise<GrantsListReply>,
  revokeGrant: (capability, scope) =>
    ipcRenderer.invoke(GRANTS_REVOKE, { capability, scope }) as Promise<GrantsRevokeReply>,
  onStep: (listener) => subscribe(ISLAND_STEP, listener),
  onLook: (listener) => subscribe(ISLAND_LOOK, listener),
  onOpen: (listener) => subscribe(ISLAND_OPEN, listener),
  setIslandSize: (size) => ipcRenderer.invoke(ISLAND_SIZE, size) as Promise<IslandReply>,
  openLog: () => ipcRenderer.invoke(LOG_OPEN, {}) as Promise<IslandReply>,
  hotkeyStatus: () => ipcRenderer.invoke(HOTKEY_STATUS, {}) as Promise<HotkeyStatusReply>,
  stopTask: () => ipcRenderer.invoke(TASK_STOP, {}) as Promise<IslandReply>,
  askShown: (id) => ipcRenderer.invoke(PERMISSION_SHOWN, { id }) as Promise<IslandReply>,
  getSpeakReplies: () => ipcRenderer.invoke(SPEECH_GET, {}) as Promise<SpeechReply>,
  setSpeakReplies: (on) => ipcRenderer.invoke(SPEECH_SET, { on }) as Promise<SpeechReply>,
  stopSpeech: () => ipcRenderer.invoke(SPEECH_STOP, {}) as Promise<IslandReply>,
  onSpeaking: (listener) => subscribe(SPEECH_CHANGED, listener),
  getVoice: () => ipcRenderer.invoke(VOICE_GET, {}) as Promise<VoiceGetReply>,
  onVoice: (listener) => subscribe(VOICE_STATE, listener),
  onHeard: (listener) => subscribe(VOICE_HEARD, listener),
  getModels: () => ipcRenderer.invoke(MODELS_GET, {}) as Promise<ModelsReply>,
  downloadModels: () => ipcRenderer.invoke(MODELS_DOWNLOAD, {}) as Promise<ModelsReply>,
  cancelModels: () => ipcRenderer.invoke(MODELS_CANCEL, {}) as Promise<ModelsReply>,
  onModels: (listener) => subscribe(MODELS_STATE, listener),
};

contextBridge.exposeInMainWorld("totum", api);
