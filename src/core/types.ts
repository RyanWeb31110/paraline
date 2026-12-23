import type { UiLang } from './i18n';
import type { TargetLang } from './languages';
import type { ShortcutBinding, ShortcutsConfig } from './shortcuts';

export type { ShortcutBinding, ShortcutsConfig, TargetLang, UiLang };

export type ProviderId = 'claude' | 'openai' | 'gemini' | 'deepseek' | 'rootflowai' | 'openrouter' | 'custom';
export type ApiType = 'anthropic' | 'openai' | 'gemini';
export type TranslationDomain = 'web' | 'subtitle' | 'pdf';
export type SceneKey = 'web' | 'video' | 'pdf' | 'xCompose';
export type DisplayMode = 'bilingual' | 'replace' | 'replace-hover' | 'hover';
export type BilingualStyle = 'minimal' | 'border' | 'dim' | 'underline';
export type TranslateScope = 'smart' | 'content' | 'full';
export type ComposePresetId = 'x' | 'github' | 'community' | 'email' | 'general';
export type ComposeSiteScope = 'x-only' | 'whitelist' | 'all';

export interface SiteWebPref {
  displayMode?: DisplayMode;
  style?: BilingualStyle;
  scope?: TranslateScope;
}

export interface ModelProfile {
  id: string;
  label: string;
  provider: ProviderId;
  apiType: ApiType;
  base: string;
  model: string;
  apiKey: string;
}

export interface ComposeDirection {
  id: string;
  name: string;
  enName: string;
  desc: string;
  prompt: string;
}

export interface SceneRouting {
  web: string;
  video: string;
  pdf: string;
  xCompose: string;
}

export interface FabPosition {
  docked: boolean;
  side: 'left' | 'right';
  xRatio: number;
  yRatio: number;
}

export interface WebSettings {
  displayMode: DisplayMode;
  style: BilingualStyle;
  scope: TranslateScope;
  showFloatingBall: boolean;
  selectionTranslate: boolean;
  universalCompose: boolean;
  universalComposeHint: boolean;
  composeScope: ComposeSiteScope;
  composeWhitelist: string[];
  composeBlocklist: string[];
  autoDomains: string[];
  excludedDomains: string[];
  sitePrefs: Record<string, SiteWebPref>;
  fabPos: FabPosition;
}

export type AsrEngineMode = 'auto' | 'gemini' | 'whisper';

export interface VideoAsrSettings {
  mode: AsrEngineMode;
  geminiProfileId: string;
  whisperBase: string;
  whisperApiKey: string;
  whisperModel: string;
}

export interface VideoSettings {
  enabled: boolean;
  bilingual: boolean;
  fontSize: number;
  bottomOffset: number;
  asr: VideoAsrSettings;
}

export interface XComposerSettings {
  enabled: boolean;
  tweetTranslateButton: boolean;
  mediaReorder: boolean;
  viralMonitor: boolean;
  tweetTools: boolean;
  cleanLinks: boolean;
  imageLightbox: boolean;
  xVideoSubtitles: boolean;
  showNotes: boolean;
  composeTargetLang: TargetLang;
  noteLang: TargetLang;
  directions: ComposeDirection[];
  presetDirections?: Partial<Record<ComposePresetId, ComposeDirection[]>>;
}

export interface AppSettings {
  uiLang: UiLang;
  targetLang: TargetLang;
  fallbackToGoogle: boolean;
  cacheEnabled: boolean;
  shortcuts: ShortcutsConfig;
  profiles: ModelProfile[];
  activeProfileId: string;
  routing: SceneRouting;
  web: WebSettings;
  video: VideoSettings;
  xComposer: XComposerSettings;
}

export interface BatchTranslateItem {
  id: number;
  text: string;
}

export interface ComposeVariant {
  note: string;
  text: string;
  done?: boolean;
}
