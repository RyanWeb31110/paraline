import { render } from 'preact';
import { formatShortcut, matchesShortcut } from '@/core/shortcuts';
import { isHostAllowedForComposeHint, loadSettings, onSettingsChanged, patchSettings } from '@/core/storage';
import type { AppSettings, BilingualStyle, DisplayMode, TranslateScope } from '@/core/types';
import { FLOATING_WIDGET_CSS, FloatingWidget } from './FloatingWidget';
import { installPaperButtons } from './paper-links';
import { paperUrl } from '@/core/paper-links';
import { UNIVERSAL_COMPOSER_CSS, UniversalComposer } from './UniversalComposer';
import { type HoverOriginalInfo, type WebEffectivePrefs, WebPageTranslator } from './translator';

declare global {
  interface Window {
    __paralineWebLoaded?: boolean;
  }
}

(async () => {
  if (window.__paralineWebLoaded) return;
  window.__paralineWebLoaded = true;
  installPaperButtons();

  let settings: AppSettings = await loadSettings();
  let composeOpenSignal = 0;
  let hoverOriginal: HoverOriginalInfo | null = null;
  let errorNotice = '';
  let errorNoticeTimer: number | null = null;
  const host = location.hostname.toLowerCase();

  const showErrorNotice = (msg: string) => {
    errorNotice = msg;
    if (errorNoticeTimer) clearTimeout(errorNoticeTimer);
    errorNoticeTimer = window.setTimeout(() => {
      errorNotice = '';
      errorNoticeTimer = null;
      rerender();
    }, 6500);
    rerender();
  };

  const resolvePrefs = (s: AppSettings): WebEffectivePrefs => {
    const sp = host ? s.web.sitePrefs?.[host] : undefined;
    return {
      displayMode: sp?.displayMode || s.web.displayMode,
      style: sp?.style || s.web.style,
      scope: sp?.scope || s.web.scope,
    };
  };

  let effectivePrefs = resolvePrefs(settings);

  const rootEl = document.createElement('div');
  rootEl.id = 'paraline-web-root';
  rootEl.setAttribute('data-paraline-ignore', '1');
  const shadow = rootEl.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = `${FLOATING_WIDGET_CSS}\n${UNIVERSAL_COMPOSER_CSS}`;
  const mountPoint = document.createElement('div');
  shadow.append(styleEl, mountPoint);
  document.documentElement.appendChild(rootEl);

  const applyPrefChange = (patch: Partial<WebEffectivePrefs>) => {
    const isSitePinned = Boolean(host && settings.web.sitePrefs?.[host]);
    const nextPrefs: WebEffectivePrefs = { ...effectivePrefs, ...patch };
    effectivePrefs = nextPrefs;
    translator.updateConfig(settings, nextPrefs);
    rerender();

    if (isSitePinned && host) {
      void patchSettings((prev) => ({
        ...prev,
        web: {
          ...prev.web,
          sitePrefs: {
            ...prev.web.sitePrefs,
            [host]: nextPrefs,
          },
        },
      }));
    } else {
      void patchSettings((prev) => ({
        ...prev,
        web: {
          ...prev.web,
          ...(patch.displayMode ? { displayMode: patch.displayMode } : {}),
          ...(patch.style ? { style: patch.style } : {}),
          ...(patch.scope ? { scope: patch.scope } : {}),
        },
      }));
    }
  };

  const toggleRememberSite = () => {
    if (!host) return;
    const isPinned = Boolean(settings.web.sitePrefs?.[host]);
    void patchSettings((prev) => {
      const nextMap = { ...prev.web.sitePrefs };
      if (isPinned) delete nextMap[host];
      else nextMap[host] = { ...effectivePrefs };
      return { ...prev, web: { ...prev.web, sitePrefs: nextMap } };
    });
  };

  const rerender = () => {
    render(
      <>
        <FloatingWidget
          uiLang={settings.uiLang}
          hostname={host}
          active={translator.isActive()}
          displayMode={effectivePrefs.displayMode}
          style={effectivePrefs.style}
          scope={effectivePrefs.scope}
          rememberedForSite={Boolean(host && settings.web.sitePrefs?.[host])}
          fabPos={settings.web.fabPos}
          showFloatingBall={settings.web.showFloatingBall}
          selectionEnabled={settings.web.selectionTranslate}
          universalComposeEnabled={settings.web.universalCompose}
          toggleShortcutLabel={formatShortcut(settings.shortcuts.toggleWeb)}
          composeShortcutLabel={formatShortcut(settings.shortcuts.openCompose)}
          hoverOriginal={hoverOriginal}
          errorNotice={errorNotice}
          onDismissErrorNotice={() => {
            errorNotice = '';
            if (errorNoticeTimer) clearTimeout(errorNoticeTimer);
            errorNoticeTimer = null;
            rerender();
          }}
          onDismissHoverOriginal={() => {
            hoverOriginal = null;
            rerender();
          }}
          onChangeFabPos={(fabPos) => {
            settings = { ...settings, web: { ...settings.web, fabPos } };
            rerender();
            void patchSettings((prev) => ({ ...prev, web: { ...prev.web, fabPos } }));
          }}
          onToggleTranslate={() => translator.toggle()}
          onSwitchDisplayMode={(displayMode: DisplayMode) => applyPrefChange({ displayMode })}
          onSwitchStyle={(style: BilingualStyle) => applyPrefChange({ style })}
          onSwitchScope={(scope: TranslateScope) => applyPrefChange({ scope })}
          onToggleRememberSite={toggleRememberSite}
          onOpenCompose={() => {
            composeOpenSignal++;
            rerender();
          }}
          onOpenPdf={() => void chrome.runtime.sendMessage({ type: 'openPdfViewer', url: paperUrl(location.href) })}
          onOpenOptions={() => void chrome.runtime.sendMessage({ type: 'openOptions' })}
        />
        <UniversalComposer
          uiLang={settings.uiLang}
          hostname={host}
          enabled={settings.web.universalCompose}
          showHintPill={isHostAllowedForComposeHint(host, settings.web)}
          showNotes={settings.xComposer.showNotes}
          defaultTargetLang={settings.xComposer.composeTargetLang}
          openShortcut={settings.shortcuts.openCompose}
          openSignal={composeOpenSignal}
          onMuteHintForSite={() => {
            if (!host) return;
            void patchSettings((prev) => ({
              ...prev,
              web: {
                ...prev.web,
                composeWhitelist: prev.web.composeWhitelist.filter(
                  (d) => !(host === d.toLowerCase() || host.endsWith('.' + d.toLowerCase())),
                ),
                composeBlocklist: [...new Set([...prev.web.composeBlocklist, host])],
              },
            }));
          }}
        />
      </>,
      mountPoint,
    );
  };

  const translator = new WebPageTranslator(settings, effectivePrefs, {
    onStateChange: () => rerender(),
    onHoverOriginal: (info) => {
      hoverOriginal = info;
      rerender();
    },
    onError: (msg) => showErrorNotice(msg),
  });
  rerender();

  // In-page custom shortcut for Web Page Translate
  let lastToggleTs = 0;
  const triggerToggleDebounced = () => {
    const now = Date.now();
    if (now - lastToggleTs < 250) return false;
    lastToggleTs = now;
    return translator.toggle();
  };

  window.addEventListener(
    'keydown',
    (e) => {
      if (matchesShortcut(e, settings.shortcuts.toggleWeb)) {
        e.preventDefault();
        e.stopPropagation();
        triggerToggleDebounced();
      }
    },
    true,
  );

  const isExcluded = settings.web.excludedDomains.some((d) => host === d || host.endsWith('.' + d));
  const isAuto = settings.web.autoDomains.some((d) => host === d || host.endsWith('.' + d));
  if (isAuto && !isExcluded) {
    translator.start();
  }

  onSettingsChanged((next) => {
    settings = next;
    effectivePrefs = resolvePrefs(next);
    translator.updateConfig(next, effectivePrefs);
    rerender();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'paraline:toggle-web') {
      const active = triggerToggleDebounced();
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
