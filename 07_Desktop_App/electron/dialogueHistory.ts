/**
 * Project RIN — Local AI Dialogue History & Reusable TTS Corpus Store
 * Persists LLM/VLM screen-observation and chat replies locally in JSONL format
 * (text & lightweight telemetry metadata ONLY — never stores screen images).
 * Supports deduplication with hitCount, starring, inline text generalization,
 * and one-click export to Colab/local Qwen3-TTS batch synthesis manifests.
 */
import fs from 'node:fs';
import path from 'node:path';

export type DialogueSource = 'auto_observe' | 'manual_observe' | 'chat';

export interface DialogueHistoryEntry {
  id: string;
  createdAt: string;
  lastSeenAt: string;
  hitCount: number;
  source: DialogueSource;
  replyJp: string;
  replyCn: string;
  expression: string;
  motion: string;
  fallbackVoiceTag: string;
  activeApp?: string;
  localHour?: number;
  usedScreenVision?: boolean;
  modelName?: string;
  selectedVoiceId?: string;
  voiced: boolean;
  starred: boolean;
}

export interface TtsBatchJobItem {
  id: string;
  text: string;
  subtitle: string;
  subtitleCn: string;
  expression: string;
  situations: string[];
  speaker: 'rin' | 'electronic' | 'phone';
  language: 'Japanese';
  hitCount: number;
  source: DialogueSource;
}

export function normalizeJpForDedupe(text: string): string {
  return (text || '')
    .trim()
    .replace(/\s+/g, '')
    .replace(/[。、！？!?…・,.\u3000]/g, '')
    .toLowerCase();
}

export class DialogueHistoryStore {
  private filePath: string;
  private entries: DialogueHistoryEntry[] = [];
  private loaded = false;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  getFilePath(): string {
    return this.filePath;
  }

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    try {
      if (!fs.existsSync(this.filePath)) {
        this.entries = [];
        return;
      }
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      const parsed: DialogueHistoryEntry[] = [];
      for (const line of raw.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed) as Partial<DialogueHistoryEntry>;
          if (obj && typeof obj.replyJp === 'string' && obj.replyJp.trim()) {
            parsed.push({
              id: typeof obj.id === 'string' && obj.id ? obj.id : `dlg_${parsed.length + 1}`,
              createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
              lastSeenAt: typeof obj.lastSeenAt === 'string' ? obj.lastSeenAt : (typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString()),
              hitCount: typeof obj.hitCount === 'number' && obj.hitCount >= 1 ? obj.hitCount : 1,
              source: obj.source === 'auto_observe' || obj.source === 'manual_observe' || obj.source === 'chat' ? obj.source : 'chat',
              replyJp: obj.replyJp.trim(),
              replyCn: typeof obj.replyCn === 'string' ? obj.replyCn.trim() : '',
              expression: typeof obj.expression === 'string' ? obj.expression : 'Smile',
              motion: typeof obj.motion === 'string' ? obj.motion : 'idle',
              fallbackVoiceTag: typeof obj.fallbackVoiceTag === 'string' ? obj.fallbackVoiceTag : 'curious',
              activeApp: typeof obj.activeApp === 'string' ? obj.activeApp : undefined,
              localHour: typeof obj.localHour === 'number' ? obj.localHour : undefined,
              usedScreenVision: !!obj.usedScreenVision,
              modelName: typeof obj.modelName === 'string' ? obj.modelName : undefined,
              selectedVoiceId: typeof obj.selectedVoiceId === 'string' ? obj.selectedVoiceId : undefined,
              voiced: !!obj.voiced,
              starred: !!obj.starred,
            });
          }
        } catch {
          // Skip malformed lines gracefully
        }
      }
      this.entries = parsed;
    } catch {
      this.entries = [];
    }
  }

  private persist(): void {
    try {
      fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
      const body = this.entries.map((e) => JSON.stringify(e)).join('\n') + (this.entries.length ? '\n' : '');
      fs.writeFileSync(this.filePath, body, 'utf-8');
    } catch {}
  }

  record(input: {
    source: DialogueSource;
    replyJp: string;
    replyCn?: string;
    expression: string;
    motion: string;
    fallbackVoiceTag: string;
    activeApp?: string;
    localHour?: number;
    usedScreenVision?: boolean;
    modelName?: string;
    selectedVoiceId?: string;
    voiced?: boolean;
  }): DialogueHistoryEntry | null {
    this.ensureLoaded();
    const jp = (input.replyJp || '').trim();
    if (!jp) return null;

    const now = new Date().toISOString();
    const norm = normalizeJpForDedupe(jp);
    const existing = norm
      ? this.entries.find((e) => normalizeJpForDedupe(e.replyJp) === norm)
      : undefined;

    if (existing) {
      existing.hitCount += 1;
      existing.lastSeenAt = now;
      if (input.replyCn && !existing.replyCn) existing.replyCn = input.replyCn.trim();
      if (input.activeApp) existing.activeApp = input.activeApp;
      if (input.voiced) existing.voiced = true;
      if (input.selectedVoiceId) existing.selectedVoiceId = input.selectedVoiceId;
      // Move most recently triggered item to front
      this.entries = [existing, ...this.entries.filter((e) => e.id !== existing.id)];
      this.persist();
      return existing;
    }

    const entry: DialogueHistoryEntry = {
      id: `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
      lastSeenAt: now,
      hitCount: 1,
      source: input.source,
      replyJp: jp,
      replyCn: (input.replyCn || '').trim(),
      expression: input.expression || 'Smile',
      motion: input.motion || 'idle',
      fallbackVoiceTag: input.fallbackVoiceTag || 'curious',
      activeApp: input.activeApp,
      localHour: input.localHour,
      usedScreenVision: !!input.usedScreenVision,
      modelName: input.modelName,
      selectedVoiceId: input.selectedVoiceId,
      voiced: !!input.voiced,
      starred: false,
    };

    // Keep up to 1500 newest/starred entries cleanly
    this.entries.unshift(entry);
    if (this.entries.length > 1500) {
      const starred = this.entries.filter((e) => e.starred);
      const rest = this.entries.filter((e) => !e.starred).slice(0, Math.max(200, 1500 - starred.length));
      this.entries = [...starred, ...rest].sort((a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt));
    }
    this.persist();
    return entry;
  }

  list(limit = 200): DialogueHistoryEntry[] {
    this.ensureLoaded();
    return this.entries.slice(0, Math.max(1, limit)).map((e) => ({ ...e }));
  }

  getStats(): { total: number; starred: number; unvoiced: number; observeCount: number } {
    this.ensureLoaded();
    return {
      total: this.entries.length,
      starred: this.entries.filter((e) => e.starred).length,
      unvoiced: this.entries.filter((e) => !e.voiced).length,
      observeCount: this.entries.filter((e) => e.source !== 'chat').length,
    };
  }

  toggleStar(id: string): DialogueHistoryEntry | null {
    this.ensureLoaded();
    const target = this.entries.find((e) => e.id === id);
    if (!target) return null;
    target.starred = !target.starred;
    this.persist();
    return { ...target };
  }

  updateText(id: string, replyJp: string, replyCn: string): DialogueHistoryEntry | null {
    this.ensureLoaded();
    const target = this.entries.find((e) => e.id === id);
    if (!target) return null;
    const cleanJp = replyJp.trim();
    if (!cleanJp) return null;
    target.replyJp = cleanJp;
    target.replyCn = replyCn.trim();
    this.persist();
    return { ...target };
  }

  deleteEntry(id: string): boolean {
    this.ensureLoaded();
    const prevLen = this.entries.length;
    this.entries = this.entries.filter((e) => e.id !== id);
    if (this.entries.length !== prevLen) {
      this.persist();
      return true;
    }
    return false;
  }

  clear(keepStarred = true): number {
    this.ensureLoaded();
    const before = this.entries.length;
    this.entries = keepStarred ? this.entries.filter((e) => e.starred) : [];
    this.persist();
    return before - this.entries.length;
  }

  buildTtsExportPayload(opts?: { onlyStarred?: boolean; excludeAlreadyVoiced?: boolean }): {
    format: string;
    exportedAt: string;
    count: number;
    instructions: string;
    jobs: TtsBatchJobItem[];
  } {
    this.ensureLoaded();
    const onlyStarred = opts?.onlyStarred ?? false;
    const excludeVoiced = opts?.excludeAlreadyVoiced ?? true;
    const filtered = this.entries.filter((e) => {
      if (onlyStarred && !e.starred) return false;
      if (excludeVoiced && e.voiced) return false;
      return true;
    });

    // Sort highest reuse frequency first, then newest
    const sorted = [...filtered].sort((a, b) => (b.hitCount - a.hitCount) || b.lastSeenAt.localeCompare(a.lastSeenAt));
    const jobs: TtsBatchJobItem[] = sorted.map((e, idx) => ({
      id: `custom_${String(idx + 1).padStart(3, '0')}`,
      text: e.replyJp,
      subtitle: e.replyJp,
      subtitleCn: e.replyCn,
      expression: e.expression,
      situations: [e.fallbackVoiceTag || 'curious'],
      speaker: 'rin',
      language: 'Japanese',
      hitCount: e.hitCount,
      source: e.source,
    }));

    return {
      format: 'project-rin-tts-batch-v1',
      exportedAt: new Date().toISOString(),
      count: jobs.length,
      instructions:
        'Run `python 08_Automation/batch_synthesize_corpus.py --jobs <this_file.json> --out ./my_rin_voice_pack` using your Colab Gradio URL or local Qwen3-TTS weights, then import that output folder in Project RIN -> AI大脑&TTS -> 导入已合成语音包.',
      jobs,
    };
  }
}
