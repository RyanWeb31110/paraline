import { useEffect, useRef, useState } from 'preact/hooks';
import { COMPOSE_PRESETS } from '@/core/compose-presets';
import {
  UI_LANG_OPTIONS,
  createTranslator,
  localizeDirectionName,
  localizePresetLabel,
  localizeProfileLabel,
  localizeProviderName,
  resolveUiLang,
} from '@/core/i18n';
import { SUPPORTED_LANGS } from '@/core/languages';
import { DEFAULT_DIRECTIONS } from '@/core/prompts';
import {
  PROVIDERS,
  inferApiType,
  isBuiltinHost,
  isLocalEndpoint,
  isProfileReady,
  normalizeProfile,
  sameEndpointOrigin,
} from '@/core/providers';
import {
  DEFAULT_SHORTCUTS,
  captureShortcutFromEvent,
  formatShortcut,
  isMacOS,
  type ShortcutBinding,
} from '@/core/shortcuts';
import { loadSettings, saveSettings } from '@/core/storage';
import type {
  ApiType,
  AppSettings,
  AsrEngineMode,
  BilingualStyle,
  ComposePresetId,
  ComposeSiteScope,
  DisplayMode,
  ModelProfile,
  ProviderId,
  SceneKey,
  TargetLang,
  TranslateScope,
  UiLang,
} from '@/core/types';
import { WHISPER_PRESETS, normalizeWhisperUrl } from '@/core/videoAsr';
import { ModelCombobox } from './ModelCombobox';

type TabKey = 'models' | 'web' | 'media' | 'x';
type ShortcutSlot = 'toggleWeb' | 'openCompose';

export function OptionsApp() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [tab, setTab] = useState<TabKey>('models');
  const [editingId, setEditingId] = useState<string>('');
  const [editingPreset, setEditingPreset] = useState<ComposePresetId>('x');
  const [recordingSlot, setRecordingSlot] = useState<ShortcutSlot | null>(null);
  const [pingResult, setPingResult] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [pingingId, setPingingId] = useState('');
  const [detectedModels, setDetectedModels] = useState<Record<string, string[]>>({});
  const [detectStatus, setDetectStatus] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [detectingId, setDetectingId] = useState('');
  const [showProtoOverride, setShowProtoOverride] = useState(false);
  const autoDetectSigRef = useRef<Record<string, string>>({});
  const [cacheStats, setCacheStats] = useState<{ count: number; hits: number; savedChars: number }>({
    count: 0,
    hits: 0,
    savedChars: 0,
  });
  const importCacheRef = useRef<HTMLInputElement>(null);
  const [savedToast, setSavedToast] = useState('');
  const [whisperHostGranted, setWhisperHostGranted] = useState(false);

  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      setEditingId(s.activeProfileId || s.profiles[0]?.id || '');
    });
    chrome.runtime
      .sendMessage({ type: 'cacheStats' })
      .then((r) =>
        setCacheStats({
          count: Number(r?.count || 0),
          hits: Number(r?.hits || 0),
          savedChars: Number(r?.savedChars || 0),
        }),
      )
      .catch(() => {});
  }, []);

  // Global key capture while recording a custom shortcut
  useEffect(() => {
    if (!recordingSlot || !settings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRecordingSlot(null);
        return;
      }
      const captured = captureShortcutFromEvent(e);
      if (!captured) return;
      const next: AppSettings = {
        ...settings,
        shortcuts: { ...settings.shortcuts, [recordingSlot]: captured },
      };
      setRecordingSlot(null);
      void commit(next);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [recordingSlot, settings]);

  async function commit(next: AppSettings, toast?: string) {
    setSettings(next);
    const saved = await saveSettings(next);
    setSettings(saved);
    const tLocal = createTranslator(saved.uiLang);
    setSavedToast(toast || tLocal('saved'));
    window.setTimeout(() => setSavedToast(''), 1800);
  }

  const editingProfile = settings
    ? settings.profiles.find((p) => p.id === editingId) || settings.profiles[0]
    : undefined;

  const t = createTranslator(settings?.uiLang);

  const protocolLabel = (apiType: ApiType) =>
    apiType === 'anthropic'
      ? t('protocolAnthropic')
      : apiType === 'gemini'
        ? t('protocolGemini')
        : t('protocolOpenAI');

  function updateProfile(id: string, patch: Partial<ModelProfile>) {
    if (!settings) return;
    const profiles = settings.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p));
    void commit({ ...settings, profiles });
  }

  async function runDiscover(profile: ModelProfile, { requestPerm = false } = {}) {
    const base = profile.base.trim();
    const apiKey = profile.apiKey.trim();
    if (!base) return;
    if (!apiKey && !isLocalEndpoint(base)) return;

    setDetectingId(profile.id);
    setDetectStatus((prev) => ({ ...prev, [profile.id]: { ok: true, msg: t('detectingModels') } }));
    try {
      if (requestPerm) {
        try {
          const origin = new URL(base).origin + '/*';
          await chrome.permissions.request({ origins: [origin] });
        } catch {}
      }
      const res = (await chrome.runtime.sendMessage({
        type: 'discoverModels',
        base,
        apiKey,
      })) as {
        ok?: boolean;
        apiType?: ApiType;
        models?: string[];
        detectedBy?: 'probe' | 'heuristic';
        error?: string;
      };

      if (res?.ok && res.apiType) {
        const models = Array.isArray(res.models) ? res.models : [];
        setDetectedModels((prev) => ({ ...prev, [profile.id]: models }));
        const nextProto = res.apiType;
        const nextModel = profile.model.trim() || models[0] || '';

        if (nextProto !== profile.apiType || nextModel !== profile.model) {
          updateProfile(profile.id, { apiType: nextProto, model: nextModel });
        }
        const protoName = protocolLabel(nextProto);
        setDetectStatus((prev) => ({
          ...prev,
          [profile.id]: {
            ok: true,
            msg:
              models.length > 0
                ? t('detectedSummary', { proto: protoName, n: models.length })
                : t('detectedHeuristic', { proto: protoName }),
          },
        }));
      } else {
        setDetectStatus((prev) => ({
          ...prev,
          [profile.id]: { ok: false, msg: res?.error || 'Detection failed' },
        }));
      }
    } catch (err) {
      setDetectStatus((prev) => ({
        ...prev,
        [profile.id]: { ok: false, msg: String((err as Error)?.message || err) },
      }));
    } finally {
      setDetectingId('');
    }
  }

  // Silent auto-detect when user finishes entering Base URL + API Key on an already-permitted host
  useEffect(() => {
    if (!editingProfile) return;
    const base = editingProfile.base.trim();
    const key = editingProfile.apiKey.trim();
    if (!base) return;
    if (!key && !isLocalEndpoint(base)) return;
    if (key.length > 0 && key.length < 8 && !isLocalEndpoint(base)) return;

    const sig = `${editingProfile.id}|${base}|${key}`;
    if (autoDetectSigRef.current[editingProfile.id] === sig) return;

    const timer = window.setTimeout(async () => {
      let permitted = isBuiltinHost(base);
      if (!permitted) {
        try {
          const origin = new URL(base).origin + '/*';
          permitted = await chrome.permissions.contains({ origins: [origin] });
        } catch {}
      }
      if (!permitted) return;
      autoDetectSigRef.current[editingProfile.id] = sig;
      void runDiscover(editingProfile, { requestPerm: false });
    }, 650);

    return () => clearTimeout(timer);
  }, [editingProfile?.id, editingProfile?.base, editingProfile?.apiKey]);

  if (!settings) {
    return <div class="p-8 text-sm text-slate-500">Loading…</div>;
  }

  const resolvedUi = resolveUiLang(settings.uiLang);
  const mac = isMacOS();
  const composeKeyLabel = formatShortcut(settings.shortcuts.openCompose, mac) || (mac ? '⌥E' : 'Alt+E');

  function addProfile(provider: ProviderId = 'openai') {
    if (!settings) return;
    const preset = PROVIDERS[provider];
    const created = normalizeProfile(
      {
        id: `prof_${Date.now()}`,
        label: `${preset.name} #${settings.profiles.length + 1}`,
        provider,
        apiType: preset.apiType,
        base: preset.base,
        model: preset.model,
        apiKey: '',
      },
      settings.profiles.length,
    );
    void commit({ ...settings, profiles: [...settings.profiles, created] });
    setEditingId(created.id);
  }

  function removeProfile(id: string) {
    if (!settings || settings.profiles.length <= 1) return;
    const profiles = settings.profiles.filter((p) => p.id !== id);
    const activeProfileId = settings.activeProfileId === id ? profiles[0].id : settings.activeProfileId;
    void commit({ ...settings, profiles, activeProfileId });
    if (editingId === id) setEditingId(profiles[0].id);
  }

  async function testProfile(p: ModelProfile) {
    setPingingId(p.id);
    setPingResult((prev) => ({ ...prev, [p.id]: { ok: true, msg: t('testing') } }));
    try {
      if (p.base) {
        const origin = new URL(p.base).origin + '/*';
        await chrome.permissions.request({ origins: [origin] }).catch(() => {});
      }
      const res = await chrome.runtime.sendMessage({ type: 'pingProfile', profile: p });
      if (res?.ok) {
        setPingResult((prev) => ({
          ...prev,
          [p.id]: { ok: true, msg: `OK (${res.ms}ms) · ${res.sample}` },
        }));
      } else {
        setPingResult((prev) => ({
          ...prev,
          [p.id]: { ok: false, msg: res?.error || 'Connection failed' },
        }));
      }
    } catch (err) {
      setPingResult((prev) => ({
        ...prev,
        [p.id]: { ok: false, msg: String((err as Error)?.message || err) },
      }));
    } finally {
      setPingingId('');
    }
  }

  const tabs: Array<{ key: TabKey; label: string; desc: string }> = [
    { key: 'models', label: t('tabModels'), desc: t('tabModelsDesc') },
    { key: 'x', label: t('tabCompose'), desc: t('tabComposeDesc') },
    { key: 'web', label: t('tabWeb'), desc: t('tabWebDesc') },
    { key: 'media', label: t('tabMedia'), desc: t('tabMediaDesc') },
  ];

  const scenes: Array<{ key: SceneKey; label: string; hint: string }> = [
    { key: 'web', label: t('sceneWeb'), hint: t('sceneWebHint') },
    { key: 'video', label: t('sceneVideo'), hint: t('sceneVideoHint') },
    { key: 'pdf', label: t('scenePdf'), hint: t('scenePdfHint') },
    { key: 'xCompose', label: t('sceneCompose'), hint: t('sceneComposeHint') },
  ];

  const shortcutRows: Array<{ slot: ShortcutSlot; label: string; def: ShortcutBinding | null }> = [
    { slot: 'toggleWeb', label: t('shortcutToggleWeb'), def: DEFAULT_SHORTCUTS.toggleWeb },
    { slot: 'openCompose', label: t('shortcutOpenCompose'), def: DEFAULT_SHORTCUTS.openCompose },
  ];

  return (
    <div class="min-h-screen bg-slate-50">
      <div class="max-w-5xl mx-auto px-6 py-8">
        {/* Header */}
        <div class="flex items-center justify-between gap-4 mb-6 flex-wrap">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-sm">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
                <rect x="4" y="6.5" width="13" height="3.2" rx="1.6" fill="currentColor" />
                <rect x="7" y="14.3" width="13" height="3.2" rx="1.6" fill="currentColor" opacity="0.78" />
              </svg>
            </div>
            <div>
              <h1 class="text-xl font-bold text-slate-900">{t('optionsTitle')}</h1>
              <p class="text-xs text-slate-500">{t('optionsSub')}</p>
            </div>
          </div>

          <div class="flex items-center gap-2.5">
            {savedToast && (
              <span class="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                ✓ {savedToast}
              </span>
            )}
            <label class="flex items-center gap-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-xl px-2.5 py-1.5">
              <span>{t('uiLangLabel')}</span>
              <select
                value={settings.uiLang}
                class="text-xs font-medium text-slate-800 bg-transparent focus:outline-none cursor-pointer"
                onChange={(e) =>
                  void commit({ ...settings, uiLang: (e.target as HTMLSelectElement).value as UiLang })
                }
              >
                {UI_LANG_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              class="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 text-xs font-semibold text-slate-700 cursor-pointer"
              onClick={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer' })}
            >
              {t('openPdfBtn')}
            </button>
          </div>
        </div>

        <div class="grid grid-cols-12 gap-6">
          {/* Sidebar */}
          <aside class="col-span-3 space-y-1.5">
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                class={`w-full text-left px-3.5 py-3 rounded-xl transition cursor-pointer ${
                  tab === item.key
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-200/80 hover:border-indigo-300'
                }`}
              >
                <div class="text-sm font-semibold">{item.label}</div>
                <div class={`text-[11px] mt-0.5 ${tab === item.key ? 'text-indigo-100' : 'text-slate-400'}`}>
                  {item.desc}
                </div>
              </button>
            ))}
          </aside>

          {/* Main Content */}
          <main class="col-span-9 space-y-6">
            {tab === 'models' && (
              <>
                <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div class="flex items-center justify-between">
                    <div>
                      <h2 class="text-base font-bold text-slate-900">{t('modelsHeading')}</h2>
                      <p class="text-xs text-slate-500">{t('modelsSub')}</p>
                    </div>
                    <button
                      type="button"
                      class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                      onClick={() => addProfile('openai')}
                    >
                      {t('addProfile')}
                    </button>
                  </div>

                  <div class="grid grid-cols-12 gap-4">
                    {/* Profile list */}
                    <div class="col-span-4 space-y-2">
                      {settings.profiles.map((p) => {
                        const ready = isProfileReady(p);
                        const isSelected = editingProfile?.id === p.id;
                        return (
                          <div
                            key={p.id}
                            onClick={() => setEditingId(p.id)}
                            class={`p-3 rounded-xl border cursor-pointer transition ${
                              isSelected
                                ? 'border-indigo-500 bg-indigo-50/50'
                                : 'border-slate-200 bg-slate-50/60 hover:border-slate-300'
                            }`}
                          >
                            <div class="flex items-center justify-between gap-1">
                              <span class="text-xs font-bold text-slate-800 truncate">
                                {localizeProfileLabel(p, settings.uiLang)}
                              </span>
                              <span
                                class={`w-2 h-2 rounded-full shrink-0 ${ready ? 'bg-emerald-500' : 'bg-amber-400'}`}
                              />
                            </div>
                            <div class="text-[11px] text-slate-500 truncate mt-1">{p.model || '—'}</div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Profile editor */}
                    {editingProfile && (
                      <div class="col-span-8 rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                        {/* Step 1: Provider Preset & Profile Name */}
                        <div class="grid grid-cols-2 gap-3 items-end">
                          <label class="block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">{t('providerPreset')}</span>
                            <select
                              value={editingProfile.provider}
                              class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-white"
                              onChange={(e) => {
                                const provider = (e.target as HTMLSelectElement).value as ProviderId;
                                const preset = PROVIDERS[provider];
                                const base = preset.base || editingProfile.base;
                                setShowProtoOverride(false);
                                setDetectedModels(previous => ({ ...previous, [editingProfile.id]: [] }));
                                updateProfile(editingProfile.id, {
                                  provider,
                                  apiType: preset.apiType,
                                  base,
                                  apiKey: sameEndpointOrigin(base, editingProfile.base) ? editingProfile.apiKey : '',
                                  label: provider === 'rootflowai' ? `${preset.name} · ${preset.model}` : editingProfile.label,
                                  model: preset.model || editingProfile.model,
                                });
                              }}
                            >
                              {(Object.keys(PROVIDERS) as ProviderId[]).map((k) => (
                                <option key={k} value={k}>
                                  {localizeProviderName(k, PROVIDERS[k].name, settings.uiLang)}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label class="block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">{t('profileName')}</span>
                            <input
                              type="text"
                              value={localizeProfileLabel(editingProfile, settings.uiLang)}
                              class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-white"
                              onInput={(e) =>
                                updateProfile(editingProfile.id, { label: (e.target as HTMLInputElement).value })
                              }
                            />
                          </label>
                        </div>

                        {/* Step 2: Base URL */}
                        <label class="block space-y-1">
                          <span class="text-xs font-semibold text-slate-700">{t('baseUrl')}</span>
                          <input
                            type="url"
                            value={editingProfile.base}
                            placeholder="https://api.openai.com/v1 or https://generativelanguage.googleapis.com"
                            class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                            onInput={(e) => {
                              const nextBase = (e.target as HTMLInputElement).value;
                              const apiKey = sameEndpointOrigin(nextBase, editingProfile.base) ? editingProfile.apiKey : '';
                              updateProfile(editingProfile.id, {
                                base: nextBase,
                                apiKey,
                                apiType: inferApiType(nextBase, apiKey),
                              });
                            }}
                          />
                        </label>

                        {/* Step 3: API Key + Auto Detect & Fetch Models */}
                        <div class="space-y-1">
                          <span class="text-xs font-semibold text-slate-700">
                            {t('apiKeyLabel')}{' '}
                            <span class="font-normal text-slate-400">{t('apiKeyLocalHint')}</span>
                          </span>
                          <div class="flex items-center gap-2">
                            <input
                              type="password"
                              value={editingProfile.apiKey}
                              placeholder="sk-... / AIza..."
                              class="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                              onInput={(e) => {
                                const nextKey = (e.target as HTMLInputElement).value;
                                updateProfile(editingProfile.id, {
                                  apiKey: nextKey,
                                  apiType: inferApiType(editingProfile.base, nextKey),
                                });
                              }}
                            />
                            <button
                              type="button"
                              disabled={detectingId === editingProfile.id || !editingProfile.base.trim()}
                              onClick={() => void runDiscover(editingProfile, { requestPerm: true })}
                              class="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-45 cursor-pointer shrink-0"
                            >
                              {detectingId === editingProfile.id ? t('detectingModels') : `✦ ${t('detectModelsBtn')}`}
                            </button>
                          </div>
                        </div>

                        {/* Auto-Detected Protocol Strip (collapsible manual override) */}
                        <div class="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-200/80">
                          <div class="flex items-center gap-2 min-w-0">
                            <span class="font-semibold text-indigo-700 shrink-0">
                              {t('protocolBadge', { proto: protocolLabel(editingProfile.apiType) })}
                            </span>
                            {detectStatus[editingProfile.id] && (
                              <span
                                class={`truncate ${
                                  detectStatus[editingProfile.id].ok ? 'text-emerald-600' : 'text-red-600'
                                }`}
                                title={detectStatus[editingProfile.id].msg}
                              >
                                · {detectStatus[editingProfile.id].msg}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            class="text-slate-500 hover:text-indigo-600 underline shrink-0 cursor-pointer"
                            onClick={() => setShowProtoOverride((v) => !v)}
                          >
                            {showProtoOverride ? t('hideProtocol') : t('changeProtocol')}
                          </button>
                        </div>

                        {showProtoOverride && (
                          <label class="block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">{t('protocolFormat')}</span>
                            <select
                              value={editingProfile.apiType}
                              class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white"
                              onChange={(e) =>
                                updateProfile(editingProfile.id, {
                                  apiType: (e.target as HTMLSelectElement).value as ApiType,
                                })
                              }
                            >
                              <option value="gemini">{t('protocolGemini')}</option>
                              <option value="anthropic">{t('protocolAnthropic')}</option>
                              <option value="openai">{t('protocolOpenAI')}</option>
                            </select>
                          </label>
                        )}

                        {/* Step 4: Model ID Combobox (Dropdown + Search + Free-Text Manual Input) */}
                        <div class="space-y-1">
                          <span class="text-xs font-semibold text-slate-700">{t('modelId')}</span>
                          <ModelCombobox
                            value={editingProfile.model}
                            detectedModels={detectedModels[editingProfile.id] || []}
                            recommendedModels={PROVIDERS[editingProfile.provider]?.recommendedModels || []}
                            placeholder={t('modelSearchPlaceholder')}
                            detectedGroupLabel={(n) => t('modelGroupDetected', { n })}
                            recommendedGroupLabel={t('modelGroupRecommended')}
                            useCustomLabel={(id) => t('modelUseCustom', { id })}
                            onChange={(model) => updateProfile(editingProfile.id, { model })}
                          />
                        </div>

                        <div class="flex items-center justify-between pt-2">
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={pingingId === editingProfile.id}
                              class="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                              onClick={() => void testProfile(editingProfile)}
                            >
                              {pingingId === editingProfile.id ? t('testing') : t('testConn')}
                            </button>
                            <button
                              type="button"
                              class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:border-indigo-400 cursor-pointer"
                              onClick={() => void commit({ ...settings, activeProfileId: editingProfile.id })}
                            >
                              {settings.activeProfileId === editingProfile.id ? t('isDefault') : t('setAsDefault')}
                            </button>
                          </div>

                          {settings.profiles.length > 1 && (
                            <button
                              type="button"
                              class="text-xs text-red-600 hover:underline cursor-pointer"
                              onClick={() => removeProfile(editingProfile.id)}
                            >
                              {t('deleteProfile')}
                            </button>
                          )}
                        </div>

                        {pingResult[editingProfile.id] && (
                          <div
                            class={`text-xs px-3 py-2 rounded-lg ${
                              pingResult[editingProfile.id].ok
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}
                          >
                            {pingResult[editingProfile.id].msg}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </section>

                {/* Per-scene model routing */}
                <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div>
                    <h2 class="text-base font-bold text-slate-900">{t('routingHeading')}</h2>
                    <p class="text-xs text-slate-500">{t('routingSub')}</p>
                  </div>

                  <div class="grid grid-cols-2 gap-3">
                    {scenes.map((sc) => {
                      const readyProfiles = settings.profiles.filter(isProfileReady);
                      const routeVal = readyProfiles.some((p) => p.id === settings.routing[sc.key])
                        ? settings.routing[sc.key]
                        : '';
                      return (
                        <div key={sc.key} class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                          <div>
                            <div class="text-xs font-bold text-slate-800">{sc.label}</div>
                            <div class="text-[11px] text-slate-500">{sc.hint}</div>
                          </div>
                          <select
                            class="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
                            value={routeVal}
                            onChange={(e) => {
                              const val = (e.target as HTMLSelectElement).value;
                              void commit({ ...settings, routing: { ...settings.routing, [sc.key]: val } });
                            }}
                          >
                            <option value="">{t('followDefault')}</option>
                            {readyProfiles.map((p) => (
                              <option key={p.id} value={p.id}>
                                {localizeProfileLabel(p, settings.uiLang)}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {tab === 'web' && (
              <>
                {/* Custom Keyboard Shortcuts Section */}
                <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
                  <div>
                    <h2 class="text-base font-bold text-slate-900">{t('shortcutsHeading')}</h2>
                    <p class="text-xs text-slate-500">
                      {t('shortcutsSub', { mod: mac ? '⌥ / ⌃ / ⌘' : 'Alt / Ctrl' })}
                    </p>
                  </div>

                  <div class="space-y-2.5">
                    {shortcutRows.map(({ slot, label, def }) => {
                      const current = settings.shortcuts[slot];
                      const isRecording = recordingSlot === slot;
                      const formatted = formatShortcut(current, mac);
                      return (
                        <div
                          key={slot}
                          class="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/60"
                        >
                          <div class="text-sm font-medium text-slate-800">{label}</div>
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setRecordingSlot(isRecording ? null : slot)}
                              class={`min-w-[140px] px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition cursor-pointer ${
                                isRecording
                                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700 ring-2 ring-indigo-200'
                                  : 'border-slate-300 bg-white text-slate-800 hover:border-indigo-400'
                              }`}
                            >
                              {isRecording ? t('pressKeys') : formatted || t('unset')}
                            </button>
                            <button
                              type="button"
                              class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 hover:border-indigo-400 cursor-pointer"
                              onClick={() => {
                                setRecordingSlot(null);
                                void commit({
                                  ...settings,
                                  shortcuts: { ...settings.shortcuts, [slot]: def ? { ...def } : null },
                                });
                              }}
                            >
                              {t('reset')}
                            </button>
                            <button
                              type="button"
                              class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-500 hover:border-red-300 hover:text-red-600 cursor-pointer"
                              onClick={() => {
                                setRecordingSlot(null);
                                void commit({
                                  ...settings,
                                  shortcuts: { ...settings.shortcuts, [slot]: null },
                                });
                              }}
                            >
                              {t('clearShortcut')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p class="text-[11px] text-slate-400">{t('chromeShortcutsTip')}</p>
                </section>

                {/* Web Translation & Cache Section */}
                <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                  <h2 class="text-base font-bold text-slate-900">{t('webHeading')}</h2>

                  <div class="grid grid-cols-2 gap-4 items-end">
                    <label class="flex flex-col justify-end gap-1.5">
                      <span class="text-xs font-semibold text-slate-700">{t('defaultReadLang')}</span>
                      <select
                        value={settings.targetLang}
                        class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-slate-50"
                        onChange={(e) =>
                          void commit({ ...settings, targetLang: (e.target as HTMLSelectElement).value as TargetLang })
                        }
                      >
                        {SUPPORTED_LANGS.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.native} ({l.enName})
                          </option>
                        ))}
                      </select>
                    </label>

                    <label class="flex flex-col justify-end gap-1.5">
                      <span class="text-xs font-semibold text-slate-700">{t('displayMode')}</span>
                      <select
                        value={settings.web.displayMode}
                        class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-slate-50"
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            web: { ...settings.web, displayMode: (e.target as HTMLSelectElement).value as DisplayMode },
                          })
                        }
                      >
                        <option value="bilingual">{t('displayBilingual')}</option>
                        <option value="replace">{t('displayReplace')}</option>
                        <option value="replace-hover">{t('displayReplaceHover')}</option>
                        <option value="hover">{t('displayHover')}</option>
                      </select>
                    </label>

                    <label class="flex flex-col justify-end gap-1.5">
                      <span class="text-xs font-semibold text-slate-700">{t('transStyle')}</span>
                      <select
                        value={settings.web.style}
                        class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-slate-50"
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            web: { ...settings.web, style: (e.target as HTMLSelectElement).value as BilingualStyle },
                          })
                        }
                      >
                        <option value="minimal">{t('styleSoft')}</option>
                        <option value="border">{t('styleBorder')}</option>
                        <option value="dim">{t('styleMuted')}</option>
                        <option value="underline">{t('styleUnderline')}</option>
                      </select>
                    </label>

                    <label class="flex flex-col justify-end gap-1.5">
                      <span class="text-xs font-semibold text-slate-700">{t('translateScopeLabel')}</span>
                      <select
                        value={settings.web.scope}
                        class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-slate-50"
                        onChange={(e) =>
                          void commit({
                            ...settings,
                            web: { ...settings.web, scope: (e.target as HTMLSelectElement).value as TranslateScope },
                          })
                        }
                      >
                        <option value="smart">{t('scopeSmart')}</option>
                        <option value="content">{t('scopeContent')}</option>
                        <option value="full">{t('scopeFull')}</option>
                      </select>
                    </label>
                  </div>

                  <div class="space-y-3 pt-2 border-t border-slate-100">
                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('showFloatingBall')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.web.showFloatingBall}
                        onChange={() =>
                          void commit({
                            ...settings,
                            web: { ...settings.web, showFloatingBall: !settings.web.showFloatingBall },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableSelection')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.web.selectionTranslate}
                        onChange={() =>
                          void commit({
                            ...settings,
                            web: { ...settings.web, selectionTranslate: !settings.web.selectionTranslate },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXTweetTranslate')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.tweetTranslateButton}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              tweetTranslateButton: !settings.xComposer.tweetTranslateButton,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXMediaReorder')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.mediaReorder}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              mediaReorder: !settings.xComposer.mediaReorder,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXViralMonitor')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.viralMonitor}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              viralMonitor: !settings.xComposer.viralMonitor,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXTweetTools')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.tweetTools}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              tweetTools: !settings.xComposer.tweetTools,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXCleanLinks')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.cleanLinks}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              cleanLinks: !settings.xComposer.cleanLinks,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXImageLightbox')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.imageLightbox}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              imageLightbox: !settings.xComposer.imageLightbox,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableXVideoSubtitles')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.xComposer.xVideoSubtitles}
                        onChange={() =>
                          void commit({
                            ...settings,
                            xComposer: {
                              ...settings.xComposer,
                              xVideoSubtitles: !settings.xComposer.xVideoSubtitles,
                            },
                          })
                        }
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableGoogleFallback')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.fallbackToGoogle}
                        onChange={() => void commit({ ...settings, fallbackToGoogle: !settings.fallbackToGoogle })}
                      />
                    </label>

                    <label class="flex items-center justify-between text-sm cursor-pointer">
                      <span>{t('enableCache')}</span>
                      <input
                        type="checkbox"
                        class="accent-indigo-600 w-4 h-4"
                        checked={settings.cacheEnabled}
                        onChange={() => void commit({ ...settings, cacheEnabled: !settings.cacheEnabled })}
                      />
                    </label>
                  </div>

                  <label class="block space-y-1.5 pt-2 border-t border-slate-100">
                    <span class="text-xs font-semibold text-slate-700">{t('autoDomainsLabel')}</span>
                    <textarea
                      rows={4}
                      class="w-full text-xs font-mono p-3 rounded-xl border border-slate-200 bg-slate-50"
                      placeholder="news.ycombinator.com&#10;github.com"
                      value={settings.web.autoDomains.join('\n')}
                      onBlur={(e) => {
                        const list = (e.target as HTMLTextAreaElement).value
                          .split(/\r?\n/)
                          .map((s) => s.trim().toLowerCase())
                          .filter(Boolean);
                        void commit({ ...settings, web: { ...settings.web, autoDomains: [...new Set(list)] } });
                      }}
                    />
                  </label>

                  <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div class="text-xs text-slate-500">
                      {t('cacheStatsSummary', {
                        count: cacheStats.count,
                        hits: cacheStats.hits,
                        chars: cacheStats.savedChars.toLocaleString(),
                      })}
                    </div>
                    <div class="flex items-center gap-2">
                      <input
                        ref={importCacheRef}
                        type="file"
                        accept="application/json,.json"
                        class="hidden"
                        onChange={async (e) => {
                          const file = (e.target as HTMLInputElement).files?.[0];
                          (e.target as HTMLInputElement).value = '';
                          if (!file) return;
                          try {
                            const raw = JSON.parse(await file.text());
                            const entries = Array.isArray(raw) ? raw : Array.isArray(raw?.entries) ? raw.entries : null;
                            if (!entries) throw new Error('Invalid');
                            const res = await chrome.runtime.sendMessage({ type: 'importCache', entries });
                            setCacheStats({
                              count: Number(res?.count || 0),
                              hits: Number(res?.hits || 0),
                              savedChars: Number(res?.savedChars || 0),
                            });
                            setSavedToast(t('cacheImported', { n: Number(res?.imported || 0) }));
                            window.setTimeout(() => setSavedToast(''), 2200);
                          } catch {
                            setSavedToast(t('cacheImportFailed'));
                            window.setTimeout(() => setSavedToast(''), 2400);
                          }
                        }}
                      />
                      <button
                        type="button"
                        class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 cursor-pointer"
                        onClick={async () => {
                          const res = await chrome.runtime.sendMessage({ type: 'exportCache' });
                          const payload = JSON.stringify({ version: 2, exportedAt: Date.now(), entries: res?.entries || [] });
                          const blob = new Blob([payload], { type: 'application/json' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `paraline-cache-${new Date().toISOString().slice(0, 10)}.json`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        {t('exportCacheBtn')}
                      </button>
                      <button
                        type="button"
                        class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-indigo-300 hover:text-indigo-600 cursor-pointer"
                        onClick={() => importCacheRef.current?.click()}
                      >
                        {t('importCacheBtn')}
                      </button>
                      <button
                        type="button"
                        class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-red-300 hover:text-red-600 cursor-pointer"
                        onClick={async () => {
                          await chrome.runtime.sendMessage({ type: 'clearCache' });
                          setCacheStats({ count: 0, hits: 0, savedChars: 0 });
                          setSavedToast(t('cacheCleared'));
                          window.setTimeout(() => setSavedToast(''), 1800);
                        }}
                      >
                        {t('clearCacheBtn')}
                      </button>
                    </div>
                  </div>
                </section>
              </>
            )}

            {tab === 'media' && (
              <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <h2 class="text-base font-bold text-slate-900">{t('mediaHeading')}</h2>

                <div class="space-y-3">
                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('videoEnableLabel')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.video.enabled}
                      onChange={() =>
                        void commit({ ...settings, video: { ...settings.video, enabled: !settings.video.enabled } })
                      }
                    />
                  </label>

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('enableXVideoSubtitles')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.xComposer.xVideoSubtitles}
                      onChange={() =>
                        void commit({
                          ...settings,
                          xComposer: {
                            ...settings.xComposer,
                            xVideoSubtitles: !settings.xComposer.xVideoSubtitles,
                          },
                        })
                      }
                    />
                  </label>

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('videoBilingualLabel')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.video.bilingual}
                      onChange={() =>
                        void commit({
                          ...settings,
                          video: { ...settings.video, bilingual: !settings.video.bilingual },
                        })
                      }
                    />
                  </label>

                  <div class="grid grid-cols-2 gap-4 pt-2">
                    <label class="block space-y-1">
                      <span class="text-xs font-semibold text-slate-700">
                        {t('videoFontSize', { n: settings.video.fontSize })}
                      </span>
                      <input
                        type="range"
                        min={14}
                        max={32}
                        value={settings.video.fontSize}
                        class="w-full accent-indigo-600"
                        onInput={(e) =>
                          void commit({
                            ...settings,
                            video: { ...settings.video, fontSize: Number((e.target as HTMLInputElement).value) },
                          })
                        }
                      />
                    </label>

                    <label class="block space-y-1">
                      <span class="text-xs font-semibold text-slate-700">
                        {t('videoBottomOffset', { n: settings.video.bottomOffset })}
                      </span>
                      <input
                        type="range"
                        min={20}
                        max={140}
                        value={settings.video.bottomOffset}
                        class="w-full accent-indigo-600"
                        onInput={(e) =>
                          void commit({
                            ...settings,
                            video: { ...settings.video, bottomOffset: Number((e.target as HTMLInputElement).value) },
                          })
                        }
                      />
                    </label>
                  </div>
                </div>

                {/* X Video AI Audio Subtitle Engine (Tier 2: Gemini Native / Whisper API) */}
                {(() => {
                  const asr = settings.video.asr;
                  const readyGemini = settings.profiles.filter((p) => isProfileReady(p) && p.apiType === 'gemini');
                  const updateAsr = (patch: Partial<AppSettings['video']['asr']>) => {
                    setWhisperHostGranted(false);
                    void commit({
                      ...settings,
                      video: {
                        ...settings.video,
                        asr: { ...asr, ...patch },
                      },
                    });
                  };
                  return (
                    <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
                      <div>
                        <div class="text-sm font-bold text-slate-900">🎙 {t('videoAsrTitle')}</div>
                        <p class="text-xs text-slate-500 mt-0.5 leading-relaxed">{t('videoAsrDesc')}</p>
                      </div>

                      <label class="block space-y-1">
                        <span class="text-xs font-semibold text-slate-700">{t('videoAsrModeLabel')}</span>
                        <select
                          value={asr.mode}
                          class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-white"
                          onChange={(e) =>
                            updateAsr({ mode: (e.target as HTMLSelectElement).value as AsrEngineMode })
                          }
                        >
                          <option value="auto">{t('videoAsrModeAuto')}</option>
                          <option value="gemini">{t('videoAsrModeGemini')}</option>
                          <option value="whisper">{t('videoAsrModeWhisper')}</option>
                        </select>
                      </label>

                      {asr.mode !== 'whisper' && (
                        <div class="space-y-1">
                          <span class="text-xs font-semibold text-slate-700">{t('videoAsrGeminiProfile')}</span>
                          {readyGemini.length > 0 ? (
                            <select
                              value={readyGemini.some((p) => p.id === asr.geminiProfileId) ? asr.geminiProfileId : ''}
                              class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-white"
                              onChange={(e) =>
                                updateAsr({ geminiProfileId: (e.target as HTMLSelectElement).value })
                              }
                            >
                              <option value="">{t('videoAsrGeminiAuto')}</option>
                              {readyGemini.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {localizeProfileLabel(p, settings.uiLang)} ({p.model})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <div class="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                              {t('videoAsrNoGeminiHint')}
                            </div>
                          )}
                        </div>
                      )}

                      {asr.mode !== 'gemini' && (
                        <div class="space-y-2.5 pt-1 border-t border-slate-200/70">
                          <div class="space-y-1">
                            <span class="text-xs font-semibold text-slate-700">{t('videoAsrWhisperPreset')}</span>
                            <div class="flex flex-wrap gap-1.5">
                              {WHISPER_PRESETS.map((preset) => {
                                const active =
                                  normalizeWhisperUrl(asr.whisperBase) === normalizeWhisperUrl(preset.base);
                                return (
                                  <button
                                    key={preset.id}
                                    type="button"
                                    class={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                                      active
                                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                                        : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-300'
                                    }`}
                                    onClick={() =>
                                      updateAsr({ whisperBase: preset.base, whisperModel: preset.model })
                                    }
                                  >
                                    {preset.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div class="grid grid-cols-2 gap-3">
                            <label class="block space-y-1">
                              <span class="text-xs font-semibold text-slate-700">{t('videoAsrWhisperBase')}</span>
                              <input
                                type="url"
                                value={asr.whisperBase}
                                placeholder="https://api.groq.com/openai/v1/audio/transcriptions"
                                class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                                onInput={(e) =>
                                  updateAsr({ whisperBase: (e.target as HTMLInputElement).value })
                                }
                              />
                            </label>

                            <label class="block space-y-1">
                              <span class="text-xs font-semibold text-slate-700">{t('videoAsrWhisperModel')}</span>
                              <input
                                type="text"
                                value={asr.whisperModel}
                                placeholder="whisper-large-v3-turbo"
                                class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                                onInput={(e) =>
                                  updateAsr({ whisperModel: (e.target as HTMLInputElement).value })
                                }
                              />
                            </label>
                          </div>

                          <div class="space-y-1">
                            <span class="text-xs font-semibold text-slate-700">{t('videoAsrWhisperKey')}</span>
                            <div class="flex items-center gap-2">
                              <input
                                type="password"
                                value={asr.whisperApiKey}
                                placeholder="gsk_... / sk-..."
                                class="flex-1 text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                                onInput={(e) =>
                                  updateAsr({ whisperApiKey: (e.target as HTMLInputElement).value })
                                }
                              />
                              <button
                                type="button"
                                class="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:border-indigo-400 text-xs font-semibold text-slate-700 cursor-pointer shrink-0"
                                onClick={async () => {
                                  try {
                                    const origin = new URL(normalizeWhisperUrl(asr.whisperBase)).origin + '/*';
                                    const ok = await chrome.permissions.request({ origins: [origin] });
                                    setWhisperHostGranted(Boolean(ok));
                                  } catch {}
                                }}
                              >
                                {whisperHostGranted ? t('videoAsrHostGranted') : t('videoAsrGrantHost')}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                <div class="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 flex items-center justify-between gap-4">
                  <div>
                    <div class="text-sm font-bold text-indigo-950">{t('pdfCardTitle')}</div>
                    <div class="text-xs text-indigo-700 mt-0.5">{t('pdfCardDesc')}</div>
                  </div>
                  <button
                    type="button"
                    class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer shrink-0"
                    onClick={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer' })}
                  >
                    {t('openNow')}
                  </button>
                </div>
              </section>
            )}

            {tab === 'x' && (
              <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <div>
                  <h2 class="text-base font-bold text-slate-900">{t('composeHeading')}</h2>
                  <p class="text-xs text-slate-500 mt-0.5">{t('composeSub', { key: composeKeyLabel })}</p>
                </div>

                {/* Writing Output Language + Tone Note Language */}
                <div class="grid grid-cols-2 gap-4 items-end">
                  <label class="flex flex-col justify-end gap-1.5">
                    <span class="text-xs font-semibold text-slate-700 leading-snug">{t('defaultComposeLang')}</span>
                    <select
                      class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-slate-50"
                      value={settings.xComposer.composeTargetLang}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          xComposer: {
                            ...settings.xComposer,
                            composeTargetLang: (e.target as HTMLSelectElement).value as TargetLang,
                          },
                        })
                      }
                    >
                      {SUPPORTED_LANGS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.native} ({l.enName})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label class="flex flex-col justify-end gap-1.5">
                    <span class="text-xs font-semibold text-slate-700 leading-snug">{t('noteLangLabel')}</span>
                    <select
                      class="w-full h-9 text-xs px-3 rounded-lg border border-slate-200 bg-slate-50"
                      value={settings.xComposer.noteLang}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          xComposer: {
                            ...settings.xComposer,
                            noteLang: (e.target as HTMLSelectElement).value as TargetLang,
                          },
                        })
                      }
                    >
                      {SUPPORTED_LANGS.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.native} ({l.enName})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Interactive 5 Site Preset Cards (click any card to customize its 5 directions below) */}
                <div class="grid grid-cols-5 gap-2">
                  {(Object.keys(COMPOSE_PRESETS) as ComposePresetId[]).map((pid) => {
                    const p = COMPOSE_PRESETS[pid];
                    const active = editingPreset === pid;
                    const dirsForCard =
                      settings.xComposer.presetDirections?.[pid] ||
                      (pid === 'x' ? settings.xComposer.directions : p.directions);
                    return (
                      <button
                        key={pid}
                        type="button"
                        onClick={() => setEditingPreset(pid)}
                        class={`text-left rounded-xl border p-2.5 transition cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500'
                            : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300'
                        }`}
                      >
                        <div class={`text-xs font-bold ${active ? 'text-indigo-800' : 'text-slate-800'}`}>
                          {localizePresetLabel(pid, p.enLabel, settings.uiLang)}
                        </div>
                        <div class="text-[11px] text-slate-500 mt-1 leading-snug">
                          {dirsForCard.map((d) => localizeDirectionName(d, settings.uiLang)).join(' · ')}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div class="space-y-3 pb-4 border-b border-slate-100">
                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('enableUniversalCompose')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.web.universalCompose}
                      onChange={() =>
                        void commit({
                          ...settings,
                          web: { ...settings.web, universalCompose: !settings.web.universalCompose },
                        })
                      }
                    />
                  </label>

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('enableHintPill')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.web.universalComposeHint}
                      onChange={() =>
                        void commit({
                          ...settings,
                          web: { ...settings.web, universalComposeHint: !settings.web.universalComposeHint },
                        })
                      }
                    />
                  </label>

                  {settings.web.universalCompose && settings.web.universalComposeHint && (
                    <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                      <div class="flex flex-wrap items-center justify-between gap-2">
                        <span class="text-xs font-semibold text-slate-700">{t('composeScopeLabel')}</span>
                        <div class="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5">
                          {(
                            [
                              ['x-only', t('composeScopeXOnly')],
                              ['whitelist', t('composeScopeWhitelist')],
                              ['all', t('composeScopeAll')],
                            ] as Array<[ComposeSiteScope, string]>
                          ).map(([id, label]) => (
                            <button
                              key={id}
                              type="button"
                              class={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
                                settings.web.composeScope === id
                                  ? 'bg-indigo-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:bg-slate-100'
                              }`}
                              onClick={() =>
                                void commit({
                                  ...settings,
                                  web: { ...settings.web, composeScope: id },
                                })
                              }
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {settings.web.composeScope === 'whitelist' && (
                        <label class="block space-y-1">
                          <span class="text-[11px] font-medium text-slate-600">{t('composeWhitelistLabel')}</span>
                          <textarea
                            rows={4}
                            class="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-indigo-500"
                            placeholder="github.com&#10;reddit.com&#10;mail.google.com"
                            value={settings.web.composeWhitelist.join('\n')}
                            onBlur={(e) => {
                              const list = (e.target as HTMLTextAreaElement).value
                                .split(/\r?\n/)
                                .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
                                .filter(Boolean);
                              void commit({
                                ...settings,
                                web: { ...settings.web, composeWhitelist: [...new Set(list)] },
                              });
                            }}
                          />
                        </label>
                      )}

                      {settings.web.composeScope === 'all' && (
                        <label class="block space-y-1">
                          <span class="text-[11px] font-medium text-slate-600">{t('composeBlocklistLabel')}</span>
                          <textarea
                            rows={3}
                            class="w-full text-xs font-mono p-2.5 rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-indigo-500"
                            placeholder="localhost&#10;example.com"
                            value={settings.web.composeBlocklist.join('\n')}
                            onBlur={(e) => {
                              const list = (e.target as HTMLTextAreaElement).value
                                .split(/\r?\n/)
                                .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''))
                                .filter(Boolean);
                              void commit({
                                ...settings,
                                web: { ...settings.web, composeBlocklist: [...new Set(list)] },
                              });
                            }}
                          />
                        </label>
                      )}

                      <div class="text-[11px] text-slate-500">
                        {t('composeScopeManualTip', { key: composeKeyLabel })}
                      </div>
                    </div>
                  )}

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('enableXCompose')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.xComposer.enabled}
                      onChange={() =>
                        void commit({
                          ...settings,
                          xComposer: { ...settings.xComposer, enabled: !settings.xComposer.enabled },
                        })
                      }
                    />
                  </label>

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>{t('enableShowNotes')}</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.xComposer.showNotes}
                      onChange={() =>
                        void commit({
                          ...settings,
                          xComposer: { ...settings.xComposer, showNotes: !settings.xComposer.showNotes },
                        })
                      }
                    />
                  </label>

                </div>

                {/* Selected Preset 5 Directions Customizer */}
                {(() => {
                  const presetObj = COMPOSE_PRESETS[editingPreset];
                  const activeDirs =
                    settings.xComposer.presetDirections?.[editingPreset] ||
                    (editingPreset === 'x' ? settings.xComposer.directions : presetObj.directions);
                  const savePresetDirs = (nextDirs: typeof activeDirs) => {
                    const nextPresetMap = {
                      ...(settings.xComposer.presetDirections || {}),
                      [editingPreset]: nextDirs,
                    };
                    void commit({
                      ...settings,
                      xComposer: {
                        ...settings.xComposer,
                        directions: editingPreset === 'x' ? nextDirs : settings.xComposer.directions,
                        presetDirections: nextPresetMap,
                      },
                    });
                  };
                  return (
                    <div class="space-y-3">
                      <div class="flex items-center justify-between gap-2">
                        <div class="text-xs font-semibold text-slate-700">
                          {t('editingPresetTitle', {
                            scene: localizePresetLabel(editingPreset, presetObj.enLabel, settings.uiLang),
                          })}
                        </div>
                        <button
                          type="button"
                          class="text-xs text-indigo-600 hover:underline cursor-pointer shrink-0"
                          onClick={() => savePresetDirs(presetObj.directions.map((d) => ({ ...d })))}
                        >
                          {t('resetXDirs')}
                        </button>
                      </div>

                      {activeDirs.map((dir, idx) => (
                        <div
                          key={`${editingPreset}_${dir.id}_${resolvedUi}`}
                          class="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-2"
                        >
                          <div class="grid grid-cols-2 gap-2.5">
                            <label class="block space-y-1">
                              <span class="text-[11px] text-slate-400">{t('dirNameLabel')}</span>
                              <input
                                type="text"
                                value={localizeDirectionName(dir, settings.uiLang)}
                                class="w-full text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                                onBlur={(e) => {
                                  const nextName = (e.target as HTMLInputElement).value.trim();
                                  if (!nextName || nextName === localizeDirectionName(dir, settings.uiLang)) return;
                                  savePresetDirs(activeDirs.map((d, i) => (i === idx ? { ...d, name: nextName } : d)));
                                }}
                              />
                            </label>
                            <label class="block space-y-1">
                              <span class="text-[11px] text-slate-400">{t('dirTagLabel')}</span>
                              <input
                                type="text"
                                value={dir.enName}
                                class="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
                                onBlur={(e) => {
                                  const nextEn = (e.target as HTMLInputElement).value;
                                  savePresetDirs(activeDirs.map((d, i) => (i === idx ? { ...d, enName: nextEn } : d)));
                                }}
                              />
                            </label>
                          </div>
                          <textarea
                            rows={2}
                            value={dir.prompt}
                            class="w-full text-xs font-mono px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700"
                            onBlur={(e) => {
                              const nextPrompt = (e.target as HTMLTextAreaElement).value;
                              savePresetDirs(activeDirs.map((d, i) => (i === idx ? { ...d, prompt: nextPrompt } : d)));
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
