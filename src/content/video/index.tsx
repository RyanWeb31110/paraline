import { render } from 'preact';
import { loadSettings, onSettingsChanged, patchSettings } from '@/core/storage';
import type { AppSettings } from '@/core/types';
import { SubtitleOverlay, VIDEO_OVERLAY_CSS } from './SubtitleOverlay';

interface Cue {
  id: number;
  startMs: number;
  endMs: number;
  text: string;
}

declare global {
  interface Window {
    __paralineVideoLoaded?: boolean;
  }
}

(async () => {
  if (window.__paralineVideoLoaded) return;
  window.__paralineVideoLoaded = true;

  let settings: AppSettings = await loadSettings();
  let cues: Cue[] = [];
  const translated = new Map<number, string>();
  const requested = new Set<number>();
  let port: chrome.runtime.Port | null = null;
  let reqSeq = 1;
  let currentOrig = '';
  let currentTrans = '';

  let hostEl: HTMLElement | null = null;
  let mountEl: HTMLElement | null = null;

  function findPlayerContainer(): HTMLElement | null {
    return (
      document.querySelector<HTMLElement>('#movie_player') ||
      document.querySelector<HTMLElement>('.bpx-player-video-area') ||
      document.querySelector<HTMLElement>('video')?.parentElement ||
      null
    );
  }

  function ensureOverlayMount() {
    const container = findPlayerContainer();
    if (!container) return;
    if (hostEl && hostEl.parentElement === container) return;
    hostEl?.remove();
    hostEl = document.createElement('div');
    hostEl.id = 'paraline-video-root';
    hostEl.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:60;';
    const shadow = hostEl.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = VIDEO_OVERLAY_CSS;
    mountEl = document.createElement('div');
    shadow.append(style, mountEl);
    container.appendChild(hostEl);
  }

  function rerender() {
    ensureOverlayMount();
    if (!mountEl) return;
    render(
      <SubtitleOverlay
        uiLang={settings.uiLang}
        enabled={settings.video.enabled}
        bilingual={settings.video.bilingual}
        fontSize={settings.video.fontSize}
        bottomOffset={settings.video.bottomOffset}
        origText={currentOrig}
        transText={currentTrans}
        hasTrack={cues.length > 0}
        onToggleEnabled={() =>
          void patchSettings((prev) => ({
            ...prev,
            video: { ...prev.video, enabled: !prev.video.enabled },
          }))
        }
        onToggleBilingual={() =>
          void patchSettings((prev) => ({
            ...prev,
            video: { ...prev.video, bilingual: !prev.video.bilingual },
          }))
        }
      />,
      mountEl,
    );
  }

  function getPort(): chrome.runtime.Port {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'paraline-batch' });
    port.onMessage.addListener((msg) => {
      if ((msg.type === 'partial' || msg.type === 'item') && typeof msg.id === 'number') {
        translated.set(msg.id, String(msg.text || ''));
        syncCurrentCue();
      }
    });
    port.onDisconnect.addListener(() => {
      port = null;
    });
    return port;
  }

  function prefetchWindow(centerIdx: number) {
    if (!settings.video.enabled || !cues.length) return;
    const start = Math.max(0, centerIdx);
    const end = Math.min(cues.length, start + 16);
    const batch: Array<{ id: number; text: string }> = [];
    for (let i = start; i < end; i++) {
      const c = cues[i];
      if (!requested.has(c.id) && !translated.has(c.id)) {
        requested.add(c.id);
        batch.push({ id: c.id, text: c.text });
      }
    }
    if (!batch.length) return;
    try {
      getPort().postMessage({
        type: 'batch',
        req: reqSeq++,
        domain: 'subtitle',
        targetLang: settings.targetLang,
        items: batch,
      });
    } catch {
      port = null;
    }
  }

  function syncCurrentCue() {
    const video = document.querySelector<HTMLVideoElement>('video');
    if (!video || !cues.length) return;
    const nowMs = video.currentTime * 1000;
    const idx = cues.findIndex((c) => nowMs >= c.startMs && nowMs <= c.endMs);
    if (idx >= 0) {
      const activeCue = cues[idx];
      currentOrig = activeCue.text;
      currentTrans = translated.get(activeCue.id) || '';
      prefetchWindow(idx);
    } else {
      currentOrig = '';
      currentTrans = '';
    }
    rerender();
  }

  document.addEventListener('paraline:subtitles', (e) => {
    try {
      const detail = JSON.parse((e as CustomEvent<string>).detail) as { cues: Cue[] };
      if (!Array.isArray(detail.cues) || !detail.cues.length) return;
      cues = detail.cues;
      translated.clear();
      requested.clear();
      prefetchWindow(0);
      syncCurrentCue();
    } catch {}
  });

  // Fallback for native HTML5 <track> subtitles on supported sites
  function attachVideoListener() {
    const video = document.querySelector<HTMLVideoElement>('video');
    if (!video || (video as HTMLVideoElement & { __plBound?: boolean }).__plBound) return;
    (video as HTMLVideoElement & { __plBound?: boolean }).__plBound = true;
    video.addEventListener('timeupdate', syncCurrentCue);
  }

  setInterval(() => {
    attachVideoListener();
    if (cues.length) ensureOverlayMount();
  }, 1500);

  onSettingsChanged((next) => {
    settings = next;
    rerender();
  });
})();
