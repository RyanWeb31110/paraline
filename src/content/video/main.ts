// MAIN world interceptor for YouTube timedtext & Bilibili BCC subtitle responses
interface RawCue {
  id: number;
  startMs: number;
  endMs: number;
  text: string;
}

(() => {
  const w = window as unknown as { __paralineVideoMain?: boolean };
  if (w.__paralineVideoMain) return;
  w.__paralineVideoMain = true;

  function emitCues(source: string, cues: RawCue[]) {
    if (!cues.length) return;
    document.dispatchEvent(
      new CustomEvent('paraline:subtitles', {
        detail: JSON.stringify({ source, url: location.href, cues }),
      }),
    );
  }

  function parseYouTubeJson3(json: {
    events?: Array<{ tStartMs?: number; dDurationMs?: number; segs?: Array<{ utf8?: string }> }>;
  }): RawCue[] {
    const out: RawCue[] = [];
    let id = 1;
    for (const ev of json.events || []) {
      if (!Array.isArray(ev.segs) || typeof ev.tStartMs !== 'number') continue;
      const text = ev.segs
        .map((s) => s.utf8 || '')
        .join('')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text || text === '\n') continue;
      const startMs = ev.tStartMs;
      const endMs = startMs + (ev.dDurationMs || 2500);
      out.push({ id: id++, startMs, endMs, text });
    }
    return out;
  }

  function parseBilibiliBcc(json: { body?: Array<{ from: number; to: number; content: string }> }): RawCue[] {
    const out: RawCue[] = [];
    let id = 1;
    for (const item of json.body || []) {
      const text = String(item.content || '').trim();
      if (!text) continue;
      out.push({
        id: id++,
        startMs: Math.round(item.from * 1000),
        endMs: Math.round(item.to * 1000),
        text,
      });
    }
    return out;
  }

  function handlePayload(url: string, text: string) {
    try {
      if (url.includes('/api/timedtext')) {
        const trimmed = text.trim();
        if (trimmed.startsWith('{')) {
          emitCues('youtube', parseYouTubeJson3(JSON.parse(trimmed)));
        }
      } else if (url.includes('aisubtitle.hdslb.com') || url.includes('/bfs/subtitle/')) {
        const trimmed = text.trim();
        if (trimmed.startsWith('{')) {
          emitCues('bilibili', parseBilibiliBcc(JSON.parse(trimmed)));
        }
      }
    } catch {}
  }

  const isSubtitleUrl = (u: string) =>
    u.includes('/api/timedtext') || u.includes('aisubtitle.hdslb.com') || u.includes('/bfs/subtitle/');

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = String((args[0] as Request)?.url || args[0] || '');
      if (isSubtitleUrl(url)) {
        res.clone().text().then((t) => handlePayload(url, t), () => {});
      }
    } catch {}
    return res;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest & { __plUrl?: string }, method: string, url: string | URL, ...rest: unknown[]) {
    this.__plUrl = String(url);
    return origOpen.apply(this, [method, url, ...(rest as [boolean, string?, string?])]);
  };

  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest & { __plUrl?: string }, ...args: [Document | XMLHttpRequestBodyInit | null | undefined]) {
    const url = this.__plUrl || '';
    if (isSubtitleUrl(url)) {
      this.addEventListener('load', () => {
        try {
          if (typeof this.responseText === 'string') handlePayload(url, this.responseText);
        } catch {}
      });
    }
    return origSend.apply(this, args);
  };
})();
