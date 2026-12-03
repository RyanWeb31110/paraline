export interface LangMeta {
  code: TargetLang;
  native: string;
  enName: string;
  promptName: string;
  googleCode: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGS = [
  { code: 'zh-CN', native: '简体中文', enName: 'Simplified Chinese', promptName: 'Simplified Chinese', googleCode: 'zh-CN' },
  { code: 'zh-TW', native: '繁體中文', enName: 'Traditional Chinese', promptName: 'Traditional Chinese', googleCode: 'zh-TW' },
  { code: 'en', native: 'English', enName: 'English', promptName: 'English', googleCode: 'en' },
  { code: 'ja', native: '日本語', enName: 'Japanese', promptName: 'Japanese', googleCode: 'ja' },
  { code: 'ko', native: '한국어', enName: 'Korean', promptName: 'Korean', googleCode: 'ko' },
  { code: 'es', native: 'Español', enName: 'Spanish', promptName: 'Spanish', googleCode: 'es' },
  { code: 'fr', native: 'Français', enName: 'French', promptName: 'French', googleCode: 'fr' },
  { code: 'de', native: 'Deutsch', enName: 'German', promptName: 'German', googleCode: 'de' },
  { code: 'pt', native: 'Português', enName: 'Portuguese', promptName: 'Portuguese', googleCode: 'pt' },
  { code: 'ru', native: 'Русский', enName: 'Russian', promptName: 'Russian', googleCode: 'ru' },
  { code: 'it', native: 'Italiano', enName: 'Italian', promptName: 'Italian', googleCode: 'it' },
  { code: 'ar', native: 'العربية', enName: 'Arabic', promptName: 'Arabic', googleCode: 'ar', rtl: true },
  { code: 'hi', native: 'हिन्दी', enName: 'Hindi', promptName: 'Hindi', googleCode: 'hi' },
  { code: 'th', native: 'ไทย', enName: 'Thai', promptName: 'Thai', googleCode: 'th' },
  { code: 'vi', native: 'Tiếng Việt', enName: 'Vietnamese', promptName: 'Vietnamese', googleCode: 'vi' },
  { code: 'id', native: 'Bahasa Indonesia', enName: 'Indonesian', promptName: 'Indonesian', googleCode: 'id' },
  { code: 'tr', native: 'Türkçe', enName: 'Turkish', promptName: 'Turkish', googleCode: 'tr' },
  { code: 'pl', native: 'Polski', enName: 'Polish', promptName: 'Polish', googleCode: 'pl' },
  { code: 'nl', native: 'Nederlands', enName: 'Dutch', promptName: 'Dutch', googleCode: 'nl' },
  { code: 'uk', native: 'Українська', enName: 'Ukrainian', promptName: 'Ukrainian', googleCode: 'uk' },
] as const;

export type TargetLang = (typeof SUPPORTED_LANGS)[number]['code'];

export const LANG_MAP: Record<TargetLang, LangMeta> = Object.fromEntries(
  SUPPORTED_LANGS.map((item) => [item.code, item]),
) as Record<TargetLang, LangMeta>;

export function isSupportedLang(code: unknown): code is TargetLang {
  return typeof code === 'string' && code in LANG_MAP;
}

export function getLangMeta(code: unknown): LangMeta {
  if (isSupportedLang(code)) return LANG_MAP[code];
  return LANG_MAP.en;
}
