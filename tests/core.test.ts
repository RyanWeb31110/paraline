import { describe, expect, it } from 'vitest';
import { COMPOSE_PRESETS, detectPresetForHost } from '@/core/compose-presets';
import { createTranslator, localizeDirectionName, localizeProfileLabel, localizeProviderName } from '@/core/i18n';
import { SUPPORTED_LANGS } from '@/core/languages';
import { streamBatchTranslate, streamComposeVariants } from '@/core/llm';
import {
  isLikelyTargetLang,
  makeBatchParser,
  makeComposeParser,
  parseComposeBlock,
  shouldAutoSuggestCompose,
  xCharCount,
} from '@/core/parsers';
import { buildComposeSystem } from '@/core/prompts';
import { normalizeAnthropicUrl, normalizeOpenAIUrl, resolveProfile } from '@/core/providers';
import { DEFAULT_SHORTCUTS, formatShortcut, matchesShortcut } from '@/core/shortcuts';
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

describe('Paraline core URL & profile resolution', () => {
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
});
