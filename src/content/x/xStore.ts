// Shared passive tweet data store in isolated world (populated from MAIN-world GraphQL interceptor)

export interface XTweetUrlEntity {
  shortUrl: string;
  expandedUrl: string;
  displayUrl: string;
}

export interface XTweetMediaItem {
  type: 'photo' | 'video' | 'animated_gif';
  url: string;
  bestUrl: string;
  audioUrl?: string; // lowest-bitrate MP4 for fast audio extraction
  hlsUrl?: string; // HLS .m3u8 playlist fallback
  width?: number;
  height?: number;
}

export interface XTweetRecord {
  id: string;
  authorName: string;
  authorHandle: string;
  authorAvatar?: string;
  createdAtMs: number;
  views: number;
  bookmarks: number;
  likes: number;
  retweets: number;
  replies: number;
  quotes: number;
  fullText: string;
  conversationId?: string;
  inReplyToStatusId?: string;
  inReplyToScreenName?: string;
  quotedTweetId?: string;
  isLongNote?: boolean;
  articleTitle?: string;
  articleMarkdown?: string;
  urls: XTweetUrlEntity[];
  media: XTweetMediaItem[];
  capturedAtMs: number;
}

type StoreListener = (updatedIds: string[]) => void;

const MAX_TWEETS = 2000;

class XTweetDataStore {
  private byId = new Map<string, XTweetRecord>();
  private urlMap = new Map<string, string>(); // short t.co URL -> expanded URL
  private observedMediaUrls = new Set<string>(); // passively observed video.twimg.com .mp4 / .m3u8 URLs
  private listeners = new Set<StoreListener>();
  private started = false;

  start() {
    if (this.started) return;
    this.started = true;

    document.addEventListener('paraline:x-tweets', (e) => {
      try {
        const raw = (e as CustomEvent<string>).detail;
        if (!raw) return;
        const parsed = JSON.parse(raw) as XTweetRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.ingest(parsed);
        }
      } catch {}
    });

    document.addEventListener('paraline:x-media-urls', (e) => {
      try {
        const raw = (e as CustomEvent<string>).detail;
        if (!raw) return;
        const urls = JSON.parse(raw) as string[];
        if (Array.isArray(urls)) {
          for (const u of urls) {
            if (typeof u === 'string' && u) {
              this.observedMediaUrls.add(u);
              if (this.observedMediaUrls.size > 400) {
                const first = this.observedMediaUrls.values().next().value;
                if (first) this.observedMediaUrls.delete(first);
              }
            }
          }
        }
      } catch {}
    });

    // Pull any tweets & media URLs already captured by MAIN world before document_idle
    document.dispatchEvent(new CustomEvent('paraline:x-tweets-pull'));
  }

  ingest(records: XTweetRecord[]) {
    const updatedIds: string[] = [];
    for (const rec of records) {
      if (!rec?.id) continue;
      const prev = this.byId.get(rec.id);
      const merged: XTweetRecord = prev
        ? {
            ...prev,
            ...rec,
            authorName: rec.authorName || prev.authorName,
            authorHandle: rec.authorHandle || prev.authorHandle,
            authorAvatar: rec.authorAvatar || prev.authorAvatar,
            createdAtMs: rec.createdAtMs || prev.createdAtMs,
            views: Math.max(rec.views || 0, prev.views || 0),
            bookmarks: Math.max(rec.bookmarks || 0, prev.bookmarks || 0),
            likes: Math.max(rec.likes || 0, prev.likes || 0),
            retweets: Math.max(rec.retweets || 0, prev.retweets || 0),
            replies: Math.max(rec.replies || 0, prev.replies || 0),
            quotes: Math.max(rec.quotes || 0, prev.quotes || 0),
            fullText: rec.fullText && rec.fullText.length >= (prev.fullText?.length || 0) ? rec.fullText : prev.fullText,
            articleTitle: rec.articleTitle || prev.articleTitle,
            articleMarkdown:
              rec.articleMarkdown && rec.articleMarkdown.length >= (prev.articleMarkdown?.length || 0)
                ? rec.articleMarkdown
                : prev.articleMarkdown,
            urls: rec.urls?.length ? rec.urls : prev.urls,
            media: rec.media?.length ? rec.media : prev.media,
          }
        : rec;

      // LRU refresh
      if (prev) this.byId.delete(rec.id);
      this.byId.set(rec.id, merged);
      updatedIds.push(rec.id);

      for (const u of merged.urls || []) {
        if (u.shortUrl && u.expandedUrl) {
          this.urlMap.set(u.shortUrl, u.expandedUrl);
        }
      }
    }

    while (this.byId.size > MAX_TWEETS) {
      const oldest = this.byId.keys().next().value;
      if (!oldest) break;
      this.byId.delete(oldest);
    }

    if (updatedIds.length > 0) {
      for (const fn of this.listeners) {
        try {
          fn(updatedIds);
        } catch {}
      }
    }
  }

  get(id: string): XTweetRecord | undefined {
    return this.byId.get(id);
  }

  getAll(): XTweetRecord[] {
    return [...this.byId.values()];
  }

  getExpandedUrl(shortUrl: string): string | undefined {
    return this.urlMap.get(shortUrl);
  }

  getUrlMap(): ReadonlyMap<string, string> {
    return this.urlMap;
  }

  getObservedMediaUrls(): string[] {
    return [...this.observedMediaUrls];
  }

  subscribe(fn: StoreListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const xTweetStore = new XTweetDataStore();
