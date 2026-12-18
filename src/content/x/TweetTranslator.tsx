import { render } from 'preact';
import { makeProfileCacheTag } from '@/core/cache';
import { createTranslator } from '@/core/i18n';
import { isLikelyTargetLang } from '@/core/parsers';
import { resolveSceneProfile } from '@/core/storage';
import type { AppSettings, TargetLang, UiLang } from '@/core/types';
import {
  containsTweetText,
  findTweetArticles,
  findTweetScope,
  findTweetTextElements,
  isInsideTweetText,
} from './xDom';

export type XTheme = 'light' | 'dim' | 'dark';
type InlineKind = 'tweet' | 'bio' | 'card';

const USER_DESC_SEL = '[data-testid="UserDescription"]';
const USER_CELL_SEL = '[data-testid="UserCell"], [data-testid="HoverCard"]';
const CARD_WRAPPER_SEL = '[data-testid="card.wrapper"], [data-testid="twitterArticlePreview"], [data-testid="articlePreview"]';
const CARD_DETAIL_SEL = '[data-testid="card.layoutLarge.detail"], [data-testid="card.layoutSmall.detail"]';
const CARD_MEDIA_SEL =
  '[data-testid="article-cover-image"], [data-testid="card.layoutLarge.media"], [data-testid="card.layoutSmall.media"], [data-testid="tweetPhoto"], [data-testid="videoPlayer"]';
const ARTICLE_READ_SEL = '[data-testid="twitterArticleReadView"], [data-testid="longformRichTextComponent"]';
const ARTICLE_STYLE_ID = 'paraline-x-article-styles';

export function isNoiseCardLine(line: string): boolean {
  const s = line.trim();
  if (s.length < 2) return true;
  if (/^(?:(?:𝕏|X)\s*)?(?:article|articles|文章|記事|아티클|long-form)$/iu.test(s)) return true;
  if (/^(?:from\s+)?(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/\S*)?$/i.test(s)) return true;
  if (/^(?:show more|read more|learn more|open|subscribe|follow|顯示更多|显示更多|查看更多|閱讀更多|阅读更多)$/i.test(s)) {
    return true;
  }
  if (/^[\d.,\s]+(?:[KMB万萬億亿]|views?|likes?|replies?|reposts?|bookmarks?)?$/i.test(s)) return true;
  return false;
}

export function extractCardText(el: HTMLElement): string {
  const rawLines: string[] = [];
  let current = '';

  const flush = () => {
    const cleaned = current.replace(/[ \t]+/g, ' ').trim();
    if (cleaned) rawLines.push(cleaned);
    current = '';
  };

  const BLOCK_TAGS = new Set(['DIV', 'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'SECTION', 'ARTICLE', 'HEADER']);
  const SKIP_TAGS = new Set(['SVG', 'IMG', 'VIDEO', 'AUDIO', 'CANVAS', 'BUTTON', 'TIME', 'SCRIPT', 'STYLE']);

  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      current += node.nodeValue || '';
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elem = node as HTMLElement;
    if (SKIP_TAGS.has(elem.tagName)) return;
    if (
      elem.hasAttribute('data-paraline-ignore') ||
      elem.classList.contains('paraline-trans') ||
      elem.classList.contains('plx-art-trans') ||
      elem.classList.contains('plx-card-trans') ||
      elem.classList.contains('plx-tt-host')
    ) {
      return;
    }
    if (elem.matches(CARD_MEDIA_SEL)) return;
    if (elem.tagName === 'BR') {
      flush();
      return;
    }
    const isBlock = BLOCK_TAGS.has(elem.tagName);
    if (isBlock) flush();
    for (const child of elem.childNodes) walk(child);
    if (isBlock) flush();
  };

  walk(el);
  flush();

  const out: string[] = [];
  for (const line of rawLines) {
    if (isNoiseCardLine(line)) continue;
    if (out.length > 0 && out[out.length - 1] === line) continue;
    out.push(line);
  }
  return out.join('\n').trim();
}

function hasCardMedia(el: HTMLElement): boolean {
  return Boolean(el.matches(CARD_MEDIA_SEL) || el.querySelector(`${CARD_MEDIA_SEL}, img, video`));
}

function findCardTextAnchor(cardContainer: HTMLElement): HTMLElement {
  const explicitDetail = cardContainer.querySelector<HTMLElement>(CARD_DETAIL_SEL);
  if (explicitDetail && extractCardText(explicitDetail).length >= 8) {
    return explicitDetail;
  }

  // Descend to find the tightest container that holds all card text without wrapping cover media
  const fullText = extractCardText(cardContainer);
  if (!fullText) return cardContainer;

  let cur: HTMLElement = cardContainer;
  for (let depth = 0; depth < 6; depth++) {
    const children = Array.from(cur.children).filter(
      (c): c is HTMLElement =>
        c instanceof HTMLElement &&
        !c.hasAttribute('data-paraline-ignore') &&
        !c.classList.contains('plx-card-trans') &&
        !c.classList.contains('plx-tt-host'),
    );
    const matching = children.filter((c) => {
      const t = extractCardText(c);
      return t.length >= Math.max(8, Math.floor(fullText.length * 0.85));
    });
    if (matching.length === 1) {
      cur = matching[0];
      if (!hasCardMedia(cur)) return cur;
      continue;
    }
    // If current container holds both media and a non-media text wrapper, pick the text wrapper
    const textOnly = children.filter((c) => !hasCardMedia(c) && extractCardText(c).length >= 8);
    if (textOnly.length === 1 && extractCardText(textOnly[0]).length >= Math.floor(fullText.length * 0.75)) {
      return textOnly[0];
    }
    break;
  }
  return cur;
}

interface DetectedPreviewCard {
  scope: HTMLElement;
  container: HTMLElement;
  textAnchor: HTMLElement;
  text: string;
}

function findPreviewCards(targetLang: TargetLang): DetectedPreviewCard[] {
  const byScope = new Map<HTMLElement, DetectedPreviewCard>();

  const registerCandidate = (container: HTMLElement) => {
    if (!container.isConnected) return;
    if (container.closest('[contenteditable="true"]')) return;
    if (container.closest(ARTICLE_READ_SEL)) return;
    if (isInsideTweetText(container)) return;
    if (container.closest('[data-testid="User-Name"], [role="group"], [data-testid="socialContext"]')) return;
    if (container.querySelector('[data-testid="User-Name"], [role="group"], article') || containsTweetText(container)) return;

    const scope = findTweetScope(container);
    if (!scope || byScope.has(scope)) return;
    if (scope.closest(ARTICLE_READ_SEL) || scope.querySelector(ARTICLE_READ_SEL)) return;

    const textAnchor = findCardTextAnchor(container);
    const text = extractCardText(textAnchor);
    if (text.length < 12) return;
    if (!isTranslatableTweet(text, targetLang)) return;

    byScope.set(scope, { scope, container, textAnchor, text });
  };

  findTweetArticles().forEach((article) => {
    if (article.closest(ARTICLE_READ_SEL) || article.querySelector(ARTICLE_READ_SEL)) return;

    // 1. Explicit card / article preview testids
    article.querySelectorAll<HTMLElement>(CARD_WRAPPER_SEL).forEach((el) => {
      if (el.closest('article') !== article) return;
      registerCandidate(el);
    });

    // 2. X Article cover image or /article/ link cards (walk up to card wrapper inside scope)
    article.querySelectorAll<HTMLElement>('[data-testid="article-cover-image"], a[href*="/article/"]').forEach((marker) => {
      if (marker.closest('article') !== article) return;
      const scope = findTweetScope(marker);
      if (!scope || byScope.has(scope)) return;
      let cur: HTMLElement | null = marker;
      for (let step = 0; step < 5 && cur && cur !== scope; step++) {
        if (cur.querySelector('[data-testid="User-Name"], [role="group"], article') || containsTweetText(cur)) break;
        const txt = extractCardText(cur);
        if (txt.length >= 16) {
          registerCandidate(cur);
          if (byScope.has(scope)) break;
        }
        cur = cur.parentElement;
      }
    });

    // 3. Structural fallback: clickable preview card containers (e.g. X Articles rendered via div[role="link"] or <a href> without card.wrapper)
    article.querySelectorAll<HTMLElement>('div[role="link"], a[role="link"], a[href^="https://t.co/"], a[href^="http"]').forEach((box) => {
      if (box.closest('article') !== article) return;
      if (isInsideTweetText(box) || box.closest('[data-testid="User-Name"], [role="group"], [data-testid="socialContext"]')) {
        return;
      }
      if (box.querySelector('[data-testid="User-Name"], [role="group"], article') || containsTweetText(box)) return;
      const scope = findTweetScope(box);
      if (!scope || byScope.has(scope)) return;
      const raw = (box.innerText || '').trim();
      const hasArticleBadge = /(?:𝕏|X)\s*(?:文章|Article|記事|아티클)/i.test(raw);
      const hasCover = Boolean(box.querySelector('img'));
      if (!hasArticleBadge && !hasCover) return;
      registerCandidate(box);
    });

    // 4. Fallback via X Article cover badge text ("𝕏 文章" / "Article") in case wrapper lacks role="link"
    article.querySelectorAll<HTMLElement>('span, div').forEach((node) => {
      if (node.children.length > 2) return;
      if (node.closest('article') !== article) return;
      const txt = (node.textContent || '').trim();
      if (!/^(?:(?:𝕏|X)\s*)?(?:文章|Article|記事|아티클)$/iu.test(txt)) return;
      if (isInsideTweetText(node) || node.closest('[data-testid="User-Name"], [role="group"]')) return;
      const scope = findTweetScope(node);
      if (!scope || byScope.has(scope)) return;
      let cur: HTMLElement | null = node.parentElement;
      for (let step = 0; step < 6 && cur && cur !== scope; step++) {
        if (cur.querySelector('[data-testid="User-Name"], [role="group"], article') || containsTweetText(cur)) break;
        if (extractCardText(cur).length >= 16) {
          registerCandidate(cur);
          if (byScope.has(scope)) break;
        }
        cur = cur.parentElement;
      }
    });
  });

  return [...byScope.values()];
}

export function extractTweetText(el: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.nodeValue || '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elem = node as HTMLElement;
    if (
      elem.hasAttribute('data-paraline-ignore') ||
      elem.classList.contains('paraline-trans') ||
      elem.classList.contains('plx-art-trans')
    ) {
      return;
    }
    if (elem.tagName === 'CODE' && elem.closest('pre')) return;
    if (elem.tagName === 'PRE' || elem.classList.contains('longform-code-block')) return;
    if (elem.tagName === 'IMG') {
      const alt = elem.getAttribute('alt');
      if (alt) parts.push(alt);
      return;
    }
    if (elem.tagName === 'BR') {
      parts.push('\n');
      return;
    }
    for (const child of elem.childNodes) walk(child);
  };
  walk(el);
  return parts
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isTranslatableTweet(text: string, targetLang: TargetLang): boolean {
  if (text.length < 2) return false;
  // Strip URLs, @mentions, #hashtags to check if there is real prose to translate
  const core = text
    .replace(/https?:\/\/\S+/g, '')
    .replace(/@[\w.-]+/g, '')
    .replace(/#[\w\u00C0-\u024F\u4E00-\u9FFF]+/g, '')
    .trim();
  if (core.length < 2) return false;
  if (/^[\d\s.,:;!?/%$€¥£+\-–—()[\]{}↗→←↑↓•·|#@*+=<>~`'"\\]+$/.test(core)) return false;
  if (isLikelyTargetLang(core, targetLang)) return false;
  return true;
}

function findBioElements(): HTMLElement[] {
  const out: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  // 1. User profile page main bio
  document.querySelectorAll<HTMLElement>(USER_DESC_SEL).forEach((el) => {
    if (!seen.has(el) && !el.closest('[contenteditable="true"]')) {
      seen.add(el);
      out.push(el);
    }
  });

  // 2. Sidebar "Relevant people / Who to follow" UserCells & profile HoverCards
  document.querySelectorAll<HTMLElement>(USER_CELL_SEL).forEach((cell) => {
    if (cell.querySelector(USER_DESC_SEL)) return;
    const candidates = cell.querySelectorAll<HTMLElement>('div[dir="auto"]');
    for (const div of candidates) {
      if (seen.has(div)) continue;
      if (div.closest('[contenteditable="true"]')) continue;
      if (isInsideTweetText(div)) continue;
      if (div.closest('[data-testid="User-Name"]')) continue;
      if (div.closest('[data-testid="userFollowIndicator"]')) continue;
      if (div.closest('[data-testid$="-follow"], [data-testid$="-unfollow"]')) continue;
      if (div.closest('a')) continue;
      // Avoid outer wrappers that contain the name row or nested dir="auto" blocks
      if (div.querySelector('[data-testid="User-Name"], button, div[dir="auto"]')) continue;
      // Avoid button-label spans inside follow/subscribe controls
      const parentBtn = div.closest('button');
      if (parentBtn && parentBtn !== cell) continue;

      const txt = extractTweetText(div);
      if (txt.length < 4) continue;
      if (/^@[\w.-]+$/.test(txt)) continue;
      if (/^(Following|Follow|Follows you|Followers|Promoted|Subscribe|Subscribed)$/i.test(txt)) continue;

      seen.add(div);
      out.push(div);
    }
  });

  return out;
}

function ensureArticlePageStyles() {
  let style = document.getElementById(ARTICLE_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = ARTICLE_STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = `
    .plx-art-trans {
      display: block;
      margin-top: 6px;
      margin-bottom: 10px;
      padding: 6px 11px;
      border-left: 2.5px solid #6366f1;
      border-radius: 0 8px 8px 0;
      background: rgba(99, 102, 241, 0.06);
      font-size: 0.96em;
      font-weight: 400;
      font-style: normal;
      line-height: 1.62;
      color: inherit;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
      -webkit-user-select: text;
    }
    .plx-art-trans[data-theme="dim"] {
      background: rgba(129, 140, 248, 0.09);
      border-left-color: #818cf8;
    }
    .plx-art-trans[data-theme="dark"] {
      background: rgba(129, 140, 248, 0.10);
      border-left-color: #818cf8;
    }
    .plx-art-trans.heading {
      font-size: 0.68em;
      font-weight: 600;
      line-height: 1.4;
      padding: 5px 10px;
      margin-top: 6px;
    }
    .plx-art-trans.solo {
      margin-top: 4px;
      background: transparent;
      border-left-color: rgba(99, 102, 241, 0.45);
      padding: 2px 0 2px 10px;
      font-size: 1em;
    }
    .plx-art-trans.heading.solo {
      font-size: 0.92em;
      font-weight: 700;
    }
    .plx-art-trans.loading::after,
    .plx-card-trans.loading::after {
      content: " ▍";
      color: #6366f1;
      opacity: 0.6;
      animation: plx-art-blink 0.85s infinite;
    }
    .plx-card-trans {
      display: block;
      margin: 8px 12px 10px;
      padding: 8px 12px;
      border-left: 2.5px solid #6366f1;
      border-radius: 0 9px 9px 0;
      background: rgba(99, 102, 241, 0.065);
      font-size: 14px;
      font-weight: 400;
      font-style: normal;
      line-height: 1.56;
      color: #0f1419;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
      -webkit-user-select: text;
      cursor: text;
    }
    .plx-card-trans::first-line {
      font-weight: 600;
    }
    .plx-card-trans[data-theme="dim"] {
      color: #f7f9f9;
      background: rgba(129, 140, 248, 0.10);
      border-left-color: #818cf8;
    }
    .plx-card-trans[data-theme="dark"] {
      color: #e7e9ea;
      background: rgba(129, 140, 248, 0.11);
      border-left-color: #818cf8;
    }
    .plx-card-trans.solo {
      background: transparent;
      border-left-color: rgba(99, 102, 241, 0.45);
      padding: 4px 0 4px 10px;
    }
    @keyframes plx-art-blink {
      0%, 100% { opacity: 0.18; }
      50% { opacity: 0.82; }
    }
  `;
}

// ---------------- Shared Mini Icon ----------------
function ParalineMiniIcon({ size = 12 }: { size?: number }) {
  return (
    <svg class="plx-tt-ico" viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="plx-tt-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#4f46e5" />
          <stop offset="100%" stop-color="#06b6d4" />
        </linearGradient>
      </defs>
      <rect x="3" y="6" width="14" height="3.6" rx="1.8" fill="url(#plx-tt-grad)" />
      <rect x="7" y="14.4" width="14" height="3.6" rx="1.8" fill="url(#plx-tt-grad)" opacity="0.78" />
    </svg>
  );
}

// ---------------- 1. Inline Tweet & Bio Card ----------------
interface LinkedCardState {
  id: number;
  container: HTMLElement;
  textAnchor: HTMLElement;
  sourceText: string;
  translated: string;
  loading: boolean;
  transEl: HTMLElement | null;
}

interface TweetWidgetState {
  id: number;
  kind: InlineKind;
  el: HTMLElement;
  scope: HTMLElement | null;
  host: HTMLElement;
  mount: HTMLElement;
  sourceText: string;
  expanded: boolean;
  userCollapsed: boolean;
  hideOrig: boolean;
  loading: boolean;
  translated: string;
  engine: string;
  cached: boolean;
  error: string;
  copied: boolean;
  reqId: number;
  linkedCard: LinkedCardState | null;
}

interface TweetCardProps {
  uiLang: UiLang;
  kind: InlineKind;
  theme: XTheme;
  expanded: boolean;
  hideOrig: boolean;
  loading: boolean;
  translated: string;
  engine: string;
  cached: boolean;
  error: string;
  copied: boolean;
  onExpandOrTranslate: () => void;
  onToggleHideOrig: () => void;
  onCopy: () => void;
  onRetranslate: () => void;
  onCollapse: () => void;
}

function TweetTranslateCard({
  uiLang,
  kind,
  theme,
  expanded,
  hideOrig,
  loading,
  translated,
  engine,
  cached,
  error,
  copied,
  onExpandOrTranslate,
  onToggleHideOrig,
  onCopy,
  onRetranslate,
  onCollapse,
}: TweetCardProps) {
  const t = createTranslator(uiLang);
  const stopNav = (e: Event) => {
    e.stopPropagation();
  };

  if (!expanded) {
    const hasCached = Boolean(translated.trim());
    const btnLabel = hasCached
      ? t('xTweetExpandBtn')
      : kind === 'bio'
        ? t('xBioTranslateBtn')
        : kind === 'card'
          ? t('xCardTranslateBtn')
          : t('xTweetTranslateBtn');
    return (
      <div
        class={`plx-tt-wrap ${kind === 'bio' ? 'is-bio' : ''}`}
        data-theme={theme}
        onClick={stopNav}
        onMouseDown={stopNav}
        onPointerDown={stopNav}
      >
        <button
          type="button"
          class={`plx-tt-trigger ${hasCached ? 'has-result' : ''}`}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onExpandOrTranslate();
          }}
        >
          <ParalineMiniIcon size={12} />
          <span>{btnLabel}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      class={`plx-tt-wrap ${kind === 'bio' ? 'is-bio' : ''}`}
      data-theme={theme}
      onClick={stopNav}
      onMouseDown={stopNav}
      onMouseUp={stopNav}
      onPointerDown={stopNav}
    >
      <div class={`plx-tt-card ${hideOrig ? 'solo' : ''}`}>
        <div class="plx-tt-accent" aria-hidden="true" />
        <div class="plx-tt-inner">
          {error && !translated ? (
            <div class="plx-tt-err">
              <span>{error}</span>
            </div>
          ) : loading && !translated ? (
            <div class="plx-tt-skels" aria-label={t('translating')}>
              <div class="plx-tt-skel w1" />
              <div class="plx-tt-skel w2" />
            </div>
          ) : (
            <div class={`plx-tt-body ${loading ? 'streaming' : ''}`}>{translated}</div>
          )}

          {error && translated && <div class="plx-tt-err-sub">{error}</div>}

          <div class="plx-tt-foot">
            <div class="plx-tt-brand">
              <ParalineMiniIcon size={11} />
              <span>Paraline</span>
              {cached && !loading && <span class="plx-tt-cached">{t('xCachedTag')}</span>}
              {engine && <span class="plx-tt-engine">· {engine}</span>}
            </div>

            <div class="plx-tt-acts">
              {Boolean(translated) && (
                <button
                  type="button"
                  class={`plx-tt-act ${hideOrig ? 'active' : ''}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onToggleHideOrig();
                  }}
                >
                  {hideOrig ? t('xTweetShowOrig') : t('xTweetHideOrig')}
                </button>
              )}

              {Boolean(translated) && (
                <button
                  type="button"
                  class={`plx-tt-act ${copied ? 'copied' : ''}`}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onCopy();
                  }}
                >
                  {copied ? t('xTweetCopied') : t('copy')}
                </button>
              )}

              <button
                type="button"
                class="plx-tt-act"
                disabled={loading}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onRetranslate();
                }}
              >
                {t('xTweetRetranslate')}
              </button>

              <button
                type="button"
                class="plx-tt-act"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onCollapse();
                }}
              >
                {t('xTweetCollapse')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- 2. X Article Top Translate Bar ----------------
interface ArticleBarProps {
  uiLang: UiLang;
  theme: XTheme;
  active: boolean;
  paused: boolean;
  hideOrig: boolean;
  loading: boolean;
  doneCount: number;
  totalCount: number;
  engine: string;
  error: string;
  onStart: () => void;
  onTogglePause: () => void;
  onToggleHideOrig: () => void;
  onRetranslate: () => void;
  onRestore: () => void;
}

function ArticleTranslateBar({
  uiLang,
  theme,
  active,
  paused,
  hideOrig,
  loading,
  doneCount,
  totalCount,
  engine,
  error,
  onStart,
  onTogglePause,
  onToggleHideOrig,
  onRetranslate,
  onRestore,
}: ArticleBarProps) {
  const t = createTranslator(uiLang);
  const stopNav = (e: Event) => e.stopPropagation();

  if (!active) {
    return (
      <div class="plx-art-bar-wrap" data-theme={theme} onClick={stopNav} onMouseDown={stopNav} onPointerDown={stopNav}>
        <button
          type="button"
          class="plx-art-cta"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onStart();
          }}
        >
          <ParalineMiniIcon size={14} />
          <span>{t('xArticleTranslateBtn')}</span>
        </button>
      </div>
    );
  }

  const allDone = totalCount > 0 && doneCount >= totalCount;
  const statusText = paused
    ? t('xArticlePaused', { done: doneCount, total: totalCount })
    : loading
      ? `${t('xArticleTranslating')} (${doneCount}/${totalCount})`
      : allDone
        ? t('xArticleAllDone', { done: doneCount, total: totalCount })
        : t('xArticleScrollMode', { done: doneCount, total: totalCount });

  return (
    <div class="plx-art-bar-wrap sticky-active" data-theme={theme} onClick={stopNav} onMouseDown={stopNav} onPointerDown={stopNav}>
      <div class="plx-art-bar">
        <div class="plx-art-status">
          <ParalineMiniIcon size={13} />
          <span class={`plx-art-status-label ${paused ? 'paused' : ''}`}>{statusText}</span>
          {engine && !loading && <span class="plx-tt-engine">· {engine}</span>}
        </div>

        <div class="plx-tt-acts">
          {!allDone && (
            <button
              type="button"
              class={`plx-tt-act ${paused ? 'active' : ''}`}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onTogglePause();
              }}
            >
              {paused ? t('xArticleResumeBtn') : t('xArticlePauseBtn')}
            </button>
          )}
          <button
            type="button"
            class={`plx-tt-act ${hideOrig ? 'active' : ''}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onToggleHideOrig();
            }}
          >
            {hideOrig ? t('xTweetShowOrig') : t('xTweetHideOrig')}
          </button>
          <button
            type="button"
            class="plx-tt-act"
            disabled={loading}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRetranslate();
            }}
          >
            {t('xTweetRetranslate')}
          </button>
          <button
            type="button"
            class="plx-tt-act"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRestore();
            }}
          >
            {t('xArticleRestore')}
          </button>
        </div>
      </div>
      {error && <div class="plx-tt-err-sub">{error}</div>}
    </div>
  );
}

interface ArticleBlockNode {
  id: number;
  el: HTMLElement;
  transEl: HTMLDivElement;
  text: string;
  isHeading: boolean;
  done: boolean;
  dispatched: boolean;
}

interface ArticleState {
  container: HTMLElement;
  anchor: HTMLElement;
  host: HTMLElement;
  mount: HTMLElement;
  fixedHost: HTMLElement | null;
  fixedMount: HTMLElement | null;
  pinned: boolean;
  pinnedLeft: number;
  pinnedWidth: number;
  active: boolean;
  paused: boolean;
  hideOrig: boolean;
  initialBurst: boolean;
  preloadBottom: number;
  engine: string;
  error: string;
  skipCache: boolean;
  blocks: Map<number, ArticleBlockNode>;
  blockByEl: WeakMap<HTMLElement, ArticleBlockNode>;
  visibleIds: Set<number>;
  io: IntersectionObserver | null;
  flushTimer: number | null;
  inFlightReqs: Map<number, number[]>;
}

const TWEET_TRANSLATE_CSS = `
  .plx-tt-wrap,
  .plx-art-bar-wrap {
    --card-bg: #f8fafc;
    --card-border: rgba(99, 102, 241, 0.16);
    --card-div: rgba(15, 23, 42, 0.07);
    --text: #0f172a;
    --muted: #64748b;
    --accent: #4f46e5;
    --accent-soft: rgba(79, 70, 229, 0.10);
    --accent-soft-hover: rgba(79, 70, 229, 0.16);
    --skel: rgba(148, 163, 184, 0.28);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", sans-serif;
    margin-top: 6px;
    margin-bottom: 2px;
    width: 100%;
    box-sizing: border-box;
    display: block;
    cursor: default;
  }
  .plx-tt-wrap.is-bio {
    margin-top: 4px;
  }
  .plx-tt-wrap[data-theme="dim"],
  .plx-art-bar-wrap[data-theme="dim"] {
    --card-bg: rgba(99, 102, 241, 0.08);
    --card-border: rgba(129, 140, 248, 0.22);
    --card-div: rgba(255, 255, 255, 0.08);
    --text: #f7f9f9;
    --muted: #8b98a5;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.14);
    --accent-soft-hover: rgba(129, 140, 248, 0.22);
    --skel: rgba(139, 152, 165, 0.26);
  }
  .plx-tt-wrap[data-theme="dark"],
  .plx-art-bar-wrap[data-theme="dark"] {
    --card-bg: rgba(99, 102, 241, 0.09);
    --card-border: rgba(129, 140, 248, 0.24);
    --card-div: rgba(255, 255, 255, 0.09);
    --text: #e7e9ea;
    --muted: #71767b;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.15);
    --accent-soft-hover: rgba(129, 140, 248, 0.24);
    --skel: rgba(113, 118, 123, 0.30);
  }

  /* Subtle, native-feeling inline trigger */
  .plx-tt-trigger {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px 3px 6px;
    margin-left: -6px;
    border-radius: 999px;
    border: none;
    background: transparent;
    color: var(--accent);
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.3;
    cursor: pointer;
    opacity: 0.86;
    transition: background 0.15s ease, opacity 0.15s ease, transform 0.12s ease;
  }
  .plx-tt-wrap.is-bio .plx-tt-trigger {
    font-size: 12px;
    padding: 2px 7px 2px 5px;
    margin-left: -5px;
  }
  .plx-tt-trigger:hover {
    background: var(--accent-soft);
    opacity: 1;
  }
  .plx-tt-trigger:active {
    transform: scale(0.97);
  }
  .plx-tt-trigger.has-result {
    background: var(--accent-soft);
    opacity: 0.96;
  }
  .plx-tt-trigger.has-result:hover {
    background: var(--accent-soft-hover);
  }
  .plx-tt-ico {
    flex-shrink: 0;
    display: block;
  }

  /* Expanded translation card */
  .plx-tt-card {
    position: relative;
    display: flex;
    overflow: hidden;
    border-radius: 11px;
    border: 1px solid var(--card-border);
    background: var(--card-bg);
    animation: plx-tt-in 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .plx-tt-card.solo {
    margin-top: -4px;
  }
  @keyframes plx-tt-in {
    from {
      opacity: 0;
      transform: translateY(-3px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }
  .plx-tt-accent {
    width: 3px;
    flex-shrink: 0;
    background: linear-gradient(180deg, #4f46e5 0%, #06b6d4 100%);
  }
  .plx-tt-inner {
    flex: 1;
    min-width: 0;
    padding: 9px 12px 7px;
  }
  .plx-tt-wrap.is-bio .plx-tt-inner {
    padding: 7px 10px 6px;
  }
  .plx-tt-body {
    font-size: 15px;
    line-height: 1.56;
    color: var(--text);
    white-space: pre-wrap;
    word-break: break-word;
    user-select: text;
    -webkit-user-select: text;
  }
  .plx-tt-wrap.is-bio .plx-tt-body {
    font-size: 13.5px;
    line-height: 1.5;
  }
  .plx-tt-body.streaming::after {
    content: " ▍";
    color: var(--accent);
    opacity: 0.65;
    animation: plx-tt-blink 0.85s infinite;
  }
  @keyframes plx-tt-blink {
    0%, 100% { opacity: 0.18; }
    50% { opacity: 0.82; }
  }

  .plx-tt-skels {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 3px 0 4px;
  }
  .plx-tt-skel {
    height: 12px;
    border-radius: 6px;
    background: var(--skel);
    animation: plx-tt-pulse 1.15s ease-in-out infinite;
  }
  .plx-tt-skel.w1 { width: 84%; }
  .plx-tt-skel.w2 { width: 56%; }
  @keyframes plx-tt-pulse {
    0%, 100% { opacity: 0.4; }
    50% { opacity: 0.9; }
  }

  .plx-tt-err,
  .plx-tt-err-sub {
    font-size: 12.5px;
    line-height: 1.45;
    color: #ef4444;
  }
  .plx-tt-err-sub {
    margin-top: 6px;
  }

  /* Micro footer bar */
  .plx-tt-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 8px;
    padding-top: 6px;
    border-top: 1px solid var(--card-div);
    opacity: 0.78;
    transition: opacity 0.15s ease;
  }
  .plx-tt-card:hover .plx-tt-foot {
    opacity: 1;
  }
  .plx-tt-brand {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    font-weight: 600;
    color: var(--muted);
    min-width: 0;
  }
  .plx-tt-cached {
    font-size: 10.5px;
    font-weight: 600;
    color: #10b981;
    padding: 0 4px;
    border-radius: 4px;
    background: rgba(16, 185, 129, 0.12);
    line-height: 1.45;
  }
  .plx-tt-engine {
    font-weight: 400;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 140px;
    color: var(--muted);
    font-size: 11px;
  }
  .plx-tt-acts {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    flex-wrap: wrap;
  }
  .plx-tt-act {
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 500;
    padding: 2px 7px;
    border-radius: 6px;
    cursor: pointer;
    line-height: 1.35;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .plx-tt-act:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .plx-tt-act.active {
    background: var(--accent-soft);
    color: var(--accent);
    font-weight: 600;
  }
  .plx-tt-act.copied {
    color: #10b981;
    font-weight: 600;
  }
  .plx-tt-act:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  /* X Article top translate bar (sticky frosted glass when active) */
  .plx-art-bar-wrap {
    margin: 10px 0 14px;
  }
  .plx-art-bar-wrap.sticky-active {
    margin: 0;
  }
  .plx-art-cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 13px;
    border-radius: 999px;
    border: 1px solid var(--card-border);
    background: var(--card-bg);
    color: var(--accent);
    font-size: 13px;
    font-weight: 600;
    line-height: 1.3;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
  }
  .plx-art-cta:hover {
    background: var(--accent-soft);
    border-color: var(--accent);
  }
  .plx-art-cta:active {
    transform: scale(0.98);
  }
  .plx-art-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 7px 12px;
    border-radius: 11px;
    border: 1px solid var(--card-border);
    background: rgba(248, 250, 252, 0.90);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
    animation: plx-tt-in 0.18s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .plx-art-bar-wrap[data-theme="dim"] .plx-art-bar {
    background: rgba(21, 32, 43, 0.88);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.32);
  }
  .plx-art-bar-wrap[data-theme="dark"] .plx-art-bar {
    background: rgba(12, 14, 18, 0.88);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
  }
  .plx-art-status {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
  }
  .plx-art-status-label {
    color: var(--accent);
  }
  .plx-art-status-label.paused {
    color: var(--muted);
  }
`;

export class XTweetTranslator {
  private settings: AppSettings;
  private getTheme: () => XTheme;
  private port: chrome.runtime.Port | null = null;
  private reqSeq = 1;
  private nextId = 1;
  private stateByEl = new WeakMap<HTMLElement, TweetWidgetState>();
  private tweetWidgetByScope = new WeakMap<HTMLElement, TweetWidgetState>();
  private states = new Set<TweetWidgetState>();
  private activeReqs = new Map<number, TweetWidgetState>();
  private articleByContainer = new WeakMap<HTMLElement, ArticleState>();
  private articles = new Set<ArticleState>();
  private articleReqMap = new Map<number, ArticleState>();
  private pendingCacheLookup = new Map<number, TweetWidgetState>();
  private cacheLookupTimer: number | null = null;
  private scanTimer: number | null = null;
  private pinRaf: number | null = null;
  private mo: MutationObserver | null = null;
  private boundSyncPinned: () => void;

  private activeModelScope(s: AppSettings): string {
    return `${s.targetLang}|${s.cacheEnabled ? '1' : '0'}|${makeProfileCacheTag(resolveSceneProfile(s, 'web'))}`;
  }

  constructor(settings: AppSettings, getTheme: () => XTheme) {
    this.settings = settings;
    this.getTheme = getTheme;
    this.boundSyncPinned = () => {
      if (this.pinRaf !== null) return;
      this.pinRaf = window.requestAnimationFrame(() => {
        this.pinRaf = null;
        this.syncAllPinnedArticles();
      });
    };
  }

  start() {
    if (!this.mo) {
      this.mo = new MutationObserver(() => this.scheduleScan());
      this.mo.observe(document.body, { childList: true, subtree: true });
      window.addEventListener('scroll', this.boundSyncPinned, { passive: true });
      window.addEventListener('resize', this.boundSyncPinned, { passive: true });
    }
    this.scan();
  }

  updateSettings(next: AppSettings) {
    const prevScope = this.activeModelScope(this.settings);
    const prevEnabled = this.settings.xComposer.tweetTranslateButton;
    const prevUi = this.settings.uiLang;
    this.settings = next;

    if (!next.xComposer.tweetTranslateButton) {
      this.teardownAll();
      return;
    }

    if (prevScope !== this.activeModelScope(next)) {
      this.teardownAll();
      this.scan();
      return;
    }

    if (!prevEnabled) {
      this.scan();
      return;
    }

    if (prevUi !== next.uiLang) {
      for (const st of this.states) {
        if (st.el.isConnected && st.host.isConnected) this.renderState(st);
      }
      for (const art of this.articles) {
        if (art.container.isConnected && art.host.isConnected) this.renderArticleBar(art);
      }
    }
  }

  private scheduleScan() {
    if (this.scanTimer) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, 240);
  }

  private teardownAll() {
    for (const st of this.states) {
      this.cleanupLinkedCard(st);
      if (st.hideOrig) st.el.style.display = '';
      st.host.remove();
      this.stateByEl.delete(st.el);
      if (st.scope) this.tweetWidgetByScope.delete(st.scope);
    }
    this.states.clear();
    this.activeReqs.clear();
    this.pendingCacheLookup.clear();
    if (this.cacheLookupTimer) {
      clearTimeout(this.cacheLookupTimer);
      this.cacheLookupTimer = null;
    }

    for (const art of this.articles) {
      this.restoreArticle(art);
      art.fixedHost?.remove();
      art.fixedHost = null;
      art.fixedMount = null;
      art.host.remove();
      this.articleByContainer.delete(art.container);
    }
    this.articles.clear();
    this.articleReqMap.clear();

    try {
      this.port?.postMessage({ type: 'cancel' });
      this.port?.disconnect();
    } catch {}
    this.port = null;
  }

  private getPort(): chrome.runtime.Port {
    if (this.port) return this.port;
    const port = chrome.runtime.connect({ name: 'paraline-batch' });
    port.onMessage.addListener((msg) => {
      const reqId = Number(msg.req || 0);

      // 1. Check inline tweet / bio / card widget requests (including linked preview card!)
      const st = this.activeReqs.get(reqId);
      if (st && st.reqId === reqId) {
        const msgId = Number(msg.id || 0);
        const card = st.linkedCard;
        if (msg.type === 'partial') {
          if (card && msgId === card.id) {
            card.translated = String(msg.text || '');
            this.syncLinkedCardDom(st);
          } else {
            st.translated = String(msg.text || '');
            this.renderState(st);
          }
          return;
        }
        if (msg.type === 'item') {
          if (msg.engine) st.engine = String(msg.engine);
          if (card && msgId === card.id) {
            card.translated = String(msg.text || '');
            card.loading = false;
            this.syncLinkedCardDom(st);
          } else {
            st.translated = String(msg.text || '');
            st.cached = Boolean(msg.cached);
            st.error = '';
            if (!card || !card.loading) {
              st.loading = false;
            }
            this.renderState(st);
          }
          return;
        }
        if (msg.type === 'done') {
          if (msg.engine && !st.engine) st.engine = String(msg.engine);
          st.loading = false;
          if (card) {
            card.loading = false;
            this.syncLinkedCardDom(st);
          }
          if (msg.error && !st.translated) st.error = String(msg.error);
          this.activeReqs.delete(reqId);
          st.reqId = 0;
          this.renderState(st);
        }
        return;
      }

      // 2. Check X Article progressive batch requests
      const art = this.articleReqMap.get(reqId);
      if (art) {
        if (msg.type === 'partial' || msg.type === 'item') {
          const blk = art.blocks.get(Number(msg.id));
          if (!blk) return;
          blk.transEl.textContent = String(msg.text || '');
          if (msg.type === 'item') {
            blk.transEl.classList.remove('loading');
            blk.done = true;
            if (msg.engine) art.engine = String(msg.engine);
            if (art.hideOrig) blk.el.style.display = 'none';
            this.renderArticleBar(art);
          }
          return;
        }
        if (msg.type === 'done') {
          if (msg.engine && !art.engine) art.engine = String(msg.engine);
          const ids = art.inFlightReqs.get(reqId) || [];
          art.inFlightReqs.delete(reqId);
          this.articleReqMap.delete(reqId);
          for (const id of ids) {
            const blk = art.blocks.get(id);
            if (blk && !blk.done) {
              blk.transEl.classList.remove('loading');
              if (blk.transEl.textContent?.trim()) {
                blk.done = true;
                if (art.hideOrig) blk.el.style.display = 'none';
              } else {
                blk.transEl.remove();
                blk.dispatched = false;
                art.io?.observe(blk.el);
              }
            }
          }
          if (msg.error) art.error = String(msg.error);
          this.renderArticleBar(art);
          // Immediately dispatch next visible/preloaded batch if concurrency slot freed up
          if (art.active && !art.paused && art.visibleIds.size > 0) {
            this.scheduleArticleFlush(art, 80);
          }
        }
      }
    });

    port.onDisconnect.addListener(() => {
      this.port = null;
      const t = createTranslator(this.settings.uiLang);
      const lastErr = chrome.runtime.lastError?.message || '';
      const errMsg = /invalidated/i.test(lastErr) ? t('toastContextInvalidated') : t('toastDisconnected');

      for (const st of this.activeReqs.values()) {
        if (st.loading || st.linkedCard?.loading) {
          st.loading = false;
          st.reqId = 0;
          if (st.linkedCard) {
            st.linkedCard.loading = false;
            this.syncLinkedCardDom(st);
          }
          if (!st.translated) st.error = errMsg;
          this.renderState(st);
        }
      }
      this.activeReqs.clear();

      for (const [reqId, art] of this.articleReqMap.entries()) {
        const ids = art.inFlightReqs.get(reqId) || [];
        art.inFlightReqs.delete(reqId);
        for (const id of ids) {
          const blk = art.blocks.get(id);
          if (blk && !blk.done) {
            blk.transEl.classList.remove('loading');
            if (!blk.transEl.textContent?.trim()) {
              blk.transEl.remove();
              blk.dispatched = false;
            }
          }
        }
        art.error = errMsg;
        this.renderArticleBar(art);
      }
      this.articleReqMap.clear();
    });

    this.port = port;
    return port;
  }

  // ---------------- Inline Tweet / Bio / Linked Preview Card Logic ----------------
  private cleanupLinkedCard(st: TweetWidgetState) {
    const card = st.linkedCard;
    if (!card) return;
    if (card.textAnchor.style.display === 'none') {
      card.textAnchor.style.display = '';
    }
    card.transEl?.remove();
    card.transEl = null;
    st.linkedCard = null;
  }

  private syncLinkedCardDom(st: TweetWidgetState) {
    const card = st.linkedCard;
    if (!card) return;
    if (!card.container.isConnected || !card.textAnchor.isConnected) {
      this.cleanupLinkedCard(st);
      return;
    }

    const fullPageActive = Boolean(card.textAnchor.dataset.paralineState || st.el.dataset.paralineState);
    const shouldShow = !fullPageActive && st.expanded && (card.loading || Boolean(card.translated.trim()));

    if (!shouldShow) {
      if (card.textAnchor.style.display === 'none') card.textAnchor.style.display = '';
      if (card.transEl) card.transEl.style.display = 'none';
      return;
    }

    ensureArticlePageStyles();
    if (!card.transEl) {
      const el = document.createElement('div');
      el.className = 'plx-card-trans';
      el.setAttribute('data-paraline-ignore', '1');
      // Prevent clicking/highlighting translation text from opening X's article link
      el.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
      });
      el.addEventListener('mousedown', (e) => e.stopPropagation());
      el.addEventListener('pointerdown', (e) => e.stopPropagation());
      card.transEl = el;
    }

    if (!card.transEl.isConnected) {
      card.textAnchor.insertAdjacentElement('afterend', card.transEl);
    }
    card.transEl.style.display = '';
    card.transEl.dataset.theme = this.getTheme();
    card.transEl.classList.toggle('loading', card.loading);
    const hideCardOrig =
      st.hideOrig && Boolean(card.translated.trim()) && card.textAnchor !== card.container;
    card.transEl.classList.toggle('solo', hideCardOrig);
    card.textAnchor.style.display = hideCardOrig ? 'none' : '';
    card.transEl.textContent = card.translated;
  }

  private cancelStateReq(st: TweetWidgetState) {
    if (!st.reqId) return;
    const oldId = st.reqId;
    st.reqId = 0;
    this.activeReqs.delete(oldId);
    try {
      this.port?.postMessage({ type: 'cancel', req: oldId });
    } catch {}
  }

  private requestTranslate(st: TweetWidgetState, skipCache: boolean) {
    this.cancelStateReq(st);
    const freshText = st.kind === 'card' ? extractCardText(st.el) : extractTweetText(st.el);
    if (freshText) st.sourceText = freshText;
    if (!st.sourceText) return;

    const items: Array<{ id: number; text: string }> = [{ id: st.id, text: st.sourceText }];
    const card = st.linkedCard;
    if (card && card.container.isConnected && card.textAnchor.isConnected) {
      const freshCard = extractCardText(card.textAnchor);
      if (freshCard) card.sourceText = freshCard;
      if (card.sourceText && isTranslatableTweet(card.sourceText, this.settings.targetLang)) {
        card.loading = true;
        if (skipCache) card.translated = '';
        items.push({ id: card.id, text: card.sourceText });
      }
    }

    st.expanded = true;
    st.userCollapsed = false;
    st.loading = true;
    st.cached = false;
    st.error = '';
    if (skipCache) {
      st.translated = '';
      st.engine = '';
    }
    const req = this.reqSeq++;
    st.reqId = req;
    this.activeReqs.set(req, st);
    this.renderState(st);
    this.syncLinkedCardDom(st);

    try {
      this.getPort().postMessage({
        type: 'batch',
        req,
        domain: 'web',
        targetLang: this.settings.targetLang,
        skipCache,
        items,
      });
    } catch (err) {
      this.port = null;
      this.activeReqs.delete(req);
      st.reqId = 0;
      st.loading = false;
      if (card) {
        card.loading = false;
        this.syncLinkedCardDom(st);
      }
      const msg = String((err as Error)?.message || err || '');
      const t = createTranslator(this.settings.uiLang);
      st.error = /invalidated/i.test(msg) ? t('toastContextInvalidated') : msg || t('toastDisconnected');
      this.renderState(st);
    }
  }

  private requestLinkedCardOnly(st: TweetWidgetState, skipCache: boolean) {
    const card = st.linkedCard;
    if (!card || !card.container.isConnected || !card.textAnchor.isConnected) return;
    if (st.reqId) return;
    const freshCard = extractCardText(card.textAnchor);
    if (freshCard) card.sourceText = freshCard;
    if (!card.sourceText || !isTranslatableTweet(card.sourceText, this.settings.targetLang)) return;

    card.loading = true;
    if (skipCache) card.translated = '';
    const req = this.reqSeq++;
    st.reqId = req;
    this.activeReqs.set(req, st);
    this.syncLinkedCardDom(st);

    try {
      this.getPort().postMessage({
        type: 'batch',
        req,
        domain: 'web',
        targetLang: this.settings.targetLang,
        skipCache,
        items: [{ id: card.id, text: card.sourceText }],
      });
    } catch {
      this.port = null;
      this.activeReqs.delete(req);
      st.reqId = 0;
      card.loading = false;
      this.syncLinkedCardDom(st);
    }
  }

  private renderState(st: TweetWidgetState) {
    if (!st.host.isConnected) return;
    render(
      <TweetTranslateCard
        uiLang={this.settings.uiLang}
        kind={st.kind}
        theme={this.getTheme()}
        expanded={st.expanded}
        hideOrig={st.hideOrig}
        loading={st.loading}
        translated={st.translated}
        engine={st.engine}
        cached={st.cached}
        error={st.error}
        copied={st.copied}
        onExpandOrTranslate={() => {
          st.userCollapsed = false;
          if (st.translated.trim()) {
            st.expanded = true;
            this.renderState(st);
            this.syncLinkedCardDom(st);
            if (st.linkedCard && !st.linkedCard.translated.trim() && !st.linkedCard.loading) {
              this.requestLinkedCardOnly(st, false);
            }
          } else {
            this.requestTranslate(st, false);
          }
        }}
        onToggleHideOrig={() => {
          st.hideOrig = !st.hideOrig;
          st.el.style.display = st.hideOrig ? 'none' : '';
          this.renderState(st);
          this.syncLinkedCardDom(st);
        }}
        onCopy={() => {
          if (!st.translated) return;
          const cardTrans = st.linkedCard?.translated.trim();
          const fullCopy = cardTrans ? `${st.translated}\n\n${cardTrans}` : st.translated;
          navigator.clipboard
            .writeText(fullCopy)
            .then(() => {
              st.copied = true;
              this.renderState(st);
              window.setTimeout(() => {
                st.copied = false;
                this.renderState(st);
              }, 1600);
            })
            .catch(() => {});
        }}
        onRetranslate={() => {
          this.requestTranslate(st, true);
        }}
        onCollapse={() => {
          this.cancelStateReq(st);
          st.loading = false;
          st.expanded = false;
          st.userCollapsed = true;
          if (st.linkedCard) st.linkedCard.loading = false;
          if (st.hideOrig) {
            st.hideOrig = false;
            st.el.style.display = '';
          }
          this.renderState(st);
          this.syncLinkedCardDom(st);
        }}
      />,
      st.mount,
    );
  }

  private removeInlineWidget(st: TweetWidgetState) {
    this.cancelStateReq(st);
    this.cleanupLinkedCard(st);
    if (st.hideOrig) st.el.style.display = '';
    st.host.remove();
    this.states.delete(st);
    this.stateByEl.delete(st.el);
    if (st.scope && this.tweetWidgetByScope.get(st.scope) === st) {
      this.tweetWidgetByScope.delete(st.scope);
    }
  }

  private attachInlineWidget(el: HTMLElement, kind: InlineKind, targetLang: TargetLang) {
    if (el.closest('[contenteditable="true"]')) return;

    const existing = this.stateByEl.get(el);
    if (el.dataset.paralineState) {
      if (existing) {
        if (existing.hideOrig) {
          existing.hideOrig = false;
          el.style.display = '';
        }
        existing.host.style.display = 'none';
        this.syncLinkedCardDom(existing);
      }
      return;
    } else if (existing && existing.host.style.display === 'none') {
      existing.host.style.display = '';
      this.syncLinkedCardDom(existing);
    }

    const text = kind === 'card' ? extractCardText(el) : extractTweetText(el);
    const ok = isTranslatableTweet(text, targetLang) && (kind !== 'card' || text.length >= 12);

    if (existing) {
      if (kind === 'tweet') {
        const nextScope = findTweetScope(el);
        if (nextScope !== existing.scope) {
          if (existing.scope && this.tweetWidgetByScope.get(existing.scope) === existing) {
            this.tweetWidgetByScope.delete(existing.scope);
          }
          existing.scope = nextScope;
          if (nextScope) this.tweetWidgetByScope.set(nextScope, existing);
        }
      }
      if (existing.sourceText !== text) {
        this.cancelStateReq(existing);
        this.cleanupLinkedCard(existing);
        if (existing.hideOrig) {
          existing.hideOrig = false;
          el.style.display = '';
        }
        existing.sourceText = text;
        existing.translated = '';
        existing.engine = '';
        existing.cached = false;
        existing.error = '';
        existing.loading = false;
        existing.expanded = false;
        existing.userCollapsed = false;
        if (!ok) {
          this.removeInlineWidget(existing);
          return;
        }
        if (!existing.host.isConnected) {
          el.insertAdjacentElement('afterend', existing.host);
        }
        this.renderState(existing);
        this.queueCacheAutoExpand(existing);
      }
      return;
    }

    if (!ok) return;

    const host = document.createElement('div');
    host.className = 'plx-tt-host';
    host.setAttribute('data-paraline-ignore', '1');
    host.addEventListener('click', (e) => {
      if (kind === 'card') e.preventDefault();
      e.stopPropagation();
    });
    host.addEventListener('mousedown', (e) => e.stopPropagation());
    host.addEventListener('pointerdown', (e) => e.stopPropagation());

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = TWEET_TRANSLATE_CSS;
    const mount = document.createElement('div');
    shadow.append(style, mount);

    el.insertAdjacentElement('afterend', host);

    const scope = kind === 'tweet' ? findTweetScope(el) : null;
    const st: TweetWidgetState = {
      id: this.nextId++,
      kind,
      el,
      scope,
      host,
      mount,
      sourceText: text,
      expanded: false,
      userCollapsed: false,
      hideOrig: false,
      loading: false,
      translated: '',
      engine: '',
      cached: false,
      error: '',
      copied: false,
      reqId: 0,
      linkedCard: null,
    };
    this.stateByEl.set(el, st);
    if (scope) this.tweetWidgetByScope.set(scope, st);
    this.states.add(st);
    this.renderState(st);
    this.queueCacheAutoExpand(st);
  }

  private queueCacheAutoExpand(st: TweetWidgetState) {
    if (!this.settings.cacheEnabled || st.userCollapsed || st.expanded) return;
    this.pendingCacheLookup.set(st.id, st);
    if (this.cacheLookupTimer) return;
    this.cacheLookupTimer = window.setTimeout(() => {
      this.cacheLookupTimer = null;
      void this.flushCacheAutoExpand();
    }, 55);
  }

  private async flushCacheAutoExpand() {
    if (this.pendingCacheLookup.size === 0 || !this.settings.cacheEnabled) {
      this.pendingCacheLookup.clear();
      return;
    }
    const batch = [...this.pendingCacheLookup.values()].filter(
      (st) => st.el.isConnected && st.host.isConnected && !st.expanded && !st.userCollapsed && !st.loading,
    );
    this.pendingCacheLookup.clear();
    if (batch.length === 0) return;

    const lookupItems: Array<{ id: number; text: string }> = [];
    for (const st of batch) {
      lookupItems.push({ id: st.id, text: st.sourceText });
      if (st.linkedCard && st.linkedCard.container.isConnected && st.linkedCard.sourceText) {
        lookupItems.push({ id: st.linkedCard.id, text: st.linkedCard.sourceText });
      }
    }

    const expectedScope = this.activeModelScope(this.settings);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'lookupCache',
        domain: 'web',
        targetLang: this.settings.targetLang,
        items: lookupItems,
      })) as { ok?: boolean; engine?: string; hits?: Record<string, string> } | undefined;

      if (!res?.ok || !res.hits || expectedScope !== this.activeModelScope(this.settings)) return;
      for (const st of batch) {
        if (!st.el.isConnected || !st.host.isConnected || st.userCollapsed || st.expanded || st.loading) continue;
        const hit = res.hits[String(st.id)];
        if (hit) {
          st.translated = hit;
          st.engine = res.engine || '';
          st.cached = true;
          st.expanded = true;
          if (st.linkedCard) {
            const cardHit = res.hits[String(st.linkedCard.id)];
            if (cardHit) {
              st.linkedCard.translated = cardHit;
            }
          }
          this.renderState(st);
          this.syncLinkedCardDom(st);
        }
      }
    } catch {}
  }

  private async probeLinkedCardCacheOrTranslate(st: TweetWidgetState) {
    const card = st.linkedCard;
    if (!card || !card.container.isConnected || !st.expanded || card.translated.trim() || card.loading) return;
    if (this.settings.cacheEnabled) {
      const expectedScope = this.activeModelScope(this.settings);
      try {
        const res = (await chrome.runtime.sendMessage({
          type: 'lookupCache',
          domain: 'web',
          targetLang: this.settings.targetLang,
          items: [{ id: card.id, text: card.sourceText }],
        })) as { ok?: boolean; hits?: Record<string, string> } | undefined;
        if (
          res?.ok &&
          res.hits?.[String(card.id)] &&
          expectedScope === this.activeModelScope(this.settings) &&
          st.linkedCard === card &&
          st.expanded
        ) {
          card.translated = res.hits[String(card.id)];
          this.syncLinkedCardDom(st);
          return;
        }
      } catch {}
    }
    if (st.linkedCard === card && st.expanded && !card.translated.trim() && !card.loading) {
      this.requestLinkedCardOnly(st, false);
    }
  }

  private scanPreviewCards(targetLang: TargetLang) {
    const detected = findPreviewCards(targetLang);
    const activeParentWithCard = new Set<TweetWidgetState>();

    for (const item of detected) {
      const parent = this.tweetWidgetByScope.get(item.scope);
      if (parent && parent.el.isConnected && parent.host.isConnected) {
        activeParentWithCard.add(parent);

        // If a standalone card widget previously attached before parent tweet text appeared, remove it cleanly
        const strayStandalone = this.stateByEl.get(item.textAnchor);
        if (strayStandalone && strayStandalone.kind === 'card') {
          this.removeInlineWidget(strayStandalone);
        }

        const existing = parent.linkedCard;
        if (existing && existing.textAnchor === item.textAnchor && existing.sourceText === item.text) {
          this.syncLinkedCardDom(parent);
          continue;
        }

        this.cleanupLinkedCard(parent);
        parent.linkedCard = {
          id: this.nextId++,
          container: item.container,
          textAnchor: item.textAnchor,
          sourceText: item.text,
          translated: '',
          loading: false,
          transEl: null,
        };

        // If parent is already expanded & translated (e.g. card mounted lazily), restore from cache or translate it!
        if (parent.expanded && !parent.loading && parent.translated.trim()) {
          void this.probeLinkedCardCacheOrTranslate(parent);
        }
      } else {
        // Standalone X Article / rich preview card (no translatable lead-in tweetText in this scope)
        this.attachInlineWidget(item.textAnchor, 'card', targetLang);
      }
    }

    // Clean up detached or stale linked cards on parent tweet widgets
    for (const st of this.states) {
      if (st.linkedCard && (!activeParentWithCard.has(st) || !st.linkedCard.container.isConnected)) {
        this.cleanupLinkedCard(st);
      }
    }
  }

  private async probeArticleCacheAutoExpand(
    art: ArticleState,
    sampleBlocks: Array<{ el: HTMLElement; text: string; isHeading: boolean }>,
  ) {
    if (!this.settings.cacheEnabled || art.active || !art.container.isConnected) return;
    const probe = sampleBlocks.slice(0, 3);
    if (probe.length === 0) return;
    const expectedScope = this.activeModelScope(this.settings);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'lookupCache',
        domain: 'web',
        targetLang: this.settings.targetLang,
        recordHits: false,
        items: probe.map((b, idx) => ({ id: idx + 1, text: b.text })),
      })) as { ok?: boolean; hits?: Record<string, string> } | undefined;

      if (!res?.ok || !res.hits || expectedScope !== this.activeModelScope(this.settings)) return;
      if (Object.keys(res.hits).length > 0 && !art.active && art.container.isConnected) {
        this.startArticleTranslation(art, false);
      }
    } catch {}
  }

  // ---------------- X Article Progressive Translation ----------------
  private collectArticleBlocks(container: HTMLElement, targetLang: TargetLang): Array<{ el: HTMLElement; text: string; isHeading: boolean }> {
    const out: Array<{ el: HTMLElement; text: string; isHeading: boolean }> = [];
    const seen = new Set<HTMLElement>();

    const add = (el: HTMLElement, isHeading: boolean) => {
      if (seen.has(el)) return;
      if (el.closest('[data-paraline-ignore], pre, code, .longform-code-block')) return;
      if (el.dataset.paralineState) return;
      const text = extractTweetText(el);
      if (!isTranslatableTweet(text, targetLang)) return;
      seen.add(el);
      out.push({ el, text, isHeading });
    };

    const titleEl = container.querySelector<HTMLElement>('[data-testid="twitter-article-title"]');
    if (titleEl) add(titleEl, true);

    const rich = container.querySelector<HTMLElement>('[data-testid="longformRichTextComponent"]') || container;
    const draftBlocks = rich.querySelectorAll<HTMLElement>('[data-block="true"]');
    if (draftBlocks.length > 0) {
      draftBlocks.forEach((b) => {
        const isHeading =
          b.tagName === 'H1' ||
          b.tagName === 'H2' ||
          b.tagName === 'H3' ||
          b.classList.contains('longform-header-one') ||
          b.classList.contains('longform-header-two');
        add(b, isHeading);
      });
    } else {
      rich.querySelectorAll<HTMLElement>('h1, h2, h3, h4, p, li, blockquote').forEach((b) => {
        if (b.querySelector('p, h1, h2, h3, ul, ol')) return;
        const isHeading = b.tagName === 'H1' || b.tagName === 'H2' || b.tagName === 'H3';
        add(b, isHeading);
      });
    }

    return out;
  }

  private ensureFixedArticlePortal(art: ArticleState) {
    if (art.fixedHost && art.fixedHost.isConnected && art.fixedMount) return;
    const host = document.createElement('div');
    host.className = 'plx-art-fixed-host';
    host.setAttribute('data-paraline-ignore', '1');
    host.style.cssText = 'position:fixed;top:56px;left:0;width:0;z-index:2147483620;display:none;pointer-events:auto;';
    host.addEventListener('click', (e) => e.stopPropagation());
    host.addEventListener('mousedown', (e) => e.stopPropagation());
    host.addEventListener('pointerdown', (e) => e.stopPropagation());

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = TWEET_TRANSLATE_CSS;
    const mount = document.createElement('div');
    shadow.append(style, mount);
    document.documentElement.appendChild(host);
    art.fixedHost = host;
    art.fixedMount = mount;
  }

  private syncAllPinnedArticles() {
    for (const art of this.articles) {
      if (!art.container.isConnected) {
        if (art.fixedHost) art.fixedHost.style.display = 'none';
        art.pinned = false;
        continue;
      }
      this.syncPinnedArticle(art);
    }
  }

  private syncPinnedArticle(art: ArticleState) {
    if (!art.active || !art.host.isConnected || !art.container.isConnected) {
      if (art.pinned) {
        art.pinned = false;
        art.host.style.minHeight = '';
        art.host.style.visibility = '';
        if (art.fixedHost) art.fixedHost.style.display = 'none';
        this.renderArticleBar(art);
      }
      return;
    }

    const hostRect = art.host.getBoundingClientRect();
    const artRect = art.container.getBoundingClientRect();
    const shouldPin = hostRect.top < 58 && artRect.bottom > 130 && hostRect.width > 120;

    if (shouldPin) {
      this.ensureFixedArticlePortal(art);
      const left = Math.round(hostRect.left);
      const width = Math.round(hostRect.width);
      const changed = !art.pinned || Math.abs(art.pinnedLeft - left) > 1 || Math.abs(art.pinnedWidth - width) > 1;
      if (!art.pinned) {
        const measuredH = Math.max(42, Math.round(hostRect.height));
        art.host.style.minHeight = `${measuredH}px`;
        art.host.style.visibility = 'hidden';
      }
      art.pinned = true;
      art.pinnedLeft = left;
      art.pinnedWidth = width;
      if (art.fixedHost) {
        art.fixedHost.style.display = 'block';
        art.fixedHost.style.left = `${left}px`;
        art.fixedHost.style.width = `${width}px`;
      }
      if (changed) this.renderArticleBar(art);
    } else if (art.pinned) {
      art.pinned = false;
      art.host.style.minHeight = '';
      art.host.style.visibility = '';
      if (art.fixedHost) art.fixedHost.style.display = 'none';
      this.renderArticleBar(art);
    }
  }

  private renderArticleBar(art: ArticleState) {
    if (!art.host.isConnected) return;
    let doneCount = 0;
    for (const blk of art.blocks.values()) {
      if (blk.done) doneCount++;
    }
    const totalCount = art.blocks.size;
    const loading = art.active && !art.paused && art.inFlightReqs.size > 0;

    const barEl = (
      <ArticleTranslateBar
        uiLang={this.settings.uiLang}
        theme={this.getTheme()}
        active={art.active}
        paused={art.paused}
        hideOrig={art.hideOrig}
        loading={loading}
        doneCount={doneCount}
        totalCount={totalCount}
        engine={art.engine}
        error={art.error}
        onStart={() => this.startArticleTranslation(art, false)}
        onTogglePause={() => {
          art.paused = !art.paused;
          if (art.paused) {
            if (art.flushTimer) {
              clearTimeout(art.flushTimer);
              art.flushTimer = null;
            }
          } else {
            this.reseedVisibleArticleBlocks(art);
            this.scheduleArticleFlush(art, 60);
          }
          this.renderArticleBar(art);
        }}
        onToggleHideOrig={() => {
          art.hideOrig = !art.hideOrig;
          for (const blk of art.blocks.values()) {
            if (blk.done) {
              blk.el.style.display = art.hideOrig ? 'none' : '';
              blk.transEl.classList.toggle('solo', art.hideOrig);
            }
          }
          this.renderArticleBar(art);
        }}
        onRetranslate={() => this.startArticleTranslation(art, true)}
        onRestore={() => {
          this.restoreArticle(art);
          this.renderArticleBar(art);
        }}
      />
    );

    render(barEl, art.mount);
    if (art.pinned && art.fixedMount) {
      render(barEl, art.fixedMount);
    }
  }

  private restoreArticle(art: ArticleState) {
    if (art.flushTimer) {
      clearTimeout(art.flushTimer);
      art.flushTimer = null;
    }
    art.io?.disconnect();
    art.io = null;

    for (const reqId of art.inFlightReqs.keys()) {
      this.articleReqMap.delete(reqId);
      try {
        this.port?.postMessage({ type: 'cancel', req: reqId });
      } catch {}
    }
    art.inFlightReqs.clear();
    art.visibleIds.clear();

    for (const blk of art.blocks.values()) {
      blk.el.style.display = '';
      blk.transEl.remove();
      art.blockByEl.delete(blk.el);
    }
    art.blocks.clear();
    art.active = false;
    art.paused = false;
    art.hideOrig = false;
    art.pinned = false;
    art.host.style.minHeight = '';
    art.host.style.visibility = '';
    if (art.fixedHost) art.fixedHost.style.display = 'none';
    art.error = '';
    art.engine = '';
  }

  private isInPreloadWindow(el: HTMLElement, preloadBottom: number): boolean {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    return r.bottom >= -120 && r.top <= window.innerHeight + preloadBottom;
  }

  private reseedVisibleArticleBlocks(art: ArticleState) {
    art.visibleIds.clear();
    for (const blk of art.blocks.values()) {
      if (blk.done || blk.dispatched || !blk.el.isConnected) continue;
      if (this.isInPreloadWindow(blk.el, art.preloadBottom)) {
        art.visibleIds.add(blk.id);
      }
    }
  }

  private scheduleArticleFlush(art: ArticleState, delayMs: number) {
    if (!art.active || art.paused) return;
    if (art.flushTimer) clearTimeout(art.flushTimer);
    art.flushTimer = window.setTimeout(() => {
      art.flushTimer = null;
      art.initialBurst = false;
      this.flushArticleBatches(art);
    }, delayMs);
  }

  private startArticleTranslation(art: ArticleState, skipCache: boolean) {
    const keepHideOrig = skipCache ? art.hideOrig : false;
    this.restoreArticle(art);
    ensureArticlePageStyles();

    const preloadBottom = Math.round(Math.min(950, Math.max(550, window.innerHeight * 0.85)));
    art.active = true;
    art.paused = false;
    art.hideOrig = keepHideOrig;
    art.initialBurst = true;
    art.preloadBottom = preloadBottom;
    art.skipCache = skipCache;
    art.error = '';

    const theme = this.getTheme();
    const collected = this.collectArticleBlocks(art.container, this.settings.targetLang);

    // Asymmetric 1-screen downward preload: 120px above viewport, ~0.85x viewport height below
    art.io = new IntersectionObserver(
      (entries) => {
        let added = false;
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          const blk = art.blockByEl.get(el);
          if (!blk || blk.done || blk.dispatched) {
            art.io?.unobserve(el);
            continue;
          }
          if (entry.isIntersecting) {
            art.visibleIds.add(blk.id);
            added = true;
          } else {
            // User rapidly scrolled past before debounce fired -> drop it to save tokens!
            art.visibleIds.delete(blk.id);
          }
        }
        if (added && !art.paused) {
          this.scheduleArticleFlush(art, art.initialBurst ? 60 : 220);
        }
      },
      { rootMargin: `120px 0px ${preloadBottom}px 0px` },
    );

    for (const item of collected) {
      const id = this.nextId++;
      const transEl = document.createElement('div');
      transEl.className = `plx-art-trans loading${item.isHeading ? ' heading' : ''}${art.hideOrig ? ' solo' : ''}`;
      transEl.dataset.theme = theme;
      transEl.setAttribute('data-paraline-ignore', '1');
      transEl.addEventListener('click', (e) => e.stopPropagation());
      transEl.addEventListener('mousedown', (e) => e.stopPropagation());

      const blk: ArticleBlockNode = {
        id,
        el: item.el,
        transEl,
        text: item.text,
        isHeading: item.isHeading,
        done: false,
        dispatched: false,
      };
      art.blocks.set(id, blk);
      art.blockByEl.set(item.el, blk);
      art.io.observe(item.el);
    }

    this.renderArticleBar(art);
    this.syncPinnedArticle(art);
  }

  private flushArticleBatches(art: ArticleState) {
    if (!art.active || art.paused) return;
    const MAX_CONCURRENT = 2;
    if (art.inFlightReqs.size >= MAX_CONCURRENT) return;

    // Filter to blocks STILL inside [top - 120px, bottom + 1 screen] and sort nearest-to-viewport first
    const candidates: Array<{ blk: ArticleBlockNode; dist: number }> = [];
    for (const id of [...art.visibleIds]) {
      const blk = art.blocks.get(id);
      if (!blk || blk.done || blk.dispatched || !blk.el.isConnected) {
        art.visibleIds.delete(id);
        continue;
      }
      const r = blk.el.getBoundingClientRect();
      if (r.bottom < -120 || r.top > window.innerHeight + art.preloadBottom) {
        art.visibleIds.delete(id);
        continue;
      }
      // On-screen items get priority (0..vh), next-screen preload comes right after
      const dist = r.top >= 0 ? r.top : Math.abs(r.bottom) + 200;
      candidates.push({ blk, dist });
    }
    if (candidates.length === 0) return;

    candidates.sort((a, b) => a.dist - b.dist);

    const MAX_ITEMS = 8;
    const MAX_CHARS = 1600;
    const slots = MAX_CONCURRENT - art.inFlightReqs.size;

    let idx = 0;
    for (let s = 0; s < slots && idx < candidates.length; s++) {
      const batch: Array<{ id: number; text: string }> = [];
      const batchBlocks: ArticleBlockNode[] = [];
      let chars = 0;

      while (idx < candidates.length) {
        const blk = candidates[idx].blk;
        if (batch.length >= MAX_ITEMS || (batch.length > 0 && chars + blk.text.length > MAX_CHARS)) {
          break;
        }
        idx++;
        blk.dispatched = true;
        art.visibleIds.delete(blk.id);
        art.io?.unobserve(blk.el);
        if (!blk.transEl.isConnected) {
          blk.el.insertAdjacentElement('afterend', blk.transEl);
        }
        batch.push({ id: blk.id, text: blk.text });
        batchBlocks.push(blk);
        chars += blk.text.length;
      }

      if (!batch.length) break;
      const req = this.reqSeq++;
      const ids = batch.map((b) => b.id);
      art.inFlightReqs.set(req, ids);
      this.articleReqMap.set(req, art);
      try {
        this.getPort().postMessage({
          type: 'batch',
          req,
          domain: 'web',
          targetLang: this.settings.targetLang,
          skipCache: art.skipCache,
          items: batch,
        });
      } catch (err) {
        this.port = null;
        art.inFlightReqs.delete(req);
        this.articleReqMap.delete(req);
        const msg = String((err as Error)?.message || err || '');
        const t = createTranslator(this.settings.uiLang);
        art.error = /invalidated/i.test(msg) ? t('toastContextInvalidated') : msg || t('toastDisconnected');
        for (const blk of batchBlocks) {
          if (!blk.done) {
            blk.transEl.remove();
            blk.dispatched = false;
            art.io?.observe(blk.el);
          }
        }
      }
    }
    this.renderArticleBar(art);
    this.syncPinnedArticle(art);
  }

  private scanArticles(targetLang: TargetLang) {
    // Garbage-collect detached article views
    for (const art of this.articles) {
      if (!art.container.isConnected) {
        this.restoreArticle(art);
        art.fixedHost?.remove();
        art.fixedHost = null;
        art.fixedMount = null;
        art.host.remove();
        this.articles.delete(art);
        this.articleByContainer.delete(art.container);
      }
    }

    const containers = new Set<HTMLElement>();
    document.querySelectorAll<HTMLElement>('[data-testid="twitterArticleReadView"]').forEach((el) => containers.add(el));
    document.querySelectorAll<HTMLElement>('[data-testid="longformRichTextComponent"]').forEach((rich) => {
      const wrapper =
        rich.closest<HTMLElement>('[data-testid="twitterArticleReadView"]') ||
        rich.closest<HTMLElement>('article') ||
        rich.parentElement;
      if (wrapper) containers.add(wrapper);
    });
    // Fallback for New Tailwind X Articles without data-testid: article containing multiple [data-block="true"] nodes outside contenteditable
    if (containers.size === 0) {
      document.querySelectorAll<HTMLElement>('article').forEach((article) => {
        const blocks = [...article.querySelectorAll<HTMLElement>('[data-block="true"]')].filter(
          (b) => !b.closest('[contenteditable="true"]'),
        );
        if (blocks.length >= 2) {
          containers.add(article);
        }
      });
    }

    containers.forEach((container) => {
      const existingArt = this.articleByContainer.get(container);
      if (existingArt) {
        if (existingArt.active && existingArt.io) {
          const theme = this.getTheme();
          const fresh = this.collectArticleBlocks(container, targetLang);
          let added = false;
          for (const item of fresh) {
            if (existingArt.blockByEl.has(item.el)) continue;
            const id = this.nextId++;
            const transEl = document.createElement('div');
            transEl.className = `plx-art-trans loading${item.isHeading ? ' heading' : ''}${existingArt.hideOrig ? ' solo' : ''}`;
            transEl.dataset.theme = theme;
            transEl.setAttribute('data-paraline-ignore', '1');
            transEl.addEventListener('click', (e) => e.stopPropagation());
            transEl.addEventListener('mousedown', (e) => e.stopPropagation());
            const blk: ArticleBlockNode = {
              id,
              el: item.el,
              transEl,
              text: item.text,
              isHeading: item.isHeading,
              done: false,
              dispatched: false,
            };
            existingArt.blocks.set(id, blk);
            existingArt.blockByEl.set(item.el, blk);
            existingArt.io.observe(item.el);
            added = true;
          }
          if (added) this.renderArticleBar(existingArt);
        }
        return;
      }
      const anchor =
        container.querySelector<HTMLElement>('[data-testid="longformRichTextComponent"]') ||
        container.querySelector<HTMLElement>('[data-testid="twitter-article-title"]') ||
        container.querySelector<HTMLElement>('[data-block="true"]:not([contenteditable="true"] *)');
      if (!anchor) return;

      const sampleBlocks = this.collectArticleBlocks(container, targetLang);
      if (sampleBlocks.length === 0) return;

      const host = document.createElement('div');
      host.className = 'plx-art-host';
      host.setAttribute('data-paraline-ignore', '1');
      host.addEventListener('click', (e) => e.stopPropagation());
      host.addEventListener('mousedown', (e) => e.stopPropagation());
      host.addEventListener('pointerdown', (e) => e.stopPropagation());

      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = TWEET_TRANSLATE_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);

      if (anchor.getAttribute('data-testid') === 'longformRichTextComponent' || anchor.getAttribute('data-block') === 'true') {
        anchor.insertAdjacentElement('beforebegin', host);
      } else {
        anchor.insertAdjacentElement('afterend', host);
      }

      const art: ArticleState = {
        container,
        anchor,
        host,
        mount,
        fixedHost: null,
        fixedMount: null,
        pinned: false,
        pinnedLeft: 0,
        pinnedWidth: 0,
        active: false,
        paused: false,
        hideOrig: false,
        initialBurst: true,
        preloadBottom: 700,
        engine: '',
        error: '',
        skipCache: false,
        blocks: new Map(),
        blockByEl: new WeakMap(),
        visibleIds: new Set(),
        io: null,
        flushTimer: null,
        inFlightReqs: new Map(),
      };
      this.articleByContainer.set(container, art);
      this.articles.add(art);
      this.renderArticleBar(art);
      void this.probeArticleCacheAutoExpand(art, sampleBlocks);
    });
  }

  // ---------------- Main Scanner ----------------
  scan() {
    if (!this.settings.xComposer.tweetTranslateButton) return;

    // Garbage-collect detached tweet / bio / card widgets
    for (const st of [...this.states]) {
      if (!st.el.isConnected) {
        this.removeInlineWidget(st);
      }
    }

    const targetLang = this.settings.targetLang;

    // 1. Standard & Quote Tweets (both Classic data-testid X and New Tailwind X)
    findTweetTextElements().forEach((el) => {
      this.attachInlineWidget(el, 'tweet', targetLang);
    });

    // 2. X Article / Rich Link Preview Cards (linked to parent tweet, or standalone if no lead-in text)
    this.scanPreviewCards(targetLang);

    // 3. Profile Bios, Sidebar "Relevant People" UserCells & HoverCards
    findBioElements().forEach((el) => {
      this.attachInlineWidget(el, 'bio', targetLang);
    });

    // 4. Full X Articles (Long-form posts)
    this.scanArticles(targetLang);
  }
}
