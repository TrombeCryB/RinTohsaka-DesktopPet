export interface AiModelProfile {
  id: string;
  name: string;
  providerMode: 'openai_compat' | 'local_gguf';
  apiBaseUrl: string;
  apiKey: string;
  modelName: string;
  localModelPath: string;
  localMmprojPath: string;
  llamaServerPath: string;
}

export interface AiBrainUiConfig {
  enabled: boolean;
  providerMode: 'openai_compat' | 'local_gguf';
  apiBaseUrl: string;
  apiKey: string;
  modelName: string;
  localModelPath: string;
  localMmprojPath: string;
  llamaServerPath: string;
  allowScreenVision: boolean;
  allowSystemTelemetry: boolean;
  autoObserveIntervalSec: number;
  ttsMode: 'offline_pack' | 'local_weights' | 'colab_gradio';
  localSpeaker?: string;
  localTtsWeightDir: string;
  localTtsEndpoint: string;
  localTtsGptSovitsUrl: string;
  voiceSelectionMode: 'prefer_voiced' | 'free_create';
  customVoicePackDir: string;
  activeProfileId: string;
  profiles: AiModelProfile[];
}

export const API_PRESETS = [
  { label: 'Ollama 本地', url: 'http://127.0.0.1:11434/v1', model: 'qwen2.5-vl:7b' },
  { label: 'LM Studio', url: 'http://127.0.0.1:1234/v1', model: 'local-model' },
  { label: 'OpenAI', url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'DeepSeek', url: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  { label: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash' },
] as const;

const MODEL_FIELD_KEYS = [
  'providerMode',
  'apiBaseUrl',
  'apiKey',
  'modelName',
  'localModelPath',
  'localMmprojPath',
  'llamaServerPath',
] as const;

type ModelFieldKey = (typeof MODEL_FIELD_KEYS)[number];

export function formatProfileHost(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '未设置地址';
  try {
    const parsed = new URL(trimmed);
    return parsed.host || trimmed;
  } catch {
    return trimmed.replace(/^https?:\/\//i, '').split('/')[0] || trimmed;
  }
}

export function inferProfileName(
  modelName: string,
  apiBaseUrl: string,
  providerMode: 'openai_compat' | 'local_gguf',
): string {
  if (providerMode === 'local_gguf') {
    return modelName.trim() ? `本地 GGUF · ${modelName.trim()}` : '本地 GGUF 模型';
  }
  const cleanModel = (modelName || '').trim();
  const host = formatProfileHost(apiBaseUrl);
  if (cleanModel) {
    if (host && host !== '未设置地址') {
      return `${cleanModel} (${host})`;
    }
    return cleanModel;
  }
  return host !== '未设置地址' ? `模型配置 (${host})` : '默认模型配置';
}

function createProfileId(): string {
  return `prof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function sanitizeProfile(raw: Partial<AiModelProfile> | null | undefined, idx: number): AiModelProfile {
  const providerMode: 'openai_compat' | 'local_gguf' =
    raw?.providerMode === 'local_gguf' ? 'local_gguf' : 'openai_compat';
  const apiBaseUrl = typeof raw?.apiBaseUrl === 'string' ? raw.apiBaseUrl : 'http://127.0.0.1:11434/v1';
  const apiKey = typeof raw?.apiKey === 'string' ? raw.apiKey : '';
  const modelName = typeof raw?.modelName === 'string' ? raw.modelName : '';
  const localModelPath = typeof raw?.localModelPath === 'string' ? raw.localModelPath : '';
  const localMmprojPath = typeof raw?.localMmprojPath === 'string' ? raw.localMmprojPath : '';
  const llamaServerPath = typeof raw?.llamaServerPath === 'string' ? raw.llamaServerPath : '';
  const id = typeof raw?.id === 'string' && raw.id.trim() ? raw.id.trim() : `prof_init_${idx + 1}`;
  const name =
    typeof raw?.name === 'string' && raw.name.trim()
      ? raw.name
      : inferProfileName(modelName, apiBaseUrl, providerMode);
  return {
    id,
    name,
    providerMode,
    apiBaseUrl,
    apiKey,
    modelName,
    localModelPath,
    localMmprojPath,
    llamaServerPath,
  };
}

function extractModelFields(src: Pick<AiModelProfile, ModelFieldKey>): Pick<AiModelProfile, ModelFieldKey> {
  return {
    providerMode: src.providerMode,
    apiBaseUrl: src.apiBaseUrl,
    apiKey: src.apiKey,
    modelName: src.modelName,
    localModelPath: src.localModelPath,
    localMmprojPath: src.localMmprojPath,
    llamaServerPath: src.llamaServerPath,
  };
}

export const DEFAULT_PROFILE: AiModelProfile = {
  id: 'prof_default',
  name: 'Ollama 本地 (qwen2.5-vl:7b)',
  providerMode: 'openai_compat',
  apiBaseUrl: 'http://127.0.0.1:11434/v1',
  apiKey: '',
  modelName: 'qwen2.5-vl:7b',
  localModelPath: '',
  localMmprojPath: '',
  llamaServerPath: '',
};

export const DEFAULT_AI_UI_CFG: AiBrainUiConfig = {
  enabled: false,
  providerMode: DEFAULT_PROFILE.providerMode,
  apiBaseUrl: DEFAULT_PROFILE.apiBaseUrl,
  apiKey: DEFAULT_PROFILE.apiKey,
  modelName: DEFAULT_PROFILE.modelName,
  localModelPath: DEFAULT_PROFILE.localModelPath,
  localMmprojPath: DEFAULT_PROFILE.localMmprojPath,
  llamaServerPath: DEFAULT_PROFILE.llamaServerPath,
  allowScreenVision: false,
  allowSystemTelemetry: false,
  autoObserveIntervalSec: 45,
  ttsMode: 'offline_pack',
  localTtsWeightDir: '',
  localTtsEndpoint: 'http://127.0.0.1:38475',
  localTtsGptSovitsUrl: '',
  voiceSelectionMode: 'prefer_voiced',
  customVoicePackDir: '',
  activeProfileId: DEFAULT_PROFILE.id,
  profiles: [{ ...DEFAULT_PROFILE }],
};

export function normalizeAiConfig(raw?: Partial<AiBrainUiConfig> | null): AiBrainUiConfig {
  const merged = { ...DEFAULT_AI_UI_CFG, ...(raw || {}) };
  let profiles: AiModelProfile[];

  if (Array.isArray(raw?.profiles) && raw.profiles.length > 0) {
    profiles = raw.profiles.map((p, i) => sanitizeProfile(p, i));
  } else {
    const migrated = sanitizeProfile(
      {
        id: typeof raw?.activeProfileId === 'string' && raw.activeProfileId.trim()
          ? raw.activeProfileId.trim()
          : 'prof_primary',
        name: inferProfileName(merged.modelName, merged.apiBaseUrl, merged.providerMode),
        providerMode: merged.providerMode,
        apiBaseUrl: merged.apiBaseUrl,
        apiKey: merged.apiKey,
        modelName: merged.modelName,
        localModelPath: merged.localModelPath,
        localMmprojPath: merged.localMmprojPath,
        llamaServerPath: merged.llamaServerPath,
      },
      0,
    );
    profiles = [migrated];
  }

  const active =
    profiles.find((p) => p.id === raw?.activeProfileId) ||
    profiles[0];

  return {
    ...merged,
    ...extractModelFields(active),
    activeProfileId: active.id,
    profiles,
  };
}

export function updateAiConfig(
  current: AiBrainUiConfig,
  patch: Partial<AiBrainUiConfig>,
): AiBrainUiConfig {
  const base = normalizeAiConfig(current);
  const next: AiBrainUiConfig = { ...base, ...patch };
  const touchedModelField = MODEL_FIELD_KEYS.some((k) => k in patch);
  if (touchedModelField) {
    next.profiles = base.profiles.map((p) =>
      p.id === base.activeProfileId
        ? {
            ...p,
            ...extractModelFields(next),
          }
        : p,
    );
  }
  return next;
}

export function selectAiProfile(current: AiBrainUiConfig, profileId: string): AiBrainUiConfig {
  const base = normalizeAiConfig(current);
  const target = base.profiles.find((p) => p.id === profileId);
  if (!target) return base;
  return {
    ...base,
    ...extractModelFields(target),
    activeProfileId: target.id,
  };
}

export function createAiProfile(
  current: AiBrainUiConfig,
  preset?: Partial<Omit<AiModelProfile, 'id'>>,
): AiBrainUiConfig {
  const base = normalizeAiConfig(current);
  const nextIndex = base.profiles.length + 1;
  const providerMode = preset?.providerMode === 'local_gguf' ? 'local_gguf' : 'openai_compat';
  const newProfile: AiModelProfile = {
    id: createProfileId(),
    name: preset?.name?.trim() || `新模型配置 ${nextIndex}`,
    providerMode,
    apiBaseUrl: preset?.apiBaseUrl ?? 'https://api.openai.com/v1',
    apiKey: preset?.apiKey ?? '',
    modelName: preset?.modelName ?? '',
    localModelPath: preset?.localModelPath ?? '',
    localMmprojPath: preset?.localMmprojPath ?? '',
    llamaServerPath: preset?.llamaServerPath ?? '',
  };
  return {
    ...base,
    ...extractModelFields(newProfile),
    activeProfileId: newProfile.id,
    profiles: [...base.profiles, newProfile],
  };
}

export function duplicateAiProfile(current: AiBrainUiConfig, profileId: string): AiBrainUiConfig {
  const base = normalizeAiConfig(current);
  const src = base.profiles.find((p) => p.id === profileId) || base.profiles[0];
  const copy: AiModelProfile = {
    ...src,
    id: createProfileId(),
    name: `${src.name.trim() || '模型配置'} (副本)`,
  };
  return {
    ...base,
    ...extractModelFields(copy),
    activeProfileId: copy.id,
    profiles: [...base.profiles, copy],
  };
}

export function renameAiProfile(
  current: AiBrainUiConfig,
  profileId: string,
  name: string,
): AiBrainUiConfig {
  const base = normalizeAiConfig(current);
  return {
    ...base,
    profiles: base.profiles.map((p) => (p.id === profileId ? { ...p, name } : p)),
  };
}

export function deleteAiProfile(current: AiBrainUiConfig, profileId: string): AiBrainUiConfig {
  const base = normalizeAiConfig(current);
  if (base.profiles.length <= 1) return base;
  const remaining = base.profiles.filter((p) => p.id !== profileId);
  if (remaining.length === base.profiles.length) return base;
  const nextActive =
    base.activeProfileId === profileId
      ? remaining[0]
      : remaining.find((p) => p.id === base.activeProfileId) || remaining[0];
  return {
    ...base,
    ...extractModelFields(nextActive),
    activeProfileId: nextActive.id,
    profiles: remaining,
  };
}
