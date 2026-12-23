import { describe, expect, it, vi } from 'vitest';
import { encodeWavPcm16, splitAudioAtSilence } from '@/content/x/audioExtract';
import { hasOrderChanged, isRemoveButtonLabel, reorderItems, sortIndicesByVisualOrder } from '@/content/x/MediaReorder';
import { isNoiseCardLine, isTranslatableTweet } from '@/content/x/TweetTranslator';
import {
  computeTweetMetrics,
  expandShortUrlsInText,
  formatThreadMarkdown,
  formatTweetMarkdown,
  parseCompactCount,
  snowflakeToMs,
  stripTrackingParams,
  toOrigTwitterImageUrl,
} from '@/content/x/xUtils';
import { makeCacheKey, makeProfileCacheTag } from '@/core/cache';
import { COMPOSE_PRESETS, detectPresetForHost } from '@/core/compose-presets';
import {
  extractHashtagsFromText,
  hasHashtagInText,
  normalizeHashtag,
  parseHashtagSuggestions,
  toggleHashtagInText,
} from '@/core/hashtags';
import { createTranslator, localizeDirectionName, localizeProfileLabel, localizeProviderName } from '@/core/i18n';
import { SUPPORTED_LANGS } from '@/core/languages';
import { discoverEndpoint, streamBatchTranslate, streamComposeVariants } from '@/core/llm';
import {
  isLikelyTargetLang,
  makeBatchParser,
  makeComposeParser,
  parseComposeBlock,
  shouldAutoSuggestCompose,
  xCharCount,
} from '@/core/parsers';
import { buildComposeSystem } from '@/core/prompts';
import {
  filterChatModels,
  inferApiType,
  normalizeAnthropicUrl,
  normalizeGeminiGenerateUrl,
  normalizeOpenAIUrl,
  normalizeProfile,
  sameEndpointOrigin,
  resolveProfile,
} from '@/core/providers';
import { DEFAULT_SHORTCUTS, formatShortcut, matchesShortcut } from '@/core/shortcuts';
import { normalizeWhisperUrl, parseGeminiSubtitleJson, parseWebVtt } from '@/core/videoAsr';
import {
  DEFAULT_COMPOSE_WHITELIST,
  isHostAllowedForComposeHint,
  normalizeBilingualStyle,
  normalizeDisplayMode,
  normalizeTranslateScope,
  normalizeSettings,
} from '@/core/storage';
import type { ModelProfile } from '@/core/types';

function sseResponse(events: string[]): Response {
  const enc = new TextEncoder();
  let i = 0;
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (i >= events.length) {
          controller.close();
          return;
        }
        controller.enqueue(enc.encode(events[i++]));
      },
    }),
    { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
  );
}

describe('X native posting', () => {
  it('discards old posting preferences without losing manual writing settings', () => {
    const legacy = { ...normalizeSettings().xComposer, interceptSend: true, keepOriginal: true, replyLang: 'follow', showNotes: false };
    const current = normalizeSettings({ xComposer: legacy }).xComposer;
    expect(current).toEqual({ ...normalizeSettings({}).xComposer, showNotes: false });
    expect(createTranslator('zh-CN')('restoreOrig')).toBe('恢复原文');
  });

  it('reserves both posting shortcuts even under a conflicting custom binding', () => {
    vi.stubGlobal('location', { hostname: 'x.com' });
    try {
      for (const meta of [true, false]) {
        const event = { code: 'Enter', key: 'Enter', metaKey: meta, ctrlKey: !meta, altKey: false, shiftKey: false } as KeyboardEvent;
        expect(matchesShortcut(event, { code: 'Enter', ctrl: !meta, meta, alt: false, shift: false })).toBe(false);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Paraline core URL & profile resolution', () => {
  it('uses the verified RootFlowAI model and isolates credentials by origin', () => {
    const profile = normalizeProfile({ provider: 'rootflowai' });
    expect(profile).toMatchObject({ apiType: 'openai', model: 'deepseek-v4.1-flash', apiKey: '' });
    expect(normalizeOpenAIUrl(profile.base)).toBe('https://us.rootflowai.com/v1/chat/completions');
    expect(sameEndpointOrigin(profile.base, `${profile.base}/`)).toBe(true);
    expect(sameEndpointOrigin(profile.base, 'https://api.deepseek.com')).toBe(false);
    expect(sameEndpointOrigin(profile.base, 'http://us.rootflowai.com/v1')).toBe(false);
  });

  it('does not resubmit an ambiguous failure or an error inside an SSE response', async () => {
    const profile = normalizeProfile({ provider: 'rootflowai' });
    const request = vi.fn().mockRejectedValueOnce(new Error('Network disconnected'))
      .mockResolvedValueOnce(sseResponse(['data: {"error":{"message":"stream interrupted"}}\n\n']));
    vi.stubGlobal('fetch', request);
    try {
      const translate = () => streamBatchTranslate(profile, [{ id: 1, text: 'Paper' }], {
        domain: 'pdf', targetLang: 'zh-CN', onItem: () => {},
      });
      await expect(translate()).rejects.toThrow('Network disconnected');
      await expect(translate()).rejects.toThrow('stream interrupted');
      expect(request).toHaveBeenCalledTimes(2);
    } finally { vi.unstubAllGlobals(); }
  });
  it('normalizes OpenAI and Anthropic endpoints cleanly', () => {
    expect(normalizeOpenAIUrl('https://openrouter.ai/api/v1/')).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(normalizeOpenAIUrl('https://api.openai.com/v1/chat/completions')).toBe(
      'https://api.openai.com/v1/chat/completions',
    );
    expect(normalizeAnthropicUrl('https://api.anthropic.com')).toBe('https://api.anthropic.com/v1/messages');
    expect(normalizeAnthropicUrl('https://relay.example.com/v1/')).toBe('https://relay.example.com/v1/messages');
  });

  it('allows keyless localhost Ollama while requiring API keys for remote endpoints', () => {
    const profiles: ModelProfile[] = [
      {
        id: 'remote_empty',
        label: 'OpenAI',
        provider: 'openai',
        apiType: 'openai',
        base: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
        apiKey: '',
      },
      {
        id: 'local_ollama',
        label: 'Ollama',
        provider: 'custom',
        apiType: 'openai',
        base: 'http://localhost:11434/v1',
        model: 'qwen2.5:14b',
        apiKey: '',
      },
    ];
    expect(resolveProfile([profiles[0]], 'remote_empty')).toBeNull();
    expect(resolveProfile(profiles, 'local_ollama')?.model).toBe('qwen2.5:14b');
  });
});

describe('Paraline streaming parsers', () => {
  it('parses @@<id> batch bilingual stream incrementally', () => {
    const items = new Map<number, string>();
    const partials: Array<[number, string]> = [];
    const parser = makeBatchParser(
      (id, text) => items.set(id, text),
      (id, text) => partials.push([id, text]),
    );
    parser.push('@@1\n第一段译文正在');
    parser.push('生成中。\n@@2\n第二段译文完成。');
    parser.end();

    expect(items.get(1)).toBe('第一段译文正在生成中。');
    expect(items.get(2)).toBe('第二段译文完成。');
    expect(partials.length).toBeGreaterThan(0);
  });

  it('parses 5-direction X compose blocks and markdown fallbacks', () => {
    const b = parseComposeBlock('\nNOTE: 轻松自然\nTEXT:\nFirst line.\n\nSecond line.');
    expect(b.note).toBe('轻松自然');
    expect(b.text).toBe('First line.\n\nSecond line.');

    const items = new Map<number, { note: string; text: string }>();
    const parser = makeComposeParser((idx, v) => items.set(idx, v));
    parser.push(
      [
        '@@1\nNOTE: 口语\nTEXT:\nHonestly this ships fast.',
        '@@2\nNOTE: 短平快\nTEXT:\nShipped.',
        '@@3\nNOTE: 洞察\nTEXT:\nSpeed compounds.',
        '@@4\nNOTE: 玩梗\nTEXT:\nShipped before my coffee cooled.',
        '@@5\nNOTE: 互动\nTEXT:\nWhat are you shipping this week?',
      ].join('\n'),
    );
    parser.end();
    expect(items.size).toBe(5);
    expect(items.get(4)?.text).toBe('What are you shipping this week?');
  });

  it('computes X weighted character counts accurately', () => {
    expect(xCharCount('hello')).toBe(5);
    expect(xCharCount('你好')).toBe(4);
    expect(xCharCount('Check https://example.com/very/long/path')).toBe(6 + 23);
  });

  it('auto-detects writing presets by hostname and builds tailored prompts', () => {
    expect(detectPresetForHost('x.com')).toBe('x');
    expect(detectPresetForHost('github.com')).toBe('github');
    expect(detectPresetForHost('www.reddit.com')).toBe('community');
    expect(detectPresetForHost('news.ycombinator.com')).toBe('community');
    expect(detectPresetForHost('mail.google.com')).toBe('email');
    expect(detectPresetForHost('www.linkedin.com')).toBe('email');
    expect(detectPresetForHost('example.org')).toBe('general');

    const ghPrompt = buildComposeSystem(COMPOSE_PRESETS.github.directions, { presetId: 'github' });
    expect(ghPrompt).toContain('GitHub issues');
    expect(ghPrompt).toContain('Constructive Review');

    const emailPrompt = buildComposeSystem(COMPOSE_PRESETS.email.directions, { presetId: 'email' });
    expect(emailPrompt).toContain('Executive Brief');
  });

  it('supports 20 languages with accurate script detection and multilingual compose prompts', () => {
    expect(SUPPORTED_LANGS.length).toBe(20);

    // Reading skip checks
    expect(isLikelyTargetLang('これはテストです', 'ja')).toBe(true);
    expect(isLikelyTargetLang('Привет мир это тест', 'ru')).toBe(true);
    expect(isLikelyTargetLang('مرحبا بالعالم هذا اختبار', 'ar')).toBe(true);
    expect(isLikelyTargetLang('Hello world this is English', 'en')).toBe(true);
    expect(isLikelyTargetLang('Hola, ¿cómo estás hoy?', 'en')).toBe(false);

    // Writing auto-suggest across language pairs
    expect(shouldAutoSuggestCompose('今天发布新版本', 'en')).toBe(true);
    expect(shouldAutoSuggestCompose('今日はいい天気ですね', 'en')).toBe(true);
    expect(shouldAutoSuggestCompose('Hola, ¿qué tal?', 'en')).toBe(true);
    expect(shouldAutoSuggestCompose('Shipping the new release today.', 'en')).toBe(false);
    expect(shouldAutoSuggestCompose('Shipping the new release today.', 'ja')).toBe(true);

    // Multilingual compose prompt (e.g. any source -> Japanese output with English notes)
    const jaPrompt = buildComposeSystem(COMPOSE_PRESETS.x.directions, {
      presetId: 'x',
      targetLang: 'ja',
      noteLang: 'en',
    });
    expect(jaPrompt).toContain('native Japanese');
    expect(jaPrompt).toContain('Output every version\'s TEXT strictly in Japanese');
    expect(jaPrompt).toContain('one short phrase in English');
    expect(jaPrompt).not.toContain('{LANG}');
  });

  it('formats Mac vs Windows shortcuts and translates UI strings across locales', () => {
    expect(formatShortcut(DEFAULT_SHORTCUTS.toggleWeb, true)).toBe('⌥T');
    expect(formatShortcut(DEFAULT_SHORTCUTS.toggleWeb, false)).toBe('Alt+T');
    expect(
      formatShortcut({ code: 'KeyE', alt: false, ctrl: false, shift: true, meta: true }, true),
    ).toBe('⇧⌘E');
    expect(
      matchesShortcut(
        { code: 'KeyE', altKey: true, ctrlKey: false, shiftKey: false, metaKey: false, isComposing: false } as KeyboardEvent,
        DEFAULT_SHORTCUTS.openCompose,
      ),
    ).toBe(true);

    expect(createTranslator('en')('translatePage')).toBe('Translate Current Page');
    expect(createTranslator('zh-CN')('translatePage')).toBe('双语翻译当前网页');
    expect(createTranslator('ja')('translatePage')).toBe('このページを二言語翻訳');
    expect(createTranslator('ko')('translatePage')).toBe('현재 페이지 이중언어 번역');

    expect(localizeDirectionName({ id: 'casual', name: '地道口语', enName: 'Native Casual' }, 'en')).toBe('Native Casual');
    expect(localizeDirectionName({ id: 'casual', name: '地道口语', enName: 'Native Casual' }, 'ja')).toBe('自然な口語');
    expect(localizeDirectionName({ id: 'casual', name: 'My Custom Style', enName: 'Native Casual' }, 'en')).toBe(
      'My Custom Style',
    );
    expect(localizeProfileLabel({ id: 'default_gemini', label: 'Gemini Flash（阅读推荐）' }, 'en')).toBe(
      'Gemini Flash (Reading)',
    );
    expect(localizeProviderName('custom', '自定义 / Ollama', 'en')).toBe('Custom / Ollama');

    // Legacy visual style migration & new web modes/scopes
    expect(normalizeBilingualStyle('soft')).toBe('minimal');
    expect(normalizeBilingualStyle('muted')).toBe('dim');
    expect(normalizeBilingualStyle('border')).toBe('border');
    expect(normalizeDisplayMode('replace-hover')).toBe('replace-hover');
    expect(normalizeDisplayMode('hover')).toBe('hover');
    expect(normalizeTranslateScope('full')).toBe('full');
  });
});

describe('Paraline streaming LLM calls', () => {
  it('streams batch web translation over OpenAI-compatible SSE', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      sseResponse([
        `data: ${JSON.stringify({ choices: [{ delta: { content: '@@1\n你好世界\n@@2\n平行双行' } }] })}\n\n`,
        'data: [DONE]\n\n',
      ])) as typeof fetch;
    try {
      const got = new Map<number, string>();
      await streamBatchTranslate(
        {
          id: 'p1',
          label: 'Test',
          provider: 'openai',
          apiType: 'openai',
          base: 'https://api.openai.com/v1',
          model: 'gpt-4o-mini',
          apiKey: 'sk-test',
        },
        [
          { id: 1, text: 'Hello world' },
          { id: 2, text: 'Parallel lines' },
        ],
        { targetLang: 'zh-CN', domain: 'web', onItem: (id, text) => got.set(id, text) },
      );
      expect(got.get(1)).toBe('你好世界');
      expect(got.get(2)).toBe('平行双行');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('streams 5-direction X compose over Anthropic SSE', async () => {
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      sseResponse([
        `data: ${JSON.stringify({
          type: 'content_block_delta',
          delta: {
            type: 'text_delta',
            text: '@@1\nNOTE: 自然\nTEXT:\nOne\n@@2\nNOTE: 精炼\nTEXT:\nTwo\n@@3\nNOTE: 深度\nTEXT:\nThree\n@@4\nNOTE: 幽默\nTEXT:\nFour\n@@5\nNOTE: 提问\nTEXT:\nFive?\n',
          },
        })}\n\n`,
        `data: ${JSON.stringify({ type: 'message_stop' })}\n\n`,
      ])) as typeof fetch;
    try {
      const got = new Map<number, string>();
      await streamComposeVariants(
        {
          id: 'p2',
          label: 'Claude',
          provider: 'claude',
          apiType: 'anthropic',
          base: 'https://api.anthropic.com',
          model: 'claude-sonnet-4-6',
          apiKey: 'sk-ant-test',
        },
        '今天把新插件搭出来了',
        { onItem: (idx, v) => got.set(idx, v.text) },
      );
      expect(got.size).toBe(5);
      expect(got.get(3)).toBe('Four');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('streams native Gemini REST SSE and ignores thought parts', async () => {
    expect(normalizeGeminiGenerateUrl('https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-2.5-flash', true)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse',
    );
    const origFetch = globalThis.fetch;
    let seenHeaders: Record<string, string> = {};
    globalThis.fetch = (async (_url, init) => {
      seenHeaders = (init?.headers || {}) as Record<string, string>;
      return sseResponse([
        `data: ${JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'internal reasoning...', thought: true },
                  { text: '@@1\n原生 Gemini 译文' },
                ],
              },
            },
          ],
        })}\n\n`,
      ]);
    }) as typeof fetch;
    try {
      const got = new Map<number, string>();
      await streamBatchTranslate(
        {
          id: 'g1',
          label: 'Gemini',
          provider: 'gemini',
          apiType: 'gemini',
          base: 'https://generativelanguage.googleapis.com',
          model: 'gemini-2.5-flash',
          apiKey: 'AIza-test-key',
        },
        [{ id: 1, text: 'Native Gemini translation' }],
        { targetLang: 'zh-CN', domain: 'web', onItem: (id, text) => got.set(id, text) },
      );
      expect(seenHeaders['x-goog-api-key']).toBe('AIza-test-key');
      expect(got.get(1)).toBe('原生 Gemini 译文');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('auto-detects native protocols (Gemini / Anthropic / OpenAI / Ollama) and filters chat models', async () => {
    expect(inferApiType('https://generativelanguage.googleapis.com', 'AIza123')).toBe('gemini');
    expect(inferApiType('https://api.anthropic.com', 'sk-ant-123')).toBe('anthropic');
    expect(inferApiType('https://api.openai.com/v1', 'sk-123')).toBe('openai');
    expect(filterChatModels(['text-embedding-004', 'gemini-2.5-flash', 'imagen-3', 'gemini-2.5-pro'])).toEqual([
      'gemini-2.5-flash',
      'gemini-2.5-pro',
    ]);

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (url) => {
      const u = String(url);
      if (u.includes('googleapis.com/v1beta/models')) {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
              { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
            ],
          }),
          { status: 200 },
        );
      }
      if (u.includes('/v1/models') && u.includes('anthropic')) {
        return new Response(JSON.stringify({ data: [{ id: 'claude-sonnet-4-6' }, { id: 'claude-haiku-4-5' }] }), {
          status: 200,
        });
      }
      if (u.includes('11434/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen2.5:14b' }] }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    }) as typeof fetch;

    try {
      const gem = await discoverEndpoint('https://generativelanguage.googleapis.com', 'AIza-demo');
      expect(gem.ok).toBe(true);
      expect(gem.apiType).toBe('gemini');
      expect(gem.models).toEqual(['gemini-2.5-flash']);

      const ant = await discoverEndpoint('https://api.anthropic.com', 'sk-ant-demo');
      expect(ant.ok).toBe(true);
      expect(ant.apiType).toBe('anthropic');
      expect(ant.models).toContain('claude-sonnet-4-6');

      const ollama = await discoverEndpoint('http://localhost:11434/v1', '');
      expect(ollama.ok).toBe(true);
      expect(ollama.apiType).toBe('openai');
      expect(ollama.models).toEqual(['qwen2.5:14b']);

      const noList = await discoverEndpoint('https://custom-relay.example.com/v1', 'sk-demo');
      expect(noList.ok).toBe(true);
      expect(noList.detectedBy).toBe('heuristic');
      expect(noList.apiType).toBe('openai');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('isolates cache keys per channel and model while normalizing whitespace', () => {
    const tagA = makeProfileCacheTag({ provider: 'custom', base: 'https://relay-a.example.com/v1/', model: 'deepseek-chat' });
    const tagB = makeProfileCacheTag({ provider: 'custom', base: 'https://relay-b.example.com/v1', model: 'deepseek-chat' });
    const tagC = makeProfileCacheTag({ provider: 'custom', base: 'https://relay-a.example.com/v1', model: 'gpt-4o-mini' });

    expect(tagA).not.toBe(tagB); // Different relay channel -> separate cache
    expect(tagA).not.toBe(tagC); // Different model -> separate cache

    // Whitespace / CRLF normalization produces identical key on same channel & model
    const k1 = makeCacheKey('Hello   world!\r\nSecond line.  ', 'zh-CN', 'web', tagA);
    const k2 = makeCacheKey('Hello world!\nSecond line.', 'zh-CN', 'web', tagA);
    const kDiffChannel = makeCacheKey('Hello world!\nSecond line.', 'zh-CN', 'web', tagB);
    expect(k1).toBe(k2);
    expect(k1).not.toBe(kDiffChannel);
  });

  it('enforces 5-style auto-hint site scope (x-only, whitelist with subdomains, and blocklist)', () => {
    const base = {
      universalCompose: true,
      universalComposeHint: true,
      composeScope: 'whitelist' as const,
      composeWhitelist: DEFAULT_COMPOSE_WHITELIST,
      composeBlocklist: ['gist.github.com'],
    };

    expect(isHostAllowedForComposeHint('github.com', base)).toBe(true);
    expect(isHostAllowedForComposeHint('old.reddit.com', base)).toBe(true);
    expect(isHostAllowedForComposeHint('gist.github.com', base)).toBe(false); // blocklist overrides subdomain
    expect(isHostAllowedForComposeHint('random-dashboard.example.com', base)).toBe(false);
    expect(isHostAllowedForComposeHint('github.com', { ...base, composeScope: 'x-only' })).toBe(false);
    expect(isHostAllowedForComposeHint('random-dashboard.example.com', { ...base, composeScope: 'all' })).toBe(true);
    expect(isHostAllowedForComposeHint('gist.github.com', { ...base, composeScope: 'all' })).toBe(false);
  });

  it('filters X article card noise badges while preserving real titles and excerpts', () => {
    expect(isNoiseCardLine('𝕏 文章')).toBe(true);
    expect(isNoiseCardLine('X Article')).toBe(true);
    expect(isNoiseCardLine('From anthropic.com')).toBe(true);
    expect(isNoiseCardLine('github.com')).toBe(true);
    expect(isNoiseCardLine('Show more')).toBe(true);
    expect(isNoiseCardLine('19萬')).toBe(true);

    expect(isNoiseCardLine('How to write viral Articles on X using Grok Bot')).toBe(false);
    expect(isNoiseCardLine('Where it started')).toBe(false);
    expect(
      isTranslatableTweet(
        'How to write viral Articles on X using Grok Bot\nWhere it started\nOn 24 Nov I posted an Article.',
        'zh-CN',
      ),
    ).toBe(true);
  });

  it('reorders X composer media items cleanly and recognizes localized remove button labels', () => {
    const orig = ['a', 'b', 'c', 'd'];
    expect(reorderItems(orig, 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(reorderItems(orig, 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(reorderItems(orig, 1, 1)).toEqual(['a', 'b', 'c', 'd']);
    expect(reorderItems(orig, -1, 2)).toEqual(['a', 'b', 'c', 'd']);
    expect(orig).toEqual(['a', 'b', 'c', 'd']);

    expect(hasOrderChanged(['a', 'b', 'c'], ['a', 'b', 'c'])).toBe(false);
    expect(hasOrderChanged(['a', 'b', 'c'], ['b', 'a', 'c'])).toBe(true);

    expect(isRemoveButtonLabel('Remove media')).toBe(true);
    expect(isRemoveButtonLabel('移除媒体')).toBe(true);
    expect(isRemoveButtonLabel('移除媒體')).toBe(true);
    expect(isRemoveButtonLabel('メディアを削除')).toBe(true);
    expect(isRemoveButtonLabel('미디어 제거')).toBe(true);
    expect(isRemoveButtonLabel('Edit')).toBe(false);
    expect(isRemoveButtonLabel('Add description')).toBe(false);

    // X 2x2 column-major DOM order (TL, BL, TR, BR) -> visual reading order (TL, TR, BL, BR)
    expect(
      sortIndicesByVisualOrder([
        { top: 100, left: 0 },   // 0: TL
        { top: 260, left: 0 },   // 1: BL
        { top: 100, left: 260 }, // 2: TR
        { top: 260, left: 260 }, // 3: BR
      ]),
    ).toEqual([0, 2, 1, 3]);
    // X 3-photo layout (Big Left, TR, BR)
    expect(
      sortIndicesByVisualOrder([
        { top: 100, left: 0 },   // 0: Big Left
        { top: 100, left: 260 }, // 1: TR
        { top: 260, left: 260 }, // 2: BR
      ]),
    ).toEqual([0, 1, 2]);
  });

  it('computes X tweet impression velocity, Golden Reply Window, and viral score accurately', () => {
    const now = Date.UTC(2026, 11, 19, 12, 0, 0);
    // 1 hour old, 15,000 views -> 15k/h viral + Golden Reply Window
    const hot = computeTweetMetrics(
      { createdAtMs: now - 3_600_000, views: 15_000, likes: 450, retweets: 120, replies: 40, bookmarks: 110, quotes: 15 },
      now,
    );
    expect(hot).not.toBeNull();
    expect(hot!.tier).toBe('viral');
    expect(hot!.isGoldenWindow).toBe(true);
    expect(hot!.viewsPerHour).toBeCloseTo(15_000, 0);
    expect(hot!.viralScore).toBeGreaterThan(45);

    // 10 hours old, 150,000 views -> 15k/h viral, NOT Golden Window (too old)
    const oldViral = computeTweetMetrics(
      { createdAtMs: now - 10 * 3_600_000, views: 150_000, likes: 2000, retweets: 300, replies: 80, bookmarks: 400, quotes: 20 },
      now,
    );
    expect(oldViral!.tier).toBe('viral');
    expect(oldViral!.isGoldenWindow).toBe(false);

    // 2 hours old, 500 views -> 250/h normal, NOT Golden Window
    const slow = computeTweetMetrics(
      { createdAtMs: now - 2 * 3_600_000, views: 500, likes: 12, retweets: 1, replies: 0, bookmarks: 2, quotes: 0 },
      now,
    );
    expect(slow!.tier).toBe('normal');
    expect(slow!.isGoldenWindow).toBe(false);
  });

  it('strips tracking parameters, expands t.co links, upgrades pbs.twimg images, and formats tweet/thread Markdown', () => {
    expect(stripTrackingParams('https://x.com/elonmusk/status/123456?s=20&t=abcXYZ')).toBe(
      'https://x.com/elonmusk/status/123456',
    );
    expect(stripTrackingParams('https://example.com/post?id=42&utm_source=twitter&fbclid=xyz')).toBe(
      'https://example.com/post?id=42',
    );
    expect(toOrigTwitterImageUrl('https://pbs.twimg.com/media/ABC123?format=jpg&name=medium')).toBe(
      'https://pbs.twimg.com/media/ABC123?format=jpg&name=orig',
    );
    expect(toOrigTwitterImageUrl('https://pbs.twimg.com/media/ABC123.png')).toBe(
      'https://pbs.twimg.com/media/ABC123?format=png&name=orig',
    );

    const urlMap = new Map([['https://t.co/abc123', 'https://example.com/demo?utm_medium=social']]);
    expect(expandShortUrlsInText('Check https://t.co/abc123 out https://t.co/media999', urlMap)).toBe(
      'Check https://example.com/demo out',
    );

    const md = formatTweetMarkdown({
      authorName: 'Alice',
      authorHandle: 'alice_dev',
      url: 'https://x.com/alice_dev/status/100?s=20',
      text: 'Shipping v0.5.0 today!',
      translation: '今天发布 v0.5.0！',
      quote: { authorName: 'Bob', authorHandle: 'bob', text: 'Congrats!' },
    });
    expect(md).toContain('**Alice** (@alice_dev)');
    expect(md).toContain('https://x.com/alice_dev/status/100');
    expect(md).not.toContain('s=20');
    expect(md).toContain('> 今天发布 v0.5.0！');
    expect(md).toContain('> **Bob** (@bob)');

    const threadMd = formatThreadMarkdown([
      { authorName: 'Alice', authorHandle: 'alice_dev', url: 'https://x.com/alice_dev/status/1', text: 'Part 1' },
      { authorName: 'Alice', authorHandle: 'alice_dev', url: 'https://x.com/alice_dev/status/2', text: 'Part 2', translation: '第二部分' },
    ]);
    expect(threadMd).toContain('# Thread by Alice (@alice_dev)');
    expect(threadMd).toContain('### 1/2');
    expect(threadMd).toContain('### 2/2');
    expect(threadMd).toContain('> 第二部分');

    expect(parseCompactCount('12.5K')).toBe(12_500);
    expect(parseCompactCount('4.2萬 次查看')).toBe(42_000);
    expect(parseCompactCount('1.1万')).toBe(11_000);
    expect(parseCompactCount('1,234 views')).toBe(1_234);
    expect(parseCompactCount('2.3M')).toBe(2_300_000);
    expect(snowflakeToMs('2133981701261189459')).toBeGreaterThan(1_700_000_000_000);
  });

  it('normalizes, parses, and losslessly toggles context-inferred X hashtags (ASCII & CJK)', () => {
    expect(normalizeHashtag('Build In Public')).toBe('#BuildInPublic');
    expect(normalizeHashtag('#独立开发,')).toBe('#独立开发');
    expect(normalizeHashtag('#12345')).toBe('');

    const raw = '```json\n[{"tag":"AI","category":"broad","reason":"高曝光大词"},{"tag":"#BuildInPublic","category":"niche","reason":"独立开发圈"},{"tag":"#ai","category":"broad","reason":"dup"},{"tag":"#Gemini","category":"entity","reason":"模型专词"}]\n```';
    const parsed = parseHashtagSuggestions(raw, 'Testing something with #Gemini already');
    expect(parsed.map((p) => p.tag)).toEqual(['#AI', '#BuildInPublic']);
    expect(parsed[0].category).toBe('broad');
    expect(parsed[1].reason).toBe('独立开发圈');

    // Line-by-line fallback parser
    const fallback = parseHashtagSuggestions('#开源 | niche | 开源项目\n#ChromeExtension | entity | 插件生态');
    expect(fallback.map((p) => p.tag)).toEqual(['#开源', '#ChromeExtension']);

    // Reasoning <think> block stripping & truncated JSON array fallback
    const withThink = '<think>Let me analyze the tweet...</think>\n[{"tag":"#AI","category":"broad","reason":"大词"},{"tag":"#DevTools","category":"niche","reason":"工具"}';
    expect(parseHashtagSuggestions(withThink).map((p) => p.tag)).toEqual(['#AI', '#DevTools']);

    // Lossless toggle add -> append on same tag line -> remove cleanly
    const t1 = toggleHashtagInText('Just shipped Paraline!', '#AI');
    expect(t1).toBe('Just shipped Paraline!\n\n#AI');
    expect(hasHashtagInText(t1, '#ai')).toBe(true);

    const t2 = toggleHashtagInText(t1, '#BuildInPublic');
    expect(t2).toBe('Just shipped Paraline!\n\n#AI #BuildInPublic');
    expect(extractHashtagsFromText(t2)).toEqual(['#AI', '#BuildInPublic']);

    const t3 = toggleHashtagInText(t2, '#AI');
    expect(t3).toBe('Just shipped Paraline!\n\n#BuildInPublic');

    const t4 = toggleHashtagInText(t3, '#BuildInPublic');
    expect(t4).toBe('Just shipped Paraline!');
  });

  it('parses WebVTT cues, Gemini timed bilingual JSON, Whisper URLs, and 16-bit PCM WAV headers', () => {
    const vtt = [
      'WEBVTT',
      '',
      'NOTE comment block',
      '',
      '00:00:01.000 --> 00:00:03.500 align:start',
      '<c>Hello &amp; welcome</c>',
      '',
      '00:00:03.600 --> 00:00:05.000',
      'Hello &amp; welcome',
      '',
      '00:06.000 --> 00:09.250',
      '<b>Second</b> line',
    ].join('\n');
    const vttCues = parseWebVtt(vtt);
    expect(vttCues).toHaveLength(2);
    expect(vttCues[0]).toEqual({ startMs: 1000, endMs: 5000, text: 'Hello & welcome' });
    expect(vttCues[1]).toEqual({ startMs: 6000, endMs: 9250, text: 'Second line' });

    const gemRaw =
      '<think>analyzing audio...</think>\n```json\n[{"s":"00:00.5","e":"00:03.2","orig":"Welcome back","trans":"欢迎回来"},{"s":"00:03.5","e":"00:06.0","orig":"Let us build","trans":"让我们开始构建"}]\n```';
    const gemCues = parseGeminiSubtitleJson(gemRaw, 30);
    expect(gemCues).toEqual([
      { startMs: 500, endMs: 3200, orig: 'Welcome back', trans: '欢迎回来' },
      { startMs: 3500, endMs: 6000, orig: 'Let us build', trans: '让我们开始构建' },
    ]);

    // Silence-aware chunk splitter: short audio stays 1 chunk; 70s audio with silence at 26s splits near 26s
    const sr = 1000; // 1 kHz synthetic signal for fast test
    const shortBuf = new Float32Array(25 * sr).fill(0.4);
    expect(splitAudioAtSilence(shortBuf, sr)).toHaveLength(1);

    const longBuf = new Float32Array(70 * sr).fill(0.4);
    // Insert a 1-second silence valley at 26.0s..27.0s and 54.0s..55.0s
    longBuf.fill(0, 26 * sr, 27 * sr);
    longBuf.fill(0, 54 * sr, 55 * sr);
    const chunks = splitAudioAtSilence(longBuf, sr);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0].startSec).toBe(0);
    expect(chunks[0].endSec).toBeGreaterThanOrEqual(25.8);
    expect(chunks[0].endSec).toBeLessThanOrEqual(27.2);
    expect(chunks[chunks.length - 1].endSec).toBe(70);

    // Truncated JSON array salvage
    const truncated = '[{"s":1,"e":3,"orig":"First","trans":"第一句"},{"s":4,"e":6,"orig":"Second","trans":"第二句"},{"s":7';
    expect(parseGeminiSubtitleJson(truncated)).toHaveLength(2);

    // Line-by-line fallback
    expect(parseGeminiSubtitleJson('[00:01.5 - 00:04.0] Hello world || 你好世界')).toEqual([
      { startMs: 1500, endMs: 4000, orig: 'Hello world', trans: '你好世界' },
    ]);

    expect(normalizeWhisperUrl('https://api.groq.com/openai/v1')).toBe(
      'https://api.groq.com/openai/v1/audio/transcriptions',
    );
    expect(normalizeWhisperUrl('https://api.openai.com')).toBe(
      'https://api.openai.com/v1/audio/transcriptions',
    );
    expect(normalizeWhisperUrl('https://api.siliconflow.cn/v1/audio/transcriptions/')).toBe(
      'https://api.siliconflow.cn/v1/audio/transcriptions',
    );

    const wav = encodeWavPcm16(new Float32Array([0, 0.5, -0.5, 1]), 16000);
    expect(wav.byteLength).toBe(44 + 8);
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');
    expect(String.fromCharCode(wav[8], wav[9], wav[10], wav[11])).toBe('WAVE');
  });

  it('sends thinkingLevel=low for Gemini 3.8 Flash in fast translation mode', async () => {
    const origFetch = globalThis.fetch;
    let sentBody: Record<string, unknown> = {};
    globalThis.fetch = (async (_url, init) => {
      sentBody = JSON.parse(String(init?.body || '{}'));
      return sseResponse([
        `data: ${JSON.stringify({
          candidates: [{ content: { parts: [{ text: '@@1\n快速译文' }] } }],
        })}\n\n`,
      ]);
    }) as typeof fetch;
    try {
      const got = new Map<number, string>();
      await streamBatchTranslate(
        {
          id: 'g38',
          label: 'Gemini 3.8 Flash',
          provider: 'gemini',
          apiType: 'gemini',
          base: 'https://generativelanguage.googleapis.com',
          model: 'gemini-3.8-flash',
          apiKey: 'AIza-test',
        },
        [{ id: 1, text: 'Fast test' }],
        { targetLang: 'zh-CN', domain: 'subtitle', onItem: (id, text) => got.set(id, text) },
      );
      expect(got.get(1)).toBe('快速译文');
      const genCfg = sentBody.generationConfig as { thinkingConfig?: { thinkingLevel?: string } } | undefined;
      expect(genCfg?.thinkingConfig?.thinkingLevel).toBe('low');
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
