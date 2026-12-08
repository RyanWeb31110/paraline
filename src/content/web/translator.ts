import type { AppSettings, BilingualStyle, DisplayMode, TranslateScope } from '@/core/types';
import { type ElementKind, findHoverCandidate, findTranslatableBlocks, isVisuallyHidden } from './extractor';

const STYLE_ID = 'paraline-web-styles';

export interface HoverOriginalInfo {
  orig: string;
  rect: { top: number; left: number; bottom: number; width: number };
}

const ICON_GLYPH_RE = /^[↗→←↑↓▾▴›‹⌄⌃•·\s]+$/;

function isIgnorableWrapperChild(node: ChildNode): boolean {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = (node.nodeValue || '').trim();
    return !val || ICON_GLYPH_RE.test(val);
  }
  if (node.nodeType === Node.COMMENT_NODE) return true;
  if (node.nodeType !== Node.ELEMENT_NODE) return false;
  const el = node as HTMLElement;
  if (el.tagName === 'SVG' || el.tagName === 'IMG' || el.tagName === 'I') return true;
  if (isVisuallyHidden(el)) return true;
  // A wrapper span/div containing only an SVG/img or arrow glyph and no visible words
  if (el.tagName === 'SPAN' || el.tagName === 'DIV') {
    const txt = (el.innerText || el.textContent || '').trim();
    if (!txt && el.querySelector('svg, img')) return true;
    if (txt && ICON_GLYPH_RE.test(txt)) return true;
  }
  return false;
}

function ensurePageStyles() {
  let style = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    document.head.appendChild(style);
  }
  style.textContent = `
    /* Non-destructive original content wrapper */
    .paraline-orig {
      display: contents;
    }

    /* Base translated node — crisp, native, zero chunky boxes */
    .paraline-trans {
      display: block;
      margin-top: 0.3em;
      font-size: 0.95em;
      font-weight: 400;
      font-style: normal;
      line-height: 1.62;
      letter-spacing: 0.01em;
      color: inherit;
      transition: opacity 0.16s ease;
    }

    /* Headings (h1–h3): elegant scaled subtitle, never a giant bulky banner */
    [data-paraline-kind="heading"] > .paraline-trans {
      font-size: 0.66em;
      font-weight: 500;
      line-height: 1.38;
      margin-top: 0.28em;
      opacity: 0.82;
      letter-spacing: 0;
    }

    /* Left sidebar TOC items: neat stacked bilingual right beneath each TOC entry */
    [data-paraline-kind="toc-item"] {
      flex-direction: column !important;
      align-items: flex-start !important;
    }
    [data-paraline-kind="toc-item"] > .paraline-trans {
      display: block;
      margin-top: 2px;
      font-size: 0.9em;
      line-height: 1.4;
      opacity: 0.78;
      padding: 0 !important;
      border: none !important;
      background: transparent !important;
      text-decoration: none !important;
    }

    /* Compact inline UI controls (buttons like "Read the paper ↗", "Share", dates, tags):
       in bilingual mode, KEEP original text + icons intact and show subtle inline translation beside it! */
    [data-paraline-kind="compact"] > .paraline-trans {
      display: inline;
      margin-top: 0;
      padding: 0 !important;
      border: none !important;
      background: transparent !important;
      text-decoration: none !important;
      font-size: 0.9em;
      font-weight: inherit;
      line-height: inherit;
      opacity: 0.78;
    }
    html[data-paraline-mode="bilingual"] [data-paraline-kind="compact"][data-paraline-state="done"] > .paraline-trans::before,
    html[data-paraline-mode="hover"] [data-paraline-kind="compact"][data-paraline-state="done"] > .paraline-trans::before {
      content: " · ";
      opacity: 0.55;
    }

    /* ---- 4 Tasteful Bilingual Visual Styles ---- */
    /* 1. minimal (default): clean typographic hierarchy, zero box/border */
    html[data-paraline-style="minimal"] [data-paraline-kind="block"] > .paraline-trans {
      opacity: 0.88;
    }

    /* 2. border: crisp subtle accent line on the left, zero background fill */
    html[data-paraline-style="border"] [data-paraline-kind="block"] > .paraline-trans,
    html[data-paraline-style="border"] [data-paraline-kind="heading"] > .paraline-trans {
      border-left: 2.5px solid rgba(99, 102, 241, 0.45);
      padding-left: 0.7em;
    }

    /* 3. dim: softly dim original text so translation pops naturally */
    html[data-paraline-mode="bilingual"][data-paraline-style="dim"] [data-paraline-kind="block"][data-paraline-state="done"] > .paraline-orig,
    html[data-paraline-mode="bilingual"][data-paraline-style="dim"] [data-paraline-kind="heading"][data-paraline-state="done"] > .paraline-orig,
    html[data-paraline-mode="bilingual"][data-paraline-style="dim"] [data-paraline-kind="toc-item"][data-paraline-state="done"] > .paraline-orig {
      display: inline;
      opacity: 0.48;
    }
    html[data-paraline-style="dim"] [data-paraline-kind="block"] > .paraline-trans,
    html[data-paraline-style="dim"] [data-paraline-kind="heading"] > .paraline-trans,
    html[data-paraline-style="dim"] [data-paraline-kind="toc-item"] > .paraline-trans {
      opacity: 1;
    }

    /* 4. underline: delicate dashed underline, great for lists & tables */
    html[data-paraline-style="underline"] [data-paraline-kind="block"] > .paraline-trans {
      text-decoration: underline;
      text-decoration-style: dashed;
      text-decoration-color: rgba(99, 102, 241, 0.38);
      text-underline-offset: 4px;
      text-decoration-thickness: 1px;
    }

    /* ---- Replace & Replace-Hover modes: hide original text while keeping icons intact! ---- */
    html[data-paraline-mode="replace"] [data-paraline-state="done"] > .paraline-orig,
    html[data-paraline-mode="replace-hover"] [data-paraline-state="done"] > .paraline-orig {
      display: none !important;
    }
    html[data-paraline-mode="replace"] [data-paraline-state="done"] > .paraline-trans,
    html[data-paraline-mode="replace-hover"] [data-paraline-state="done"] > .paraline-trans {
      margin-top: 0;
      padding: 0 !important;
      border: none !important;
      background: transparent !important;
      text-decoration: none !important;
      font-size: inherit !important;
      font-weight: inherit !important;
      line-height: inherit !important;
      opacity: 1 !important;
    }
    html[data-paraline-mode="replace"] [data-paraline-kind="compact"][data-paraline-state="done"] > .paraline-trans::before,
    html[data-paraline-mode="replace-hover"] [data-paraline-kind="compact"][data-paraline-state="done"] > .paraline-trans::before {
      content: none !important;
    }
    html[data-paraline-mode="replace-hover"] [data-paraline-state="done"]:hover {
      outline: 1px dashed rgba(99, 102, 241, 0.32);
      outline-offset: 2px;
      border-radius: 4px;
    }

    /* Release CSS line-clamp / -webkit-box clipping on translated elements (e.g. Tailwind line-clamp-2/3 blog cards)
       so bilingual translations are never silently clipped off the bottom */
    [data-paraline-clamped="1"][data-paraline-state="queued"],
    [data-paraline-clamped="1"][data-paraline-state="done"] {
      display: block !important;
      -webkit-line-clamp: unset !important;
      line-clamp: unset !important;
      -webkit-box-orient: initial !important;
      overflow: visible !important;
      max-height: none !important;
    }

    /* Streaming cursor */
    .paraline-trans.paraline-loading::after {
      content: " ▍";
      opacity: 0.45;
      animation: paraline-blink 0.9s infinite;
    }
    @keyframes paraline-blink {
      0%, 100% { opacity: 0.15; }
      50% { opacity: 0.75; }
    }
  `;
}

interface ManagedNode {
  id: number;
  el: HTMLElement;
  origWrap: HTMLSpanElement;
  transEl: HTMLSpanElement;
  text: string;
  kind: ElementKind;
}

export interface WebEffectivePrefs {
  displayMode: DisplayMode;
  style: BilingualStyle;
  scope: TranslateScope;
}

export class WebPageTranslator {
  private active = false;
  private settings: AppSettings;
  private prefs: WebEffectivePrefs;
  private port: chrome.runtime.Port | null = null;
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private nextId = 1;
  private reqSeq = 1;
  private nodesById = new Map<number, ManagedNode>();
  private nodeByEl = new WeakMap<HTMLElement, ManagedNode>();
  private pendingByReq = new Map<number, number[]>();
  private visibleIds = new Set<number>();
  private urgentIds = new Set<number>();
  private preloadBottom = 700;
  private initialBurst = true;
  private flushTimer: number | null = null;

  private hoverShowTimer: number | null = null;
  private hoverTranslateTimer: number | null = null;
  private currentHoverOrigEl: HTMLElement | null = null;

  private onStateChange?: (active: boolean) => void;
  private onHoverOriginal?: (info: HoverOriginalInfo | null) => void;
  private onError?: (msg: string) => void;

  private boundMouseOver: (e: MouseEvent) => void;
  private boundMouseOut: (e: MouseEvent) => void;

  constructor(
    settings: AppSettings,
    prefs: WebEffectivePrefs,
    callbacks: {
      onStateChange?: (active: boolean) => void;
      onHoverOriginal?: (info: HoverOriginalInfo | null) => void;
      onError?: (msg: string) => void;
    } = {},
  ) {
    this.settings = settings;
    this.prefs = prefs;
    this.onStateChange = callbacks.onStateChange;
    this.onHoverOriginal = callbacks.onHoverOriginal;
    this.onError = callbacks.onError;
    this.boundMouseOver = this.handleMouseOver.bind(this);
    this.boundMouseOut = this.handleMouseOut.bind(this);
  }

  isActive(): boolean {
    return this.active;
  }

  getPrefs(): WebEffectivePrefs {
    return this.prefs;
  }

  updateConfig(nextSettings: AppSettings, nextPrefs: WebEffectivePrefs) {
    const prevScope = this.prefs.scope;
    const prevMode = this.prefs.displayMode;
    const prevLang = this.settings.targetLang;

    this.settings = nextSettings;
    this.prefs = nextPrefs;

    if (!this.active) return;

    this.syncRootAttrs();

    if (prevLang !== nextSettings.targetLang) {
      this.stop();
      this.start();
      return;
    }

    if (prevMode === 'hover' && nextPrefs.displayMode !== 'hover') {
      this.setupObservers();
      this.scan(document.body);
      return;
    }

    if (prevMode !== 'hover' && nextPrefs.displayMode === 'hover') {
      this.io?.disconnect();
      this.io = null;
      this.mo?.disconnect();
      this.mo = null;
      return;
    }

    if (prevScope !== nextPrefs.scope) {
      if (
        (prevScope === 'content' && (nextPrefs.scope === 'smart' || nextPrefs.scope === 'full')) ||
        (prevScope === 'smart' && nextPrefs.scope === 'full')
      ) {
        this.scan(document.body);
      } else {
        this.stop();
        this.start();
      }
    }
  }

  private syncRootAttrs() {
    const root = document.documentElement;
    if (this.active) {
      root.dataset.paralineActive = '1';
      root.dataset.paralineMode = this.prefs.displayMode;
      root.dataset.paralineStyle = this.prefs.style;
    } else {
      delete root.dataset.paralineActive;
      delete root.dataset.paralineMode;
      delete root.dataset.paralineStyle;
    }
  }

  toggle(): boolean {
    if (this.active) this.stop();
    else this.start();
    return this.active;
  }

  start() {
    if (this.active) return;
    ensurePageStyles();
    this.active = true;
    this.syncRootAttrs();
    this.onStateChange?.(true);

    document.addEventListener('mouseover', this.boundMouseOver, true);
    document.addEventListener('mouseout', this.boundMouseOut, true);

    if (this.prefs.displayMode !== 'hover') {
      this.setupObservers();
      this.scan(document.body);
    }
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.syncRootAttrs();
    this.onStateChange?.(false);
    this.onHoverOriginal?.(null);

    document.removeEventListener('mouseover', this.boundMouseOver, true);
    document.removeEventListener('mouseout', this.boundMouseOut, true);
    if (this.hoverShowTimer) clearTimeout(this.hoverShowTimer);
    if (this.hoverTranslateTimer) clearTimeout(this.hoverTranslateTimer);
    this.hoverShowTimer = null;
    this.hoverTranslateTimer = null;
    this.currentHoverOrigEl = null;

    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }
    this.io?.disconnect();
    this.io = null;
    this.mo?.disconnect();
    this.mo = null;
    try {
      this.port?.postMessage({ type: 'cancel' });
      this.port?.disconnect();
    } catch {}
    this.port = null;
    this.visibleIds.clear();
    this.urgentIds.clear();
    this.pendingByReq.clear();
    this.initialBurst = true;

    for (const node of this.nodesById.values()) {
      node.transEl.remove();
      if (node.origWrap.parentElement === node.el) {
        while (node.origWrap.firstChild) {
          node.el.insertBefore(node.origWrap.firstChild, node.origWrap);
        }
        node.origWrap.remove();
      }
      delete node.el.dataset.paralineState;
      delete node.el.dataset.paralineId;
      delete node.el.dataset.paralineKind;
      delete node.el.dataset.paralineClamped;
      this.nodeByEl.delete(node.el);
    }
    this.nodesById.clear();
  }

  private setupObservers() {
    if (!this.io) {
      this.preloadBottom = Math.round(Math.min(950, Math.max(550, window.innerHeight * 0.85)));
      this.initialBurst = true;
      // Asymmetric 1-screen downward preload: 120px above viewport, ~0.85x viewport height below
      this.io = new IntersectionObserver(
        (entries) => {
          let added = false;
          for (const entry of entries) {
            const el = entry.target as HTMLElement;
            const id = Number(el.dataset.paralineId || 0);
            const node = id ? this.nodesById.get(id) : undefined;
            if (!node || el.dataset.paralineState !== 'pending') {
              this.io?.unobserve(el);
              if (id) this.visibleIds.delete(id);
              continue;
            }
            if (entry.isIntersecting) {
              this.visibleIds.add(id);
              added = true;
            } else {
              // Drop blocks the user rapidly scrolled past before debounce settled -> saves tokens
              this.visibleIds.delete(id);
            }
          }
          if (added) {
            this.scheduleFlush(this.initialBurst ? 60 : 220);
          }
        },
        { rootMargin: `120px 0px ${this.preloadBottom}px 0px` },
      );
    }
    if (!this.mo) {
      let moTimer: number | null = null;
      this.mo = new MutationObserver(() => {
        if (moTimer) return;
        moTimer = window.setTimeout(() => {
          moTimer = null;
          if (this.active && this.prefs.displayMode !== 'hover') {
            this.scan(document.body);
          }
        }, 400);
      });
      this.mo.observe(document.body, { childList: true, subtree: true });
    }
  }

  private prepareNode(el: HTMLElement, text: string, kind: ElementKind): ManagedNode {
    const existing = this.nodeByEl.get(el);
    if (existing) return existing;

    const id = this.nextId++;
    el.dataset.paralineState = 'pending';
    el.dataset.paralineId = String(id);
    el.dataset.paralineKind = kind;
    try {
      const cs = getComputedStyle(el);
      const wlc = cs.getPropertyValue('-webkit-line-clamp').trim();
      const lc = cs.getPropertyValue('line-clamp').trim();
      if (
        (wlc && wlc !== 'none' && wlc !== '0') ||
        (lc && lc !== 'none' && lc !== '0') ||
        cs.display === '-webkit-box' ||
        cs.display === '-webkit-inline-box'
      ) {
        el.dataset.paralineClamped = '1';
      }
    } catch {}

    const origWrap = document.createElement('span');
    origWrap.className = 'paraline-orig';
    origWrap.setAttribute('data-paraline-ignore', '1');

    const transEl = document.createElement('span');
    transEl.className = 'paraline-trans paraline-loading';
    transEl.setAttribute('data-paraline-ignore', '1');
    transEl.textContent = '';

    // Preserve leading/trailing pure icon nodes & sr-only spans (e.g. SVG arrows ↗, link icons 🔗) outside .paraline-orig
    const children = [...el.childNodes];
    let firstTextIdx = -1;
    let lastTextIdx = -1;
    children.forEach((child, idx) => {
      if (!isIgnorableWrapperChild(child)) {
        if (firstTextIdx === -1) firstTextIdx = idx;
        lastTextIdx = idx;
      }
    });

    if (firstTextIdx >= 0) {
      const anchor = children[firstTextIdx];
      el.insertBefore(origWrap, anchor);
      for (let i = firstTextIdx; i <= lastTextIdx; i++) {
        origWrap.appendChild(children[i]);
      }
    } else {
      while (el.firstChild) origWrap.appendChild(el.firstChild);
      el.appendChild(origWrap);
    }

    const node: ManagedNode = { id, el, origWrap, transEl, text, kind };
    this.nodesById.set(id, node);
    this.nodeByEl.set(el, node);
    return node;
  }

  private scan(root: ParentNode) {
    if (!this.active || !root) return;
    const blocks = findTranslatableBlocks(root, this.settings.targetLang, this.prefs.scope);
    for (const { el, text, kind } of blocks) {
      this.prepareNode(el, text, kind);
      this.io?.observe(el);
    }
  }

  private handleMouseOver(e: MouseEvent) {
    if (!this.active) return;
    const target = e.target as Element | null;
    if (!target || target.closest('#paraline-web-root')) return;

    // 1. Show Original Popover on hover in replace-hover mode
    const translatedHost = target.closest<HTMLElement>('[data-paraline-state="done"]');
    if (translatedHost) {
      const node = this.nodeByEl.get(translatedHost);
      const shouldShowOrig = node && this.prefs.displayMode === 'replace-hover';
      if (shouldShowOrig && this.currentHoverOrigEl !== translatedHost) {
        this.currentHoverOrigEl = translatedHost;
        if (this.hoverShowTimer) clearTimeout(this.hoverShowTimer);
        this.hoverShowTimer = window.setTimeout(() => {
          if (!translatedHost.isConnected || this.currentHoverOrigEl !== translatedHost) return;
          const r = translatedHost.getBoundingClientRect();
          this.onHoverOriginal?.({
            orig: node.text,
            rect: { top: r.top, left: r.left, bottom: r.bottom, width: r.width },
          });
        }, 180);
      }
      return;
    }

    // 2. Hover-to-Translate mode
    if (this.prefs.displayMode === 'hover') {
      if (this.hoverTranslateTimer) clearTimeout(this.hoverTranslateTimer);
      this.hoverTranslateTimer = window.setTimeout(() => {
        if (!this.active || this.prefs.displayMode !== 'hover') return;
        const candidate = findHoverCandidate(target, this.settings.targetLang, this.prefs.scope);
        if (!candidate || candidate.el.dataset.paralineState) return;
        const node = this.prepareNode(candidate.el, candidate.text, candidate.kind);
        this.enqueue(node.id);
      }, 280);
    }
  }

  private handleMouseOut(e: MouseEvent) {
    if (!this.active) return;
    if (this.hoverTranslateTimer) {
      clearTimeout(this.hoverTranslateTimer);
      this.hoverTranslateTimer = null;
    }
    const related = e.relatedTarget as Element | null;
    if (related && related.closest('#paraline-web-root')) return;
    if (this.currentHoverOrigEl && (!related || !this.currentHoverOrigEl.contains(related))) {
      if (this.hoverShowTimer) clearTimeout(this.hoverShowTimer);
      this.hoverShowTimer = null;
      this.currentHoverOrigEl = null;
      this.onHoverOriginal?.(null);
    }
  }

  private scheduleFlush(delayMs: number) {
    if (!this.active) return;
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = window.setTimeout(() => {
      this.flushTimer = null;
      this.initialBurst = false;
      this.flushBatches();
    }, delayMs);
  }

  private enqueue(id: number) {
    const node = this.nodesById.get(id);
    if (!node || node.el.dataset.paralineState !== 'pending') return;
    this.urgentIds.add(id);
    this.scheduleFlush(40);
  }

  private cleanupUnfinishedIds(ids: number[]) {
    for (const id of ids) {
      const node = this.nodesById.get(id);
      if (!node || node.el.dataset.paralineState === 'done') continue;
      node.transEl.classList.remove('paraline-loading');
      if (node.transEl.textContent?.trim()) {
        node.el.dataset.paralineState = 'done';
      } else {
        node.transEl.remove();
        if (node.origWrap.parentElement === node.el) {
          while (node.origWrap.firstChild) {
            node.el.insertBefore(node.origWrap.firstChild, node.origWrap);
          }
          node.origWrap.remove();
        }
        delete node.el.dataset.paralineState;
        delete node.el.dataset.paralineId;
        delete node.el.dataset.paralineKind;
        delete node.el.dataset.paralineClamped;
        this.nodeByEl.delete(node.el);
        this.nodesById.delete(id);
      }
    }
  }

  private getPort(): chrome.runtime.Port {
    if (this.port) return this.port;
    const port = chrome.runtime.connect({ name: 'paraline-batch' });
    port.onMessage.addListener((msg) => {
      if (msg.type === 'partial' || msg.type === 'item') {
        const node = this.nodesById.get(msg.id);
        if (!node) return;
        node.transEl.textContent = msg.text;
        if (msg.type === 'item') {
          node.transEl.classList.remove('paraline-loading');
          node.el.dataset.paralineState = 'done';
        }
      } else if (msg.type === 'done') {
        const reqId = Number(msg.req || 0);
        const ids = this.pendingByReq.get(reqId);
        if (ids) {
          this.pendingByReq.delete(reqId);
          this.cleanupUnfinishedIds(ids);
        }
        if (msg.error) {
          console.warn('[Paraline Web]', msg.error);
          this.onError?.(String(msg.error));
        }
        // Concurrency slot freed -> dispatch next visible/preloaded batch if any
        if (this.active && (this.visibleIds.size > 0 || this.urgentIds.size > 0)) {
          this.scheduleFlush(80);
        }
      }
    });
    port.onDisconnect.addListener(() => {
      this.port = null;
      if (this.pendingByReq.size > 0) {
        const remaining: number[] = [];
        for (const ids of this.pendingByReq.values()) remaining.push(...ids);
        this.pendingByReq.clear();
        this.cleanupUnfinishedIds(remaining);
        if (this.active) {
          const lastErr = chrome.runtime.lastError?.message || '';
          this.onError?.(
            /invalidated/i.test(lastErr) ? '__CONTEXT_INVALIDATED__' : lastErr || 'Background connection closed',
          );
        }
      }
    });
    this.port = port;
    return port;
  }

  private flushBatches() {
    if (!this.active) return;
    const MAX_CONCURRENT = 2;
    if (this.pendingByReq.size >= MAX_CONCURRENT) return;

    const candidates: Array<{ node: ManagedNode; dist: number }> = [];
    const seen = new Set<number>();

    // 1. Urgent hover-to-translate nodes always go first
    for (const id of [...this.urgentIds]) {
      this.urgentIds.delete(id);
      const node = this.nodesById.get(id);
      if (!node || !node.el.isConnected || node.el.dataset.paralineState !== 'pending') continue;
      seen.add(id);
      candidates.push({ node, dist: -1000 });
    }

    // 2. Viewport + 1-screen downward preload nodes (drop any that left window during rapid scroll)
    for (const id of [...this.visibleIds]) {
      if (seen.has(id)) {
        this.visibleIds.delete(id);
        continue;
      }
      const node = this.nodesById.get(id);
      if (!node || !node.el.isConnected || node.el.dataset.paralineState !== 'pending') {
        this.visibleIds.delete(id);
        continue;
      }
      const r = node.el.getBoundingClientRect();
      if (r.bottom < -120 || r.top > window.innerHeight + this.preloadBottom) {
        this.visibleIds.delete(id);
        continue;
      }
      const dist = r.top >= 0 ? r.top : Math.abs(r.bottom) + 200;
      candidates.push({ node, dist });
    }

    if (candidates.length === 0) return;
    candidates.sort((a, b) => a.dist - b.dist);

    const MAX_CHARS = 1800;
    const MAX_ITEMS = 12;
    const slots = MAX_CONCURRENT - this.pendingByReq.size;
    let idx = 0;

    for (let s = 0; s < slots && idx < candidates.length; s++) {
      const batch: Array<{ id: number; text: string }> = [];
      let chars = 0;

      while (idx < candidates.length) {
        const node = candidates[idx].node;
        if (batch.length >= MAX_ITEMS || (batch.length > 0 && chars + node.text.length > MAX_CHARS)) {
          break;
        }
        idx++;
        this.visibleIds.delete(node.id);
        this.io?.unobserve(node.el);
        node.el.dataset.paralineState = 'queued';
        if (!node.transEl.isConnected) {
          if (node.origWrap.parentElement === node.el) {
            node.origWrap.insertAdjacentElement('afterend', node.transEl);
          } else {
            node.el.appendChild(node.transEl);
          }
        }
        batch.push({ id: node.id, text: node.text });
        chars += node.text.length;
      }

      if (!batch.length) break;
      const req = this.reqSeq++;
      const batchIds = batch.map((b) => b.id);
      this.pendingByReq.set(req, batchIds);
      try {
        this.getPort().postMessage({
          type: 'batch',
          req,
          domain: 'web',
          targetLang: this.settings.targetLang,
          items: batch,
        });
      } catch (err) {
        this.port = null;
        this.pendingByReq.delete(req);
        this.cleanupUnfinishedIds(batchIds);
        const msg = String((err as Error)?.message || err || '');
        if (/invalidated/i.test(msg)) {
          this.stop();
          this.onError?.('__CONTEXT_INVALIDATED__');
        } else {
          this.onError?.(msg || 'Failed to connect to Paraline background');
        }
        break;
      }
    }
  }
}
