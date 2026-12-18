import type { ApiType, ModelProfile, ProviderId } from './types';

export interface ProviderPreset {
  name: string;
  apiType: ApiType;
  base: string;
  model: string;
  recommendedModels: string[];
  fastExtra: Record<string, unknown>;
}

export const PROVIDERS: Record<ProviderId, ProviderPreset> = {
  claude: {
    name: 'Claude',
    apiType: 'anthropic',
    base: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-6',
    recommendedModels: ['claude-sonnet-4-6', 'claude-haiku-4-5', 'claude-opus-4-6'],
    fastExtra: {},
  },
  openai: {
    name: 'OpenAI',
    apiType: 'openai',
    base: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    recommendedModels: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
    fastExtra: {},
  },
  gemini: {
    name: 'Gemini',
    apiType: 'gemini',
    base: 'https://generativelanguage.googleapis.com',
    model: 'gemini-2.5-flash',
    recommendedModels: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'],
    fastExtra: {},
  },
  deepseek: {
    name: 'DeepSeek',
    apiType: 'openai',
    base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    recommendedModels: ['deepseek-chat', 'deepseek-reasoner'],
    fastExtra: { thinking: { type: 'disabled' } },
  },
  rootflowai: {
    name: 'RootFlowAI',
    apiType: 'openai',
    base: 'https://us.rootflowai.com/v1',
    model: 'deepseek-v4.1-flash',
    recommendedModels: ['deepseek-v4.1-flash'],
    fastExtra: {},
  },
  openrouter: {
    name: 'OpenRouter',
    apiType: 'openai',
    base: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
    recommendedModels: [
      'google/gemini-2.5-flash',
      'anthropic/claude-sonnet-4-6',
      'openai/gpt-4o-mini',
      'deepseek/deepseek-chat',
    ],
    fastExtra: {},
  },
  custom: {
    name: '自定义 / Ollama',
    apiType: 'openai',
    base: '',
    model: '',
    recommendedModels: [],
    fastExtra: {},
  },
};

export function normalizeOpenAIUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('Missing Base URL');
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

export function normalizeOpenAIModelsUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('Missing Base URL');
  if (/\/chat\/completions$/i.test(clean)) return clean.replace(/\/chat\/completions$/i, '/models');
  if (/\/models$/i.test(clean)) return clean;
  return `${clean}/models`;
}

export function normalizeAnthropicUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('Missing Base URL');
  if (/\/messages$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/messages`;
  return `${clean}/v1/messages`;
}

export function normalizeAnthropicModelsUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('Missing Base URL');
  if (/\/messages$/i.test(clean)) return clean.replace(/\/messages$/i, '/models');
  if (/\/models$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/models`;
  return `${clean}/v1/models`;
}

export function normalizeGeminiBase(base: string): string {
  let clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('Missing Base URL');
  // Strip accidental /openai suffix if user copied OpenAI-compat Gemini URL while using native Gemini protocol
  clean = clean.replace(/\/v1beta\/openai$/i, '').replace(/\/v1beta$/i, '').replace(/\/v1$/i, '');
  return clean;
}

export function normalizeGeminiGenerateUrl(base: string, model: string, stream: boolean): string {
  const root = normalizeGeminiBase(base);
  const cleanModel = String(model || '').trim().replace(/^models\//, '');
  if (!cleanModel) throw new Error('Missing Gemini model ID');
  const action = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
  return `${root}/v1beta/models/${encodeURIComponent(cleanModel)}:${action}`;
}

export function normalizeGeminiModelsUrl(base: string): string {
  const root = normalizeGeminiBase(base);
  return `${root}/v1beta/models?pageSize=100`;
}

export function isLocalEndpoint(base: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(base.trim());
}

export function sameEndpointOrigin(first: string, second: string) {
  try { return new URL(first).origin === new URL(second).origin; }
  catch { return false; }
}

export function isBuiltinHost(base: string): boolean {
  try {
    const host = new URL(base.trim()).hostname.toLowerCase();
    return [
      'api.anthropic.com',
      'api.openai.com',
      'generativelanguage.googleapis.com',
      'api.deepseek.com',
      'openrouter.ai',
    ].includes(host);
  } catch {
    return false;
  }
}

export function inferApiType(base: string, apiKey = ''): ApiType {
  const b = String(base || '').trim().toLowerCase();
  const k = String(apiKey || '').trim();
  if (k.startsWith('sk-ant-') || b.includes('anthropic') || /\/messages\/?$/.test(b)) {
    return 'anthropic';
  }
  if (b.includes('generativelanguage.googleapis.com') && !b.includes('/openai')) {
    return 'gemini';
  }
  if (k.startsWith('AIza') && !b.includes('/openai')) {
    return 'gemini';
  }
  return 'openai';
}

const NON_CHAT_MODEL_RE =
  /(embed|embedding|whisper|tts|dall-e|imagen|veo|moderation|audio-preview|transcribe|realtime|babbage|davinci|aqa|bisheng|rerank)/i;

export function filterChatModels(ids: string[]): string[] {
  const unique = [...new Set(ids.map((s) => String(s || '').trim().replace(/^models\//, '')).filter(Boolean))];
  const filtered = unique.filter((id) => !NON_CHAT_MODEL_RE.test(id));
  const list = filtered.length > 0 ? filtered : unique;
  const score = (id: string): number => {
    const low = id.toLowerCase();
    if (/claude-(sonnet|opus|haiku)-4|gemini-2\.5|gpt-4\.1|gpt-4o|deepseek-chat|o4-mini/.test(low)) return 0;
    if (/claude-3|gemini-2\.0|gpt-4|deepseek|qwen|llama/.test(low)) return 1;
    return 2;
  };
  return list.sort((a, b) => score(a) - score(b) || a.localeCompare(b));
}

export function normalizeProfile(raw: Partial<ModelProfile> = {}, idx = 0): ModelProfile {
  const provider: ProviderId = raw.provider && raw.provider in PROVIDERS ? raw.provider : 'custom';
  const preset = PROVIDERS[provider];
  const validTypes: ApiType[] = ['anthropic', 'openai', 'gemini'];
  const apiType: ApiType =
    raw.apiType && validTypes.includes(raw.apiType) ? raw.apiType : preset.apiType;
  const base = (raw.base != null ? String(raw.base) : preset.base).trim();
  const model = (raw.model != null ? String(raw.model) : preset.model).trim();
  const apiKey = (raw.apiKey != null ? String(raw.apiKey) : '').trim();
  const label =
    (raw.label != null ? String(raw.label) : '').trim() ||
    (model ? `${preset.name} · ${model}` : `${preset.name} #${idx + 1}`);

  return {
    id: raw.id || `prof_${Date.now()}_${idx}`,
    label,
    provider,
    apiType,
    base,
    model,
    apiKey,
  };
}

export function isProfileReady(profile: ModelProfile | null | undefined): profile is ModelProfile {
  if (!profile) return false;
  if (!profile.base.trim() || !profile.model.trim()) return false;
  if (!profile.apiKey.trim() && !isLocalEndpoint(profile.base)) return false;
  return true;
}

export function resolveProfile(profiles: ModelProfile[], preferredId?: string, fallbackId?: string): ModelProfile | null {
  if (!Array.isArray(profiles) || profiles.length === 0) return null;
  const candidates = [
    preferredId ? profiles.find((p) => p.id === preferredId) : undefined,
    fallbackId ? profiles.find((p) => p.id === fallbackId) : undefined,
    profiles[0],
  ];
  for (const c of candidates) {
    if (isProfileReady(c)) return c;
  }
  return null;
}

export function createDefaultProfiles(): ModelProfile[] {
  return [
    normalizeProfile(
      {
        id: 'default_gemini',
        label: 'Gemini Flash（阅读推荐）',
        provider: 'gemini',
        apiType: 'gemini',
        base: PROVIDERS.gemini.base,
        model: PROVIDERS.gemini.model,
        apiKey: '',
      },
      0,
    ),
    normalizeProfile(
      {
        id: 'default_claude',
        label: 'Claude Sonnet（发推写作推荐）',
        provider: 'claude',
        apiType: 'anthropic',
        base: PROVIDERS.claude.base,
        model: PROVIDERS.claude.model,
        apiKey: '',
      },
      1,
    ),
  ];
}
