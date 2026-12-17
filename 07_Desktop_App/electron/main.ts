import { ModelLibrary } from './models';
let library: ModelLibrary;
/**
 * Project RIN — Electron Main Process (Section 16, 17, 18, 19)
 * Frameless transparent always-on-top desktop pet with precision click-through,
 * global cursor gaze tracking, system tray, shortcuts, persistence, local HTTP/WS API,
 * and optional live Colab Qwen3-TTS Gradio bridge.
 */

import {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  ipcMain,
  screen,
  nativeImage,
  dialog,
  shell,
} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { LocalAgentApiServer } from './apiServer';
import { AiBrainManager, DEFAULT_AI_BRAIN_CONFIG, type AiBrainConfig } from './aiBrain';
import { computeBubbleBounds } from './bubbleLayout';
import { DialogueHistoryStore, type DialogueSource } from './dialogueHistory';
import { CustomVoicePackLoader, loadBuiltInVoiceBank, type LoadedVoiceBankEntry } from './customVoicePack';

interface PersistedSettings {
  x?: number;
  y?: number;
  scale: number;
  viewMode: 'full' | 'bust';
  showStatusChip: boolean;
  showQuickPills: boolean;
  skinId: string;
  alwaysOnTop: boolean;
  clickThroughLocked: boolean;
  muted: boolean;
  volume: number;
  bubbleOpacity: number;
  fpsMode: 60 | 30 | 15;
  openAtLogin: boolean;
  autoVoiceOnExpression: boolean;
  colabGradioUrl: string;
  apiPort: number;
  aiBrain: AiBrainConfig;
}

const DEFAULT_SETTINGS: PersistedSettings = {
  scale: 1.0,
  viewMode: 'full',
  showStatusChip: false,
  showQuickPills: true,
  skinId: 'default',
  alwaysOnTop: true,
  clickThroughLocked: false,
  muted: false,
  volume: 0.88,
  bubbleOpacity: 0.82,
  fpsMode: 60,
  openAtLogin: false,
  autoVoiceOnExpression: true,
  colabGradioUrl: '',
  apiPort: 38474,
  aiBrain: { ...DEFAULT_AI_BRAIN_CONFIG },
};

const BASE_W = 460;
const BASE_H = 660;
const BUBBLE_WIDTH = 316;

let win: BrowserWindow | null = null;
let bubbleWin: BrowserWindow | null = null;
let bubbleReady = false;
let bubbleSeq = 0;
let bubbleMeasuredHeight = 110;
let bubbleState: {
  visible: boolean;
  text: string;
  textCn: string;
  tag: string;
  isError: boolean;
  viewMode: 'full' | 'bust';
  bgOpacity: number;
} = {
  visible: false,
  text: '',
  textCn: '',
  tag: 'RIN',
  isError: false,
  viewMode: 'full',
  bgOpacity: 0.82,
};
let pendingBubblePayload: {
  text: string;
  textCn: string;
  tag: string;
  isError: boolean;
  bgOpacity: number;
  seq: number;
} | null = null;
let tray: Tray | null = null;
let apiServer: LocalAgentApiServer | null = null;
const aiBrain = new AiBrainManager();
let historyStore: DialogueHistoryStore | null = null;
const customVoicePack = new CustomVoicePackLoader();
let builtInVoiceBankCache: LoadedVoiceBankEntry[] | null = null;

function getHistoryStore(): DialogueHistoryStore {
  if (!historyStore) {
    historyStore = new DialogueHistoryStore(path.join(app.getPath('userData'), 'ai-dialogue-history.jsonl'));
  }
  return historyStore;
}

function getMergedVoiceBank(): LoadedVoiceBankEntry[] {
  if (!builtInVoiceBankCache) {
    builtInVoiceBankCache = loadBuiltInVoiceBank(path.resolve(__dirname, '..'));
  }
  const customEntries: LoadedVoiceBankEntry[] = customVoicePack
    .getEntries()
    .filter((v) => v.sourceTag !== '本地音频')
    .map((v) => ({
      id: v.id,
      source: 'custom_pack',
      expression: v.expression,
      situations: v.situations,
      subtitle: v.subtitle,
      subtitleCn: v.subtitleCn,
      duration: v.duration,
    }));
  return [...customEntries, ...builtInVoiceBankCache];
}
let cursorTimer: NodeJS.Timeout | null = null;
let saveMoveTimer: NodeJS.Timeout | null = null;
let currentWinW = BASE_W;
let currentWinH = BASE_H;
let dragAnchor: { cursorX: number; cursorY: number; winX: number; winY: number } | null = null;
let settings: PersistedSettings = { ...DEFAULT_SETTINGS };
let latestRendererStatus: Record<string, unknown> = {
  coreState: 'Idle',
  skinId: 'default',
  expression: 'Neutral',
  motion: 'idle',
  fps: 60,
};

function settingsPath(): string {
  return path.join(app.getPath('userData'), 'rin-settings.json');
}

function loadSettings(): PersistedSettings {
  try {
    const raw = fs.readFileSync(settingsPath(), 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      aiBrain: { ...DEFAULT_AI_BRAIN_CONFIG, ...(parsed?.aiBrain || {}) },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, aiBrain: { ...DEFAULT_AI_BRAIN_CONFIG } };
  }
}

function saveSettings(): void {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), { mode: 0o600 });
  } catch {}
}

function iconPath(name: string): string {
  const built = path.join(__dirname, '../dist/icons', name);
  return fs.existsSync(built) ? built : path.join(__dirname, '../public/icons', name);
}

function createTrayIcon(): Electron.NativeImage {
  // Electron loads the sibling @2x representation for Retina displays.
  const portrait = nativeImage.createFromPath(iconPath('tray.png'));
  portrait.setTemplateImage(false);
  return portrait;
}

function resolveWindowIconPath(): string | undefined {
  const icon = iconPath('app.png');
  return fs.existsSync(icon) ? icon : undefined;
}

function ensureBubbleWindow(): BrowserWindow {
  if (bubbleWin && !bubbleWin.isDestroyed()) return bubbleWin;
  bubbleReady = false;
  bubbleWin = new BrowserWindow({
    width: BUBBLE_WIDTH,
    height: bubbleMeasuredHeight,
    show: false,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    alwaysOnTop: settings.alwaysOnTop,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  if (process.platform === 'darwin') {
    bubbleWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    bubbleWin.setAlwaysOnTop(settings.alwaysOnTop, 'floating', 1);
  }

  bubbleWin.webContents.on('did-finish-load', () => {
    bubbleReady = true;
    if (pendingBubblePayload && bubbleWin && !bubbleWin.isDestroyed()) {
      const payload = pendingBubblePayload;
      pendingBubblePayload = null;
      bubbleWin.webContents.send('bubble:render', payload);
    }
  });

  bubbleWin.on('closed', () => {
    bubbleWin = null;
    bubbleReady = false;
  });

  const devUrl = process.env.RIN_DEV_URL;
  if (devUrl) {
    bubbleWin.loadURL(`${devUrl.replace(/\/$/, '')}/bubble.html`);
  } else {
    const distBubble = path.join(__dirname, '../dist/bubble.html');
    const pubBubble = path.join(__dirname, '../public/bubble.html');
    bubbleWin.loadFile(fs.existsSync(distBubble) ? distBubble : pubBubble);
  }
  return bubbleWin;
}

function hideBubbleWindow(): void {
  if (bubbleWin && !bubbleWin.isDestroyed() && bubbleWin.isVisible()) {
    bubbleWin.hide();
  }
}

function repositionBubbleWindow(showIfActive = false): void {
  if (!win || win.isDestroyed() || !bubbleWin || bubbleWin.isDestroyed()) return;
  if (!bubbleState.visible || !win.isVisible()) {
    hideBubbleWindow();
    return;
  }
  const petBounds = win.getBounds();
  const workArea = screen.getDisplayMatching(petBounds).workArea;
  const layout = computeBubbleBounds(
    petBounds,
    workArea,
    BUBBLE_WIDTH,
    bubbleMeasuredHeight,
    bubbleState.viewMode,
  );
  bubbleWin.setResizable(true);
  bubbleWin.setBounds({ x: layout.x, y: layout.y, width: layout.width, height: layout.height }, false);
  bubbleWin.setResizable(false);
  bubbleWin.setIgnoreMouseEvents(settings.clickThroughLocked, { forward: true });
  if (bubbleReady) {
    bubbleWin.webContents.send('bubble:placement', {
      placement: layout.placement,
      tailOffsetPx: layout.tailOffsetPx,
    });
  }
  if (showIfActive) {
    if (!bubbleWin.isVisible()) {
      bubbleWin.showInactive();
    }
    bubbleWin.moveTop();
  }
}

function applyWindowSizeForScale(scale: number): void {
  if (!win || win.isDestroyed()) return;
  const clamped = Math.max(0.55, Math.min(1.8, scale));
  const w = Math.round(BASE_W * clamped);
  const h = Math.round(BASE_H * clamped);
  if (w === currentWinW && h === currentWinH) return;
  const b = win.getBounds();
  // Anchor bottom-center when scaling and keep inside current display workArea cleanly!
  const disp = screen.getDisplayMatching(b);
  const work = disp.workArea;
  let nx = Math.round(b.x + (b.width - w) / 2);
  let ny = Math.round(b.y + (b.height - h));
  nx = Math.max(work.x, Math.min(work.x + work.width - w, nx));
  ny = Math.max(work.y, Math.min(work.y + work.height - h, ny));

  currentWinW = w;
  currentWinH = h;
  // Release min/max & resizable constraints before setBounds so macOS Cocoa NEVER clamps or corrupts window geometry!
  win.setResizable(true);
  win.setMinimumSize(200, 280);
  win.setMaximumSize(1800, 2400);
  win.setBounds({ x: nx, y: ny, width: w, height: h }, false);
  win.setMinimumSize(w, h);
  win.setMaximumSize(w, h);
  win.setResizable(false);
  settings.x = nx;
  settings.y = ny;
  if (bubbleState.visible) repositionBubbleWindow(false);
}

function createMainWindow(): void {
  const display = screen.getPrimaryDisplay();
  const work = display.workArea;
  const w = Math.round(BASE_W * settings.scale);
  const h = Math.round(BASE_H * settings.scale);
  currentWinW = w;
  currentWinH = h;

  // Validate saved coordinates exist on any connected display
  let x = settings.x ?? Math.max(work.x, work.x + work.width - w - 520);
  let y = settings.y ?? work.y + work.height - h - 12;
  const allDisplays = screen.getAllDisplays();
  const onAnyDisplay = allDisplays.some((d) => {
    const b = d.bounds;
    return x + w > b.x + 40 && x < b.x + b.width - 40 && y + h > b.y + 40 && y < b.y + b.height - 40;
  });
  if (!onAnyDisplay) {
    x = work.x + work.width - w - 520;
    y = work.y + work.height - h - 12;
  }

  const windowIcon = resolveWindowIconPath();
  if (process.platform === 'darwin' && !app.isPackaged && windowIcon && app.dock) {
    try {
      app.dock.setIcon(windowIcon);
    } catch {}
  }

  win = new BrowserWindow({
    x,
    y,
    width: w,
    height: h,
    icon: windowIcon,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    minWidth: w,
    minHeight: h,
    maxWidth: w,
    maxHeight: h,
    alwaysOnTop: settings.alwaysOnTop,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  if (process.platform === 'darwin') {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    win.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
  }

  // Load Vite dev server or production dist
  const devUrl = process.env.RIN_DEV_URL;
  if (devUrl) {
    win.loadURL(devUrl);
  } else {
    win.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  win.on('moved', () => {
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds();
    settings.x = b.x;
    settings.y = b.y;
    if (bubbleState.visible) repositionBubbleWindow(false);
    if (saveMoveTimer) clearTimeout(saveMoveTimer);
    saveMoveTimer = setTimeout(() => saveSettings(), 220);
  });

  win.on('hide', () => {
    hideBubbleWindow();
  });

  win.on('show', () => {
    if (bubbleState.visible) repositionBubbleWindow(true);
  });

  win.on('closed', () => {
    win = null;
    if (bubbleWin && !bubbleWin.isDestroyed()) {
      bubbleWin.destroy();
    }
    bubbleWin = null;
  });

  // Global mouse gaze polling (30 Hz) — works even when click-through is enabled!
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible()) return;
    try {
      const pt = screen.getCursorScreenPoint();
      const b = win.getBounds();
      const headCx = b.x + b.width * 0.5;
      const headCy = b.y + b.height * 0.24;
      const normX = Math.max(-1, Math.min(1, (pt.x - headCx) / 520));
      const normY = Math.max(-1, Math.min(1, (headCy - pt.y) / 420));
      const zoom = win.webContents.getZoomFactor();
      win.webContents.send('pet:global-cursor', {
        normX, normY, cursor: { x: (pt.x - b.x) / zoom, y: (pt.y - b.y) / zoom },
      });
    } catch {}
  }, 33);
}

function sendAgentCmd(cmd: string, payload: Record<string, unknown>): void {
  if (win && !win.isDestroyed()) {
    win.webContents.send('pet:agent-command', { cmd, payload });
  }
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const skinItems = library.list().map(({ id, nameCn: label }) => ({
    label,
    type: 'radio' as const,
    checked: settings.skinId === id,
    click: () => {
      settings.skinId = id;
      saveSettings();
      sendAgentCmd('skin', { skinId: id });
      rebuildTrayMenu();
    },
  }));

  const exprItems = [
    'Neutral',
    'Smile',
    'Tsundere',
    'Embarrassed',
    'Thinking',
    'Focused',
    'Happy',
    'Laugh',
    'Surprised',
    'Annoyed',
    'Angry',
    'Sleepy',
    'Smirk',
    'Crying',
  ].map((expr) => ({
    label: expr,
    click: () => sendAgentCmd('expression', { expression: expr, playVoice: true }),
  }));

  const menu = Menu.buildFromTemplate([
    { label: 'Project RIN — 远坂凛', enabled: false },
    { type: 'separator' },
    {
      label: '打开控制面板 / 换装与设置',
      click: () => {
        if (win && !win.isDestroyed()) {
          win.show();
          win.webContents.send('pet:toggle-controls');
        }
      },
    },
    { label: '切换模型', enabled: !!skinItems.length, submenu: skinItems },
    { label: '快速表情 + 语音', submenu: exprItems },
    {
      label: '问候',
      click: () => sendAgentCmd('speak', { text: '先把手头的事理清楚吧。我陪你。', expression: 'Smile' }),
    },
    { type: 'separator' },
    {
      label: '始终置顶',
      type: 'checkbox',
      checked: settings.alwaysOnTop,
      click: (item) => {
        settings.alwaysOnTop = item.checked;
        saveSettings();
        if (win && !win.isDestroyed()) win.setAlwaysOnTop(settings.alwaysOnTop, 'floating');
      },
    },
    {
      label: '显示左下角状态条 (动作/表情/帧率)',
      type: 'checkbox',
      checked: settings.showStatusChip,
      click: (item) => {
        settings.showStatusChip = item.checked;
        saveSettings();
        if (win && !win.isDestroyed()) {
          win.webContents.send('pet:status-chip-changed', settings.showStatusChip);
        }
      },
    },
    {
      label: '显示右侧快捷按钮 (5个)',
      type: 'checkbox',
      checked: settings.showQuickPills,
      click: (item) => {
        settings.showQuickPills = item.checked;
        saveSettings();
        if (win && !win.isDestroyed()) {
          win.webContents.send('pet:quick-pills-changed', settings.showQuickPills);
        }
      },
    },
    {
      label: '锁定点击穿透 (Cmd/Ctrl+Alt+Shift+4)',
      type: 'checkbox',
      checked: settings.clickThroughLocked,
      click: (item) => {
        settings.clickThroughLocked = item.checked;
        saveSettings();
        if (win && !win.isDestroyed()) {
          win.setIgnoreMouseEvents(settings.clickThroughLocked, { forward: true });
          win.webContents.send('pet:click-through-changed', settings.clickThroughLocked);
        }
      },
    },
    {
      label: '显示 / 隐藏桌宠 (Cmd/Ctrl+Alt+Shift+3)',
      click: () => {
        if (!win || win.isDestroyed()) return;
        if (win.isVisible()) win.hide();
        else win.show();
      },
    },
    {
      label: '开机自动启动',
      type: 'checkbox',
      checked: settings.openAtLogin,
      click: (item) => {
        settings.openAtLogin = item.checked;
        saveSettings();
        app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
      },
    },
    { type: 'separator' },
    { label: '退出 Project RIN', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

/** Optional live Colab Gradio Qwen3-TTS bridge (over HTTP/1.1 curl to avoid proxy H2 stalls) */
function callColabGradioTts(
  endpoint: string,
  text: string,
  speaker: string,
  language: string,
): Promise<{ ok: boolean; audioBase64?: string; mimeType?: string; error?: string }> {
  return new Promise((resolve) => {
    if (!/^https?:\/\//i.test(endpoint)) return resolve({ ok: false, error: '请填写 Gradio 服务地址' });
    const cleanBase = endpoint.replace(/\/$/, '');
    const payload = JSON.stringify({ data: [text, speaker, language] });
    execFile(
      'curl',
      [
        '-sS',
        '--http1.1',
        '--max-time',
        '25',
        '-X',
        'POST',
        `${cleanBase}/gradio_api/call/synthesize`,
        '-H',
        'Content-Type: application/json',
        '-d',
        payload,
      ],
      { maxBuffer: 2 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve({ ok: false, error: `Colab TTS unreachable: ${err.message}` });
        try {
          const { event_id } = JSON.parse(stdout);
          if (!event_id) return resolve({ ok: false, error: 'Missing event_id from Gradio' });
          execFile(
            'curl',
            ['-sS', '--http1.1', '--max-time', '75', `${cleanBase}/gradio_api/call/synthesize/${event_id}`],
            { maxBuffer: 4 * 1024 * 1024 },
            (err2, sseOut) => {
              if (err2) return resolve({ ok: false, error: err2.message });
              const lines = sseOut.split('\n');
              let audioUrl = '';
              for (let i = 0; i < lines.length; i++) {
                if (lines[i].startsWith('event: complete') && lines[i + 1]?.startsWith('data: ')) {
                  const arr = JSON.parse(lines[i + 1].slice(6));
                  audioUrl =
                    arr?.[0]?.url || (arr?.[0]?.path ? `${cleanBase}/gradio_api/file=${arr[0].path}` : '');
                }
              }
              if (!audioUrl) return resolve({ ok: false, error: 'No audio URL from Colab Gradio' });
              execFile(
                'curl',
                ['-sS', '--http1.1', '--max-time', '45', '-L', audioUrl],
                { encoding: 'buffer', maxBuffer: 15 * 1024 * 1024 },
                (err3, buf) => {
                  if (err3) return resolve({ ok: false, error: err3.message });
                  resolve({ ok: true, audioBase64: buf.toString('base64'), mimeType: 'audio/wav' });
                },
              );
            },
          );
        } catch (e: any) {
          resolve({ ok: false, error: e?.message || 'Parse error' });
        }
      },
    );
  });
}

function registerIpcAndShortcuts(): void {
  ipcMain.on('pet:ignore-mouse', (_e, ignore: boolean) => {
    if (!win || win.isDestroyed()) return;
    if (settings.clickThroughLocked) {
      win.setIgnoreMouseEvents(true, { forward: true });
    } else {
      win.setIgnoreMouseEvents(ignore, { forward: true });
    }
  });

  // Absolute screen-cursor drag anchor + fixed setBounds width/height prevents Windows High-DPI window growth!
  ipcMain.on('pet:drag-start', () => {
    if (!win || win.isDestroyed()) return;
    const pt = screen.getCursorScreenPoint();
    const b = win.getBounds();
    dragAnchor = { cursorX: pt.x, cursorY: pt.y, winX: b.x, winY: b.y };
  });

  ipcMain.on('pet:drag-move', () => {
    if (!win || win.isDestroyed() || !dragAnchor) return;
    const pt = screen.getCursorScreenPoint();
    const nx = Math.round(dragAnchor.winX + (pt.x - dragAnchor.cursorX));
    const ny = Math.round(dragAnchor.winY + (pt.y - dragAnchor.cursorY));
    win.setBounds({ x: nx, y: ny, width: currentWinW, height: currentWinH }, false);
    if (bubbleState.visible) repositionBubbleWindow(false);
  });

  ipcMain.on('pet:drag-end', () => {
    dragAnchor = null;
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds();
    settings.x = b.x;
    settings.y = b.y;
    saveSettings();
  });

  ipcMain.on('pet:move-by', (_e, { dx, dy }: { dx: number; dy: number }) => {
    if (!win || win.isDestroyed()) return;
    const b = win.getBounds();
    win.setBounds(
      { x: Math.round(b.x + dx), y: Math.round(b.y + dy), width: currentWinW, height: currentWinH },
      false,
    );
    if (bubbleState.visible) repositionBubbleWindow(false);
  });

  ipcMain.on('pet:set-scale', (_e, scale: number) => {
    settings.scale = Math.max(0.55, Math.min(1.8, scale));
    saveSettings();
    applyWindowSizeForScale(settings.scale);
  });

  ipcMain.on('pet:set-always-on-top', (_e, onTop: boolean) => {
    settings.alwaysOnTop = !!onTop;
    saveSettings();
    if (win && !win.isDestroyed()) win.setAlwaysOnTop(settings.alwaysOnTop, 'floating', 0);
    if (bubbleWin && !bubbleWin.isDestroyed()) bubbleWin.setAlwaysOnTop(settings.alwaysOnTop, 'floating', 1);
    rebuildTrayMenu();
  });

  ipcMain.on('pet:set-open-at-login', (_e, enabled: boolean) => {
    settings.openAtLogin = !!enabled;
    saveSettings();
    app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
    rebuildTrayMenu();
  });

  ipcMain.on('pet:hide', () => win && !win.isDestroyed() && win.hide());
  ipcMain.on('pet:show', () => win && !win.isDestroyed() && win.show());

  ipcMain.on('pet:status-report', (_e, status: Record<string, unknown>) => {
    latestRendererStatus = { ...latestRendererStatus, ...status, updatedAt: Date.now() };
    apiServer?.broadcast('status', latestRendererStatus);
  });

  // Detached floating speech bubble IPC (floats cleanly ABOVE/BESIDE Rin's head — never covers her face!)
  ipcMain.on(
    'pet:bubble-update',
    (
      _e,
      st: {
        visible: boolean;
        text: string;
        textCn?: string;
        tag?: string;
        isError?: boolean;
        viewMode?: 'full' | 'bust';
        bgOpacity?: number;
      },
    ) => {
      const text = (st?.text || '').trim();
      const visible = !!st?.visible && text.length > 0;
      const rawOpacity = typeof st?.bgOpacity === 'number' ? st.bgOpacity : settings.bubbleOpacity;
      const bgOpacity = Math.max(0.15, Math.min(1, Number.isFinite(rawOpacity) ? rawOpacity : 0.82));
      bubbleState = {
        visible,
        text,
        textCn: (st?.textCn || '').trim(),
        tag: st?.tag || 'RIN',
        isError: !!st?.isError,
        viewMode: st?.viewMode === 'bust' ? 'bust' : 'full',
        bgOpacity,
      };
      if (!visible || !win || win.isDestroyed() || !win.isVisible()) {
        pendingBubblePayload = null;
        hideBubbleWindow();
        return;
      }
      const bw = ensureBubbleWindow();
      const payload = {
        text: bubbleState.text,
        textCn: bubbleState.textCn,
        tag: bubbleState.tag,
        isError: bubbleState.isError,
        bgOpacity: bubbleState.bgOpacity,
        seq: ++bubbleSeq,
      };
      if (bubbleReady) {
        bw.webContents.send('bubble:render', payload);
      } else {
        pendingBubblePayload = payload;
      }
    },
  );

  ipcMain.on('bubble:measured', (_e, data: { height: number; seq: number }) => {
    if (!bubbleState.visible || (typeof data?.seq === 'number' && data.seq !== bubbleSeq)) return;
    const h = Math.max(68, Math.min(280, Math.ceil(Number(data?.height) || 110)));
    bubbleMeasuredHeight = h;
    repositionBubbleWindow(true);
  });

  ipcMain.on('bubble:dismissed', () => {
    bubbleState.visible = false;
    pendingBubblePayload = null;
    hideBubbleWindow();
    if (win && !win.isDestroyed()) {
      win.webContents.send('pet:bubble-dismissed');
    }
  });

  ipcMain.handle('pet:get-settings', () => settings);
  ipcMain.handle('pet:save-settings', (_e, patch: Partial<PersistedSettings>) => {
    settings = {
      ...settings,
      ...patch,
      aiBrain: patch.aiBrain ? { ...settings.aiBrain, ...patch.aiBrain } : settings.aiBrain,
    };
    saveSettings();
    rebuildTrayMenu();
  });
  ipcMain.handle(
    'pet:get-api-info',
    () => apiServer?.getInfo() ?? { host: '127.0.0.1', port: settings.apiPort, token: '' },
  );
  ipcMain.handle(
    'pet:colab-tts',
    async (_e, req: { endpoint: string; text: string; speaker: string; language: string }) => {
      return callColabGradioTts(
        req.endpoint || settings.colabGradioUrl,
        req.text,
        req.speaker || 'rin',
        req.language || 'Japanese',
      );
    },
  );

  // Optional Voice AI Brain & Local Model / Local Rin TTS Weight Import IPC
  ipcMain.handle(
    'pet:pick-file',
    async (_e, opts: { title?: string; filters?: { name: string; extensions: string[] }[] }) => {
      const dialogOpts: Electron.OpenDialogOptions = {
        title: opts?.title || '选择本地模型文件',
        properties: ['openFile'],
        filters: opts?.filters,
      };
      const res =
        win && !win.isDestroyed()
          ? await dialog.showOpenDialog(win, dialogOpts)
          : await dialog.showOpenDialog(dialogOpts);
      return res.canceled ? '' : res.filePaths[0] || '';
    },
  );

  ipcMain.handle('pet:pick-directory', async (_e, opts: { title?: string }) => {
    const dialogOpts: Electron.OpenDialogOptions = {
      title: opts?.title || '选择本地权重目录',
      properties: ['openDirectory'],
    };
    const res =
      win && !win.isDestroyed()
        ? await dialog.showOpenDialog(win, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
    return res.canceled ? '' : res.filePaths[0] || '';
  });

  ipcMain.handle('pet:ai-runtime-status', () => aiBrain.getRuntimeStatus());
  ipcMain.handle('pet:ai-start-llama', async (_e, cfgPatch?: Partial<AiBrainConfig>) => {
    const merged = { ...settings.aiBrain, ...(cfgPatch || {}) };
    settings.aiBrain = merged;
    saveSettings();
    return aiBrain.startLocalLlamaServer(merged);
  });
  ipcMain.handle('pet:ai-stop-llama', () => {
    aiBrain.stopLocalLlamaServer();
    return { ok: true };
  });
  ipcMain.handle('pet:ai-start-local-tts', async (_e, cfgPatch?: Partial<AiBrainConfig>) => {
    const merged = { ...settings.aiBrain, ...(cfgPatch || {}) };
    settings.aiBrain = merged;
    saveSettings();
    return aiBrain.startLocalTtsServer(merged, path.resolve(__dirname, '../..'));
  });
  ipcMain.handle('pet:ai-stop-local-tts', () => {
    aiBrain.stopLocalTtsServer();
    return { ok: true };
  });
  ipcMain.handle('pet:ai-telemetry-preview', async () => {
    if (!settings.aiBrain.allowSystemTelemetry) {
      return { ok: false, error: '未开启电脑状态监控授权' };
    }
    return { ok: true, telemetry: await aiBrain.collectTelemetry() };
  });
  ipcMain.handle('pet:ai-test-connection', async (_e, cfgOverride?: Partial<AiBrainConfig>) => {
    const cfg = { ...settings.aiBrain, ...(cfgOverride || {}) };
    return aiBrain.testConnection(cfg);
  });
  ipcMain.handle(
    'pet:ai-chat',
    async (
      _e,
      req: {
        userMessage?: string;
        requestScreen?: boolean;
        requestTelemetry?: boolean;
        source?: DialogueSource;
        cfgOverride?: Partial<AiBrainConfig>;
      },
    ) => {
      const cfg = {
        ...settings.aiBrain,
        ...(req?.cfgOverride || {}),
        allowScreenVision: settings.aiBrain.allowScreenVision,
        allowSystemTelemetry: settings.aiBrain.allowSystemTelemetry,
      };
      const res = await aiBrain.runCompanionTurn(cfg, {
        userMessage: req?.userMessage,
        requestScreen: req?.requestScreen,
        requestTelemetry: req?.requestTelemetry,
        voiceBank: getMergedVoiceBank(),
        colabTtsFn: (txt) => callColabGradioTts(settings.colabGradioUrl, txt, 'rin', 'Japanese'),
      });
      if (res.ok && res.replyJp) {
        const inferredSource: DialogueSource = req?.source || (req?.userMessage ? 'chat' : 'manual_observe');
        getHistoryStore().record({
          source: inferredSource,
          replyJp: res.replyJp,
          replyCn: res.replyCn,
          expression: res.expression,
          motion: res.motion,
          fallbackVoiceTag: res.fallbackVoiceTag,
          activeApp: res.telemetry?.activeApp,
          localHour: res.telemetry?.localHour,
          usedScreenVision: res.usedScreenVision,
          modelName: cfg.modelName,
          selectedVoiceId: res.selectedVoiceId,
          voiced: Boolean(res.voiceMatchedExact || res.audioBase64),
        });
      }
      return res;
    },
  );

  // Dialogue History & TTS Corpus Export + Custom Synthesized Voice Pack IPC
  ipcMain.handle('pet:history-list', (_e, limit?: number) => {
    const store = getHistoryStore();
    return {
      entries: store.list(limit ?? 200),
      stats: store.getStats(),
      filePath: store.getFilePath(),
    };
  });
  ipcMain.handle('pet:history-toggle-star', (_e, id: string) => {
    const store = getHistoryStore();
    return { entry: store.toggleStar(id), stats: store.getStats() };
  });
  ipcMain.handle('pet:history-update-text', (_e, req: { id: string; replyJp: string; replyCn: string }) => {
    const store = getHistoryStore();
    return { entry: store.updateText(req.id, req.replyJp, req.replyCn), stats: store.getStats() };
  });
  ipcMain.handle('pet:history-delete', (_e, id: string) => {
    const store = getHistoryStore();
    return { ok: store.deleteEntry(id), stats: store.getStats() };
  });
  ipcMain.handle('pet:history-clear', (_e, keepStarred = true) => {
    const store = getHistoryStore();
    return { removed: store.clear(keepStarred), stats: store.getStats() };
  });
  ipcMain.handle('pet:history-open-folder', () => {
    const p = getHistoryStore().getFilePath();
    fs.mkdirSync(path.dirname(p), { recursive: true });
    if (fs.existsSync(p)) {
      shell.showItemInFolder(p);
    } else {
      shell.openPath(path.dirname(p));
    }
    return { ok: true, filePath: p };
  });
  ipcMain.handle(
    'pet:history-export-tts',
    async (_e, opts?: { onlyStarred?: boolean; excludeAlreadyVoiced?: boolean }) => {
      const payload = getHistoryStore().buildTtsExportPayload(opts);
      if (payload.count === 0) {
        return {
          ok: false,
          count: 0,
          error: opts?.onlyStarred ? '暂无已收藏的待配音台词，请先点击 ⭐ 收藏几条' : '暂无可导出的未配音台词',
        };
      }
      const defaultName = `rin_tts_corpus_${new Date().toISOString().slice(0, 10)}.json`;
      const saveOpts: Electron.SaveDialogOptions = {
        title: '导出待配音远坂凛台词清单 (用于 Colab / 本地 Qwen3-TTS 批量合成)',
        defaultPath: path.join(app.getPath('desktop'), defaultName),
        filters: [{ name: 'JSON Corpus', extensions: ['json'] }],
      };
      const res =
        win && !win.isDestroyed()
          ? await dialog.showSaveDialog(win, saveOpts)
          : await dialog.showSaveDialog(saveOpts);
      if (res.canceled || !res.filePath) {
        return { ok: false, canceled: true, count: 0 };
      }
      fs.writeFileSync(res.filePath, JSON.stringify(payload, null, 2), 'utf-8');
      return { ok: true, count: payload.count, filePath: res.filePath };
    },
  );

  ipcMain.handle('pet:load-custom-voice-pack', (_e, dir?: string) => {
    const targetDir = typeof dir === 'string' ? dir : settings.aiBrain.customVoicePackDir || '';
    const previous = customVoicePack.getPackDir();
    const res = customVoicePack.loadFromDirectory(targetDir);
    if (!res.ok && previous) customVoicePack.loadFromDirectory(previous);
    if (res.ok && typeof dir === 'string') {
      settings.aiBrain = { ...settings.aiBrain, customVoicePackDir: targetDir };
      saveSettings();
    }
    return { ...res, packDir: customVoicePack.getPackDir() };
  });
  ipcMain.handle('pet:read-custom-voice-audio', (_e, voiceId: string) => {
    return customVoicePack.readAudioBase64(voiceId);
  });

  // Global shortcuts (Section 16)
  globalShortcut.register('CommandOrControl+Alt+Shift+3', () => {
    if (!win || win.isDestroyed()) return;
    if (win.isVisible()) win.hide();
    else win.show();
  });
  globalShortcut.register('CommandOrControl+Alt+Shift+4', () => {
    settings.clickThroughLocked = !settings.clickThroughLocked;
    saveSettings();
    if (win && !win.isDestroyed()) {
      win.setIgnoreMouseEvents(settings.clickThroughLocked, { forward: true });
      win.webContents.send('pet:click-through-changed', settings.clickThroughLocked);
    }
    if (bubbleWin && !bubbleWin.isDestroyed()) {
      bubbleWin.setIgnoreMouseEvents(settings.clickThroughLocked, { forward: true });
    }
    rebuildTrayMenu();
  });
}

async function startApiServer(): Promise<void> {
  const portEnv = process.env.RIN_API_PORT ? Number(process.env.RIN_API_PORT) : settings.apiPort;
  const tokenEnv = process.env.RIN_API_TOKEN || undefined;

  apiServer = new LocalAgentApiServer(
    {
      getStatus: () => ({
        ...latestRendererStatus,
        visible: win ? win.isVisible() : false,
        scale: settings.scale,
        alwaysOnTop: settings.alwaysOnTop,
        clickThroughLocked: settings.clickThroughLocked,
        uptimeSec: Math.round(process.uptime()),
      }),
      getSkins: () => library.list().map((m) => m.id),
      getExpressions: () => [
        'Neutral',
        'Thinking',
        'Curious',
        'Confused',
        'Surprised',
        'Annoyed',
        'Angry',
        'Tsundere',
        'Embarrassed',
        'Smirk',
        'Smile',
        'Happy',
        'Laugh',
        'Sad',
        'Crying',
        'Tired',
        'Sleepy',
        'Disdain',
        'Focused',
        'Determined',
      ],
      getMotions: () => [
        'idle',
        'observe',
        'think',
        'greeting',
        'arms_crossed',
        'hair_tuck',
        'stretch',
        'yawn',
        'nod',
        'shake_head',
        'sit_edge',
        'desk_sleep',
        'laptop_work',
        'read_notes',
        'check_phone',
        'drink_dr_pepper',
        'zone_out',
        'typing',
        'look_user',
      ],
      getVoices: () => {
        try {
          const candidates = [
            path.join(__dirname, '../dist/voices/voices_manifest.json'),
            path.join(__dirname, '../public/voices/voices_manifest.json'),
          ];
          for (const p of candidates) {
            if (fs.existsSync(p)) {
              const m = JSON.parse(fs.readFileSync(p, 'utf-8'));
              return [...customVoicePack.getEntries(), ...m.voices].map((v: any) => ({
                id: v.id,
                expression: v.expression,
                speaker: v.speaker,
                language: v.language,
                subtitle: v.subtitle,
              }));
            }
          }
        } catch {}
        return [];
      },
      onCommand: async (cmd, payload) => {
        if (cmd === 'speak' && payload.useColabTts && typeof payload.text === 'string') {
          const ttsRes = await callColabGradioTts(
            settings.colabGradioUrl,
            payload.text,
            String(payload.speaker || 'rin'),
            String(payload.language || 'Japanese'),
          );
          if (ttsRes.ok && ttsRes.audioBase64) {
            sendAgentCmd('speak', { ...payload, audioBase64: ttsRes.audioBase64, mimeType: ttsRes.mimeType });
            return { delivered: true, synthesizedViaColab: true };
          }
        }
        sendAgentCmd(cmd, payload);
        return { delivered: true, cmd };
      },
      onShow: () => win && !win.isDestroyed() && win.show(),
      onHide: () => win && !win.isDestroyed() && win.hide(),
    },
    portEnv,
    tokenEnv,
  );
  const info = await apiServer.start();
  console.log(`[RIN API] Listening on http://${info.host}:${info.port} (auth enabled)`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(async () => {
    app.on('second-instance', () => {
      if (win && !win.isDestroyed()) {
        win.show();
        win.focus();
      }
    });
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    library = new ModelLibrary(
      path.join(app.getPath('userData'), 'models.json'),
      path.resolve(__dirname, '../dist/character'),
    );
    ipcMain.handle('models:list', () => library.list());
    ipcMain.handle('models:data', (_, id) => library.load(id));
    ipcMain.handle('models:remove', (_, id) => {
      library.remove(id);
      rebuildTrayMenu();
    });
    ipcMain.handle('models:pick', async () => {
      const picked = await dialog.showOpenDialog({
        title: '选择模型或立绘',
        properties: ['openFile'],
        filters: [{ name: 'Spine / P2L / 立绘', extensions: ['skel', 'txt', 'json', 'p2lrt', 'png', 'webp'] }],
      });
      if (picked.canceled || !picked.filePaths.length) return '';
      const id = library.add(picked.filePaths[0]);
      rebuildTrayMenu();
      return id;
    });
    registerIpcAndShortcuts();
    settings = loadSettings();
    process.env.PET_DATA_DIR = app.getPath('userData');
    await startApiServer().catch((e) => console.warn('本地控制接口未能启动', e));
    createMainWindow();
    if (settings.aiBrain.customVoicePackDir) {
      customVoicePack.loadFromDirectory(settings.aiBrain.customVoicePackDir);
    }
    try {
      tray = new Tray(createTrayIcon());
      tray.setToolTip('Project RIN — 远坂凛 桌宠');
      rebuildTrayMenu();
    } catch (e) {
      console.warn('Tray unavailable in headless environment:', e);
    }
  });

app.on('will-quit', async () => {
  globalShortcut.unregisterAll();
  if (cursorTimer) clearInterval(cursorTimer);
  if (bubbleWin && !bubbleWin.isDestroyed()) bubbleWin.destroy();
  bubbleWin = null;
  aiBrain.dispose();
  await apiServer?.stop();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
