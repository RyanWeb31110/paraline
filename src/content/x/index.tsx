import { render } from 'preact';
import { toggleHashtagInText, type HashtagSuggestion } from '@/core/hashtags';
import { createTranslator, localizeDirectionName } from '@/core/i18n';
import { getLangMeta } from '@/core/languages';
import { shouldAutoSuggestCompose } from '@/core/parsers';
import { DEFAULT_DIRECTIONS } from '@/core/prompts';
import { formatShortcut, matchesShortcut } from '@/core/shortcuts';
import { loadSettings, onSettingsChanged } from '@/core/storage';
import type { AppSettings, ComposeDirection, ComposeVariant, TargetLang } from '@/core/types';
import { COMPOSE_PANEL_CSS, ComposePanel, type ProfileSummary } from './ComposePanel';
import { HASHTAG_PANEL_CSS, HashtagPanel } from './HashtagPanel';
import { XImageLightbox } from './ImageLightbox';
import { XMediaReorder } from './MediaReorder';
import { XTweetTools } from './TweetTools';
import { XTweetTranslator } from './TweetTranslator';
import { XViralMonitor } from './ViralMonitor';
import { XVideoSubtitles } from './XVideoSubtitles';
import {
  findAllComposers,
  findComposerForNode,
  findEditorsInComposer,
  findSendButtonInComposer,
  findTweetArticles,
  findTweetTextElements,
  getXEditorText,
  isXEditorElement,
} from './xDom';
import { xTweetStore } from './xStore';

declare global {
  interface Window {
    __paralineXLoaded?: boolean;
  }
}

function parseRgb(bg: string): [number, number, number, number] | null {
  const m = bg.match(/[\d.]+/g);
  if (!m || m.length < 3) return null;
  const r = Number(m[0]);
  const g = Number(m[1]);
  const b = Number(m[2]);
  const a = m.length >= 4 ? Number(m[3]) : 1;
  return [r, g, b, a];
}

function detectXTheme(): 'light' | 'dim' | 'dark' {
  const bodyRgb = parseRgb(getComputedStyle(document.body).backgroundColor || '');
  const htmlRgb = parseRgb(getComputedStyle(document.documentElement).backgroundColor || '');
  const rgb = bodyRgb && bodyRgb[3] > 0.05 ? bodyRgb : htmlRgb && htmlRgb[3] > 0.05 ? htmlRgb : null;
  if (rgb) {
    const [r, g, b] = rgb;
    if (r > 200 && g > 200 && b > 200) return 'light';
    if (r < 12 && g < 12 && b < 12) return 'dark';
    return 'dim';
  }
  const cls = document.documentElement.className || '';
  if (/\bdark\b/i.test(cls)) return 'dark';
  return 'light';
}

function editorText(ed: HTMLElement): string {
  return getXEditorText(ed);
}

function composerOf(node: Element | null): HTMLElement | null {
  return findComposerForNode(node);
}

function editorsIn(comp: HTMLElement): HTMLElement[] {
  return findEditorsInComposer(comp);
}

function findEditorFromEventTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  if (isXEditorElement(target)) return target;
  const closest = target.closest<HTMLElement>('[data-testid^="tweetTextarea_"][contenteditable="true"], textarea, [contenteditable="true"][role="textbox"]');
  return closest && isXEditorElement(closest) ? closest : null;
}

function replyTargetTweetText(comp: HTMLElement): HTMLElement | null {
  // 1. Quote-tweet composer: quoted <article> lives directly inside `comp`
  const quotedArt = comp.querySelector<HTMLElement>('article');
  if (quotedArt) {
    const qText = findTweetTextElements(quotedArt)[0];
    if (qText) return qText;
  }

  // 2. Reply composer: find the nearest preceding tweet <article> in the thread/dialog
  const ed = editorsIn(comp)[0];
  if (!ed) return null;
  const dialog = comp.closest('[role="dialog"]');
  const scope = dialog || document.querySelector('[data-testid="primaryColumn"], main') || document;
  const arts = findTweetArticles(scope);
  let best: Element | null = null;
  for (const a of arts) {
    if (a.compareDocumentPosition(ed) & Node.DOCUMENT_POSITION_FOLLOWING) best = a;
  }
  if (!best && dialog) best = arts[0] || null;
  if (!best) return null;
  return findTweetTextElements(best)[0] || null;
}

function setEditorText(ed: HTMLElement, text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const rid = Math.random().toString(36).slice(2);
    ed.setAttribute('data-paraline-ed', rid);
    const timer = window.setTimeout(() => {
      document.removeEventListener('paraline:x-set-done', onDone);
      reject(new Error('X 编辑器未响应'));
    }, 2500);
    function onDone(e: Event) {
      let d: { rid: string; ok: boolean; err?: string };
      try {
        d = JSON.parse((e as CustomEvent<string>).detail);
      } catch {
        return;
      }
      if (d.rid !== rid) return;
      clearTimeout(timer);
      document.removeEventListener('paraline:x-set-done', onDone);
      if (d.ok) resolve();
      else reject(new Error(d.err || '写入失败'));
    }
    document.addEventListener('paraline:x-set-done', onDone);
    document.dispatchEvent(new CustomEvent('paraline:x-set', { detail: JSON.stringify({ rid, text }) }));
  });
}

function ensureToolbarStyles() {
  if (document.getElementById('paraline-x-toolbar-css')) return;
  const style = document.createElement('style');
  style.id = 'paraline-x-toolbar-css';
  style.textContent = `
    .plx-trigger-btn {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      gap: 4px;
      height: 30px;
      padding: 0 10px;
      margin: 0 6px;
      border-radius: 999px;
      border: 1px solid rgba(79, 70, 229, 0.35);
      background: rgba(79, 70, 229, 0.1);
      color: #6366f1;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, color 0.15s ease;
    }
    .plx-trigger-btn.ready {
      background: linear-gradient(135deg, #4f46e5, #06b6d4);
      border-color: transparent;
      color: #ffffff;
    }
    .plx-hashtag-btn {
      display: inline-flex;
      align-items: center;
      flex-shrink: 0;
      gap: 3px;
      height: 30px;
      padding: 0 9px;
      margin: 0 4px 0 0;
      border-radius: 999px;
      border: 1px solid rgba(79, 70, 229, 0.28);
      background: rgba(79, 70, 229, 0.07);
      color: #4f46e5;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .plx-hashtag-btn:hover {
      background: rgba(79, 70, 229, 0.15);
      border-color: rgba(79, 70, 229, 0.48);
    }
    .plx-hashtag-btn.active {
      background: rgba(79, 70, 229, 0.18);
      border-color: #4f46e5;
    }
    .plx-toast-box {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 2147483645;
      display: flex;
      flex-direction: column;
      gap: 6px;
      pointer-events: none;
    }
    .plx-toast {
      pointer-events: auto;
      background: rgba(15, 23, 42, 0.92);
      color: #f8fafc;
      padding: 8px 14px;
      border-radius: 999px;
      font-size: 13px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);
      cursor: pointer;
    }
  `;
  document.head.appendChild(style);
}

let toastBox: HTMLElement | null = null;
function showToast(text: string, ms = 2200) {
  if (!toastBox || !toastBox.isConnected) {
    toastBox = document.createElement('div');
    toastBox.className = 'plx-toast-box';
    document.body.appendChild(toastBox);
  }
  const el = document.createElement('div');
  el.className = 'plx-toast';
  el.textContent = text;
  el.addEventListener('click', () => el.remove());
  toastBox.appendChild(el);
  if (ms > 0) window.setTimeout(() => el.remove(), ms);
}

interface PanelState {
  comp: HTMLElement;
  ed: HTMLElement;
  origDraft: string;
  targetLang: TargetLang;
  selectedIdx: number;
  appliedText: string;
  variants: ComposeVariant[];
  directions: ComposeDirection[];
  profiles: ProfileSummary[];
  activeProfileId: string;
  reqId: number;
  loading: boolean;
  error: string;
  hostEl: HTMLElement | null;
  mountEl: HTMLElement | null;
}

interface HashtagState {
  comp: HTMLElement;
  ed: HTMLElement;
  sourceDraft: string;
  tags: HashtagSuggestion[];
  engine: string;
  loading: boolean;
  error: string;
  reqSeq: number;
  hostEl: HTMLElement | null;
  mountEl: HTMLElement | null;
}

(async () => {
  if (window.__paralineXLoaded) return;
  window.__paralineXLoaded = true;

  ensureToolbarStyles();
  let settings: AppSettings = await loadSettings();
  let lastFocusedEd: HTMLElement | null = null;

  document.addEventListener(
    'focusin',
    (e) => {
      const ed = findEditorFromEventTarget(e.target);
      if (ed) lastFocusedEd = ed;
    },
    true,
  );

  // Streaming port
  let port: chrome.runtime.Port | null = null;
  let reqSeq = 0;
  const activeReqs = new Map<number, PanelState>();
  const panelStates = new WeakMap<HTMLElement, PanelState>();
  const openPanels = new Set<PanelState>();
  const hashtagStates = new WeakMap<HTMLElement, HashtagState>();
  const openHashtagPanels = new Set<HashtagState>();

  function emptyVariants(): ComposeVariant[] {
    return Array.from({ length: 5 }, () => ({ note: '', text: '', done: false }));
  }

  function getPort(): chrome.runtime.Port {
    if (port) return port;
    port = chrome.runtime.connect({ name: 'paraline-compose' });
    port.onMessage.addListener((m) => {
      const st = activeReqs.get(m.req);
      if (!st || st.reqId !== m.req) return;
      if (m.type === 'meta') {
        if (Array.isArray(m.directions) && m.directions.length === 5) st.directions = m.directions;
        renderPanel(st);
        return;
      }
      if (m.type === 'partial') {
        const cur = st.variants[m.idx] || { note: '', text: '', done: false };
        if (!cur.done) {
          st.variants[m.idx] = { note: m.note || cur.note, text: m.text || cur.text, done: false };
          renderPanel(st);
        }
        return;
      }
      if (m.type === 'item') {
        st.variants[m.idx] = { note: m.note || '', text: m.text || '', done: true };
        renderPanel(st);
        return;
      }
      if (m.type === 'done') {
        st.loading = false;
        activeReqs.delete(m.req);
        st.reqId = 0;
        renderPanel(st);
        return;
      }
      if (m.type === 'error') {
        st.loading = false;
        st.error = m.error || '生成失败';
        activeReqs.delete(m.req);
        st.reqId = 0;
        renderPanel(st);
      }
    });
    port.onDisconnect.addListener(() => {
      port = null;
      for (const st of activeReqs.values()) {
        if (st.loading) {
          st.loading = false;
          st.error = '后台连接中断，请点「换一批」重试';
          renderPanel(st);
        }
      }
      activeReqs.clear();
    });
    return port;
  }

  function cancelReq(st: PanelState) {
    if (!st.reqId) return;
    const oldId = st.reqId;
    activeReqs.delete(oldId);
    st.reqId = 0;
    try {
      port?.postMessage({ type: 'cancel', req: oldId });
    } catch {}
  }

  function closePanel(st: PanelState) {
    cancelReq(st);
    st.loading = false;
    if (st.mountEl) render(null, st.mountEl);
    st.hostEl?.remove();
    st.hostEl = null;
    st.mountEl = null;
    openPanels.delete(st);
  }

  async function refreshProfiles(st: PanelState) {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'getProfiles', scene: 'xCompose' });
      if (r?.profiles) {
        st.profiles = r.profiles;
        st.activeProfileId = r.activeProfileId || r.profiles[0]?.id || '';
      }
      if (r?.composeTargetLang) {
        st.targetLang = r.composeTargetLang;
      }
      if (Array.isArray(r?.directions) && r.directions.length === 5) {
        st.directions = r.directions;
      }
    } catch {}
  }

  function startGeneration(st: PanelState, opts: { refinement: string; regenerate: boolean }) {
    cancelReq(st);
    const previous = opts.regenerate ? st.variants.map((v) => v.text).filter(Boolean) : [];
    st.variants = emptyVariants();
    st.loading = true;
    st.error = '';
    const req = ++reqSeq;
    st.reqId = req;
    activeReqs.set(req, st);
    renderPanel(st);

    const tt = replyTargetTweetText(st.comp);
    const context = tt ? (tt.innerText || '').trim().slice(0, 2000) : '';

    try {
      getPort().postMessage({
        type: 'compose',
        req,
        presetId: 'x',
        targetLang: st.targetLang,
        draft: st.origDraft,
        context,
        refinement: opts.refinement,
        regenerate: opts.regenerate,
        previous,
        profileId: st.activeProfileId,
      });
    } catch {
      port = null;
      st.loading = false;
      st.error = '无法连接扩展后台，请刷新页面后重试';
      activeReqs.delete(req);
      st.reqId = 0;
      renderPanel(st);
    }
  }

  function ensurePanelMount(st: PanelState) {
    if (st.hostEl && st.hostEl.isConnected && st.mountEl) return;
    const host = document.createElement('div');
    host.setAttribute('data-paraline-ignore', '1');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = COMPOSE_PANEL_CSS;
    const mount = document.createElement('div');
    shadow.append(style, mount);
    st.comp.appendChild(host);
    st.hostEl = host;
    st.mountEl = mount;
    openPanels.add(st);
  }

  function renderPanel(st: PanelState) {
    if (!st.mountEl || !st.hostEl?.isConnected) return;
    render(
      <ComposePanel
        uiLang={settings.uiLang}
        shortcutLabel={formatShortcut(settings.shortcuts.openCompose)}
        theme={detectXTheme()}
        origDraft={st.origDraft}
        targetLang={st.targetLang}
        directions={st.directions.length === 5 ? st.directions : DEFAULT_DIRECTIONS}
        variants={st.variants}
        profiles={st.profiles}
        activeProfileId={st.activeProfileId}
        selectedIdx={st.selectedIdx}
        loading={st.loading}
        error={st.error}
        showNotes={settings.xComposer.showNotes}
        onChangeTargetLang={async (lang) => {
          st.targetLang = lang;
          await chrome.runtime.sendMessage({ type: 'setComposeTargetLang', targetLang: lang }).catch(() => {});
          startGeneration(st, { refinement: '', regenerate: false });
        }}
        onChangeProfile={async (profileId) => {
          st.activeProfileId = profileId;
          await chrome.runtime.sendMessage({ type: 'setSceneProfile', scene: 'xCompose', profileId }).catch(() => {});
          startGeneration(st, { refinement: '', regenerate: false });
        }}
        onGenerate={(opts) => startGeneration(st, opts)}
        onPickVariant={async (idx, text) => {
          try {
            await setEditorText(st.ed, text);
            st.selectedIdx = idx;
            st.appliedText = text;
            renderPanel(st);
            const openHs = hashtagStates.get(st.ed);
            if (openHs?.hostEl?.isConnected) renderHashtagPanel(openHs);
            syncComposerToolbars();
          } catch (err) {
            showToast(`填入失败：${(err as Error).message || err}`, 3200);
          }
        }}
        onRestoreOriginal={async () => {
          try {
            await setEditorText(st.ed, st.origDraft);
            st.selectedIdx = -1;
            st.appliedText = '';
            renderPanel(st);
            const openHs = hashtagStates.get(st.ed);
            if (openHs?.hostEl?.isConnected) renderHashtagPanel(openHs);
            syncComposerToolbars();
          } catch (err) {
            showToast(`恢复原稿失败：${(err as Error).message || err}`, 3200);
          }
        }}
        onCopy={(idx, text) => {
          const t = createTranslator(settings.uiLang);
          const dir = st.directions[idx];
          const name = dir ? localizeDirectionName(dir, settings.uiLang) : '';
          navigator.clipboard
            .writeText(text)
            .then(() => showToast(t('toastCopied', { n: idx + 1, name }), 1800))
            .catch(() => showToast(t('toastCopyFailed'), 1800));
        }}
        onClose={() => closePanel(st)}
      />,
      st.mountEl,
    );
  }

  function pickEditor(comp: HTMLElement): HTMLElement | null {
    const eds = editorsIn(comp);
    if (!eds.length) return null;
    if (lastFocusedEd && lastFocusedEd.isConnected && comp.contains(lastFocusedEd)) return lastFocusedEd;
    const lang = settings.xComposer.composeTargetLang;
    return (
      eds.find((ed) => shouldAutoSuggestCompose(editorText(ed), lang)) ||
      eds.find((ed) => editorText(ed).trim()) ||
      eds[0]
    );
  }

  function closeHashtagPanel(hs: HashtagState) {
    hs.reqSeq += 1;
    hs.loading = false;
    if (hs.mountEl) render(null, hs.mountEl);
    hs.hostEl?.remove();
    hs.hostEl = null;
    hs.mountEl = null;
    openHashtagPanels.delete(hs);
    syncComposerToolbars();
  }

  function positionHashtagHost(hs: HashtagState) {
    const host = hs.hostEl;
    if (!host || !host.isConnected) return;
    const anchor =
      hs.comp.querySelector<HTMLElement>('[data-paraline-x="hashtags"]') ||
      findSendButtonInComposer(hs.comp) ||
      hs.ed;
    const ar = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(460, Math.max(300, vw - 24));

    // Align right edge with the # 标签 button (or clamp cleanly within viewport)
    let left = Math.round(ar.right - width);
    if (left < 12) left = 12;
    if (left + width > vw - 12) left = Math.max(12, vw - width - 12);

    const spaceBelow = vh - ar.bottom - 12;
    const spaceAbove = ar.top - 12;
    const composeOpen = [...openPanels].some((p) => p.comp === hs.comp && p.hostEl?.isConnected);
    const openUpward = composeOpen ? spaceAbove >= 160 : spaceBelow < 240 && spaceAbove > spaceBelow;

    host.style.position = 'fixed';
    host.style.zIndex = '2147483646';
    host.style.width = `${width}px`;
    host.style.left = `${left}px`;
    if (openUpward) {
      host.style.top = '';
      host.style.bottom = `${Math.max(12, Math.round(vh - ar.top + 8))}px`;
    } else {
      host.style.bottom = '';
      host.style.top = `${Math.max(12, Math.round(ar.bottom + 8))}px`;
    }
  }

  function ensureHashtagMount(hs: HashtagState) {
    if (hs.hostEl && hs.hostEl.isConnected && hs.mountEl) {
      positionHashtagHost(hs);
      return;
    }
    const host = document.createElement('div');
    host.className = 'plx-ht-host';
    host.setAttribute('data-paraline-ignore', '1');
    host.addEventListener('mousedown', (e) => e.stopPropagation());
    host.addEventListener('click', (e) => e.stopPropagation());
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = HASHTAG_PANEL_CSS;
    const mount = document.createElement('div');
    shadow.append(style, mount);
    document.body.appendChild(host);
    hs.hostEl = host;
    hs.mountEl = mount;
    openHashtagPanels.add(hs);
    positionHashtagHost(hs);
  }

  function renderHashtagPanel(hs: HashtagState) {
    if (!hs.mountEl || !hs.hostEl?.isConnected) return;
    positionHashtagHost(hs);
    render(
      <HashtagPanel
        uiLang={settings.uiLang}
        theme={detectXTheme()}
        currentText={editorText(hs.ed)}
        tags={hs.tags}
        engine={hs.engine}
        loading={hs.loading}
        error={hs.error}
        onToggleTag={async (tag) => {
          try {
            const nextText = toggleHashtagInText(editorText(hs.ed), tag);
            await setEditorText(hs.ed, nextText);
            const openCompose = panelStates.get(hs.ed);
            if (openCompose && openCompose.appliedText) {
              openCompose.appliedText = nextText;
            }
            renderHashtagPanel(hs);
            syncComposerToolbars();
          } catch (err) {
            showToast(`写入标签失败：${(err as Error).message || err}`, 2800);
          }
        }}
        onRegenerate={() => {
          void fetchHashtags(hs, true);
        }}
        onClose={() => closeHashtagPanel(hs)}
      />,
      hs.mountEl,
    );
  }

  async function fetchHashtags(hs: HashtagState, regenerate: boolean) {
    const draft = editorText(hs.ed).trim();
    const tt = replyTargetTweetText(hs.comp);
    const context = tt ? (tt.innerText || '').trim().slice(0, 1400) : '';
    if (!draft && !context) {
      showToast(createTranslator(settings.uiLang)('xHashtagNeedDraft'));
      closeHashtagPanel(hs);
      return;
    }

    const seq = ++hs.reqSeq;
    const previous = regenerate ? hs.tags.map((it) => it.tag) : [];
    hs.sourceDraft = draft;
    hs.loading = true;
    hs.error = '';
    if (!regenerate) hs.tags = [];
    renderHashtagPanel(hs);

    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'suggestHashtags',
        draft,
        context,
        previous,
        regenerate,
      })) as { ok?: boolean; tags?: HashtagSuggestion[]; engine?: string; error?: string } | undefined;

      if (hs.reqSeq !== seq || !hs.hostEl?.isConnected) return;
      hs.loading = false;
      if (res?.ok && Array.isArray(res.tags) && res.tags.length > 0) {
        hs.tags = res.tags;
        hs.engine = res.engine || '';
        hs.error = '';
      } else {
        hs.error = res?.error || '生成标签失败，请重试';
      }
      renderHashtagPanel(hs);
    } catch (err) {
      if (hs.reqSeq !== seq || !hs.hostEl?.isConnected) return;
      hs.loading = false;
      hs.error = String((err as Error)?.message || err || '无法连接扩展后台，请刷新页面');
      renderHashtagPanel(hs);
    }
  }

  async function openHashtagPanel(comp: HTMLElement) {
    const ed = pickEditor(comp);
    if (!ed) return;

    const existing = hashtagStates.get(ed);
    if (existing?.hostEl?.isConnected) {
      closeHashtagPanel(existing);
      return;
    }

    const cur = editorText(ed).trim();
    const tt = replyTargetTweetText(comp);
    const hasCtx = Boolean(tt && (tt.innerText || '').trim());
    if (!cur && !hasCtx) {
      showToast(createTranslator(settings.uiLang)('xHashtagNeedDraft'));
      return;
    }

    let hs = existing;
    const sameDraft = hs && hs.sourceDraft === cur && hs.tags.length > 0 && !hs.error;
    if (!hs) {
      hs = {
        comp,
        ed,
        sourceDraft: cur,
        tags: [],
        engine: '',
        loading: false,
        error: '',
        reqSeq: 0,
        hostEl: null,
        mountEl: null,
      };
      hashtagStates.set(ed, hs);
    } else {
      hs.comp = comp;
    }

    ensureHashtagMount(hs);
    syncComposerToolbars();
    if (sameDraft) {
      renderHashtagPanel(hs);
    } else {
      await fetchHashtags(hs, false);
    }
  }

  async function openComposePanel(comp: HTMLElement) {
    const ed = pickEditor(comp);
    if (!ed) return;
    const cur = editorText(ed);
    if (!cur.trim()) {
      showToast('请先输入草稿内容，再点击「✦ 5选写作」');
      return;
    }

    for (const other of openPanels) {
      if (other.comp === comp && other.ed !== ed) closePanel(other);
    }
    let st = panelStates.get(ed);
    if (st?.hostEl?.isConnected && st.appliedText) {
      closePanel(st);
      return;
    }

    const isSame = st && (cur === st.origDraft || !!st.appliedText);

    if (!st) {
      st = {
        comp,
        ed,
        origDraft: cur,
        targetLang: settings.xComposer.composeTargetLang,
        selectedIdx: -1,
        appliedText: '',
        variants: emptyVariants(),
        directions: settings.xComposer.directions,
        profiles: [],
        activeProfileId: '',
        reqId: 0,
        loading: false,
        error: '',
        hostEl: null,
        mountEl: null,
      };
      panelStates.set(ed, st);
    } else {
      st.comp = comp;
      if (!isSame) {
        st.origDraft = cur;
        st.selectedIdx = -1;
        st.appliedText = '';
      }
    }

    ensurePanelMount(st);
    for (const hs of openHashtagPanels) {
      if (hs.comp === comp) positionHashtagHost(hs);
    }
    await refreshProfiles(st);
    if (!st.hostEl?.isConnected || st.ed !== ed) return;
    const hasAny = st.variants.some((v) => v.text.trim());
    if (!st.appliedText && (!isSame || !hasAny || st.error)) {
      startGeneration(st, { refinement: '', regenerate: false });
    } else {
      renderPanel(st);
    }
  }

  function syncComposerToolbars() {
    for (const state of openPanels) {
      if (!settings.xComposer.enabled || !state.ed.isConnected || !state.hostEl?.isConnected || !editorText(state.ed).trim()) {
        closePanel(state);
        panelStates.delete(state.ed);
      }
    }
    for (const hs of [...openHashtagPanels]) {
      if (!settings.xComposer.enabled || !hs.ed.isConnected || !hs.hostEl?.isConnected) {
        closeHashtagPanel(hs);
        hashtagStates.delete(hs.ed);
      }
    }
    const t = createTranslator(settings.uiLang);
    const shortcutLabel = formatShortcut(settings.shortcuts.openCompose);
    const targetLang = settings.xComposer.composeTargetLang;
    const targetName = getLangMeta(targetLang).native;
    findAllComposers().forEach((comp) => {
      const btn = findSendButtonInComposer(comp);
      if (!btn) return;
      const eds = editorsIn(comp);
      for (const editor of eds) {
        if (!settings.xComposer.enabled || !editorText(editor).trim()) panelStates.delete(editor);
      }
      const needsTr = eds.some((ed) => shouldAutoSuggestCompose(editorText(ed), targetLang));
      const list = comp.querySelector<HTMLElement>('[data-testid="toolBar"] [data-testid="ScrollSnap-List"]');

      const oldBtn = comp.querySelector<HTMLButtonElement>('[data-paraline-x="compose"]');
      const oldTagBtn = comp.querySelector<HTMLButtonElement>('[data-paraline-x="hashtags"]');
      if (!settings.xComposer.enabled) {
        oldBtn?.remove();
        oldTagBtn?.remove();
      } else {
        let trigger = oldBtn;
        if (!trigger) {
          trigger = document.createElement('button');
          trigger.type = 'button';
          trigger.setAttribute('data-paraline-x', 'compose');
          trigger.setAttribute('data-paraline-ignore', '1');
          trigger.className = 'plx-trigger-btn';
          trigger.addEventListener('mousedown', (e) => e.preventDefault());
          trigger.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void openComposePanel(comp);
          });
          if (list) list.appendChild(trigger);
          else btn.before(trigger);
        }
        if (trigger.textContent !== t('composePill')) trigger.textContent = t('composePill');
        trigger.title = `Paraline → ${targetName}${shortcutLabel ? ` (${shortcutLabel})` : ''}`;
        trigger.classList.toggle('ready', needsTr);

        let tagTrigger = oldTagBtn;
        if (!tagTrigger) {
          tagTrigger = document.createElement('button');
          tagTrigger.type = 'button';
          tagTrigger.setAttribute('data-paraline-x', 'hashtags');
          tagTrigger.setAttribute('data-paraline-ignore', '1');
          tagTrigger.className = 'plx-hashtag-btn';
          tagTrigger.addEventListener('mousedown', (e) => e.preventDefault());
          tagTrigger.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void openHashtagPanel(comp);
          });
          trigger.after(tagTrigger);
        }
        if (tagTrigger.textContent !== t('xHashtagPill')) tagTrigger.textContent = t('xHashtagPill');
        tagTrigger.title = t('xHashtagTitle');
        const tagOpen = eds.some((ed) => Boolean(hashtagStates.get(ed)?.hostEl?.isConnected));
        tagTrigger.classList.toggle('active', tagOpen);
      }
    });
  }

  document.addEventListener('input', event => {
    const editor = findEditorFromEventTarget(event.target);
    if (!editor) return;
    if (!editorText(editor).trim()) {
      const state = panelStates.get(editor);
      if (state) closePanel(state);
      panelStates.delete(editor);
    }
    const hs = hashtagStates.get(editor);
    if (hs?.hostEl?.isConnected) {
      renderHashtagPanel(hs);
    }
    syncComposerToolbars();
  }, true);

  window.addEventListener(
    'scroll',
    () => {
      for (const hs of openHashtagPanels) positionHashtagHost(hs);
    },
    true,
  );
  window.addEventListener('resize', () => {
    for (const hs of openHashtagPanels) positionHashtagHost(hs);
  });
  document.addEventListener(
    'mousedown',
    (e) => {
      if (openHashtagPanels.size === 0) return;
      const target = e.target as Node | null;
      for (const hs of [...openHashtagPanels]) {
        if (hs.hostEl?.contains(target)) continue;
        const tagBtn = hs.comp.querySelector('[data-paraline-x="hashtags"]');
        if (tagBtn && target && tagBtn.contains(target)) continue;
        const composeBtn = hs.comp.querySelector('[data-paraline-x="compose"]');
        if (composeBtn && target && composeBtn.contains(target)) continue;
        const inComposePanel = [...openPanels].some((p) => p.comp === hs.comp && p.hostEl?.contains(target));
        if (inComposePanel) continue;
        if (target && hs.ed.contains(target)) continue;
        closeHashtagPanel(hs);
      }
    },
    true,
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && (openPanels.size > 0 || openHashtagPanels.size > 0)) {
        for (const st of [...openPanels]) closePanel(st);
        for (const hs of [...openHashtagPanels]) closeHashtagPanel(hs);
        return;
      }
      if (matchesShortcut(e, settings.shortcuts.openCompose)) {
        if (!settings.xComposer.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        let comp = lastFocusedEd?.isConnected ? composerOf(lastFocusedEd) : null;
        if (!comp) {
          comp = findAllComposers()[0] || null;
        }
        if (comp) void openComposePanel(comp);
        else showToast('No X post/reply box found on this page');
      }
    },
    true,
  );

  // Start passive GraphQL tweet store (pulls tweets already captured since document_start)
  xTweetStore.start();

  // One-click per-tweet translator under foreign-language posts on X
  const tweetTranslator = new XTweetTranslator(settings, detectXTheme);
  tweetTranslator.start();

  // Lossless multi-image drag-to-reorder bar in X post/reply composers
  const mediaReorder = new XMediaReorder(settings, detectXTheme);
  mediaReorder.start();

  // Real-time impression velocity badges, Golden Reply Window, bookmark counts & live leaderboard
  const viralMonitor = new XViralMonitor(settings, detectXTheme);
  viralMonitor.start();

  // One-click Markdown / Thread copy, lossless media downloader & clean t.co link expansion
  const tweetTools = new XTweetTools(settings, detectXTheme);
  tweetTools.start();

  // Enhanced X image / long-image lightbox viewer (zoom, drag pan, auto vertical scroll)
  const imageLightbox = new XImageLightbox(settings);
  imageLightbox.start();

  // X video bilingual subtitles (Tier 1 native CC auto-translate + Tier 2 on-demand AI audio subtitles)
  const xVideoSubtitles = new XVideoSubtitles(settings);
  xVideoSubtitles.start();

  // Observe X DOM updates for composers
  let scanTimer: number | null = null;
  const mo = new MutationObserver(() => {
    if (scanTimer) return;
    scanTimer = window.setTimeout(() => {
      scanTimer = null;
      syncComposerToolbars();
    }, 200);
  });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  syncComposerToolbars();

  onSettingsChanged((next) => {
    settings = next;
    tweetTranslator.updateSettings(next);
    mediaReorder.updateSettings(next);
    viralMonitor.updateSettings(next);
    tweetTools.updateSettings(next);
    imageLightbox.updateSettings(next);
    xVideoSubtitles.updateSettings(next);
    syncComposerToolbars();
    for (const st of openPanels) {
      st.directions = next.xComposer.directions;
      void refreshProfiles(st).then(() => renderPanel(st));
    }
    for (const hs of openHashtagPanels) {
      renderHashtagPanel(hs);
    }
  });
})();
