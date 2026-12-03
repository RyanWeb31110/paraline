import { useEffect, useState } from 'preact/hooks';
import { COMPOSE_PRESETS } from '@/core/compose-presets';
import { SUPPORTED_LANGS } from '@/core/languages';
import { DEFAULT_DIRECTIONS } from '@/core/prompts';
import { PROVIDERS, isProfileReady, normalizeProfile } from '@/core/providers';
import { loadSettings, saveSettings } from '@/core/storage';
import type {
  ApiType,
  AppSettings,
  BilingualStyle,
  ComposePresetId,
  DisplayMode,
  ModelProfile,
  ProviderId,
  SceneKey,
  TargetLang,
} from '@/core/types';

type TabKey = 'models' | 'web' | 'media' | 'x';

export function OptionsApp() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [tab, setTab] = useState<TabKey>('models');
  const [editingId, setEditingId] = useState<string>('');
  const [pingResult, setPingResult] = useState<Record<string, { ok: boolean; msg: string }>>({});
  const [pingingId, setPingingId] = useState('');
  const [cacheCount, setCacheCount] = useState<number>(0);
  const [savedToast, setSavedToast] = useState('');

  useEffect(() => {
    void loadSettings().then((s) => {
      setSettings(s);
      setEditingId(s.activeProfileId || s.profiles[0]?.id || '');
    });
    chrome.runtime
      .sendMessage({ type: 'cacheStats' })
      .then((r) => setCacheCount(r?.count || 0))
      .catch(() => {});
  }, []);

  async function commit(next: AppSettings, toast = '已保存') {
    const saved = await saveSettings(next);
    setSettings(saved);
    setSavedToast(toast);
    window.setTimeout(() => setSavedToast(''), 1800);
  }

  if (!settings) {
    return <div class="p-8 text-sm text-slate-500">正在加载设置…</div>;
  }

  const editingProfile = settings.profiles.find((p) => p.id === editingId) || settings.profiles[0];

  function updateProfile(id: string, patch: Partial<ModelProfile>) {
    if (!settings) return;
    const profiles = settings.profiles.map((p) => (p.id === id ? { ...p, ...patch } : p));
    void commit({ ...settings, profiles });
  }

  function addProfile(provider: ProviderId = 'custom') {
    if (!settings) return;
    const preset = PROVIDERS[provider];
    const created = normalizeProfile(
      {
        id: `prof_${Date.now()}`,
        label: `${preset.name} 新配置`,
        provider,
        apiType: preset.apiType,
        base: preset.base,
        model: preset.model,
        apiKey: '',
      },
      settings.profiles.length,
    );
    const next = { ...settings, profiles: [...settings.profiles, created] };
    void commit(next, '已新增配置');
    setEditingId(created.id);
  }

  function removeProfile(id: string) {
    if (!settings || settings.profiles.length <= 1) return;
    const profiles = settings.profiles.filter((p) => p.id !== id);
    const activeProfileId = settings.activeProfileId === id ? profiles[0].id : settings.activeProfileId;
    void commit({ ...settings, profiles, activeProfileId }, '已删除配置');
    if (editingId === id) setEditingId(profiles[0].id);
  }

  async function testProfile(p: ModelProfile) {
    setPingingId(p.id);
    setPingResult((prev) => ({ ...prev, [p.id]: { ok: true, msg: '正在测试连接…' } }));
    try {
      if (p.base) {
        const origin = new URL(p.base).origin + '/*';
        await chrome.permissions.request({ origins: [origin] }).catch(() => {});
      }
      const res = await chrome.runtime.sendMessage({ type: 'pingProfile', profile: p });
      if (res?.ok) {
        setPingResult((prev) => ({
          ...prev,
          [p.id]: { ok: true, msg: `连接成功 (${res.ms}ms) · 示例：${res.sample}` },
        }));
      } else {
        setPingResult((prev) => ({
          ...prev,
          [p.id]: { ok: false, msg: res?.error || '连接失败' },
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
    { key: 'models', label: 'BYOK 模型与路由', desc: '多套 Key 与分场景分配' },
    { key: 'x', label: '全语种 5 选写作', desc: '20 语种 · X/GitHub/社区/邮件' },
    { key: 'web', label: '网页翻译与缓存', desc: '20 语种阅读、样式与缓存' },
    { key: 'media', label: '视频字幕与 PDF', desc: 'YouTube / B站 / PDF 阅读' },
  ];

  const scenes: Array<{ key: SceneKey; label: string; hint: string }> = [
    { key: 'web', label: '网页双语翻译', hint: '推荐速度快、价格低的模型（Gemini Flash / DeepSeek）' },
    { key: 'video', label: '视频双语字幕', hint: '推荐低延迟流式模型' },
    { key: 'pdf', label: 'PDF 双语阅读', hint: '推荐长文本准确度高的模型' },
    { key: 'xCompose', label: '全语种 5 选写作', hint: '推荐多语种母语表达最地道的旗舰模型（Claude Sonnet / GPT-4o）' },
  ];

  return (
    <div class="min-h-screen bg-slate-50">
      <div class="max-w-5xl mx-auto px-6 py-8">
        {/* Header */}
        <div class="flex items-center justify-between mb-6">
          <div class="flex items-center gap-3">
            <div class="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-sm">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
                <rect x="4" y="6.5" width="13" height="3.2" rx="1.6" fill="currentColor" />
                <rect x="7" y="14.3" width="13" height="3.2" rx="1.6" fill="currentColor" opacity="0.78" />
              </svg>
            </div>
            <div>
              <h1 class="text-xl font-bold text-slate-900">Paraline 设置中心</h1>
              <p class="text-xs text-slate-500">100% 本地 BYOK · 你的 API Key 只存储在当前浏览器中</p>
            </div>
          </div>

          <div class="flex items-center gap-3">
            {savedToast && (
              <span class="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                ✓ {savedToast}
              </span>
            )}
            <button
              type="button"
              class="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 text-xs font-semibold text-slate-700 cursor-pointer"
              onClick={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer' })}
            >
              打开 PDF 双语阅读器 →
            </button>
          </div>
        </div>

        <div class="grid grid-cols-12 gap-6">
          {/* Sidebar */}
          <aside class="col-span-3 space-y-1.5">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                class={`w-full text-left px-3.5 py-3 rounded-xl transition cursor-pointer ${
                  tab === t.key
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-white text-slate-700 border border-slate-200/80 hover:border-indigo-300'
                }`}
              >
                <div class="text-sm font-semibold">{t.label}</div>
                <div class={`text-[11px] mt-0.5 ${tab === t.key ? 'text-indigo-100' : 'text-slate-400'}`}>
                  {t.desc}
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
                      <h2 class="text-base font-bold text-slate-900">BYOK 模型配置列表</h2>
                      <p class="text-xs text-slate-500">支持 Claude、OpenAI、Gemini、DeepSeek、OpenRouter 及本地 Ollama</p>
                    </div>
                    <button
                      type="button"
                      class="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                      onClick={() => addProfile('openai')}
                    >
                      + 新增配置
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
                              <span class="text-xs font-bold text-slate-800 truncate">{p.label}</span>
                              <span
                                class={`w-2 h-2 rounded-full shrink-0 ${ready ? 'bg-emerald-500' : 'bg-amber-400'}`}
                                title={ready ? '已就绪' : '未填 Key'}
                              />
                            </div>
                            <div class="text-[11px] text-slate-500 truncate mt-1">{p.model || '未填模型'}</div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Profile editor */}
                    {editingProfile && (
                      <div class="col-span-8 rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                        <div class="grid grid-cols-2 gap-3">
                          <label class="block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">配置名称</span>
                            <input
                              type="text"
                              value={editingProfile.label}
                              class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white"
                              onInput={(e) =>
                                updateProfile(editingProfile.id, { label: (e.target as HTMLInputElement).value })
                              }
                            />
                          </label>

                          <label class="block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">服务商预设</span>
                            <select
                              value={editingProfile.provider}
                              class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white"
                              onChange={(e) => {
                                const provider = (e.target as HTMLSelectElement).value as ProviderId;
                                const preset = PROVIDERS[provider];
                                updateProfile(editingProfile.id, {
                                  provider,
                                  apiType: preset.apiType,
                                  base: preset.base || editingProfile.base,
                                  model: preset.model || editingProfile.model,
                                });
                              }}
                            >
                              {(Object.keys(PROVIDERS) as ProviderId[]).map((k) => (
                                <option key={k} value={k}>
                                  {PROVIDERS[k].name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>

                        <div class="grid grid-cols-3 gap-3">
                          <label class="block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">协议格式</span>
                            <select
                              value={editingProfile.apiType}
                              class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white"
                              onChange={(e) =>
                                updateProfile(editingProfile.id, {
                                  apiType: (e.target as HTMLSelectElement).value as ApiType,
                                })
                              }
                            >
                              <option value="openai">OpenAI 兼容</option>
                              <option value="anthropic">Anthropic 原生</option>
                            </select>
                          </label>

                          <label class="col-span-2 block space-y-1">
                            <span class="text-xs font-semibold text-slate-700">模型 ID</span>
                            <input
                              type="text"
                              value={editingProfile.model}
                              placeholder="如 gemini-2.5-flash / claude-sonnet-4-6"
                              class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                              onInput={(e) =>
                                updateProfile(editingProfile.id, { model: (e.target as HTMLInputElement).value })
                              }
                            />
                          </label>
                        </div>

                        <label class="block space-y-1">
                          <span class="text-xs font-semibold text-slate-700">接口地址（Base URL）</span>
                          <input
                            type="url"
                            value={editingProfile.base}
                            placeholder="https://api.openai.com/v1 或 http://localhost:11434/v1"
                            class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                            onInput={(e) =>
                              updateProfile(editingProfile.id, { base: (e.target as HTMLInputElement).value })
                            }
                          />
                        </label>

                        <label class="block space-y-1">
                          <span class="text-xs font-semibold text-slate-700">
                            API Key <span class="font-normal text-slate-400">（本机 Ollama 可留空）</span>
                          </span>
                          <input
                            type="password"
                            value={editingProfile.apiKey}
                            placeholder="sk-..."
                            class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-white font-mono"
                            onInput={(e) =>
                              updateProfile(editingProfile.id, { apiKey: (e.target as HTMLInputElement).value })
                            }
                          />
                        </label>

                        <div class="flex items-center justify-between pt-2">
                          <div class="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={pingingId === editingProfile.id}
                              class="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                              onClick={() => void testProfile(editingProfile)}
                            >
                              {pingingId === editingProfile.id ? '测试中…' : '测试连接'}
                            </button>
                            <button
                              type="button"
                              class="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:border-indigo-400 cursor-pointer"
                              onClick={() => void commit({ ...settings, activeProfileId: editingProfile.id }, '已设为默认')}
                            >
                              {settings.activeProfileId === editingProfile.id ? '✓ 当前默认' : '设为默认模型'}
                            </button>
                          </div>

                          {settings.profiles.length > 1 && (
                            <button
                              type="button"
                              class="text-xs text-red-600 hover:underline cursor-pointer"
                              onClick={() => removeProfile(editingProfile.id)}
                            >
                              删除配置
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
                    <h2 class="text-base font-bold text-slate-900">分场景模型路由</h2>
                    <p class="text-xs text-slate-500">
                      网页/字幕可以用便宜高速的 Flash 模型，写推文 5 选可以单独指定 Claude Sonnet / GPT-4o
                    </p>
                  </div>

                  <div class="grid grid-cols-2 gap-3">
                    {scenes.map((sc) => (
                      <div key={sc.key} class="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
                        <div>
                          <div class="text-xs font-bold text-slate-800">{sc.label}</div>
                          <div class="text-[11px] text-slate-500">{sc.hint}</div>
                        </div>
                        <select
                          class="w-full text-xs px-2.5 py-2 rounded-lg border border-slate-200 bg-white"
                          value={settings.routing[sc.key]}
                          onChange={(e) => {
                            const val = (e.target as HTMLSelectElement).value;
                            void commit({ ...settings, routing: { ...settings.routing, [sc.key]: val } });
                          }}
                        >
                          <option value="">跟随默认模型</option>
                          {settings.profiles.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            {tab === 'web' && (
              <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <h2 class="text-base font-bold text-slate-900">网页翻译与本地缓存</h2>

                <div class="grid grid-cols-3 gap-4">
                  <label class="block space-y-1">
                    <span class="text-xs font-semibold text-slate-700">默认目标语言</span>
                    <select
                      value={settings.targetLang}
                      class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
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

                  <label class="block space-y-1">
                    <span class="text-xs font-semibold text-slate-700">显示模式</span>
                    <select
                      value={settings.web.displayMode}
                      class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          web: { ...settings.web, displayMode: (e.target as HTMLSelectElement).value as DisplayMode },
                        })
                      }
                    >
                      <option value="bilingual">双语对照</option>
                      <option value="replace">仅显示译文</option>
                    </select>
                  </label>

                  <label class="block space-y-1">
                    <span class="text-xs font-semibold text-slate-700">译文视觉样式</span>
                    <select
                      value={settings.web.style}
                      class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          web: { ...settings.web, style: (e.target as HTMLSelectElement).value as BilingualStyle },
                        })
                      }
                    >
                      <option value="soft">柔和高亮卡片</option>
                      <option value="border">左侧引用竖线</option>
                      <option value="underline">虚线下划线</option>
                      <option value="muted">极简柔和</option>
                    </select>
                  </label>
                </div>

                <div class="space-y-3 pt-2 border-t border-slate-100">
                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>网页右侧显示悬浮快捷球</span>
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
                    <span>开启划词翻译气泡</span>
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
                    <span>未填 API Key 或调用失败时，自动用免费 Google 翻译兜底</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.fallbackToGoogle}
                      onChange={() => void commit({ ...settings, fallbackToGoogle: !settings.fallbackToGoogle })}
                    />
                  </label>

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>启用 IndexedDB 本地翻译缓存（滚屏/刷新不重复耗 Token）</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.cacheEnabled}
                      onChange={() => void commit({ ...settings, cacheEnabled: !settings.cacheEnabled })}
                    />
                  </label>
                </div>

                <label class="block space-y-1.5 pt-2 border-t border-slate-100">
                  <span class="text-xs font-semibold text-slate-700">自动翻译域名列表（每行一个域名）</span>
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

                <div class="flex items-center justify-between pt-3 border-t border-slate-100">
                  <div class="text-xs text-slate-500">当前已缓存 {cacheCount} 条译文片段</div>
                  <button
                    type="button"
                    class="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-red-300 hover:text-red-600 cursor-pointer"
                    onClick={async () => {
                      await chrome.runtime.sendMessage({ type: 'clearCache' });
                      setCacheCount(0);
                      setSavedToast('缓存已清空');
                      window.setTimeout(() => setSavedToast(''), 1800);
                    }}
                  >
                    清空本地缓存
                  </button>
                </div>
              </section>
            )}

            {tab === 'media' && (
              <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <h2 class="text-base font-bold text-slate-900">视频双语字幕与 PDF 阅读</h2>

                <div class="space-y-3">
                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>在 YouTube / B站 自动启用 Paraline 双语字幕</span>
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
                    <span>字幕同时显示原文与译文（双语模式）</span>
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
                      <span class="text-xs font-semibold text-slate-700">字幕字号：{settings.video.fontSize}px</span>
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
                        距底部高度：{settings.video.bottomOffset}px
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

                <div class="rounded-xl border border-indigo-100 bg-indigo-50/50 p-4 flex items-center justify-between">
                  <div>
                    <div class="text-sm font-bold text-indigo-950">PDF.js 双语对照阅读器</div>
                    <div class="text-xs text-indigo-700 mt-0.5">
                      支持拖拽本地 PDF 或加载在线 PDF 链接，左侧原版渲染，右侧流式 BYOK 译文 + Markdown 导出。
                    </div>
                  </div>
                  <button
                    type="button"
                    class="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer shrink-0"
                    onClick={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer' })}
                  >
                    立即打开
                  </button>
                </div>
              </section>
            )}

            {tab === 'x' && (
              <section class="bg-white rounded-2xl border border-slate-200 p-5 space-y-5">
                <div class="flex items-center justify-between">
                  <div>
                    <h2 class="text-base font-bold text-slate-900">全语种 5 选写作 · 场景自适应多语言输出</h2>
                    <p class="text-xs text-slate-500">
                      支持 20 种全球主流语言互写：任意语言输入草稿，在 X、GitHub、Reddit、HN、Gmail 或任意网页按 Alt+E 生成 5 种目标语种母语表达
                    </p>
                  </div>
                  <button
                    type="button"
                    class="text-xs text-indigo-600 hover:underline cursor-pointer"
                    onClick={() =>
                      void commit(
                        {
                          ...settings,
                          xComposer: {
                            ...settings.xComposer,
                            directions: DEFAULT_DIRECTIONS.map((d) => ({ ...d })),
                          },
                        },
                        '已恢复 X 默认 5 方向',
                      )
                    }
                  >
                    恢复 X 默认 5 方向
                  </button>
                </div>

                {/* Writing Output Language + Tone Note Language */}
                <div class="grid grid-cols-2 gap-4">
                  <label class="block space-y-1">
                    <span class="text-xs font-semibold text-slate-700">默认写作输出语种（面板内也可随时切换）</span>
                    <select
                      class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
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

                  <label class="block space-y-1">
                    <span class="text-xs font-semibold text-slate-700">语气说明（NOTE）使用语言</span>
                    <select
                      class="w-full text-xs px-3 py-2 rounded-lg border border-slate-200 bg-slate-50"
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

                {/* Built-in 5 Site Presets Overview */}
                <div class="grid grid-cols-5 gap-2">
                  {(Object.keys(COMPOSE_PRESETS) as ComposePresetId[]).map((pid) => {
                    const p = COMPOSE_PRESETS[pid];
                    return (
                      <div key={pid} class="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                        <div class="text-xs font-bold text-slate-800">{p.label}</div>
                        <div class="text-[11px] text-slate-500 mt-1 leading-snug">
                          {p.directions.map((d) => d.name).join(' · ')}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div class="space-y-3 pb-4 border-b border-slate-100">
                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>启用全网任意输入框「英译 5 选」（GitHub / Reddit / HN / Gmail / LinkedIn · Alt+E）</span>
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
                    <span>在输入框键入非目标语种文字时，右上角自动浮现「✦ 5选写作」小气泡</span>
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

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>启用 X (Twitter) 专属深度集成（工具栏按钮 + Draft.js 无损回填）</span>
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
                    <span>点击发送 / Cmd+Enter 时，检测到非目标语种草稿自动弹出 5 选面板</span>
                    <input
                      type="checkbox"
                      class="accent-indigo-600 w-4 h-4"
                      checked={settings.xComposer.interceptSend}
                      onChange={() =>
                        void commit({
                          ...settings,
                          xComposer: { ...settings.xComposer, interceptSend: !settings.xComposer.interceptSend },
                        })
                      }
                    />
                  </label>

                  <label class="flex items-center justify-between text-sm cursor-pointer">
                    <span>每条候选结果下方显示语气说明（NOTE）</span>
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

                  <div class="flex items-center justify-between text-sm">
                    <span>回复他人推文时的语言规则</span>
                    <select
                      class="text-xs px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50"
                      value={settings.xComposer.replyLang}
                      onChange={(e) =>
                        void commit({
                          ...settings,
                          xComposer: {
                            ...settings.xComposer,
                            replyLang: (e.target as HTMLSelectElement).value as 'follow' | 'always-target',
                          },
                        })
                      }
                    >
                      <option value="follow">跟随对方（与对方同语种时直接原样发送）</option>
                      <option value="always-target">一律弹出 5 选写作面板</option>
                    </select>
                  </div>
                </div>

                {/* 5 Directions Customizer */}
                <div class="space-y-3">
                  {settings.xComposer.directions.map((dir, idx) => (
                    <div key={dir.id} class="rounded-xl border border-slate-200 p-3.5 bg-slate-50/60 space-y-2">
                      <div class="grid grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={dir.name}
                          class="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
                          onBlur={(e) => {
                            const dirs = settings.xComposer.directions.map((d, i) =>
                              i === idx ? { ...d, name: (e.target as HTMLInputElement).value } : d,
                            );
                            void commit({ ...settings, xComposer: { ...settings.xComposer, directions: dirs } });
                          }}
                        />
                        <input
                          type="text"
                          value={dir.enName}
                          class="text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600"
                          onBlur={(e) => {
                            const dirs = settings.xComposer.directions.map((d, i) =>
                              i === idx ? { ...d, enName: (e.target as HTMLInputElement).value } : d,
                            );
                            void commit({ ...settings, xComposer: { ...settings.xComposer, directions: dirs } });
                          }}
                        />
                      </div>
                      <textarea
                        rows={2}
                        value={dir.prompt}
                        class="w-full text-xs font-mono px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700"
                        onBlur={(e) => {
                          const dirs = settings.xComposer.directions.map((d, i) =>
                            i === idx ? { ...d, prompt: (e.target as HTMLTextAreaElement).value } : d,
                          );
                          void commit({ ...settings, xComposer: { ...settings.xComposer, directions: dirs } });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </section>
            )}
          </main>
        </div>
      </div>
    </div>
  );
}
