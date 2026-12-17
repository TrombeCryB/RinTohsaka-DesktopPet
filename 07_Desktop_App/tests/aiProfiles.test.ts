import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AI_UI_CFG,
  normalizeAiConfig,
  updateAiConfig,
  selectAiProfile,
  createAiProfile,
  duplicateAiProfile,
  renameAiProfile,
  deleteAiProfile,
  formatProfileHost,
} from '../src/engine/aiProfiles';

describe('Multi-Profile AI Model Configuration', () => {
  it('migrates legacy flat settings into an active profile without losing fields', () => {
    const legacy = {
      enabled: true,
      providerMode: 'openai_compat' as const,
      apiBaseUrl: 'https://gateway.example.com/v1',
      apiKey: 'sk-test-placeholder',
      modelName: 'deepseek-v4-1-flash-261017',
    };
    const cfg = normalizeAiConfig(legacy);
    expect(cfg.profiles).toHaveLength(1);
    expect(cfg.activeProfileId).toBe(cfg.profiles[0].id);
    expect(cfg.apiBaseUrl).toBe('https://gateway.example.com/v1');
    expect(cfg.modelName).toBe('deepseek-v4-1-flash-261017');
    expect(cfg.profiles[0].apiKey).toBe('sk-test-placeholder');
    expect(cfg.profiles[0].name).toContain('deepseek-v4-1-flash-261017');
  });

  it('adds a second profile without touching the active DeepSeek profile and switches cleanly', () => {
    const initial = normalizeAiConfig({
      apiBaseUrl: 'https://gateway.example.com/v1',
      apiKey: 'sk-gateway-key',
      modelName: 'deepseek-v4-1-flash-261017',
    });
    const deepseekId = initial.activeProfileId;

    // Add a new profile for Ollama
    const added = createAiProfile(initial, {
      name: 'Ollama 本地视觉',
      apiBaseUrl: 'http://127.0.0.1:11434/v1',
      modelName: 'qwen2.5-vl:7b',
    });
    expect(added.profiles).toHaveLength(2);
    expect(added.activeProfileId).not.toBe(deepseekId);
    expect(added.apiBaseUrl).toBe('http://127.0.0.1:11434/v1');
    expect(added.apiKey).toBe(''); // Must not leak previous profile API key

    // Edit newly added profile -> original DeepSeek profile remains untouched
    const edited = updateAiConfig(added, { modelName: 'qwen3-vl:8b' });
    const orig = edited.profiles.find((p) => p.id === deepseekId);
    expect(orig?.apiBaseUrl).toBe('https://gateway.example.com/v1');
    expect(orig?.apiKey).toBe('sk-gateway-key');
    expect(orig?.modelName).toBe('deepseek-v4-1-flash-261017');

    // Switch back to DeepSeek profile -> top-level active fields restored immediately
    const switched = selectAiProfile(edited, deepseekId);
    expect(switched.activeProfileId).toBe(deepseekId);
    expect(switched.apiBaseUrl).toBe('https://gateway.example.com/v1');
    expect(switched.modelName).toBe('deepseek-v4-1-flash-261017');
    expect(switched.apiKey).toBe('sk-gateway-key');
  });

  it('duplicates active profile (keeping gateway URL & key) and allows renaming & deleting safely', () => {
    const base = normalizeAiConfig({
      apiBaseUrl: 'https://gateway.example.com/v1',
      apiKey: 'sk-gateway',
      modelName: 'deepseek-v4-1-flash-261017',
    });
    const firstId = base.activeProfileId;

    const dup = duplicateAiProfile(base, firstId);
    expect(dup.profiles).toHaveLength(2);
    expect(dup.apiBaseUrl).toBe('https://gateway.example.com/v1');
    expect(dup.apiKey).toBe('sk-gateway');

    const renamed = renameAiProfile(dup, dup.activeProfileId, 'Claude Sonnet (自定义网关)');
    const updated = updateAiConfig(renamed, { modelName: 'claude-sonnet-4-5' });
    expect(updated.profiles.find((p) => p.id === updated.activeProfileId)?.name).toBe('Claude Sonnet (自定义网关)');
    expect(updated.profiles.find((p) => p.id === firstId)?.modelName).toBe('deepseek-v4-1-flash-261017');

    // Delete active duplicate -> automatically falls back to remaining profile
    const afterDelete = deleteAiProfile(updated, updated.activeProfileId);
    expect(afterDelete.profiles).toHaveLength(1);
    expect(afterDelete.activeProfileId).toBe(firstId);
    expect(afterDelete.modelName).toBe('deepseek-v4-1-flash-261017');

    // Cannot delete the last remaining profile
    const cannotDeleteLast = deleteAiProfile(afterDelete, firstId);
    expect(cannotDeleteLast.profiles).toHaveLength(1);
  });

  it('formats hostnames cleanly for display', () => {
    expect(formatProfileHost('https://gateway.example.com/v1')).toBe('gateway.example.com');
    expect(formatProfileHost('http://127.0.0.1:11434/v1')).toBe('127.0.0.1:11434');
    expect(formatProfileHost('')).toBe('未设置地址');
    expect(normalizeAiConfig(DEFAULT_AI_UI_CFG).profiles.length).toBeGreaterThanOrEqual(1);
  });
});
