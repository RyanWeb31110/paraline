import type { ApiType, ModelProfile, ProviderId } from './types';

export interface ProviderPreset {
  name: string;
  apiType: ApiType;
  base: string;
  model: string;
  fastExtra: Record<string, unknown>;
}

export const PROVIDERS: Record<ProviderId, ProviderPreset> = {
  claude: {
    name: 'Claude',
    apiType: 'anthropic',
    base: 'https://api.anthropic.com',
    model: 'claude-sonnet-4-6',
    fastExtra: {},
  },
  openai: {
    name: 'OpenAI',
    apiType: 'openai',
    base: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    fastExtra: {},
  },
  gemini: {
    name: 'Gemini',
    apiType: 'openai',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    fastExtra: { reasoning_effort: 'low' },
  },
  deepseek: {
    name: 'DeepSeek',
    apiType: 'openai',
    base: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    fastExtra: { thinking: { type: 'disabled' } },
  },
  openrouter: {
    name: 'OpenRouter',
    apiType: 'openai',
    base: 'https://openrouter.ai/api/v1',
    model: 'google/gemini-2.5-flash',
    fastExtra: {},
  },
  custom: {
    name: '自定义 / Ollama',
    apiType: 'openai',
    base: '',
    model: '',
    fastExtra: {},
  },
};

export function normalizeOpenAIUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('缺少接口地址（Base URL）');
  if (/\/chat\/completions$/i.test(clean)) return clean;
  return `${clean}/chat/completions`;
}

export function normalizeAnthropicUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) throw new Error('缺少接口地址（Base URL）');
  if (/\/messages$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/messages`;
  return `${clean}/v1/messages`;
}

export function isLocalEndpoint(base: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?/i.test(base.trim());
}

export function normalizeProfile(raw: Partial<ModelProfile> = {}, idx = 0): ModelProfile {
  const provider: ProviderId = raw.provider && raw.provider in PROVIDERS ? raw.provider : 'custom';
  const preset = PROVIDERS[provider];
  const apiType: ApiType = raw.apiType === 'anthropic' || raw.apiType === 'openai' ? raw.apiType : preset.apiType;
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
        apiType: 'openai',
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
