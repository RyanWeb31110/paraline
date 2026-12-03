import { render } from 'preact';
import { createTranslator, localizeDirectionName } from '@/core/i18n';
import { getLangMeta } from '@/core/languages';
import { detectDominantScript, shouldAutoSuggestCompose } from '@/core/parsers';
import { DEFAULT_DIRECTIONS } from '@/core/prompts';
import { formatShortcut, matchesShortcut } from '@/core/shortcuts';
import { loadSettings, onSettingsChanged, patchSettings } from '@/core/storage';
import type { AppSettings, ComposeDirection, ComposeVariant, TargetLang } from '@/core/types';
import { COMPOSE_PANEL_CSS, ComposePanel, type ProfileSummary } from './ComposePanel';
import { XTweetTranslator } from './TweetTranslator';

declare global {
  interface Window {
    __paralineXLoaded?: boolean;
  }
}

const SEND_SEL = '[data-testid="tweetButton"], [data-testid="tweetButtonInline"]';
const EDITOR_SEL = '[data-testid^="tweetTextarea_"][contenteditable="true"]';
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

function detectXTheme(): 'light' | 'dim' | 'dark' {
  const bg = getComputedStyle(document.body).backgroundColor || '';
  const m = bg.match(/\d+/g);
  if (!m || m.length < 3) return 'light';
  const [r, g, b] = m.map(Number);
  if (r > 200 && g > 200 && b > 200) return 'light';
  if (r < 8 && g < 8 && b < 8) return 'dark';
  return 'dim';
}

function editorText(ed: HTMLElement): string {
  return (ed.innerText || ed.textContent || '').replace(/\u200B/g, '');
}

function composerOf(node: Element | null): HTMLElement | null {
  if (!node) return null;
  let cur: HTMLElement | null = node as HTMLElement;
  for (let i = 0; cur && i < 12; i++, cur = cur.parentElement) {
    if (cur.querySelector(EDITOR_SEL) && cur.querySelector(SEND_SEL)) return cur;
  }
  return null;
}

function editorsIn(comp: HTMLElement): HTMLElement[] {
  return [...comp.querySelectorAll<HTMLElement>(EDITOR_SEL)];
}

function isReplyBtn(btn: Element | null): boolean {
  if (!btn) return false;
  const txt = (btn.textContent || '').trim();
  return /回复|Reply/i.test(txt) || btn.getAttribute('data-testid') === 'tweetButtonInline';
}

function replyTargetTweetText(comp: HTMLElement): HTMLElement | null {
  const ed = editorsIn(comp)[0];
  if (!ed) return null;
  const dialog = comp.closest('[role="dialog"]');
  const scope = dialog || document.querySelector('[data-testid="primaryColumn"]') || document;
  const arts = [...scope.querySelectorAll('article[data-testid="tweet"]')];
  let best: Element | null = null;
  for (const a of arts) {
    if (a.compareDocumentPosition(ed) & Node.DOCUMENT_POSITION_FOLLOWING) best = a;
  }
  if (!best && dialog) best = arts[0] || null;
  return best ? best.querySelector<HTMLElement>('[data-testid="tweetText"]') : null;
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
      gap: 4px;
      height: 30px;
      padding: 0 10px;
      margin-left: 6px;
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
    .plx-keep-chip {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 30px;
      height: 30px;
      margin-left: 4px;
      border-radius: 999px;
      border: 1px solid rgba(148, 163, 184, 0.45);
      color: #94a3b8;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      user-select: none;
    }
    .plx-keep-chip.on {
      border-color: #f59e0b;
      background: rgba(245, 158, 11, 0.16);
      color: #f59e0b;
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
  fromSend: boolean;
  hostEl: HTMLElement | null;
  mountEl: HTMLElement | null;
}

(async () => {
  if (window.__paralineXLoaded) return;
  window.__paralineXLoaded = true;

  ensureToolbarStyles();
  let settings: AppSettings = await loadSettings();
  let bypassSend = false;
  let lastFocusedEd: HTMLElement | null = null;

  document.addEventListener(
    'focusin',
    (e) => {
      const ed = (e.target as Element | null)?.closest?.<HTMLElement>(EDITOR_SEL);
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
        fromSend={st.fromSend}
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
            (st.ed as HTMLElement & { __plChosen?: string }).__plChosen = norm(text);
            renderPanel(st);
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
            (st.ed as HTMLElement & { __plChosen?: string }).__plChosen = '';
            renderPanel(st);
            syncComposerToolbars();
          } catch (err) {
            showToast(`恢复原稿失败：${(err as Error).message || err}`, 3200);
          }
        }}
        onSendOriginal={async () => {
          const { comp, ed, origDraft } = st;
          closePanel(st);
          if (norm(editorText(ed)) !== norm(origDraft)) {
            try {
              await setEditorText(ed, origDraft);
            } catch {}
          }
          const btn = comp.querySelector<HTMLElement>(SEND_SEL);
          if (btn) {
            bypassSend = true;
            try {
              btn.click();
            } finally {
              bypassSend = false;
            }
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

  async function openComposePanel(comp: HTMLElement, targetEd?: HTMLElement | null, fromSend = false) {
    const ed = targetEd || pickEditor(comp);
    if (!ed) return;
    const cur = editorText(ed).trim();
    if (!cur) {
      showToast('请先输入草稿内容，再点击「✦ 5选写作」');
      return;
    }

    let st = panelStates.get(comp);
    if (st && st.hostEl?.isConnected && !fromSend && norm(cur) === norm(st.appliedText)) {
      closePanel(st);
      return;
    }

    const isSame =
      st &&
      st.ed === ed &&
      (norm(cur) === norm(st.origDraft) || (st.appliedText && norm(cur) === norm(st.appliedText)));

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
        fromSend,
        hostEl: null,
        mountEl: null,
      };
      panelStates.set(comp, st);
    } else {
      st.ed = ed;
      st.fromSend = fromSend;
      if (!isSame) {
        st.origDraft = cur;
        st.selectedIdx = -1;
        st.appliedText = '';
      }
    }

    ensurePanelMount(st);
    await refreshProfiles(st);
    const hasAny = st.variants.some((v) => v.text.trim());
    if (!isSame || !hasAny || st.error) {
      startGeneration(st, { refinement: '', regenerate: false });
    } else {
      renderPanel(st);
    }
  }

  function syncComposerToolbars() {
    const t = createTranslator(settings.uiLang);
    const shortcutLabel = formatShortcut(settings.shortcuts.openCompose);
    const targetLang = settings.xComposer.composeTargetLang;
    const targetName = getLangMeta(targetLang).native;
    document.querySelectorAll<HTMLElement>(SEND_SEL).forEach((btn) => {
      const comp = composerOf(btn);
      if (!comp) return;
      const eds = editorsIn(comp);
      const needsTr = eds.some((ed) => shouldAutoSuggestCompose(editorText(ed), targetLang));
      const list = comp.querySelector<HTMLElement>('[data-testid="toolBar"] [data-testid="ScrollSnap-List"]');

      const oldBtn = comp.querySelector<HTMLButtonElement>('[data-paraline-x="compose"]');
      if (!settings.xComposer.enabled) {
        oldBtn?.remove();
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
            void openComposePanel(comp, pickEditor(comp), false);
          });
          if (list) list.appendChild(trigger);
          else btn.before(trigger);
        }
        trigger.textContent = t('composePill');
        trigger.title = `Paraline → ${targetName}${shortcutLabel ? ` (${shortcutLabel})` : ''}`;
        trigger.classList.toggle('ready', needsTr);
      }

      const oldKeep = comp.querySelector<HTMLElement>('[data-paraline-x="keep"]');
      const showKeep = settings.xComposer.enabled && settings.xComposer.interceptSend && !isReplyBtn(btn) && needsTr;
      if (!showKeep) {
        oldKeep?.remove();
      } else {
        let chip = oldKeep;
        if (!chip) {
          chip = document.createElement('span');
          chip.setAttribute('data-paraline-x', 'keep');
          chip.setAttribute('data-paraline-ignore', '1');
          chip.className = 'plx-keep-chip';
          chip.addEventListener('mousedown', (e) => e.preventDefault());
          chip.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            void patchSettings((prev) => ({
              ...prev,
              xComposer: { ...prev.xComposer, keepOriginal: !prev.xComposer.keepOriginal },
            }));
          });
          if (list) list.appendChild(chip);
          else btn.before(chip);
        }
        chip.textContent = t('keepOrigChip');
        chip.classList.toggle('on', settings.xComposer.keepOriginal);
        chip.title = settings.xComposer.keepOriginal ? t('keepOrigOnTitle') : t('keepOrigOffTitle');
      }
    });
  }

  function interceptSend(e: Event, from: Element) {
    const comp = composerOf(from);
    if (!comp) return;
    if (bypassSend || !settings.xComposer.enabled || !settings.xComposer.interceptSend) {
      const st = panelStates.get(comp);
      if (st) closePanel(st);
      return;
    }
    const sendBtn = comp.querySelector(SEND_SEL);
    const isReply = isReplyBtn(sendBtn);
    if (settings.xComposer.keepOriginal && !isReply) {
      const st = panelStates.get(comp);
      if (st) closePanel(st);
      return;
    }

    const targetLang = settings.xComposer.composeTargetLang;
    const st = panelStates.get(comp);
    const targetEd = editorsIn(comp).find((ed) => {
      const txt = editorText(ed);
      if (!shouldAutoSuggestCompose(txt, targetLang)) return false;
      const chosen = (ed as HTMLElement & { __plChosen?: string }).__plChosen;
      if (chosen && norm(txt) === chosen) return false;
      if (st && st.ed === ed && st.selectedIdx >= 0 && !shouldAutoSuggestCompose(txt, targetLang)) return false;
      return true;
    });
    if (!targetEd) {
      if (st) closePanel(st);
      return;
    }

    if (isReply && settings.xComposer.replyLang === 'follow') {
      const target = replyTargetTweetText(comp);
      if (target) {
        const replyScript = detectDominantScript(target.innerText || '');
        const draftScript = detectDominantScript(editorText(targetEd));
        if (replyScript !== 'unknown' && replyScript === draftScript) {
          if (st) closePanel(st);
          showToast('与对方推文同语种，按原样直接回复', 2000);
          return;
        }
      }
    }

    e.preventDefault();
    e.stopImmediatePropagation();
    void openComposePanel(comp, targetEd, true);
  }

  window.addEventListener(
    'click',
    (e) => {
      const btn = (e.target as Element | null)?.closest?.(SEND_SEL);
      if (btn) interceptSend(e, btn);
    },
    true,
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && openPanels.size > 0) {
        for (const st of [...openPanels]) closePanel(st);
        return;
      }
      if (matchesShortcut(e, settings.shortcuts.openCompose)) {
        if (!settings.xComposer.enabled) return;
        e.preventDefault();
        e.stopPropagation();
        let comp = lastFocusedEd?.isConnected ? composerOf(lastFocusedEd) : null;
        if (!comp) {
          const send = document.querySelector(SEND_SEL);
          if (send) comp = composerOf(send);
        }
        if (comp) void openComposePanel(comp, pickEditor(comp), false);
        else showToast('No X post/reply box found on this page');
        return;
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.isComposing) {
        const ed = (e.target as Element | null)?.closest?.(EDITOR_SEL);
        if (ed) interceptSend(e, ed);
      }
    },
    true,
  );

  // One-click per-tweet translator under foreign-language posts on X
  const tweetTranslator = new XTweetTranslator(settings, detectXTheme);
  tweetTranslator.start();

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
    syncComposerToolbars();
    for (const st of openPanels) {
      st.directions = next.xComposer.directions;
      void refreshProfiles(st).then(() => renderPanel(st));
    }
  });
})();
