import type { AppSettings, BilingualStyle, DisplayMode, TranslateScope } from '@/core/types';
import { type ElementKind, findHoverCandidate, findTranslatableBlocks } from './extractor';

const STYLE_ID = 'paraline-web-styles';

export interface HoverOriginalInfo {
  orig: string;
  rect: { top: number; left: number; bottom: number; width: number };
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

    /* Compact UI elements (nav links, buttons, TOC items, tags, dates):
       in bilingual mode, degrade cleanly to inline replace + hover original popover */
    [data-paraline-kind="compact"][data-paraline-state="done"] > .paraline-orig {
      display: none !important;
    }
    [data-paraline-kind="compact"] > .paraline-trans {
      display: inline;
      margin-top: 0;
      padding: 0 !important;
      border: none !important;
      background: transparent !important;
      text-decoration: none !important;
      font-size: inherit;
      font-weight: inherit;
      line-height: inherit;
      opacity: 1;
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
    html[data-paraline-mode="bilingual"][data-paraline-style="dim"] [data-paraline-kind="heading"][data-paraline-state="done"] > .paraline-orig {
      display: inline;
      opacity: 0.48;
    }
    html[data-paraline-style="dim"] [data-paraline-kind="block"] > .paraline-trans,
    html[data-paraline-style="dim"] [data-paraline-kind="heading"] > .paraline-trans {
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

    /* ---- Replace & Replace-Hover modes: zero vertical expansion ---- */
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
    html[data-paraline-mode="replace-hover"] [data-paraline-state="done"]:hover {
      outline: 1px dashed rgba(99, 102, 241, 0.32);
      outline-offset: 2px;
      border-radius: 4px;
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
  private queuedIds: number[] = [];
  private flushTimer: number | null = null;

  // Hover timers for replace-hover / compact original popover AND hover-to-translate
  private hoverShowTimer: number | null = null;
  private hoverTranslateTimer: number | null = null;
  private currentHoverOrigEl: HTMLElement | null = null;

  private onStateChange?: (active: boolean) => void;
  private onHoverOriginal?: (info: HoverOriginalInfo | null) => void;

  private boundMouseOver: (e: MouseEvent) => void;
  private boundMouseOut: (e: MouseEvent) => void;

  constructor(
    settings: AppSettings,
    prefs: WebEffectivePrefs,
    callbacks: {
      onStateChange?: (active: boolean) => void;
      onHoverOriginal?: (info: HoverOriginalInfo | null) => void;
    } = {},
  ) {
    this.settings = settings;
    this.prefs = prefs;
    this.onStateChange = callbacks.onStateChange;
    this.onHoverOriginal = callbacks.onHoverOriginal;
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

    // Target language changed -> full clean re-run
    if (prevLang !== nextSettings.targetLang) {
      this.stop();
      this.start();
      return;
    }

    // Switched from hover-only to full-page modes -> scan & translate viewport immediately
    if (prevMode === 'hover' && nextPrefs.displayMode !== 'hover') {
      this.setupObservers();
      this.scan(document.body);
      return;
    }

    // Switched to hover-only -> disconnect auto-scan observers (keep already translated cached blocks!)
    if (prevMode !== 'hover' && nextPrefs.displayMode === 'hover') {
      this.io?.disconnect();
      this.io = null;
      this.mo?.disconnect();
      this.mo = null;
      return;
    }

    // Scope changed -> if expanded, scan newly included regions; if narrowed, clean restart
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
    this.queuedIds = [];

    // Cleanly unwrap .paraline-orig back into host elements without losing original DOM children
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
      this.nodeByEl.delete(node.el);
    }
    this.nodesById.clear();
  }

  private setupObservers() {
    if (!this.io) {
      this.io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target as HTMLElement;
            this.io?.unobserve(el);
            const id = Number(el.dataset.paralineId || 0);
            if (id && this.nodesById.has(id)) {
              this.enqueue(id);
            }
          }
        },
        { rootMargin: '260px 0px' },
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

    const origWrap = document.createElement('span');
    origWrap.className = 'paraline-orig';
    origWrap.setAttribute('data-paraline-ignore', '1');
    while (el.firstChild) {
      origWrap.appendChild(el.firstChild);
    }
    el.appendChild(origWrap);

    const transEl = document.createElement('span');
    transEl.className = 'paraline-trans paraline-loading';
    transEl.setAttribute('data-paraline-ignore', '1');
    transEl.textContent = '';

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

    // 1. Show Original Popover on hover for replace-hover mode OR compact elements in bilingual mode
    const translatedHost = target.closest<HTMLElement>('[data-paraline-state="done"]');
    if (translatedHost) {
      const node = this.nodeByEl.get(translatedHost);
      const shouldShowOrig =
        node &&
        (this.prefs.displayMode === 'replace-hover' ||
          (this.prefs.displayMode === 'bilingual' && node.kind === 'compact'));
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

    // 2. Hover-to-Translate mode: lazily translate only the hovered paragraph/element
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

  private enqueue(id: number) {
    const node = this.nodesById.get(id);
    if (!node || node.el.dataset.paralineState !== 'pending') return;
    node.el.dataset.paralineState = 'queued';
    if (!node.transEl.isConnected) {
      node.el.appendChild(node.transEl);
    }
    this.queuedIds.push(id);
    if (!this.flushTimer) {
      this.flushTimer = window.setTimeout(() => {
        this.flushTimer = null;
        this.flushBatches();
      }, 100);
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
      } else if (msg.type === 'done' && msg.error) {
        console.warn('[Paraline Web]', msg.error);
      }
    });
    port.onDisconnect.addListener(() => {
      this.port = null;
    });
    this.port = port;
    return port;
  }

  private flushBatches() {
    if (!this.active || this.queuedIds.length === 0) return;
    const MAX_CHARS = 1800;
    const MAX_ITEMS = 14;

    let batch: Array<{ id: number; text: string }> = [];
    let chars = 0;

    const dispatch = () => {
      if (!batch.length) return;
      const req = this.reqSeq++;
      try {
        this.getPort().postMessage({
          type: 'batch',
          req,
          domain: 'web',
          targetLang: this.settings.targetLang,
          items: batch,
        });
      } catch {
        this.port = null;
      }
      batch = [];
      chars = 0;
    };

    while (this.queuedIds.length > 0) {
      const id = this.queuedIds.shift()!;
      const node = this.nodesById.get(id);
      if (!node || !node.el.isConnected) continue;
      if (batch.length >= MAX_ITEMS || (batch.length > 0 && chars + node.text.length > MAX_CHARS)) {
        dispatch();
      }
      batch.push({ id: node.id, text: node.text });
      chars += node.text.length;
    }
    dispatch();
  }
}
