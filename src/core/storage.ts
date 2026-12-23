import { COMPOSE_PRESETS } from './compose-presets';
import type { UiLang } from './i18n';
import { isSupportedLang } from './languages';
import { DEFAULT_DIRECTIONS, normalizeDirections } from './prompts';
import { createDefaultProfiles, normalizeProfile, resolveProfile } from './providers';
import { DEFAULT_SHORTCUTS, normalizeShortcutBinding } from './shortcuts';
import type {
  AppSettings,
  BilingualStyle,
  ComposeDirection,
  ComposePresetId,
  ComposeSiteScope,
  DisplayMode,
  ModelProfile,
  SceneKey,
  SiteWebPref,
  TranslateScope,
  WebSettings,
} from './types';

const STORAGE_KEY = 'paraline_settings_v1';
const VALID_UI_LANGS = new Set<UiLang>(['auto', 'zh-CN', 'zh-TW', 'en', 'ja', 'ko']);
const VALID_MODES = new Set<DisplayMode>(['bilingual', 'replace', 'replace-hover', 'hover']);
const VALID_STYLES = new Set<BilingualStyle>(['minimal', 'border', 'dim', 'underline']);
const VALID_SCOPES = new Set<TranslateScope>(['smart', 'content', 'full']);
const VALID_COMPOSE_SCOPES = new Set<ComposeSiteScope>(['x-only', 'whitelist', 'all']);

export const DEFAULT_COMPOSE_WHITELIST: string[] = [
  'x.com',
  'twitter.com',
  'github.com',
  'reddit.com',
  'news.ycombinator.com',
  'producthunt.com',
  'mail.google.com',
  'outlook.live.com',
  'linkedin.com',
];

export function matchesDomainList(hostname: string, domains: string[]): boolean {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host || !Array.isArray(domains) || domains.length === 0) return false;
  return domains.some((raw) => {
    const d = String(raw || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!d) return false;
    return host === d || host.endsWith('.' + d);
  });
}

export function isHostAllowedForComposeHint(
  hostname: string,
  web: Pick<WebSettings, 'universalCompose' | 'universalComposeHint' | 'composeScope' | 'composeWhitelist' | 'composeBlocklist'>,
): boolean {
  if (!web.universalCompose || !web.universalComposeHint) return false;
  if (web.composeScope === 'x-only') return false;
  if (matchesDomainList(hostname, web.composeBlocklist)) return false;
  if (web.composeScope === 'whitelist') {
    return matchesDomainList(hostname, web.composeWhitelist);
  }
  return true;
}

export function normalizeDisplayMode(raw: unknown, fallback: DisplayMode = 'bilingual'): DisplayMode {
  return typeof raw === 'string' && VALID_MODES.has(raw as DisplayMode) ? (raw as DisplayMode) : fallback;
}

export function normalizeBilingualStyle(raw: unknown, fallback: BilingualStyle = 'minimal'): BilingualStyle {
  if (raw === 'soft') return 'minimal';
  if (raw === 'muted') return 'dim';
  return typeof raw === 'string' && VALID_STYLES.has(raw as BilingualStyle) ? (raw as BilingualStyle) : fallback;
}

export function normalizeTranslateScope(raw: unknown, fallback: TranslateScope = 'smart'): TranslateScope {
  return typeof raw === 'string' && VALID_SCOPES.has(raw as TranslateScope) ? (raw as TranslateScope) : fallback;
}

export function getDefaultSettings(): AppSettings {
  const profiles = createDefaultProfiles();
  return {
    uiLang: 'auto',
    targetLang: 'zh-CN',
    fallbackToGoogle: true,
    cacheEnabled: true,
    shortcuts: {
      toggleWeb: { ...DEFAULT_SHORTCUTS.toggleWeb! },
      openCompose: { ...DEFAULT_SHORTCUTS.openCompose! },
    },
    profiles,
    activeProfileId: profiles[0].id,
    routing: {
      web: '',
      video: '',
      pdf: '',
      xCompose: profiles[1]?.id || '',
    },
    web: {
      displayMode: 'bilingual',
      style: 'minimal',
      scope: 'smart',
      showFloatingBall: true,
      selectionTranslate: true,
      universalCompose: true,
      universalComposeHint: true,
      composeScope: 'whitelist',
      composeWhitelist: [...DEFAULT_COMPOSE_WHITELIST],
      composeBlocklist: [],
      autoDomains: [],
      excludedDomains: [],
      sitePrefs: {},
      fabPos: { docked: true, side: 'right', xRatio: 1, yRatio: 0.78 },
    },
    video: {
      enabled: true,
      bilingual: true,
      fontSize: 20,
      bottomOffset: 56,
      asr: {
        mode: 'auto',
        geminiProfileId: '',
        whisperBase: 'https://api.groq.com/openai/v1/audio/transcriptions',
        whisperApiKey: '',
        whisperModel: 'whisper-large-v3-turbo',
      },
    },
    xComposer: {
      enabled: true,
      tweetTranslateButton: true,
      mediaReorder: true,
      viralMonitor: true,
      tweetTools: true,
      cleanLinks: true,
      imageLightbox: true,
      xVideoSubtitles: true,
      showNotes: true,
      composeTargetLang: 'en',
      noteLang: 'zh-CN',
      directions: DEFAULT_DIRECTIONS.map((d) => ({ ...d })),
    },
  };
}

export function normalizeSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const def = getDefaultSettings();
  if (!raw || typeof raw !== 'object') return def;

  const profiles =
    Array.isArray(raw.profiles) && raw.profiles.length > 0
      ? raw.profiles.map((p, i) => normalizeProfile(p, i))
      : def.profiles;
  const activeProfileId = profiles.some((p) => p.id === raw.activeProfileId)
    ? (raw.activeProfileId as string)
    : profiles[0].id;

  const uiLang: UiLang =
    typeof raw.uiLang === 'string' && VALID_UI_LANGS.has(raw.uiLang as UiLang) ? (raw.uiLang as UiLang) : def.uiLang;

  const rawPresetDirs = raw.xComposer?.presetDirections || {};
  const presetDirections: Partial<Record<ComposePresetId, ComposeDirection[]>> = {};
  for (const pid of Object.keys(COMPOSE_PRESETS) as ComposePresetId[]) {
    const custom = rawPresetDirs[pid];
    if (Array.isArray(custom) && custom.length === 5) {
      const defaults = COMPOSE_PRESETS[pid].directions;
      presetDirections[pid] = defaults.map((def, i) => ({
        id: custom[i]?.id || def.id,
        name: String(custom[i]?.name || def.name).trim() || def.name,
        enName: String(custom[i]?.enName || def.enName).trim() || def.enName,
        desc: String(custom[i]?.desc || def.desc).trim() || def.desc,
        prompt: String(custom[i]?.prompt || def.prompt).trim() || def.prompt,
      }));
    }
  }
  const xDirs = presetDirections.x || normalizeDirections(raw.xComposer?.directions);

  return {
    uiLang,
    targetLang: isSupportedLang(raw.targetLang) ? raw.targetLang : def.targetLang,
    fallbackToGoogle: raw.fallbackToGoogle ?? def.fallbackToGoogle,
    cacheEnabled: raw.cacheEnabled ?? def.cacheEnabled,
    shortcuts: {
      toggleWeb: normalizeShortcutBinding(raw.shortcuts?.toggleWeb, def.shortcuts.toggleWeb),
      openCompose: normalizeShortcutBinding(raw.shortcuts?.openCompose, def.shortcuts.openCompose),
    },
    profiles,
    activeProfileId,
    routing: {
      web: raw.routing?.web ?? def.routing.web,
      video: raw.routing?.video ?? def.routing.video,
      pdf: raw.routing?.pdf ?? def.routing.pdf,
      xCompose: raw.routing?.xCompose ?? def.routing.xCompose,
    },
    web: {
      ...def.web,
      ...(raw.web || {}),
      displayMode: normalizeDisplayMode(raw.web?.displayMode, def.web.displayMode),
      style: normalizeBilingualStyle(raw.web?.style, def.web.style),
      scope: normalizeTranslateScope(raw.web?.scope, def.web.scope),
      composeScope:
        typeof raw.web?.composeScope === 'string' && VALID_COMPOSE_SCOPES.has(raw.web.composeScope as ComposeSiteScope)
          ? (raw.web.composeScope as ComposeSiteScope)
          : def.web.composeScope,
      composeWhitelist: Array.isArray(raw.web?.composeWhitelist)
        ? raw.web.composeWhitelist.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
        : def.web.composeWhitelist,
      composeBlocklist: Array.isArray(raw.web?.composeBlocklist)
        ? raw.web.composeBlocklist.map((s) => String(s || '').trim().toLowerCase()).filter(Boolean)
        : def.web.composeBlocklist,
      autoDomains: Array.isArray(raw.web?.autoDomains) ? raw.web.autoDomains : def.web.autoDomains,
      excludedDomains: Array.isArray(raw.web?.excludedDomains) ? raw.web.excludedDomains : def.web.excludedDomains,
      sitePrefs:
        raw.web?.sitePrefs && typeof raw.web.sitePrefs === 'object'
          ? Object.fromEntries(
              Object.entries(raw.web.sitePrefs).map(([host, pref]) => {
                const p = (pref || {}) as SiteWebPref;
                return [
                  host,
                  {
                    ...(p.displayMode ? { displayMode: normalizeDisplayMode(p.displayMode) } : {}),
                    ...(p.style ? { style: normalizeBilingualStyle(p.style) } : {}),
                    ...(p.scope ? { scope: normalizeTranslateScope(p.scope) } : {}),
                  },
                ];
              }),
            )
          : {},
      fabPos:
        raw.web?.fabPos && typeof raw.web.fabPos === 'object'
          ? {
              docked: raw.web.fabPos.docked ?? true,
              side: raw.web.fabPos.side === 'left' ? 'left' : 'right',
              xRatio:
                typeof raw.web.fabPos.xRatio === 'number'
                  ? Math.max(0, Math.min(1, raw.web.fabPos.xRatio))
                  : 1,
              yRatio:
                typeof raw.web.fabPos.yRatio === 'number'
                  ? Math.max(0.05, Math.min(0.95, raw.web.fabPos.yRatio))
                  : 0.78,
            }
          : def.web.fabPos,
    },
    video: {
      ...def.video,
      ...(raw.video || {}),
      asr: {
        ...def.video.asr,
        ...(raw.video?.asr || {}),
        mode:
          raw.video?.asr?.mode === 'gemini' || raw.video?.asr?.mode === 'whisper'
            ? raw.video.asr.mode
            : 'auto',
      },
    },
    xComposer: {
      enabled: raw.xComposer?.enabled ?? def.xComposer.enabled,
      tweetTranslateButton: raw.xComposer?.tweetTranslateButton ?? def.xComposer.tweetTranslateButton,
      mediaReorder: raw.xComposer?.mediaReorder ?? def.xComposer.mediaReorder,
      viralMonitor: raw.xComposer?.viralMonitor ?? def.xComposer.viralMonitor,
      tweetTools: raw.xComposer?.tweetTools ?? def.xComposer.tweetTools,
      cleanLinks: raw.xComposer?.cleanLinks ?? def.xComposer.cleanLinks,
      imageLightbox: raw.xComposer?.imageLightbox ?? def.xComposer.imageLightbox,
      xVideoSubtitles: raw.xComposer?.xVideoSubtitles ?? def.xComposer.xVideoSubtitles,
      showNotes: raw.xComposer?.showNotes ?? def.xComposer.showNotes,
      composeTargetLang: isSupportedLang(raw.xComposer?.composeTargetLang)
        ? raw.xComposer!.composeTargetLang
        : def.xComposer.composeTargetLang,
      noteLang: isSupportedLang(raw.xComposer?.noteLang) ? raw.xComposer!.noteLang : def.xComposer.noteLang,
      directions: xDirs,
      presetDirections,
    },
  };
}

export async function loadSettings(): Promise<AppSettings> {
  const res = await chrome.storage.local.get(STORAGE_KEY);
  const settings = normalizeSettings(res[STORAGE_KEY] as Partial<AppSettings> | undefined);
  if (!res[STORAGE_KEY]) {
    chrome.storage.local.set({ [STORAGE_KEY]: settings }).catch(() => {});
  }
  return settings;
}

export async function saveSettings(next: AppSettings): Promise<AppSettings> {
  const normalized = normalizeSettings(next);
  await chrome.storage.local.set({ [STORAGE_KEY]: normalized });
  return normalized;
}

export async function patchSettings(updater: (prev: AppSettings) => AppSettings): Promise<AppSettings> {
  const prev = await loadSettings();
  return saveSettings(updater(prev));
}

export function onSettingsChanged(cb: (next: AppSettings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEY]) return;
    cb(normalizeSettings(changes[STORAGE_KEY].newValue as Partial<AppSettings>));
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export function resolveSceneProfile(
  settings: AppSettings,
  scene: SceneKey,
  overrideProfileId?: string,
): ModelProfile | null {
  const routedId = overrideProfileId || settings.routing[scene] || settings.activeProfileId;
  return resolveProfile(settings.profiles, routedId, settings.activeProfileId);
}
