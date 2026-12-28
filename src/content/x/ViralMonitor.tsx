import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings, UiLang } from '@/core/types';
import type { XTheme } from './TweetTranslator';
import { findTweetActionBar, findTweetArticles } from './xDom';
import { xTweetStore, type XTweetRecord } from './xStore';
import {
  cleanTweetCanonicalUrl,
  computeTweetMetrics,
  extractArticleStatusInfo,
  formatAgeShort,
  formatCompactNumber,
  parseCompactCount,
  snowflakeToMs,
  type TweetMetrics,
} from './xUtils';

const BADGE_CSS = `
  :host {
    display: inline-flex;
    align-items: center;
    align-self: center;
    vertical-align: middle;
    margin-left: auto;
    margin-right: 6px;
    padding-left: 8px;
    flex-shrink: 0;
    position: relative;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    line-height: 1;
  }
  .plx-vm-row {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    position: relative;
  }
  .plx-vm-pill {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.25;
    white-space: nowrap;
    cursor: default;
    border: 1px solid transparent;
    transition: transform 0.12s ease, opacity 0.15s ease;
  }
  .plx-vm-pill.normal {
    background: rgba(16, 185, 129, 0.11);
    color: #059669;
    border-color: rgba(16, 185, 129, 0.22);
  }
  .plx-vm-pill.rising {
    background: rgba(245, 158, 11, 0.13);
    color: #d97706;
    border-color: rgba(245, 158, 11, 0.28);
  }
  .plx-vm-pill.viral {
    background: rgba(239, 68, 68, 0.13);
    color: #dc2626;
    border-color: rgba(239, 68, 68, 0.30);
  }
  .plx-vm-row[data-theme="dim"] .plx-vm-pill.normal,
  .plx-vm-row[data-theme="dark"] .plx-vm-pill.normal {
    background: rgba(16, 185, 129, 0.16);
    color: #34d399;
  }
  .plx-vm-row[data-theme="dim"] .plx-vm-pill.rising,
  .plx-vm-row[data-theme="dark"] .plx-vm-pill.rising {
    background: rgba(245, 158, 11, 0.18);
    color: #fbbf24;
  }
  .plx-vm-row[data-theme="dim"] .plx-vm-pill.viral,
  .plx-vm-row[data-theme="dark"] .plx-vm-pill.viral {
    background: rgba(239, 68, 68, 0.20);
    color: #f87171;
  }
  .plx-vm-golden {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 6px;
    border-radius: 999px;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
    background: linear-gradient(135deg, rgba(79, 70, 229, 0.15), rgba(6, 182, 212, 0.18));
    color: #4f46e5;
    border: 1px solid rgba(79, 70, 229, 0.30);
  }
  .plx-vm-row[data-theme="dim"] .plx-vm-golden,
  .plx-vm-row[data-theme="dark"] .plx-vm-golden {
    background: linear-gradient(135deg, rgba(129, 140, 248, 0.22), rgba(34, 211, 238, 0.20));
    color: #a5b4fc;
    border-color: rgba(129, 140, 248, 0.38);
  }
  .plx-vm-tip {
    display: none;
    position: absolute;
    right: 0;
    top: calc(100% + 6px);
    z-index: 2147483640;
    min-width: 210px;
    padding: 9px 11px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.97);
    color: #0f172a;
    border: 1px solid rgba(15, 23, 42, 0.12);
    box-shadow: 0 10px 28px rgba(15, 23, 42, 0.16);
    font-size: 11.5px;
    line-height: 1.45;
    pointer-events: none;
  }
  .plx-vm-row[data-theme="dim"] .plx-vm-tip {
    background: rgba(21, 32, 43, 0.97);
    color: #f7f9f9;
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  }
  .plx-vm-row[data-theme="dark"] .plx-vm-tip {
    background: rgba(18, 20, 24, 0.97);
    color: #e7e9ea;
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
  }
  .plx-vm-row:hover .plx-vm-tip {
    display: block;
  }
  .plx-vm-tip-grid {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 3px 12px;
  }
  .plx-vm-tip-k {
    opacity: 0.72;
  }
  .plx-vm-tip-v {
    font-weight: 600;
    text-align: right;
  }
  .plx-vm-tip-note {
    margin-top: 6px;
    padding-top: 5px;
    border-top: 1px solid rgba(128, 128, 128, 0.22);
    font-size: 10.5px;
    color: #6366f1;
    font-weight: 600;
  }
`;

const BOARD_CSS = `
  :host {
    position: fixed;
    right: 88px;
    bottom: 20px;
    z-index: 2147483630;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  * { box-sizing: border-box; }
  .plx-bd-fab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid rgba(79, 70, 229, 0.26);
    background: rgba(255, 255, 255, 0.94);
    color: #0f172a;
    font-size: 12.5px;
    font-weight: 600;
    cursor: grab;
    user-select: none;
    touch-action: none;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
    backdrop-filter: blur(10px);
    -webkit-backdrop-filter: blur(10px);
    transition: transform 0.14s ease, box-shadow 0.14s ease;
  }
  .plx-bd-fab:active {
    cursor: grabbing;
  }
  .plx-bd-fab:hover {
    transform: translateY(-1px);
    box-shadow: 0 8px 24px rgba(79, 70, 229, 0.22);
  }
  .plx-bd-fab[data-theme="dim"],
  .plx-bd-fab[data-theme="dark"] {
    background: rgba(22, 27, 36, 0.92);
    color: #f1f5f9;
    border-color: rgba(129, 140, 248, 0.34);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
  }
  .plx-bd-dot {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #fff;
    font-size: 10.5px;
    font-weight: 700;
  }
  .plx-bd-panel {
    width: 348px;
    max-width: calc(100vw - 24px);
    max-height: min(460px, calc(100vh - 48px));
    display: flex;
    flex-direction: column;
    border-radius: 14px;
    overflow: hidden;
    background: rgba(255, 255, 255, 0.97);
    color: #0f172a;
    border: 1px solid rgba(15, 23, 42, 0.12);
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.20);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
  }
  .plx-bd-panel[data-theme="dim"] {
    background: rgba(21, 32, 43, 0.96);
    color: #f7f9f9;
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.50);
  }
  .plx-bd-panel[data-theme="dark"] {
    background: rgba(16, 18, 22, 0.96);
    color: #e7e9ea;
    border-color: rgba(255, 255, 255, 0.14);
    box-shadow: 0 16px 40px rgba(0, 0, 0, 0.60);
  }
  .plx-bd-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px 8px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.16);
    cursor: grab;
    user-select: none;
    touch-action: none;
  }
  .plx-bd-head:active {
    cursor: grabbing;
  }
  .plx-bd-title {
    font-size: 13px;
    font-weight: 700;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .plx-bd-close {
    border: none;
    background: transparent;
    color: inherit;
    opacity: 0.65;
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
    padding: 2px 6px;
    border-radius: 6px;
  }
  .plx-bd-close:hover {
    opacity: 1;
    background: rgba(128, 128, 128, 0.16);
  }
  .plx-bd-tabs {
    display: flex;
    gap: 6px;
    padding: 8px 10px;
    border-bottom: 1px solid rgba(128, 128, 128, 0.14);
  }
  .plx-bd-tab {
    flex: 1;
    border: 1px solid rgba(128, 128, 128, 0.22);
    background: transparent;
    color: inherit;
    font-size: 11.5px;
    font-weight: 600;
    padding: 5px 6px;
    border-radius: 8px;
    cursor: pointer;
    opacity: 0.78;
    transition: all 0.12s ease;
  }
  .plx-bd-tab.active {
    opacity: 1;
    background: linear-gradient(135deg, rgba(79, 70, 229, 0.16), rgba(6, 182, 212, 0.16));
    border-color: rgba(79, 70, 229, 0.45);
    color: #6366f1;
  }
  .plx-bd-panel[data-theme="dim"] .plx-bd-tab.active,
  .plx-bd-panel[data-theme="dark"] .plx-bd-tab.active {
    color: #a5b4fc;
  }
  .plx-bd-list {
    overflow-y: auto;
    padding: 6px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .plx-bd-empty {
    padding: 28px 16px;
    text-align: center;
    font-size: 12px;
    opacity: 0.65;
  }
  .plx-bd-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 9px;
    border-radius: 9px;
    border: 1px solid transparent;
    cursor: pointer;
    text-align: left;
    background: transparent;
    color: inherit;
    width: 100%;
    transition: background 0.12s ease, border-color 0.12s ease;
  }
  .plx-bd-item:hover {
    background: rgba(99, 102, 241, 0.08);
    border-color: rgba(99, 102, 241, 0.22);
  }
  .plx-bd-item-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .plx-bd-author {
    font-size: 12px;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }
  .plx-bd-handle {
    font-weight: 400;
    opacity: 0.62;
    margin-left: 4px;
    font-size: 11px;
  }
  .plx-bd-vel {
    font-size: 11.5px;
    font-weight: 700;
    white-space: nowrap;
    flex-shrink: 0;
  }
  .plx-bd-vel.viral { color: #ef4444; }
  .plx-bd-vel.rising { color: #f59e0b; }
  .plx-bd-vel.normal { color: #10b981; }
  .plx-bd-snippet {
    font-size: 11.5px;
    opacity: 0.82;
    line-height: 1.38;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .plx-bd-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 10.5px;
    opacity: 0.68;
  }
  .plx-bd-tag {
    padding: 1px 5px;
    border-radius: 999px;
    font-weight: 700;
    background: rgba(79, 70, 229, 0.16);
    color: #6366f1;
    opacity: 1;
  }
  .plx-bd-panel[data-theme="dim"] .plx-bd-tag,
  .plx-bd-panel[data-theme="dark"] .plx-bd-tag {
    color: #a5b4fc;
  }
`;

function VelocityBadgeView({
  uiLang,
  theme,
  rec,
  metrics,
}: {
  uiLang: UiLang;
  theme: XTheme;
  rec: XTweetRecord;
  metrics: TweetMetrics;
}) {
  const t = createTranslator(uiLang);
  const icon = metrics.tier === 'viral' ? '🔥' : metrics.tier === 'rising' ? '🚀' : '🌱';

  return (
    <span class="plx-vm-row" data-theme={theme}>
      <span class={`plx-vm-pill ${metrics.tier}`}>
        <span>{icon}</span>
        <span>{formatCompactNumber(metrics.viewsPerHour)}/h</span>
      </span>
      {metrics.isGoldenWindow && <span class="plx-vm-golden">🎯 {t('xGoldenWindow')}</span>}
      <div class="plx-vm-tip">
        <div class="plx-vm-tip-grid">
          <span class="plx-vm-tip-k">{t('xBoardScore')}</span>
          <span class="plx-vm-tip-v">{metrics.viralScore} / 100</span>
          <span class="plx-vm-tip-k">{t('xBoardViews')}</span>
          <span class="plx-vm-tip-v">{formatCompactNumber(rec.views)}</span>
          <span class="plx-vm-tip-k">{t('xBoardAge')}</span>
          <span class="plx-vm-tip-v">{formatAgeShort(metrics.ageHours)}</span>
          <span class="plx-vm-tip-k">{t('xBoardEngagement')}</span>
          <span class="plx-vm-tip-v">{(metrics.engagementRate * 100).toFixed(1)}%</span>
          <span class="plx-vm-tip-k">{t('xBoardBookmarks')}</span>
          <span class="plx-vm-tip-v">{formatCompactNumber(rec.bookmarks)}</span>
        </div>
        {metrics.isGoldenWindow && <div class="plx-vm-tip-note">🎯 {t('xGoldenWindowHint')}</div>}
      </div>
    </span>
  );
}

type BoardTab = 'all' | 'golden' | 'bookmarks';

interface RankedEntry {
  rec: XTweetRecord;
  metrics: TweetMetrics;
  onPage: boolean;
}

function LeaderboardView({
  uiLang,
  theme,
  open,
  tab,
  entries,
  goldenCount,
  onToggle,
  onChangeTab,
  onSelect,
}: {
  uiLang: UiLang;
  theme: XTheme;
  open: boolean;
  tab: BoardTab;
  entries: RankedEntry[];
  goldenCount: number;
  onToggle: () => void;
  onChangeTab: (t: BoardTab) => void;
  onSelect: (rec: XTweetRecord) => void;
}) {
  const t = createTranslator(uiLang);

  if (!open) {
    return (
      <button type="button" class="plx-bd-fab" data-theme={theme} onClick={onToggle}>
        <span>🔥</span>
        <span>{t('xBoardTitle')}</span>
        {goldenCount > 0 && <span class="plx-bd-dot">🎯{goldenCount}</span>}
      </button>
    );
  }

  return (
    <div class="plx-bd-panel" data-theme={theme}>
      <div class="plx-bd-head">
        <span class="plx-bd-title">🔥 {t('xBoardTitle')}</span>
        <button type="button" class="plx-bd-close" onClick={onToggle} aria-label="Close">
          ×
        </button>
      </div>
      <div class="plx-bd-tabs">
        <button type="button" class={`plx-bd-tab${tab === 'all' ? ' active' : ''}`} onClick={() => onChangeTab('all')}>
          {t('xBoardTabAll')}
        </button>
        <button
          type="button"
          class={`plx-bd-tab${tab === 'golden' ? ' active' : ''}`}
          onClick={() => onChangeTab('golden')}
        >
          🎯 {t('xBoardTabGolden')}
          {goldenCount > 0 ? ` (${goldenCount})` : ''}
        </button>
        <button
          type="button"
          class={`plx-bd-tab${tab === 'bookmarks' ? ' active' : ''}`}
          onClick={() => onChangeTab('bookmarks')}
        >
          {t('xBoardTabBookmarks')}
        </button>
      </div>
      <div class="plx-bd-list">
        {entries.length === 0 ? (
          <div class="plx-bd-empty">{t('xBoardEmpty')}</div>
        ) : (
          entries.map(({ rec, metrics, onPage }) => {
            const icon = metrics.tier === 'viral' ? '🔥' : metrics.tier === 'rising' ? '🚀' : '🌱';
            return (
              <button key={rec.id} type="button" class="plx-bd-item" onClick={() => onSelect(rec)}>
                <div class="plx-bd-item-top">
                  <span class="plx-bd-author">
                    {onPage ? '● ' : ''}
                    {rec.authorName || rec.authorHandle || 'X'}
                    {rec.authorHandle && <span class="plx-bd-handle">@{rec.authorHandle}</span>}
                  </span>
                  <span class={`plx-bd-vel ${metrics.tier}`}>
                    {icon} {formatCompactNumber(metrics.viewsPerHour)}/h
                  </span>
                </div>
                {rec.fullText && <div class="plx-bd-snippet">{rec.fullText.replace(/https?:\/\/t\.co\/\S+/g, '').trim()}</div>}
                <div class="plx-bd-meta">
                  <span>{formatAgeShort(metrics.ageHours)}</span>
                  <span>👁 {formatCompactNumber(rec.views)}</span>
                  <span>🔖 {formatCompactNumber(rec.bookmarks)}</span>
                  <span>★ {metrics.viralScore}</span>
                  {metrics.isGoldenWindow && <span class="plx-bd-tag">🎯 {t('xGoldenWindow')}</span>}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

function parseDomViewsForArticle(article: HTMLElement): number {
  // 1. Direct /analytics link in tweet action bar (present in both Classic and New Tailwind X)
  const analyticsLinks = [...article.querySelectorAll<HTMLAnchorElement>('a[href*="/analytics"]')].filter(
    (a) => a.closest('article') === article,
  );
  for (const a of analyticsLinks) {
    const label = a.getAttribute('aria-label') || a.innerText || a.textContent || '';
    const v = parseCompactCount(label);
    if (v > 0) return v;
  }

  // 2. Action bar [role="group"] aria-label (e.g. "78 replies, 10 reposts, 118 likes, 30 bookmarks, 12500 views" or Chinese equivalent)
  const groups = [...article.querySelectorAll<HTMLElement>('[role="group"]')].filter(
    (g) => g.closest('article') === article,
  );
  for (let i = groups.length - 1; i >= 0; i--) {
    const aria = groups[i].getAttribute('aria-label') || '';
    if (!aria) continue;
    const m = aria.match(/([\d.,]+\s*[KMBkmb万萬亿億]?)\s*(?:views?|次查看|次瀏覽|次浏览|件の表示|조회)/i);
    if (m) {
      const v = parseCompactCount(m[1]);
      if (v > 0) return v;
    }
  }
  return 0;
}

function findTopMoreButton(article: HTMLElement): HTMLElement | null {
  const caret = article.querySelector<HTMLElement>('[data-testid="caret"]');
  if (caret && caret.closest('article') === article) return caret;

  const actionGroups = new Set(
    [...article.querySelectorAll<HTMLElement>('[role="group"]')].filter((g) => g.closest('article') === article),
  );
  const artRect = article.getBoundingClientRect();

  const candidates = [...article.querySelectorAll<HTMLButtonElement>('button')].filter((b) => {
    if (b.closest('[data-paraline-ignore]')) return false;
    if (b.closest('article') !== article) return false;
    for (const g of actionGroups) {
      if (g.contains(b)) return false;
    }
    const r = b.getBoundingClientRect();
    // Must be visible and located in the top header band of the tweet
    if (r.width === 0 && r.height === 0) return true; // allow JSDOM/unlaid-out fallback
    return r.top - artRect.top <= 88;
  });

  if (candidates.length === 0) return null;

  // Prefer the rightmost button matching a localized "More" aria-label
  const byAria = candidates.filter((b) => /more|更多|もっと見る|더 보기/i.test((b.getAttribute('aria-label') || '').trim()));
  const pool = byAria.length > 0 ? byAria : candidates.filter((b) => !b.textContent?.trim() && Boolean(b.querySelector('svg')));
  if (pool.length === 0) return null;

  // Always pick the visually rightmost button in the top header band
  pool.sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
  return pool[0];
}

function findHeaderRightAnchor(
  article: HTMLElement,
  timeLink: HTMLAnchorElement,
): { target: HTMLElement; position: 'beforebegin' | 'beforeend' } {
  const rightBtn = findTopMoreButton(article);
  if (rightBtn) {
    let headerRow: HTMLElement | null = rightBtn.parentElement;
    for (let i = 0; headerRow && headerRow !== article && i < 6; i++, headerRow = headerRow.parentElement) {
      if (headerRow.querySelector('[role="group"], div[lang][dir="auto"], p[lang][dir="auto"], [data-testid="tweetText"]')) {
        break;
      }
      if (headerRow.querySelector('a[href^="/"]')) {
        let rightSlot: HTMLElement = rightBtn;
        while (rightSlot.parentElement && rightSlot.parentElement !== headerRow) {
          if (rightSlot.parentElement.querySelector('a[href^="/"]')) break;
          rightSlot = rightSlot.parentElement;
        }
        return { target: rightSlot, position: 'beforebegin' };
      }
    }
    return { target: rightBtn, position: 'beforebegin' };
  }

  // Fallback (nested quote tweet without a "..." button): append flush-right at the end of the quote header row
  let quoteRow: HTMLElement = timeLink.parentElement || timeLink;
  if (
    quoteRow.parentElement &&
    quoteRow.parentElement !== article &&
    !quoteRow.parentElement.querySelector('div[lang][dir="auto"], [data-testid="tweetText"]')
  ) {
    quoteRow = quoteRow.parentElement;
  }
  return { target: quoteRow, position: 'beforeend' };
}

function findBookmarkButton(article: HTMLElement): HTMLButtonElement | null {
  const direct = article.querySelector<HTMLButtonElement>('[data-testid="bookmark"], [data-testid="removeBookmark"]');
  if (direct && direct.closest('article') === article) return direct;

  const actionGroup = findTweetActionBar(article);
  if (!actionGroup) return null;

  const btns = [...actionGroup.querySelectorAll<HTMLButtonElement>('button')];
  const byAria = btns.find((b) => /bookmark|書籤|书签|ブックマーク|북마크/i.test(b.getAttribute('aria-label') || ''));
  return byAria || null;
}

export class XViralMonitor {
  private settings: AppSettings;
  private getTheme: () => XTheme;
  private badgeByArticle = new WeakMap<HTMLElement, { host: HTMLElement; mount: HTMLElement; id: string }>();
  private mountedBadges = new Set<HTMLElement>();
  private mountedBmCounts = new Set<HTMLElement>();
  private articleById = new Map<string, HTMLElement>();
  private boardHost: HTMLElement | null = null;
  private boardMount: HTMLElement | null = null;
  private boardOpen = false;
  private boardTab: BoardTab = 'all';
  private mo: MutationObserver | null = null;
  private scanTimer: number | null = null;
  private unsubStore: (() => void) | null = null;

  constructor(settings: AppSettings, getTheme: () => XTheme) {
    this.settings = settings;
    this.getTheme = getTheme;
  }

  start() {
    if (!this.unsubStore) {
      this.unsubStore = xTweetStore.subscribe(() => this.scheduleScan());
    }
    if (!this.mo) {
      this.mo = new MutationObserver(() => this.scheduleScan());
      this.mo.observe(document.body, { childList: true, subtree: true });
    }
    this.scan();
  }

  updateSettings(next: AppSettings) {
    const prev = this.settings.xComposer.viralMonitor;
    this.settings = next;
    if (!next.xComposer.viralMonitor) {
      this.teardown();
      return;
    }
    if (!prev || this.boardHost) {
      this.scan();
    }
  }

  private scheduleScan() {
    if (this.scanTimer) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, 260);
  }

  private teardown() {
    window.removeEventListener('resize', this.onResizeBound);
    for (const h of this.mountedBadges) h.remove();
    this.mountedBadges.clear();
    for (const b of this.mountedBmCounts) b.remove();
    this.mountedBmCounts.clear();
    this.boardHost?.remove();
    this.boardHost = null;
    this.boardMount = null;
    this.articleById.clear();
  }

  private boardPos: { right: number; bottom: number } = (() => {
    try {
      const raw = localStorage.getItem('paraline_x_board_pos');
      if (raw) {
        const p = JSON.parse(raw) as { right?: number; bottom?: number };
        if (typeof p.right === 'number' && typeof p.bottom === 'number' && Number.isFinite(p.right) && Number.isFinite(p.bottom)) {
          return { right: p.right, bottom: p.bottom };
        }
      }
    } catch {}
    // Default sits cleanly to the left of X's bottom-right Grok & DM floating dock buttons
    return { right: 88, bottom: 20 };
  })();
  private boardDragged = false;
  private onResizeBound = () => this.applyBoardPosition();

  private applyBoardPosition() {
    const host = this.boardHost;
    if (!host || !host.isConnected) return;
    const rect = host.getBoundingClientRect();
    const w = rect.width || (this.boardOpen ? 348 : 168);
    const h = rect.height || (this.boardOpen ? 320 : 36);
    const maxRight = Math.max(12, window.innerWidth - w - 12);
    const maxBottom = Math.max(12, window.innerHeight - h - 12);
    const right = Math.max(12, Math.min(maxRight, Math.round(this.boardPos.right)));
    const bottom = Math.max(12, Math.min(maxBottom, Math.round(this.boardPos.bottom)));
    host.style.position = 'fixed';
    host.style.right = `${right}px`;
    host.style.bottom = `${bottom}px`;
    host.style.zIndex = '2147483630';
  }

  private bindBoardDrag(host: HTMLElement, shadow: ShadowRoot) {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let initRight = 0;
    let initBottom = 0;

    shadow.addEventListener('pointerdown', (ev) => {
      const e = ev as PointerEvent;
      if (e.button !== 0) return;
      const target = e.target as Element | null;
      if (!target) return;
      // Drag via the collapsed pill OR the expanded panel header (not close/tab/item buttons)
      if (target.closest('.plx-bd-close')) return;
      const handle = target.closest('.plx-bd-fab, .plx-bd-head');
      if (!handle) return;

      dragging = true;
      moved = false;
      this.boardDragged = false;
      startX = e.clientX;
      startY = e.clientY;
      const cs = getComputedStyle(host);
      initRight = parseFloat(cs.right) || this.boardPos.right;
      initBottom = parseFloat(cs.bottom) || this.boardPos.bottom;

      const onMove = (me: PointerEvent) => {
        if (!dragging) return;
        const dx = me.clientX - startX;
        const dy = me.clientY - startY;
        if (!moved && Math.hypot(dx, dy) >= 5) {
          moved = true;
          this.boardDragged = true;
        }
        if (!moved) return;
        this.boardPos = {
          right: initRight - dx,
          bottom: initBottom - dy,
        };
        this.applyBoardPosition();
      };

      const onUp = () => {
        if (!dragging) return;
        dragging = false;
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointercancel', onUp, true);
        if (moved) {
          const csEnd = getComputedStyle(host);
          this.boardPos = {
            right: Math.round(parseFloat(csEnd.right) || this.boardPos.right),
            bottom: Math.round(parseFloat(csEnd.bottom) || this.boardPos.bottom),
          };
          try {
            localStorage.setItem('paraline_x_board_pos', JSON.stringify(this.boardPos));
          } catch {}
          window.setTimeout(() => {
            this.boardDragged = false;
          }, 80);
        }
      };

      window.addEventListener('pointermove', onMove, true);
      window.addEventListener('pointerup', onUp, true);
      window.addEventListener('pointercancel', onUp, true);
    });
  }

  private ensureBoard() {
    if (!this.boardHost || !this.boardHost.isConnected || !this.boardMount) {
      const host = document.createElement('div');
      host.className = 'plx-bd-host';
      host.setAttribute('data-paraline-ignore', '1');
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = BOARD_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);
      document.body.appendChild(host);
      this.boardHost = host;
      this.boardMount = mount;
      this.bindBoardDrag(host, shadow);
      window.addEventListener('resize', this.onResizeBound);
    }
    this.renderBoard();
    this.applyBoardPosition();
  }

  private renderBoard() {
    if (!this.boardMount || !this.boardHost?.isConnected) return;
    const now = Date.now();
    const all: RankedEntry[] = [];
    for (const rec of xTweetStore.getAll()) {
      const metrics = computeTweetMetrics(rec, now);
      if (!metrics) continue;
      const art = this.articleById.get(rec.id);
      all.push({ rec, metrics, onPage: Boolean(art && art.isConnected) });
    }

    const goldenCount = all.filter((e) => e.metrics.isGoldenWindow).length;
    let filtered = all;
    if (this.boardTab === 'golden') {
      filtered = all.filter((e) => e.metrics.isGoldenWindow).sort((a, b) => b.metrics.viewsPerHour - a.metrics.viewsPerHour);
    } else if (this.boardTab === 'bookmarks') {
      filtered = all.filter((e) => e.rec.bookmarks > 0).sort((a, b) => b.rec.bookmarks - a.rec.bookmarks);
    } else {
      filtered = [...all].sort((a, b) => b.metrics.viewsPerHour - a.metrics.viewsPerHour);
    }

    render(
      <LeaderboardView
        uiLang={this.settings.uiLang}
        theme={this.getTheme()}
        open={this.boardOpen}
        tab={this.boardTab}
        entries={filtered.slice(0, 25)}
        goldenCount={goldenCount}
        onToggle={() => {
          if (this.boardDragged) return;
          this.boardOpen = !this.boardOpen;
          this.renderBoard();
          window.requestAnimationFrame(() => this.applyBoardPosition());
        }}
        onChangeTab={(nextTab) => {
          this.boardTab = nextTab;
          this.renderBoard();
        }}
        onSelect={(rec) => {
          const art = this.articleById.get(rec.id);
          if (art && art.isConnected) {
            art.scrollIntoView({ behavior: 'smooth', block: 'center' });
            const prevOutline = art.style.outline;
            const prevRadius = art.style.borderRadius;
            art.style.outline = '2px solid #6366f1';
            art.style.borderRadius = '12px';
            window.setTimeout(() => {
              art.style.outline = prevOutline;
              art.style.borderRadius = prevRadius;
            }, 1800);
          } else {
            window.open(cleanTweetCanonicalUrl(rec.authorHandle, rec.id), '_blank', 'noopener');
          }
        }}
      />,
      this.boardMount,
    );
  }

  private syncBookmarkCount(article: HTMLElement, bookmarks: number) {
    if (bookmarks <= 0) return;
    const btn = findBookmarkButton(article);
    if (!btn) return;
    // Skip if X already shows a numeric count inside the bookmark button
    const existingOwn = btn.querySelector<HTMLElement>('.plx-bm-count');
    const nativeText = (btn.textContent || '').replace(existingOwn?.textContent || '', '').trim();
    if (/\d/.test(nativeText)) {
      existingOwn?.remove();
      return;
    }

    const formatted = formatCompactNumber(bookmarks);
    if (existingOwn) {
      if (existingOwn.textContent !== formatted) existingOwn.textContent = formatted;
      return;
    }
    const span = document.createElement('span');
    span.className = 'plx-bm-count';
    span.setAttribute('data-paraline-ignore', '1');
    span.textContent = formatted;
    span.style.cssText =
      'font-size:12px;font-weight:500;margin-left:3px;opacity:0.78;font-variant-numeric:tabular-nums;pointer-events:none;';
    btn.appendChild(span);
    this.mountedBmCounts.add(span);
  }

  scan() {
    if (!this.settings.xComposer.viralMonitor) return;

    const now = Date.now();
    this.articleById.clear();

    for (const h of [...this.mountedBadges]) {
      if (!h.isConnected) this.mountedBadges.delete(h);
    }
    for (const b of [...this.mountedBmCounts]) {
      if (!b.isConnected) this.mountedBmCounts.delete(b);
    }

    const articles = findTweetArticles();
    for (const article of articles) {
      const info = extractArticleStatusInfo(article);
      if (!info) continue;
      this.articleById.set(info.id, article);

      const domViews = parseDomViewsForArticle(article);
      let rec = xTweetStore.get(info.id);
      if (rec && domViews > rec.views) {
        rec = { ...rec, views: domViews };
        xTweetStore.ingest([rec]);
      } else if (!rec && domViews > 0) {
        const createdAtMs = snowflakeToMs(info.id);
        if (createdAtMs > 0) {
          rec = {
            id: info.id,
            authorName: info.handle,
            authorHandle: info.handle,
            createdAtMs,
            views: domViews,
            bookmarks: 0,
            likes: 0,
            retweets: 0,
            replies: 0,
            quotes: 0,
            fullText: '',
            urls: [],
            media: [],
            capturedAtMs: now,
          };
          xTweetStore.ingest([rec]);
        }
      }
      if (!rec) continue;

      this.syncBookmarkCount(article, rec.bookmarks);

      const metrics = computeTweetMetrics(rec, now);
      if (!metrics || !info.timeLink) continue;

      let state = this.badgeByArticle.get(article);
      if (!state || !state.host.isConnected) {
        const host = document.createElement('span');
        host.className = 'plx-vm-host';
        host.setAttribute('data-paraline-ignore', '1');
        // Inline host styles beat Tailwind Preflight (* { margin: 0 }) which overrides Shadow DOM :host rules
        host.style.cssText =
          'display:inline-flex;align-items:center;align-self:center;margin-left:auto;margin-right:4px;padding-left:6px;flex-shrink:0;position:relative;z-index:20;pointer-events:auto;';
        host.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
        });
        const shadow = host.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = BADGE_CSS;
        const mount = document.createElement('span');
        shadow.append(style, mount);
        const anchor = findHeaderRightAnchor(article, info.timeLink);
        anchor.target.insertAdjacentElement(anchor.position, host);
        state = { host, mount, id: info.id };
        this.badgeByArticle.set(article, state);
        this.mountedBadges.add(host);
      }

      render(
        <VelocityBadgeView uiLang={this.settings.uiLang} theme={this.getTheme()} rec={rec} metrics={metrics} />,
        state.mount,
      );
    }

    this.ensureBoard();
  }
}
