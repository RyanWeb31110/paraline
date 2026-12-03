import { useEffect, useRef, useState } from 'preact/hooks';
import { createTranslator, localizeDirectionName, localizeProfileLabel } from '@/core/i18n';
import { SUPPORTED_LANGS, getLangMeta } from '@/core/languages';
import { xCharCount } from '@/core/parsers';
import type { ComposeDirection, ComposeVariant, TargetLang, UiLang } from '@/core/types';

interface DropdownOption {
  value: string;
  label: string;
}

function PanelDropdown({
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
  options: DropdownOption[];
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
      class="plx-dd"
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        class={`plx-prof plx-dd-btn ${open ? 'open' : ''}`}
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
        <span class="plx-dd-label">{displayLabel}</span>
        <svg class="plx-dd-caret" viewBox="0 0 12 12" width="11" height="11" fill="none">
          <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      {open && (
        <div class="plx-dd-menu" role="listbox">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                class={`plx-dd-item ${active ? 'active' : ''}`}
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
                <span class="plx-dd-item-text">{opt.label}</span>
                {active && <span class="plx-dd-check">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface ProfileSummary {
  id: string;
  label: string;
  provider: string;
  model: string;
  ready: boolean;
}

export interface ComposePanelProps {
  uiLang: UiLang;
  shortcutLabel: string;
  theme: 'light' | 'dim' | 'dark';
  origDraft: string;
  targetLang: TargetLang;
  directions: ComposeDirection[];
  variants: ComposeVariant[];
  profiles: ProfileSummary[];
  activeProfileId: string;
  selectedIdx: number;
  loading: boolean;
  error: string;
  showNotes: boolean;
  fromSend: boolean;
  onChangeTargetLang: (lang: TargetLang) => void;
  onChangeProfile: (profileId: string) => void;
  onGenerate: (opts: { refinement: string; regenerate: boolean }) => void;
  onPickVariant: (idx: number, text: string) => void;
  onRestoreOriginal: () => void;
  onSendOriginal: () => void;
  onCopy: (idx: number, text: string) => void;
  onClose: () => void;
}

export function ComposePanel({
  uiLang,
  shortcutLabel,
  theme,
  origDraft,
  targetLang,
  directions,
  variants,
  profiles,
  activeProfileId,
  selectedIdx,
  loading,
  error,
  showNotes,
  fromSend,
  onChangeTargetLang,
  onChangeProfile,
  onGenerate,
  onPickVariant,
  onRestoreOriginal,
  onSendOriginal,
  onCopy,
  onClose,
}: ComposePanelProps) {
  const t = createTranslator(uiLang);
  const [refinement, setRefinement] = useState('');
  const [openMenu, setOpenMenu] = useState<'lang' | 'profile' | null>(null);

  const langOptions: DropdownOption[] = SUPPORTED_LANGS.map((l) => ({
    value: l.code,
    label: `→ ${l.native}`,
  }));
  const currentLangLabel = `→ ${getLangMeta(targetLang).native}`;

  const profileOptions: DropdownOption[] = profiles.map((p) => ({
    value: p.id,
    label: `${localizeProfileLabel(p, uiLang)}${p.ready ? '' : t('noKeyTag')}`,
  }));
  const activeProf = profiles.find((p) => p.id === activeProfileId) || profiles[0];
  const currentProfLabel = activeProf
    ? `${localizeProfileLabel(activeProf, uiLang)}${activeProf.ready ? '' : t('noKeyTag')}`
    : '';

  return (
    <div
      class="plx-panel"
      data-theme={theme}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div class="plx-head">
        <div class="plx-title">
          <span class="plx-badge">{t('composeBadge')}</span>
          <PanelDropdown
            value={targetLang}
            displayLabel={currentLangLabel}
            options={langOptions}
            open={openMenu === 'lang'}
            onToggle={() => setOpenMenu((m) => (m === 'lang' ? null : 'lang'))}
            onClose={() => setOpenMenu(null)}
            onSelect={(val) => onChangeTargetLang(val as TargetLang)}
          />
          {profiles.length > 0 && (
            <PanelDropdown
              value={activeProfileId}
              displayLabel={currentProfLabel}
              options={profileOptions}
              open={openMenu === 'profile'}
              onToggle={() => setOpenMenu((m) => (m === 'profile' ? null : 'profile'))}
              onClose={() => setOpenMenu(null)}
              onSelect={(val) => onChangeProfile(val)}
            />
          )}
        </div>

        <div class="plx-actions">
          {selectedIdx >= 0 && (
            <button type="button" class="plx-btn plx-btn-orig" onClick={onRestoreOriginal}>
              {t('restoreOrig')}
            </button>
          )}
          <button
            type="button"
            class="plx-btn"
            disabled={loading}
            onClick={() => onGenerate({ refinement: refinement.trim(), regenerate: true })}
          >
            {loading ? t('generating') : t('regenerate')}
          </button>
          {fromSend && (
            <button type="button" class="plx-btn plx-btn-sendzh" onClick={onSendOriginal}>
              {t('sendOrig')}
            </button>
          )}
          <button type="button" class="plx-close" title="Esc" onClick={onClose}>
            ×
          </button>
        </div>
      </div>

      <div class="plx-draft">
        <b>{t('draftLabel')}</b>
        {origDraft}
      </div>

      <div class="plx-refine">
        <input
          type="text"
          value={refinement}
          placeholder={t('refinePlaceholder')}
          onInput={(e) => setRefinement((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && !(e as KeyboardEvent).isComposing) {
              e.preventDefault();
              onGenerate({ refinement: refinement.trim(), regenerate: false });
            }
          }}
        />
        <button
          type="button"
          class="plx-btn"
          disabled={loading}
          onClick={() => onGenerate({ refinement: refinement.trim(), regenerate: false })}
        >
          {t('refineBtn')}
        </button>
      </div>

      {error && <div class="plx-err">{error}</div>}

      <div class="plx-list">
        {directions.map((d, i) => {
          const v = variants[i] || { note: '', text: '', done: false };
          const hasText = Boolean(v.text && v.text.trim());
          const count = hasText ? xCharCount(v.text) : 0;

          return (
            <div
              key={d.id}
              role="button"
              tabIndex={hasText ? 0 : -1}
              class={`plx-card ${selectedIdx === i ? 'sel' : ''} ${!hasText && loading ? 'loading' : ''}`}
              onClick={() => hasText && onPickVariant(i, v.text)}
              onKeyDown={(e) => {
                if (hasText && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onPickVariant(i, v.text);
                }
              }}
            >
              <div class="plx-card-top">
                <div class="plx-tag">
                  <span class="plx-num">{i + 1}</span>
                  <span>{localizeDirectionName(d, uiLang)}</span>
                  {d.enName && d.enName !== localizeDirectionName(d, uiLang) && (
                    <span class="plx-en">{d.enName}</span>
                  )}
                </div>
                <div class="plx-meta">
                  {selectedIdx === i && <span class="plx-picked">{t('appliedTag')}</span>}
                  {hasText ? (
                    <>
                      <span class={`plx-cnt ${count > 280 ? 'over' : count > 240 ? 'warn' : ''}`}>
                        {count}/280
                      </span>
                      <button
                        type="button"
                        class="plx-copy"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopy(i, v.text);
                        }}
                      >
                        {t('copy')}
                      </button>
                    </>
                  ) : loading ? (
                    <span class="plx-cnt">{t('thinking')}</span>
                  ) : null}
                </div>
              </div>

              {hasText ? (
                <>
                  <div class="plx-body">{v.text}</div>
                  {showNotes && v.note && <div class="plx-note">{t('tonePrefix')}{v.note}</div>}
                </>
              ) : loading ? (
                <>
                  <div class="plx-skel" />
                  <div class="plx-skel short" />
                </>
              ) : (
                <div class="plx-note">{error ? '—' : t('regenerate')}</div>
              )}
            </div>
          );
        })}
      </div>

      <div class="plx-foot">
        <span>{t('footFillTip')}</span>
        <span>{t('footKeys', { key: shortcutLabel || '—' })}</span>
      </div>
    </div>
  );
}

export const COMPOSE_PANEL_CSS = `
  .plx-panel {
    --bg: #ffffff;
    --bg-sub: #f8fafc;
    --bg-card: #ffffff;
    --bg-hover: #eef2ff;
    --border: #e2e8f0;
    --text: #0f172a;
    --muted: #64748b;
    --accent: #4f46e5;
    margin: 10px 0 8px;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.12);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    overflow: visible;
    position: relative;
  }
  .plx-panel[data-theme="dim"] {
    --bg: #15202b;
    --bg-sub: #1e2732;
    --bg-card: #192734;
    --bg-hover: #22303c;
    --border: #38444d;
    --text: #f7f9f9;
    --muted: #8b98a5;
    --accent: #6366f1;
  }
  .plx-panel[data-theme="dark"] {
    --bg: #000000;
    --bg-sub: #16181c;
    --bg-card: #0b0d10;
    --bg-hover: #1d1f23;
    --border: #2f3336;
    --text: #e7e9ea;
    --muted: #71767b;
    --accent: #818cf8;
  }
  .plx-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 12px;
    background: var(--bg-sub);
    border-bottom: 1px solid var(--border);
    border-radius: 13px 13px 0 0;
    flex-wrap: wrap;
  }
  .plx-title {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .plx-badge {
    font-size: 12px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #fff;
  }
  .plx-dd {
    position: relative;
    display: inline-block;
  }
  .plx-prof {
    font-size: 12px;
    padding: 4px 8px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    max-width: 190px;
  }
  .plx-dd-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    line-height: 1.3;
    transition: border-color 0.12s ease;
  }
  .plx-dd-btn:hover,
  .plx-dd-btn.open {
    border-color: var(--accent);
  }
  .plx-dd-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .plx-dd-caret {
    flex-shrink: 0;
    opacity: 0.65;
    transition: transform 0.14s ease;
  }
  .plx-dd-btn.open .plx-dd-caret {
    transform: rotate(180deg);
  }
  .plx-dd-menu {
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
    border: 1px solid var(--border);
    background: var(--bg);
    box-shadow: 0 12px 30px rgba(15, 23, 42, 0.22);
  }
  .plx-dd-item {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 8px;
    border: none;
    border-radius: 7px;
    background: transparent;
    color: var(--text);
    font-size: 12.5px;
    text-align: left;
    cursor: pointer;
  }
  .plx-dd-item:hover {
    background: var(--bg-hover);
  }
  .plx-dd-item.active {
    background: var(--bg-hover);
    color: var(--accent);
    font-weight: 600;
  }
  .plx-dd-item-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .plx-dd-check {
    flex-shrink: 0;
    font-size: 11px;
  }
  .plx-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .plx-btn {
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    border-radius: 8px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
  }
  .plx-btn:hover:not(:disabled) {
    border-color: var(--accent);
    color: var(--accent);
  }
  .plx-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .plx-btn-sendzh {
    border-color: rgba(245, 158, 11, 0.5);
    color: #d97706;
  }
  .plx-close {
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 18px;
    line-height: 1;
    cursor: pointer;
    padding: 2px 6px;
  }
  .plx-draft {
    padding: 8px 12px;
    font-size: 12.5px;
    color: var(--muted);
    border-bottom: 1px solid var(--border);
    white-space: pre-wrap;
    max-height: 76px;
    overflow-y: auto;
  }
  .plx-refine {
    display: flex;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--border);
  }
  .plx-refine input {
    flex: 1;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-sub);
    color: var(--text);
    padding: 6px 10px;
    font-size: 12.5px;
    outline: none;
  }
  .plx-refine input:focus {
    border-color: var(--accent);
  }
  .plx-err {
    margin: 8px 12px 0;
    padding: 8px 10px;
    border-radius: 8px;
    background: rgba(239, 68, 68, 0.12);
    color: #ef4444;
    font-size: 12.5px;
  }
  .plx-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    max-height: 410px;
    overflow-y: auto;
  }
  .plx-card {
    border: 1px solid var(--border);
    background: var(--bg-card);
    border-radius: 10px;
    padding: 9px 11px;
    cursor: pointer;
    transition: border-color 0.14s ease, background 0.14s ease;
  }
  .plx-card:hover {
    border-color: var(--accent);
    background: var(--bg-hover);
  }
  .plx-card.sel {
    border-color: var(--accent);
    box-shadow: 0 0 0 1px var(--accent);
  }
  .plx-card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .plx-tag {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12.5px;
    font-weight: 700;
  }
  .plx-num {
    width: 18px;
    height: 18px;
    border-radius: 999px;
    background: var(--accent);
    color: #fff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
  }
  .plx-en {
    font-size: 11.5px;
    font-weight: 500;
    color: var(--muted);
  }
  .plx-meta {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .plx-picked {
    font-size: 11.5px;
    font-weight: 700;
    color: #10b981;
  }
  .plx-cnt {
    font-size: 11.5px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .plx-cnt.warn { color: #f59e0b; }
  .plx-cnt.over { color: #ef4444; font-weight: 700; }
  .plx-copy {
    border: 1px solid var(--border);
    background: var(--bg-sub);
    color: var(--text);
    border-radius: 6px;
    padding: 2px 7px;
    font-size: 11.5px;
    cursor: pointer;
  }
  .plx-copy:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .plx-body {
    font-size: 14px;
    line-height: 1.5;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .plx-note {
    margin-top: 5px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .plx-skel {
    height: 12px;
    border-radius: 6px;
    background: var(--border);
    opacity: 0.6;
    margin-top: 6px;
    animation: plx-pulse 1.2s ease-in-out infinite;
  }
  .plx-skel.short { width: 58%; }
  @keyframes plx-pulse {
    0%, 100% { opacity: 0.35; }
    50% { opacity: 0.75; }
  }
  .plx-foot {
    display: flex;
    justify-content: space-between;
    padding: 7px 12px;
    font-size: 11.5px;
    color: var(--muted);
    background: var(--bg-sub);
    border-top: 1px solid var(--border);
    border-radius: 0 0 13px 13px;
  }
`;
