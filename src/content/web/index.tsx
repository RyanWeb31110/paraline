import { render } from 'preact';
import { loadSettings, onSettingsChanged, patchSettings } from '@/core/storage';
import type { AppSettings, DisplayMode } from '@/core/types';
import { FLOATING_WIDGET_CSS, FloatingWidget } from './FloatingWidget';
import { UNIVERSAL_COMPOSER_CSS, UniversalComposer } from './UniversalComposer';
import { WebPageTranslator } from './translator';

declare global {
  interface Window {
    __paralineWebLoaded?: boolean;
  }
}

(async () => {
  if (window.__paralineWebLoaded) return;
  window.__paralineWebLoaded = true;

  let settings: AppSettings = await loadSettings();
  let composeOpenSignal = 0;
  const host = location.hostname.toLowerCase();

  const rootEl = document.createElement('div');
  rootEl.id = 'paraline-web-root';
  rootEl.setAttribute('data-paraline-ignore', '1');
  const shadow = rootEl.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `${FLOATING_WIDGET_CSS}\n${UNIVERSAL_COMPOSER_CSS}`;
  const mountPoint = document.createElement('div');
  shadow.append(style, mountPoint);
  document.documentElement.appendChild(rootEl);

  const rerender = () => {
    render(
      <>
        <FloatingWidget
          active={translator.isActive()}
          displayMode={settings.web.displayMode}
          showFloatingBall={settings.web.showFloatingBall}
          selectionEnabled={settings.web.selectionTranslate}
          universalComposeEnabled={settings.web.universalCompose}
          onToggleTranslate={() => translator.toggle()}
          onSwitchDisplayMode={(mode: DisplayMode) => {
            void patchSettings((prev) => ({ ...prev, web: { ...prev.web, displayMode: mode } }));
          }}
          onOpenCompose={() => {
            composeOpenSignal++;
            rerender();
          }}
          onOpenPdf={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer' })}
          onOpenOptions={() => void chrome.runtime.sendMessage({ type: 'openOptions' })}
        />
        <UniversalComposer
          enabled={settings.web.universalCompose}
          showHintPill={settings.web.universalComposeHint}
          showNotes={settings.xComposer.showNotes}
          defaultTargetLang={settings.xComposer.composeTargetLang}
          openSignal={composeOpenSignal}
        />
      </>,
      mountPoint,
    );
  };

  const translator = new WebPageTranslator(settings, () => rerender());
  rerender();

  const isExcluded = settings.web.excludedDomains.some((d) => host === d || host.endsWith('.' + d));
  const isAuto = settings.web.autoDomains.some((d) => host === d || host.endsWith('.' + d));
  if (isAuto && !isExcluded) {
    translator.start();
  }

  onSettingsChanged((next) => {
    settings = next;
    translator.updateSettings(next);
    rerender();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'paraline:toggle-web') {
      const active = translator.toggle();
      sendResponse({ ok: true, active });
      return true;
    }
    if (msg?.type === 'paraline:open-compose') {
      composeOpenSignal++;
      rerender();
      sendResponse({ ok: true });
      return true;
    }
    if (msg?.type === 'paraline:get-web-state') {
      sendResponse({ ok: true, active: translator.isActive(), hostname: host });
      return true;
    }
    return false;
  });
})();
