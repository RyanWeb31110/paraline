import { useEffect, useRef, useState } from 'preact/hooks';
import {
  COMPOSE_PRESETS,
  detectPresetForHost,
  extractPageContextForPreset,
} from '@/core/compose-presets';
import {
  createTranslator,
  localizeDirectionName,
  localizePresetLabel,
  localizeProfileLabel,
  resolveUiLang,
} from '@/core/i18n';
import { SUPPORTED_LANGS, getLangMeta } from '@/core/languages';
import { shouldAutoSuggestCompose, xCharCount } from '@/core/parsers';
import { formatShortcut, isMacOS, matchesShortcut } from '@/core/shortcuts';
import type { ComposeDirection, ComposePresetId, ComposeVariant, ShortcutBinding, TargetLang, UiLang } from '@/core/types';

interface ProfileSummary {
  id: string;
  label: string;
  provider: string;
  model: string;
  ready: boolean;
}

export interface UniversalComposerProps {
  uiLang: UiLang;
  hostname: string;
  enabled: boolean;
  showHintPill: boolean;
  showNotes: boolean;
  defaultTargetLang: TargetLang;
  openShortcut: ShortcutBinding | null;
  openSignal: number;
  onMuteHintForSite?: () => void;
}

type EditableEl = HTMLTextAreaElement | HTMLInputElement | HTMLElement;

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'email', 'url', '']);
const SEARCH_FIELD_RE = /\b(search|filter|find|lookup|query|keyword)\b|搜索|筛选|查找|检索|过滤/i;

function isEditableElement(el: Element | null): el is EditableEl {
  if (!el || !(el instanceof HTMLElement)) return false;
  if (el.closest('#paraline-web-root') || el.hasAttribute('data-paraline-ignore')) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has((el.type || '').toLowerCase()) && !el.readOnly && !el.disabled;
  }
  if (el.isContentEditable) return true;
  return false;
}

/**
 * Strict predicate for the automatic floating "✦ 5-Style" hint pill:
 * only multiline prose editors (<textarea> & contenteditable), never single-line inputs or search/filter boxes.
 */
function isAutoHintWritingTarget(el: EditableEl): boolean {
  if (el instanceof HTMLInputElement) return false;
  if (!(el instanceof HTMLTextAreaElement) && !el.isContentEditable) return false;

  const role = (el.getAttribute('role') || '').toLowerCase();
  if (role === 'searchbox' || role === 'combobox') return false;
  if ((el.getAttribute('aria-autocomplete') || '').toLowerCase() === 'list') return false;
  if (el.closest('[role="search"]')) return false;

  const meta = [
    el.getAttribute('placeholder') || '',
    el.getAttribute('aria-label') || '',
    el.getAttribute('name') || '',
    el.id || '',
  ].join(' ');
  if (meta && SEARCH_FIELD_RE.test(meta)) return false;

  return true;
}

function readEditableText(el: EditableEl): string {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
    return el.value || '';
  }
  return (el.innerText || el.textContent || '').replace(/\u200B/g, '');
}

export function writeEditableText(el: EditableEl, text: string): boolean {
  try {
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      el.focus();
      if (setter) setter.call(el, text);
      else el.value = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    if (el.isContentEditable) {
      el.focus();
      const sel = window.getSelection();
      if (sel) {
        const range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
      }
      const inserted = document.execCommand?.('insertText', false, text);
      if (!inserted) {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
      }
      return true;
    }
  } catch {}
  return false;
}

function emptyVariants(): ComposeVariant[] {
  return Array.from({ length: 5 }, () => ({ note: '', text: '', done: false }));
}

interface UniDropdownOption {
  value: string;
  label: string;
}

function UniDropdown({
  value,
  displayLabel,
  options,
  open,
  onToggle,
  onClose,
  onSelect,
}: {
  value: string;
  displayLabel: string;
  options: UniDropdownOption[];
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onSelect: (val: string) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: Event) => {
      const path = e.composedPath?.() || [];
      if (wrapRef.current && path.includes(wrapRef.current)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('pointerdown', onOutside, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onOutside, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, onClose]);

  return (
    <div
      ref={wrapRef}
      class="plu-dd"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        class={`plu-select plu-dd-btn ${open ? 'open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={displayLabel}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        }}
      >
        <span class="plu-dd-label">{displayLabel}</span>
        <svg class="plu-dd-caret" viewBox="0 0 12 12" width="11" height="11" fill="none">
          <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      {open && (
        <div class="plu-dd-menu" role="listbox">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                class={`plu-dd-item ${active ? 'active' : ''}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                  if (opt.value !== value) onSelect(opt.value);
                }}
              >
                <span class="plu-dd-item-text">{opt.label}</span>
                {active && <span class="plu-dd-check">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function UniversalComposer({
  uiLang,
  hostname,
  enabled,
  showHintPill,
  showNotes,
  defaultTargetLang,
  openShortcut,
  openSignal,
  onMuteHintForSite,
}: UniversalComposerProps) {
  const t = createTranslator(uiLang);
  const resolvedLang = resolveUiLang(uiLang);
  const isZhUi = resolvedLang === 'zh-CN' || resolvedLang === 'zh-TW';
  const mac = isMacOS();
  const shortcutLabel = formatShortcut(openShortcut, mac);
  const isXSite = /^(?:www\.)?(?:x|twitter)\.com$/i.test(location.hostname);

  const [open, setOpen] = useState(false);
  const [presetId, setPresetId] = useState<ComposePresetId>(() => detectPresetForHost(location.hostname));
  const [targetLang, setTargetLang] = useState<TargetLang>(defaultTargetLang);
  const [draft, setDraft] = useState('');
  const [origDraft, setOrigDraft] = useState('');
  const [refinement, setRefinement] = useState('');
  const [directions, setDirections] = useState<ComposeDirection[]>(() => COMPOSE_PRESETS[detectPresetForHost(location.hostname)].directions);
  const [variants, setVariants] = useState<ComposeVariant[]>(emptyVariants);
  const [profiles, setProfiles] = useState<ProfileSummary[]>([]);
  const [activeProfileId, setActiveProfileId] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [hintRect, setHintRect] = useState<{ top: number; left: number } | null>(null);
  const [openMenu, setOpenMenu] = useState<'preset' | 'lang' | 'profile' | null>(null);

  const activeElRef = useRef<EditableEl | null>(null);
  const portRef = useRef<chrome.runtime.Port | null>(null);
  const reqSeqRef = useRef(0);
  const activeReqRef = useRef(0);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 2000);
  };

  function cancelStream() {
    if (activeReqRef.current && portRef.current) {
      try {
        portRef.current.postMessage({ type: 'cancel', req: activeReqRef.current });
      } catch {}
    }
    activeReqRef.current = 0;
  }

  function ensurePort(): chrome.runtime.Port {
    if (portRef.current) return portRef.current;
    const port = chrome.runtime.connect({ name: 'paraline-compose' });
    port.onMessage.addListener((m) => {
      if (m.req !== activeReqRef.current) return;
      if (m.type === 'meta') {
        if (Array.isArray(m.directions) && m.directions.length === 5) setDirections(m.directions);
        return;
      }
      if (m.type === 'partial') {
        setVariants((prev) =>
          prev.map((v, i) =>
            i === m.idx && !v.done ? { note: m.note || v.note, text: m.text || v.text, done: false } : v,
          ),
        );
        return;
      }
      if (m.type === 'item') {
        setVariants((prev) =>
          prev.map((v, i) => (i === m.idx ? { note: m.note || '', text: m.text || '', done: true } : v)),
        );
        return;
      }
      if (m.type === 'done') {
        setLoading(false);
        activeReqRef.current = 0;
        return;
      }
      if (m.type === 'error') {
        setLoading(false);
        setError(m.error || t('toastGenFailed'));
        activeReqRef.current = 0;
      }
    });
    port.onDisconnect.addListener(() => {
      portRef.current = null;
      if (activeReqRef.current) {
        setLoading(false);
        setError(t('toastDisconnected'));
        activeReqRef.current = 0;
      }
    });
    portRef.current = port;
    return port;
  }

  useEffect(() => {
    setTargetLang(defaultTargetLang);
  }, [defaultTargetLang]);

  async function refreshProfiles(): Promise<{ profileId: string; composeLang: TargetLang }> {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'getProfiles', scene: 'xCompose' });
      const composeLang: TargetLang = r?.composeTargetLang || targetLang;
      setTargetLang(composeLang);
      if (r?.profiles) {
        setProfiles(r.profiles);
        const chosen = r.activeProfileId || r.profiles[0]?.id || '';
        setActiveProfileId(chosen);
        return { profileId: chosen, composeLang };
      }
      return { profileId: activeProfileId, composeLang };
    } catch {}
    return { profileId: activeProfileId, composeLang: targetLang };
  }

  function runGenerate(opts: {
    text: string;
    preset: ComposePresetId;
    lang: TargetLang;
    profileId: string;
    refineText: string;
    regenerate: boolean;
    prevTexts?: string[];
  }) {
    if (!opts.text.trim()) return;
    cancelStream();
    setDirections(COMPOSE_PRESETS[opts.preset].directions);
    setVariants(emptyVariants());
    setLoading(true);
    setError('');
    const req = ++reqSeqRef.current;
    activeReqRef.current = req;

    const context = extractPageContextForPreset(opts.preset, document);
    try {
      ensurePort().postMessage({
        type: 'compose',
        req,
        presetId: opts.preset,
        targetLang: opts.lang,
        draft: opts.text,
        context,
        refinement: opts.refineText,
        regenerate: opts.regenerate,
        previous: opts.prevTexts || [],
        profileId: opts.profileId,
      });
    } catch {
      portRef.current = null;
      setLoading(false);
      setError('无法连接扩展后台，请刷新页面后重试');
      activeReqRef.current = 0;
    }
  }

  async function openForCurrentTarget(manual = false) {
    if (!enabled || isXSite) return;
    const focused = document.activeElement;
    if (isEditableElement(focused)) {
      activeElRef.current = focused;
    }
    const target = activeElRef.current;
    const currentText = target && target.isConnected ? readEditableText(target).trim() : '';

    const detected = detectPresetForHost(location.hostname);
    setPresetId(detected);
    setOpen(true);
    setHintRect(null);
    setSelectedIdx(-1);

    const { profileId, composeLang } = await refreshProfiles();
    if (currentText) {
      setDraft(currentText);
      setOrigDraft(currentText);
      runGenerate({
        text: currentText,
        preset: detected,
        lang: composeLang,
        profileId,
        refineText: '',
        regenerate: false,
      });
    } else if (manual) {
      setDraft('');
      setOrigDraft('');
      setVariants(emptyVariants());
      setError('');
    }
  }

  // Triggered from FloatingWidget menu
  useEffect(() => {
    if (openSignal > 0) void openForCurrentTarget(true);
  }, [openSignal]);

  // Global focus / input / Alt+E / Esc listeners
  useEffect(() => {
    if (!enabled || isXSite) {
      setOpen(false);
      setHintRect(null);
      return;
    }

    const updateHint = (el: EditableEl | null) => {
      if (!showHintPill || !el || !el.isConnected || !isAutoHintWritingTarget(el)) {
        setHintRect(null);
        return;
      }
      const txt = readEditableText(el).trim();
      if (txt.length < 4 || !shouldAutoSuggestCompose(txt, targetLang)) {
        setHintRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 140 || r.height < 28) {
        setHintRect(null);
        return;
      }
      setHintRect({
        top: Math.max(8, r.top - 30),
        left: Math.min(window.innerWidth - 134, Math.max(8, r.right - 122)),
      });
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Element | null;
      if (isEditableElement(target)) {
        activeElRef.current = target;
        updateHint(target);
      }
    };

    const onInput = (e: Event) => {
      const target = e.target as Element | null;
      if (isEditableElement(target)) {
        activeElRef.current = target;
        updateHint(target);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        cancelStream();
        setOpen(false);
        return;
      }
      if (matchesShortcut(e, openShortcut)) {
        e.preventDefault();
        e.stopPropagation();
        void openForCurrentTarget(true);
      }
    };

    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('input', onInput, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('input', onInput, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [enabled, isXSite, showHintPill, open, targetLang, openShortcut]);

  if (!enabled || isXSite) return null;

  const presetMeta = COMPOSE_PRESETS[presetId];
  const langMeta = getLangMeta(targetLang);

  return (
    <div class="plu-root">
      {!open && hintRect && (
        <div
          class="plu-hint-wrap"
          style={{ top: `${hintRect.top}px`, left: `${hintRect.left}px` }}
          onMouseDown={(e) => e.preventDefault()}
        >
          <button
            type="button"
            class="plu-hint-pill"
            title={`Paraline → ${langMeta.native}${shortcutLabel ? ` (${shortcutLabel})` : ''}`}
            onClick={() => void openForCurrentTarget(false)}
          >
            {t('composePill')}
          </button>
          {onMuteHintForSite && hostname && (
            <button
              type="button"
              class="plu-hint-mute"
              title={t('composeMuteSiteTitle', { host: hostname })}
              aria-label={t('composeMuteSiteTitle', { host: hostname })}
              onClick={(e) => {
                e.stopPropagation();
                setHintRect(null);
                onMuteHintForSite();
              }}
            >
              ×
            </button>
          )}
        </div>
      )}

      {open && (
        <div class="plu-backdrop" onClick={() => { cancelStream(); setOpen(false); }}>
          <div class="plu-drawer" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div class="plu-head">
              <div class="plu-head-left">
                <span class="plu-badge">{t('composeBadge')}</span>
                <UniDropdown
                  value={presetId}
                  displayLabel={localizePresetLabel(presetId, COMPOSE_PRESETS[presetId].enLabel, uiLang)}
                  options={(Object.keys(COMPOSE_PRESETS) as ComposePresetId[]).map((k) => ({
                    value: k,
                    label: localizePresetLabel(k, COMPOSE_PRESETS[k].enLabel, uiLang),
                  }))}
                  open={openMenu === 'preset'}
                  onToggle={() => setOpenMenu((m) => (m === 'preset' ? null : 'preset'))}
                  onClose={() => setOpenMenu(null)}
                  onSelect={(val) => {
                    const nextPreset = val as ComposePresetId;
                    setPresetId(nextPreset);
                    setDirections(COMPOSE_PRESETS[nextPreset].directions);
                    if (draft.trim()) {
                      runGenerate({
                        text: draft,
                        preset: nextPreset,
                        lang: targetLang,
                        profileId: activeProfileId,
                        refineText: refinement.trim(),
                        regenerate: false,
                      });
                    }
                  }}
                />

                <UniDropdown
                  value={targetLang}
                  displayLabel={`→ ${langMeta.native}`}
                  options={SUPPORTED_LANGS.map((l) => ({
                    value: l.code,
                    label: `→ ${l.native}`,
                  }))}
                  open={openMenu === 'lang'}
                  onToggle={() => setOpenMenu((m) => (m === 'lang' ? null : 'lang'))}
                  onClose={() => setOpenMenu(null)}
                  onSelect={(val) => {
                    const nextLang = val as TargetLang;
                    setTargetLang(nextLang);
                    void chrome.runtime.sendMessage({ type: 'setComposeTargetLang', targetLang: nextLang });
                    if (draft.trim()) {
                      runGenerate({
                        text: draft,
                        preset: presetId,
                        lang: nextLang,
                        profileId: activeProfileId,
                        refineText: refinement.trim(),
                        regenerate: false,
                      });
                    }
                  }}
                />

                {(() => {
                  const readyProfiles = profiles.filter((p) => p.ready);
                  if (readyProfiles.length === 0) return null;
                  const activeProf = readyProfiles.find((p) => p.id === activeProfileId) || readyProfiles[0];
                  const activeProfLabel = activeProf ? localizeProfileLabel(activeProf, uiLang) : '';
                  return (
                    <UniDropdown
                      value={activeProf?.id || ''}
                      displayLabel={activeProfLabel}
                      options={readyProfiles.map((p) => ({
                        value: p.id,
                        label: localizeProfileLabel(p, uiLang),
                      }))}
                      open={openMenu === 'profile'}
                      onToggle={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
                      onClose={() => setOpenMenu(null)}
                      onSelect={(nextProf) => {
                        setActiveProfileId(nextProf);
                        void chrome.runtime.sendMessage({ type: 'setSceneProfile', scene: 'xCompose', profileId: nextProf });
                        if (draft.trim()) {
                          runGenerate({
                            text: draft,
                            preset: presetId,
                            lang: targetLang,
                            profileId: nextProf,
                            refineText: refinement.trim(),
                            regenerate: false,
                          });
                        }
                      }}
                    />
                  );
                })()}
              </div>

              <div class="plu-head-right">
                {selectedIdx >= 0 && origDraft && activeElRef.current?.isConnected && (
                  <button
                    type="button"
                    class="plu-btn"
                    onClick={() => {
                      if (activeElRef.current && writeEditableText(activeElRef.current, origDraft)) {
                        setSelectedIdx(-1);
                        flashToast(t('restoreOrig'));
                      }
                    }}
                  >
                    {t('restoreOrig')}
                  </button>
                )}
                <button
                  type="button"
                  class="plu-btn"
                  disabled={loading || !draft.trim()}
                  onClick={() =>
                    runGenerate({
                      text: draft,
                      preset: presetId,
                      lang: targetLang,
                      profileId: activeProfileId,
                      refineText: refinement.trim(),
                      regenerate: true,
                      prevTexts: variants.map((v) => v.text).filter(Boolean),
                    })
                  }
                >
                  {loading ? t('generating') : t('regenerate')}
                </button>
                <button
                  type="button"
                  class="plu-close"
                  title="Esc"
                  onClick={() => {
                    cancelStream();
                    setOpen(false);
                  }}
                >
                  ×
                </button>
              </div>
            </div>

            {/* Draft Input */}
            <div class="plu-draft-box">
              <textarea
                rows={2}
                value={draft}
                placeholder={t('draftPlaceholder', { sendKey: mac ? '⌘↵' : 'Ctrl+Enter', lang: langMeta.native })}
                onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    setOrigDraft(draft);
                    runGenerate({
                      text: draft,
                      preset: presetId,
                      lang: targetLang,
                      profileId: activeProfileId,
                      refineText: refinement.trim(),
                      regenerate: false,
                    });
                  }
                }}
              />
              <button
                type="button"
                class="plu-btn-primary"
                disabled={loading || !draft.trim()}
                onClick={() => {
                  setOrigDraft(draft);
                  runGenerate({
                    text: draft,
                    preset: presetId,
                    lang: targetLang,
                    profileId: activeProfileId,
                    refineText: refinement.trim(),
                    regenerate: false,
                  });
                }}
              >
                {t('generateBtn')}
              </button>
            </div>

            {/* Refinement */}
            <div class="plu-refine">
              <input
                type="text"
                value={refinement}
                placeholder={t('refinePlaceholder')}
                onInput={(e) => setRefinement((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter' && !(e as KeyboardEvent).isComposing && draft.trim()) {
                    e.preventDefault();
                    runGenerate({
                      text: draft,
                      preset: presetId,
                      lang: targetLang,
                      profileId: activeProfileId,
                      refineText: refinement.trim(),
                      regenerate: false,
                    });
                  }
                }}
              />
              <button
                type="button"
                class="plu-btn"
                disabled={loading || !draft.trim()}
                onClick={() =>
                  runGenerate({
                    text: draft,
                    preset: presetId,
                    lang: targetLang,
                    profileId: activeProfileId,
                    refineText: refinement.trim(),
                    regenerate: false,
                  })
                }
              >
                {t('refineBtn')}
              </button>
            </div>

            {error && <div class="plu-err">{error}</div>}
            {toast && <div class="plu-toast">{toast}</div>}

            {/* 5 Cards */}
            <div class="plu-list">
              {directions.map((d, i) => {
                const v = variants[i] || { note: '', text: '', done: false };
                const hasText = Boolean(v.text.trim());
                const cnt = hasText && presetMeta.showCharLimit ? xCharCount(v.text) : 0;
                const displayName = localizeDirectionName(d, uiLang);
                return (
                  <div
                    key={d.id}
                    role="button"
                    tabIndex={hasText ? 0 : -1}
                    class={`plu-card ${selectedIdx === i ? 'sel' : ''}`}
                    onClick={() => {
                      if (!hasText) return;
                      const target = activeElRef.current;
                      if (target && target.isConnected && writeEditableText(target, v.text)) {
                        setSelectedIdx(i);
                        flashToast(t('toastInserted', { n: i + 1, name: displayName }));
                      } else {
                        navigator.clipboard
                          .writeText(v.text)
                          .then(() => flashToast(t('toastCopied', { n: i + 1, name: displayName })))
                          .catch(() => flashToast(t('toastCopyFailed')));
                      }
                    }}
                  >
                    <div class="plu-card-top">
                      <div class="plu-tag">
                        <span class="plu-num">{i + 1}</span>
                        <span>{displayName}</span>
                        {d.enName && d.enName !== displayName && <span class="plu-en">{d.enName}</span>}
                      </div>
                      <div class="plu-meta">
                        {selectedIdx === i && <span class="plu-picked">{t('appliedTag')}</span>}
                        {hasText && presetMeta.showCharLimit && <span class="plu-cnt">{cnt}/280</span>}
                        {hasText && (
                          <button
                            type="button"
                            class="plu-copy"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigator.clipboard
                                .writeText(v.text)
                                .then(() => flashToast(`${t('copy')} #${i + 1}`))
                                .catch(() => {});
                            }}
                          >
                            {t('copy')}
                          </button>
                        )}
                        {!hasText && loading && <span class="plu-cnt">{t('thinking')}</span>}
                      </div>
                    </div>

                    {hasText ? (
                      <>
                        <div class="plu-body">{v.text}</div>
                        {showNotes && v.note && <div class="plu-note">{t('tonePrefix')}{v.note}</div>}
                      </>
                    ) : loading ? (
                      <>
                        <div class="plu-skel" />
                        <div class="plu-skel short" />
                      </>
                    ) : (
                      <div class="plu-note">{isZhUi ? d.desc : d.enName}</div>
                    )}
                  </div>
                );
              })}
            </div>

            <div class="plu-foot">
              <span>{activeElRef.current?.isConnected ? t('footFillTip') : t('footCopyTip')}</span>
              <span>{t('footKeys', { key: shortcutLabel || '—' })}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export const UNIVERSAL_COMPOSER_CSS = `
  .plu-root {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  .plu-hint-wrap {
    position: fixed;
    z-index: 2147483642;
    display: inline-flex;
    align-items: center;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    box-shadow: 0 6px 18px rgba(79, 70, 229, 0.35);
    transition: transform 0.12s ease;
  }
  .plu-hint-wrap:hover {
    transform: translateY(-1px);
  }
  .plu-hint-pill {
    padding: 4px 10px;
    border-radius: 999px;
    border: none;
    background: transparent;
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    cursor: pointer;
    line-height: 1.3;
  }
  .plu-hint-mute {
    width: 0;
    padding: 0;
    margin: 0;
    overflow: hidden;
    opacity: 0;
    border: none;
    background: rgba(255, 255, 255, 0.22);
    color: #ffffff;
    border-radius: 999px;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: width 0.14s ease, margin 0.14s ease, opacity 0.14s ease, background 0.12s ease;
  }
  .plu-hint-wrap:hover .plu-hint-mute {
    width: 18px;
    height: 18px;
    margin-right: 4px;
    opacity: 0.92;
  }
  .plu-hint-mute:hover {
    background: rgba(255, 255, 255, 0.38);
    opacity: 1;
  }
  .plu-backdrop {
    position: fixed;
    inset: 0;
    z-index: 2147483644;
    background: rgba(15, 23, 42, 0.38);
    backdrop-filter: blur(3px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
  }
  .plu-drawer {
    width: min(680px, 100%);
    max-height: 86vh;
    background: #ffffff;
    color: #0f172a;
    border-radius: 16px;
    border: 1px solid #e2e8f0;
    box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
    display: flex;
    flex-direction: column;
    overflow: visible;
  }
  .plu-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 14px;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    border-radius: 15px 15px 0 0;
    flex-wrap: wrap;
  }
  .plu-head-left, .plu-head-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .plu-badge {
    font-size: 12px;
    font-weight: 700;
    padding: 3px 10px;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #ffffff;
  }
  .plu-dd {
    position: relative;
    display: inline-block;
  }
  .plu-select {
    font-size: 12px;
    padding: 4px 8px;
    border-radius: 8px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #0f172a;
    max-width: 175px;
  }
  .plu-dd-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    line-height: 1.3;
    transition: border-color 0.12s ease;
  }
  .plu-dd-btn:hover,
  .plu-dd-btn.open {
    border-color: #4f46e5;
  }
  .plu-dd-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .plu-dd-caret {
    flex-shrink: 0;
    opacity: 0.6;
    transition: transform 0.14s ease;
  }
  .plu-dd-btn.open .plu-dd-caret {
    transform: rotate(180deg);
  }
  .plu-dd-menu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    z-index: 9999;
    min-width: 170px;
    max-width: 270px;
    max-height: 240px;
    overflow-y: auto;
    padding: 4px;
    border-radius: 10px;
    border: 1px solid #e2e8f0;
    background: #ffffff;
    box-shadow: 0 12px 30px rgba(15, 23, 42, 0.2);
  }
  .plu-dd-item {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: #0f172a;
    font-size: 12.5px;
    text-align: left;
    cursor: pointer;
  }
  .plu-dd-item:hover {
    background: #eef2ff;
  }
  .plu-dd-item.active {
    background: #eef2ff;
    color: #4f46e5;
    font-weight: 600;
  }
  .plu-dd-item-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .plu-dd-check {
    flex-shrink: 0;
    font-size: 11px;
  }
  .plu-btn {
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #1e293b;
    border-radius: 8px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .plu-btn:hover:not(:disabled) {
    border-color: #4f46e5;
    color: #4f46e5;
  }
  .plu-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .plu-btn-primary {
    border: none;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #ffffff;
    border-radius: 8px;
    padding: 0 14px;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;
  }
  .plu-btn-primary:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .plu-close {
    border: none;
    background: transparent;
    color: #64748b;
    font-size: 20px;
    line-height: 1;
    cursor: pointer;
    padding: 0 4px;
  }
  .plu-draft-box {
    display: flex;
    gap: 8px;
    padding: 10px 14px;
    border-bottom: 1px solid #e2e8f0;
  }
  .plu-draft-box textarea {
    flex: 1;
    border: 1px solid #cbd5e1;
    border-radius: 10px;
    padding: 8px 10px;
    font-size: 13px;
    line-height: 1.5;
    resize: vertical;
    font-family: inherit;
    outline: none;
    color: #0f172a;
    background: #f8fafc;
  }
  .plu-draft-box textarea:focus {
    border-color: #4f46e5;
    background: #ffffff;
  }
  .plu-refine {
    display: flex;
    gap: 8px;
    padding: 8px 14px;
    border-bottom: 1px solid #e2e8f0;
    background: #ffffff;
  }
  .plu-refine input {
    flex: 1;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    padding: 6px 10px;
    font-size: 12.5px;
    background: #f8fafc;
    color: #0f172a;
    outline: none;
  }
  .plu-refine input:focus {
    border-color: #4f46e5;
    background: #ffffff;
  }
  .plu-err {
    margin: 8px 14px 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: #fef2f2;
    color: #dc2626;
    font-size: 12.5px;
  }
  .plu-toast {
    margin: 8px 14px 0;
    padding: 7px 10px;
    border-radius: 8px;
    background: #ecfdf5;
    color: #047857;
    font-size: 12.5px;
    font-weight: 600;
  }
  .plu-list {
    flex: 1;
    overflow-y: auto;
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .plu-card {
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 10px 12px;
    background: #ffffff;
    cursor: pointer;
    transition: border-color 0.14s ease, background 0.14s ease;
  }
  .plu-card:hover {
    border-color: #4f46e5;
    background: #eef2ff;
  }
  .plu-card.sel {
    border-color: #4f46e5;
    box-shadow: 0 0 0 1px #4f46e5;
  }
  .plu-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .plu-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    font-weight: 700;
  }
  .plu-num {
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: #4f46e5;
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
  }
  .plu-en {
    font-size: 11.5px;
    font-weight: 500;
    color: #64748b;
  }
  .plu-meta {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .plu-picked {
    font-size: 11.5px;
    font-weight: 700;
    color: #059669;
  }
  .plu-cnt {
    font-size: 11.5px;
    color: #64748b;
  }
  .plu-copy {
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    color: #334155;
    border-radius: 6px;
    padding: 2px 7px;
    font-size: 11.5px;
    cursor: pointer;
  }
  .plu-copy:hover {
    border-color: #4f46e5;
    color: #4f46e5;
  }
  .plu-body {
    font-size: 14px;
    line-height: 1.55;
    white-space: pre-wrap;
    word-break: break-word;
    color: #0f172a;
  }
  .plu-note {
    margin-top: 5px;
    font-size: 12px;
    color: #64748b;
  }
  .plu-skel {
    height: 12px;
    border-radius: 6px;
    background: #e2e8f0;
    margin-top: 6px;
    animation: plu-pulse 1.2s ease-in-out infinite;
  }
  .plu-skel.short { width: 55%; }
  @keyframes plu-pulse {
    0%, 100% { opacity: 0.4; }
    50% { opacity: 0.85; }
  }
  .plu-foot {
    display: flex;
    justify-content: space-between;
    padding: 8px 14px;
    font-size: 11.5px;
    color: #64748b;
    background: #f8fafc;
    border-top: 1px solid #e2e8f0;
    border-radius: 0 0 15px 15px;
  }
`;
