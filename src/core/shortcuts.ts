export interface ShortcutBinding {
  code: string;
  alt: boolean;
  ctrl: boolean;
  shift: boolean;
  meta: boolean;
}

export interface ShortcutsConfig {
  toggleWeb: ShortcutBinding | null;
  openCompose: ShortcutBinding | null;
}

export const DEFAULT_SHORTCUTS: ShortcutsConfig = {
  toggleWeb: { code: 'KeyT', alt: true, ctrl: false, shift: false, meta: false },
  openCompose: { code: 'KeyE', alt: true, ctrl: false, shift: false, meta: false },
};

const MODIFIER_CODES = new Set([
  'AltLeft',
  'AltRight',
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'MetaLeft',
  'MetaRight',
]);

export function isMacOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
  const plat = uaData?.platform || navigator.platform || navigator.userAgent || '';
  return /mac|iphone|ipad|ipod/i.test(plat);
}

export function keyCodeToLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  const map: Record<string, string> = {
    Space: 'Space',
    Enter: 'Enter',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    BracketLeft: '[',
    BracketRight: ']',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
  };
  return map[code] || code;
}

export function formatShortcut(binding: ShortcutBinding | null | undefined, mac = isMacOS()): string {
  if (!binding || !binding.code) return '';
  const key = keyCodeToLabel(binding.code);
  if (mac) {
    // Apple HIG modifier order: Control ⌃, Option ⌥, Shift ⇧, Command ⌘
    let out = '';
    if (binding.ctrl) out += '⌃';
    if (binding.alt) out += '⌥';
    if (binding.shift) out += '⇧';
    if (binding.meta) out += '⌘';
    return out + key;
  }
  const parts: string[] = [];
  if (binding.ctrl) parts.push('Ctrl');
  if (binding.alt) parts.push('Alt');
  if (binding.shift) parts.push('Shift');
  if (binding.meta) parts.push('Win');
  parts.push(key);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, binding: ShortcutBinding | null | undefined): boolean {
  if (!binding || !binding.code || e.isComposing) return false;
  if ((e.metaKey || e.ctrlKey) && (e.key === 'Enter' || e.code === 'NumpadEnter') && /^(?:www\.)?(?:x|twitter)\.com$/i.test(globalThis.location?.hostname)) return false;
  return (
    e.code === binding.code &&
    e.altKey === binding.alt &&
    e.ctrlKey === binding.ctrl &&
    e.shiftKey === binding.shift &&
    e.metaKey === binding.meta
  );
}

export function captureShortcutFromEvent(e: KeyboardEvent): ShortcutBinding | null {
  if (!e.code || MODIFIER_CODES.has(e.code)) return null;
  if (e.code === 'Escape' || e.code === 'Tab') return null;
  // Require at least one primary modifier (Alt/Option, Ctrl, or Command/Meta) so normal typing isn't hijacked
  if (!e.altKey && !e.ctrlKey && !e.metaKey) return null;
  return {
    code: e.code,
    alt: e.altKey,
    ctrl: e.ctrlKey,
    shift: e.shiftKey,
    meta: e.metaKey,
  };
}

export function normalizeShortcutBinding(
  raw: Partial<ShortcutBinding> | null | undefined,
  fallback: ShortcutBinding | null,
): ShortcutBinding | null {
  if (raw === null) return null;
  if (!raw || typeof raw !== 'object' || typeof raw.code !== 'string' || !raw.code.trim()) {
    return fallback ? { ...fallback } : null;
  }
  return {
    code: raw.code.trim(),
    alt: !!raw.alt,
    ctrl: !!raw.ctrl,
    shift: !!raw.shift,
    meta: !!raw.meta,
  };
}
