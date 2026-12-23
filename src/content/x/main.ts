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
        try {
          ed.focus({ preventScroll: true });
        } catch {
          ed.focus();
        }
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
        try {
          ed.focus({ preventScroll: true });
        } catch {
          ed.focus();
        }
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

  function decodeTweetIdFromRelayId(relayId: unknown): string {
    if (typeof relayId !== 'string' || !relayId) return '';
    try {
      const decoded = atob(relayId);
      const m = decoded.match(/(?:Tweet|Status):(\d{6,})$/);
      if (m) return m[1];
    } catch {}
    return '';
  }

  function snowflakeToMs(id: string): number {
    try {
      const ms = Number((BigInt(id) >> 22n) + 1288834974657n);
      return ms > 1288834974657 ? ms : 0;
    } catch {
      return 0;
    }
  }

  function resolveTweetId(node: AnyObj): string {
    const candidates = [
      node.rest_id,
      node.legacy?.id_str,
      Array.isArray(node.edit_control?.edit_tweet_ids) ? node.edit_control.edit_tweet_ids[0] : '',
      decodeTweetIdFromRelayId(node.id),
    ];
    for (const c of candidates) {
      if (c != null) {
        const s = String(c).trim();
        if (/^\d{6,}$/.test(s)) return s;
      }
    }
    return '';
  }

  function unwrapTweetNode(node: AnyObj): AnyObj | null {
    if (!node || typeof node !== 'object') return null;
    if (node.__typename === 'TweetWithVisibilityResults' && node.tweet) return node.tweet;
    if (node.tweet && typeof node.tweet === 'object' && resolveTweetId(node.tweet)) return node.tweet;
    if (
      (node.__typename === 'Tweet' || node.__isTweetResult === 'Tweet' || (node.rest_id && (node.legacy || node.details || node.counts))) &&
      resolveTweetId(node)
    ) {
      return node;
    }
    return null;
  }

  function extractTweetRecord(rawNode: AnyObj): AnyObj | null {
    const node = unwrapTweetNode(rawNode);
    if (!node) return null;
    const id = resolveTweetId(node);
    if (!id) return null;

    const legacy: AnyObj = node.legacy || {};
    const details: AnyObj = node.details || {};
    const counts: AnyObj = node.counts || {};

    // Author info (supports both classic user.legacy and newer 2025/2026 Relay user.core schema)
    const userRes: AnyObj = node.core?.user_results?.result || {};
    const userCore: AnyObj = userRes.core || {};
    const userLegacy: AnyObj = userRes.legacy || {};
    const authorHandle = String(userCore.screen_name || userLegacy.screen_name || '').trim();
    const authorName = String(userCore.name || userLegacy.name || authorHandle || '').trim();
    const authorAvatar = String(userRes.avatar?.image_url || userLegacy.profile_image_url_https || '').trim();

    const createdAtMs =
      (Number(details.created_at_ms) > 0 ? Number(details.created_at_ms) : 0) ||
      (legacy.created_at ? Date.parse(String(legacy.created_at)) || 0 : 0) ||
      snowflakeToMs(id);

    const viewsRaw =
      node.views?.count ??
      node.ext_views?.count ??
      node.view_count_info?.count ??
      node.views_info?.count ??
      counts.view_count ??
      counts.views_count ??
      node.view_count ??
      0;
    const views = Number.isFinite(Number(viewsRaw)) ? Math.max(0, Number(viewsRaw)) : 0;
    const bookmarks = Math.max(0, Number(counts.bookmark_count ?? legacy.bookmark_count) || 0);
    const likes = Math.max(0, Number(counts.favorite_count ?? legacy.favorite_count) || 0);
    const retweets = Math.max(0, Number(counts.retweet_count ?? legacy.retweet_count) || 0);
    const replies = Math.max(0, Number(counts.reply_count ?? legacy.reply_count) || 0);
    const quotes = Math.max(0, Number(counts.quote_count ?? legacy.quote_count) || 0);

    // Full text (prefer note_tweet for long-form tweets, then Relay details.full_text, then legacy.full_text)
    const noteRes: AnyObj = node.note_tweet?.note_tweet_results?.result || {};
    const isLongNote = Boolean(noteRes.text);
    const fullText = String(noteRes.text || details.full_text || legacy.full_text || '').trim();

    // URL entities (merge Relay details.url_entities + top-level url_entities + legacy + note_tweet)
    const urlSeen = new Set<string>();
    const urls: Array<{ shortUrl: string; expandedUrl: string; displayUrl: string }> = [];
    const addUrls = (arr: unknown) => {
      if (!Array.isArray(arr)) return;
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const io = item as AnyObj;
        const shortUrl = String(io.url || io.short_url || '').trim();
        const expandedUrl = String(io.expanded_url || io.expandedUrl || '').trim();
        const displayUrl = String(io.display_url || io.displayUrl || '').trim();
        if (shortUrl && expandedUrl && !urlSeen.has(shortUrl)) {
          urlSeen.add(shortUrl);
          urls.push({ shortUrl, expandedUrl, displayUrl });
        }
      }
    };
    addUrls(details.url_entities);
    addUrls(node.url_entities);
    addUrls(legacy.entities?.urls);
    addUrls(noteRes.entity_set?.urls);

    // Media entities (orig photos + highest-bitrate MP4 video/GIF + lowest-bitrate MP4 for fast audio extraction + HLS fallback)
    const media: Array<{
      type: 'photo' | 'video' | 'animated_gif';
      url: string;
      bestUrl: string;
      audioUrl?: string;
      hlsUrl?: string;
      width?: number;
      height?: number;
    }> = [];
    const mediaSeen = new Set<string>();
    const pushMedia = (item: {
      type: 'photo' | 'video' | 'animated_gif';
      url: string;
      bestUrl: string;
      audioUrl?: string;
      hlsUrl?: string;
      width?: number;
      height?: number;
    }) => {
      const dedupeKey = item.bestUrl || item.hlsUrl || item.url;
      if (!dedupeKey || mediaSeen.has(dedupeKey)) return;
      mediaSeen.add(dedupeKey);
      media.push(item);
    };

    const parseRelayMediaList = (arr: unknown) => {
      if (!Array.isArray(arr)) return;
      for (const m of arr) {
        if (!m || typeof m !== 'object') continue;
        const mo = m as AnyObj;
        const info: AnyObj = mo.media_results?.result?.media_info || mo.media_info || mo;
        const tn = String(info.__typename || mo.type || '');
        const isVideo = /video/i.test(tn) && !/gif/i.test(tn);
        const isGif = /gif/i.test(tn);
        const mType: 'photo' | 'video' | 'animated_gif' = isVideo ? 'video' : isGif ? 'animated_gif' : 'photo';

        const thumbUrl = String(
          info.original_img_url ||
            info.preview_image?.original_img_url ||
            mo.media_url_https ||
            mo.media_url ||
            '',
        ).trim();
        let bestUrl = thumbUrl ? toOrigPhotoUrl(thumbUrl) : '';
        let audioUrl: string | undefined;
        let hlsUrl: string | undefined;

        const variants: AnyObj[] = Array.isArray(info.variants)
          ? info.variants
          : Array.isArray(info.video_info?.variants)
            ? info.video_info.variants
            : Array.isArray(mo.video_info?.variants)
              ? mo.video_info.variants
              : Array.isArray(mo.media_results?.result?.variants)
                ? mo.media_results.result.variants
                : [];
        if (mType === 'video' || mType === 'animated_gif' || variants.length > 0) {
          const mp4s = variants
            .filter((v) => v && /mp4/i.test(String(v.content_type || v.url || '')) && typeof v.url === 'string')
            .sort((a, b) => (Number(b.bit_rate ?? b.bitrate) || 0) - (Number(a.bit_rate ?? a.bitrate) || 0));
          if (mp4s.length > 0) {
            bestUrl = String(mp4s[0].url);
            audioUrl = String(mp4s[mp4s.length - 1].url);
          }
          const hls = variants.find(
            (v) =>
              v &&
              typeof v.url === 'string' &&
              (/mpegurl|m3u8/i.test(String(v.content_type || '')) || /\.m3u8(?:\?|$)/i.test(v.url)),
          );
          if (hls) {
            hlsUrl = String(hls.url);
            if (!bestUrl) bestUrl = hlsUrl;
          }
        }

        if (bestUrl || hlsUrl) {
          pushMedia({
            type: variants.length > 0 && mType === 'photo' ? 'video' : mType,
            url: thumbUrl || bestUrl || hlsUrl || '',
            bestUrl: bestUrl || hlsUrl || '',
            audioUrl,
            hlsUrl,
            width: Number(info.original_img_width || mo.original_info?.width) || undefined,
            height: Number(info.original_img_height || mo.original_info?.height) || undefined,
          });
        }
      }
    };

    parseRelayMediaList(node.media_entities2);
    parseRelayMediaList(node.media_entities);
    parseRelayMediaList(details.media_entities);
    parseRelayMediaList(legacy.extended_entities?.media);
    parseRelayMediaList(legacy.entities?.media);

    const quotedRes = unwrapTweetNode(
      node.quoted_status_result?.result ||
        node.quoted_result?.result ||
        node.quoted_tweet_results?.result ||
        node.quoted_tweet_result?.result,
    );
    const quotedTweetId = quotedRes ? resolveTweetId(quotedRes) || undefined : undefined;

    // Embedded X Article metadata/content (if present on Tweet node)
    const artRes: AnyObj = node.article?.article_results?.result || {};
    const artExtracted = extractArticleEntity(artRes);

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
      articleTitle: artExtracted?.title || undefined,
      articleMarkdown: artExtracted?.markdown || undefined,
      urls,
      media,
      capturedAtMs: Date.now(),
    };
  }

  function extractArticleEntity(ent: AnyObj): { title: string; markdown: string } | null {
    if (!ent || typeof ent !== 'object') return null;
    const title = String(ent.title || '').trim();
    const blocks: AnyObj[] = Array.isArray(ent.content_state?.blocks) ? ent.content_state.blocks : [];
    if (!title && blocks.length === 0) {
      const preview = String(ent.preview_text || '').trim();
      return preview ? { title: '', markdown: preview } : null;
    }

    const mdLines: string[] = [];
    if (title) mdLines.push(`# ${title}`, '');

    let orderedIdx = 0;
    let inCode = false;
    const flushCodeClose = () => {
      if (inCode) {
        mdLines.push('```', '');
        inCode = false;
      }
    };

    for (const blk of blocks) {
      if (!blk || typeof blk !== 'object') continue;
      const type = String(blk.type || 'unstyled');
      const rawText = String(blk.text || '');
      const trimmed = rawText.trim();

      if (type === 'code-block') {
        orderedIdx = 0;
        if (!inCode) {
          mdLines.push('```');
          inCode = true;
        }
        mdLines.push(rawText);
        continue;
      }
      flushCodeClose();

      if (type === 'atomic' || !trimmed) {
        orderedIdx = 0;
        continue;
      }

      if (type === 'header-one') {
        orderedIdx = 0;
        mdLines.push(`# ${trimmed}`, '');
      } else if (type === 'header-two') {
        orderedIdx = 0;
        mdLines.push(`## ${trimmed}`, '');
      } else if (type === 'header-three') {
        orderedIdx = 0;
        mdLines.push(`### ${trimmed}`, '');
      } else if (type === 'blockquote') {
        orderedIdx = 0;
        mdLines.push(trimmed.split('\n').map((l) => `> ${l}`).join('\n'), '');
      } else if (type === 'unordered-list-item') {
        orderedIdx = 0;
        mdLines.push(`- ${trimmed}`);
      } else if (type === 'ordered-list-item') {
        orderedIdx += 1;
        mdLines.push(`${orderedIdx}. ${trimmed}`);
      } else {
        if (orderedIdx > 0) mdLines.push('');
        orderedIdx = 0;
        mdLines.push(trimmed, '');
      }
    }
    flushCodeClose();

    const markdown = mdLines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!markdown && !title) return null;
    return { title, markdown };
  }

  function extractRestIdFromUrl(url: string): string {
    try {
      const u = /^https?:\/\//i.test(url) ? new URL(url) : new URL(url, location.origin);
      const vars = u.searchParams.get('variables');
      if (vars) {
        const parsed = JSON.parse(vars) as AnyObj;
        const rid = parsed.restId || parsed.tweetId || parsed.focalTweetId;
        if (rid && /^\d{6,}$/.test(String(rid))) return String(rid);
      }
    } catch {}
    return '';
  }

  function scanGraphQLPayload(root: unknown, sourceUrl = ''): AnyObj[] {
    const out = new Map<string, AnyObj>();
    const stack: unknown[] = [root];
    const visited = new Set<object>();
    let standaloneArticle: { title: string; markdown: string } | null = null;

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
      // Standalone ArticleByTweetId payload (ArticleEntity with content_state.blocks)
      if ((obj.__typename === 'ArticleEntity' || obj.content_state?.blocks) && Array.isArray(obj.content_state?.blocks)) {
        const art = extractArticleEntity(obj);
        if (art && art.markdown.length > (standaloneArticle?.markdown.length || 0)) {
          standaloneArticle = art;
        }
      }

      // If this node looks like a tweet result, extract it AND keep traversing for retweets/quotes
      if (
        obj.__typename === 'Tweet' ||
        obj.__isTweetResult === 'Tweet' ||
        obj.__typename === 'TweetWithVisibilityResults' ||
        (typeof obj.rest_id === 'string' && (obj.legacy?.full_text || obj.details?.full_text))
      ) {
        const rec = extractTweetRecord(obj);
        if (rec) out.set(rec.id, rec);
      }

      for (const key of Object.keys(obj)) {
        const val = obj[key];
        if (val && typeof val === 'object') stack.push(val);
      }
    }

    // Bind standalone ArticleByTweetId response back to its parent tweet restId
    if (standaloneArticle && standaloneArticle.markdown) {
      const urlTweetId = extractRestIdFromUrl(sourceUrl);
      if (urlTweetId) {
        const existing = out.get(urlTweetId) || capturedById.get(urlTweetId);
        if (existing) {
          out.set(urlTweetId, {
            ...existing,
            articleTitle: standaloneArticle.title || existing.articleTitle,
            articleMarkdown: standaloneArticle.markdown,
          });
        } else {
          out.set(urlTweetId, {
            id: urlTweetId,
            authorName: '',
            authorHandle: '',
            createdAtMs: snowflakeToMs(urlTweetId),
            views: 0,
            bookmarks: 0,
            likes: 0,
            retweets: 0,
            replies: 0,
            quotes: 0,
            fullText: '',
            articleTitle: standaloneArticle.title || undefined,
            articleMarkdown: standaloneArticle.markdown,
            urls: [],
            media: [],
            capturedAtMs: Date.now(),
          });
        }
      }
    }

    return [...out.values()];
  }

  function publishRecords(records: AnyObj[]) {
    if (records.length === 0) return;
    const mergedBatch: AnyObj[] = [];
    for (const rec of records) {
      const prev = capturedById.get(rec.id);
      const merged = prev
        ? {
            ...prev,
            ...rec,
            authorName: rec.authorName || prev.authorName,
            authorHandle: rec.authorHandle || prev.authorHandle,
            fullText:
              rec.fullText && rec.fullText.length >= (prev.fullText?.length || 0) ? rec.fullText : prev.fullText,
            articleTitle: rec.articleTitle || prev.articleTitle,
            articleMarkdown:
              rec.articleMarkdown && rec.articleMarkdown.length >= (prev.articleMarkdown?.length || 0)
                ? rec.articleMarkdown
                : prev.articleMarkdown,
            urls: rec.urls?.length ? rec.urls : prev.urls,
            media: rec.media?.length ? rec.media : prev.media,
          }
        : rec;
      if (prev) capturedById.delete(rec.id);
      capturedById.set(rec.id, merged);
      mergedBatch.push(merged);
    }
    while (capturedById.size > MAX_BUFFER) {
      const first = capturedById.keys().next().value;
      if (!first) break;
      capturedById.delete(first);
    }
    try {
      document.dispatchEvent(new CustomEvent('paraline:x-tweets', { detail: JSON.stringify(mergedBatch) }));
    } catch {}
  }

  const MAX_VTT_BUFFER = 40;
  const capturedVtts = new Map<string, string>();
  const capturedMediaUrls = new Set<string>();

  function isXApiUrl(url: string): boolean {
    if (!url) return false;
    return /\/(?:i\/api\/)?(?:graphql|2\/timeline|2\/search|2\/notifications|1\.1\/statuses)\//i.test(url);
  }

  function isXVttUrl(url: string): boolean {
    if (!url) return false;
    return /\.vtt(?:\?|#|$)/i.test(url) || (/twimg\.com/i.test(url) && /\/subtitles\//i.test(url));
  }

  function isXVideoMediaUrl(url: string): boolean {
    if (!url) return false;
    return /video\.twimg\.com/i.test(url) && /\.(?:mp4|m3u8)(?:\?|#|$)/i.test(url);
  }

  function recordMediaUrl(url: string) {
    if (!isXVideoMediaUrl(url) || capturedMediaUrls.has(url)) return;
    capturedMediaUrls.add(url);
    if (capturedMediaUrls.size > 300) {
      const first = capturedMediaUrls.values().next().value;
      if (first) capturedMediaUrls.delete(first);
    }
    try {
      document.dispatchEvent(new CustomEvent('paraline:x-media-urls', { detail: JSON.stringify([url]) }));
    } catch {}
  }

  function handleVttText(text: string, sourceUrl: string) {
    if (!text || text.length < 16) return;
    if (!text.includes('-->') && !text.trimStart().startsWith('WEBVTT')) return;
    if (capturedVtts.has(sourceUrl)) capturedVtts.delete(sourceUrl);
    capturedVtts.set(sourceUrl, text);
    while (capturedVtts.size > MAX_VTT_BUFFER) {
      const first = capturedVtts.keys().next().value;
      if (!first) break;
      capturedVtts.delete(first);
    }
    try {
      document.dispatchEvent(new CustomEvent('paraline:x-vtt', { detail: JSON.stringify({ url: sourceUrl, vtt: text }) }));
    } catch {}
  }

  function handleJsonText(text: string, sourceUrl = '') {
    if (!text || text.length < 40) return;
    if (
      !text.includes('rest_id') &&
      !text.includes('full_text') &&
      !text.includes('bookmark_count') &&
      !text.includes('content_state') &&
      !text.includes('ArticleEntity')
    ) {
      return;
    }
    try {
      const data = JSON.parse(text);
      const records = scanGraphQLPayload(data, sourceUrl);
      if (records.length > 0) publishRecords(records);
    } catch {}
  }

  // Reply to pull request from isolated world on startup
  document.addEventListener('paraline:x-tweets-pull', () => {
    if (capturedById.size > 0) {
      try {
        document.dispatchEvent(
          new CustomEvent('paraline:x-tweets', { detail: JSON.stringify([...capturedById.values()]) }),
        );
      } catch {}
    }
    if (capturedMediaUrls.size > 0) {
      try {
        document.dispatchEvent(
          new CustomEvent('paraline:x-media-urls', { detail: JSON.stringify([...capturedMediaUrls]) }),
        );
      } catch {}
    }
  });

  document.addEventListener('paraline:x-vtt-pull', () => {
    for (const [url, vtt] of capturedVtts.entries()) {
      try {
        document.dispatchEvent(new CustomEvent('paraline:x-vtt', { detail: JSON.stringify({ url, vtt }) }));
      } catch {}
    }
  });

  // Hook window.fetch passively (never mutates response)
  try {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url || '';
      if (isXVideoMediaUrl(url)) recordMediaUrl(url);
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
              .then((t) => handleJsonText(t, url))
              .catch(() => {});
          })
          .catch(() => {});
      } else if (isXVttUrl(url)) {
        promise
          .then((resp) => {
            if (!resp || !resp.ok) return;
            resp
              .clone()
              .text()
              .then((t) => handleVttText(t, url))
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
      if (isXVideoMediaUrl(reqUrl)) recordMediaUrl(reqUrl);
      if (isXApiUrl(reqUrl)) {
        this.addEventListener('load', () => {
          try {
            if (this.status >= 200 && this.status < 300) {
              if (!this.responseType || this.responseType === 'text') {
                handleJsonText(this.responseText, reqUrl);
              } else if (this.responseType === 'json' && this.response) {
                const records = scanGraphQLPayload(this.response, reqUrl);
                if (records.length > 0) publishRecords(records);
              }
            }
          } catch {}
        });
      } else if (isXVttUrl(reqUrl)) {
        this.addEventListener('load', () => {
          try {
            if (this.status >= 200 && this.status < 300 && (!this.responseType || this.responseType === 'text')) {
              handleVttText(this.responseText, reqUrl);
            }
          } catch {}
        });
      }
      return origSend.call(this, body);
    };
  } catch {}
})();
