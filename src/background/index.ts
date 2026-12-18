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
import { discoverEndpoint, googleTranslate, pingProfile, streamBatchTranslate, streamComposeVariants } from '@/core/llm';
import { isProfileReady, normalizeProfile } from '@/core/providers';
import { loadSettings, patchSettings, resolveSceneProfile } from '@/core/storage';
import type { BatchTranslateItem, ComposePresetId, ModelProfile, SceneKey, TargetLang, TranslationDomain } from '@/core/types';

function formatErr(e: unknown): string {
  const msg = String((e as Error)?.message || e || '未知错误');
  if (/Failed to fetch|NetworkError/i.test(msg)) {
    return '网络请求失败（请检查接口地址、代理，或在设置页点「测试连接」授予该域名权限）';
  }
  return msg.slice(0, 220);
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
  }
});
