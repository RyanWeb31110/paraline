import { useEffect, useState } from 'preact/hooks';
import { COMPOSE_PRESETS, detectPresetForHost } from '@/core/compose-presets';
import { SUPPORTED_LANGS } from '@/core/languages';
import { isProfileReady } from '@/core/providers';
import { loadSettings, onSettingsChanged, patchSettings } from '@/core/storage';
import type { AppSettings, DisplayMode, TargetLang } from '@/core/types';

export function PopupApp() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [pageActive, setPageActive] = useState(false);
  const [hostname, setHostname] = useState('');
  const [tabId, setTabId] = useState<number | null>(null);

  useEffect(() => {
    void loadSettings().then(setSettings);
    const unsub = onSettingsChanged(setSettings);

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return;
      setTabId(tab.id);
      if (tab.url) {
        try {
          setHostname(new URL(tab.url).hostname);
        } catch {}
      }
      chrome.tabs
        .sendMessage(tab.id, { type: 'paraline:get-web-state' })
        .then((res) => {
          if (res?.ok) setPageActive(!!res.active);
        })
        .catch(() => {});
    });
    return unsub;
  }, []);

  if (!settings) {
    return <div class="p-4 text-sm text-slate-500">加载中…</div>;
  }

  const togglePage = async () => {
    if (!tabId) return;
    try {
      const res = await chrome.tabs.sendMessage(tabId, { type: 'paraline:toggle-web' });
      if (res?.ok) setPageActive(!!res.active);
    } catch {}
  };

  const isAutoDomain = hostname ? settings.web.autoDomains.includes(hostname) : false;
  const toggleAutoDomain = () => {
    if (!hostname) return;
    void patchSettings((prev) => {
      const exists = prev.web.autoDomains.includes(hostname);
      const autoDomains = exists
        ? prev.web.autoDomains.filter((d) => d !== hostname)
        : [...prev.web.autoDomains, hostname];
      return { ...prev, web: { ...prev.web, autoDomains } };
    });
  };

  const readyCount = settings.profiles.filter((p) => isProfileReady(p)).length;

  return (
    <div class="p-4 space-y-3.5">
      {/* Header */}
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-2.5">
          <div class="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-sm">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
              <rect x="4" y="6.5" width="13" height="3.2" rx="1.6" fill="currentColor" />
              <rect x="7" y="14.3" width="13" height="3.2" rx="1.6" fill="currentColor" opacity="0.78" />
            </svg>
          </div>
          <div>
            <div class="font-bold text-sm tracking-tight text-slate-900">Paraline</div>
            <div class="text-[11px] text-slate-500">BYOK 网页 · 视频 · PDF · X</div>
          </div>
        </div>
        <button
          type="button"
          class="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-indigo-400 hover:text-indigo-600 font-medium cursor-pointer"
          onClick={() => void chrome.runtime.openOptionsPage()}
        >
          完整设置
        </button>
      </div>

      {/* Main Web Translate CTA */}
      <div class="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-xs space-y-3">
        <button
          type="button"
          onClick={togglePage}
          class={`w-full py-2.5 px-4 rounded-xl font-semibold text-sm transition cursor-pointer flex items-center justify-center gap-2 ${
            pageActive
              ? 'bg-slate-900 text-white hover:bg-slate-800'
              : 'bg-gradient-to-r from-indigo-600 to-cyan-600 text-white hover:opacity-95 shadow-sm'
          }`}
        >
          <span>{pageActive ? '还原当前网页原文' : '双语翻译当前网页'}</span>
          <span class="text-[11px] opacity-80 font-normal">Alt+T</span>
        </button>

        <div class="grid grid-cols-2 gap-2">
          <select
            class="text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700"
            value={settings.targetLang}
            onChange={(e) => {
              const targetLang = (e.target as HTMLSelectElement).value as TargetLang;
              void patchSettings((prev) => ({ ...prev, targetLang }));
            }}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                读：{l.native}
              </option>
            ))}
          </select>

          <select
            class="text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700"
            value={settings.web.displayMode}
            onChange={(e) => {
              const displayMode = (e.target as HTMLSelectElement).value as DisplayMode;
              void patchSettings((prev) => ({ ...prev, web: { ...prev.web, displayMode } }));
            }}
          >
            <option value="bilingual">双语对照显示</option>
            <option value="replace">仅显示译文</option>
          </select>
        </div>

        {hostname && (
          <label class="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100 cursor-pointer">
            <span class="truncate pr-2">总是自动翻译 {hostname}</span>
            <input type="checkbox" checked={isAutoDomain} onChange={toggleAutoDomain} class="accent-indigo-600" />
          </label>
        )}
      </div>

      {/* Active BYOK Model Selector */}
      <div class="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-xs space-y-2.5">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-slate-700">BYOK 翻译模型</span>
          <span class={readyCount > 0 ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>
            {readyCount > 0 ? `${readyCount} 套已就绪` : '未填 Key（Google 兜底）'}
          </span>
        </div>

        <select
          class="w-full text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-800"
          value={settings.activeProfileId}
          onChange={(e) => {
            const activeProfileId = (e.target as HTMLSelectElement).value;
            void patchSettings((prev) => ({ ...prev, activeProfileId }));
          }}
        >
          {settings.profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label} {isProfileReady(p) ? '' : '（未配置 Key）'}
            </option>
          ))}
        </select>
      </div>

      {/* 4-Pillar Quick Switches */}
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="rounded-xl border border-slate-200 bg-white hover:border-indigo-400 p-2.5 text-left transition cursor-pointer"
          onClick={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer' })}
        >
          <div class="text-xs font-semibold text-slate-800">PDF 双语阅读器</div>
          <div class="text-[11px] text-slate-500 mt-0.5">拖入本地或在线 PDF</div>
        </button>

        <button
          type="button"
          class={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
            settings.video.enabled
              ? 'border-indigo-200 bg-indigo-50/50'
              : 'border-slate-200 bg-white'
          }`}
          onClick={() =>
            void patchSettings((prev) => ({
              ...prev,
              video: { ...prev.video, enabled: !prev.video.enabled },
            }))
          }
        >
          <div class="text-xs font-semibold text-slate-800">
            视频双语字幕 · {settings.video.enabled ? '开' : '关'}
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5">YouTube / B站字幕</div>
        </button>
      </div>

      {/* Universal 5-Direction Multilingual Composer (Hero Differentiator) */}
      <div class="rounded-2xl bg-gradient-to-br from-indigo-50 to-cyan-50/70 border border-indigo-200/80 p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-indigo-950">✦ 全语种 5 选写作 · 读写一体</div>
            <div class="text-[11px] text-indigo-700/90 mt-0.5 truncate">
              场景：{COMPOSE_PRESETS[detectPresetForHost(hostname || '')].label}
            </div>
          </div>
          <select
            class="text-[11px] rounded-lg border border-indigo-200 bg-white px-2 py-1 text-indigo-900 font-medium shrink-0"
            title="默认写作输出语种"
            value={settings.xComposer.composeTargetLang}
            onChange={(e) => {
              const composeTargetLang = (e.target as HTMLSelectElement).value as TargetLang;
              void patchSettings((prev) => ({
                ...prev,
                xComposer: { ...prev.xComposer, composeTargetLang },
              }));
            }}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                → {l.native}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!tabId) return;
            chrome.tabs.sendMessage(tabId, { type: 'paraline:open-compose' }).catch(() => {});
            window.close();
          }}
          class="w-full py-2 px-3 rounded-xl bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-600 hover:text-white text-xs font-semibold transition cursor-pointer flex items-center justify-between"
        >
          <span>在当前页面唤起 5 风格母语写作</span>
          <span class="opacity-75 font-mono text-[11px]">Alt+E</span>
        </button>
      </div>
    </div>
  );
}
