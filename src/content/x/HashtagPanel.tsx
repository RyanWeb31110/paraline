import { hasHashtagInText, type HashtagCategory, type HashtagSuggestion } from '@/core/hashtags';
import { createTranslator } from '@/core/i18n';
import { xCharCount } from '@/core/parsers';
import type { UiLang } from '@/core/types';
import type { XTheme } from './TweetTranslator';

export const HASHTAG_PANEL_CSS = `
  :host {
    display: block;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", sans-serif;
  }
  * { box-sizing: border-box; }
  .plx-ht-wrap {
    --bg: #ffffff;
    --card-bg: #f8fafc;
    --border: rgba(15, 23, 42, 0.12);
    --text: #0f172a;
    --muted: #64748b;
    --accent: #4f46e5;
    --accent-soft: rgba(79, 70, 229, 0.11);
    --accent-border: rgba(79, 70, 229, 0.42);
    --skel: rgba(148, 163, 184, 0.24);
    margin: 0;
    padding: 11px 13px 12px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    box-shadow: 0 14px 38px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
    max-height: min(360px, 60vh);
    overflow-y: auto;
    animation: plx-ht-in 0.14s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .plx-ht-wrap[data-theme="dim"] {
    --bg: #15202b;
    --card-bg: #1e2d3d;
    --border: rgba(255, 255, 255, 0.13);
    --text: #f7f9f9;
    --muted: #8b98a5;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.18);
    --accent-border: rgba(129, 140, 248, 0.50);
    --skel: rgba(139, 152, 165, 0.24);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.36);
  }
  .plx-ht-wrap[data-theme="dark"] {
    --bg: #0f1115;
    --card-bg: #16181c;
    --border: rgba(255, 255, 255, 0.13);
    --text: #e7e9ea;
    --muted: #71767b;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.18);
    --accent-border: rgba(129, 140, 248, 0.50);
    --skel: rgba(113, 118, 123, 0.28);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.48);
  }
  @keyframes plx-ht-in {
    from { opacity: 0; transform: translateY(-4px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .plx-ht-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 6px;
  }
  .plx-ht-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    color: var(--text);
  }
  .plx-ht-engine {
    font-size: 11px;
    font-weight: 500;
    color: var(--muted);
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--card-bg);
    border: 1px solid var(--border);
  }
  .plx-ht-head-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .plx-ht-chars {
    font-size: 11.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--muted);
  }
  .plx-ht-chars.warn { color: #f59e0b; }
  .plx-ht-chars.over { color: #ef4444; }
  .plx-ht-icon-btn {
    border: 1px solid var(--border);
    background: var(--card-bg);
    color: var(--text);
    font-size: 11.5px;
    font-weight: 600;
    padding: 3px 9px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 0.12s ease, border-color 0.12s ease;
  }
  .plx-ht-icon-btn:hover:not(:disabled) {
    background: var(--accent-soft);
    border-color: var(--accent-border);
    color: var(--accent);
  }
  .plx-ht-icon-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .plx-ht-close {
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 17px;
    line-height: 1;
    padding: 2px 6px;
    border-radius: 6px;
    cursor: pointer;
  }
  .plx-ht-close:hover {
    background: var(--card-bg);
    color: var(--text);
  }
  .plx-ht-sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 9px;
    font-size: 11.5px;
    color: var(--muted);
  }
  .plx-ht-selected-pill {
    font-size: 11px;
    font-weight: 700;
    color: var(--accent);
    background: var(--accent-soft);
    padding: 1px 7px;
    border-radius: 999px;
  }
  .plx-ht-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }
  .plx-ht-chip {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    padding: 6px 10px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: var(--card-bg);
    color: var(--text);
    cursor: pointer;
    text-align: left;
    transition: background 0.12s ease, border-color 0.12s ease, transform 0.1s ease;
  }
  .plx-ht-chip:hover {
    border-color: var(--accent-border);
    background: var(--accent-soft);
    transform: translateY(-1px);
  }
  .plx-ht-chip.active {
    border-color: var(--accent);
    background: var(--accent-soft);
    box-shadow: 0 0 0 1px var(--accent-border);
  }
  .plx-ht-chip-top {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 12.5px;
    font-weight: 700;
    line-height: 1.25;
  }
  .plx-ht-chip.active .plx-ht-tag {
    color: var(--accent);
  }
  .plx-ht-check {
    font-size: 11px;
    color: #10b981;
    font-weight: 800;
  }
  .plx-ht-reason {
    font-size: 10.5px;
    color: var(--muted);
    line-height: 1.25;
  }
  .plx-ht-skels {
    display: flex;
    flex-wrap: wrap;
    gap: 7px;
  }
  .plx-ht-skel {
    height: 40px;
    border-radius: 10px;
    background: var(--skel);
    animation: plx-ht-pulse 1.1s ease-in-out infinite;
  }
  @keyframes plx-ht-pulse {
    0%, 100% { opacity: 0.45; }
    50% { opacity: 0.92; }
  }
  .plx-ht-err {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 8px 10px;
    border-radius: 9px;
    background: rgba(239, 68, 68, 0.10);
    color: #ef4444;
    font-size: 12px;
  }
`;

function categoryIcon(cat: HashtagCategory): string {
  if (cat === 'broad') return '🔥';
  if (cat === 'entity') return '🏷️';
  return '🎯';
}

export interface HashtagPanelProps {
  uiLang: UiLang;
  theme: XTheme;
  currentText: string;
  tags: HashtagSuggestion[];
  engine: string;
  loading: boolean;
  error: string;
  onToggleTag: (tag: string) => void;
  onRegenerate: () => void;
  onClose: () => void;
}

export function HashtagPanel(props: HashtagPanelProps) {
  const t = createTranslator(props.uiLang);
  const chars = xCharCount(props.currentText);
  const charCls = chars > 280 ? 'over' : chars >= 250 ? 'warn' : '';
  const selectedCount = props.tags.filter((it) => hasHashtagInText(props.currentText, it.tag)).length;

  return (
    <div class="plx-ht-wrap" data-theme={props.theme}>
      <div class="plx-ht-head">
        <span class="plx-ht-title">
          <span>#</span>
          <span>{t('xHashtagTitle')}</span>
          {props.engine && <span class="plx-ht-engine">{props.engine}</span>}
        </span>
        <div class="plx-ht-head-right">
          <span class={`plx-ht-chars ${charCls}`}>{chars}/280</span>
          <button
            type="button"
            class="plx-ht-icon-btn"
            disabled={props.loading}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              props.onRegenerate();
            }}
          >
            {props.loading ? t('xHashtagLoading') : t('xHashtagRefresh')}
          </button>
          <button
            type="button"
            class="plx-ht-close"
            aria-label="Close"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              props.onClose();
            }}
          >
            ×
          </button>
        </div>
      </div>

      <div class="plx-ht-sub">
        <span>{t('xHashtagHint')}</span>
        {selectedCount > 0 && <span class="plx-ht-selected-pill">{t('xHashtagSelected', { n: selectedCount })}</span>}
      </div>

      {props.loading && props.tags.length === 0 ? (
        <div class="plx-ht-skels">
          {[96, 128, 108, 118, 92, 124, 104].map((w, i) => (
            <div key={i} class="plx-ht-skel" style={{ width: `${w}px` }} />
          ))}
        </div>
      ) : props.error ? (
        <div class="plx-ht-err">
          <span>{props.error}</span>
          <button
            type="button"
            class="plx-ht-icon-btn"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              props.onRegenerate();
            }}
          >
            {t('xHashtagRetry')}
          </button>
        </div>
      ) : (
        <div class="plx-ht-grid">
          {props.tags.map((item) => {
            const active = hasHashtagInText(props.currentText, item.tag);
            return (
              <button
                key={item.tag}
                type="button"
                class={`plx-ht-chip${active ? ' active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  props.onToggleTag(item.tag);
                }}
              >
                <span class="plx-ht-chip-top">
                  <span>{categoryIcon(item.category)}</span>
                  <span class="plx-ht-tag">{item.tag}</span>
                  {active && <span class="plx-ht-check">✓</span>}
                </span>
                {item.reason && <span class="plx-ht-reason">{item.reason}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
