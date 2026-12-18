import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings, UiLang } from '@/core/types';
import { triggerDirectDownload } from './TweetTools';
import { toOrigTwitterImageUrl } from './xUtils';

const LIGHTBOX_HUD_CSS = `
  :host {
    position: fixed;
    left: 50%;
    bottom: 22px;
    transform: translateX(-50%);
    z-index: 2147483646;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    pointer-events: auto;
  }
  .plx-lb-hud {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 8px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.84);
    border: 1px solid rgba(255, 255, 255, 0.16);
    color: #f8fafc;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    user-select: none;
  }
  .plx-lb-zoom {
    min-width: 44px;
    text-align: center;
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    padding: 0 4px;
  }
  .plx-lb-btn {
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
  .plx-lb-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #fff;
  }
  .plx-lb-btn.active {
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #fff;
  }
  .plx-lb-sep {
    width: 1px;
    height: 14px;
    background: rgba(255, 255, 255, 0.18);
    margin: 0 2px;
  }
`;

const LONG_READER_CSS = `
  :host {
    position: fixed;
    inset: 0;
    z-index: 2147483644;
    pointer-events: auto;
  }
  .plx-lr-backdrop {
    position: fixed;
    inset: 0;
    overflow-y: auto;
    overflow-x: auto;
    background: rgba(8, 10, 14, 0.90);
    backdrop-filter: blur(6px);
    -webkit-backdrop-filter: blur(6px);
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: 28px 20px 84px;
    cursor: zoom-out;
  }
  .plx-lr-img {
    display: block;
    border-radius: 8px;
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
    cursor: default;
    user-select: none;
    -webkit-user-drag: none;
    max-width: none;
    height: auto;
  }
`;

function findActiveLightboxImage(): HTMLImageElement | null {
  // 1. Standard modal dialog lightbox (Classic X & New Tailwind X)
  const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')];
  for (let i = dialogs.length - 1; i >= 0; i--) {
    const dlg = dialogs[i];
    if (dlg.closest('[data-paraline-ignore]')) continue;
    const imgs = [...dlg.querySelectorAll<HTMLImageElement>('img[src*="pbs.twimg.com/media/"]')];
    const best = imgs.find((img) => {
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
  private scale = 1;
  private tx = 0;
  private ty = 0;
  private longMode = false;
  private longWidthPx = 760;
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragOrigTx = 0;
  private dragOrigTy = 0;
  private prevTransform = '';
  private prevTransition = '';
  private prevCursor = '';
  private hudHost: HTMLElement | null = null;
  private hudMount: HTMLElement | null = null;
  private longHost: HTMLElement | null = null;
  private longMount: HTMLElement | null = null;
  private mo: MutationObserver | null = null;
  private scanTimer: number | null = null;

  private boundWheel: (e: WheelEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseUp: () => void;
  private boundDblClick: (e: MouseEvent) => void;
  private boundKeyDown: (e: KeyboardEvent) => void;

  constructor(settings: AppSettings) {
    this.settings = settings;
    this.boundWheel = this.onWheel.bind(this);
    this.boundMouseDown = this.onMouseDown.bind(this);
    this.boundMouseMove = this.onMouseMove.bind(this);
    this.boundMouseUp = this.onMouseUp.bind(this);
    this.boundDblClick = this.onDblClick.bind(this);
    this.boundKeyDown = this.onKeyDown.bind(this);
  }

  start() {
    window.addEventListener('wheel', this.boundWheel, { passive: false, capture: true });
    window.addEventListener('mousedown', this.boundMouseDown, true);
    window.addEventListener('mousemove', this.boundMouseMove, true);
    window.addEventListener('mouseup', this.boundMouseUp, true);
    window.addEventListener('dblclick', this.boundDblClick, true);
    window.addEventListener('keydown', this.boundKeyDown, true);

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

  private applyTransform() {
    if (!this.activeImg) return;
    if (this.longMode) {
      this.activeImg.style.transform = this.prevTransform;
      return;
    }
    if (this.scale === 1 && this.tx === 0 && this.ty === 0) {
      this.activeImg.style.transform = this.prevTransform;
      this.activeImg.style.cursor = 'zoom-in';
    } else {
      this.activeImg.style.transform = `translate3d(${this.tx}px, ${this.ty}px, 0) scale(${this.scale})`;
      this.activeImg.style.transition = this.dragging ? 'none' : 'transform 0.08s ease-out';
      this.activeImg.style.cursor = this.dragging ? 'grabbing' : 'grab';
    }
  }

  private resetZoom() {
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.longMode = false;
    this.unmountLongReader();
    this.applyTransform();
    this.renderHud();
  }

  private toggleLongMode(enable?: boolean) {
    const next = enable ?? !this.longMode;
    this.longMode = next;
    if (next) {
      this.scale = 1;
      this.tx = 0;
      this.ty = 0;
      this.longWidthPx = Math.min(820, Math.round(window.innerWidth * 0.86));
      this.applyTransform();
      this.renderLongReader();
    } else {
      this.unmountLongReader();
      this.applyTransform();
    }
    this.renderHud();
  }

  private zoomTo(nextScale: number, pivotX?: number, pivotY?: number) {
    const clamped = Math.max(0.5, Math.min(6, Number(nextScale.toFixed(2))));
    if (this.longMode) {
      const ratio = clamped / Math.max(this.scale, 0.5);
      this.scale = clamped;
      this.longWidthPx = Math.max(360, Math.min(2200, Math.round(this.longWidthPx * ratio)));
      this.renderLongReader();
      this.renderHud();
      return;
    }
    if (this.activeImg && pivotX != null && pivotY != null && clamped !== this.scale) {
      const r = this.activeImg.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const factor = clamped / this.scale;
      this.tx = this.tx - (pivotX - cx) * (factor - 1);
      this.ty = this.ty - (pivotY - cy) * (factor - 1);
    }
    this.scale = clamped;
    if (Math.abs(this.scale - 1) < 0.04) {
      this.scale = 1;
      this.tx = 0;
      this.ty = 0;
    }
    this.applyTransform();
    this.renderHud();
  }

  private onWheel(e: WheelEvent) {
    if (!this.activeImg || !this.settings.xComposer.imageLightbox) return;
    // In long-image scroll mode, let plain wheel scroll vertically; only Ctrl/Meta+wheel zooms width
    if (this.longMode && !e.ctrlKey && !e.metaKey) return;

    const target = e.target as Node | null;
    const onHud = Boolean(this.hudHost && target && this.hudHost.contains(target));
    if (onHud) return;

    const dialog = this.activeImg.closest('[role="dialog"]');
    const inScope =
      this.longMode ||
      (dialog && target && dialog.contains(target)) ||
      target === this.activeImg;
    if (!inScope) return;

    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 1.14 : 1 / 1.14;
    this.zoomTo(this.scale * delta, e.clientX, e.clientY);
  }

  private onMouseDown(e: MouseEvent) {
    if (!this.activeImg || this.longMode || this.scale <= 1 || e.button !== 0) return;
    const target = e.target as Node | null;
    if (this.hudHost && target && this.hudHost.contains(target)) return;
    if (target !== this.activeImg && !this.activeImg.parentElement?.contains(target)) return;

    e.preventDefault();
    e.stopPropagation();
    this.dragging = true;
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragOrigTx = this.tx;
    this.dragOrigTy = this.ty;
    this.applyTransform();
  }

  private onMouseMove(e: MouseEvent) {
    if (!this.dragging) return;
    e.preventDefault();
    this.tx = this.dragOrigTx + (e.clientX - this.dragStartX);
    this.ty = this.dragOrigTy + (e.clientY - this.dragStartY);
    this.applyTransform();
  }

  private onMouseUp() {
    if (!this.dragging) return;
    this.dragging = false;
    this.applyTransform();
  }

  private onDblClick(e: MouseEvent) {
    if (!this.activeImg || !this.settings.xComposer.imageLightbox) return;
    const target = e.target as Node | null;
    if (this.hudHost && target && this.hudHost.contains(target)) return;
    if (!this.longMode && target !== this.activeImg && !this.activeImg.parentElement?.contains(target)) return;

    e.preventDefault();
    e.stopPropagation();
    if (this.longMode) {
      this.toggleLongMode(false);
    } else if (this.scale > 1.05) {
      this.resetZoom();
    } else {
      this.zoomTo(2.2, e.clientX, e.clientY);
    }
  }

  private onKeyDown(e: KeyboardEvent) {
    if (!this.activeImg) return;
    if (e.key === 'Escape' && this.longMode) {
      // Exit long-image reader cleanly on Escape
      this.toggleLongMode(false);
    } else if (e.key === '0' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.resetZoom();
    }
  }

  private ensureHud() {
    if (!this.hudHost || !this.hudHost.isConnected || !this.hudMount) {
      const host = document.createElement('div');
      host.className = 'plx-lb-hud-host';
      host.setAttribute('data-paraline-ignore', '1');
      host.addEventListener('click', (e) => e.stopPropagation());
      host.addEventListener('mousedown', (e) => e.stopPropagation());
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = LIGHTBOX_HUD_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);
      document.body.appendChild(host);
      this.hudHost = host;
      this.hudMount = mount;
    }
    this.renderHud();
  }

  private renderHud() {
    if (!this.hudMount || !this.hudHost?.isConnected || !this.activeImg) return;
    const uiLang: UiLang = this.settings.uiLang;
    const t = createTranslator(uiLang);
    const origUrl = toOrigTwitterImageUrl(this.activeSrc);
    const pct = this.longMode
      ? `${Math.round((this.longWidthPx / Math.max(this.activeImg.naturalWidth || this.longWidthPx, 1)) * 100)}%`
      : `${Math.round(this.scale * 100)}%`;

    render(
      <div class="plx-lb-hud">
        <button type="button" class="plx-lb-btn" onClick={() => this.zoomTo(this.scale / 1.25)}>
          −
        </button>
        <span class="plx-lb-zoom">{pct}</span>
        <button type="button" class="plx-lb-btn" onClick={() => this.zoomTo(this.scale * 1.25)}>
          +
        </button>
        <span class="plx-lb-sep" />
        <button type="button" class={`plx-lb-btn${!this.longMode && this.scale === 1 ? ' active' : ''}`} onClick={() => this.resetZoom()}>
          {t('xLightboxFit')}
        </button>
        <button
          type="button"
          class="plx-lb-btn"
          onClick={() => {
            if (!this.activeImg) return;
            const r = this.activeImg.getBoundingClientRect();
            const natW = this.activeImg.naturalWidth;
            if (natW && r.width > 0) {
              const target = Math.max(1, Math.min(5, (natW / r.width) * this.scale));
              this.longMode = false;
              this.unmountLongReader();
              this.zoomTo(target);
            } else {
              this.zoomTo(2);
            }
          }}
        >
          {t('xLightboxOrig')}
        </button>
        <button type="button" class={`plx-lb-btn${this.longMode ? ' active' : ''}`} onClick={() => this.toggleLongMode()}>
          {t('xLightboxLong')}
        </button>
        <span class="plx-lb-sep" />
        <button
          type="button"
          class="plx-lb-btn"
          onClick={() => {
            void triggerDirectDownload(origUrl, `x-image-${Date.now()}.jpg`);
          }}
        >
          ↓ {t('xLightboxDownload')}
        </button>
      </div>,
      this.hudMount,
    );
  }

  private renderLongReader() {
    if (!this.activeImg) return;
    if (!this.longHost || !this.longHost.isConnected || !this.longMount) {
      const host = document.createElement('div');
      host.className = 'plx-lr-host';
      host.setAttribute('data-paraline-ignore', '1');
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = LONG_READER_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);
      document.body.appendChild(host);
      this.longHost = host;
      this.longMount = mount;
    }

    const origUrl = toOrigTwitterImageUrl(this.activeSrc);
    render(
      <div
        class="plx-lr-backdrop"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            e.stopPropagation();
            this.toggleLongMode(false);
          }
        }}
      >
        <img
          class="plx-lr-img"
          src={origUrl}
          style={{ width: `${this.longWidthPx}px` }}
          alt=""
          onClick={(e) => e.stopPropagation()}
        />
      </div>,
      this.longMount,
    );
  }

  private unmountLongReader() {
    if (this.longMount) render(null, this.longMount);
    this.longHost?.remove();
    this.longHost = null;
    this.longMount = null;
  }

  private detach() {
    if (this.activeImg) {
      this.activeImg.style.transform = this.prevTransform;
      this.activeImg.style.transition = this.prevTransition;
      this.activeImg.style.cursor = this.prevCursor;
    }
    this.activeImg = null;
    this.activeSrc = '';
    this.scale = 1;
    this.tx = 0;
    this.ty = 0;
    this.dragging = false;
    this.longMode = false;
    this.unmountLongReader();
    if (this.hudMount) render(null, this.hudMount);
    this.hudHost?.remove();
    this.hudHost = null;
    this.hudMount = null;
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
    this.prevTransform = img.style.transform || '';
    this.prevTransition = img.style.transition || '';
    this.prevCursor = img.style.cursor || '';

    const checkAutoLong = () => {
      if (this.activeImg !== img) return;
      if (this.isLongImage(img)) {
        this.toggleLongMode(true);
      } else {
        this.applyTransform();
        this.ensureHud();
      }
    };

    this.ensureHud();
    if (img.complete && img.naturalWidth > 0) {
      checkAutoLong();
    } else {
      img.addEventListener('load', checkAutoLong, { once: true });
    }
  }
}
