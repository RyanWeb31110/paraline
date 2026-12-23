import { render } from 'preact';
import { createTranslator } from '@/core/i18n';
import type { AppSettings } from '@/core/types';
import { parseWebVtt, type RawSubtitleCue, type TimedSubtitleCue } from '@/core/videoAsr';
import { extractAudioWavFromMp4Url } from './audioExtract';
import { findTweetTextElements } from './xDom';
import { xTweetStore } from './xStore';
import { extractArticleStatusInfo } from './xUtils';

type SubSource = 'none' | 'cc' | 'ai';
type LoadPhase = '' | 'fetch' | 'decode' | 'asr';

interface VideoOverlayProps {
  uiLang: AppSettings['uiLang'];
  source: SubSource;
  enabled: boolean;
  bilingual: boolean;
  fontSize: number;
  bottomOffset: number;
  cached: boolean;
  engine: string;
  phase: LoadPhase;
  progressPct: number;
  progressStage: string;
  elapsedSec: number;
  offsetMs: number;
  error: string;
  needSetup: boolean;
  origText: string;
  transText: string;
  compact: boolean;
  onStartAi: (force?: boolean) => void;
  onCancelAi: () => void;
  onNudgeOffset: (deltaMs: number) => void;
  onResetOffset: () => void;
  onToggleEnabled: () => void;
  onToggleBilingual: () => void;
  onOpenSettings: () => void;
  onDismissError: () => void;
}

function stopEvt(e: Event) {
  e.preventDefault();
  e.stopPropagation();
}

function XVideoSubtitleView({
  uiLang,
  source,
  enabled,
  bilingual,
  fontSize,
  bottomOffset,
  cached,
  engine,
  phase,
  progressPct,
  progressStage,
  elapsedSec,
  offsetMs,
  error,
  needSetup,
  origText,
  transText,
  compact,
  onStartAi,
  onCancelAi,
  onNudgeOffset,
  onResetOffset,
  onToggleEnabled,
  onToggleBilingual,
  onOpenSettings,
  onDismissError,
}: VideoOverlayProps) {
  const t = createTranslator(uiLang);

  const loadingText =
    progressStage ||
    (phase === 'fetch'
      ? t('xVidSubLoadingFetch')
      : phase === 'decode'
        ? t('xVidSubLoadingDecode')
        : phase === 'asr'
          ? t('xVidSubLoadingAsr')
          : '');
  const safePct = Math.max(2, Math.min(100, Math.round(progressPct)));

  const effectiveFont = compact ? Math.max(13, Math.round(fontSize * 0.78)) : fontSize;
  const effectiveBottom = compact ? Math.max(46, Math.min(bottomOffset, 72)) : Math.max(56, bottomOffset);

  return (
    <div class="plxv-wrap">
      <div
        class={`plxv-bar ${source !== 'none' || phase || error ? 'active' : ''}`}
        onPointerDown={stopEvt}
        onMouseDown={stopEvt}
        onTouchStart={stopEvt}
        onClick={stopEvt}
      >
        {source === 'none' && !phase && (
          <button
            type="button"
            class="plxv-chip plxv-ai-trigger"
            title={t('xVidSubAiBtn')}
            onClick={(e) => {
              stopEvt(e);
              onStartAi();
            }}
          >
            <span class="plxv-mic" aria-hidden="true">
              🎙
            </span>
            <span>{t('xVidSubAiBtn')}</span>
          </button>
        )}

        {phase && (
          <div class="plxv-prog-card">
            <div class="plxv-prog-head">
              <span class="plxv-spin" aria-hidden="true" />
              <span class="plxv-prog-label">{loadingText}</span>
              <span class="plxv-prog-meta">
                {safePct}%{elapsedSec > 0 ? ` · ${elapsedSec}s` : ''}
              </span>
              <button
                type="button"
                class="plxv-prog-cancel"
                title={t('close')}
                onClick={(e) => {
                  stopEvt(e);
                  onCancelAi();
                }}
              >
                ×
              </button>
            </div>
            <div class="plxv-prog-track">
              <div class="plxv-prog-fill" style={{ width: `${safePct}%` }} />
            </div>
          </div>
        )}

        {source !== 'none' && !phase && (
          <>
            <button
              type="button"
              class={`plxv-chip ${enabled ? 'on' : ''}`}
              title={engine ? `${engine} · ${enabled ? t('xVidSubHide') : t('xVidSubShow')}` : ''}
              onClick={(e) => {
                stopEvt(e);
                onToggleEnabled();
              }}
            >
              <span>{source === 'cc' ? t('xVidSubCcBadge') : `🎙 ${t('xVidSubAiBtn')}`}</span>
              {cached && <span class="plxv-cache-dot">{t('xVidSubCached')}</span>}
            </button>

            {enabled && (
              <>
                <button
                  type="button"
                  class="plxv-chip"
                  onClick={(e) => {
                    stopEvt(e);
                    onToggleBilingual();
                  }}
                >
                  {bilingual ? t('videoModeBilingual') : t('videoModeTransOnly')}
                </button>
                <span class="plxv-sync-grp" title="微调字幕时间偏移（点击数值归零）">
                  <button
                    type="button"
                    class="plxv-mini-btn"
                    title="字幕提前 0.5 秒"
                    onClick={(e) => {
                      stopEvt(e);
                      onNudgeOffset(-500);
                    }}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    class="plxv-mini-val"
                    title="点击重置时间偏移为 0s"
                    onClick={(e) => {
                      stopEvt(e);
                      onResetOffset();
                    }}
                  >
                    {offsetMs === 0 ? '0s' : `${offsetMs > 0 ? '+' : ''}${(offsetMs / 1000).toFixed(1)}s`}
                  </button>
                  <button
                    type="button"
                    class="plxv-mini-btn"
                    title="字幕延后 0.5 秒"
                    onClick={(e) => {
                      stopEvt(e);
                      onNudgeOffset(500);
                    }}
                  >
                    +
                  </button>
                </span>
                {source === 'ai' && (
                  <button
                    type="button"
                    class="plxv-chip plxv-icon-btn"
                    title={t('xTweetRetranslate')}
                    onClick={(e) => {
                      stopEvt(e);
                      onStartAi(true);
                    }}
                  >
                    ↻
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>

      {error && (
        <div
          class="plxv-err"
          onPointerDown={stopEvt}
          onMouseDown={stopEvt}
          onTouchStart={stopEvt}
          onClick={stopEvt}
        >
          <span class="plxv-err-msg">{error}</span>
          {needSetup ? (
            <button
              type="button"
              class="plxv-err-btn"
              onClick={(e) => {
                stopEvt(e);
                onOpenSettings();
              }}
            >
              {t('xVidSubOpenSettings')}
            </button>
          ) : (
            <button
              type="button"
              class="plxv-err-btn"
              onClick={(e) => {
                stopEvt(e);
                onStartAi();
              }}
            >
              {t('xVidSubRetry')}
            </button>
          )}
          <button
            type="button"
            class="plxv-err-x"
            aria-label={t('close')}
            onClick={(e) => {
              stopEvt(e);
              onDismissError();
            }}
          >
            ×
          </button>
        </div>
      )}

      {(source !== 'none' || Boolean(phase)) && enabled && (origText || transText) && (
        <div class="plxv-stage" style={{ bottom: `${effectiveBottom}px` }}>
          <div class="plxv-box" style={{ fontSize: `${effectiveFont}px` }}>
            {transText && <div class="plxv-trans">{transText}</div>}
            {bilingual && origText && origText !== transText && <div class="plxv-orig">{origText}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

const X_VIDEO_SUB_CSS = `
  .plxv-wrap {
    all: initial;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif;
    position: absolute;
    inset: 0;
    pointer-events: none;
    z-index: 45;
  }
  .plxv-bar {
    position: absolute;
    top: 10px;
    right: 10px;
    display: flex;
    align-items: center;
    gap: 5px;
    pointer-events: auto;
    opacity: 0.78;
    transition: opacity 0.16s ease, transform 0.16s ease;
  }
  .plxv-bar:hover,
  .plxv-bar.active {
    opacity: 0.98;
  }
  .plxv-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(15, 23, 42, 0.74);
    color: #f1f5f9;
    border-radius: 999px;
    padding: 4px 10px;
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    backdrop-filter: blur(8px);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
    white-space: nowrap;
  }
  .plxv-chip:hover {
    background: rgba(30, 41, 59, 0.92);
    border-color: rgba(165, 180, 252, 0.65);
  }
  .plxv-ai-trigger {
    background: rgba(15, 23, 42, 0.78);
    border-color: rgba(129, 140, 248, 0.55);
  }
  .plxv-ai-trigger:hover {
    background: rgba(79, 70, 229, 0.92);
    border-color: rgba(199, 210, 254, 0.8);
    color: #ffffff;
  }
  .plxv-chip.on {
    background: rgba(79, 70, 229, 0.88);
    border-color: rgba(165, 180, 252, 0.72);
    color: #ffffff;
  }
  .plxv-sync-grp {
    display: inline-flex;
    align-items: center;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(15, 23, 42, 0.74);
    border-radius: 999px;
    padding: 1px 3px;
    backdrop-filter: blur(8px);
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);
  }
  .plxv-mini-btn,
  .plxv-mini-val {
    border: none;
    background: transparent;
    color: #e2e8f0;
    font-size: 11px;
    font-weight: 600;
    line-height: 1.2;
    padding: 3px 5px;
    cursor: pointer;
    font-variant-numeric: tabular-nums;
  }
  .plxv-mini-btn:hover,
  .plxv-mini-val:hover {
    color: #a5b4fc;
  }
  .plxv-icon-btn {
    padding: 4px 8px;
  }
  .plxv-prog-card {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 210px;
    max-width: 310px;
    padding: 6px 10px 7px;
    border-radius: 12px;
    border: 1px solid rgba(129, 140, 248, 0.55);
    background: rgba(15, 23, 42, 0.88);
    color: #f1f5f9;
    backdrop-filter: blur(10px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36);
  }
  .plxv-prog-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1.25;
  }
  .plxv-prog-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .plxv-prog-meta {
    font-size: 10.5px;
    font-weight: 600;
    color: #c7d2fe;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .plxv-prog-cancel {
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 15px;
    line-height: 1;
    padding: 0 2px;
    cursor: pointer;
  }
  .plxv-prog-cancel:hover {
    color: #ffffff;
  }
  .plxv-prog-track {
    width: 100%;
    height: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.16);
    overflow: hidden;
  }
  .plxv-prog-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #22d3ee);
    transition: width 0.28s ease;
  }
  .plxv-mic {
    font-size: 11px;
    line-height: 1;
  }
  .plxv-cache-dot {
    font-size: 10px;
    padding: 0 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.18);
    color: #fef08a;
  }
  .plxv-spin {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.28);
    border-top-color: #a5b4fc;
    animation: plxv-rot 0.8s linear infinite;
  }
  @keyframes plxv-rot {
    to { transform: rotate(360deg); }
  }
  .plxv-err {
    position: absolute;
    top: 42px;
    right: 10px;
    max-width: min(320px, calc(100% - 20px));
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.92);
    border: 1px solid rgba(248, 113, 113, 0.55);
    color: #fecaca;
    font-size: 11.5px;
    line-height: 1.35;
    pointer-events: auto;
    backdrop-filter: blur(8px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.36);
  }
  .plxv-err-msg {
    flex: 1;
    min-width: 0;
  }
  .plxv-err-btn {
    border: 1px solid rgba(165, 180, 252, 0.5);
    background: rgba(79, 70, 229, 0.85);
    color: #ffffff;
    border-radius: 999px;
    padding: 2px 8px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }
  .plxv-err-x {
    border: none;
    background: transparent;
    color: #94a3b8;
    font-size: 15px;
    line-height: 1;
    padding: 0 2px;
    cursor: pointer;
  }
  .plxv-err-x:hover {
    color: #ffffff;
  }
  .plxv-stage {
    position: absolute;
    left: 4%;
    right: 4%;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  .plxv-box {
    background: rgba(8, 12, 22, 0.8);
    color: #ffffff;
    padding: 6px 13px;
    border-radius: 9px;
    text-align: center;
    line-height: 1.38;
    max-width: 92%;
    backdrop-filter: blur(4px);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.38);
  }
  .plxv-trans {
    font-weight: 600;
    color: #ffffff;
    text-shadow: 0 1px 2px rgba(0, 0, 0, 0.5);
  }
  .plxv-orig {
    margin-top: 2px;
    font-size: 0.78em;
    color: rgba(226, 232, 240, 0.9);
  }
`;

interface VideoSlot {
  video: HTMLVideoElement;
  container: HTMLElement;
  host: HTMLElement;
  mount: HTMLElement;
  statusId: string;
  source: SubSource;
  enabled: boolean;
  bilingual: boolean;
  cached: boolean;
  engine: string;
  phase: LoadPhase;
  progressPct: number;
  progressStage: string;
  startedAtMs: number;
  elapsedSec: number;
  offsetMs: number;
  tickTimer: number | null;
  asrPort: chrome.runtime.Port | null;
  error: string;
  needSetup: boolean;
  cues: TimedSubtitleCue[];
  rawCcCues: RawSubtitleCue[];
  ccTranslations: Map<number, string>;
  ccInflight: Set<number>;
  origText: string;
  transText: string;
  checkedCacheIds: Set<string>;
  abortController: AbortController | null;
  cleanup: () => void;
}

function findVideoContainer(video: HTMLVideoElement): HTMLElement | null {
  const vr = video.getBoundingClientRect();
  let cur: HTMLElement | null = video.parentElement;
  let fallback: HTMLElement | null = video.parentElement;
  for (let i = 0; cur && i < 4; i++, cur = cur.parentElement) {
    if (cur.tagName === 'ARTICLE' || cur.tagName === 'BODY') break;
    const cs = getComputedStyle(cur);
    const cr = cur.getBoundingClientRect();
    const similarSize =
      vr.width < 20 ||
      (cr.width <= vr.width + 48 && cr.height <= vr.height + 64);
    if (!similarSize) break;
    fallback = cur;
    if (cs.position !== 'static') return cur;
  }
  if (fallback && getComputedStyle(fallback).position === 'static') {
    fallback.style.position = 'relative';
  }
  return fallback;
}

const IGNORE_ASSET_SEG = new Set([
  'ext_tw_video',
  'ext_tw_video_thumb',
  'amplify_video',
  'amplify_video_thumb',
  'tweet_video',
  'tweet_video_thumb',
  'subtitles',
  'media',
  'pu',
  'vid',
  'img',
  'pl',
]);

function extractAssetTokens(raw: string): string[] {
  if (!raw) return [];
  return raw
    .split(/[/?&#=.]+/)
    .filter(
      (seg) =>
        seg.length >= 8 &&
        !IGNORE_ASSET_SEG.has(seg.toLowerCase()) &&
        !/^https?$/i.test(seg) &&
        !/twimg|twitter|x\.com/i.test(seg),
    );
}

function collectAncestorArticles(el: HTMLElement): HTMLElement[] {
  const arts: HTMLElement[] = [];
  let cur: HTMLElement | null = el.closest<HTMLElement>('article');
  while (cur) {
    arts.push(cur);
    cur = cur.parentElement?.closest<HTMLElement>('article') || null;
  }
  return arts;
}

function collectAllStatusIdsInArticle(article: HTMLElement): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (id?: string) => {
    if (id && /^\d{6,}$/.test(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  };
  const own = extractArticleStatusInfo(article);
  if (own?.id) add(own.id);
  article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    const m = href.match(/^\/[^/]+\/status\/(\d{6,})(?:\/|$|\?)/);
    if (m) add(m[1]);
  });
  return out;
}

function isVideoOnlyHlsUrl(url: string): boolean {
  return /\/(?:avc1|vp9|hev1|hvc1|av01)\//i.test(url) || /\/pl\/\d{2,4}x\d{2,4}\//i.test(url);
}

function isAudioOnlyHlsUrl(url: string): boolean {
  return /\/(?:mp4a|aac|audio)\//i.test(url);
}

function pickBestHlsUrl(urls: string[]): string {
  const usable = urls.filter((u) => /\.m3u8(?:\?|#|$)/i.test(u) && !isVideoOnlyHlsUrl(u));
  if (usable.length === 0) return '';
  // 1. Prefer dedicated audio-only HLS playlist (tiny & 100% guaranteed audio track)
  const audioOnly = usable.filter(isAudioOnlyHlsUrl);
  if (audioOnly.length > 0) return audioOnly[audioOnly.length - 1];
  // 2. Otherwise prefer master playlist (shortest URL)
  return [...usable].sort((a, b) => a.length - b.length)[0];
}
function collectVideoCandidatesFromRecord(rec: ReturnType<typeof xTweetStore.get>): string[] {
  if (!rec?.media?.length) return [];
  const out: string[] = [];
  const add = (u?: string) => {
    if (u && !out.includes(u)) out.push(u);
  };
  for (const m of rec.media) {
    if (m.type !== 'video') continue;
    add(m.audioUrl);
    add(m.bestUrl);
    add(m.hlsUrl);
  }
  return out;
}

function resolveVideoMediaAndStatus(video: HTMLVideoElement): { statusId: string; mediaUrls: string[] } {
  const articles = collectAncestorArticles(video);
  const isInsideNestedQuote = articles.length > 1;
  const thumbUrls: string[] = [];
  if (video.poster) thumbUrls.push(video.poster);
  const playerBox = video.parentElement?.parentElement || video.parentElement;
  if (playerBox) {
    playerBox.querySelectorAll<HTMLImageElement>('img[src*="twimg.com"]').forEach((img) => {
      if (img.src && !thumbUrls.includes(img.src)) thumbUrls.push(img.src);
    });
  }
  const posterTokens = thumbUrls.flatMap(extractAssetTokens);

  const mediaUrls: string[] = [];
  const pushUrl = (u?: string) => {
    if (u && !isVideoOnlyHlsUrl(u) && !mediaUrls.includes(u)) mediaUrls.push(u);
  };

  // 1. Gather candidate status IDs (prioritizing inner quote article, then outer article's quotedTweetId & all status links, then page URL)
  const candidateIds: string[] = [];
  const pushId = (id?: string) => {
    if (id && /^\d{6,}$/.test(id) && !candidateIds.includes(id)) candidateIds.push(id);
  };

  for (const art of articles) {
    for (const id of collectAllStatusIdsInArticle(art)) pushId(id);
  }
  for (const id of [...candidateIds]) {
    const rec = xTweetStore.get(id);
    if (rec?.quotedTweetId) {
      if (isInsideNestedQuote) {
        const idx = candidateIds.indexOf(rec.quotedTweetId);
        if (idx > 0) candidateIds.splice(idx, 1);
        if (!candidateIds.includes(rec.quotedTweetId)) candidateIds.unshift(rec.quotedTweetId);
      } else {
        pushId(rec.quotedTweetId);
      }
    }
  }
  const pathMatch = location.pathname.match(/\/status\/(\d{6,})/);
  if (pathMatch) pushId(pathMatch[1]);

  let resolvedStatusId = '';

  // Strict poster-matched pass on candidateIds
  for (const id of candidateIds) {
    const rec = xTweetStore.get(id);
    const urls = collectVideoCandidatesFromRecord(rec);
    if (urls.length === 0) continue;
    if (posterTokens.length > 0 && candidateIds.length > 1) {
      const mediaText = (rec?.media || []).map((m) => `${m.url} ${m.bestUrl} ${m.hlsUrl || ''}`).join(' ');
      if (!posterTokens.some((tok) => mediaText.includes(tok))) continue;
    }
    if (!resolvedStatusId) resolvedStatusId = id;
    for (const u of urls) pushUrl(u);
  }

  // Fallback pass on candidateIds without strict poster check
  if (mediaUrls.length === 0) {
    for (const id of candidateIds) {
      const urls = collectVideoCandidatesFromRecord(xTweetStore.get(id));
      if (urls.length > 0) {
        if (!resolvedStatusId) resolvedStatusId = id;
        for (const u of urls) pushUrl(u);
      }
    }
  }

  // 2. Match poster/thumbnail asset tokens against ALL tweets in xTweetStore
  if (posterTokens.length > 0) {
    for (const rec of xTweetStore.getAll()) {
      const urls = collectVideoCandidatesFromRecord(rec);
      if (urls.length === 0) continue;
      const hay = (rec.media || []).map((m) => `${m.url} ${m.bestUrl} ${m.audioUrl || ''} ${m.hlsUrl || ''}`).join(' ');
      if (posterTokens.some((tok) => hay.includes(tok))) {
        if (!resolvedStatusId) resolvedStatusId = rec.id;
        for (const u of urls) pushUrl(u);
      }
    }
  }

  // 3. Direct <video src> or <source src>
  const directSrc = video.currentSrc || video.src || '';
  if (/^https?:\/\/.*\.(?:mp4|m3u8)(?:\?|#|$)/i.test(directSrc)) pushUrl(directSrc);
  const sourceEl = video.querySelector<HTMLSourceElement>('source[src*=".mp4"], source[src*=".m3u8"]');
  if (sourceEl?.src) pushUrl(sourceEl.src);

  // 4. Passively observed video.twimg.com URLs (main.ts + PerformanceResourceTiming)
  const mediaPool: string[] = [];
  const seenMedia = new Set<string>();
  const addMediaUrl = (u: string) => {
    if (u && !seenMedia.has(u)) {
      seenMedia.add(u);
      mediaPool.push(u);
    }
  };
  for (const u of xTweetStore.getObservedMediaUrls()) addMediaUrl(u);
  try {
    for (const entry of performance.getEntriesByType('resource')) {
      const name = entry.name || '';
      if (/video\.twimg\.com/i.test(name) && /\.(?:mp4|m3u8)(?:\?|#|$)/i.test(name)) {
        addMediaUrl(name);
      }
    }
  } catch {}

  if (posterTokens.length > 0 && mediaPool.length > 0) {
    const matchedMp4s: string[] = [];
    const matchedHls: string[] = [];
    for (const u of mediaPool) {
      if (!posterTokens.some((tok) => u.includes(tok))) continue;
      if (/\.mp4(?:\?|#|$)/i.test(u)) matchedMp4s.push(u);
      else if (/\.m3u8(?:\?|#|$)/i.test(u)) matchedHls.push(u);
    }
    if (matchedMp4s.length > 0) pushUrl(matchedMp4s[matchedMp4s.length - 1]);
    const bestMatchedHls = pickBestHlsUrl(matchedHls);
    if (bestMatchedHls) pushUrl(bestMatchedHls);
  }

  // 5. Last resort: if this exact video is actively playing (or already played), append most recent non-video-only stream
  if ((!video.paused || video.currentTime > 0) && mediaPool.length > 0) {
    for (let i = mediaPool.length - 1; i >= 0; i--) {
      if (/\.mp4(?:\?|#|$)/i.test(mediaPool[i])) {
        pushUrl(mediaPool[i]);
        break;
      }
    }
    const bestHls = pickBestHlsUrl(mediaPool);
    if (bestHls) pushUrl(bestHls);
  }

  return { statusId: resolvedStatusId || candidateIds[0] || '', mediaUrls };
}

function resolveStatusIdForVideo(video: HTMLVideoElement): string {
  return resolveVideoMediaAndStatus(video).statusId;
}

function resolveTweetContext(video: HTMLVideoElement, statusId: string): string {
  if (statusId) {
    const rec = xTweetStore.get(statusId);
    if (rec?.fullText) return rec.fullText.slice(0, 600);
  }
  const article = video.closest<HTMLElement>('article');
  if (article) {
    const textEl = findTweetTextElements(article)[0];
    if (textEl?.innerText) return textEl.innerText.trim().slice(0, 600);
  }
  return '';
}

function isGifOnlyVideo(video: HTMLVideoElement, statusId: string): boolean {
  const src = video.currentSrc || video.src || '';
  if (/tweet_video\//i.test(src)) return true;
  const poster = video.poster || '';
  if (/tweet_video_thumb\//i.test(poster)) return true;
  if (statusId) {
    const rec = xTweetStore.get(statusId);
    if (rec && rec.media.length > 0) {
      const hasRealVideo = rec.media.some((m) => m.type === 'video');
      const hasGif = rec.media.some((m) => m.type === 'animated_gif');
      if (hasGif && !hasRealVideo) return true;
    }
  }
  return false;
}

function extractCueTextFromTextTrack(track: TextTrack): RawSubtitleCue[] {
  const list = track.cues;
  if (!list || list.length === 0) return [];
  const out: RawSubtitleCue[] = [];
  for (let i = 0; i < list.length; i++) {
    const c = list[i] as VTTCue;
    const text = String(c.text || '')
      .replace(/<\/?[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const startMs = Math.max(0, Math.round(c.startTime * 1000));
    const endMs = Math.max(startMs + 400, Math.round(c.endTime * 1000));
    const prev = out[out.length - 1];
    if (prev && prev.text === text && startMs <= prev.endMs + 300) {
      prev.endMs = Math.max(prev.endMs, endMs);
      continue;
    }
    out.push({ startMs, endMs, text });
  }
  return out;
}

function findCueAtTime<T extends { startMs: number; endMs: number }>(cues: T[], ms: number): { cue: T; idx: number } | null {
  for (let i = 0; i < cues.length; i++) {
    if (ms >= cues[i].startMs && ms <= cues[i].endMs) {
      return { cue: cues[i], idx: i };
    }
  }
  return null;
}

export class XVideoSubtitles {
  private settings: AppSettings;
  private slots = new Map<HTMLVideoElement, VideoSlot>();
  private mo: MutationObserver | null = null;
  private scanTimer: number | null = null;
  private unsubStore: (() => void) | null = null;
  private port: chrome.runtime.Port | null = null;
  private reqSeq = 0;
  private ccReqTargets = new Map<number, { slot: VideoSlot; cueIndexOffset: number }>();
  private capturedVtts: Array<{ url: string; cues: RawSubtitleCue[]; ts: number }> = [];
  private onVttBound: (e: Event) => void;
  private onFullscreenBound: () => void;

  constructor(settings: AppSettings) {
    this.settings = settings;
    this.onVttBound = (e: Event) => this.handleInterceptedVtt(e);
    this.onFullscreenBound = () => this.handleFullscreenChange();
  }

  start() {
    document.addEventListener('paraline:x-vtt', this.onVttBound);
    document.addEventListener('fullscreenchange', this.onFullscreenBound);
    document.dispatchEvent(new CustomEvent('paraline:x-vtt-pull'));

    this.unsubStore = xTweetStore.subscribe(() => {
      this.scheduleScan();
    });

    this.mo = new MutationObserver(() => this.scheduleScan());
    this.mo.observe(document.body, { childList: true, subtree: true });
    this.scan();
  }

  updateSettings(next: AppSettings) {
    const targetChanged = next.targetLang !== this.settings.targetLang;
    this.settings = next;

    if (!next.xComposer.xVideoSubtitles) {
      this.destroyAll();
      return;
    }

    for (const slot of this.slots.values()) {
      slot.bilingual = next.video.bilingual;
      if (targetChanged && slot.source === 'cc') {
        slot.ccTranslations.clear();
        slot.ccInflight.clear();
        this.translateCcWindow(slot, slot.video.currentTime * 1000);
      } else if (targetChanged && slot.source === 'ai') {
        slot.source = 'none';
        slot.cues = [];
        slot.checkedCacheIds.clear();
        void this.checkCacheForSlot(slot);
      }
      this.syncSlotTime(slot);
      this.renderSlot(slot);
    }
    this.scheduleScan();
  }

  private destroyAll() {
    for (const [video, slot] of this.slots.entries()) {
      slot.cleanup();
      this.slots.delete(video);
    }
  }

  private scheduleScan() {
    if (this.scanTimer) return;
    this.scanTimer = window.setTimeout(() => {
      this.scanTimer = null;
      this.scan();
    }, 350);
  }

  private handleFullscreenChange() {
    for (const slot of this.slots.values()) {
      const fs = document.fullscreenElement;
      if (fs && fs.contains(slot.video)) {
        slot.host.style.zIndex = '2147483640';
      } else {
        slot.host.style.zIndex = '45';
      }
      this.renderSlot(slot);
    }
  }

  private handleInterceptedVtt(e: Event) {
    try {
      const detail = JSON.parse((e as CustomEvent<string>).detail) as { url?: string; vtt?: string };
      if (!detail?.vtt) return;
      const cues = parseWebVtt(detail.vtt);
      if (cues.length === 0) return;
      const url = String(detail.url || '');
      this.capturedVtts.push({ url, cues, ts: Date.now() });
      if (this.capturedVtts.length > 30) this.capturedVtts.shift();

      // Try binding to any video sharing a media/video asset ID with the VTT URL, or currently playing
      const IGNORE_SEG = new Set(['ext_tw_video', 'ext_tw_video_thumb', 'amplify_video', 'amplify_video_thumb', 'tweet_video_thumb', 'subtitles']);
      const tokensOf = (raw: string): string[] =>
        raw
          .split(/[/?&#=.]+/)
          .filter((seg) => seg.length >= 8 && !IGNORE_SEG.has(seg.toLowerCase()) && !/^https?$/i.test(seg) && !/twimg|twitter|x\.com/i.test(seg));

      const targetSlot =
        [...this.slots.values()].find((s) => {
          if (s.source !== 'none') return false;
          const urls = [s.video.poster || '', s.video.currentSrc || ''];
          if (s.statusId) {
            const rec = xTweetStore.get(s.statusId);
            for (const m of rec?.media || []) {
              if (m.url) urls.push(m.url);
              if (m.bestUrl) urls.push(m.bestUrl);
            }
          }
          const tokens = urls.flatMap(tokensOf);
          return tokens.some((tok) => url.includes(tok));
        }) || [...this.slots.values()].find((s) => !s.video.paused && s.source === 'none');

      if (targetSlot) {
        this.attachCcCues(targetSlot, cues);
      }
    } catch {}
  }

  private scan() {
    if (!this.settings.xComposer.xVideoSubtitles) {
      this.destroyAll();
      return;
    }

    // Prune disconnected videos
    for (const [video, slot] of this.slots.entries()) {
      if (!video.isConnected || !slot.host.isConnected) {
        slot.cleanup();
        this.slots.delete(video);
      }
    }

    const videos = document.querySelectorAll<HTMLVideoElement>('video');
    for (const video of videos) {
      if (video.closest('[data-paraline-ignore]')) continue;
      const existing = this.slots.get(video);
      if (existing) {
        const sid = resolveStatusIdForVideo(video);
        if (sid && sid !== existing.statusId) {
          existing.statusId = sid;
          void this.checkCacheForSlot(existing);
        }
        this.inspectNativeTracks(existing);
        continue;
      }

      const rect = video.getBoundingClientRect();
      const inFs = Boolean(document.fullscreenElement && document.fullscreenElement.contains(video));
      if (!inFs && (rect.width < 160 || rect.height < 100)) continue;

      const statusId = resolveStatusIdForVideo(video);
      if (isGifOnlyVideo(video, statusId)) continue;

      this.mountSlot(video, statusId);
    }
  }

  private mountSlot(video: HTMLVideoElement, statusId: string) {
    const container = findVideoContainer(video);
    if (!container) return;

    const host = document.createElement('div');
    host.className = 'plx-vid-host';
    host.setAttribute('data-paraline-ignore', '1');
    host.style.cssText =
      'position:absolute;inset:0;pointer-events:none;z-index:45;overflow:visible;';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = X_VIDEO_SUB_CSS;
    const mount = document.createElement('div');
    shadow.append(style, mount);
    container.appendChild(host);

    const onTimeUpdate = () => this.syncSlotTime(slot);
    const onLoadedMeta = () => this.inspectNativeTracks(slot);
    const onAddTrack = () => this.inspectNativeTracks(slot);

    const slot: VideoSlot = {
      video,
      container,
      host,
      mount,
      statusId,
      source: 'none',
      enabled: true,
      bilingual: this.settings.video.bilingual,
      cached: false,
      engine: '',
      phase: '',
      progressPct: 0,
      progressStage: '',
      startedAtMs: 0,
      elapsedSec: 0,
      offsetMs: 0,
      tickTimer: null,
      asrPort: null,
      error: '',
      needSetup: false,
      cues: [],
      rawCcCues: [],
      ccTranslations: new Map(),
      ccInflight: new Set(),
      origText: '',
      transText: '',
      checkedCacheIds: new Set(),
      abortController: null,
      cleanup: () => {
        slot.abortController?.abort();
        if (slot.tickTimer) {
          clearInterval(slot.tickTimer);
          slot.tickTimer = null;
        }
        try {
          slot.asrPort?.disconnect();
        } catch {}
        slot.asrPort = null;
        video.removeEventListener('timeupdate', onTimeUpdate);
        video.removeEventListener('seeked', onTimeUpdate);
        video.removeEventListener('play', onTimeUpdate);
        video.removeEventListener('loadedmetadata', onLoadedMeta);
        try {
          video.textTracks?.removeEventListener('addtrack', onAddTrack);
        } catch {}
        render(null, mount);
        host.remove();
      },
    };

    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('seeked', onTimeUpdate);
    video.addEventListener('play', onTimeUpdate);
    video.addEventListener('loadedmetadata', onLoadedMeta);
    try {
      video.textTracks?.addEventListener('addtrack', onAddTrack);
    } catch {}

    this.slots.set(video, slot);
    this.inspectNativeTracks(slot);
    void this.checkCacheForSlot(slot);
    this.renderSlot(slot);
  }

  private async checkCacheForSlot(slot: VideoSlot) {
    if (!slot.statusId || !this.settings.cacheEnabled || slot.source !== 'none') return;
    const checkKey = `${slot.statusId}:${this.settings.targetLang}`;
    if (slot.checkedCacheIds.has(checkKey)) return;
    slot.checkedCacheIds.add(checkKey);
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'lookupXVideoSubs',
        statusId: slot.statusId,
        targetLang: this.settings.targetLang,
      })) as { ok?: boolean; hit?: boolean; cues?: TimedSubtitleCue[]; engine?: string } | undefined;

      if (!slot.host.isConnected || slot.source !== 'none') return;
      if (res?.ok && res.hit && Array.isArray(res.cues) && res.cues.length > 0) {
        slot.cues = res.cues;
        slot.source = 'ai';
        slot.cached = true;
        slot.engine = res.engine || 'AI';
        slot.enabled = true;
        this.syncSlotTime(slot);
        this.renderSlot(slot);
      }
    } catch {}
  }

  private inspectNativeTracks(slot: VideoSlot) {
    if (slot.source === 'ai') return;
    const tracks = slot.video.textTracks;
    if (!tracks || tracks.length === 0) return;

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (track.kind !== 'captions' && track.kind !== 'subtitles') continue;
      if (track.mode === 'disabled') {
        try {
          track.mode = 'hidden';
        } catch {}
      }
      const cues = extractCueTextFromTextTrack(track);
      if (cues.length > 0 && cues.length > slot.rawCcCues.length) {
        if (slot.enabled && track.mode === 'showing') {
          try {
            track.mode = 'hidden';
          } catch {}
        }
        this.attachCcCues(slot, cues);
        return;
      }
    }
  }

  private attachCcCues(slot: VideoSlot, rawCues: RawSubtitleCue[]) {
    slot.rawCcCues = rawCues;
    slot.source = 'cc';
    slot.enabled = true;
    slot.error = '';
    this.translateCcWindow(slot, slot.video.currentTime * 1000);
    this.syncSlotTime(slot);
    this.renderSlot(slot);
  }

  private getBatchPort(): chrome.runtime.Port {
    if (this.port) return this.port;
    this.port = chrome.runtime.connect({ name: 'paraline-batch' });
    this.port.onMessage.addListener((m) => {
      const target = this.ccReqTargets.get(m.req);
      if (!target) return;
      const { slot } = target;
      if (!slot.host.isConnected) return;
      if (m.type === 'item' || m.type === 'partial') {
        const idx = Number(m.id);
        if (typeof m.text === 'string' && m.text.trim()) {
          slot.ccTranslations.set(idx, m.text.trim());
          if (m.type === 'item') slot.ccInflight.delete(idx);
          if (m.engine) slot.engine = String(m.engine);
          this.syncSlotTime(slot);
        }
      } else if (m.type === 'done') {
        this.ccReqTargets.delete(m.req);
      }
    });
    this.port.onDisconnect.addListener(() => {
      this.port = null;
      this.ccReqTargets.clear();
    });
    return this.port;
  }

  private translateCcWindow(slot: VideoSlot, currentMs: number) {
    if (slot.source !== 'cc' || slot.rawCcCues.length === 0) return;

    let startIdx = slot.rawCcCues.findIndex((c) => c.endMs >= currentMs);
    if (startIdx < 0) startIdx = 0;

    const batch: Array<{ id: number; text: string }> = [];
    for (let i = startIdx; i < Math.min(slot.rawCcCues.length, startIdx + 20); i++) {
      if (slot.ccTranslations.has(i) || slot.ccInflight.has(i)) continue;
      slot.ccInflight.add(i);
      batch.push({ id: i, text: slot.rawCcCues[i].text });
    }
    if (batch.length === 0) return;

    const req = ++this.reqSeq;
    this.ccReqTargets.set(req, { slot, cueIndexOffset: startIdx });
    try {
      this.getBatchPort().postMessage({
        type: 'batch',
        req,
        domain: 'subtitle',
        targetLang: this.settings.targetLang,
        items: batch,
      });
    } catch {
      this.port = null;
      this.ccReqTargets.delete(req);
      for (const b of batch) slot.ccInflight.delete(b.id);
    }
  }

  private stopAiJob(slot: VideoSlot) {
    slot.abortController?.abort();
    slot.abortController = null;
    if (slot.tickTimer) {
      clearInterval(slot.tickTimer);
      slot.tickTimer = null;
    }
    try {
      slot.asrPort?.postMessage({ type: 'cancel' });
      slot.asrPort?.disconnect();
    } catch {}
    slot.asrPort = null;
    slot.phase = '';
    slot.progressPct = 0;
    slot.progressStage = '';
    slot.elapsedSec = 0;
    this.renderSlot(slot);
  }

  private async startAiTranscription(slot: VideoSlot, force = false) {
    if (slot.phase) return;
    const t = createTranslator(this.settings.uiLang);

    const resolved = resolveVideoMediaAndStatus(slot.video);
    const statusId = resolved.statusId || slot.statusId;
    slot.statusId = statusId;

    const mediaUrls = resolved.mediaUrls;
    if (mediaUrls.length === 0) {
      slot.error = '暂未捕获到视频音轨地址，请先播放一下视频或刷新页面重试';
      slot.needSetup = false;
      this.renderSlot(slot);
      return;
    }

    this.stopAiJob(slot);
    if (force) {
      slot.source = 'none';
      slot.cues = [];
      slot.cached = false;
      slot.offsetMs = 0;
    }
    const ac = new AbortController();
    slot.abortController = ac;
    slot.error = '';
    slot.needSetup = false;
    slot.phase = 'fetch';
    slot.progressPct = 4;
    slot.progressStage = t('xVidSubLoadingFetch');
    slot.startedAtMs = Date.now();
    slot.elapsedSec = 0;

    // 1s ticker keeps elapsed time live and smoothly nudges waiting phases so the bar never feels frozen
    slot.tickTimer = window.setInterval(() => {
      if (!slot.phase || !slot.host.isConnected) {
        if (slot.tickTimer) {
          clearInterval(slot.tickTimer);
          slot.tickTimer = null;
        }
        return;
      }
      slot.elapsedSec = Math.max(0, Math.floor((Date.now() - slot.startedAtMs) / 1000));
      if (slot.phase === 'asr' && slot.progressPct < 88) {
        const step = slot.progressPct < 55 ? 2 : slot.progressPct < 75 ? 1 : 0.4;
        slot.progressPct = Math.min(88, slot.progressPct + step);
      } else if (slot.phase === 'decode' && slot.progressPct < 29) {
        slot.progressPct = Math.min(29, slot.progressPct + 2);
      }
      this.renderSlot(slot);
    }, 1000);

    this.renderSlot(slot);

    try {
      let extracted: Awaited<ReturnType<typeof extractAudioWavFromMp4Url>> | null = null;
      let lastExtractErr: unknown = null;
      for (const candidateUrl of mediaUrls) {
        if (ac.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        try {
          extracted = await extractAudioWavFromMp4Url(candidateUrl, {
            signal: ac.signal,
            onStage: (stage, pct) => {
              slot.phase = stage;
              if (stage === 'fetch') {
                slot.progressPct =
                  typeof pct === 'number' ? Math.max(4, Math.min(18, Math.round(4 + pct * 0.14))) : 10;
                slot.progressStage =
                  typeof pct === 'number' && pct > 0
                    ? `${t('xVidSubLoadingFetch')} ${pct}%`
                    : t('xVidSubLoadingFetch');
              } else {
                slot.progressPct = 22;
                slot.progressStage = t('xVidSubLoadingDecode');
              }
              this.renderSlot(slot);
            },
          });
          break;
        } catch (e) {
          if (ac.signal.aborted) throw e;
          lastExtractErr = e;
        }
      }
      if (!extracted) throw lastExtractErr || new Error('音轨提取失败');
      if (ac.signal.aborted || !slot.host.isConnected) return;

      const sizeMb = (extracted.bytes / (1024 * 1024)).toFixed(1);
      slot.phase = 'asr';
      slot.progressPct = 32;
      slot.progressStage = `${t('xVidSubLoadingAsr')} (${Math.round(extracted.durationSec)}s · ${sizeMb}MB)`;
      this.renderSlot(slot);

      const context = resolveTweetContext(slot.video, statusId);
      const asrPort = chrome.runtime.connect({ name: 'paraline-xvid-asr' });
      slot.asrPort = asrPort;

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          if (slot.asrPort === asrPort) slot.asrPort = null;
          try {
            asrPort.disconnect();
          } catch {}
          resolve();
        };

        ac.signal.addEventListener('abort', finish, { once: true });

        asrPort.onMessage.addListener((m) => {
          if (ac.signal.aborted || !slot.host.isConnected) {
            finish();
            return;
          }
          if (m.type === 'progress') {
            if (typeof m.pct === 'number' && m.pct > slot.progressPct) {
              slot.progressPct = Math.min(98, m.pct);
            }
            if (typeof m.stage === 'string' && m.stage) {
              slot.progressStage = m.stage;
            }
            if (Array.isArray(m.cues) && m.cues.length > 0) {
              slot.cues = m.cues as TimedSubtitleCue[];
              this.syncSlotTime(slot);
            }
            this.renderSlot(slot);
            return;
          }
          if (m.type === 'done') {
            if (slot.tickTimer) {
              clearInterval(slot.tickTimer);
              slot.tickTimer = null;
            }
            slot.phase = '';
            slot.progressPct = 100;
            slot.progressStage = '';
            if (Array.isArray(m.cues) && m.cues.length > 0) {
              slot.cues = m.cues as TimedSubtitleCue[];
              slot.source = 'ai';
              slot.engine = String(m.engine || 'AI');
              slot.cached = Boolean(m.cached);
              slot.enabled = true;
              slot.error = '';
              slot.needSetup = false;
              this.syncSlotTime(slot);
            } else {
              slot.error = t('xVidSubNoAudio');
            }
            this.renderSlot(slot);
            finish();
            return;
          }
          if (m.type === 'error') {
            if (slot.tickTimer) {
              clearInterval(slot.tickTimer);
              slot.tickTimer = null;
            }
            slot.phase = '';
            slot.progressPct = 0;
            slot.progressStage = '';
            slot.error = m.noSpeech ? t('xVidSubNoAudio') : String(m.error || t('toastGenFailed'));
            slot.needSetup = Boolean(m.needSetup);
            this.renderSlot(slot);
            finish();
          }
        });

        asrPort.onDisconnect.addListener(() => {
          if (!settled && !ac.signal.aborted && slot.phase) {
            if (slot.tickTimer) {
              clearInterval(slot.tickTimer);
              slot.tickTimer = null;
            }
            slot.phase = '';
            slot.progressPct = 0;
            slot.progressStage = '';
            slot.error = t('toastDisconnected');
            this.renderSlot(slot);
          }
          finish();
        });

        try {
          asrPort.postMessage({
            type: 'start',
            statusId,
            wavBase64: extracted.base64,
            chunks: extracted.chunks,
            durationSec: extracted.durationSec,
            context,
            targetLang: this.settings.targetLang,
            force,
          });
        } catch (err) {
          slot.phase = '';
          const msg = String((err as Error)?.message || err);
          slot.error = /context invalidated/i.test(msg) ? t('toastContextInvalidated') : msg;
          this.renderSlot(slot);
          finish();
        }
      });
    } catch (err) {
      if (slot.tickTimer) {
        clearInterval(slot.tickTimer);
        slot.tickTimer = null;
      }
      if (ac.signal.aborted || !slot.host.isConnected) return;
      slot.phase = '';
      slot.progressPct = 0;
      slot.progressStage = '';
      const msg = String((err as Error)?.message || err);
      slot.error =
        msg === 'NO_AUDIO'
          ? t('xVidSubNoAudio')
          : /context invalidated/i.test(msg)
            ? t('toastContextInvalidated')
            : msg.slice(0, 140);
      slot.needSetup = false;
      this.renderSlot(slot);
    }
  }

  private syncSlotTime(slot: VideoSlot) {
    const ms = Math.max(0, Math.round((slot.video.currentTime || 0) * 1000) - slot.offsetMs);
    let nextOrig = '';
    let nextTrans = '';

    if (slot.source === 'ai' || (slot.phase === 'asr' && slot.cues.length > 0)) {
      const found = findCueAtTime(slot.cues, ms);
      if (found) {
        nextOrig = found.cue.orig;
        nextTrans = found.cue.trans;
      }
    } else if (slot.source === 'cc') {
      const found = findCueAtTime(slot.rawCcCues, ms);
      if (found) {
        nextOrig = found.cue.text;
        nextTrans = slot.ccTranslations.get(found.idx) || '';
      }
      this.translateCcWindow(slot, ms);
    }

    if (nextOrig !== slot.origText || nextTrans !== slot.transText) {
      slot.origText = nextOrig;
      slot.transText = nextTrans;
      this.renderSlot(slot);
    }
  }

  private renderSlot(slot: VideoSlot) {
    if (!slot.host.isConnected) return;
    const vr = slot.video.getBoundingClientRect();
    const isFs = Boolean(document.fullscreenElement && document.fullscreenElement.contains(slot.video));
    const compact = !isFs && vr.width > 0 && vr.width < 680;

    render(
      <XVideoSubtitleView
        uiLang={this.settings.uiLang}
        source={slot.source}
        enabled={slot.enabled}
        bilingual={slot.bilingual}
        fontSize={this.settings.video.fontSize}
        bottomOffset={this.settings.video.bottomOffset}
        cached={slot.cached}
        engine={slot.engine}
        phase={slot.phase}
        progressPct={slot.progressPct}
        progressStage={slot.progressStage}
        elapsedSec={slot.elapsedSec}
        offsetMs={slot.offsetMs}
        error={slot.error}
        needSetup={slot.needSetup}
        origText={slot.origText}
        transText={slot.transText}
        compact={compact}
        onStartAi={(force) => void this.startAiTranscription(slot, Boolean(force))}
        onCancelAi={() => this.stopAiJob(slot)}
        onNudgeOffset={(delta) => {
          slot.offsetMs = Math.max(-15000, Math.min(15000, slot.offsetMs + delta));
          this.syncSlotTime(slot);
          this.renderSlot(slot);
        }}
        onResetOffset={() => {
          slot.offsetMs = 0;
          this.syncSlotTime(slot);
          this.renderSlot(slot);
        }}
        onToggleEnabled={() => {
          slot.enabled = !slot.enabled;
          this.renderSlot(slot);
        }}
        onToggleBilingual={() => {
          slot.bilingual = !slot.bilingual;
          this.renderSlot(slot);
        }}
        onOpenSettings={() => {
          void chrome.runtime.sendMessage({ type: 'openOptions' }).catch(() => {});
        }}
        onDismissError={() => {
          slot.error = '';
          slot.needSetup = false;
          this.renderSlot(slot);
        }}
      />,
      slot.mount,
    );
  }
}
