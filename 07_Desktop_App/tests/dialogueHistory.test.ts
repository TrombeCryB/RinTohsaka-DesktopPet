import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DialogueHistoryStore } from '../electron/dialogueHistory';
import { CustomVoicePackLoader, type LoadedVoiceBankEntry } from '../electron/customVoicePack';
import { inferContextTags, selectCandidateVoices } from '../electron/voiceBankSelector';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop()!;
    try {
      fs.rmSync(d, { recursive: true, force: true });
    } catch {}
  }
});

describe('DialogueHistoryStore & TTS Corpus Export', () => {
  it('persists lines to JSONL, deduplicates normalized Japanese, tracks hitCount, and exports starred jobs', () => {
    const dir = makeTempDir('rin-hist-');
    const filePath = path.join(dir, 'ai-dialogue-history.jsonl');
    const store = new DialogueHistoryStore(filePath);

    const a = store.record({
      source: 'auto_observe',
      replyJp: 'メモリが限界じゃないの、少しは休みなさいよね。',
      replyCn: '内存都快撑爆了，稍微休息一下吧。',
      expression: 'Annoyed',
      motion: 'arms_crossed',
      fallbackVoiceTag: 'scold',
      activeApp: 'Xcode',
      usedScreenVision: true,
      voiced: false,
    });
    expect(a?.hitCount).toBe(1);

    // Same Japanese text with slightly different punctuation should deduplicate and increment hitCount
    const a2 = store.record({
      source: 'auto_observe',
      replyJp: 'メモリが限界じゃないの！少しは休みなさいよね',
      replyCn: '内存都快撑爆了，稍微休息一下吧。',
      expression: 'Annoyed',
      motion: 'arms_crossed',
      fallbackVoiceTag: 'scold',
      activeApp: 'Xcode',
      voiced: false,
    });
    expect(a2?.id).toBe(a?.id);
    expect(a2?.hitCount).toBe(2);

    const b = store.record({
      source: 'chat',
      replyJp: '仮説を立てたら検証しなさい。',
      replyCn: '提出假设后就要去验证。',
      expression: 'Smile',
      motion: 'nod',
      fallbackVoiceTag: 'science',
      voiced: true,
    });
    expect(b).toBeTruthy();

    // Star entry A and generalize its text
    store.toggleStar(a!.id);
    store.updateText(a!.id, 'メモリが限界よ。少しは休みなさい。', '内存到极限了，稍微休息一下吧。');

    // Reload from disk with a fresh store instance
    const reloaded = new DialogueHistoryStore(filePath);
    expect(reloaded.getStats()).toEqual({ total: 2, starred: 1, unvoiced: 1, observeCount: 1 });

    // Export only starred & unvoiced jobs
    const exported = reloaded.buildTtsExportPayload({ onlyStarred: true, excludeAlreadyVoiced: true });
    expect(exported.count).toBe(1);
    expect(exported.jobs[0]).toMatchObject({
      id: 'custom_001',
      text: 'メモリが限界よ。少しは休みなさい。',
      expression: 'Annoyed',
      situations: ['scold'],
      hitCount: 2,
    });

    // Clear unstarred keeps starred entry intact
    const removed = reloaded.clear(true);
    expect(removed).toBe(1);
    expect(reloaded.list()).toHaveLength(1);
    expect(reloaded.list()[0].id).toBe(a!.id);
  });
});

describe('CustomVoicePackLoader', () => {
  it('loads valid custom voice pack clips, serves base64 audio, and blocks path traversal', () => {
    const dir = makeTempDir('rin-vpack-');
    const wavBytes = Buffer.from('RIFF....WAVEfmt ', 'utf-8');
    fs.writeFileSync(path.join(dir, 'custom_001.wav'), wavBytes);
    fs.writeFileSync(
      path.join(dir, 'custom_voices_manifest.json'),
      JSON.stringify({
        voices: [
          {
            id: 'custom_001',
            expression: 'Tsundere',
            situations: ['coding', 'scold'],
            subtitle: 'ビルド中にメモリ使いすぎよ。',
            subtitleCn: '编译的时候内存用太多啦。',
            file: 'custom_001.wav',
            duration: 2.8,
            rms_30fps: [0.2, 0.5],
          },
          {
            id: 'evil_traversal',
            subtitle: 'blocked',
            file: '../../etc/passwd',
          },
        ],
      }),
    );

    const loader = new CustomVoicePackLoader();
    const res = loader.loadFromDirectory(dir);
    expect(res.ok).toBe(true);
    expect(res.count).toBe(1);
    expect(res.entries[0].id).toBe('custom_001');
    expect(res.entries[0].source).toBe('custom_pack');

    const audio = loader.readAudioBase64('custom_001');
    expect(audio.ok).toBe(true);
    expect(audio.mimeType).toBe('audio/wav');
    expect(Buffer.from(audio.audioBase64!, 'base64').toString('utf-8')).toBe('RIFF....WAVEfmt ');

    expect(loader.readAudioBase64('evil_traversal').ok).toBe(false);
  });
});

describe('Voice-Bank Grounded Candidate Selection', () => {
  it('prioritizes custom synthesized lines and context-matched tags while penalizing recent repeats', () => {
    const tags = inferContextTags({
      localHour: 1,
      idleSeconds: 10,
      memoryUsedPct: 96,
      activeApp: 'Turing IDE',
    });
    expect(tags).toContain('late_night');
    expect(tags).toContain('coding');
    expect(tags).toContain('scold');

    const bank: LoadedVoiceBankEntry[] = [
      { id: 'orig_idle', source: 'recording', expression: 'Neutral', situations: ['idle'], subtitle: '暇ね', subtitleCn: '好闲', duration: 2 },
      { id: 'orig_code', source: 'recording', expression: 'Focused', situations: ['coding', 'scold'], subtitle: 'コードを見直しなさい', subtitleCn: '检查下代码', duration: 3 },
      { id: 'custom_recent', source: 'custom_pack', expression: 'Annoyed', situations: ['coding', 'scold'], subtitle: '最近言った台词', subtitleCn: '刚说过', duration: 3 },
      { id: 'custom_fresh', source: 'custom_pack', expression: 'Annoyed', situations: ['coding', 'late_night'], subtitle: 'こんな時間までメモリ限界よ', subtitleCn: '这么晚还内存爆了', duration: 4 },
    ];

    const selected = selectCandidateVoices(
      bank,
      { localHour: 1, idleSeconds: 10, memoryUsedPct: 96, activeApp: 'Turing IDE' },
      ['custom_recent'],
      4,
    );

    // Fresh context-matched custom synthesized voice MUST rank #1, and recently played line drops to the bottom!
    expect(selected[0].id).toBe('custom_fresh');
    expect(selected[selected.length - 1].id).toBe('custom_recent');
  });
});
