import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings, UiLang } from '@/core/types';
import { extractTweetText, type XTheme } from './TweetTranslator';
import { findTweetArticles, findTweetTextElements } from './xDom';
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
    display: block;
    margin: 4px 0 2px;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  .plx-tl-bar {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
    opacity: 0.72;
    transition: opacity 0.15s ease;
  }
  .plx-tl-bar:hover {
    opacity: 1;
  }
  .plx-tl-btn {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 7px;
    border-radius: 999px;
    border: 1px solid rgba(15, 23, 42, 0.12);
    background: rgba(15, 23, 42, 0.03);
    color: #475569;
    font-size: 11px;
    font-weight: 500;
    line-height: 1.35;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
  }
  .plx-tl-btn:hover:not(:disabled) {
    background: rgba(79, 70, 229, 0.10);
    border-color: rgba(79, 70, 229, 0.30);
    color: #4f46e5;
  }
  .plx-tl-btn.done {
    background: rgba(16, 185, 129, 0.12);
    border-color: rgba(16, 185, 129, 0.32);
    color: #059669;
    font-weight: 600;
  }
  .plx-tl-btn:disabled {
    opacity: 0.55;
    cursor: wait;
  }
  .plx-tl-bar[data-theme="dim"] .plx-tl-btn,
  .plx-tl-bar[data-theme="dark"] .plx-tl-btn {
    border-color: rgba(255, 255, 255, 0.12);
    background: rgba(255, 255, 255, 0.04);
    color: #94a3b8;
  }
  .plx-tl-bar[data-theme="dim"] .plx-tl-btn:hover:not(:disabled),
  .plx-tl-bar[data-theme="dark"] .plx-tl-btn:hover:not(:disabled) {
    background: rgba(129, 140, 248, 0.16);
    border-color: rgba(129, 140, 248, 0.36);
    color: #a5b4fc;
  }
  .plx-tl-bar[data-theme="dim"] .plx-tl-btn.done,
  .plx-tl-bar[data-theme="dark"] .plx-tl-btn.done {
    color: #34d399;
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

function buildMarkdownInputForArticle(article: HTMLElement, statusId: string, fallbackHandle: string): TweetMarkdownInput {
  const rec = xTweetStore.get(statusId);
  const urlMap = xTweetStore.getUrlMap();
  const domAuthor = extractDomAuthor(article, fallbackHandle);
  const authorHandle = rec?.authorHandle || domAuthor.handle || fallbackHandle;
  const authorName = rec?.authorName || domAuthor.name || authorHandle;

  const textEl = getOwnTweetTextEl(article);
  const rawText = rec?.fullText || (textEl ? extractTweetText(textEl) : '');
  const text = expandShortUrlsInText(rawText, urlMap, true);
  const translation = getVisibleTranslationForArticle(article);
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

export async function triggerDirectDownload(url: string, filename: string): Promise<void> {
  try {
    const resp = await fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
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
  onCopyMd: () => void;
  onCopyThread: () => void;
  onDownloadMedia: () => void;
}

function TweetToolBarView(props: ToolBarProps) {
  const t = createTranslator(props.uiLang);
  const mediaLabel =
    props.dlState === 'busy'
      ? t('xDownloading')
      : props.dlState === 'done'
        ? t('xDownloaded')
        : props.hasVideo && props.mediaCount === 1
          ? t('xDownloadVideo')
          : props.mediaCount > 1
            ? t('xDownloadPhotos', { n: props.mediaCount })
            : t('xDownloadMedia');

  return (
    <div class="plx-tl-bar" data-theme={props.theme}>
      <button type="button" class={`plx-tl-btn${props.mdDone ? ' done' : ''}`} onClick={props.onCopyMd}>
        <span>{props.mdDone ? '✓' : '📋'}</span>
        <span>{props.mdDone ? t('xCopyMdDone') : t('xCopyMd')}</span>
      </button>

      {props.threadCount >= 2 && (
        <button type="button" class={`plx-tl-btn${props.threadDone ? ' done' : ''}`} onClick={props.onCopyThread}>
          <span>{props.threadDone ? '✓' : '🧵'}</span>
          <span>
            {props.threadDone ? t('xCopyThreadDone', { n: props.threadCount }) : t('xCopyThread', { n: props.threadCount })}
          </span>
        </button>
      )}

      {props.mediaCount > 0 && (
        <button
          type="button"
          class={`plx-tl-btn${props.dlState === 'done' ? ' done' : ''}`}
          disabled={props.dlState === 'busy'}
          onClick={props.onDownloadMedia}
        >
          <span>{props.dlState === 'done' ? '✓' : '↓'}</span>
          <span>{mediaLabel}</span>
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
      // Skip nested quote articles when collecting top-level thread tweets
      if (art.parentElement?.closest('article')) continue;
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
        onCopyMd={() => {
          const md = formatTweetMarkdown(buildMarkdownInputForArticle(slot.article, slot.statusId, slot.handle));
          navigator.clipboard
            .writeText(md)
            .then(() => {
              slot.mdDone = true;
              this.renderSlot(slot);
              window.setTimeout(() => {
                slot.mdDone = false;
                this.renderSlot(slot);
              }, 1800);
            })
            .catch(() => {});
        }}
        onCopyThread={() => {
          const items = this.collectThreadArticles(slot);
          if (items.length < 2) return;
          const inputs = items.map((it) => buildMarkdownInputForArticle(it.article, it.statusId, it.handle));
          const md = formatThreadMarkdown(inputs);
          navigator.clipboard
            .writeText(md)
            .then(() => {
              slot.threadDone = true;
              this.renderSlot(slot);
              window.setTimeout(() => {
                slot.threadDone = false;
                this.renderSlot(slot);
              }, 2000);
            })
            .catch(() => {});
        }}
        onDownloadMedia={() => {
          const list = this.getMediaForSlot(slot);
          if (list.length === 0 || slot.dlState === 'busy') return;
          slot.dlState = 'busy';
          this.renderSlot(slot);

          const rec: XTweetRecord | undefined = xTweetStore.get(slot.statusId);
          const safeHandle = (rec?.authorHandle || slot.handle || 'x').replace(/[^a-zA-Z0-9_-]/g, '');

          void (async () => {
            for (let i = 0; i < list.length; i++) {
              const item = list[i];
              const ext = guessMediaExt(item);
              const suffix = list.length > 1 ? `_${i + 1}` : '';
              await triggerDirectDownload(item.bestUrl, `${safeHandle}_${slot.statusId}${suffix}.${ext}`);
              if (i < list.length - 1) {
                await new Promise((r) => window.setTimeout(r, 220));
              }
            }
            slot.dlState = 'done';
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
      // Only attach the tool strip to top-level tweet articles (not nested quote articles)
      if (article.parentElement?.closest('article')) continue;

      const info = extractArticleStatusInfo(article);
      if (!info) continue;

      const groups = [...article.querySelectorAll<HTMLElement>('[role="group"]')].filter(
        (g) => g.closest('article') === article,
      );
      const actionBar = groups[groups.length - 1];
      if (!actionBar) continue;

      let slot = this.slotByArticle.get(article);
      if (!slot || !slot.host.isConnected) {
        const host = document.createElement('div');
        host.className = 'plx-tl-host';
        host.setAttribute('data-paraline-ignore', '1');
        host.addEventListener('click', (e) => e.stopPropagation());
        host.addEventListener('mousedown', (e) => e.stopPropagation());

        const shadow = host.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = TOOLS_CSS;
        const mount = document.createElement('div');
        shadow.append(style, mount);

        actionBar.insertAdjacentElement('beforebegin', host);

        slot = {
          article,
          host,
          mount,
          statusId: info.id,
          handle: info.handle,
          mdDone: false,
          threadDone: false,
          dlState: 'idle',
        };
        this.slotByArticle.set(article, slot);
        this.mountedSlots.add(slot);
      } else {
        slot.statusId = info.id;
        slot.handle = info.handle;
      }

      this.renderSlot(slot);
    }
  }
}
