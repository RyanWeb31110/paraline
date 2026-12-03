import { useEffect, useRef, useState } from 'preact/hooks';
import { createTranslator } from '@/core/i18n';
import type { BilingualStyle, DisplayMode, FabPosition, TranslateScope, UiLang } from '@/core/types';
import type { HoverOriginalInfo } from './translator';

interface FloatingWidgetProps {
  uiLang: UiLang;
  hostname: string;
  active: boolean;
  displayMode: DisplayMode;
  style: BilingualStyle;
  scope: TranslateScope;
  rememberedForSite: boolean;
  fabPos: FabPosition;
  showFloatingBall: boolean;
  selectionEnabled: boolean;
  universalComposeEnabled: boolean;
  toggleShortcutLabel: string;
  composeShortcutLabel: string;
  hoverOriginal: HoverOriginalInfo | null;
  errorNotice: string;
  onDismissErrorNotice: () => void;
  onDismissHoverOriginal: () => void;
  onChangeFabPos: (next: FabPosition) => void;
  onToggleTranslate: () => void;
  onSwitchDisplayMode: (mode: DisplayMode) => void;
  onSwitchStyle: (style: BilingualStyle) => void;
  onSwitchScope: (scope: TranslateScope) => void;
  onToggleRememberSite: () => void;
  onOpenCompose: () => void;
  onOpenPdf: () => void;
  onOpenOptions: () => void;
}

interface SelectionState {
  text: string;
  x: number;
  y: number;
  loading: boolean;
  result: string;
  engine: string;
  error: string;
}

const FAB_SIZE = 40;
const EDGE_SNAP_PX = 56;
const MARGIN_Y = 16;

function resolveCoords(pos: FabPosition, vw: number, vh: number): { x: number; y: number } {
  const maxY = Math.max(MARGIN_Y, vh - FAB_SIZE - MARGIN_Y);
  const y = Math.round(Math.max(MARGIN_Y, Math.min(maxY, pos.yRatio * (vh - FAB_SIZE))));
  if (pos.docked) {
    return { x: pos.side === 'left' ? 0 : Math.max(0, vw - FAB_SIZE), y };
  }
  const maxX = Math.max(8, vw - FAB_SIZE - 8);
  const x = Math.round(Math.max(8, Math.min(maxX, pos.xRatio * (vw - FAB_SIZE))));
  return { x, y };
}

export function FloatingWidget({
  uiLang,
  hostname,
  active,
  displayMode,
  style,
  scope,
  rememberedForSite,
  fabPos,
  showFloatingBall,
  selectionEnabled,
  universalComposeEnabled,
  toggleShortcutLabel,
  composeShortcutLabel,
  hoverOriginal,
  errorNotice,
  onDismissErrorNotice,
  onDismissHoverOriginal,
  onChangeFabPos,
  onToggleTranslate,
  onSwitchDisplayMode,
  onSwitchStyle,
  onSwitchScope,
  onToggleRememberSite,
  onOpenCompose,
  onOpenPdf,
  onOpenOptions,
}: FloatingWidgetProps) {
  const t = createTranslator(uiLang);
  const [expanded, setExpanded] = useState(false);
  const [copiedOrig, setCopiedOrig] = useState(false);
  const [sel, setSel] = useState<SelectionState | null>(null);
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const [dragging, setDragging] = useState(false);
  const [dragXY, setDragXY] = useState<{ x: number; y: number } | null>(null);

  const leaveTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    setCopiedOrig(false);
  }, [hoverOriginal?.orig]);

  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!selectionEnabled) {
      setSel(null);
      return;
    }
    const onMouseUp = (e: MouseEvent) => {
      const path = e.composedPath();
      if (path.some((n) => (n as HTMLElement)?.id === 'paraline-web-root')) return;

      window.setTimeout(() => {
        const text = window.getSelection()?.toString().trim() || '';
        if (text.length < 2 || text.length > 1500) {
          setSel(null);
          return;
        }
        setSel({
          text,
          x: Math.min(window.innerWidth - 320, Math.max(12, e.clientX)),
          y: Math.min(window.innerHeight - 180, Math.max(12, e.clientY + 14)),
          loading: false,
          result: '',
          engine: '',
          error: '',
        });
      }, 20);
    };
    document.addEventListener('mouseup', onMouseUp);
    return () => document.removeEventListener('mouseup', onMouseUp);
  }, [selectionEnabled]);

  const translateSelection = async () => {
    if (!sel) return;
    setSel({ ...sel, loading: true, error: '' });
    try {
      const res = await chrome.runtime.sendMessage({ type: 'translateQuick', text: sel.text });
      if (res?.ok) {
        setSel((prev) => (prev ? { ...prev, loading: false, result: res.text, engine: res.engine || '' } : null));
      } else {
        setSel((prev) => (prev ? { ...prev, loading: false, error: res?.error || 'Translation failed' } : null));
      }
    } catch (err) {
      setSel((prev) => (prev ? { ...prev, loading: false, error: String((err as Error)?.message || err) } : null));
    }
  };

  // Drag handlers on the floating orb
  const coords = dragXY || resolveCoords(fabPos, vp.w, vp.h);

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const cur = resolveCoords(fabPos, vp.w, vp.h);
    dragStateRef.current = {
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: cur.x,
      startY: cur.y,
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: PointerEvent) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    const dx = e.clientX - ds.startClientX;
    const dy = e.clientY - ds.startClientY;
    if (!ds.moved && Math.hypot(dx, dy) < 4) return;

    if (!ds.moved) {
      ds.moved = true;
      setDragging(true);
      setExpanded(false);
    }
    const nx = Math.max(0, Math.min(vp.w - FAB_SIZE, ds.startX + dx));
    const ny = Math.max(MARGIN_Y, Math.min(vp.h - FAB_SIZE - MARGIN_Y, ds.startY + dy));
    setDragXY({ x: nx, y: ny });
  };

  const handlePointerUp = (e: PointerEvent) => {
    const ds = dragStateRef.current;
    if (!ds) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
    dragStateRef.current = null;

    if (!ds.moved) return;

    suppressNextClickRef.current = true;
    window.setTimeout(() => {
      suppressNextClickRef.current = false;
    }, 120);

    const finalX = Math.max(0, Math.min(vp.w - FAB_SIZE, ds.startX + (e.clientX - ds.startClientX)));
    const finalY = Math.max(MARGIN_Y, Math.min(vp.h - FAB_SIZE - MARGIN_Y, ds.startY + (e.clientY - ds.startClientY)));

    const nearLeft = finalX <= EDGE_SNAP_PX;
    const nearRight = finalX >= vp.w - FAB_SIZE - EDGE_SNAP_PX;
    const docked = nearLeft || nearRight;
    const side: 'left' | 'right' = nearLeft ? 'left' : nearRight ? 'right' : finalX + FAB_SIZE / 2 < vp.w / 2 ? 'left' : 'right';

    const nextPos: FabPosition = {
      docked,
      side,
      xRatio: docked ? (side === 'left' ? 0 : 1) : finalX / Math.max(1, vp.w - FAB_SIZE),
      yRatio: finalY / Math.max(1, vp.h - FAB_SIZE),
    };

    setDragging(false);
    setDragXY(null);
    onChangeFabPos(nextPos);
  };

  const cancelLeave = () => {
    if (leaveTimerRef.current) {
      clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    }
  };

  const handleDockEnter = () => {
    if (dragging) return;
    cancelLeave();
    setExpanded(true);
  };

  const handleDockLeave = () => {
    if (dragging) return;
    cancelLeave();
    leaveTimerRef.current = window.setTimeout(() => {
      setExpanded(false);
    }, 180);
  };

  // Smart 4-quadrant panel direction so panel never clips outside viewport
  const onLeftHalf = coords.x + FAB_SIZE / 2 < vp.w / 2;
  const openUpward = coords.y + FAB_SIZE / 2 > vp.h * 0.45;
  const isTucked = !dragging && !expanded && fabPos.docked;
  const dockEdgeClass =
    !dragging && fabPos.docked
      ? fabPos.side === 'left'
        ? isTucked
          ? 'dock-left tucked'
          : 'dock-left'
        : isTucked
          ? 'dock-right tucked'
          : 'dock-right'
      : 'free';

  // Hover Original Popover positioning
  const hoverPopStyle = (() => {
    if (!hoverOriginal) return undefined;
    const { rect } = hoverOriginal;
    const popW = 360;
    const left = Math.min(vp.w - popW - 14, Math.max(12, rect.left));
    const preferTop = rect.top > 130;
    return preferTop
      ? { left: `${left}px`, bottom: `${Math.max(12, vp.h - rect.top + 8)}px` }
      : { left: `${left}px`, top: `${Math.min(vp.h - 120, rect.bottom + 8)}px` };
  })();

  const modeOpts: Array<{ id: DisplayMode; label: string }> = [
    { id: 'bilingual', label: t('modeShortBilingual') },
    { id: 'replace', label: t('modeShortReplace') },
    { id: 'replace-hover', label: t('modeShortReplaceHover') },
    { id: 'hover', label: t('modeShortHover') },
  ];

  const styleOpts: Array<{ id: BilingualStyle; label: string }> = [
    { id: 'minimal', label: t('styleShortMinimal') },
    { id: 'border', label: t('styleShortBorder') },
    { id: 'dim', label: t('styleShortDim') },
    { id: 'underline', label: t('styleShortUnderline') },
  ];

  const scopeOpts: Array<{ id: TranslateScope; label: string }> = [
    { id: 'smart', label: t('scopeShortSmart') },
    { id: 'content', label: t('scopeShortContent') },
    { id: 'full', label: t('scopeShortFull') },
  ];

  return (
    <div class="pl-root">
      {/* Hover Original Popover (Zero Layout Shift) */}
      {hoverOriginal && hoverPopStyle && (
        <div class="pl-orig-pop" style={hoverPopStyle} onMouseLeave={onDismissHoverOriginal}>
          <div class="pl-orig-head">
            <span>{t('hoverOrigTitle')}</span>
            <button
              type="button"
              class="pl-orig-copy"
              onClick={() => {
                navigator.clipboard
                  .writeText(hoverOriginal.orig)
                  .then(() => setCopiedOrig(true))
                  .catch(() => {});
              }}
            >
              {copiedOrig ? '✓' : t('copy')}
            </button>
          </div>
          <div class="pl-orig-body">{hoverOriginal.orig}</div>
        </div>
      )}

      {/* Selection Quick-Translate Popover */}
      {sel && (
        <div class="pl-sel-pop" style={{ left: `${sel.x}px`, top: `${sel.y}px` }}>
          {!sel.result && !sel.loading && !sel.error ? (
            <button type="button" class="pl-sel-trigger" onClick={translateSelection}>
              <span class="pl-dot" /> {t('selTrigger')}
            </button>
          ) : (
            <div class="pl-sel-card">
              <div class="pl-sel-head">
                <span>{t('selTitle')}</span>
                {sel.engine && <span class="pl-sel-engine">{sel.engine}</span>}
                <button type="button" class="pl-sel-close" onClick={() => setSel(null)}>
                  ×
                </button>
              </div>
              {sel.loading && <div class="pl-sel-loading">{t('translating')}</div>}
              {sel.error && <div class="pl-sel-err">{sel.error}</div>}
              {sel.result && <div class="pl-sel-body">{sel.result}</div>}
            </div>
          )}
        </div>
      )}

      {/* Free-Draggable & Edge-Auto-Tucking Floating Orb + Smart Panel */}
      {showFloatingBall && (
        <div
          class={`pl-anchor ${dragging ? 'dragging' : ''}`}
          style={{ left: `${coords.x}px`, top: `${coords.y}px` }}
          onMouseEnter={handleDockEnter}
          onMouseLeave={handleDockLeave}
        >
          {expanded && !dragging && (
            <div
              class={`pl-panel ${onLeftHalf ? 'align-left' : 'align-right'} ${openUpward ? 'open-up' : 'open-down'}`}
            >
              <button type="button" class={`pl-cta ${active ? 'on' : ''}`} onClick={onToggleTranslate}>
                <span>{active ? t('fabRestore') : t('fabTranslate')}</span>
                {toggleShortcutLabel && <kbd class="pl-kbd">{toggleShortcutLabel}</kbd>}
              </button>

              <div class="pl-sec">
                <div class="pl-sec-label">{t('displayMode')}</div>
                <div class="pl-pills cols-4">
                  {modeOpts.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      class={`pl-pill ${displayMode === m.id ? 'active' : ''}`}
                      onClick={() => onSwitchDisplayMode(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {(displayMode === 'bilingual' || displayMode === 'hover') && (
                <div class="pl-sec">
                  <div class="pl-sec-label">{t('transStyle')}</div>
                  <div class="pl-pills cols-4">
                    {styleOpts.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        class={`pl-pill ${style === s.id ? 'active' : ''}`}
                        onClick={() => onSwitchStyle(s.id)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div class="pl-sec">
                <div class="pl-sec-label">{t('translateScopeLabel')}</div>
                <div class="pl-pills cols-3">
                  {scopeOpts.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      class={`pl-pill ${scope === sc.id ? 'active' : ''}`}
                      onClick={() => onSwitchScope(sc.id)}
                    >
                      {sc.label}
                    </button>
                  ))}
                </div>
              </div>

              {hostname && (
                <label class="pl-site-row">
                  <span>{t('rememberSitePref', { host: hostname })}</span>
                  <input type="checkbox" checked={rememberedForSite} onChange={onToggleRememberSite} />
                </label>
              )}

              <div class="pl-div" />

              {universalComposeEnabled && (
                <button type="button" class="pl-item pl-item-accent" onClick={onOpenCompose}>
                  <span>{t('fabCompose')}</span>
                  {composeShortcutLabel && <kbd class="pl-kbd-dark">{composeShortcutLabel}</kbd>}
                </button>
              )}
              <div class="pl-foot-row">
                <button type="button" class="pl-mini-btn" onClick={onOpenPdf}>
                  {t('fabPdf')}
                </button>
                <button type="button" class="pl-mini-btn" onClick={onOpenOptions}>
                  {t('fabSettings')}
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            class={`pl-fab ${active ? 'active' : ''} ${dockEdgeClass} ${dragging ? 'dragging' : ''}`}
            title={`Paraline${toggleShortcutLabel ? ` (${toggleShortcutLabel})` : ''}`}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onClick={() => {
              if (suppressNextClickRef.current) return;
              onToggleTranslate();
            }}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
              <rect x="4" y="6.5" width="13" height="3.2" rx="1.6" fill="currentColor" />
              <rect x="7" y="14.3" width="13" height="3.2" rx="1.6" fill="currentColor" opacity="0.72" />
            </svg>
          </button>
        </div>
      )}

      {errorNotice && (
        <div class="pl-toast" role="alert">
          <span>
            {errorNotice === '__CONTEXT_INVALIDATED__' ? t('toastContextInvalidated') : errorNotice}
          </span>
          <button type="button" class="pl-toast-close" onClick={onDismissErrorNotice} aria-label={t('close')}>
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export const FLOATING_WIDGET_CSS = `
  .pl-root {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
  }
  .pl-anchor {
    position: fixed;
    width: 40px;
    height: 40px;
    z-index: 2147483640;
    user-select: none;
    touch-action: none;
    transition: left 0.22s cubic-bezier(0.22, 1, 0.36, 1), top 0.22s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .pl-anchor.dragging {
    transition: none;
  }
  .pl-fab {
    width: 40px;
    height: 40px;
    border-radius: 13px;
    border: 1px solid rgba(79, 70, 229, 0.22);
    background: rgba(255, 255, 255, 0.92);
    backdrop-filter: blur(10px);
    color: #4f46e5;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
    cursor: grab;
    display: flex;
    align-items: center;
    justify-content: center;
    transition:
      transform 0.22s cubic-bezier(0.22, 1, 0.36, 1),
      border-radius 0.2s ease,
      opacity 0.18s ease,
      background 0.16s ease,
      box-shadow 0.16s ease;
  }
  .pl-fab.dragging {
    cursor: grabbing;
    transform: scale(1.06);
    box-shadow: 0 12px 28px rgba(79, 70, 229, 0.28);
    transition: none;
  }
  .pl-fab.dock-right {
    border-radius: 13px 0 0 13px;
    border-right: none;
  }
  .pl-fab.dock-right.tucked {
    transform: translateX(52%);
    opacity: 0.66;
  }
  .pl-fab.dock-left {
    border-radius: 0 13px 13px 0;
    border-left: none;
  }
  .pl-fab.dock-left.tucked {
    transform: translateX(-52%);
    opacity: 0.66;
  }
  .pl-fab.active {
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #fff;
    border-color: transparent;
  }
  .pl-fab.active.tucked {
    opacity: 0.82;
  }

  .pl-panel {
    position: absolute;
    width: 266px;
    background: rgba(255, 255, 255, 0.97);
    backdrop-filter: blur(14px);
    border: 1px solid rgba(15, 23, 42, 0.1);
    border-radius: 14px;
    padding: 10px;
    box-shadow: 0 16px 40px rgba(15, 23, 42, 0.18);
    display: flex;
    flex-direction: column;
    gap: 9px;
    animation: pl-fade 0.14s ease;
  }
  .pl-panel.align-right { right: 8px; }
  .pl-panel.align-left { left: 8px; }
  .pl-panel.open-up { bottom: 48px; }
  .pl-panel.open-down { top: 48px; }

  .pl-cta {
    width: 100%;
    border: none;
    border-radius: 10px;
    padding: 8px 12px;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #ffffff;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .pl-cta.on {
    background: #0f172a;
  }
  .pl-kbd {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    padding: 1px 6px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.22);
    font-weight: 600;
  }
  .pl-kbd-dark {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    padding: 1px 5px;
    border-radius: 5px;
    background: rgba(79, 70, 229, 0.1);
    color: #4f46e5;
  }
  .pl-sec {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .pl-sec-label {
    font-size: 10.5px;
    font-weight: 600;
    color: #64748b;
  }
  .pl-pills {
    display: grid;
    gap: 4px;
    background: #f1f5f9;
    padding: 3px;
    border-radius: 9px;
  }
  .pl-pills.cols-4 { grid-template-columns: repeat(4, 1fr); }
  .pl-pills.cols-3 { grid-template-columns: repeat(3, 1fr); }
  .pl-pill {
    border: none;
    background: transparent;
    color: #475569;
    font-size: 11px;
    font-weight: 600;
    padding: 5px 2px;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pl-pill.active {
    background: #ffffff;
    color: #4338ca;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
  }
  .pl-site-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 11.5px;
    color: #475569;
    cursor: pointer;
    padding: 2px 2px 0;
  }
  .pl-site-row span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .pl-div {
    height: 1px;
    background: #e2e8f0;
  }
  .pl-item {
    border: none;
    background: #eef2ff;
    text-align: left;
    padding: 7px 10px;
    border-radius: 8px;
    font-size: 12px;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .pl-item-accent {
    color: #4338ca;
    font-weight: 600;
  }
  .pl-item:hover {
    background: #e0e7ff;
  }
  .pl-foot-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .pl-mini-btn {
    border: 1px solid #e2e8f0;
    background: #ffffff;
    color: #334155;
    font-size: 11.5px;
    font-weight: 500;
    padding: 6px 6px;
    border-radius: 8px;
    cursor: pointer;
  }
  .pl-mini-btn:hover {
    border-color: #6366f1;
    color: #4338ca;
  }

  /* Hover Original Popover */
  .pl-orig-pop {
    position: fixed;
    z-index: 2147483643;
    width: min(360px, calc(100vw - 24px));
    background: rgba(15, 23, 42, 0.94);
    backdrop-filter: blur(10px);
    color: #f8fafc;
    border: 1px solid rgba(148, 163, 184, 0.22);
    border-radius: 12px;
    box-shadow: 0 14px 36px rgba(0, 0, 0, 0.28);
    overflow: hidden;
    animation: pl-fade 0.12s ease;
  }
  @keyframes pl-fade {
    from { opacity: 0; transform: translateY(2px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .pl-orig-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    background: rgba(255, 255, 255, 0.06);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 11px;
    font-weight: 600;
    color: #94a3b8;
  }
  .pl-orig-copy {
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: transparent;
    color: #e2e8f0;
    font-size: 11px;
    padding: 1px 8px;
    border-radius: 6px;
    cursor: pointer;
  }
  .pl-orig-copy:hover {
    border-color: #818cf8;
    color: #ffffff;
  }
  .pl-orig-body {
    padding: 9px 11px;
    font-size: 13px;
    line-height: 1.55;
    max-height: 180px;
    overflow-y: auto;
    white-space: pre-wrap;
    word-break: break-word;
  }

  /* Selection Quick Translate */
  .pl-sel-pop {
    position: fixed;
    z-index: 2147483641;
  }
  .pl-sel-trigger {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid rgba(79, 70, 229, 0.25);
    background: #ffffff;
    color: #312e81;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
  }
  .pl-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
  }
  .pl-sel-card {
    width: 300px;
    background: #ffffff;
    border: 1px solid rgba(15, 23, 42, 0.12);
    border-radius: 12px;
    box-shadow: 0 14px 36px rgba(15, 23, 42, 0.2);
    overflow: hidden;
  }
  .pl-sel-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    font-size: 12px;
    font-weight: 600;
    color: #334155;
  }
  .pl-sel-engine {
    margin-left: auto;
    font-weight: 400;
    font-size: 11px;
    color: #64748b;
  }
  .pl-sel-close {
    border: none;
    background: transparent;
    cursor: pointer;
    font-size: 16px;
    color: #64748b;
    padding: 0 4px;
    margin-left: 2px;
  }
  .pl-sel-body {
    padding: 10px 12px;
    font-size: 13.5px;
    line-height: 1.6;
    color: #0f172a;
    max-height: 220px;
    overflow-y: auto;
    white-space: pre-wrap;
  }
  .pl-sel-loading {
    padding: 12px;
    font-size: 13px;
    color: #64748b;
  }
  .pl-sel-err {
    padding: 10px 12px;
    font-size: 12.5px;
    color: #dc2626;
  }
  .pl-toast {
    position: fixed;
    left: 50%;
    bottom: 24px;
    transform: translateX(-50%);
    z-index: 2147483645;
    display: flex;
    align-items: center;
    gap: 10px;
    max-width: min(460px, calc(100vw - 32px));
    padding: 10px 14px;
    border-radius: 12px;
    background: rgba(15, 23, 42, 0.94);
    color: #f8fafc;
    font-size: 12.5px;
    line-height: 1.45;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.28);
    border: 1px solid rgba(255, 255, 255, 0.12);
    backdrop-filter: blur(10px);
  }
  .pl-toast-close {
    border: none;
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
    font-size: 16px;
    line-height: 1;
    padding: 0 2px;
  }
  .pl-toast-close:hover {
    color: #ffffff;
  }
`;
