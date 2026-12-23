import {
  clearCache,
  exportCacheEntries,
  getCacheStats,
  getCached,
  getCachedBatch,
  importCacheEntries,
  makeCacheKey,
  makeProfileCacheTag,
  recordCacheHits,
  setCached,
} from '@/core/cache';
import { COMPOSE_PRESETS } from '@/core/compose-presets';
import { isSupportedLang } from '@/core/languages';
import { paperUrl } from '@/core/paper-links';
import {
  discoverEndpoint,
  googleTranslate,
  pingProfile,
  streamBatchTranslate,
  streamComposeVariants,
  suggestHashtags,
} from '@/core/llm';
import { isLocalEndpoint, isProfileReady, normalizeProfile } from '@/core/providers';
import { loadSettings, patchSettings, resolveSceneProfile } from '@/core/storage';
import type {
  AppSettings,
  BatchTranslateItem,
  ComposePresetId,
  ModelProfile,
  SceneKey,
  TargetLang,
  TranslationDomain,
} from '@/core/types';
import {
  base64ToUint8Array,
  transcribeAndTranslateWithGemini,
  transcribeWithWhisperApi,
  type TimedSubtitleCue,
} from '@/core/videoAsr';

function formatErr(e: unknown): string {
  const msg = String((e as Error)?.message || e || '未知错误');
  if (/Failed to fetch|NetworkError/i.test(msg)) {
    return '网络请求失败（请检查接口地址、代理，或在设置页点「测试连接」授予该域名权限）';
  }
  return msg.slice(0, 220);
}

function makeXVideoCacheKey(statusId: string, targetLang: TargetLang): string {
  return `xvid_v2_${statusId}_${targetLang}`;
}

function resolveGeminiAsrProfile(settings: AppSettings): ModelProfile | null {
  const ready = settings.profiles.filter((p) => isProfileReady(p) && p.apiType === 'gemini');
  if (ready.length === 0) return null;
  const preferredId = settings.video.asr?.geminiProfileId;
  if (preferredId) {
    const exact = ready.find((p) => p.id === preferredId);
    if (exact) return exact;
  }
  const videoProfile = resolveSceneProfile(settings, 'video');
  if (videoProfile && videoProfile.apiType === 'gemini') return videoProfile;
  return ready[0];
}

function isWhisperAsrReady(settings: AppSettings): boolean {
  const asr = settings.video.asr;
  if (!asr) return false;
  const base = String(asr.whisperBase || '').trim();
  const key = String(asr.whisperApiKey || '').trim();
  if (!base) return false;
  return Boolean(key) || isLocalEndpoint(base);
}

async function translateSubtitleCues(
  settings: AppSettings,
  rawCues: Array<{ startMs: number; endMs: number; text: string }>,
  targetLang: TargetLang,
  opts: {
    signal?: AbortSignal;
    onProgress?: (done: number, total: number, partialCues: TimedSubtitleCue[]) => void;
  } = {},
): Promise<{ cues: TimedSubtitleCue[]; translatorLabel: string }> {
  const profile = resolveSceneProfile(settings, 'video') || resolveSceneProfile(settings, 'web');
  const translated = new Map<number, string>();
  const BATCH_SIZE = 18;
  const total = rawCues.length;

  const buildPartial = (): TimedSubtitleCue[] =>
    rawCues.map((c, idx) => ({
      startMs: c.startMs,
      endMs: c.endMs,
      orig: c.text,
      trans: translated.get(idx) || c.text,
    }));

  for (let i = 0; i < rawCues.length; i += BATCH_SIZE) {
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const slice = rawCues.slice(i, i + BATCH_SIZE);
    const items: BatchTranslateItem[] = slice.map((c, j) => ({ id: i + j, text: c.text }));

    if (profile) {
      try {
        await streamBatchTranslate(profile, items, {
          targetLang,
          domain: 'subtitle',
          signal: opts.signal,
          onItem: (id, text) => {
            if (text && text.trim()) {
              translated.set(id, text.trim());
              opts.onProgress?.(translated.size, total, buildPartial());
            }
          },
        });
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        // Fall through to Google Translate fallback below if enabled
      }
    }

    const missing = items.filter((it) => !translated.has(it.id));
    if (missing.length > 0 && settings.fallbackToGoogle && !opts.signal?.aborted) {
      await Promise.all(
        missing.map(async (it) => {
          try {
            const g = await googleTranslate(it.text, targetLang, opts.signal);
            if (g && g.trim()) {
              translated.set(it.id, g.trim());
              opts.onProgress?.(translated.size, total, buildPartial());
            }
          } catch {}
        }),
      );
    }
  }

  return {
    cues: buildPartial(),
    translatorLabel: profile ? profile.label : 'Google Translate',
  };
}

// ---------------- Context Menus & Keyboard Command ----------------
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'paraline-toggle-web',
      title: 'Paraline：翻译 / 还原当前网页',
      contexts: ['page', 'selection'],
    });
    chrome.contextMenus.create({
      id: 'paraline-open-pdf',
      title: 'Paraline：打开 PDF 双语阅读器',
      contexts: ['page', 'link'],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'paraline-toggle-web' && tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'paraline:toggle-web' }).catch(() => {});
  } else if (info.menuItemId === 'paraline-open-pdf') {
    const candidate = paperUrl(info.linkUrl || info.pageUrl || '');
    const url = chrome.runtime.getURL(
      candidate ? `pdf-viewer.html?url=${encodeURIComponent(candidate)}` : 'pdf-viewer.html',
    );
    chrome.tabs.create({ url });
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-page-translate') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { type: 'paraline:toggle-web' }).catch(() => {});
  }
});

// ---------------- One-shot Runtime Messages ----------------
async function handleMessage(msg: Record<string, unknown>) {
  const settings = await loadSettings();

  if (msg.type === 'getProfiles') {
    const scene = (msg.scene as SceneKey) || 'xCompose';
    const readyProfiles = settings.profiles.filter(isProfileReady);
    const preferred = settings.routing[scene] || settings.activeProfileId;
    const activeProfileId = readyProfiles.some((p) => p.id === preferred)
      ? preferred
      : readyProfiles.some((p) => p.id === settings.activeProfileId)
        ? settings.activeProfileId
        : readyProfiles[0]?.id || '';
    return {
      profiles: readyProfiles.map((p) => ({
        id: p.id,
        label: p.label,
        provider: p.provider,
        model: p.model,
        ready: true,
      })),
      activeProfileId,
      directions: settings.xComposer.directions,
      composeTargetLang: settings.xComposer.composeTargetLang,
      noteLang: settings.xComposer.noteLang,
    };
  }

  if (msg.type === 'setComposeTargetLang') {
    if (isSupportedLang(msg.targetLang)) {
      await patchSettings((prev) => ({
        ...prev,
        xComposer: { ...prev.xComposer, composeTargetLang: msg.targetLang as TargetLang },
      }));
      return { ok: true };
    }
    return { ok: false, error: '不支持的语言代码' };
  }

  if (msg.type === 'setSceneProfile') {
    const scene = msg.scene as SceneKey | undefined;
    const profileId = String(msg.profileId || '');
    if (!settings.profiles.some((p) => p.id === profileId)) {
      return { ok: false, error: '模型配置不存在' };
    }
    await patchSettings((prev) => ({
      ...prev,
      activeProfileId: scene ? prev.activeProfileId : profileId,
      routing: scene ? { ...prev.routing, [scene]: profileId } : prev.routing,
    }));
    return { ok: true };
  }

  if (msg.type === 'discoverModels') {
    const base = String(msg.base || '').trim();
    const apiKey = String(msg.apiKey || '').trim();
    try {
      const res = await discoverEndpoint(base, apiKey);
      if (!res.ok && res.error) {
        return { ...res, error: formatErr(new Error(res.error)) };
      }
      return res;
    } catch (err) {
      return { ok: false, apiType: 'openai', models: [], detectedBy: 'heuristic', error: formatErr(err) };
    }
  }

  if (msg.type === 'pingProfile') {
    const raw = msg.profile as Partial<ModelProfile> | undefined;
    const candidate = raw ? normalizeProfile(raw, 0) : resolveSceneProfile(settings, 'web', msg.profileId as string);
    if (!isProfileReady(candidate)) {
      return { ok: false, error: '请填写完整的接口地址（Base URL）、模型名称和 API Key（本机 Ollama 可留空 Key）' };
    }
    try {
      const res = await pingProfile(candidate);
      return { ok: true, ...res, model: candidate.model, label: candidate.label };
    } catch (err) {
      return { ok: false, error: formatErr(err) };
    }
  }

  if (msg.type === 'translateQuick') {
    const text = String(msg.text || '').trim();
    const targetLang = (msg.targetLang as TargetLang) || settings.targetLang;
    if (!text) return { ok: false, error: '内容为空' };
    const profile = resolveSceneProfile(settings, 'web');
    const modelTag = makeProfileCacheTag(profile);
    const engineName = profile ? profile.label : 'Google Translate';
    const key = makeCacheKey(text, targetLang, 'web', modelTag);
    if (settings.cacheEnabled) {
      const hit = await getCached(key);
      if (hit) {
        void recordCacheHits(1, text.length);
        return { ok: true, text: hit, engine: `${engineName} ⚡`, cached: true };
      }
    }
    if (profile) {
      try {
        let out = '';
        await streamBatchTranslate(profile, [{ id: 1, text }], {
          targetLang,
          domain: 'web',
          onItem: (_id, translated) => {
            out = translated;
          },
        });
        if (out) {
          if (settings.cacheEnabled) await setCached(key, out, { engine: engineName, sourceLen: text.length });
          return { ok: true, text: out, engine: profile.label };
        }
      } catch (err) {
        if (!settings.fallbackToGoogle) return { ok: false, error: formatErr(err) };
      }
    }
    if (settings.fallbackToGoogle) {
      try {
        const g = await googleTranslate(text, targetLang);
        return { ok: true, text: g, engine: 'Google Translate' };
      } catch (err) {
        return { ok: false, error: formatErr(err) };
      }
    }
    return { ok: false, error: '尚未配置 AI 模型，请在 Paraline 设置页添加 API Key' };
  }

  if (msg.type === 'lookupCache') {
    if (!settings.cacheEnabled) return { ok: true, engine: '', hits: {} };
    const domain: TranslationDomain = msg.domain === 'subtitle' || msg.domain === 'pdf' ? msg.domain : 'web';
    const scene: SceneKey = domain === 'subtitle' ? 'video' : domain === 'pdf' ? 'pdf' : 'web';
    const targetLang = (msg.targetLang as TargetLang) || settings.targetLang;
    const items: BatchTranslateItem[] = Array.isArray(msg.items) ? msg.items : [];
    const profile = resolveSceneProfile(settings, scene, msg.profileId as string | undefined);
    const modelTag = makeProfileCacheTag(profile);
    const engineName = profile ? profile.label : 'Google Translate';
    const recordHits = msg.recordHits !== false;

    const itemKeys = items.map((it) => ({
      id: it.id,
      text: it.text,
      key: makeCacheKey(it.text, targetLang, domain, modelTag),
    }));
    const found = await getCachedBatch(itemKeys.map((x) => x.key));
    const hits: Record<number, string> = {};
    let hitCount = 0;
    let savedChars = 0;
    for (const row of itemKeys) {
      const val = found.get(row.key);
      if (val) {
        hits[row.id] = val;
        hitCount++;
        savedChars += row.text.length;
      }
    }
    if (recordHits && hitCount > 0) {
      void recordCacheHits(hitCount, savedChars);
    }
    return { ok: true, engine: engineName, hits };
  }

  if (msg.type === 'cacheStats') {
    return await getCacheStats();
  }

  if (msg.type === 'exportCache') {
    const entries = await exportCacheEntries();
    return { ok: true, entries };
  }

  if (msg.type === 'importCache') {
    const imported = await importCacheEntries(msg.entries);
    const stats = await getCacheStats();
    return { ok: true, imported, ...stats };
  }

  if (msg.type === 'clearCache') {
    await clearCache();
    return { ok: true };
  }

  if (msg.type === 'suggestHashtags') {
    const draft = String(msg.draft || '').trim();
    const context = String(msg.context || '').trim();
    if (!draft && !context) return { ok: false, error: '请先输入推文内容' };
    const profile =
      resolveSceneProfile(settings, 'xCompose', msg.profileId as string | undefined) ||
      resolveSceneProfile(settings, 'web');
    if (!profile) {
      return { ok: false, error: '尚未配置 AI 模型，请在 Paraline 设置页添加 API Key' };
    }
    try {
      const tags = await suggestHashtags(profile, draft || context, {
        context: draft ? context : '',
        noteLang: settings.xComposer.noteLang || settings.targetLang || 'zh-CN',
        previous: Array.isArray(msg.previous) ? msg.previous.map(String) : [],
        regenerate: Boolean(msg.regenerate),
      });
      return { ok: true, tags, engine: profile.label };
    } catch (err) {
      return { ok: false, error: formatErr(err) };
    }
  }

  if (msg.type === 'lookupXVideoSubs') {
    const statusId = String(msg.statusId || '').trim();
    const targetLang = (isSupportedLang(msg.targetLang) ? msg.targetLang : settings.targetLang) as TargetLang;
    if (!settings.cacheEnabled || !statusId) {
      return { ok: true, hit: false };
    }
    const raw = await getCached(makeXVideoCacheKey(statusId, targetLang));
    if (!raw) return { ok: true, hit: false };
    try {
      const parsed = JSON.parse(raw) as { engine?: string; cues?: TimedSubtitleCue[] } | TimedSubtitleCue[];
      const cues = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cues) ? parsed.cues : [];
      const engine = Array.isArray(parsed) ? 'AI' : String(parsed?.engine || 'AI');
      if (cues.length > 0) {
        return { ok: true, hit: true, cues, engine, cached: true };
      }
    } catch {}
    return { ok: true, hit: false };
  }

  if (msg.type === 'transcribeXVideo') {
    const statusId = String(msg.statusId || '').trim();
    const wavBase64 = String(msg.wavBase64 || '').trim();
    const durationSec = Number(msg.durationSec || 0);
    const context = String(msg.context || '').trim();
    const force = Boolean(msg.force);
    const targetLang = (isSupportedLang(msg.targetLang) ? msg.targetLang : settings.targetLang) as TargetLang;

    if (!wavBase64) return { ok: false, error: '未提取到有效音频数据' };

    const cacheKey = statusId ? makeXVideoCacheKey(statusId, targetLang) : '';
    if (cacheKey && settings.cacheEnabled && !force) {
      const cachedRaw = await getCached(cacheKey);
      if (cachedRaw) {
        try {
          const parsed = JSON.parse(cachedRaw) as { engine?: string; cues?: TimedSubtitleCue[] } | TimedSubtitleCue[];
          const cues = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cues) ? parsed.cues : [];
          const engine = Array.isArray(parsed) ? 'AI' : String(parsed?.engine || 'AI');
          if (cues.length > 0) {
            void recordCacheHits(cues.length, cues.reduce((acc, c) => acc + c.orig.length, 0));
            return { ok: true, cues, engine, cached: true };
          }
        } catch {}
      }
    }

    const mode = settings.video.asr?.mode || 'auto';
    const geminiProfile = resolveGeminiAsrProfile(settings);
    const whisperReady = isWhisperAsrReady(settings);

    const useGemini = mode === 'gemini' || (mode === 'auto' && Boolean(geminiProfile));
    const useWhisper = !useGemini && (mode === 'whisper' || (mode === 'auto' && whisperReady));

    if (mode === 'gemini' && !geminiProfile) {
      return {
        ok: false,
        needSetup: true,
        error: '请先在 Paraline「完整设置 → AI 模型与 API」中添加 Gemini 原生配置并填写 API Key',
      };
    }
    if (mode === 'whisper' && !whisperReady) {
      return {
        ok: false,
        needSetup: true,
        error: '请先在 Paraline「完整设置 → 视频字幕与 PDF」中配置 Whisper 语音接口与 API Key',
      };
    }
    if (!useGemini && !useWhisper) {
      return {
        ok: false,
        needSetup: true,
        error: '请先在 Paraline「完整设置」中配置 Gemini API Key 或 Whisper 语音接口（如 Groq 免费额度）',
      };
    }

    try {
      let cues: TimedSubtitleCue[] = [];
      let engine = '';

      if (useGemini && geminiProfile) {
        cues = await transcribeAndTranslateWithGemini(geminiProfile, wavBase64, {
          targetLang,
          context,
          durationSec,
        });
        engine = geminiProfile.label;
      } else {
        const wavBytes = base64ToUint8Array(wavBase64);
        const rawCues = await transcribeWithWhisperApi(settings.video.asr, wavBytes, {
          context,
          durationSec,
        });
        if (rawCues.length > 0) {
          const translated = await translateSubtitleCues(settings, rawCues, targetLang);
          cues = translated.cues;
          engine = `Whisper + ${translated.translatorLabel}`;
        }
      }

      if (cues.length === 0) {
        return { ok: false, noSpeech: true, error: '未检测到有效人声对话' };
      }

      if (cacheKey && settings.cacheEnabled) {
        const totalChars = cues.reduce((acc, c) => acc + c.orig.length, 0);
        await setCached(cacheKey, JSON.stringify({ engine, cues }), {
          engine,
          sourceLen: totalChars,
        }).catch(() => {});
      }

      return { ok: true, cues, engine, cached: false };
    } catch (err) {
      return { ok: false, error: formatErr(err) };
    }
  }

  if (msg.type === 'openOptions') {
    await chrome.runtime.openOptionsPage();
    return { ok: true };
  }

  if (msg.type === 'openPdfViewer') {
    const source = paperUrl(String(msg.url || ''), true);
    const params = new URLSearchParams();
    if (source) params.set('url', source);
    if (source && typeof msg.title === 'string') params.set('title', msg.title.slice(0, 512));
    if (source && typeof msg.author === 'string') params.set('author', msg.author.slice(0, 1024));
    const pdfUrl = source ? `?${params}` : '';
    await chrome.tabs.create({ url: chrome.runtime.getURL(`pdf-viewer.html${pdfUrl}`) });
    return { ok: true };
  }

  return { error: 'Unknown message type' };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage((msg || {}) as Record<string, unknown>).then(sendResponse, (e) =>
    sendResponse({ ok: false, error: formatErr(e) }),
  );
  return true;
});

// ---------------- Long-lived Streaming Ports ----------------
chrome.runtime.onConnect.addListener((port) => {
  // 1. Streaming batch translator for Web / Video subtitles / PDF
  if (port.name === 'paraline-batch') {
    const controllers = new Map<number, AbortController>();
    const abortAll = () => {
      for (const ac of controllers.values()) ac.abort();
      controllers.clear();
    };
    port.onDisconnect.addListener(abortAll);

    port.onMessage.addListener(async (msg) => {
      if (msg.type === 'cancel') {
        if (typeof msg.req === 'number' && controllers.has(msg.req)) {
          controllers.get(msg.req)?.abort();
          controllers.delete(msg.req);
        } else {
          abortAll();
        }
        return;
      }
      if (msg.type !== 'batch') return;

      const req = Number(msg.req || 0);
      const domain: TranslationDomain = msg.domain === 'subtitle' || msg.domain === 'pdf' ? msg.domain : 'web';
      const scene: SceneKey = domain === 'subtitle' ? 'video' : domain === 'pdf' ? 'pdf' : 'web';
      const items: BatchTranslateItem[] = Array.isArray(msg.items) ? msg.items : [];
      const ac = new AbortController();
      controllers.set(req, ac);
      const settings = await loadSettings();
      if (ac.signal.aborted) return;
      const targetLang: TargetLang = (msg.targetLang as TargetLang) || settings.targetLang;
      const profile = resolveSceneProfile(settings, scene, msg.profileId);

      const post = (payload: Record<string, unknown>) => {
        try {
          port.postMessage({ req, ...payload });
        } catch {}
      };

      const sent = new Set<number>();
      const skipCache = Boolean(msg.skipCache);
      const modelTag = makeProfileCacheTag(profile);
      const engineName = profile ? profile.label : 'Google Translate';
      const keyById = new Map<number, string>();
      const textById = new Map<number, string>();

      for (const it of items) {
        keyById.set(it.id, makeCacheKey(it.text, targetLang, domain, modelTag));
        textById.set(it.id, it.text);
      }

      // 1. Single batch IndexedDB lookup first (unless skipCache)
      const cachedMap =
        settings.cacheEnabled && !skipCache
          ? await getCachedBatch([...keyById.values()])
          : new Map<string, string>();
      if (ac.signal.aborted) return;

      const uncached: BatchTranslateItem[] = [];
      let cacheHitCount = 0;
      let cacheSavedChars = 0;
      for (const it of items) {
        const key = keyById.get(it.id)!;
        const cached = cachedMap.get(key);
        if (cached) {
          sent.add(it.id);
          cacheHitCount++;
          cacheSavedChars += it.text.length;
          post({ type: 'item', id: it.id, text: cached, cached: true, engine: engineName });
          continue;
        }
        uncached.push(it);
      }

      if (cacheHitCount > 0) {
        void recordCacheHits(cacheHitCount, cacheSavedChars);
      }

      if (uncached.length === 0) {
        controllers.delete(req);
        post({ type: 'done', engine: engineName, cached: true });
        return;
      }

      // 2. Deduplicate identical normalized texts within this batch so we never pay twice for duplicates
      const repByKey = new Map<string, BatchTranslateItem>();
      const dupIdsByRep = new Map<number, number[]>();
      const uniqueUncached: BatchTranslateItem[] = [];
      for (const it of uncached) {
        const key = keyById.get(it.id)!;
        const existingRep = repByKey.get(key);
        if (existingRep) {
          dupIdsByRep.get(existingRep.id)!.push(it.id);
        } else {
          repByKey.set(key, it);
          dupIdsByRep.set(it.id, [it.id]);
          uniqueUncached.push(it);
        }
      }

      let streamError = '';

      if (profile) {
        try {
          await streamBatchTranslate(profile, uniqueUncached, {
            targetLang,
            domain,
            signal: ac.signal,
            onPartial: (repId, text) => {
              for (const id of dupIdsByRep.get(repId) || [repId]) {
                if (!sent.has(id)) post({ type: 'partial', id, text });
              }
            },
            onItem: (repId, text) => {
              const group = dupIdsByRep.get(repId) || [repId];
              for (const id of group) {
                if (sent.has(id)) continue;
                sent.add(id);
                post({ type: 'item', id, text, engine: engineName });
              }
              if (settings.cacheEnabled) {
                const k = keyById.get(repId);
                const src = textById.get(repId) || '';
                if (k) void setCached(k, text, { engine: engineName, sourceLen: src.length });
              }
            },
          });
        } catch (err) {
          if (ac.signal.aborted) {
            controllers.delete(req);
            return;
          }
          streamError = `${profile.label}: ${formatErr(err)}`;
        }
      } else {
        streamError = '未配置 AI 模型';
      }

      // Fallback to Google Translate for any remaining untranslated items if enabled (deduped by key)
      const missingUnique = uniqueUncached.filter((rep) => (dupIdsByRep.get(rep.id) || [rep.id]).some((id) => !sent.has(id)));
      if (missingUnique.length > 0 && settings.fallbackToGoogle && !ac.signal.aborted) {
        await Promise.all(
          missingUnique.map(async (rep) => {
            try {
              const g = await googleTranslate(rep.text, targetLang, ac.signal);
              if (g) {
                if (settings.cacheEnabled && !profile) {
                  const key = keyById.get(rep.id);
                  if (key) await setCached(key, g, { engine: 'Google Translate', sourceLen: rep.text.length }).catch(() => {});
                }
                for (const id of dupIdsByRep.get(rep.id) || [rep.id]) {
                  if (!sent.has(id)) {
                    sent.add(id);
                    post({ type: 'item', id, text: g, fallback: true, engine: 'Google Translate' });
                  }
                }
              }
            } catch {}
          }),
        );
      }

      controllers.delete(req);
      const stillMissing = items.filter((it) => !sent.has(it.id));
      post({
        type: 'done',
        engine: profile ? profile.label : 'Google Translate',
        error: stillMissing.length > 0 ? streamError || '部分段落翻译失败' : streamError && !profile ? undefined : undefined,
      });
    });
    return;
  }

  // 2. Streaming 5-direction X tweet composer
  if (port.name === 'paraline-compose') {
    const controllers = new Map<number, AbortController>();
    const cancelAll = () => {
      for (const ac of controllers.values()) ac.abort();
      controllers.clear();
    };
    port.onDisconnect.addListener(cancelAll);

    port.onMessage.addListener(async (msg) => {
      if (msg.type === 'cancel') {
        if (typeof msg.req === 'number' && controllers.has(msg.req)) {
          controllers.get(msg.req)?.abort();
          controllers.delete(msg.req);
        } else {
          cancelAll();
        }
        return;
      }
      if (msg.type !== 'compose') return;

      const req = Number(msg.req || 0);
      const post = (payload: Record<string, unknown>) => {
        try {
          port.postMessage({ req, ...payload });
        } catch {}
      };
      const settings = await loadSettings();
      const profile = resolveSceneProfile(settings, 'xCompose', msg.profileId);

      if (!profile) {
        post({
          type: 'error',
          code: 'NO_CONFIG',
          error: '还没有可用的 AI 模型配置，请点击插件图标 → 设置页填写 API Key。',
        });
        return;
      }

      const presetId: ComposePresetId =
        msg.presetId && msg.presetId in COMPOSE_PRESETS ? (msg.presetId as ComposePresetId) : 'x';
      const targetLang: TargetLang = isSupportedLang(msg.targetLang)
        ? msg.targetLang
        : settings.xComposer.composeTargetLang;
      const noteLang: TargetLang = isSupportedLang(msg.noteLang) ? msg.noteLang : settings.xComposer.noteLang;
      const directions =
        settings.xComposer.presetDirections?.[presetId] ||
        (presetId === 'x' ? settings.xComposer.directions : COMPOSE_PRESETS[presetId].directions);

      const ac = new AbortController();
      controllers.set(req, ac);
      post({
        type: 'meta',
        presetId,
        targetLang,
        profileLabel: profile.label,
        model: profile.model,
        directions,
      });

      try {
        await streamComposeVariants(profile, String(msg.draft || ''), {
          presetId,
          targetLang,
          noteLang,
          directions,
          context: String(msg.context || ''),
          refinement: String(msg.refinement || ''),
          regenerate: !!msg.regenerate,
          previous: Array.isArray(msg.previous) ? msg.previous : [],
          showNotes: settings.xComposer.showNotes,
          signal: ac.signal,
          onPartial: (idx, variant) => post({ type: 'partial', idx, ...variant }),
          onItem: (idx, variant) => post({ type: 'item', idx, ...variant }),
        });
        if (!ac.signal.aborted) {
          post({ type: 'done', profileLabel: profile.label, model: profile.model });
        }
      } catch (err) {
        if (ac.signal.aborted) return;
        post({ type: 'error', error: `${profile.label}：${formatErr(err)}` });
      } finally {
        controllers.delete(req);
      }
    });
    return;
  }

  // 3. Streaming X video AI audio transcription & translation with real-time progress
  if (port.name === 'paraline-xvid-asr') {
    let activeAc: AbortController | null = null;
    port.onDisconnect.addListener(() => {
      activeAc?.abort();
      activeAc = null;
    });

    port.onMessage.addListener(async (msg) => {
      if (msg.type === 'cancel') {
        activeAc?.abort();
        activeAc = null;
        return;
      }
      if (msg.type !== 'start') return;

      activeAc?.abort();
      const ac = new AbortController();
      activeAc = ac;
      const post = (payload: Record<string, unknown>) => {
        if (ac.signal.aborted) return;
        try {
          port.postMessage(payload);
        } catch {}
      };

      const settings = await loadSettings();
      if (ac.signal.aborted) return;

      const statusId = String(msg.statusId || '').trim();
      const wavBase64 = String(msg.wavBase64 || '').trim();
      const durationSec = Number(msg.durationSec || 0);
      const context = String(msg.context || '').trim();
      const force = Boolean(msg.force);
      const targetLang = (isSupportedLang(msg.targetLang) ? msg.targetLang : settings.targetLang) as TargetLang;

      type AudioChunkInput = { index: number; startSec: number; endSec: number; base64: string };
      const rawChunks: AudioChunkInput[] = Array.isArray(msg.chunks) && msg.chunks.length > 0
        ? (msg.chunks as AudioChunkInput[]).filter((c) => c && typeof c.base64 === 'string' && c.base64.length > 0)
        : wavBase64
          ? [{ index: 0, startSec: 0, endSec: durationSec, base64: wavBase64 }]
          : [];

      if (rawChunks.length === 0) {
        post({ type: 'error', error: '未提取到有效音频数据' });
        return;
      }

      const cacheKey = statusId ? makeXVideoCacheKey(statusId, targetLang) : '';
      if (cacheKey && settings.cacheEnabled && !force) {
        const cachedRaw = await getCached(cacheKey);
        if (cachedRaw) {
          try {
            const parsed = JSON.parse(cachedRaw) as { engine?: string; cues?: TimedSubtitleCue[] } | TimedSubtitleCue[];
            const cues = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cues) ? parsed.cues : [];
            const engine = Array.isArray(parsed) ? 'AI' : String(parsed?.engine || 'AI');
            if (cues.length > 0) {
              void recordCacheHits(cues.length, cues.reduce((acc, c) => acc + c.orig.length, 0));
              post({ type: 'done', cues, engine, cached: true });
              return;
            }
          } catch {}
        }
      }

      const mode = settings.video.asr?.mode || 'auto';
      const geminiProfile = resolveGeminiAsrProfile(settings);
      const whisperReady = isWhisperAsrReady(settings);
      const useGemini = mode === 'gemini' || (mode === 'auto' && Boolean(geminiProfile));
      const useWhisper = !useGemini && (mode === 'whisper' || (mode === 'auto' && whisperReady));

      if (mode === 'gemini' && !geminiProfile) {
        post({
          type: 'error',
          needSetup: true,
          error: '请先在 Paraline「完整设置 → AI 模型与 API」中添加 Gemini 原生配置并填写 API Key',
        });
        return;
      }
      if (mode === 'whisper' && !whisperReady) {
        post({
          type: 'error',
          needSetup: true,
          error: '请先在 Paraline「完整设置 → 视频字幕与 PDF」中配置 Whisper 语音接口与 API Key',
        });
        return;
      }
      if (!useGemini && !useWhisper) {
        post({
          type: 'error',
          needSetup: true,
          error: '请先在 Paraline「完整设置」中配置 Gemini API Key 或 Whisper 语音接口（如 Groq 免费额度）',
        });
        return;
      }

      try {
        const totalChunks = rawChunks.length;
        const chunkResults = new Map<number, TimedSubtitleCue[]>();
        const shiftCues = (list: TimedSubtitleCue[], offsetSec: number): TimedSubtitleCue[] => {
          const offMs = Math.round(offsetSec * 1000);
          return list.map((c) => ({
            startMs: c.startMs + offMs,
            endMs: c.endMs + offMs,
            orig: c.orig,
            trans: c.trans,
          }));
        };
        const mergeAllCues = (): TimedSubtitleCue[] => {
          const merged: TimedSubtitleCue[] = [];
          for (let i = 0; i < totalChunks; i++) {
            const arr = chunkResults.get(i);
            if (arr?.length) merged.push(...arr);
          }
          merged.sort((a, b) => a.startMs - b.startMs);
          for (let i = 0; i < merged.length - 1; i++) {
            if (merged[i].endMs > merged[i + 1].startMs) {
              merged[i].endMs = Math.max(merged[i].startMs + 350, merged[i + 1].startMs - 40);
            }
          }
          return merged;
        };

        let engine = '';
        let completedChunks = 0;

        if (useGemini && geminiProfile) {
          engine = geminiProfile.label;
          const runGeminiChunk = async (chunk: AudioChunkInput) => {
            if (ac.signal.aborted) return;
            const chunkDur = Math.max(1, chunk.endSec - chunk.startSec);
            const segLabel = totalChunks > 1 ? `第 ${chunk.index + 1}/${totalChunks} 段 · ` : '';
            const cues = await transcribeAndTranslateWithGemini(geminiProfile, chunk.base64, {
              targetLang,
              context,
              durationSec: chunkDur,
              signal: ac.signal,
              onProgress: (info) => {
                if (info.phase === 'thinking' && totalChunks === 1) {
                  post({ type: 'progress', pct: 44, stage: 'AI 分析音频中…' });
                } else if (info.phase === 'streaming' && info.cues) {
                  chunkResults.set(chunk.index, shiftCues(info.cues, chunk.startSec));
                  const liveAll = mergeAllCues();
                  const chunkFrac =
                    chunkDur > 0 && info.coveredSec ? Math.min(0.95, info.coveredSec / chunkDur) : 0.5;
                  const overall = (completedChunks + chunkFrac) / totalChunks;
                  const pct = Math.min(96, Math.max(38, Math.round(35 + overall * 60)));
                  post({
                    type: 'progress',
                    pct,
                    stage: `${segLabel}AI 听译中 · 已出 ${liveAll.length} 句`,
                    cues: liveAll,
                  });
                }
              },
            });
            chunkResults.set(chunk.index, shiftCues(cues, chunk.startSec));
            completedChunks++;
            const liveAll = mergeAllCues();
            const pct = Math.min(97, Math.round(35 + (completedChunks / totalChunks) * 62));
            post({
              type: 'progress',
              pct,
              stage:
                totalChunks > 1
                  ? `已完成 ${completedChunks}/${totalChunks} 段 · 共 ${liveAll.length} 句`
                  : `AI 听译中 · 已出 ${liveAll.length} 句`,
              cues: liveAll,
            });
          };

          post({
            type: 'progress',
            pct: 34,
            stage: totalChunks > 1 ? `分段精准对齐中 (共 ${totalChunks} 段)…` : `上传音频至 ${geminiProfile.label}…`,
          });

          // Run chunk 0 first so the opening 28s of subtitles appear ASAP, then remaining chunks 2 at a time
          await runGeminiChunk(rawChunks[0]);
          const rest = rawChunks.slice(1);
          for (let i = 0; i < rest.length; i += 2) {
            if (ac.signal.aborted) break;
            await Promise.all(rest.slice(i, i + 2).map((ch) => runGeminiChunk(ch)));
          }
        } else {
          post({
            type: 'progress',
            pct: 36,
            stage: totalChunks > 1 ? `Whisper 分段转写中 (0/${totalChunks})…` : 'Whisper 语音转写中…',
          });
          const allRaw: Array<{ startMs: number; endMs: number; text: string }> = [];
          for (let i = 0; i < rawChunks.length; i++) {
            if (ac.signal.aborted) break;
            const ch = rawChunks[i];
            const wavBytes = base64ToUint8Array(ch.base64);
            const segCues = await transcribeWithWhisperApi(settings.video.asr, wavBytes, {
              context,
              durationSec: Math.max(1, ch.endSec - ch.startSec),
              signal: ac.signal,
            });
            const offMs = Math.round(ch.startSec * 1000);
            for (const c of segCues) {
              allRaw.push({ startMs: c.startMs + offMs, endMs: c.endMs + offMs, text: c.text });
            }
            const pct = Math.round(36 + ((i + 1) / totalChunks) * 24);
            post({
              type: 'progress',
              pct,
              stage:
                totalChunks > 1
                  ? `Whisper 转写 (${i + 1}/${totalChunks}) · ${allRaw.length} 句`
                  : `已转写 ${allRaw.length} 句，准备翻译…`,
            });
          }

          if (allRaw.length > 0 && !ac.signal.aborted) {
            post({
              type: 'progress',
              pct: 62,
              stage: `已转写 ${allRaw.length} 句，AI 翻译中…`,
              cues: allRaw.map((c) => ({ startMs: c.startMs, endMs: c.endMs, orig: c.text, trans: '' })),
            });
            const translated = await translateSubtitleCues(settings, allRaw, targetLang, {
              signal: ac.signal,
              onProgress: (done, total, partialCues) => {
                const pct = Math.min(97, Math.round(62 + (done / Math.max(1, total)) * 35));
                post({
                  type: 'progress',
                  pct,
                  stage: `AI 翻译字幕 (${done}/${total})`,
                  cues: partialCues,
                });
              },
            });
            chunkResults.set(0, translated.cues);
            engine = `Whisper + ${translated.translatorLabel}`;
          }
        }

        const cues = mergeAllCues();
        if (ac.signal.aborted) return;
        if (cues.length === 0) {
          post({ type: 'error', noSpeech: true, error: '未检测到有效人声对话' });
          return;
        }

        if (cacheKey && settings.cacheEnabled) {
          const totalChars = cues.reduce((acc, c) => acc + c.orig.length, 0);
          await setCached(cacheKey, JSON.stringify({ engine, cues }), {
            engine,
            sourceLen: totalChars,
          }).catch(() => {});
        }

        post({ type: 'done', cues, engine, cached: false });
      } catch (err) {
        if (ac.signal.aborted) return;
        post({ type: 'error', error: formatErr(err) });
      } finally {
        if (activeAc === ac) activeAc = null;
      }
    });
  }
});
