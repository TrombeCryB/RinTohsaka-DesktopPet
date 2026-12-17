/**
 * Project RIN — Context-Aware Voiced Line Bank Selector
 * Pure helper (no Electron dependency) used by AiBrainManager to choose the most relevant
 * candidate voiced lines (prioritizing user-synthesized custom voice packs + matching PC status)
 * while avoiding recent repeats.
 */
import type { LoadedVoiceBankEntry } from './customVoicePack';

export interface TelemetryLike {
  localHour: number;
  idleSeconds: number;
  memoryUsedPct: number;
  activeApp: string;
}

export function inferContextTags(telemetry?: TelemetryLike): string[] {
  const tags = new Set<string>();
  const hour = telemetry ? telemetry.localHour : new Date().getHours();
  if (hour >= 23 || hour < 5) {
    tags.add('late_night');
    tags.add('tired');
  } else if (hour >= 6 && hour <= 10) {
    tags.add('greeting');
  }
  if (telemetry) {
    if (telemetry.memoryUsedPct >= 82) {
      tags.add('error');
      tags.add('scold');
      tags.add('coding');
    }
    if (telemetry.idleSeconds >= 180) {
      tags.add('idle');
      tags.add('curious');
    }
    const appLower = (telemetry.activeApp || '').toLowerCase();
    if (/code|cursor|xcode|terminal|iterm|warp|idea|pycharm|turing|clion|vim|nvim|android|studio|dev|git/.test(appLower)) {
      tags.add('coding');
      tags.add('science');
      tags.add('praise');
    } else if (/steam|game|play|bilibili|youtube|netflix|twitch|wechat|discord|slack/.test(appLower)) {
      tags.add('gaming');
      tags.add('scold');
      tags.add('idle');
    }
  }
  if (tags.size === 0) {
    tags.add('coding');
    tags.add('curious');
    tags.add('scold');
    tags.add('praise');
  }
  return [...tags];
}

export function selectCandidateVoices(
  voiceBank: LoadedVoiceBankEntry[],
  telemetry?: TelemetryLike,
  recentVoiceIds: string[] = [],
  maxCandidates = 24,
): LoadedVoiceBankEntry[] {
  if (!voiceBank.length) return [];
  const recentSet = new Set(recentVoiceIds);
  const ctxTags = new Set(inferContextTags(telemetry));

  const scored = voiceBank.map((v, idx) => {
    let score = 0;
    // User's own synthesized custom lines ALWAYS get highest priority!
    if (v.source === 'custom_pack') score += 45;
    else if (v.source === 'recording') score += 10;

    for (const t of v.situations) {
      if (ctxTags.has(t)) score += 16;
    }
    // Strongly penalize recently spoken lines so Rin never repeats herself back-to-back
    if (recentSet.has(v.id)) score -= 120;
    // Deterministic spread across candidates
    score += ((idx * 17 + new Date().getMinutes()) % 7) * 0.5;
    return { v, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxCandidates).map((x) => x.v);
}
