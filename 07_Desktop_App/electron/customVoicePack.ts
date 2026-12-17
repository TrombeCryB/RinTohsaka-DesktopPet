/**
 * Project RIN — Custom Synthesized Voice Pack Loader
 * Loads a user-generated voice pack directory (produced by Colab or local Qwen3-TTS batch synthesis
 * via 08_Automation/batch_synthesize_corpus.py) containing `custom_voices_manifest.json` + audio files,
 * and serves audio clips safely via base64 IPC without exposing arbitrary filesystem access.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface CustomVoiceEntry {
  id: string;
  category: string;
  expression: string;
  speaker: 'rin' | 'electronic' | 'phone';
  language: string;
  source: 'custom_pack';
  sourceTag: string;
  situations: string[];
  text: string;
  subtitle: string;
  subtitleCn: string;
  file: string;
  duration: number;
  rms_30fps: number[];
}

export interface LoadedVoiceBankEntry {
  id: string;
  source: 'recording' | 'ai_tts' | 'custom_pack';
  expression: string;
  situations: string[];
  subtitle: string;
  subtitleCn: string;
  duration: number;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
};

export class CustomVoicePackLoader {
  private packDir = '';
  private entries: CustomVoiceEntry[] = [];
  private fileMap = new Map<string, string>();

  loadFromDirectory(dir: string): { ok: boolean; count: number; entries: CustomVoiceEntry[]; error?: string } {
    const cleanDir = (dir || '').trim();
    this.packDir = '';
    this.entries = [];
    this.fileMap.clear();
    if (!cleanDir) return { ok: true, count: 0, entries: [] };
    if (!fs.existsSync(cleanDir)) {
      return { ok: false, count: 0, entries: [], error: `目录不存在: ${cleanDir}` };
    }

    const candidates = [
      path.join(cleanDir, 'custom_voices_manifest.json'),
      path.join(cleanDir, 'voices_manifest.json'),
    ];
    const manifestPath = candidates.find((p) => fs.existsSync(p));
    try {
      const rawList: any[] = [];
      if (manifestPath) {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
        if (Array.isArray(parsed.voices)) rawList.push(...parsed.voices);
      } else {
        const scan = (folder: string, depth: number) => {
          for (const ent of fs.readdirSync(folder, { withFileTypes: true })) {
            if (ent.isSymbolicLink() || ent.name.startsWith('.')) continue;
            const f = path.join(folder, ent.name);
            if (ent.isDirectory() && depth < 4) scan(f, depth + 1);
            else if (ent.isFile() && MIME_BY_EXT[path.extname(f).toLowerCase()]) {
              const title = path.parse(f).name;
              rawList.push({
                file: path.relative(cleanDir, f),
                subtitle: title,
                sourceTag: '本地音频',
                expression: 'Neutral',
              });
            }
            if (rawList.length > 3000) throw Error('请选择包含不超过 3000 条音频的目录');
          }
        };
        scan(cleanDir, 0);
      }
      const resolvedRoot = path.resolve(cleanDir);
      const valid: CustomVoiceEntry[] = [];

      for (let i = 0; i < rawList.length; i++) {
        const v = rawList[i];
        if (!v || typeof v.file !== 'string' || !v.file.trim()) continue;
        // Strict path-traversal guard: audio file must stay inside resolvedRoot
        const absAudio = path.resolve(resolvedRoot, v.file);
        if (!absAudio.startsWith(resolvedRoot + path.sep) && absAudio !== resolvedRoot) continue;
        if (!fs.existsSync(absAudio) || !MIME_BY_EXT[path.extname(absAudio).toLowerCase()]) continue;
        if (!fs.realpathSync(absAudio).startsWith(fs.realpathSync(resolvedRoot) + path.sep)) continue;
        const st = fs.lstatSync(absAudio);
        if (!st.isFile() || st.size > 32 * 1024 * 1024) continue;

        const id =
          typeof v.id === 'string' && v.id.trim() ? v.id.trim() : `custom_${String(i + 1).padStart(3, '0')}`;
        const subtitle =
          typeof v.subtitle === 'string' && v.subtitle.trim()
            ? v.subtitle.trim()
            : typeof v.text === 'string'
              ? v.text.trim()
              : '';
        if (!subtitle) continue;

        const entry: CustomVoiceEntry = {
          id,
          category: typeof v.category === 'string' && v.category ? v.category : 'custom',
          expression: typeof v.expression === 'string' && v.expression ? v.expression : 'Smile',
          speaker: v.speaker === 'electronic' || v.speaker === 'phone' ? v.speaker : 'rin',
          language: typeof v.language === 'string' && v.language ? v.language : 'Japanese',
          source: 'custom_pack',
          sourceTag: typeof v.sourceTag === 'string' && v.sourceTag ? v.sourceTag : '自训语音',
          situations:
            Array.isArray(v.situations) && v.situations.length > 0
              ? v.situations.filter((s: unknown): s is string => typeof s === 'string' && !!s.trim())
              : ['curious'],
          text: typeof v.text === 'string' && v.text.trim() ? v.text.trim() : subtitle,
          subtitle,
          subtitleCn: typeof v.subtitleCn === 'string' ? v.subtitleCn.trim() : '',
          file: v.file,
          duration: typeof v.duration === 'number' && v.duration > 0 ? v.duration : 3.0,
          rms_30fps: Array.isArray(v.rms_30fps) ? v.rms_30fps : [],
        };
        valid.push(entry);
        this.fileMap.set(entry.id, absAudio);
      }

      if (!valid.length) throw Error('未找到可用音频');
      this.packDir = resolvedRoot;
      this.entries = valid;
      return { ok: true, count: valid.length, entries: valid };
    } catch (e: any) {
      return { ok: false, count: 0, entries: [], error: `解析清单失败: ${e?.message || e}` };
    }
  }

  getPackDir(): string {
    return this.packDir;
  }

  getEntries(): CustomVoiceEntry[] {
    return this.entries;
  }

  readAudioBase64(voiceId: string): { ok: boolean; audioBase64?: string; mimeType?: string; error?: string } {
    const absPath = this.fileMap.get(voiceId);
    if (!absPath || !fs.existsSync(absPath)) {
      return { ok: false, error: `未找到语音文件: ${voiceId}` };
    }
    try {
      const ext = path.extname(absPath).toLowerCase();
      const mimeType = MIME_BY_EXT[ext] || 'audio/wav';
      if (!fs.realpathSync(absPath).startsWith(fs.realpathSync(this.packDir) + path.sep))
        throw Error('无效的音频路径');
      const buf = fs.readFileSync(absPath);
      return { ok: true, audioBase64: buf.toString('base64'), mimeType };
    } catch (e: any) {
      return { ok: false, error: e?.message || String(e) };
    }
  }
}

export function loadBuiltInVoiceBank(appDir: string): LoadedVoiceBankEntry[] {
  const candidates = [
    path.join(appDir, 'dist/voices/voices_manifest.json'),
    path.join(appDir, 'public/voices/voices_manifest.json'),
  ];
  for (const p of candidates) {
    if (!fs.existsSync(p)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(p, 'utf-8')) as { voices?: any[] };
      return (m.voices || [])
        .map(
          (v): LoadedVoiceBankEntry => ({
            id: String(v.id || ''),
            source: v.source === 'recording' ? 'recording' : 'ai_tts',
            expression: String(v.expression || 'Smile'),
            situations: Array.isArray(v.situations) ? v.situations : [],
            subtitle: String(v.subtitle || v.text || ''),
            subtitleCn: String(v.subtitleCn || ''),
            duration: typeof v.duration === 'number' ? v.duration : 3.0,
          }),
        )
        .filter((v) => v.id && v.subtitle);
    } catch {}
  }
  return [];
}
