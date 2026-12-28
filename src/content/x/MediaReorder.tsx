import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings, UiLang } from '@/core/types';
import type { XTheme } from './TweetTranslator';
import {
  FILE_INPUT_SEL,
  findAllComposers,
  findAttachmentsContainer,
  findComposerForNode,
  isComposerAttachmentImage,
} from './xDom';

const ATTACHMENTS_SEL = '[data-testid="attachments"]';
const VIDEO_SEL = 'video, [data-testid="videoComponent"], [data-testid="videoPlayer"]';

export function reorderItems<T>(list: readonly T[], fromIdx: number, toIdx: number): T[] {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function hasOrderChanged(original: readonly string[], current: readonly string[]): boolean {
  if (original.length !== current.length) return true;
  for (let i = 0; i < original.length; i++) {
    if (original[i] !== current[i]) return true;
  }
  return false;
}

export function sortIndicesByVisualOrder(rects: ReadonlyArray<{ top: number; left: number }>): number[] {
  const ROW_TOLERANCE = 32;
  return rects
    .map((rect, idx) => ({ rect, idx }))
    .sort((a, b) => {
      if (Math.abs(a.rect.top - b.rect.top) <= ROW_TOLERANCE) {
        return a.rect.left - b.rect.left;
      }
      return a.rect.top - b.rect.top;
    })
    .map((entry) => entry.idx);
}

export function isRemoveButtonLabel(label: string): boolean {
  const s = String(label || '').trim();
  if (!s) return false;
  return /remove|delete|移除|删除|刪除|削除|제거|삭제|eliminar|supprimer|entfernen|rimuovi/i.test(s);
}

interface AttachmentSlot {
  img: HTMLImageElement;
  src: string;
  removeBtn: HTMLButtonElement | null;
}

interface ReorderItem {
  src: string;
  origIndex: number;
}

interface ComposerMediaState {
  scope: HTMLElement;
  host: HTMLElement | null;
  mount: HTMLElement | null;
  pendingFiles: File[];
  fileBySrc: Map<string, File>;
  liveSrcs: string[];
  draftOrder: ReorderItem[];
  dragIdx: number | null;
  overIdx: number | null;
  applying: boolean;
  error: string;
}

function findMediaScope(node: Element | null): HTMLElement | null {
  if (!node) return null;
  const comp = findComposerForNode(node);
  if (comp) return comp;
  // Classic fallback when attachments appear before send button settles
  let cur: HTMLElement | null = node as HTMLElement;
  for (let i = 0; cur && i < 16; i++, cur = cur.parentElement) {
    if (cur.querySelector(FILE_INPUT_SEL) && cur.querySelector(ATTACHMENTS_SEL)) return cur;
  }
  return null;
}

function isNonRemoveTileLabel(label: string): boolean {
  return /retry|重試|重试|再試行|edit|編輯|编辑|編集/i.test(String(label || ''));
}

function findRemoveButtonForImage(img: HTMLImageElement, attachmentsEl: HTMLElement, allImgs: HTMLImageElement[]): HTMLButtonElement | null {
  let tile: HTMLElement | null = img.parentElement;
  let bestTile: HTMLElement | null = null;
  for (let depth = 0; tile && tile !== attachmentsEl && depth < 7; depth++, tile = tile.parentElement) {
    const imgsInside = allImgs.filter((other) => tile!.contains(other));
    if (imgsInside.length > 1) break;
    bestTile = tile;
    const btns = [...tile.querySelectorAll<HTMLButtonElement>('button')];
    const byLabel = btns.find((b) => {
      if (b.dataset.testid === 'removeMedia') return true;
      return isRemoveButtonLabel(b.getAttribute('aria-label') || b.getAttribute('title') || '');
    });
    if (byLabel) return byLabel;
  }

  // Locale-agnostic fallback: last icon-only button (not Retry/Edit) inside this single-image tile
  if (bestTile) {
    const btns = [...bestTile.querySelectorAll<HTMLButtonElement>('button')];
    const iconOnly = btns.filter((b) => {
      if (b.textContent?.trim()) return false;
      if (!b.querySelector('svg')) return false;
      const lbl = b.getAttribute('aria-label') || b.getAttribute('title') || '';
      return !isNonRemoveTileLabel(lbl);
    });
    if (iconOnly.length > 0) return iconOnly[iconOnly.length - 1];
  }
  return null;
}

function findAttachmentSlots(attachmentsEl: HTMLElement): AttachmentSlot[] {
  if (attachmentsEl.querySelector(VIDEO_SEL)) return [];
  const isExplicit = attachmentsEl.matches(ATTACHMENTS_SEL);
  const rawImgs = [...attachmentsEl.querySelectorAll<HTMLImageElement>('img')].filter((img) =>
    isComposerAttachmentImage(img, isExplicit),
  );
  if (rawImgs.length === 0) return [];
  // X renders 4-photo grids in two vertical column containers (TL, BL, TR, BR in DOM order).
  // Sort by visual reading order (row-first: TL, TR, BL, BR) so indices match X's true upload order.
  const rects = rawImgs.map((img) => {
    const r = img.getBoundingClientRect();
    return { top: r.top, left: r.left };
  });
  const orderedImgs = sortIndicesByVisualOrder(rects).map((i) => rawImgs[i]);
  const slots = orderedImgs.map((img) => ({
    img,
    src: img.getAttribute('src') || img.currentSrc || '',
    removeBtn: findRemoveButtonForImage(img, attachmentsEl, orderedImgs),
  }));
  // Guard against quoted-tweet pbs.twimg.com photos that lack per-photo remove buttons
  return slots.filter(
    (s) => Boolean(s.removeBtn) || s.src.startsWith('blob:') || s.src.startsWith('data:image/'),
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

async function waitUntil(cond: () => boolean, timeoutMs: number, intervalMs = 60): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (cond()) return true;
    await sleep(intervalMs);
  }
  return cond();
}

function extForMime(mime: string): string {
  if (/jpeg|jpg/i.test(mime)) return '.jpg';
  if (/webp/i.test(mime)) return '.webp';
  if (/gif/i.test(mime)) return '.gif';
  return '.png';
}

const MEDIA_REORDER_CSS = `
  :host {
    display: block;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  }
  * {
    box-sizing: border-box;
  }
  .plx-mr-wrap {
    --bg: rgba(247, 249, 250, 0.94);
    --border: rgba(15, 20, 25, 0.11);
    --text: #0f1419;
    --muted: #536471;
    --accent: #4f46e5;
    --accent-soft: rgba(79, 70, 229, 0.10);
    --tile-bg: #eef2f6;
    --btn-bg: rgba(15, 20, 25, 0.06);
    --btn-hover: rgba(15, 20, 25, 0.12);
    margin: 8px 0 4px;
    padding: 8px 10px 9px;
    border-radius: 14px;
    border: 1px solid var(--border);
    background: var(--bg);
    color: var(--text);
    user-select: none;
    -webkit-user-select: none;
  }
  .plx-mr-wrap[data-theme="dim"] {
    --bg: rgba(25, 39, 52, 0.92);
    --border: rgba(247, 249, 249, 0.14);
    --text: #f7f9f9;
    --muted: #8b98a5;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.16);
    --tile-bg: #22303c;
    --btn-bg: rgba(255, 255, 255, 0.08);
    --btn-hover: rgba(255, 255, 255, 0.16);
  }
  .plx-mr-wrap[data-theme="dark"] {
    --bg: rgba(22, 24, 28, 0.94);
    --border: rgba(231, 233, 234, 0.14);
    --text: #e7e9ea;
    --muted: #71767b;
    --accent: #818cf8;
    --accent-soft: rgba(129, 140, 248, 0.16);
    --tile-bg: #16181c;
    --btn-bg: rgba(255, 255, 255, 0.09);
    --btn-hover: rgba(255, 255, 255, 0.17);
  }
  .plx-mr-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 8px;
    flex-wrap: wrap;
  }
  .plx-mr-title-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    font-weight: 600;
    color: var(--text);
  }
  .plx-mr-hint {
    font-size: 11px;
    font-weight: 400;
    color: var(--muted);
  }
  .plx-mr-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .plx-mr-reset {
    border: none;
    background: transparent;
    color: var(--muted);
    font-size: 11.5px;
    font-weight: 500;
    padding: 4px 8px;
    border-radius: 999px;
    cursor: pointer;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .plx-mr-reset:hover:not(:disabled) {
    background: var(--btn-bg);
    color: var(--text);
  }
  .plx-mr-apply {
    border: none;
    border-radius: 999px;
    padding: 4px 12px;
    font-size: 11.5px;
    font-weight: 600;
    color: #ffffff;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    cursor: pointer;
    box-shadow: 0 2px 8px rgba(79, 70, 229, 0.28);
    transition: opacity 0.12s ease, transform 0.1s ease;
  }
  .plx-mr-apply:hover:not(:disabled) {
    opacity: 0.92;
  }
  .plx-mr-apply:active:not(:disabled) {
    transform: scale(0.97);
  }
  .plx-mr-apply:disabled,
  .plx-mr-reset:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .plx-mr-strip {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    gap: 8px;
  }
  .plx-mr-tile {
    position: relative;
    border-radius: 10px;
    overflow: hidden;
    background: var(--tile-bg);
    border: 1.5px solid var(--border);
    cursor: grab;
    transition: transform 0.14s ease, border-color 0.14s ease, opacity 0.14s ease, box-shadow 0.14s ease;
  }
  .plx-mr-tile:active {
    cursor: grabbing;
  }
  .plx-mr-tile.moved {
    border-color: var(--accent);
  }
  .plx-mr-tile.dragging {
    opacity: 0.45;
    transform: scale(0.96);
  }
  .plx-mr-tile.drop-target {
    border-color: #06b6d4;
    box-shadow: 0 0 0 2px rgba(6, 182, 212, 0.35);
    transform: translateY(-1px);
  }
  .plx-mr-thumb {
    display: block;
    width: 100%;
    height: 62px;
    object-fit: cover;
    pointer-events: none;
  }
  .plx-mr-badge {
    position: absolute;
    top: 4px;
    left: 4px;
    min-width: 19px;
    height: 19px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(15, 20, 25, 0.76);
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    line-height: 19px;
    text-align: center;
    backdrop-filter: blur(4px);
  }
  .plx-mr-tile.moved .plx-mr-badge {
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
  }
  .plx-mr-ctrls {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 3px 4px;
    background: var(--bg);
    border-top: 1px solid var(--border);
    gap: 4px;
  }
  .plx-mr-arrow {
    flex: 1;
    height: 20px;
    border: none;
    border-radius: 6px;
    background: var(--btn-bg);
    color: var(--text);
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background 0.12s ease, color 0.12s ease;
  }
  .plx-mr-arrow:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .plx-mr-arrow:disabled {
    opacity: 0.3;
    cursor: not-allowed;
  }
  .plx-mr-err {
    margin-top: 6px;
    font-size: 11.5px;
    color: #ef4444;
  }
`;

interface MediaReorderBarProps {
  uiLang: UiLang;
  theme: XTheme;
  items: ReorderItem[];
  dirty: boolean;
  applying: boolean;
  dragIdx: number | null;
  overIdx: number | null;
  error: string;
  onMove: (from: number, to: number) => void;
  onDragStart: (idx: number) => void;
  onDragOver: (idx: number) => void;
  onDrop: (idx: number) => void;
  onDragEnd: () => void;
  onReset: () => void;
  onApply: () => void;
}

function ParalineReorderIcon() {
  return (
    <svg viewBox="0 0 24 24" width={13} height={13} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="plx-mr-grad" x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#4f46e5" />
          <stop offset="100%" stop-color="#06b6d4" />
        </linearGradient>
      </defs>
      <rect x="3" y="6" width="14" height="3.6" rx="1.8" fill="url(#plx-mr-grad)" />
      <rect x="7" y="14.4" width="14" height="3.6" rx="1.8" fill="url(#plx-mr-grad)" opacity="0.78" />
    </svg>
  );
}

function MediaReorderBar({
  uiLang,
  theme,
  items,
  dirty,
  applying,
  dragIdx,
  overIdx,
  error,
  onMove,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onReset,
  onApply,
}: MediaReorderBarProps) {
  const t = createTranslator(uiLang);

  const stopDragLeak = (e: Event) => {
    e.stopPropagation();
  };

  return (
    <div
      class="plx-mr-wrap"
      data-theme={theme}
      onClick={(e) => e.stopPropagation()}
      onDragEnter={stopDragLeak}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragLeave={stopDragLeak}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <div class="plx-mr-head">
        <div class="plx-mr-title-row">
          <ParalineReorderIcon />
          <span>{t('xMediaReorderTitle')}</span>
          <span class="plx-mr-hint">· {t('xMediaReorderHint')}</span>
        </div>

        {(dirty || applying) && (
          <div class="plx-mr-actions">
            {dirty && !applying && (
              <button
                type="button"
                class="plx-mr-reset"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onReset();
                }}
              >
                {t('xMediaReorderReset')}
              </button>
            )}
            <button
              type="button"
              class="plx-mr-apply"
              disabled={applying}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onApply();
              }}
            >
              {applying ? t('xMediaReorderApplying') : t('xMediaReorderApply')}
            </button>
          </div>
        )}
      </div>

      <div class="plx-mr-strip">
        {items.map((item, idx) => {
          const moved = item.origIndex !== idx;
          const isDragging = dragIdx === idx;
          const isOver = overIdx === idx && dragIdx !== null && dragIdx !== idx;
          return (
            <div
              key={`${item.src}-${item.origIndex}`}
              class={`plx-mr-tile${moved ? ' moved' : ''}${isDragging ? ' dragging' : ''}${isOver ? ' drop-target' : ''}`}
              draggable={!applying}
              onDragStart={(e) => {
                e.stopPropagation();
                if (e.dataTransfer) {
                  e.dataTransfer.effectAllowed = 'move';
                  try {
                    e.dataTransfer.setData('text/plain', String(idx));
                  } catch {}
                }
                onDragStart(idx);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
                onDragOver(idx);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onDrop(idx);
              }}
              onDragEnd={(e) => {
                e.stopPropagation();
                onDragEnd();
              }}
            >
              <img class="plx-mr-thumb" src={item.src} alt="" draggable={false} />
              <span class="plx-mr-badge">{idx + 1}</span>
              <div class="plx-mr-ctrls">
                <button
                  type="button"
                  class="plx-mr-arrow"
                  title={t('xMediaReorderMoveLeft')}
                  aria-label={t('xMediaReorderMoveLeft')}
                  disabled={applying || idx === 0}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onMove(idx, idx - 1);
                  }}
                >
                  ←
                </button>
                <button
                  type="button"
                  class="plx-mr-arrow"
                  title={t('xMediaReorderMoveRight')}
                  aria-label={t('xMediaReorderMoveRight')}
                  disabled={applying || idx === items.length - 1}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onMove(idx, idx + 1);
                  }}
                >
                  →
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {error && <div class="plx-mr-err">{error}</div>}
    </div>
  );
}

export class XMediaReorder {
  private settings: AppSettings;
  private getTheme: () => XTheme;
  private stateByScope = new WeakMap<HTMLElement, ComposerMediaState>();
  private activeStates = new Set<ComposerMediaState>();
  private isReinjecting = false;
  private scanTimer: number | null = null;
  private mo: MutationObserver | null = null;

  private boundOnChange: (e: Event) => void;
  private boundOnPaste: (e: ClipboardEvent) => void;
  private boundOnDrop: (e: DragEvent) => void;

  constructor(settings: AppSettings, getTheme: () => XTheme) {
    this.settings = settings;
    this.getTheme = getTheme;
    this.boundOnChange = this.handleFileInputChange.bind(this);
    this.boundOnPaste = this.handlePaste.bind(this);
    this.boundOnDrop = this.handleDrop.bind(this);
  }

  start() {
    document.addEventListener('change', this.boundOnChange, true);
    document.addEventListener('paste', this.boundOnPaste, true);
    document.addEventListener('drop', this.boundOnDrop, true);
    if (!this.mo) {
      this.mo = new MutationObserver(() => this.scheduleScan());
      this.mo.observe(document.body, { childList: true, subtree: true });
    }
    this.scan();
  }

  updateSettings(next: AppSettings) {
    const prevEnabled = this.settings.xComposer.mediaReorder;
    const prevUi = this.settings.uiLang;
    this.settings = next;

    if (!next.xComposer.mediaReorder) {
      this.unmountAll();
      return;
    }
    if (!prevEnabled) {
      this.scan();
      return;
    }
    if (prevUi !== next.uiLang) {
      for (const st of this.activeStates) {
        if (st.host?.isConnected) this.renderBar(st);
      }
    }
  }

  private scheduleScan() {
    if (this.scanTimer) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, 180);
  }

  private getOrCreateState(scope: HTMLElement): ComposerMediaState {
    let st = this.stateByScope.get(scope);
    if (!st) {
      st = {
        scope,
        host: null,
        mount: null,
        pendingFiles: [],
        fileBySrc: new Map(),
        liveSrcs: [],
        draftOrder: [],
        dragIdx: null,
        overIdx: null,
        applying: false,
        error: '',
      };
      this.stateByScope.set(scope, st);
    }
    return st;
  }

  private captureFiles(target: EventTarget | null, files: File[]) {
    if (this.isReinjecting || !this.settings.xComposer.mediaReorder) return;
    const imgs = files.filter((f) => f && f.type.startsWith('image/'));
    if (imgs.length === 0) return;

    let scope = findMediaScope(target instanceof Element ? target : null);
    if (!scope) {
      scope = findMediaScope(document.activeElement);
    }
    if (!scope) {
      const firstInput = document.querySelector(FILE_INPUT_SEL);
      scope = findMediaScope(firstInput);
    }
    if (!scope) return;

    const st = this.getOrCreateState(scope);
    st.pendingFiles.push(...imgs);
    // Keep queue bounded to avoid stale buildup across many unrelated uploads
    if (st.pendingFiles.length > 12) {
      st.pendingFiles.splice(0, st.pendingFiles.length - 12);
    }
    this.scheduleScan();
  }

  private handleFileInputChange(e: Event) {
    const target = e.target;
    if (!(target instanceof HTMLInputElement) || target.type !== 'file') return;
    if (!target.files || target.files.length === 0) return;
    this.captureFiles(target, [...target.files]);
  }

  private handlePaste(e: ClipboardEvent) {
    if (!e.clipboardData) return;
    const files: File[] = [];
    if (e.clipboardData.files && e.clipboardData.files.length > 0) {
      files.push(...e.clipboardData.files);
    } else if (e.clipboardData.items) {
      for (const item of e.clipboardData.items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
    }
    if (files.length > 0) this.captureFiles(e.target, files);
  }

  private handleDrop(e: DragEvent) {
    if (!e.dataTransfer?.files || e.dataTransfer.files.length === 0) return;
    this.captureFiles(e.target, [...e.dataTransfer.files]);
  }

  private unmountState(st: ComposerMediaState) {
    st.host?.remove();
    st.host = null;
    st.mount = null;
    st.liveSrcs = [];
    st.draftOrder = [];
    st.dragIdx = null;
    st.overIdx = null;
    st.error = '';
    this.activeStates.delete(st);
  }

  private unmountAll() {
    for (const st of [...this.activeStates]) {
      this.unmountState(st);
    }
  }

  private ensureBarHost(st: ComposerMediaState, attachmentsEl: HTMLElement) {
    if (!st.host || !st.mount) {
      const host = document.createElement('div');
      host.className = 'plx-mr-host';
      host.setAttribute('data-paraline-ignore', '1');
      const shadow = host.attachShadow({ mode: 'open' });
      const style = document.createElement('style');
      style.textContent = MEDIA_REORDER_CSS;
      const mount = document.createElement('div');
      shadow.append(style, mount);
      st.host = host;
      st.mount = mount;
    }
    if (st.host.previousElementSibling !== attachmentsEl) {
      attachmentsEl.insertAdjacentElement('afterend', st.host);
    }
    this.activeStates.add(st);
  }

  private renderBar(st: ComposerMediaState) {
    if (!st.mount || !st.host?.isConnected) return;
    const currentSrcs = st.draftOrder.map((it) => it.src);
    const dirty = hasOrderChanged(st.liveSrcs, currentSrcs);

    render(
      <MediaReorderBar
        uiLang={this.settings.uiLang}
        theme={this.getTheme()}
        items={st.draftOrder}
        dirty={dirty}
        applying={st.applying}
        dragIdx={st.dragIdx}
        overIdx={st.overIdx}
        error={st.error}
        onMove={(from, to) => {
          st.error = '';
          st.draftOrder = reorderItems(st.draftOrder, from, to);
          this.renderBar(st);
        }}
        onDragStart={(idx) => {
          st.dragIdx = idx;
          st.overIdx = idx;
          this.renderBar(st);
        }}
        onDragOver={(idx) => {
          if (st.overIdx !== idx) {
            st.overIdx = idx;
            this.renderBar(st);
          }
        }}
        onDrop={(toIdx) => {
          const fromIdx = st.dragIdx;
          st.dragIdx = null;
          st.overIdx = null;
          if (fromIdx !== null && fromIdx !== toIdx) {
            st.error = '';
            st.draftOrder = reorderItems(st.draftOrder, fromIdx, toIdx);
          }
          this.renderBar(st);
        }}
        onDragEnd={() => {
          if (st.dragIdx !== null || st.overIdx !== null) {
            st.dragIdx = null;
            st.overIdx = null;
            this.renderBar(st);
          }
        }}
        onReset={() => {
          st.error = '';
          st.draftOrder = st.liveSrcs.map((src, origIndex) => ({ src, origIndex }));
          this.renderBar(st);
        }}
        onApply={() => {
          void this.applyReorder(st);
        }}
      />,
      st.mount,
    );
  }

  private async applyReorder(st: ComposerMediaState) {
    if (st.applying) return;
    const attachmentsEl = findAttachmentsContainer(st.scope);
    if (!attachmentsEl) return;

    const currentSrcs = st.draftOrder.map((it) => it.src);
    if (!hasOrderChanged(st.liveSrcs, currentSrcs)) return;

    const t = createTranslator(this.settings.uiLang);
    st.applying = true;
    st.error = '';
    this.renderBar(st);

    try {
      // 1. Resolve all File objects BEFORE removing anything from X so we never lose user images
      const orderedFiles: File[] = [];
      for (let i = 0; i < st.draftOrder.length; i++) {
        const src = st.draftOrder[i].src;
        let file = st.fileBySrc.get(src);
        if (!file) {
          const resp = await fetch(src);
          if (!resp.ok) throw new Error('preview fetch failed');
          const blob = await resp.blob();
          const mime = blob.type && blob.type.startsWith('image/') ? blob.type : 'image/png';
          file = new File([blob], `paraline-photo-${i + 1}${extForMime(mime)}`, { type: mime });
        }
        orderedFiles.push(file);
      }

      // 2. Verify native file input & remove buttons exist before touching attachments
      const initialFileInput = st.scope.querySelector<HTMLInputElement>(FILE_INPUT_SEL);
      if (!initialFileInput) throw new Error('fileInput missing');

      const initialSlots = findAttachmentSlots(attachmentsEl);
      if (initialSlots.length < 2 || initialSlots.some((s) => !s.removeBtn)) {
        throw new Error('remove buttons unavailable');
      }

      this.isReinjecting = true;

      // 3. Clear current attachments via X's native Remove buttons (from end to start)
      for (let attempt = 0; attempt < 8; attempt++) {
        const liveAtt = findAttachmentsContainer(st.scope);
        if (!liveAtt) break;
        const slots = findAttachmentSlots(liveAtt);
        if (slots.length === 0) break;
        const target = slots[slots.length - 1];
        if (!target.removeBtn) break;
        target.removeBtn.click();
        await sleep(75);
      }

      const cleared = await waitUntil(() => {
        const liveAtt = findAttachmentsContainer(st.scope);
        return !liveAtt || findAttachmentSlots(liveAtt).length === 0;
      }, 2200);
      if (!cleared) throw new Error('attachments did not clear');

      await sleep(90);

      // 4. Re-inject ordered File[] into X's native file input via standard DataTransfer
      const fileInput = st.scope.querySelector<HTMLInputElement>(FILE_INPUT_SEL);
      if (!fileInput) throw new Error('fileInput missing after clear');

      const dt = new DataTransfer();
      for (const f of orderedFiles) dt.items.add(f);

      try {
        fileInput.value = '';
      } catch {}
      fileInput.files = dt.files;

      // Pre-bind pendingFiles so the newly created blob: URLs re-map back to the lossless original File objects
      st.fileBySrc.clear();
      st.pendingFiles = [...orderedFiles];

      fileInput.dispatchEvent(new Event('change', { bubbles: true }));

      // 5. Wait for X to mount the newly ordered attachment previews
      await waitUntil(() => {
        const liveAtt = findAttachmentsContainer(st.scope);
        return Boolean(liveAtt && findAttachmentSlots(liveAtt).length >= orderedFiles.length);
      }, 3500);
    } catch (err) {
      console.warn('[Paraline X MediaReorder]', err);
      st.error = t('xMediaReorderError');
    } finally {
      this.isReinjecting = false;
      st.applying = false;
      this.scan();
    }
  }

  scan() {
    if (!this.settings.xComposer.mediaReorder) return;

    const seenScopes = new Set<HTMLElement>();
    const candidatePairs: Array<{ scope: HTMLElement; attachmentsEl: HTMLElement }> = [];
    const queuedScopes = new Set<HTMLElement>();

    // 1. Classic X via [data-testid="attachments"]
    document.querySelectorAll<HTMLElement>(ATTACHMENTS_SEL).forEach((attachmentsEl) => {
      const scope = findMediaScope(attachmentsEl);
      if (scope && !queuedScopes.has(scope)) {
        queuedScopes.add(scope);
        candidatePairs.push({ scope, attachmentsEl });
      }
    });

    // 2. New Tailwind X via composer containers containing blob:/data: preview images
    findAllComposers().forEach((scope) => {
      if (queuedScopes.has(scope)) return;
      const attachmentsEl = findAttachmentsContainer(scope);
      if (attachmentsEl) {
        queuedScopes.add(scope);
        candidatePairs.push({ scope, attachmentsEl });
      }
    });

    candidatePairs.forEach(({ scope, attachmentsEl }) => {
      if (seenScopes.has(scope)) return;

      const slots = findAttachmentSlots(attachmentsEl);
      const st = this.getOrCreateState(scope);

      // Bind any newly appeared blob: URLs to captured original File objects in FIFO order
      for (const slot of slots) {
        if (slot.src && !st.fileBySrc.has(slot.src) && st.pendingFiles.length > 0) {
          const nextFile = st.pendingFiles.shift();
          if (nextFile) st.fileBySrc.set(slot.src, nextFile);
        }
      }

      // Prune stale fileBySrc entries no longer mounted in this composer
      const liveSet = new Set(slots.map((s) => s.src));
      for (const src of [...st.fileBySrc.keys()]) {
        if (!liveSet.has(src)) st.fileBySrc.delete(src);
      }

      if (slots.length < 2) {
        if (!st.applying && st.host) {
          this.unmountState(st);
        }
        return;
      }

      seenScopes.add(scope);
      const srcs = slots.map((s) => s.src);
      const changed = hasOrderChanged(st.liveSrcs, srcs);
      if (changed && !st.applying) {
        st.liveSrcs = srcs;
        st.draftOrder = srcs.map((src, origIndex) => ({ src, origIndex }));
        st.dragIdx = null;
        st.overIdx = null;
        st.error = '';
      }

      this.ensureBarHost(st, attachmentsEl);
      this.renderBar(st);
    });

    // Clean up states whose composers/attachments disappeared (e.g. tweet posted, all images cleared, or modal closed)
    for (const st of [...this.activeStates]) {
      if (!seenScopes.has(st.scope) && !st.applying) {
        st.fileBySrc.clear();
        if (!st.scope.isConnected) {
          st.pendingFiles = [];
        }
        this.unmountState(st);
      }
    }
  }
}
