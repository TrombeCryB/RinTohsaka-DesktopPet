type CursorPosition = { normX: number; normY: number; cursor: { x: number; y: number } };
import type { ModelInfo, ModelData } from './models';
import { contextBridge, ipcRenderer } from 'electron';

export interface RinBridge {
  models: () => Promise<ModelInfo[]>;
  importModel: () => Promise<string>;
  removeModel: (id: string) => Promise<void>;
  modelData: (id: string) => Promise<ModelData>;
  setIgnoreMouseEvents: (ignore: boolean) => void;
  startDrag: () => void;
  moveDrag: () => void;
  endDrag: () => void;
  moveWindowBy: (dx: number, dy: number) => void;
  setWindowScale: (scale: number) => void;
  setAlwaysOnTop: (onTop: boolean) => void;
  setOpenAtLogin: (enabled: boolean) => void;
  hideWindow: () => void;
  showWindow: () => void;
  getSettings: () => Promise<Record<string, unknown>>;
  saveSettings: (patch: Record<string, unknown>) => Promise<void>;
  getApiInfo: () => Promise<{ host: string; port: number; token: string }>;
  synthesizeColabTts: (req: {
    endpoint: string;
    text: string;
    speaker: string;
    language: string;
  }) => Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }>;
  pickFile: (opts?: { title?: string; filters?: { name: string; extensions: string[] }[] }) => Promise<string>;
  pickDirectory: (opts?: { title?: string }) => Promise<string>;
  getAiRuntimeStatus: () => Promise<{ llamaRunning: boolean; localTtsRunning: boolean }>;
  startLocalLlama: (cfg?: Record<string, unknown>) => Promise<{ ok: boolean; endpoint?: string; error?: string }>;
  stopLocalLlama: () => Promise<{ ok: boolean }>;
  startLocalTts: (cfg?: Record<string, unknown>) => Promise<{ ok: boolean; status?: any; error?: string }>;
  stopLocalTts: () => Promise<{ ok: boolean }>;
  getAiTelemetryPreview: () => Promise<{ ok: boolean; telemetry?: any; error?: string }>;
  testAiConnection: (
    cfgOverride?: Record<string, unknown>,
  ) => Promise<{
    ok: boolean;
    latencyMs: number;
    model: string;
    replyJp?: string;
    replyCn?: string;
    error?: string;
  }>;
  runAiChat: (req: {
    userMessage?: string;
    requestScreen?: boolean;
    requestTelemetry?: boolean;
    source?: 'auto_observe' | 'manual_observe' | 'chat';
    cfgOverride?: Record<string, unknown>;
  }) => Promise<any>;
  listDialogueHistory: (
    limit?: number,
  ) => Promise<{
    entries: any[];
    stats: { total: number; starred: number; unvoiced: number; observeCount: number };
    filePath: string;
  }>;
  toggleHistoryStar: (id: string) => Promise<{ entry: any; stats: any }>;
  updateHistoryText: (req: {
    id: string;
    replyJp: string;
    replyCn: string;
  }) => Promise<{ entry: any; stats: any }>;
  deleteHistoryEntry: (id: string) => Promise<{ ok: boolean; stats: any }>;
  clearDialogueHistory: (keepStarred?: boolean) => Promise<{ removed: number; stats: any }>;
  openHistoryFolder: () => Promise<{ ok: boolean; filePath: string }>;
  exportTtsCorpus: (opts?: {
    onlyStarred?: boolean;
    excludeAlreadyVoiced?: boolean;
  }) => Promise<{ ok: boolean; canceled?: boolean; count: number; filePath?: string; error?: string }>;
  loadCustomVoicePack: (
    dir?: string,
  ) => Promise<{ ok: boolean; count: number; entries: any[]; packDir: string; error?: string }>;
  readCustomVoiceAudio: (
    voiceId: string,
  ) => Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }>;
  reportStatus: (status: Record<string, unknown>) => void;
  updateBubble: (state: {
    visible: boolean;
    text: string;
    textCn?: string;
    tag?: string;
    isError?: boolean;
    viewMode?: 'full' | 'bust';
    bgOpacity?: number;
  }) => void;
  dismissBubble: () => void;
  reportBubbleHeight: (height: number, seq: number) => void;
  onBubbleDismissed: (cb: () => void) => () => void;
  onBubbleRender: (
    cb: (payload: {
      text: string;
      textCn?: string;
      tag?: string;
      isError?: boolean;
      bgOpacity?: number;
      seq: number;
    }) => void,
  ) => () => void;
  onBubblePlacement: (cb: (info: { placement: string; tailOffsetPx: number }) => void) => () => void;
  onGlobalCursor: (cb: (pos: CursorPosition) => void) => () => void;
  onAgentCommand: (cb: (msg: { cmd: string; payload: Record<string, unknown> }) => void) => () => void;
  onToggleControls: (cb: () => void) => () => void;
  onClickThroughChanged: (cb: (locked: boolean) => void) => () => void;
  onStatusChipChanged: (cb: (visible: boolean) => void) => () => void;
  onQuickPillsChanged: (cb: (visible: boolean) => void) => () => void;
}

const bridge: RinBridge = {
  models: () => ipcRenderer.invoke('models:list'),
  importModel: () => ipcRenderer.invoke('models:pick'),
  removeModel: (id) => ipcRenderer.invoke('models:remove', id),
  modelData: (id) => ipcRenderer.invoke('models:data', id),
  setIgnoreMouseEvents: (ignore) => ipcRenderer.send('pet:ignore-mouse', ignore),
  startDrag: () => ipcRenderer.send('pet:drag-start'),
  moveDrag: () => ipcRenderer.send('pet:drag-move'),
  endDrag: () => ipcRenderer.send('pet:drag-end'),
  moveWindowBy: (dx, dy) => ipcRenderer.send('pet:move-by', { dx, dy }),
  setWindowScale: (scale) => ipcRenderer.send('pet:set-scale', scale),
  setAlwaysOnTop: (onTop) => ipcRenderer.send('pet:set-always-on-top', onTop),
  setOpenAtLogin: (enabled) => ipcRenderer.send('pet:set-open-at-login', enabled),
  hideWindow: () => ipcRenderer.send('pet:hide'),
  showWindow: () => ipcRenderer.send('pet:show'),
  getSettings: () => ipcRenderer.invoke('pet:get-settings'),
  saveSettings: (patch) => ipcRenderer.invoke('pet:save-settings', patch),
  getApiInfo: () => ipcRenderer.invoke('pet:get-api-info'),
  synthesizeColabTts: (req) => ipcRenderer.invoke('pet:colab-tts', req),
  pickFile: (opts) => ipcRenderer.invoke('pet:pick-file', opts),
  pickDirectory: (opts) => ipcRenderer.invoke('pet:pick-directory', opts),
  getAiRuntimeStatus: () => ipcRenderer.invoke('pet:ai-runtime-status'),
  startLocalLlama: (cfg) => ipcRenderer.invoke('pet:ai-start-llama', cfg),
  stopLocalLlama: () => ipcRenderer.invoke('pet:ai-stop-llama'),
  startLocalTts: (cfg) => ipcRenderer.invoke('pet:ai-start-local-tts', cfg),
  stopLocalTts: () => ipcRenderer.invoke('pet:ai-stop-local-tts'),
  getAiTelemetryPreview: () => ipcRenderer.invoke('pet:ai-telemetry-preview'),
  testAiConnection: (cfgOverride) => ipcRenderer.invoke('pet:ai-test-connection', cfgOverride),
  runAiChat: (req) => ipcRenderer.invoke('pet:ai-chat', req),
  listDialogueHistory: (limit) => ipcRenderer.invoke('pet:history-list', limit),
  toggleHistoryStar: (id) => ipcRenderer.invoke('pet:history-toggle-star', id),
  updateHistoryText: (req) => ipcRenderer.invoke('pet:history-update-text', req),
  deleteHistoryEntry: (id) => ipcRenderer.invoke('pet:history-delete', id),
  clearDialogueHistory: (keepStarred = true) => ipcRenderer.invoke('pet:history-clear', keepStarred),
  openHistoryFolder: () => ipcRenderer.invoke('pet:history-open-folder'),
  exportTtsCorpus: (opts) => ipcRenderer.invoke('pet:history-export-tts', opts),
  loadCustomVoicePack: (dir) => ipcRenderer.invoke('pet:load-custom-voice-pack', dir),
  readCustomVoiceAudio: (voiceId) => ipcRenderer.invoke('pet:read-custom-voice-audio', voiceId),
  reportStatus: (status) => ipcRenderer.send('pet:status-report', status),
  updateBubble: (state) => ipcRenderer.send('pet:bubble-update', state),
  dismissBubble: () => ipcRenderer.send('bubble:dismissed'),
  reportBubbleHeight: (height, seq) => ipcRenderer.send('bubble:measured', { height, seq }),
  onBubbleDismissed: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('pet:bubble-dismissed', listener);
    return () => ipcRenderer.removeListener('pet:bubble-dismissed', listener);
  },
  onBubbleRender: (cb) => {
    const listener = (
      _e: unknown,
      payload: { text: string; textCn?: string; tag?: string; isError?: boolean; bgOpacity?: number; seq: number },
    ) => cb(payload);
    ipcRenderer.on('bubble:render', listener);
    return () => ipcRenderer.removeListener('bubble:render', listener);
  },
  onBubblePlacement: (cb) => {
    const listener = (_e: unknown, info: { placement: string; tailOffsetPx: number }) => cb(info);
    ipcRenderer.on('bubble:placement', listener);
    return () => ipcRenderer.removeListener('bubble:placement', listener);
  },
  onGlobalCursor: (cb) => {
    const listener = (_e: unknown, pos: CursorPosition) => cb(pos);
    ipcRenderer.on('pet:global-cursor', listener);
    return () => ipcRenderer.removeListener('pet:global-cursor', listener);
  },
  onAgentCommand: (cb) => {
    const listener = (_e: unknown, msg: { cmd: string; payload: Record<string, unknown> }) => cb(msg);
    ipcRenderer.on('pet:agent-command', listener);
    return () => ipcRenderer.removeListener('pet:agent-command', listener);
  },
  onToggleControls: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('pet:toggle-controls', listener);
    return () => ipcRenderer.removeListener('pet:toggle-controls', listener);
  },
  onClickThroughChanged: (cb) => {
    const listener = (_e: unknown, locked: boolean) => cb(locked);
    ipcRenderer.on('pet:click-through-changed', listener);
    return () => ipcRenderer.removeListener('pet:click-through-changed', listener);
  },
  onStatusChipChanged: (cb) => {
    const listener = (_e: unknown, visible: boolean) => cb(visible);
    ipcRenderer.on('pet:status-chip-changed', listener);
    return () => ipcRenderer.removeListener('pet:status-chip-changed', listener);
  },
  onQuickPillsChanged: (cb) => {
    const listener = (_e: unknown, visible: boolean) => cb(visible);
    ipcRenderer.on('pet:quick-pills-changed', listener);
    return () => ipcRenderer.removeListener('pet:quick-pills-changed', listener);
  },
};

contextBridge.exposeInMainWorld('rin', bridge);
