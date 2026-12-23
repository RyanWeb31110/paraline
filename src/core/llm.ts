import {
  buildHashtagSystem,
  buildHashtagUser,
  parseHashtagSuggestions,
  type HashtagSuggestion,
} from './hashtags';
import { getLangMeta } from './languages';
import { makeBatchParser, makeComposeParser } from './parsers';
import {
  DEFAULT_DIRECTIONS,
  buildBatchSystem,
  buildBatchUser,
  buildComposeSystem,
  buildComposeUser,
} from './prompts';
import {
  PROVIDERS,
  filterChatModels,
  inferApiType,
  isLocalEndpoint,
  normalizeAnthropicModelsUrl,
  normalizeAnthropicUrl,
  normalizeGeminiGenerateUrl,
  normalizeGeminiModelsUrl,
  normalizeOpenAIModelsUrl,
  normalizeOpenAIUrl,
} from './providers';
import type {
  ApiType,
  BatchTranslateItem,
  ComposeDirection,
  ComposePresetId,
  ComposeVariant,
  ModelProfile,
  TargetLang,
  TranslationDomain,
} from './types';

interface HttpError extends Error {
  status?: number;
}

interface CallOptions {
  pngBase64?: string;
  audioBase64?: { mimeType: string; data: string };
  stream?: boolean;
  signal?: AbortSignal;
  onText?: (chunk: string) => void;
  onActivity?: () => void;
  extra?: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
  useCache?: boolean;
  fast?: boolean;
}

// ---------------- Anthropic Native REST & SSE ----------------
export async function anthropicCall(
  cfg: ModelProfile,
  system: string,
  user: string,
  opts: CallOptions = {},
): Promise<string> {
  const { stream = false, signal, onText, extra = {}, maxTokens = 8192, temperature, useCache = true } = opts;
  const url = normalizeAnthropicUrl(cfg.base || PROVIDERS.claude.base);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey;

  const body: Record<string, unknown> = {
    model: cfg.model,
    max_tokens: maxTokens,
    stream,
    ...extra,
    system: useCache ? [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] : system,
    messages: [{ role: 'user', content: opts.pngBase64 ? [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: opts.pngBase64 } },
      { type: 'text', text: user },
    ] : user }],
  };
  if (typeof temperature === 'number') body.temperature = temperature;

  const r = await fetch(url, { method: 'POST', signal, headers, body: JSON.stringify(body) });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    const err: HttpError = new Error(`${r.status} ${t.slice(0, 220)}`);
    err.status = r.status;
    throw err;
  }
  if (!stream) {
    const j = (await r.json()) as { stop_reason?: string; content?: Array<{ type: string; text?: string }> };
    if (j.stop_reason === 'refusal') throw new Error('Model refused the request');
    return (j.content || [])
      .filter((b) => b.type === 'text')
      .map((b) => b.text || '')
      .join('')
      .trim();
  }
  const reader = r.body?.getReader();
  if (!reader) return '';
  const dec = new TextDecoder();
  let rest = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += dec.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const m = line.match(/^data:\s*(.*)$/);
      if (!m || !m[1] || m[1] === '[DONE]') continue;
      let j: Record<string, unknown>;
      try {
        j = JSON.parse(m[1]);
      } catch {
        continue;
      }
      if (j.type === 'content_block_delta') {
        const delta = j.delta as { type?: string; text?: string } | undefined;
        if (delta?.type === 'text_delta' && delta.text) {
          full += delta.text;
          onText?.(delta.text);
        }
      } else if (j.type === 'message_delta') {
        const delta = j.delta as { stop_reason?: string } | undefined;
        if (delta?.stop_reason === 'refusal') throw new Error('Model refused the request');
      } else if (j.type === 'error') {
        const e = j.error as { message?: string } | undefined;
        throw new Error(e?.message || 'Anthropic stream error');
      }
    }
  }
  return full;
}

// ---------------- Google Gemini Native REST & SSE ----------------
interface GeminiPart {
  text?: string;
  thought?: boolean;
}
interface GeminiResponsePayload {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

function extractGeminiText(payload: GeminiResponsePayload): string {
  const parts = payload.candidates?.[0]?.content?.parts || [];
  return parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text || '')
    .join('');
}

export async function geminiCall(
  cfg: ModelProfile,
  system: string,
  user: string,
  opts: CallOptions = {},
): Promise<string> {
  const { stream = false, signal, onText, onActivity, maxTokens, temperature, useCache = true, fast = false } = opts;
  const url = normalizeGeminiGenerateUrl(cfg.base || PROVIDERS.gemini.base, cfg.model, stream);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers['x-goog-api-key'] = cfg.apiKey;

  const generationConfig: Record<string, unknown> = {};
  if (typeof maxTokens === 'number') generationConfig.maxOutputTokens = maxTokens;
  if (typeof temperature === 'number') generationConfig.temperature = temperature;
  // Reduce thinking latency on fast translation/subtitle/ASR paths;
  // if a relay/model rejects thinkingConfig with 400/422, callers retry with useCache=false.
  if (fast && useCache) {
    if (/gemini-2\.5-flash/i.test(cfg.model)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    } else if (/gemini-(?:3|4)/i.test(cfg.model)) {
      // Gemini 3.8 Flash & Gemini 4 default to medium/high thinking and reject "minimal";
      // "low" is supported across all Gemini 3.x / 4.x models and cuts TTFT sharply.
      generationConfig.thinkingConfig = { thinkingLevel: 'low' };
    }
  }

  const userParts: Array<Record<string, unknown>> = [];
  if (opts.pngBase64) {
    userParts.push({ inlineData: { mimeType: 'image/png', data: opts.pngBase64 } });
  }
  if (opts.audioBase64) {
    userParts.push({ inlineData: { mimeType: opts.audioBase64.mimeType, data: opts.audioBase64.data } });
  }
  userParts.push({ text: user });

  const body: Record<string, unknown> = {
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: userParts }],
    generationConfig,
  };

  const r = await fetch(url, { method: 'POST', signal, headers, body: JSON.stringify(body) });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    const err: HttpError = new Error(`${r.status} ${t.slice(0, 220)}`);
    err.status = r.status;
    throw err;
  }
  if (!stream) {
    const j = (await r.json()) as GeminiResponsePayload;
    if (j.error?.message) throw new Error(j.error.message);
    return extractGeminiText(j).trim();
  }

  const reader = r.body?.getReader();
  if (!reader) return '';
  const dec = new TextDecoder();
  let rest = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += dec.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const m = line.match(/^data:\s*(.*)$/);
      if (!m || !m[1] || m[1] === '[DONE]') continue;
      let j: GeminiResponsePayload;
      try {
        j = JSON.parse(m[1]);
      } catch {
        continue;
      }
      if (j.error?.message) throw new Error(j.error.message);
      onActivity?.();
      const chunk = extractGeminiText(j);
      if (chunk) {
        full += chunk;
        onText?.(chunk);
      }
    }
  }
  return full;
}

// ---------------- OpenAI Native / Compatible REST & SSE ----------------
export async function openaiCall(
  cfg: ModelProfile,
  system: string,
  user: string,
  opts: CallOptions = {},
): Promise<string> {
  const { stream = false, signal, onText, extra = {}, maxTokens, temperature } = opts;
  const url = normalizeOpenAIUrl(cfg.base);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;

  const body: Record<string, unknown> = {
    model: cfg.model,
    stream,
    ...extra,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: opts.pngBase64 ? [
        { type: 'text', text: user }, { type: 'image_url', image_url: { url: `data:image/png;base64,${opts.pngBase64}` } },
      ] : user },
    ],
  };
  if (typeof maxTokens === 'number') body.max_tokens = maxTokens;
  if (typeof temperature === 'number') body.temperature = temperature;

  const r = await fetch(url, { method: 'POST', signal, headers, body: JSON.stringify(body) });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    const err: HttpError = new Error(`${r.status} ${t.slice(0, 220)}`);
    err.status = r.status;
    throw err;
  }
  if (!stream) {
    const j = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return (j.choices?.[0]?.message?.content || '').trim();
  }
  const reader = r.body?.getReader();
  if (!reader) return '';
  const dec = new TextDecoder();
  let rest = '';
  let full = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    rest += dec.decode(value, { stream: true });
    const lines = rest.split(/\r?\n/);
    rest = lines.pop() ?? '';
    for (const line of lines) {
      const m = line.match(/^data:\s*(.*)$/);
      if (!m || !m[1] || m[1] === '[DONE]') continue;
      let j: {
        choices?: Array<{ delta?: { content?: string; reasoning_content?: string; reasoning?: string }; finish_reason?: string }>;
        error?: { message?: string };
      };
      try {
        j = JSON.parse(m[1]);
      } catch {
        continue;
      }
      if (j.error) throw new Error(j.error.message || 'Model stream error');
      if (j.choices?.[0]?.finish_reason === 'length') throw new Error('Model response truncated');
      const delta = j.choices?.[0]?.delta;
      if (delta?.reasoning_content || delta?.reasoning) opts.onActivity?.();
      const d = delta?.content;
      if (d) {
        full += d;
        onText?.(d);
      }
    }
  }
  return full;
}

// ---------------- Auto-Detect Protocol & Fetch Models (0 Token Cost) ----------------
export interface DiscoverResult {
  ok: boolean;
  apiType: ApiType;
  models: string[];
  detectedBy: 'probe' | 'heuristic';
  error?: string;
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>, ms = 9000) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { method: 'GET', headers, signal: ac.signal });
    const text = await r.text().catch(() => '');
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {}
    return { ok: r.ok, status: r.status, json, text };
  } finally {
    clearTimeout(timer);
  }
}

async function probeGemini(base: string, apiKey: string) {
  const url = normalizeGeminiModelsUrl(base);
  const headers: Record<string, string> = {};
  if (apiKey) headers['x-goog-api-key'] = apiKey;
  const res = await fetchJsonWithTimeout(url, headers);
  if (!res.ok) return { ok: false as const, status: res.status, text: res.text };
  const payload = res.json as {
    models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
  } | null;
  if (!payload || !Array.isArray(payload.models)) {
    return { ok: false as const, status: 422, text: 'Not a Gemini models response' };
  }
  const ids = payload.models
    .filter((m) => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, ''))
    .filter(Boolean);
  return { ok: true as const, models: filterChatModels(ids) };
}

async function probeAnthropic(base: string, apiKey: string) {
  const url = normalizeAnthropicModelsUrl(base);
  const headers: Record<string, string> = {
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  };
  if (apiKey) headers['x-api-key'] = apiKey;
  const res = await fetchJsonWithTimeout(url, headers);
  if (!res.ok) return { ok: false as const, status: res.status, text: res.text };
  const payload = res.json as { data?: Array<{ id?: string }> } | null;
  if (!payload || !Array.isArray(payload.data)) {
    return { ok: false as const, status: 422, text: 'Not an Anthropic models response' };
  }
  const ids = payload.data.map((m) => String(m.id || '')).filter(Boolean);
  return { ok: true as const, models: filterChatModels(ids) };
}

async function probeOpenAI(base: string, apiKey: string) {
  const url = normalizeOpenAIModelsUrl(base);
  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetchJsonWithTimeout(url, headers);
  if (res.ok) {
    const payload = res.json as { data?: Array<{ id?: string }>; models?: Array<{ name?: string }> } | null;
    if (payload && Array.isArray(payload.data)) {
      const ids = payload.data.map((m) => String(m.id || '')).filter(Boolean);
      return { ok: true as const, models: filterChatModels(ids) };
    }
    if (payload && Array.isArray(payload.models)) {
      const ids = payload.models.map((m) => String(m.name || '')).filter(Boolean);
      return { ok: true as const, models: filterChatModels(ids) };
    }
  }
  // Ollama native /api/tags fallback on localhost
  if (isLocalEndpoint(base)) {
    try {
      const origin = new URL(base).origin;
      const ollama = await fetchJsonWithTimeout(`${origin}/api/tags`, {});
      const payload = ollama.json as { models?: Array<{ name?: string }> } | null;
      if (ollama.ok && payload && Array.isArray(payload.models)) {
        const ids = payload.models.map((m) => String(m.name || '')).filter(Boolean);
        return { ok: true as const, models: filterChatModels(ids) };
      }
    } catch {}
  }
  return { ok: false as const, status: res.status, text: res.text };
}

export async function discoverEndpoint(base: string, apiKey: string): Promise<DiscoverResult> {
  const cleanBase = String(base || '').trim();
  const cleanKey = String(apiKey || '').trim();
  const inferred = inferApiType(cleanBase, cleanKey);
  if (!cleanBase) {
    return { ok: false, apiType: inferred, models: [], detectedBy: 'heuristic', error: 'Missing Base URL' };
  }
  if (!cleanKey && !isLocalEndpoint(cleanBase)) {
    return { ok: false, apiType: inferred, models: [], detectedBy: 'heuristic', error: 'Missing API Key' };
  }

  // Order probes so native protocol for the URL/key is always attempted first
  const order: ApiType[] =
    inferred === 'anthropic'
      ? ['anthropic', 'openai', 'gemini']
      : inferred === 'gemini'
        ? ['gemini', 'openai', 'anthropic']
        : ['openai', 'anthropic', 'gemini'];

  let authError = '';
  let networkError = '';

  for (const proto of order) {
    try {
      const res =
        proto === 'gemini'
          ? await probeGemini(cleanBase, cleanKey)
          : proto === 'anthropic'
            ? await probeAnthropic(cleanBase, cleanKey)
            : await probeOpenAI(cleanBase, cleanKey);
      if (res.ok) {
        return { ok: true, apiType: proto, models: res.models, detectedBy: 'probe' };
      }
      if ((res.status === 401 || res.status === 403) && !authError) {
        authError = `${res.status} ${String(res.text || 'Invalid API Key').slice(0, 140)}`;
      }
    } catch (err) {
      if (!networkError) networkError = String((err as Error)?.message || err);
    }
  }

  if (authError) {
    return { ok: false, apiType: inferred, models: [], detectedBy: 'heuristic', error: authError };
  }
  if (networkError && /Failed to fetch|NetworkError/i.test(networkError)) {
    return { ok: false, apiType: inferred, models: [], detectedBy: 'heuristic', error: networkError };
  }
  // Endpoint is reachable or disabled /models — gracefully fall back to heuristic protocol so user can pick/type model
  return { ok: true, apiType: inferred, models: [], detectedBy: 'heuristic' };
}

// ---------------- Unified Model Runner & High-Level Streams ----------------
export async function callModel(
  profile: ModelProfile,
  system: string,
  user: string,
  opts: CallOptions,
): Promise<string> {
  if (profile.apiType === 'anthropic') return anthropicCall(profile, system, user, opts);
  if (profile.apiType === 'gemini') return geminiCall(profile, system, user, opts);
  return openaiCall(profile, system, user, opts);
}

async function withParamFallback<T>(
  run: (extra: Record<string, unknown>, limitMs: number, allowOptional: boolean) => Promise<T>,
  firstExtra: Record<string, unknown>,
  firstMs: number,
  fallbackMs = 30000,
  opts: { externalSignal?: AbortSignal; retryOnBadRequest?: boolean } = {},
): Promise<T> {
  const hasExtra = Object.keys(firstExtra).length > 0 || !!opts.retryOnBadRequest;
  try {
    return await run(firstExtra, firstMs, true);
  } catch (e) {
    const err = e as HttpError;
    if (opts.externalSignal?.aborted) throw err;
    if (!hasExtra || (err.status !== 400 && err.status !== 422)) throw err;
    return await run({}, fallbackMs, false);
  }
}

export async function streamBatchTranslate(
  profile: ModelProfile,
  items: BatchTranslateItem[],
  {
    targetLang,
    domain,
    onPartial,
    onItem,
    signal: externalSignal,
    firstTokenMs = 20000,
  }: {
    targetLang: TargetLang;
    domain: TranslationDomain;
    onPartial?: (id: number, text: string) => void;
    onItem: (id: number, text: string) => void;
    signal?: AbortSignal;
    firstTokenMs?: number;
  },
): Promise<void> {
  if (!items.length) return;
  const system = buildBatchSystem(targetLang, domain);
  const user = buildBatchUser(items, targetLang);
  const done = new Set<number>();
  const fastExtra = profile.apiType === 'openai' ? PROVIDERS[profile.provider]?.fastExtra || {} : {};

  const runAttempt = async (extra: Record<string, unknown>, limitMs: number, allowOptional: boolean) => {
    if (done.size >= items.length) return;
    const parser = makeBatchParser(onItem, onPartial, done);
    const ac = new AbortController();
    const onExtAbort = () => ac.abort();
    if (externalSignal) {
      if (externalSignal.aborted) throw new DOMException('Aborted', 'AbortError');
      externalSignal.addEventListener('abort', onExtAbort, { once: true });
    }
    let got = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      if (!got) {
        timedOut = true;
        ac.abort();
      }
    }, limitMs);
    const onText = (chunk: string) => {
      got = true;
      parser.push(chunk);
    };
    try {
      await callModel(profile, system, user, {
        stream: true,
        signal: ac.signal,
        onText,
        onActivity: () => {
          got = true;
        },
        extra,
        useCache: allowOptional,
        fast: true,
      });
      parser.end();
    } catch (err) {
      if (timedOut && !externalSignal?.aborted) {
        throw new Error(`Model response timed out (${Math.round(limitMs / 1000)}s)`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExtAbort);
    }
  };

  await withParamFallback(runAttempt, fastExtra, firstTokenMs, 35000, {
    externalSignal,
    retryOnBadRequest: true,
  });
}

export async function streamComposeVariants(
  profile: ModelProfile,
  draft: string,
  {
    presetId = 'x' as ComposePresetId,
    targetLang = 'en' as TargetLang,
    noteLang = 'zh-CN' as TargetLang,
    directions = DEFAULT_DIRECTIONS,
    context = '',
    refinement = '',
    regenerate = false,
    previous = [] as string[],
    showNotes = true,
    onPartial,
    onItem,
    signal: externalSignal,
    firstTokenMs = 15000,
  }: {
    presetId?: ComposePresetId;
    targetLang?: TargetLang;
    noteLang?: TargetLang;
    directions?: ComposeDirection[];
    context?: string;
    refinement?: string;
    regenerate?: boolean;
    previous?: string[];
    showNotes?: boolean;
    onPartial?: (idx: number, variant: ComposeVariant) => void;
    onItem: (idx: number, variant: ComposeVariant) => void;
    signal?: AbortSignal;
    firstTokenMs?: number;
  },
): Promise<void> {
  const system = buildComposeSystem(directions, { showNotes, presetId, targetLang, noteLang });
  const user = buildComposeUser(draft, { targetLang, context, refinement, regenerate, previous });
  const done = new Set<number>();

  const runAttempt = async (extra: Record<string, unknown>, limitMs: number, allowTemp: boolean) => {
    if (done.size >= 5) return;
    const parser = makeComposeParser(onItem, onPartial, done);
    const ac = new AbortController();
    const onExtAbort = () => ac.abort();
    if (externalSignal) {
      if (externalSignal.aborted) throw new DOMException('Aborted', 'AbortError');
      externalSignal.addEventListener('abort', onExtAbort, { once: true });
    }
    let got = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      if (!got) {
        timedOut = true;
        ac.abort();
      }
    }, limitMs);
    const onText = (chunk: string) => {
      got = true;
      parser.push(chunk);
    };
    try {
      const temperature = allowTemp ? (regenerate ? 0.9 : 0.75) : undefined;
      await callModel(profile, system, user, {
        stream: true,
        signal: ac.signal,
        onText,
        onActivity: () => {
          got = true;
        },
        extra,
        temperature,
        useCache: allowTemp,
      });
      parser.end();
    } catch (err) {
      if (timedOut && !externalSignal?.aborted) {
        throw new Error(`Model response timed out (${Math.round(limitMs / 1000)}s)`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExtAbort);
    }
  };

  await withParamFallback(runAttempt, {}, firstTokenMs, 35000, {
    externalSignal,
    retryOnBadRequest: true,
  });
  if (done.size === 0) {
    throw new Error('Model did not return 5 formatted variations. Please check the model ID or retry.');
  }
}

export async function suggestHashtags(
  profile: ModelProfile,
  draft: string,
  opts: {
    context?: string;
    noteLang?: TargetLang;
    previous?: string[];
    regenerate?: boolean;
    signal?: AbortSignal;
  } = {},
): Promise<HashtagSuggestion[]> {
  const { context = '', noteLang = 'zh-CN', previous = [], regenerate = false, signal: externalSignal } = opts;
  const system = buildHashtagSystem(noteLang);
  const user = buildHashtagUser(draft, { context, previous, regenerate });
  const fastExtra = profile.apiType === 'openai' ? PROVIDERS[profile.provider]?.fastExtra || {} : {};

  const runAttempt = async (extra: Record<string, unknown>, limitMs: number, allowTemp: boolean) => {
    const ac = new AbortController();
    const onExtAbort = () => ac.abort();
    if (externalSignal) {
      if (externalSignal.aborted) throw new DOMException('Aborted', 'AbortError');
      externalSignal.addEventListener('abort', onExtAbort, { once: true });
    }
    let got = false;
    let timedOut = false;
    const timer = setTimeout(() => {
      if (!got) {
        timedOut = true;
        ac.abort();
      }
    }, limitMs);
    try {
      // Use streaming + generous maxTokens so reasoning/thinking relays (e.g. DeepSeek V4 / Gemini thinking)
      // never exhaust token budget on reasoning_content before outputting the JSON array.
      const raw = await callModel(profile, system, user, {
        stream: true,
        signal: ac.signal,
        onText: () => {
          got = true;
        },
        onActivity: () => {
          got = true;
        },
        extra,
        temperature: allowTemp ? (regenerate ? 0.85 : 0.45) : undefined,
        useCache: false,
        fast: true,
      });
      return parseHashtagSuggestions(raw, draft);
    } catch (err) {
      if (timedOut && !externalSignal?.aborted) {
        throw new Error(`Model response timed out (${Math.round(limitMs / 1000)}s)`);
      }
      throw err;
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExtAbort);
    }
  };

  const tags = await withParamFallback(runAttempt, fastExtra, 25000, 35000, {
    externalSignal,
    retryOnBadRequest: true,
  });
  if (tags.length === 0) {
    throw new Error('Model did not return valid hashtags. Please retry.');
  }
  return tags;
}

export async function pingProfile(profile: ModelProfile): Promise<{ sample: string; ms: number }> {
  const t0 = Date.now();
  const sys = 'Translate the user sentence into concise natural English. Output only the translation.';
  const user = '我们起飞了！';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    const sample = await callModel(profile, sys, user, {
      stream: false,
      signal: ac.signal,
      maxTokens: 128,
      useCache: false,
    });
    if (!sample) throw new Error('Empty response from model');
    return { sample: sample.slice(0, 100), ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function googleTranslate(text: string, targetLang: TargetLang, signal?: AbortSignal): Promise<string> {
  const tl = getLangMeta(targetLang).googleCode;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t`;
  const r = await fetch(url, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: 'q=' + encodeURIComponent(text),
  });
  if (!r.ok) throw new Error(`Google Translate HTTP ${r.status}`);
  const j = (await r.json()) as [Array<[string]>];
  return (j[0] || []).map((seg) => seg[0]).join('');
}
