import { useEffect, useRef, useState } from 'preact/hooks';
import { COMPOSE_PRESETS, detectPresetForHost } from '@/core/compose-presets';
import { paperUrl } from '@/core/paper-links';
import {
  UI_LANG_OPTIONS,
  createTranslator,
  localizePresetLabel,
  localizeProfileLabel,
} from '@/core/i18n';
import { SUPPORTED_LANGS } from '@/core/languages';
import { isProfileReady } from '@/core/providers';
import { formatShortcut } from '@/core/shortcuts';
import { loadSettings, onSettingsChanged, patchSettings } from '@/core/storage';
import type { AppSettings, DisplayMode, TargetLang, UiLang } from '@/core/types';

const UI_LANG_SHORT: Record<UiLang, string> = {
  auto: 'Auto',
  'zh-CN': '简中',
  'zh-TW': '繁中',
  en: 'EN',
  ja: '日本語',
  ko: '한국어',
};

export function PopupApp() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [pageActive, setPageActive] = useState(false);
  const [hostname, setHostname] = useState('');
  const [pdf, setPdf] = useState<string>();
  const [tabId, setTabId] = useState<number | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void loadSettings().then(setSettings);
    const unsub = onSettingsChanged(setSettings);

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs[0];
      if (!tab?.id) return;
      setTabId(tab.id);
      if (tab.url) {
        setPdf(paperUrl(tab.url));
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

  // Close custom language menu when clicking outside
  useEffect(() => {
    if (!langMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [langMenuOpen]);

  if (!settings) {
    return <div class="p-4 text-sm text-slate-500">Loading…</div>;
  }

  const updateSettings = (updater: (prev: AppSettings) => AppSettings) => {
    setSettings((prev) => (prev ? updater(prev) : prev));
    void patchSettings(updater);
  };

  const t = createTranslator(settings.uiLang);
  const toggleKey = formatShortcut(settings.shortcuts.toggleWeb);
  const composeKey = formatShortcut(settings.shortcuts.openCompose);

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
    updateSettings((prev) => {
      const exists = prev.web.autoDomains.includes(hostname);
      const autoDomains = exists
        ? prev.web.autoDomains.filter((d) => d !== hostname)
        : [...prev.web.autoDomains, hostname];
      return { ...prev, web: { ...prev.web, autoDomains } };
    });
  };

  const readyCount = settings.profiles.filter((p) => isProfileReady(p)).length;
  const detectedPreset = COMPOSE_PRESETS[detectPresetForHost(hostname || '')];

  return (
    <div class="p-4 space-y-3.5">
      {/* Header */}
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5 min-w-0">
          <div class="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-sm shrink-0">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
              <rect x="4" y="6.5" width="13" height="3.2" rx="1.6" fill="currentColor" />
              <rect x="7" y="14.3" width="13" height="3.2" rx="1.6" fill="currentColor" opacity="0.78" />
            </svg>
          </div>
          <div class="min-w-0">
            <div class="font-bold text-sm tracking-tight text-slate-900">Paraline</div>
            <div class="text-[11px] text-slate-500 truncate">{t('popupSub')}</div>
          </div>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          {/* Custom downward dropdown so macOS Chrome Popup never clips native <select> above window bounds */}
          <div class="relative" ref={langMenuRef}>
            <button
              type="button"
              title={t('uiLangLabel')}
              onClick={() => setLangMenuOpen((v) => !v)}
              class="text-xs px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-indigo-400 text-slate-700 font-medium cursor-pointer flex items-center gap-1"
            >
              <span>{UI_LANG_SHORT[settings.uiLang]}</span>
              <svg viewBox="0 0 20 20" width="12" height="12" fill="currentColor" class="opacity-60">
                <path
                  fill-rule="evenodd"
                  d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>

            {langMenuOpen && (
              <div class="absolute right-0 top-full mt-1.5 w-36 rounded-xl bg-white border border-slate-200 shadow-lg py-1 z-50">
                {UI_LANG_OPTIONS.map((opt) => {
                  const active = settings.uiLang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        setLangMenuOpen(false);
                        updateSettings((prev) => ({ ...prev, uiLang: opt.code }));
                      }}
                      class={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between cursor-pointer ${
                        active
                          ? 'bg-indigo-50 text-indigo-700 font-semibold'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active && <span>✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            class="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-indigo-400 hover:text-indigo-600 font-medium cursor-pointer"
            onClick={() => void chrome.runtime.openOptionsPage()}
          >
            {t('fullSettings')}
          </button>
        </div>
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
          <span>{pageActive ? t('restorePage') : t('translatePage')}</span>
          {toggleKey && (
            <kbd class="text-[11px] px-1.5 py-0.5 rounded bg-white/20 font-mono font-medium">{toggleKey}</kbd>
          )}
        </button>

        <div class="grid grid-cols-2 gap-2">
          <select
            class="text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700"
            value={settings.targetLang}
            onChange={(e) => {
              const targetLang = (e.target as HTMLSelectElement).value as TargetLang;
              updateSettings((prev) => ({ ...prev, targetLang }));
            }}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {t('readLabel', { lang: l.native })}
              </option>
            ))}
          </select>

          <select
            class="text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-700"
            value={settings.web.displayMode}
            onChange={(e) => {
              const displayMode = (e.target as HTMLSelectElement).value as DisplayMode;
              updateSettings((prev) => ({ ...prev, web: { ...prev.web, displayMode } }));
            }}
          >
            <option value="bilingual">{t('displayBilingual')}</option>
            <option value="replace">{t('displayReplace')}</option>
            <option value="replace-hover">{t('displayReplaceHover')}</option>
            <option value="hover">{t('displayHover')}</option>
          </select>
        </div>

        {hostname && (
          <label class="flex items-center justify-between text-xs text-slate-600 pt-1 border-t border-slate-100 cursor-pointer">
            <span class="truncate pr-2">{t('autoTranslateHost', { host: hostname })}</span>
            <input type="checkbox" checked={isAutoDomain} onChange={toggleAutoDomain} class="accent-indigo-600" />
          </label>
        )}
      </div>

      {/* Active AI Model Selector */}
      <div class="rounded-2xl bg-white border border-slate-200/90 p-3.5 shadow-xs space-y-2.5">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-slate-700">{t('byokModelTitle')}</span>
          <span class={readyCount > 0 ? 'text-emerald-600 font-medium' : 'text-amber-600 font-medium'}>
            {readyCount > 0 ? t('modelsReady', { n: readyCount }) : t('noKeyFallback')}
          </span>
        </div>

        {(() => {
          const readyProfiles = settings.profiles.filter(isProfileReady);
          if (readyProfiles.length === 0) {
            return (
              <button
                type="button"
                class="w-full text-xs rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:border-indigo-400 hover:text-indigo-700 px-2.5 py-2 text-slate-600 transition cursor-pointer"
                onClick={() => void chrome.runtime.openOptionsPage()}
              >
                {t('fabSettings')} →
              </button>
            );
          }
          const activeVal = readyProfiles.some((p) => p.id === settings.activeProfileId)
            ? settings.activeProfileId
            : readyProfiles[0].id;
          return (
            <select
              class="w-full text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-800"
              value={activeVal}
              onChange={(e) => {
                const activeProfileId = (e.target as HTMLSelectElement).value;
                updateSettings((prev) => ({ ...prev, activeProfileId }));
              }}
            >
              {readyProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {localizeProfileLabel(p, settings.uiLang)}
                </option>
              ))}
            </select>
          );
        })()}
      </div>

      {/* PDF & Video Switches */}
      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          class="rounded-xl border border-slate-200 bg-white hover:border-indigo-400 p-2.5 text-left transition cursor-pointer"
          onClick={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer', url: pdf })}
        >
          <div class="text-xs font-semibold text-slate-800">{t('pdfReaderTitle')}</div>
          <div class="text-[11px] text-slate-500 mt-0.5">{pdf ? hostname : t('pdfReaderDesc')}</div>
        </button>

        <button
          type="button"
          class={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
            settings.video.enabled ? 'border-indigo-200 bg-indigo-50/50' : 'border-slate-200 bg-white'
          }`}
          onClick={() =>
            updateSettings((prev) => ({
              ...prev,
              video: { ...prev.video, enabled: !prev.video.enabled },
            }))
          }
        >
          <div class="text-xs font-semibold text-slate-800">
            {t('videoSubTitle', { state: settings.video.enabled ? t('on') : t('off') })}
          </div>
          <div class="text-[11px] text-slate-500 mt-0.5">{t('videoSubDesc')}</div>
        </button>
      </div>

      {/* Universal 5-Direction Multilingual Composer */}
      <div class="rounded-2xl bg-gradient-to-br from-indigo-50 to-cyan-50/70 border border-indigo-200/80 p-3.5 space-y-2.5">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-xs font-bold text-indigo-950">{t('composeCardTitle')}</div>
            <div class="text-[11px] text-indigo-700/90 mt-0.5 truncate">
              {t('composeScene', {
                scene: localizePresetLabel(detectedPreset.id, detectedPreset.enLabel, settings.uiLang),
              })}
            </div>
          </div>
          <select
            class="text-[11px] rounded-lg border border-indigo-200 bg-white px-2 py-1 text-indigo-900 font-medium shrink-0"
            value={settings.xComposer.composeTargetLang}
            onChange={(e) => {
              const composeTargetLang = (e.target as HTMLSelectElement).value as TargetLang;
              updateSettings((prev) => ({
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
          <span>{t('composeLaunchBtn')}</span>
          {composeKey && <kbd class="opacity-80 font-mono text-[11px]">{composeKey}</kbd>}
        </button>
      </div>
    </div>
  );
}
