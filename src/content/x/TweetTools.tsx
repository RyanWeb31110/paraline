import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings, UiLang } from '@/core/types';
import { extractCardText, extractTweetText, type XTheme } from './TweetTranslator';
import { findTweetActionBar, findTweetArticles, findTweetTextElements } from './xDom';
import { xTweetStore, type XTweetMediaItem, type XTweetRecord } from './xStore';
import {
  cleanTweetCanonicalUrl,
  expandShortUrlsInText,
  extractArticleStatusInfo,
  formatThreadMarkdown,
  formatTweetMarkdown,
  stripTrackingParams,
  toOrigTwitterImageUrl,
  type TweetMarkdownInput,
} from './xUtils';

const TOOLS_CSS = `
  :host {
    display: inline-flex;
    align-items: center;
    align-self: center;
    margin-left: 4px;
    flex-shrink: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  .plx-tl-bar {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }
  .plx-tl-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 2.5px;
    height: 22px;
    min-width: 24px;
    padding: 0 6px;
    border-radius: 999px;
    border: 1px solid rgba(79, 70, 229, 0.22);
    background: rgba(79, 70, 229, 0.07);
    color: #4f46e5;
    font-size: 10.5px;
    font-weight: 700;
    line-height: 1;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
  }
  .plx-tl-btn svg {
    width: 13px;
    height: 13px;
    display: block;
    flex-shrink: 0;
  }
  .plx-tl-btn:hover:not(:disabled) {
    background: rgba(79, 70, 229, 0.15);
    border-color: rgba(79, 70, 229, 0.42);
    color: #4338ca;
  }
  .plx-tl-btn:active:not(:disabled) {
    transform: scale(0.94);
  }
  .plx-tl-btn.done {
    background: rgba(16, 185, 129, 0.14);
    border-color: rgba(16, 185, 129, 0.36);
    color: #059669;
  }
  .plx-tl-btn:disabled {
    opacity: 0.5;
    cursor: wait;
  }
  .plx-tl-bar[data-theme="dim"] .plx-tl-btn,
  .plx-tl-bar[data-theme="dark"] .plx-tl-btn {
    background: rgba(129, 140, 248, 0.12);
    border-color: rgba(129, 140, 248, 0.28);
    color: #a5b4fc;
  }
  .plx-tl-bar[data-theme="dim"] .plx-tl-btn:hover:not(:disabled),
  .plx-tl-bar[data-theme="dark"] .plx-tl-btn:hover:not(:disabled) {
    background: rgba(129, 140, 248, 0.22);
    border-color: rgba(129, 140, 248, 0.48);
    color: #c7d2fe;
  }
  .plx-tl-bar[data-theme="dim"] .plx-tl-btn.done,
  .plx-tl-bar[data-theme="dark"] .plx-tl-btn.done {
    background: rgba(16, 185, 129, 0.18);
    border-color: rgba(52, 211, 153, 0.42);
    color: #34d399;
  }
  .plx-tl-count {
    font-size: 10.5px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
`;

function getOwnTweetTextEl(article: HTMLElement): HTMLElement | null {
  const els = findTweetTextElements(article);
  return els.find((el) => el.closest('article') === article) || null;
}

function getVisibleTranslationForArticle(article: HTMLElement): string {
  const textEl = getOwnTweetTextEl(article);
  if (!textEl) return '';
  const next = textEl.nextElementSibling;
  if (!next || !next.classList.contains('plx-tt-host') || !next.shadowRoot) return '';
  const body = next.shadowRoot.querySelector<HTMLElement>('.plx-tt-body');
  return body ? (body.textContent || '').trim() : '';
}

function extractDomAuthor(article: HTMLElement, fallbackHandle: string): { name: string; handle: string } {
  const links = [...article.querySelectorAll<HTMLAnchorElement>('a[href^="/"]')].filter(
    (a) => a.closest('article') === article,
  );
  let handle = fallbackHandle;
  let name = '';
  for (const a of links) {
    const href = a.getAttribute('href') || '';
    if (href.includes('/status/') || href.includes('/hashtag/') || href === '/') continue;
    const m = href.match(/^\/([A-Za-z0-9_]{1,20})$/);
    if (!m) continue;
    const txt = (a.innerText || a.textContent || '').trim();
    if (!txt) continue;
    if (txt.startsWith('@')) {
      if (!handle) handle = txt.slice(1);
    } else if (!name) {
      name = txt;
      if (!handle) handle = m[1];
    }
  }
  return { name: name || handle, handle };
}

function extractDomMedia(article: HTMLElement): XTweetMediaItem[] {
  const out: XTweetMediaItem[] = [];
  const seen = new Set<string>();
  const imgs = [...article.querySelectorAll<HTMLImageElement>('img[src*="pbs.twimg.com/media/"]')].filter(
    (img) => img.closest('article') === article,
  );
  for (const img of imgs) {
    const raw = img.getAttribute('src') || img.currentSrc || '';
    if (!raw) continue;
    const orig = toOrigTwitterImageUrl(raw);
    if (seen.has(orig)) continue;
    seen.add(orig);
    out.push({ type: 'photo', url: raw, bestUrl: orig });
  }
  return out;
}

function extractDomLongformMarkdown(article: HTMLElement): { markdown: string; hasTranslations: boolean } | null {
  const readView =
    article.querySelector<HTMLElement>('[data-testid="twitterArticleReadView"]') ||
    article.querySelector<HTMLElement>('[data-testid="longformRichTextComponent"]') ||
    article;

  const draftBlocks = [...readView.querySelectorAll<HTMLElement>('[data-block="true"]')].filter(
    (b) => !b.closest('[contenteditable="true"]') && b.closest('article') === article,
  );
  const titleEl =
    article.querySelector<HTMLElement>('[data-testid="twitter-article-title"]') ||
    (draftBlocks.length >= 2 ? article.querySelector<HTMLElement>('h1') : null);

  // Also detect New Tailwind X Article pages rendered with semantic <h1> + multiple <p>/<h2>/<li> inside <article>
  let blocks: HTMLElement[] = draftBlocks;
  if (blocks.length === 0) {
    const richSemantic = [...readView.querySelectorAll<HTMLElement>('h1, h2, h3, h4, p, li, blockquote, pre')].filter(
      (el) =>
        el.closest('article') === article &&
        !el.closest('[data-paraline-ignore], [role="group"], [contenteditable="true"]') &&
        !el.querySelector('p, h1, h2, h3, ul, ol, article'),
    );
    if (richSemantic.length >= 3 || (titleEl && richSemantic.length >= 1)) {
      blocks = richSemantic;
    }
  }

  if (!titleEl && blocks.length < 2) return null;

  const lines: string[] = [];
  let hasTranslations = false;
  const seenEls = new Set<HTMLElement>();

  const appendBlockTrans = (el: HTMLElement) => {
    const next = el.nextElementSibling;
    if (next && next.classList.contains('plx-art-trans')) {
      const tr = (next.textContent || '').trim();
      if (tr) {
        hasTranslations = true;
        lines.push(
          tr
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n'),
        );
        lines.push('');
      }
    }
  };

  if (titleEl && titleEl.closest('article') === article) {
    seenEls.add(titleEl);
    const titleTxt = extractTweetText(titleEl);
    if (titleTxt) {
      lines.push(`# ${titleTxt}`, '');
      appendBlockTrans(titleEl);
    }
  }

  for (const el of blocks) {
    if (seenEls.has(el)) continue;
    seenEls.add(el);

    if (el.tagName === 'PRE' || el.classList.contains('longform-code-block')) {
      const code = (el.textContent || '').trim();
      if (code) lines.push('```', code, '```', '');
      continue;
    }

    const txt = extractTweetText(el);
    if (!txt) continue;

    const tag = el.tagName;
    if (tag === 'H1' || el.classList.contains('longform-header-one')) {
      lines.push(`# ${txt}`, '');
    } else if (tag === 'H2' || el.classList.contains('longform-header-two')) {
      lines.push(`## ${txt}`, '');
    } else if (tag === 'H3' || tag === 'H4') {
      lines.push(`### ${txt}`, '');
    } else if (tag === 'BLOCKQUOTE' || el.closest('blockquote')) {
      lines.push(txt.split('\n').map((l) => `> ${l}`).join('\n'), '');
    } else if (tag === 'LI' || el.closest('li')) {
      lines.push(`- ${txt}`);
    } else {
      lines.push(txt, '');
    }
    appendBlockTrans(el);
  }

  const markdown = lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return markdown.length >= 20 ? { markdown, hasTranslations } : null;
}

function isBareArticleLinkText(text: string): boolean {
  const s = text.trim();
  if (!s) return true;
  return /^https?:\/\/(?:x|twitter)\.com\/i\/article\/\d+\S*$/i.test(s);
}

function buildMarkdownInputForArticle(article: HTMLElement, statusId: string, fallbackHandle: string): TweetMarkdownInput {
  const rec = xTweetStore.get(statusId);
  const urlMap = xTweetStore.getUrlMap();
  const domAuthor = extractDomAuthor(article, fallbackHandle);
  const authorHandle = rec?.authorHandle || domAuthor.handle || fallbackHandle;
  const authorName = rec?.authorName || domAuthor.name || authorHandle;

  const textEl = getOwnTweetTextEl(article);
  const rawText = rec?.fullText || (textEl ? extractTweetText(textEl) : '');
  let text = expandShortUrlsInText(rawText, urlMap, true);
  let translation = getVisibleTranslationForArticle(article);

  // X Article support:
  // 1) If viewing the full X Article in DOM (especially with Paraline block translations), extract structured Markdown
  // 2) Else if GraphQL captured the full ArticleByTweetId content_state, use its complete Markdown
  // 3) Else if text is only a bare https://x.com/i/article/... link on a timeline preview card, include card title/excerpt
  const domArticle = extractDomLongformMarkdown(article);
  let gqlArticleMd = rec?.articleMarkdown?.trim() || '';
  if (gqlArticleMd && rec?.articleTitle && !gqlArticleMd.startsWith(`# ${rec.articleTitle}`)) {
    gqlArticleMd = `# ${rec.articleTitle}\n\n${gqlArticleMd}`;
  }
  if (domArticle && (domArticle.hasTranslations || domArticle.markdown.length >= gqlArticleMd.length)) {
    const leadIn = !isBareArticleLinkText(text) ? `${text}\n\n` : '';
    text = `${leadIn}${domArticle.markdown}`.trim();
    if (domArticle.hasTranslations) translation = '';
  } else if (gqlArticleMd) {
    const leadIn = !isBareArticleLinkText(text) ? `${text}\n\n` : '';
    text = `${leadIn}${gqlArticleMd}`.trim();
  } else if (isBareArticleLinkText(text)) {
    const cardEl =
      article.querySelector<HTMLElement>('[data-testid="twitterArticlePreview"], [data-testid="articlePreview"], [data-testid="card.wrapper"], a[href*="/article/"]') ||
      null;
    if (cardEl && cardEl.closest('article') === article) {
      const cardText = extractCardText(cardEl);
      if (cardText.length >= 12) {
        text = text ? `${cardText}\n\n${text}` : cardText;
      }
    }
  }

  const media = rec?.media?.length ? rec.media : extractDomMedia(article);

  let quote: TweetMarkdownInput['quote'];
  // Check nested quote <article> (New Tailwind X) or classic quote record
  const nestedArt = [...article.querySelectorAll<HTMLElement>('article')].find((a) => a !== article);
  if (nestedArt) {
    const qInfo = extractArticleStatusInfo(nestedArt);
    const qRec = qInfo ? xTweetStore.get(qInfo.id) : rec?.quotedTweetId ? xTweetStore.get(rec.quotedTweetId) : undefined;
    const qDomAuthor = extractDomAuthor(nestedArt, qInfo?.handle || qRec?.authorHandle || '');
    const qTextEl = getOwnTweetTextEl(nestedArt);
    const qRawText = qRec?.fullText || (qTextEl ? extractTweetText(qTextEl) : '');
    if (qRawText) {
      quote = {
        authorName: qRec?.authorName || qDomAuthor.name,
        authorHandle: qRec?.authorHandle || qDomAuthor.handle,
        url: qInfo ? cleanTweetCanonicalUrl(qRec?.authorHandle || qInfo.handle, qInfo.id) : undefined,
        text: expandShortUrlsInText(qRawText, urlMap, true),
        translation: getVisibleTranslationForArticle(nestedArt) || undefined,
      };
    }
  } else if (rec?.quotedTweetId) {
    const qRec = xTweetStore.get(rec.quotedTweetId);
    if (qRec) {
      quote = {
        authorName: qRec.authorName,
        authorHandle: qRec.authorHandle,
        url: cleanTweetCanonicalUrl(qRec.authorHandle, qRec.id),
        text: expandShortUrlsInText(qRec.fullText, urlMap, true),
      };
    }
  }

  return {
    id: statusId,
    authorName,
    authorHandle,
    url: cleanTweetCanonicalUrl(authorHandle, statusId),
    createdAtMs: rec?.createdAtMs,
    text,
    translation: translation || undefined,
    media,
    quote,
  };
}

function guessMediaExt(item: XTweetMediaItem): string {
  if (item.type === 'video' || item.type === 'animated_gif') return 'mp4';
  try {
    const u = new URL(item.bestUrl);
    const fmt = u.searchParams.get('format');
    if (fmt) return fmt.toLowerCase();
    const m = u.pathname.match(/\.([a-z0-9]+)$/i);
    if (m) return m[1].toLowerCase();
  } catch {}
  return 'jpg';
}

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export async function triggerDirectDownload(
  url: string,
  filename: string,
  onProgress?: (label: string) => void,
): Promise<void> {
  try {
    onProgress?.('…');
    const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

    const totalBytes = Number(resp.headers.get('content-length') || 0);
    let blob: Blob;

    if (resp.body && typeof resp.body.getReader === 'function') {
      const reader = resp.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      let lastReport = 0;

      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          const now = Date.now();
          if (onProgress && now - lastReport >= 120) {
            lastReport = now;
            if (totalBytes > 0) {
              const pct = Math.min(99, Math.max(1, Math.round((loaded / totalBytes) * 100)));
              onProgress(`${pct}%`);
            } else {
              const mb = loaded / (1024 * 1024);
              onProgress(mb >= 1 ? `${mb.toFixed(1)}M` : `${Math.max(1, Math.round(loaded / 1024))}K`);
            }
          }
        }
      }
      const mime = resp.headers.get('content-type') || 'application/octet-stream';
      blob = new Blob(chunks, { type: mime });
    } else {
      blob = await resp.blob();
    }

    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(objUrl);
    }, 1500);
  } catch {
    // Graceful fallback if CDN restricts CORS
    window.open(url, '_blank', 'noopener');
  }
}

interface ToolBarProps {
  uiLang: UiLang;
  theme: XTheme;
  threadCount: number;
  mediaCount: number;
  hasVideo: boolean;
  mdDone: boolean;
  threadDone: boolean;
  dlState: 'idle' | 'busy' | 'done';
  dlProgress: string;
  onCopyMd: () => void;
  onCopyThread: () => void;
  onDownloadMedia: () => void;
}

function TweetToolBarView(props: ToolBarProps) {
  const t = createTranslator(props.uiLang);
  const mediaTip =
    props.dlState === 'busy'
      ? t('xDownloading')
      : props.dlState === 'done'
        ? t('xDownloaded')
        : props.hasVideo && props.mediaCount === 1
          ? t('xDownloadVideo')
          : props.mediaCount > 1
            ? t('xDownloadPhotos', { n: props.mediaCount })
            : t('xDownloadMedia');
  const mdTip = props.mdDone ? t('xCopyMdDone') : t('xCopyMd');
  const threadTip = props.threadDone
    ? t('xCopyThreadDone', { n: props.threadCount })
    : t('xCopyThread', { n: props.threadCount });

  return (
    <div class="plx-tl-bar" data-theme={props.theme}>
      <button
        type="button"
        class={`plx-tl-btn${props.mdDone ? ' done' : ''}`}
        title={mdTip}
        aria-label={mdTip}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          props.onCopyMd();
        }}
      >
        {props.mdDone ? (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <span>MD</span>
        )}
      </button>

      {props.threadCount >= 2 && (
        <button
          type="button"
          class={`plx-tl-btn${props.threadDone ? ' done' : ''}`}
          title={threadTip}
          aria-label={threadTip}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            props.onCopyThread();
          }}
        >
          {props.threadDone ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="8" y1="6" x2="21" y2="6" />
                <line x1="8" y1="12" x2="21" y2="12" />
                <line x1="8" y1="18" x2="21" y2="18" />
                <circle cx="3.5" cy="6" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="3.5" cy="12" r="1.2" fill="currentColor" stroke="none" />
                <circle cx="3.5" cy="18" r="1.2" fill="currentColor" stroke="none" />
              </svg>
              <span class="plx-tl-count">{props.threadCount}</span>
            </>
          )}
        </button>
      )}

      {props.mediaCount > 0 && (
        <button
          type="button"
          class={`plx-tl-btn${props.dlState === 'done' ? ' done' : ''}`}
          title={mediaTip}
          aria-label={mediaTip}
          disabled={props.dlState === 'busy'}
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            props.onDownloadMedia();
          }}
        >
          {props.dlState === 'done' ? (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          ) : props.dlState === 'busy' ? (
            <span class="plx-tl-count">{props.dlProgress || '…'}</span>
          ) : (
            <>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              {props.mediaCount > 1 && <span class="plx-tl-count">{props.mediaCount}</span>}
            </>
          )}
        </button>
      )}
    </div>
  );
}

interface WidgetSlot {
  article: HTMLElement;
  host: HTMLElement;
  mount: HTMLElement;
  statusId: string;
  handle: string;
  mdDone: boolean;
  threadDone: boolean;
  dlState: 'idle' | 'busy' | 'done';
  dlProgress: string;
}

export class XTweetTools {
  private settings: AppSettings;
  private getTheme: () => XTheme;
  private slotByArticle = new WeakMap<HTMLElement, WidgetSlot>();
  private mountedSlots = new Set<WidgetSlot>();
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
    this.settings = next;
    if (!next.xComposer.tweetTools) {
      this.teardownTools();
    }
    this.scan();
  }

  private scheduleScan() {
    if (this.scanTimer) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, 280);
  }

  private teardownTools() {
    for (const slot of this.mountedSlots) {
      slot.host.remove();
      this.slotByArticle.delete(slot.article);
    }
    this.mountedSlots.clear();
  }

  /**
   * Expands t.co links in the DOM to real destination URLs with tracking params stripped.
   */
  private cleanLinksInDom() {
    if (!this.settings.xComposer.cleanLinks) return;
    const urlMap = xTweetStore.getUrlMap();
    document.querySelectorAll<HTMLAnchorElement>('article a[href]').forEach((a) => {
      if (a.dataset.paralineClean === '1') return;
      const href = a.getAttribute('href') || '';
      if (!href) return;

      if (/^https?:\/\/t\.co\/[A-Za-z0-9]+/i.test(href)) {
        const expanded = urlMap.get(href);
        if (expanded) {
          const clean = stripTrackingParams(expanded);
          a.setAttribute('href', clean);
          a.setAttribute('title', clean);
          a.dataset.paralineClean = '1';
        }
        return;
      }

      if (/^https?:\/\//i.test(href)) {
        const clean = stripTrackingParams(href);
        if (clean !== href) {
          a.setAttribute('href', clean);
        }
        a.dataset.paralineClean = '1';
      }
    });
  }

  /**
   * Finds all tweets on the current page belonging to the same author's thread as `target`.
   */
  private collectThreadArticles(target: WidgetSlot): Array<{ article: HTMLElement; statusId: string; handle: string; order: bigint }> {
    const targetRec = xTweetStore.get(target.statusId);
    const targetHandle = (targetRec?.authorHandle || target.handle).toLowerCase();
    if (!targetHandle) return [];

    const convId = targetRec?.conversationId;
    const isDetailPage = /\/status\/\d+/.test(location.pathname);
    const matches: Array<{ article: HTMLElement; statusId: string; handle: string; order: bigint }> = [];
    const seenIds = new Set<string>();

    for (const art of findTweetArticles()) {
      // Skip nested quote-card articles (which have no engagement action bar), while keeping retweeted articles
      if (!findTweetActionBar(art)) continue;
      const info = extractArticleStatusInfo(art);
      if (!info || seenIds.has(info.id)) continue;
      const rec = xTweetStore.get(info.id);
      const h = (rec?.authorHandle || info.handle).toLowerCase();
      if (h !== targetHandle) continue;

      const sameConv = Boolean(convId && rec?.conversationId && rec.conversationId === convId);
      if (sameConv || isDetailPage) {
        seenIds.add(info.id);
        let order = 0n;
        try {
          order = BigInt(info.id);
        } catch {}
        matches.push({ article: art, statusId: info.id, handle: rec?.authorHandle || info.handle, order });
      }
    }

    matches.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
    return matches;
  }

  private getMediaForSlot(slot: WidgetSlot): XTweetMediaItem[] {
    const rec = xTweetStore.get(slot.statusId);
    if (rec?.media?.length) return rec.media;
    return extractDomMedia(slot.article);
  }

  private renderSlot(slot: WidgetSlot) {
    if (!slot.host.isConnected) return;
    const media = this.getMediaForSlot(slot);
    const hasVideo = media.some((m) => m.type === 'video' || m.type === 'animated_gif');
    const threadItems = this.collectThreadArticles(slot);

    render(
      <TweetToolBarView
        uiLang={this.settings.uiLang}
        theme={this.getTheme()}
        threadCount={threadItems.length}
        mediaCount={media.length}
        hasVideo={hasVideo}
        mdDone={slot.mdDone}
        threadDone={slot.threadDone}
        dlState={slot.dlState}
        dlProgress={slot.dlProgress}
        onCopyMd={() => {
          const md = formatTweetMarkdown(buildMarkdownInputForArticle(slot.article, slot.statusId, slot.handle));
          void copyTextWithFallback(md).then((ok) => {
            if (!ok) return;
            slot.mdDone = true;
            this.renderSlot(slot);
            window.setTimeout(() => {
              slot.mdDone = false;
              this.renderSlot(slot);
            }, 1800);
          });
        }}
        onCopyThread={() => {
          const items = this.collectThreadArticles(slot);
          if (items.length < 2) return;
          const inputs = items.map((it) => buildMarkdownInputForArticle(it.article, it.statusId, it.handle));
          const md = formatThreadMarkdown(inputs);
          void copyTextWithFallback(md).then((ok) => {
            if (!ok) return;
            slot.threadDone = true;
            this.renderSlot(slot);
            window.setTimeout(() => {
              slot.threadDone = false;
              this.renderSlot(slot);
            }, 2000);
          });
        }}
        onDownloadMedia={() => {
          const list = this.getMediaForSlot(slot);
          if (list.length === 0 || slot.dlState === 'busy') return;
          slot.dlState = 'busy';
          slot.dlProgress = '0%';
          this.renderSlot(slot);

          const rec: XTweetRecord | undefined = xTweetStore.get(slot.statusId);
          const safeHandle = (rec?.authorHandle || slot.handle || 'x').replace(/[^a-zA-Z0-9_-]/g, '');

          void (async () => {
            for (let i = 0; i < list.length; i++) {
              const item = list[i];
              const ext = guessMediaExt(item);
              const suffix = list.length > 1 ? `_${i + 1}` : '';
              const prefix = list.length > 1 ? `${i + 1}/${list.length} ` : '';
              await triggerDirectDownload(item.bestUrl, `${safeHandle}_${slot.statusId}${suffix}.${ext}`, (lbl) => {
                slot.dlProgress = `${prefix}${lbl}`;
                this.renderSlot(slot);
              });
              if (i < list.length - 1) {
                await new Promise((r) => window.setTimeout(r, 220));
              }
            }
            slot.dlState = 'done';
            slot.dlProgress = '';
            this.renderSlot(slot);
            window.setTimeout(() => {
              slot.dlState = 'idle';
              this.renderSlot(slot);
            }, 2000);
          })();
        }}
      />,
      slot.mount,
    );
  }

  scan() {
    this.cleanLinksInDom();
    if (!this.settings.xComposer.tweetTools) return;

    for (const s of [...this.mountedSlots]) {
      if (!s.article.isConnected || !s.host.isConnected) {
        s.host.remove();
        this.mountedSlots.delete(s);
      }
    }

    for (const article of findTweetArticles()) {
      try {
        const info = extractArticleStatusInfo(article);
        if (!info) continue;

        // Only articles with a real engagement action bar get the inline tool strip
        // (naturally skips quote-tweet preview cards while supporting New X retweets wrapped in an outer <article>)
        const actionBar = findTweetActionBar(article);
        if (!actionBar) continue;

        let slot = this.slotByArticle.get(article);
        if (!slot || !slot.host.isConnected) {
          const host = document.createElement('div');
          host.className = 'plx-tl-host';
          host.setAttribute('data-paraline-ignore', '1');
          // Must set position:relative + high z-index so X's stretched overlay <a href="/status/..."> never covers our buttons
          host.style.cssText =
            'display:inline-flex;align-items:center;align-self:center;margin-left:4px;flex-shrink:0;position:relative;z-index:20;pointer-events:auto;';
          host.addEventListener('click', (e) => e.stopPropagation());
          host.addEventListener('mousedown', (e) => e.stopPropagation());
          host.addEventListener('pointerdown', (e) => e.stopPropagation());

          const shadow = host.attachShadow({ mode: 'open' });
          const style = document.createElement('style');
          style.textContent = TOOLS_CSS;
          const mount = document.createElement('div');
          shadow.append(style, mount);

          // Mount inline at the right end of X's native action bar ([role="group"]) for zero extra vertical height
          actionBar.appendChild(host);

          slot = {
            article,
            host,
            mount,
            statusId: info.id,
            handle: info.handle,
            mdDone: false,
            threadDone: false,
            dlState: 'idle',
            dlProgress: '',
          };
          this.slotByArticle.set(article, slot);
          this.mountedSlots.add(slot);
        } else {
          slot.statusId = info.id;
          slot.handle = info.handle;
          // Re-anchor if X replaced the actionBar DOM node or if host was previously mounted before the real bar appeared
          if (slot.host.parentElement !== actionBar) {
            actionBar.appendChild(slot.host);
          }
        }

        this.renderSlot(slot);
      } catch {}
    }
  }
}
