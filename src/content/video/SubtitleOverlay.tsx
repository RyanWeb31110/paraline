import { createTranslator } from '@/core/i18n';
import type { UiLang } from '@/core/types';

interface SubtitleOverlayProps {
  uiLang: UiLang;
  enabled: boolean;
  bilingual: boolean;
  fontSize: number;
  bottomOffset: number;
  origText: string;
  transText: string;
  hasTrack: boolean;
  onToggleEnabled: () => void;
  onToggleBilingual: () => void;
}

export function SubtitleOverlay({
  uiLang,
  enabled,
  bilingual,
  fontSize,
  bottomOffset,
  origText,
  transText,
  hasTrack,
  onToggleEnabled,
  onToggleBilingual,
}: SubtitleOverlayProps) {
  if (!hasTrack) return null;
  const t = createTranslator(uiLang);

  return (
    <div class="plv-wrap">
      <div class="plv-bar">
        <button type="button" class={`plv-chip ${enabled ? 'on' : ''}`} onClick={onToggleEnabled}>
          {t('videoSubChip', { state: enabled ? t('on') : t('off') })}
        </button>
        {enabled && (
          <button type="button" class="plv-chip" onClick={onToggleBilingual}>
            {bilingual ? t('videoModeBilingual') : t('videoModeTransOnly')}
          </button>
        )}
      </div>

      {enabled && (origText || transText) && (
        <div class="plv-stage" style={{ bottom: `${bottomOffset}px` }}>
          <div class="plv-box" style={{ fontSize: `${fontSize}px` }}>
            {transText && <div class="plv-trans">{transText}</div>}
            {bilingual && origText && <div class="plv-orig">{origText}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export const VIDEO_OVERLAY_CSS = `
  .plv-wrap {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    pointer-events: none;
    position: absolute;
    inset: 0;
    z-index: 60;
  }
  .plv-bar {
    position: absolute;
    top: 12px;
    right: 12px;
    display: flex;
    gap: 6px;
    pointer-events: auto;
    opacity: 0.72;
    transition: opacity 0.15s ease;
  }
  .plv-bar:hover {
    opacity: 1;
  }
  .plv-chip {
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: rgba(15, 23, 42, 0.72);
    color: #e2e8f0;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    backdrop-filter: blur(6px);
  }
  .plv-chip.on {
    background: rgba(79, 70, 229, 0.9);
    border-color: rgba(129, 140, 248, 0.7);
    color: #ffffff;
  }
  .plv-stage {
    position: absolute;
    left: 5%;
    right: 5%;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  .plv-box {
    background: rgba(8, 12, 22, 0.78);
    color: #ffffff;
    padding: 8px 16px;
    border-radius: 10px;
    text-align: center;
    line-height: 1.4;
    max-width: 86%;
    backdrop-filter: blur(4px);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
  }
  .plv-trans {
    font-weight: 600;
    color: #ffffff;
  }
  .plv-orig {
    margin-top: 3px;
    font-size: 0.76em;
    color: rgba(226, 232, 240, 0.88);
  }
`;
