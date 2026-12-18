// MAIN world bridge for X (Twitter):
// 1. Editor write bridge (React controlled <textarea> on New Tailwind X + Draft.js on Classic X)
// 2. Passive GraphQL response observer (reads already-fetched timeline/detail JSON for velocity,
//    bookmarks, real expanded URLs, and lossless media URLs — zero extra network requests).
(() => {
  const w = window as unknown as { __paralineXMain?: boolean };
  if (w.__paralineXMain) return;
  w.__paralineXMain = true;

  // ==================== 1. Editor Write Bridge ====================
  const done = (rid: string, ok: boolean, err?: string) => {
    document.dispatchEvent(new CustomEvent('paraline:x-set-done', { detail: JSON.stringify({ rid, ok, err }) }));
  };

  document.addEventListener('paraline:x-set', (e) => {
    let payload: { rid: string; text: string };
    try {
      payload = JSON.parse((e as CustomEvent<string>).detail);
    } catch {
      return;
    }
    try {
      const ed = document.querySelector<HTMLElement>(`[data-paraline-ed="${payload.rid}"]`);
      if (!ed) return done(payload.rid, false, '未找到 X 输入框');

      // New Tailwind X: native React controlled <textarea> / <input>
      if (ed instanceof HTMLTextAreaElement || ed instanceof HTMLInputElement) {
        ed.focus();
        const proto = ed instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const desc = Object.getOwnPropertyDescriptor(proto, 'value');
        const prev = ed.value;
        if (desc?.set) desc.set.call(ed, payload.text);
        else ed.value = payload.text;

        const tracker = (ed as unknown as { _valueTracker?: { setValue?: (v: string) => void } })._valueTracker;
        if (tracker && typeof tracker.setValue === 'function') {
          tracker.setValue(prev === payload.text ? '' : prev);
        }

        ed.dispatchEvent(
          new InputEvent('input', {
            bubbles: true,
            cancelable: true,
            inputType: 'insertText',
            data: payload.text,
          }),
        );
        ed.dispatchEvent(new Event('change', { bubbles: true }));
        try {
          ed.setSelectionRange(payload.text.length, payload.text.length);
        } catch {}
        return done(payload.rid, true);
      }

      // Classic X: Draft.js editor via React Fiber editorState
      const fiberKey = Object.keys(ed).find((k) => k.startsWith('__reactFiber'));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let fiber: any = fiberKey ? (ed as any)[fiberKey] : null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let props: any = null;
      for (let i = 0; fiber && i < 45; i++, fiber = fiber.return) {
        const mp = fiber.memoizedProps;
        if (mp && mp.editorState && typeof mp.onChange === 'function') {
          props = mp;
          break;
        }
      }
      if (props) {
        const es = props.editorState;
        const EditorStateCtor = es.constructor;
        const ContentStateCtor = es.getCurrentContent().constructor;
        let next = EditorStateCtor.push(es, ContentStateCtor.createFromText(payload.text), 'insert-characters');
        next = EditorStateCtor.moveFocusToEnd(next);
        props.onChange(next);
        return done(payload.rid, true);
      }

      // Generic contenteditable fallback
      if (ed.isContentEditable) {
        ed.focus();
        const sel = window.getSelection();
        if (sel) {
          const range = document.createRange();
          range.selectNodeContents(ed);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        if (document.execCommand('insertText', false, payload.text)) {
          return done(payload.rid, true);
        }
      }

      done(payload.rid, false, '未获取到 X 编辑器状态');
    } catch (err) {
      done(payload.rid, false, String(err));
    }
  });

  // ==================== 2. Passive GraphQL Tweet Observer ====================
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type AnyObj = Record<string, any>;

  const MAX_BUFFER = 1200;
  const capturedById = new Map<string, AnyObj>();

  function toOrigPhotoUrl(rawUrl: string): string {
    try {
      const u = new URL(rawUrl);
      if (/pbs\.twimg\.com$/i.test(u.hostname) && u.pathname.includes('/media/')) {
        const m = u.pathname.match(/\.([a-z0-9]+)$/i);
        if (m) {
          u.pathname = u.pathname.slice(0, -m[0].length);
          u.searchParams.set('format', m[1].toLowerCase());
        } else if (!u.searchParams.get('format')) {
          u.searchParams.set('format', 'jpg');
        }
        u.searchParams.set('name', 'orig');
        return u.toString();
      }
    } catch {}
    return rawUrl;
  }

  function unwrapTweetNode(node: AnyObj): AnyObj | null {
    if (!node || typeof node !== 'object') return null;
    if (node.__typename === 'TweetWithVisibilityResults' && node.tweet) return node.tweet;
    if (node.tweet && typeof node.tweet === 'object' && node.tweet.rest_id) return node.tweet;
    if (node.rest_id && (node.legacy || node.core)) return node;
    return null;
  }

  function extractTweetRecord(rawNode: AnyObj): AnyObj | null {
    const node = unwrapTweetNode(rawNode);
    if (!node || !node.rest_id) return null;
    const legacy: AnyObj = node.legacy || {};
    const id = String(node.rest_id);
    if (!/^\d{6,}$/.test(id)) return null;

    // Author info (supports both classic user.legacy and newer 2025/2026 user.core schema)
    const userRes: AnyObj = node.core?.user_results?.result || {};
    const userCore: AnyObj = userRes.core || {};
    const userLegacy: AnyObj = userRes.legacy || {};
    const authorHandle = String(userCore.screen_name || userLegacy.screen_name || '').trim();
    const authorName = String(userCore.name || userLegacy.name || authorHandle || '').trim();
    const authorAvatar = String(userRes.avatar?.image_url || userLegacy.profile_image_url_https || '').trim();

    const createdAtMs = legacy.created_at ? Date.parse(String(legacy.created_at)) || 0 : 0;
    const viewsRaw = node.views?.count ?? node.ext_views?.count ?? 0;
    const views = Number.isFinite(Number(viewsRaw)) ? Math.max(0, Number(viewsRaw)) : 0;
    const bookmarks = Math.max(0, Number(legacy.bookmark_count) || 0);
    const likes = Math.max(0, Number(legacy.favorite_count) || 0);
    const retweets = Math.max(0, Number(legacy.retweet_count) || 0);
    const replies = Math.max(0, Number(legacy.reply_count) || 0);
    const quotes = Math.max(0, Number(legacy.quote_count) || 0);

    // Full text (prefer note_tweet for long-form tweets)
    const noteRes: AnyObj = node.note_tweet?.note_tweet_results?.result || {};
    const isLongNote = Boolean(noteRes.text);
    const fullText = String(noteRes.text || legacy.full_text || '').trim();

    // URL entities (merge legacy + note_tweet)
    const urlSeen = new Set<string>();
    const urls: Array<{ shortUrl: string; expandedUrl: string; displayUrl: string }> = [];
    const addUrls = (arr: unknown) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const shortUrl = String((item as AnyObj).url || '').trim();
        const expandedUrl = String((item as AnyObj).expanded_url || '').trim();
        const displayUrl = String((item as AnyObj).display_url || '').trim();
        if (shortUrl && expandedUrl && !urlSeen.has(shortUrl)) {
          urlSeen.add(shortUrl);
          urls.push({ shortUrl, expandedUrl, displayUrl });
        }
      }
    };
    addUrls(legacy.entities?.urls);
    addUrls(noteRes.entity_set?.urls);

    // Media entities (orig photos + highest-bitrate MP4 video/GIF)
    const media: Array<{
      type: 'photo' | 'video' | 'animated_gif';
      url: string;
      bestUrl: string;
      width?: number;
      height?: number;
    }> = [];
    const rawMedia: unknown = legacy.extended_entities?.media || legacy.entities?.media;
    if (Array.isArray(rawMedia)) {
      for (const m of rawMedia) {
        if (!m || typeof m !== 'object') continue;
        const mo = m as AnyObj;
        const mType = mo.type === 'video' ? 'video' : mo.type === 'animated_gif' ? 'animated_gif' : 'photo';
        const thumbUrl = String(mo.media_url_https || mo.media_url || '').trim();
        let bestUrl = thumbUrl ? toOrigPhotoUrl(thumbUrl) : '';
        if (mType === 'video' || mType === 'animated_gif') {
          const variants = Array.isArray(mo.video_info?.variants) ? (mo.video_info.variants as AnyObj[]) : [];
          const mp4s = variants
            .filter((v) => v && v.content_type === 'video/mp4' && typeof v.url === 'string')
            .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
          if (mp4s.length > 0) bestUrl = String(mp4s[0].url);
        }
        if (bestUrl) {
          media.push({
            type: mType,
            url: thumbUrl || bestUrl,
            bestUrl,
            width: Number(mo.original_info?.width) || undefined,
            height: Number(mo.original_info?.height) || undefined,
          });
        }
      }
    }

    const quotedRes = unwrapTweetNode(node.quoted_status_result?.result);
    const quotedTweetId = quotedRes?.rest_id ? String(quotedRes.rest_id) : undefined;

    return {
      id,
      authorName,
      authorHandle,
      authorAvatar: authorAvatar || undefined,
      createdAtMs,
      views,
      bookmarks,
      likes,
      retweets,
      replies,
      quotes,
      fullText,
      conversationId: legacy.conversation_id_str ? String(legacy.conversation_id_str) : undefined,
      inReplyToStatusId: legacy.in_reply_to_status_id_str ? String(legacy.in_reply_to_status_id_str) : undefined,
      inReplyToScreenName: legacy.in_reply_to_screen_name ? String(legacy.in_reply_to_screen_name) : undefined,
      quotedTweetId,
      isLongNote,
      urls,
      media,
      capturedAtMs: Date.now(),
    };
  }

  function scanGraphQLPayload(root: unknown): AnyObj[] {
    const out = new Map<string, AnyObj>();
    const stack: unknown[] = [root];
    const visited = new Set<object>();

    while (stack.length > 0) {
      const cur = stack.pop();
      if (!cur || typeof cur !== 'object') continue;
      if (visited.has(cur as object)) continue;
      visited.add(cur as object);

      if (Array.isArray(cur)) {
        for (let i = 0; i < cur.length; i++) stack.push(cur[i]);
        continue;
      }

      const obj = cur as AnyObj;
      // If this node looks like a tweet result, extract it AND keep traversing for retweets/quotes
      if (
        obj.__typename === 'Tweet' ||
        obj.__typename === 'TweetWithVisibilityResults' ||
        (typeof obj.rest_id === 'string' && obj.legacy && typeof obj.legacy.full_text === 'string')
      ) {
        const rec = extractTweetRecord(obj);
        if (rec) out.set(rec.id, rec);
      }

      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (val && typeof val === 'object') stack.push(val);
      }
    }

    return [...out.values()];
  }

  function publishRecords(records: AnyObj[]) {
    if (records.length === 0) return;
    for (const rec of records) {
      if (capturedById.has(rec.id)) capturedById.delete(rec.id);
      capturedById.set(rec.id, rec);
    }
    while (capturedById.size > MAX_BUFFER) {
      const first = capturedById.keys().next().value;
      if (!first) break;
      capturedById.delete(first);
    }
    try {
      document.dispatchEvent(new CustomEvent('paraline:x-tweets', { detail: JSON.stringify(records) }));
    } catch {}
  }

  function isXApiUrl(url: string): boolean {
    if (!url) return false;
    return /\/(?:i\/api\/)?(?:graphql|2\/timeline|2\/search|2\/notifications|1\.1\/statuses)\//i.test(url);
  }

  function handleJsonText(text: string) {
    if (!text || text.length < 40) return;
    if (!text.includes('rest_id') && !text.includes('full_text') && !text.includes('bookmark_count')) return;
    try {
      const data = JSON.parse(text);
      const records = scanGraphQLPayload(data);
      if (records.length > 0) publishRecords(records);
    } catch {}
  }

  // Reply to pull request from isolated world on startup
  document.addEventListener('paraline:x-tweets-pull', () => {
    if (capturedById.size === 0) return;
    try {
      document.dispatchEvent(
        new CustomEvent('paraline:x-tweets', { detail: JSON.stringify([...capturedById.values()]) }),
      );
    } catch {}
  });

  // Hook window.fetch passively (never mutates response)
  try {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || '';
      const promise = origFetch(input, init);
      if (isXApiUrl(url)) {
        promise
          .then((resp) => {
            if (!resp || !resp.ok) return;
            const ct = resp.headers?.get('content-type') || '';
            if (ct && !ct.includes('json')) return;
            resp
              .clone()
              .text()
              .then(handleJsonText)
              .catch(() => {});
          })
          .catch(() => {});
      }
      return promise;
    };
  } catch {}

  // Hook XMLHttpRequest passively
  try {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method: string, url: string | URL, ...rest: unknown[]) {
      (this as AnyObj).__plxUrl = typeof url === 'string' ? url : String(url || '');
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (origOpen as any).call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (body?: Document | XMLHttpRequestBodyInit | null) {
      const reqUrl = String((this as AnyObj).__plxUrl || '');
      if (isXApiUrl(reqUrl)) {
        this.addEventListener('load', () => {
          try {
            if (this.status >= 200 && this.status < 300) {
              if (!this.responseType || this.responseType === 'text') {
                handleJsonText(this.responseText);
              } else if (this.responseType === 'json' && this.response) {
                const records = scanGraphQLPayload(this.response);
                if (records.length > 0) publishRecords(records);
              }
            }
          } catch {}
        });
      }
      return origSend.call(this, body);
    };
  } catch {}
})();
