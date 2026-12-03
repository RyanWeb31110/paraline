import { getLangMeta } from './languages';
import { makeBatchParser, makeComposeParser } from './parsers';
import {
  DEFAULT_DIRECTIONS,
  buildBatchSystem,
  buildBatchUser,
  buildComposeSystem,
  buildComposeUser,
} from './prompts';
import { PROVIDERS, normalizeAnthropicUrl, normalizeOpenAIUrl } from './providers';
import type {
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
  stream?: boolean;
  signal?: AbortSignal;
  onText?: (chunk: string) => void;
  extra?: Record<string, unknown>;
  maxTokens?: number;
  temperature?: number;
  useCache?: boolean;
}

export async function anthropicCall(
  cfg: ModelProfile,
  system: string,
  user: string,
  opts: CallOptions = {},
): Promise<string> {
  const { stream = false, signal, onText, extra = {}, maxTokens = 4096, temperature, useCache = true } = opts;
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
    messages: [{ role: 'user', content: user }],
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
      { role: 'user', content: user },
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
      let j: { choices?: Array<{ delta?: { content?: string } }> };
      try {
        j = JSON.parse(m[1]);
      } catch {
        continue;
      }
      const d = j.choices?.[0]?.delta?.content;
      if (d) {
        full += d;
        onText?.(d);
      }
    }
  }
  return full;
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
    if (err.status && err.status >= 400 && err.status < 500 && err.status !== 400 && err.status !== 422) {
      throw err;
    }
    if (!hasExtra && err.name !== 'AbortError') throw err;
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
    firstTokenMs = 12000,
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
  const fastExtra = PROVIDERS[profile.provider]?.fastExtra || {};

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
    const timer = setTimeout(() => {
      if (!got) ac.abort();
    }, limitMs);
    const onText = (chunk: string) => {
      got = true;
      parser.push(chunk);
    };
    try {
      if (profile.apiType === 'anthropic') {
        await anthropicCall(profile, system, user, {
          stream: true,
          signal: ac.signal,
          onText,
          extra,
          maxTokens: 6000,
          useCache: allowOptional,
        });
      } else {
        await openaiCall(profile, system, user, {
          stream: true,
          signal: ac.signal,
          onText,
          extra,
          maxTokens: 6000,
        });
      }
      parser.end();
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExtAbort);
    }
  };

  await withParamFallback(runAttempt, fastExtra, firstTokenMs, 30000, {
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
    const timer = setTimeout(() => {
      if (!got) ac.abort();
    }, limitMs);
    const onText = (chunk: string) => {
      got = true;
      parser.push(chunk);
    };
    try {
      const temperature = allowTemp ? (regenerate ? 0.9 : 0.75) : undefined;
      if (profile.apiType === 'anthropic') {
        await anthropicCall(profile, system, user, {
          stream: true,
          signal: ac.signal,
          onText,
          extra,
          maxTokens: 3200,
          temperature,
          useCache: allowTemp,
        });
      } else {
        await openaiCall(profile, system, user, {
          stream: true,
          signal: ac.signal,
          onText,
          extra,
          maxTokens: 3200,
          temperature,
        });
      }
      parser.end();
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
    throw new Error('模型未按预期返回 5 个翻译方向，请检查模型名称或重试');
  }
}

export async function pingProfile(profile: ModelProfile): Promise<{ sample: string; ms: number }> {
  const t0 = Date.now();
  const sys = 'Translate the user sentence into concise natural English. Output only the translation.';
  const user = '我们起飞了！';
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  try {
    const sample =
      profile.apiType === 'anthropic'
        ? await anthropicCall(profile, sys, user, { stream: false, signal: ac.signal, maxTokens: 128, useCache: false })
        : await openaiCall(profile, sys, user, { stream: false, signal: ac.signal, maxTokens: 128 });
    if (!sample) throw new Error('模型返回为空');
    return { sample: sample.slice(0, 100), ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function googleTranslate(text: string, targetLang: TargetLang): Promise<string> {
  const tl = getLangMeta(targetLang).googleCode;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body: 'q=' + encodeURIComponent(text),
  });
  if (!r.ok) throw new Error(`Google Translate HTTP ${r.status}`);
  const j = (await r.json()) as [Array<[string]>];
  return (j[0] || []).map((seg) => seg[0]).join('');
}
