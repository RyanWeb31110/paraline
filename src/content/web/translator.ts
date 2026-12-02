import type { AppSettings, BilingualStyle, DisplayMode } from '@/core/types';
import { findTranslatableBlocks } from './extractor';

const STYLE_ID = 'paraline-web-styles';

function ensurePageStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .paraline-trans {
      display: block;
      margin-top: 0.35em;
      font-size: 0.96em;
      line-height: 1.65;
      letter-spacing: 0.01em;
      transition: opacity 0.15s ease;
    }
    .paraline-trans[data-style="soft"] {
      background: rgba(79, 70, 229, 0.06);
      border-radius: 6px;
      padding: 0.25em 0.55em;
    }
    .paraline-trans[data-style="border"] {
      border-left: 3px solid rgba(79, 70, 229, 0.55);
      padding-left: 0.65em;
    }
    .paraline-trans[data-style="underline"] {
      text-decoration: underline;
      text-decoration-style: dashed;
      text-decoration-color: rgba(79, 70, 229, 0.45);
      text-underline-offset: 4px;
    }
    .paraline-trans[data-style="muted"] {
      opacity: 0.82;
    }
    .paraline-trans.paraline-loading::after {
      content: " ▍";
      opacity: 0.55;
      animation: paraline-blink 0.9s infinite;
    }
    @keyframes paraline-blink {
      0%, 100% { opacity: 0.2; }
      50% { opacity: 0.85; }
    }
    html.paraline-replace [data-paraline-state="done"] > *:not(.paraline-trans) {
      display: none !important;
    }
    html.paraline-replace [data-paraline-state="done"] {
      font-size: 0 !important;
    }
    html.paraline-replace [data-paraline-state="done"] > .paraline-trans {
      font-size: 16px !important;
      margin-top: 0;
    }
  `;
  document.head.appendChild(style);
}

interface PendingNode {
  id: number;
  el: HTMLElement;
  transEl: HTMLElement;
  text: string;
}

export class WebPageTranslator {
  private active = false;
  private settings: AppSettings;
  private port: chrome.runtime.Port | null = null;
  private io: IntersectionObserver | null = null;
  private mo: MutationObserver | null = null;
  private nextId = 1;
  private reqSeq = 1;
  private nodesById = new Map<number, PendingNode>();
  private queuedIds: number[] = [];
  private flushTimer: number | null = null;
  private onStateChange?: (active: boolean) => void;

  constructor(settings: AppSettings, onStateChange?: (active: boolean) => void) {
    this.settings = settings;
    this.onStateChange = onStateChange;
  }

  isActive(): boolean {
    return this.active;
  }

  updateSettings(next: AppSettings) {
    this.settings = next;
    this.applyVisualMode(next.web.displayMode, next.web.style);
  }

  applyVisualMode(mode: DisplayMode, style: BilingualStyle) {
    document.documentElement.classList.toggle('paraline-replace', this.active && mode === 'replace');
    document.querySelectorAll<HTMLElement>('.paraline-trans').forEach((el) => {
      el.dataset.style = style;
    });
  }

  toggle(): boolean {
    if (this.active) {
      this.stop();
    } else {
      this.start();
    }
    return this.active;
  }

  start() {
    if (this.active) return;
    ensurePageStyles();
    this.active = true;
    this.applyVisualMode(this.settings.web.displayMode, this.settings.web.style);
    this.onStateChange?.(true);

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
      { rootMargin: '250px 0px' },
    );

    this.scan(document.body);

    let moTimer: number | null = null;
    this.mo = new MutationObserver(() => {
      if (moTimer) return;
      moTimer = window.setTimeout(() => {
        moTimer = null;
        if (this.active) this.scan(document.body);
      }, 350);
    });
    this.mo.observe(document.body, { childList: true, subtree: true });
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    this.onStateChange?.(false);
    document.documentElement.classList.remove('paraline-replace');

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

    for (const node of this.nodesById.values()) {
      node.transEl.remove();
      delete node.el.dataset.paralineState;
      delete node.el.dataset.paralineId;
    }
    this.nodesById.clear();
  }

  private scan(root: ParentNode) {
    if (!this.active || !root) return;
    const blocks = findTranslatableBlocks(root, this.settings.targetLang);
    for (const { el, text } of blocks) {
      const id = this.nextId++;
      el.dataset.paralineState = 'pending';
      el.dataset.paralineId = String(id);

      const transEl = document.createElement('span');
      transEl.className = 'paraline-trans paraline-loading';
      transEl.dataset.style = this.settings.web.style;
      transEl.setAttribute('data-paraline-ignore', '1');
      transEl.textContent = '';

      this.nodesById.set(id, { id, el, transEl, text });
      this.io?.observe(el);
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
      }, 120);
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
        if (msg.error) {
          console.warn('[Paraline Web]', msg.error);
        }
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
    const MAX_ITEMS = 12;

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
