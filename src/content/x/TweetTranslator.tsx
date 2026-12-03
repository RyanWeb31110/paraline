import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import { isLikelyTargetLang } from '@/core/parsers';
import type { AppSettings, TargetLang, UiLang } from '@/core/types';

export type XTheme = 'light' | 'dim' | 'dark';

const TWEET_TEXT_SEL = '[data-testid="tweetText"]';

export function extractTweetText(el: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.nodeValue || '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elem = node as HTMLElement;
    if (elem.hasAttribute('data-paraline-ignore') || elem.classList.contains('paraline-trans')) return;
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

interface TweetWidgetState {
  id: number;
  el: HTMLElement;
  host: HTMLElement;
  mount: HTMLElement;
  sourceText: string;
  expanded: boolean;
  hideOrig: boolean;
  loading: boolean;
  translated: string;
  engine: string;
  error: string;
  copied: boolean;
  reqId: number;
}

interface TweetCardProps {
  uiLang: UiLang;
  theme: XTheme;
  expanded: boolean;
  hideOrig: boolean;
  loading: boolean;
  translated: string;
  engine: string;
  error: string;
  copied: boolean;
  onExpandOrTranslate: () => void;
  onToggleHideOrig: () => void;
  onCopy: () => void;
  onRetranslate: () => void;
  onCollapse: () => void;
}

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

function TweetTranslateCard({
  uiLang,
  theme,
  expanded,
  hideOrig,
  loading,
  translated,
  engine,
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
    return (
      <div class="plx-tt-wrap" data-theme={theme} onClick={stopNav} onMouseDown={stopNav} onPointerDown={stopNav}>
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
          <span>{hasCached ? t('xTweetExpandBtn') : t('xTweetTranslateBtn')}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      class="plx-tt-wrap"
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

const TWEET_TRANSLATE_CSS = `
  .plx-tt-wrap {
    --card-bg: #f8fafc;
    --card-border: rgba(99, 102, 241, 0.16);
    --card-div: rgba(15, 23, 42, 0.07);
    --text: #0f172a;
    --muted: #64748b;
    --accent: #4f46e5;
    --accent-soft: rgba(79, 70, 229, 0.10);
    --accent-soft-hover: rgba(79, 70, 229, 0.15);
    --skel: rgba(148, 163, 184, 0.28);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", sans-serif;
    margin-top: 6px;
    margin-bottom: 2px;
    width: 100%;
    box-sizing: border-box;
    display: block;
    cursor: default;
  }
  .plx-tt-wrap[data-theme="dim"] {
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
  .plx-tt-wrap[data-theme="dark"] {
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
  .plx-tt-body {
    font-size: 15px;
    line-height: 1.56;
    color: var(--text);
    white-space: pre-wrap;
    word-break: break-word;
    user-select: text;
    -webkit-user-select: text;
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
    gap: 8px;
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
  .plx-tt-engine {
    font-weight: 400;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 150px;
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
`;

export class XTweetTranslator {
  private settings: AppSettings;
  private getTheme: () => XTheme;
  private port: chrome.runtime.Port | null = null;
  private reqSeq = 1;
  private nextId = 1;
  private stateByEl = new WeakMap<HTMLElement, TweetWidgetState>();
  private states = new Set<TweetWidgetState>();
  private activeReqs = new Map<number, TweetWidgetState>();
  private scanTimer: number | null = null;
  private mo: MutationObserver | null = null;

  constructor(settings: AppSettings, getTheme: () => XTheme) {
    this.settings = settings;
    this.getTheme = getTheme;
  }

  start() {
    if (!this.mo) {
      this.mo = new MutationObserver(() => this.scheduleScan());
      this.mo.observe(document.body, { childList: true, subtree: true });
    }
    this.scan();
  }

  updateSettings(next: AppSettings) {
    const prevLang = this.settings.targetLang;
    const prevEnabled = this.settings.xComposer.tweetTranslateButton;
    const prevUi = this.settings.uiLang;
    this.settings = next;

    if (!next.xComposer.tweetTranslateButton) {
      this.teardownAll();
      return;
    }

    if (prevLang !== next.targetLang) {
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
      if (st.hideOrig) st.el.style.display = '';
      st.host.remove();
      this.stateByEl.delete(st.el);
    }
    this.states.clear();
    this.activeReqs.clear();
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
      const st = this.activeReqs.get(reqId);
      if (!st || st.reqId !== reqId) return;

      if (msg.type === 'partial') {
        st.translated = String(msg.text || '');
        this.renderState(st);
        return;
      }
      if (msg.type === 'item') {
        st.translated = String(msg.text || '');
        if (msg.engine) st.engine = String(msg.engine);
        st.loading = false;
        st.error = '';
        this.renderState(st);
        return;
      }
      if (msg.type === 'done') {
        if (msg.engine && !st.engine) st.engine = String(msg.engine);
        st.loading = false;
        if (msg.error && !st.translated) {
          st.error = String(msg.error);
        }
        this.activeReqs.delete(reqId);
        st.reqId = 0;
        this.renderState(st);
      }
    });
    port.onDisconnect.addListener(() => {
      this.port = null;
      const t = createTranslator(this.settings.uiLang);
      const lastErr = chrome.runtime.lastError?.message || '';
      for (const st of this.activeReqs.values()) {
        if (st.loading) {
          st.loading = false;
          st.reqId = 0;
          if (!st.translated) {
            st.error = /invalidated/i.test(lastErr) ? t('toastContextInvalidated') : t('toastDisconnected');
          }
          this.renderState(st);
        }
      }
      this.activeReqs.clear();
    });
    this.port = port;
    return port;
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
    const freshText = extractTweetText(st.el);
    if (freshText) st.sourceText = freshText;
    if (!st.sourceText) return;

    st.expanded = true;
    st.loading = true;
    st.error = '';
    if (skipCache) {
      st.translated = '';
      st.engine = '';
    }
    const req = this.reqSeq++;
    st.reqId = req;
    this.activeReqs.set(req, st);
    this.renderState(st);

    try {
      this.getPort().postMessage({
        type: 'batch',
        req,
        domain: 'web',
        targetLang: this.settings.targetLang,
        skipCache,
        items: [{ id: st.id, text: st.sourceText }],
      });
    } catch (err) {
      this.port = null;
      this.activeReqs.delete(req);
      st.reqId = 0;
      st.loading = false;
      const msg = String((err as Error)?.message || err || '');
      const t = createTranslator(this.settings.uiLang);
      st.error = /invalidated/i.test(msg) ? t('toastContextInvalidated') : msg || t('toastDisconnected');
      this.renderState(st);
    }
  }

  private renderState(st: TweetWidgetState) {
    if (!st.host.isConnected) return;
    render(
      <TweetTranslateCard
        uiLang={this.settings.uiLang}
        theme={this.getTheme()}
        expanded={st.expanded}
        hideOrig={st.hideOrig}
        loading={st.loading}
        translated={st.translated}
        engine={st.engine}
        error={st.error}
        copied={st.copied}
        onExpandOrTranslate={() => {
          if (st.translated.trim()) {
            st.expanded = true;
            this.renderState(st);
          } else {
            this.requestTranslate(st, false);
          }
        }}
        onToggleHideOrig={() => {
          st.hideOrig = !st.hideOrig;
          st.el.style.display = st.hideOrig ? 'none' : '';
          this.renderState(st);
        }}
        onCopy={() => {
          if (!st.translated) return;
          navigator.clipboard
            .writeText(st.translated)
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
          if (st.hideOrig) {
            st.hideOrig = false;
            st.el.style.display = '';
          }
          this.renderState(st);
        }}
      />,
      st.mount,
    );
  }

  scan() {
    if (!this.settings.xComposer.tweetTranslateButton) return;

    // Garbage-collect detached tweet widgets (X virtual scroll recycles off-screen tweets)
    for (const st of this.states) {
      if (!st.el.isConnected) {
        this.cancelStateReq(st);
        st.host.remove();
        this.states.delete(st);
        this.stateByEl.delete(st.el);
      }
    }

    const targetLang = this.settings.targetLang;
    document.querySelectorAll<HTMLElement>(TWEET_TEXT_SEL).forEach((el) => {
      // Never inject into editable composer boxes
      if (el.closest('[contenteditable="true"]')) return;

      // If full-page web translator is actively translating this tweet, hide our per-tweet widget to avoid double translation
      const existing = this.stateByEl.get(el);
      if (el.dataset.paralineState) {
        if (existing) {
          if (existing.hideOrig) {
            existing.hideOrig = false;
            el.style.display = '';
          }
          existing.host.style.display = 'none';
        }
        return;
      } else if (existing && existing.host.style.display === 'none') {
        existing.host.style.display = '';
      }

      const text = extractTweetText(el);
      const ok = isTranslatableTweet(text, targetLang);

      if (existing) {
        // Handle X virtual DOM reuse or "Show more" text expansion
        if (existing.sourceText !== text) {
          this.cancelStateReq(existing);
          if (existing.hideOrig) {
            existing.hideOrig = false;
            el.style.display = '';
          }
          existing.sourceText = text;
          existing.translated = '';
          existing.engine = '';
          existing.error = '';
          existing.loading = false;
          existing.expanded = false;
          if (!ok) {
            existing.host.remove();
            this.states.delete(existing);
            this.stateByEl.delete(el);
            return;
          }
          if (!existing.host.isConnected) {
            el.insertAdjacentElement('afterend', existing.host);
          }
          this.renderState(existing);
        }
        return;
      }

      if (!ok) return;

      const host = document.createElement('div');
      host.className = 'plx-tt-host';
      host.setAttribute('data-paraline-ignore', '1');
      // Prevent any click/pointer event inside our widget from triggering X's article navigation
      host.addEventListener('click', (e) => e.stopPropagation());
      host.addEventListener('mousedown', (e) => e.stopPropagation());
      host.addEventListener('pointerdown', (e) => e.stopPropagation());

      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = TWEET_TRANSLATE_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);

      el.insertAdjacentElement('afterend', host);

      const st: TweetWidgetState = {
        id: this.nextId++,
        el,
        host,
        mount,
        sourceText: text,
        expanded: false,
        hideOrig: false,
        loading: false,
        translated: '',
        engine: '',
        error: '',
        copied: false,
        reqId: 0,
      };
      this.stateByEl.set(el, st);
      this.states.add(st);
      this.renderState(st);
    });
  }
}
