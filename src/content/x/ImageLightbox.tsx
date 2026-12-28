import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings, UiLang } from '@/core/types';
import { triggerDirectDownload } from './TweetTools';
import { toOrigTwitterImageUrl } from './xUtils';

// Compact native-style circular icon dock sitting cleanly beside X's top-left close (×) button
const MINI_DOCK_CSS = `
  :host {
    position: fixed;
    top: 12px;
    left: 58px;
    z-index: 2147483642;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    pointer-events: auto;
  }
  .plx-lb-dock {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    user-select: none;
  }
  .plx-lb-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 34px;
    min-width: 34px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(15, 20, 25, 0.75);
    color: #f8fafc;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    transition: background 0.14s ease, border-color 0.14s ease, transform 0.1s ease;
  }
  .plx-lb-icon:hover {
    background: rgba(30, 41, 59, 0.92);
    border-color: rgba(129, 140, 248, 0.55);
  }
  .plx-lb-icon:active {
    transform: scale(0.95);
  }
  .plx-lb-icon.sq {
    width: 34px;
    padding: 0;
  }
`;

// Dedicated full-viewport HD Zoom / Pan / Long-Image overlay (zero X overflow clipping or opacity:0 conflicts)
const VIEWER_CSS = `
  :host {
    position: fixed;
    inset: 0;
    z-index: 2147483646;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    pointer-events: auto;
  }
  * { box-sizing: border-box; }
  .plx-vw-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(8, 10, 14, 0.94);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    overflow: hidden;
    user-select: none;
  }
  .plx-vw-backdrop.long {
    overflow-y: auto;
    overflow-x: auto;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: 62px 20px 44px;
    cursor: zoom-out;
  }
  .plx-vw-stage {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .plx-vw-img {
    display: block;
    max-width: 92vw;
    max-height: 86vh;
    object-fit: contain;
    border-radius: 6px;
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.6);
    transform-origin: center center;
    will-change: transform;
    user-select: none;
    -webkit-user-drag: none;
  }
  .plx-vw-long-img {
    display: block;
    border-radius: 8px;
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
    cursor: default;
    user-select: none;
    -webkit-user-drag: none;
    max-width: none;
    height: auto;
  }
  .plx-vw-hud {
    position: fixed;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 2147483647;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.88);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #f8fafc;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    user-select: none;
  }
  .plx-vw-zoom {
    min-width: 44px;
    text-align: center;
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 0 4px;
  }
  .plx-vw-btn {
    border: none;
    background: transparent;
    color: #e2e8f0;
    font-size: 12px;
    font-weight: 600;
    padding: 4px 9px;
    border-radius: 999px;
    cursor: pointer;
    white-space: nowrap;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .plx-vw-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
  }
  .plx-vw-btn.active {
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #ffffff;
  }
  .plx-vw-sep {
    width: 1px;
    height: 14px;
    background: rgba(255, 255, 255, 0.18);
    margin: 0 2px;
  }
  .plx-vw-close {
    position: fixed;
    top: 12px;
    left: 12px;
    z-index: 2147483647;
    width: 34px;
    height: 34px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(15, 23, 42, 0.86);
    color: #f8fafc;
    font-size: 18px;
    line-height: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    backdrop-filter: blur(8px);
  }
  .plx-vw-close:hover {
    background: rgba(51, 65, 85, 0.96);
  }
`;

const COMPOSER_DIALOG_SEL =
  'textarea, [contenteditable="true"], input[type="file"], [data-testid^="tweetTextarea_"], [data-testid="tweetButton"], [data-testid="tweetButtonInline"]';

function isInsideQuotedOrComposerCard(img: HTMLImageElement, dialog: HTMLElement): boolean {
  if (img.closest('article, [data-testid="attachments"]')) return true;
  let cur: HTMLElement | null = img.parentElement;
  while (cur && cur !== dialog) {
    if (cur.querySelector('[data-testid="User-Name"], [data-testid="tweetText"]')) return true;
    cur = cur.parentElement;
  }
  return false;
}

function findActiveLightboxImage(): HTMLImageElement | null {
  // 1. Standard modal dialog lightbox (Classic X & New Tailwind X)
  const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
  for (let i = dialogs.length - 1; i >= 0; i--) {
    const dlg = dialogs[i];
    if (dlg.closest('[data-paraline-ignore]')) continue;
    // Never hijack post/reply/quote composer dialogs that happen to contain quoted-tweet media
    if (dlg.querySelector(COMPOSER_DIALOG_SEL)) continue;
    const imgs = [...dlg.querySelectorAll<HTMLImageElement>('img[src*="pbs.twimg.com/media/"]')];
    const best = imgs.find((img) => {
      if (isInsideQuotedOrComposerCard(img, dlg)) return false;
      const r = img.getBoundingClientRect();
      return r.width >= 120 && r.height >= 120;
    });
    if (best) return best;
  }

  // 2. Fallback on /photo/ route if lightbox isn't wrapped in role="dialog"
  if (/\/status\/\d+\/photo\/\d+/i.test(location.pathname)) {
    const imgs = [...document.querySelectorAll<HTMLImageElement>('img[src*="pbs.twimg.com/media/"]')];
    let largest: HTMLImageElement | null = null;
    let maxArea = 0;
    for (const img of imgs) {
      if (img.closest('article') || img.closest('[data-paraline-ignore]')) continue;
      const r = img.getBoundingClientRect();
      const area = r.width * r.height;
      if (r.width >= 160 && r.height >= 160 && area > maxArea) {
        maxArea = area;
        largest = img;
      }
    }
    if (largest) return largest;
  }

  return null;
}

export class XImageLightbox {
  private settings: AppSettings;
  private activeImg: HTMLImageElement | null = null;
  private activeSrc = '';
  private viewerOpen = false;
  private longMode = false;
  private scale = 1;
  private tx = 0;
  private ty = 0;
  private longWidthPx = 820;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragOrigTx = 0;
  private dragOrigTy = 0;
  private dockHost: HTMLElement | null = null;
  private dockMount: HTMLElement | null = null;
  private viewerHost: HTMLElement | null = null;
  private viewerMount: HTMLElement | null = null;
  private viewerImgEl: HTMLImageElement | null = null;
  private mo: MutationObserver | null = null;
  private scanTimer: number | null = null;

  private boundWheel: (e: WheelEvent) => void;
  private boundDblClick: (e: MouseEvent) => void;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseUp: () => void;

  constructor(settings: AppSettings) {
    this.settings = settings;
    this.boundWheel = this.onWheel.bind(this);
    this.boundDblClick = this.onDblClick.bind(this);
    this.boundKeyDown = this.onKeyDown.bind(this);
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
  }

  start() {
    window.addEventListener('wheel', this.boundWheel, { passive: false, capture: true });
    window.addEventListener('dblclick', this.boundDblClick, true);
    window.addEventListener('keydown', this.boundKeyDown, true);
    window.addEventListener('mousemove', this.boundMouseMove, true);
    window.addEventListener('mouseup', this.boundMouseUp, true);

    if (!this.mo) {
      this.mo = new MutationObserver(() => this.scheduleScan());
      this.mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
    }
    this.scan();
  }

  updateSettings(next: AppSettings) {
    this.settings = next;
    if (!next.xComposer.imageLightbox) {
      this.detach();
      return;
    }
    this.scan();
  }

  private scheduleScan() {
    if (this.scanTimer) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, 140);
  }

  private isLongImage(img: HTMLImageElement): boolean {
    if (!img.naturalWidth || !img.naturalHeight) return false;
    return img.naturalHeight / img.naturalWidth >= 2.4 && img.naturalHeight >= 1100;
  }

  private isPointInsideActiveImage(x: number, y: number): boolean {
    if (!this.activeImg) return false;
    const r = this.activeImg.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }

  private openViewer(opts: { longMode?: boolean; scale?: number } = {}) {
    if (!this.activeImg) return;
    this.viewerOpen = true;
    this.longMode = Boolean(opts.longMode);
    this.scale = opts.scale ?? 1;
    this.tx = 0;
    this.ty = 0;
    if (this.longMode) {
      this.longWidthPx = Math.min(820, Math.round(window.innerWidth * 0.86));
    }
    this.renderViewer();
    this.renderDock();
  }

  private closeViewer() {
    this.viewerOpen = false;
    this.longMode = false;
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.dragging = false;
    this.viewerImgEl = null;
    if (this.viewerMount) render(null, this.viewerMount);
    this.viewerHost?.remove();
    this.viewerHost = null;
    this.viewerMount = null;
    this.renderDock();
  }

  private zoomTo(nextScale: number, pivotX?: number, pivotY?: number) {
    const clamped = Math.max(0.5, Math.min(6, Number(nextScale.toFixed(2))));
    if (this.longMode) {
      const ratio = clamped / Math.max(this.scale, 0.5);
      this.scale = clamped;
      this.longWidthPx = Math.max(360, Math.min(2400, Math.round(this.longWidthPx * ratio)));
      this.renderViewer();
      return;
    }

    if (!this.viewerOpen) {
      this.openViewer({ scale: clamped, longMode: false });
      return;
    }

    if (typeof pivotX === 'number' && typeof pivotY === 'number') {
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const dx = pivotX - cx - this.tx;
      const dy = pivotY - cy - this.ty;
      const ratio = clamped / this.scale;
      this.tx -= dx * (ratio - 1);
      this.ty -= dy * (ratio - 1);
    }

    this.scale = clamped;
    if (Math.abs(this.scale - 1) < 0.04) {
      this.scale = 1;
      this.tx = 0;
      this.ty = 0;
    }
    this.renderViewer();
  }

  private setOriginal1to1() {
    if (!this.activeImg) return;
    if (!this.viewerOpen) this.openViewer({ longMode: false, scale: 1 });
    this.longMode = false;
    const refImg = this.viewerImgEl || this.activeImg;
    const natW = refImg.naturalWidth || this.activeImg.naturalWidth || 0;
    const natH = refImg.naturalHeight || this.activeImg.naturalHeight || 0;
    const fitW = Math.min(window.innerWidth * 0.92, natW || window.innerWidth * 0.92);
    const fitH = Math.min(window.innerHeight * 0.86, natH || window.innerHeight * 0.86);
    if (natW > 0 && natH > 0) {
      const dispScale = Math.min(fitW / natW, fitH / natH);
      const target = dispScale > 0 ? Math.max(1, Math.min(6, 1 / dispScale)) : 1.5;
      this.scale = Number(target.toFixed(2));
    } else {
      this.scale = 1.5;
    }
    this.tx = 0;
    this.ty = 0;
    this.renderViewer();
  }

  private onWheel(e: WheelEvent) {
    if (!this.activeImg) return;
    // Inside long-image mode, plain wheel scrolls vertically; Ctrl/Meta+wheel adjusts width
    if (this.viewerOpen && this.longMode) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        e.stopPropagation();
        const factor = e.deltaY < 0 ? 1.12 : 0.88;
        this.longWidthPx = Math.max(360, Math.min(2400, Math.round(this.longWidthPx * factor)));
        this.renderViewer();
      }
      return;
    }

    if (!this.viewerOpen) {
      if (!this.isPointInsideActiveImage(e.clientX, e.clientY)) return;
      // Only hijack wheel when zooming in on X's lightbox image
      if (e.deltaY >= 0 && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      this.openViewer({ scale: 1.25, longMode: false });
      return;
    }

    e.preventDefault();
    e.stopPropagation();
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    this.zoomTo(this.scale * factor, e.clientX, e.clientY);
  }

  private onDblClick(e: MouseEvent) {
    if (!this.activeImg) return;
    if (this.viewerOpen) return; // handled inside viewer
    if (!this.isPointInsideActiveImage(e.clientX, e.clientY)) return;
    if (this.dockHost?.contains(e.target as Node)) return;
    e.preventDefault();
    e.stopPropagation();
    this.openViewer({ scale: 2, longMode: false });
  }

  private onMouseMove(e: MouseEvent) {
    if (!this.dragging || !this.viewerOpen || this.longMode) return;
    e.preventDefault();
    this.tx = this.dragOrigTx + (e.clientX - this.dragStartX);
    this.ty = this.dragOrigTy + (e.clientY - this.dragStartY);
    if (this.viewerImgEl) {
      this.viewerImgEl.style.transition = 'none';
      this.viewerImgEl.style.transform = `translate3d(${this.tx}px, ${this.ty}px, 0) scale(${this.scale})`;
    }
  }

  private onMouseUp() {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.viewerImgEl) {
      this.viewerImgEl.style.cursor = this.scale > 1.02 ? 'grab' : 'zoom-in';
    }
  }

  private onKeyDown(e: KeyboardEvent) {
    if (!this.viewerOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.closeViewer();
    } else if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      this.zoomTo(this.scale * 1.25);
    } else if (e.key === '-') {
      e.preventDefault();
      this.zoomTo(this.scale / 1.25);
    } else if (e.key === '0') {
      e.preventDefault();
      this.scale = 1;
      this.tx = 0;
      this.ty = 0;
      this.longMode = false;
      this.renderViewer();
    }
  }

  private renderDock() {
    if (!this.activeImg || this.viewerOpen) {
      if (this.dockMount) render(null, this.dockMount);
      this.dockHost?.remove();
      this.dockHost = null;
      this.dockMount = null;
      return;
    }

    if (!this.dockHost || !this.dockHost.isConnected || !this.dockMount) {
      const host = document.createElement('div');
      host.className = 'plx-lb-hud-host';
      host.setAttribute('data-paraline-ignore', '1');
      host.addEventListener('click', (e) => e.stopPropagation());
      host.addEventListener('mousedown', (e) => e.stopPropagation());
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = MINI_DOCK_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);
      document.body.appendChild(host);
      this.dockHost = host;
      this.dockMount = mount;
    }

    const uiLang: UiLang = this.settings.uiLang;
    const t = createTranslator(uiLang);
    const origUrl = toOrigTwitterImageUrl(this.activeSrc);

    render(
      <div class="plx-lb-dock">
        <button
          type="button"
          class="plx-lb-icon"
          title="高清缩放 / 长图查看"
          onClick={() => this.openViewer({ scale: 1.5, longMode: false })}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.35-4.35M11 8v6M8 11h6" />
          </svg>
          <span>缩放</span>
        </button>
        <button
          type="button"
          class="plx-lb-icon"
          title={t('xLightboxLong')}
          onClick={() => this.openViewer({ longMode: true })}
        >
          {t('xLightboxLong')}
        </button>
        <button
          type="button"
          class="plx-lb-icon sq"
          title={t('xLightboxDownload')}
          onClick={() => {
            void triggerDirectDownload(origUrl, `x-image-${Date.now()}.jpg`);
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16" />
          </svg>
        </button>
      </div>,
      this.dockMount,
    );
  }

  private renderViewer() {
    if (!this.activeImg || !this.viewerOpen) return;
    if (!this.viewerHost || !this.viewerHost.isConnected || !this.viewerMount) {
      const host = document.createElement('div');
      host.className = 'plx-lr-host';
      host.setAttribute('data-paraline-ignore', '1');
      host.addEventListener('click', (e) => e.stopPropagation());
      host.addEventListener('mousedown', (e) => e.stopPropagation());
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = VIEWER_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);
      document.body.appendChild(host);
      this.viewerHost = host;
      this.viewerMount = mount;
    }

    const uiLang: UiLang = this.settings.uiLang;
    const t = createTranslator(uiLang);
    const origUrl = toOrigTwitterImageUrl(this.activeSrc);
    const pct = this.longMode
      ? `${Math.round((this.longWidthPx / Math.max(this.activeImg.naturalWidth || this.longWidthPx, 1)) * 100)}%`
      : `${Math.round(this.scale * 100)}%`;

    render(
      <div
        class={`plx-vw-backdrop ${this.longMode ? 'long' : ''}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) this.closeViewer();
        }}
      >
        <button
          type="button"
          class="plx-vw-close"
          title={t('close')}
          onClick={() => this.closeViewer()}
        >
          ×
        </button>

        <div class="plx-vw-hud" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" class="plx-vw-btn" onClick={() => this.zoomTo(this.scale / 1.25)}>
            −
          </button>
          <span class="plx-vw-zoom">{pct}</span>
          <button type="button" class="plx-vw-btn" onClick={() => this.zoomTo(this.scale * 1.25)}>
            +
          </button>
          <span class="plx-vw-sep" />
          <button
            type="button"
            class={`plx-vw-btn ${!this.longMode && Math.abs(this.scale - 1) < 0.05 ? 'active' : ''}`}
            onClick={() => {
              this.longMode = false;
              this.scale = 1;
              this.tx = 0;
              this.ty = 0;
              this.renderViewer();
            }}
          >
            {t('xLightboxFit')}
          </button>
          <button type="button" class="plx-vw-btn" onClick={() => this.setOriginal1to1()}>
            {t('xLightboxOrig')}
          </button>
          <button
            type="button"
            class={`plx-vw-btn ${this.longMode ? 'active' : ''}`}
            onClick={() => {
              this.longMode = !this.longMode;
              if (this.longMode) {
                this.scale = 1;
                this.tx = 0;
                this.ty = 0;
                this.longWidthPx = Math.min(820, Math.round(window.innerWidth * 0.86));
              }
              this.renderViewer();
            }}
          >
            {t('xLightboxLong')}
          </button>
          <span class="plx-vw-sep" />
          <button
            type="button"
            class="plx-vw-btn"
            onClick={() => {
              void triggerDirectDownload(origUrl, `x-image-${Date.now()}.jpg`);
            }}
          >
            ↓ {t('xLightboxDownload')}
          </button>
        </div>

        {this.longMode ? (
          <img
            class="plx-vw-long-img"
            src={origUrl}
            style={{ width: `${this.longWidthPx}px` }}
            alt=""
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <div
            class="plx-vw-stage"
            onClick={(e) => {
              if (e.target === e.currentTarget) this.closeViewer();
            }}
          >
            <img
              ref={(el) => {
                this.viewerImgEl = el;
              }}
              class="plx-vw-img"
              src={origUrl}
              alt=""
              style={{
                transform: `translate3d(${this.tx}px, ${this.ty}px, 0) scale(${this.scale})`,
                transition: this.dragging ? 'none' : 'transform 0.1s ease-out',
                cursor: this.dragging ? 'grabbing' : this.scale > 1.02 ? 'grab' : 'zoom-in',
              }}
              onMouseDown={(e) => {
                if (e.button !== 0 || this.scale <= 1.02) return;
                e.preventDefault();
                e.stopPropagation();
                this.dragging = true;
                this.dragStartX = e.clientX;
                this.dragStartY = e.clientY;
                this.dragOrigTx = this.tx;
                this.dragOrigTy = this.ty;
                if (this.viewerImgEl) this.viewerImgEl.style.cursor = 'grabbing';
              }}
              onDblClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (this.scale > 1.05) {
                  this.scale = 1;
                  this.tx = 0;
                  this.ty = 0;
                  this.renderViewer();
                } else {
                  this.zoomTo(2.2, e.clientX, e.clientY);
                }
              }}
            />
          </div>
        )}
      </div>,
      this.viewerMount,
    );
  }

  private detach() {
    this.activeImg = null;
    this.activeSrc = '';
    this.closeViewer();
    if (this.dockMount) render(null, this.dockMount);
    this.dockHost?.remove();
    this.dockHost = null;
    this.dockMount = null;
  }

  scan() {
    if (!this.settings.xComposer.imageLightbox) {
      if (this.activeImg) this.detach();
      return;
    }

    const img = findActiveLightboxImage();
    if (!img) {
      if (this.activeImg) this.detach();
      return;
    }

    const src = img.getAttribute('src') || img.currentSrc || '';
    if (img === this.activeImg && src === this.activeSrc) {
      return;
    }

    // Switched to a new image or opened lightbox
    this.detach();
    this.activeImg = img;
    this.activeSrc = src;

    const checkAutoLong = () => {
      if (this.activeImg !== img) return;
      if (this.isLongImage(img)) {
        this.openViewer({ longMode: true });
      } else {
        this.renderDock();
      }
    };

    this.renderDock();
    if (img.complete && img.naturalWidth > 0) {
      checkAutoLong();
    } else {
      img.addEventListener('load', checkAutoLong, { once: true });
    }
  }
}
