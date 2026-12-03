import { useEffect, useState } from 'preact/hooks';
import { createTranslator } from '@/core/i18n';
import type { DisplayMode, UiLang } from '@/core/types';

interface FloatingWidgetProps {
  uiLang: UiLang;
  active: boolean;
  displayMode: DisplayMode;
  showFloatingBall: boolean;
  selectionEnabled: boolean;
  universalComposeEnabled: boolean;
  toggleShortcutLabel: string;
  composeShortcutLabel: string;
  onToggleTranslate: () => void;
  onSwitchDisplayMode: (mode: DisplayMode) => void;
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

export function FloatingWidget({
  uiLang,
  active,
  displayMode,
  showFloatingBall,
  selectionEnabled,
  universalComposeEnabled,
  toggleShortcutLabel,
  composeShortcutLabel,
  onToggleTranslate,
  onSwitchDisplayMode,
  onOpenCompose,
  onOpenPdf,
  onOpenOptions,
}: FloatingWidgetProps) {
  const t = createTranslator(uiLang);
  const [expanded, setExpanded] = useState(false);
  const [sel, setSel] = useState<SelectionState | null>(null);

  useEffect(() => {
    if (!selectionEnabled) {
      setSel(null);
      return;
    }
    const onMouseUp = (e: MouseEvent) => {
      // Ignore clicks inside our own shadow host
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
        setSel((prev) => (prev ? { ...prev, loading: false, error: res?.error || '翻译失败' } : null));
      }
    } catch (err) {
      setSel((prev) => (prev ? { ...prev, loading: false, error: String((err as Error)?.message || err) } : null));
    }
  };

  return (
    <div class="pl-root">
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

      {showFloatingBall && (
        <div
          class={`pl-dock ${expanded ? 'open' : ''}`}
          onMouseEnter={() => setExpanded(true)}
          onMouseLeave={() => setExpanded(false)}
        >
          {expanded && (
            <div class="pl-menu">
              <button type="button" class="pl-item" onClick={onToggleTranslate}>
                {active ? t('fabRestore') : `${t('fabTranslate')}${toggleShortcutLabel ? ` (${toggleShortcutLabel})` : ''}`}
              </button>
              {universalComposeEnabled && (
                <button type="button" class="pl-item pl-item-accent" onClick={onOpenCompose}>
                  {`${t('fabCompose')}${composeShortcutLabel ? ` (${composeShortcutLabel})` : ''}`}
                </button>
              )}
              <button
                type="button"
                class="pl-item"
                onClick={() => onSwitchDisplayMode(displayMode === 'bilingual' ? 'replace' : 'bilingual')}
              >
                {displayMode === 'bilingual' ? t('fabModeBilingual') : t('fabModeReplace')}
              </button>
              <button type="button" class="pl-item" onClick={onOpenPdf}>
                {t('fabPdf')}
              </button>
              <button type="button" class="pl-item" onClick={onOpenOptions}>
                {t('fabSettings')}
              </button>
            </div>
          )}
          <button
            type="button"
            class={`pl-fab ${active ? 'active' : ''}`}
            title={`Paraline${toggleShortcutLabel ? ` (${toggleShortcutLabel})` : ''}`}
            onClick={onToggleTranslate}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
              <rect x="4" y="6.5" width="13" height="3.2" rx="1.6" fill="currentColor" />
              <rect x="7" y="14.3" width="13" height="3.2" rx="1.6" fill="currentColor" opacity="0.72" />
            </svg>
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
  .pl-dock {
    position: fixed;
    right: 16px;
    bottom: 84px;
    z-index: 2147483640;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 8px;
  }
  .pl-fab {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    border: 1px solid rgba(79, 70, 229, 0.22);
    background: rgba(255, 255, 255, 0.96);
    color: #4f46e5;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.15s ease, background 0.15s ease, color 0.15s ease;
  }
  .pl-fab:hover {
    transform: translateY(-1px);
  }
  .pl-fab.active {
    background: linear-gradient(135deg, #4f46e5, #06b6d4);
    color: #fff;
    border-color: transparent;
  }
  .pl-menu {
    background: rgba(255, 255, 255, 0.98);
    border: 1px solid rgba(15, 23, 42, 0.1);
    border-radius: 12px;
    padding: 6px;
    box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16);
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 176px;
  }
  .pl-item {
    border: none;
    background: transparent;
    text-align: left;
    padding: 8px 10px;
    border-radius: 8px;
    font-size: 13px;
    color: #1e293b;
    cursor: pointer;
  }
  .pl-item:hover {
    background: #eef2ff;
    color: #4338ca;
  }
  .pl-item-accent {
    color: #4f46e5;
    font-weight: 600;
  }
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
`;
