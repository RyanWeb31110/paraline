import type { XTweetMediaItem, XTweetRecord } from './xStore';

export type VelocityTier = 'normal' | 'rising' | 'viral';

export interface TweetMetrics {
  views: number;
  viewsPerHour: number;
  ageHours: number;
  tier: VelocityTier;
  isGoldenWindow: boolean;
  engagementRate: number; // 0..1
  viralScore: number; // 0..100
}

export function computeTweetMetrics(rec: Pick<XTweetRecord, 'createdAtMs' | 'views' | 'likes' | 'retweets' | 'replies' | 'bookmarks' | 'quotes'>, nowMs = Date.now()): TweetMetrics | null {
  if (!rec.views || rec.views <= 0) return null;
  if (!rec.createdAtMs || rec.createdAtMs <= 0) return null;

  const rawAgeHours = Math.max(0, (nowMs - rec.createdAtMs) / 3_600_000);
  // Floor at 1 minute so brand-new tweets don't explode velocity
  const effectiveAgeHours = Math.max(rawAgeHours, 1 / 60);
  const viewsPerHour = rec.views / effectiveAgeHours;

  const tier: VelocityTier = viewsPerHour >= 10_000 ? 'viral' : viewsPerHour >= 1_000 ? 'rising' : 'normal';

  // Golden Reply Window: fresh (< 2.5h) AND rapidly surging (>= 2,000 views/h, >= 500 views)
  const isGoldenWindow = rawAgeHours <= 2.5 && viewsPerHour >= 2_000 && rec.views >= 500;

  const interactions =
    (rec.likes || 0) + (rec.retweets || 0) + (rec.replies || 0) + (rec.bookmarks || 0) + (rec.quotes || 0);
  const engagementRate = rec.views > 0 ? interactions / rec.views : 0;

  const likesBase = Math.max(rec.likes || 0, 1);
  const velocityPart = Math.min(1, viewsPerHour / 50_000) * 40;
  const engagementPart = Math.min(1, engagementRate / 0.1) * 25;
  const rtRatioPart = Math.min(1, (rec.retweets || 0) / likesBase / 0.5) * 20;
  const bmRatioPart = Math.min(1, (rec.bookmarks || 0) / likesBase / 0.3) * 15;
  const viralScore = Math.round(velocityPart + engagementPart + rtRatioPart + bmRatioPart);

  return {
    views: rec.views,
    viewsPerHour,
    ageHours: rawAgeHours,
    tier,
    isGoldenWindow,
    engagementRate,
    viralScore,
  };
}

export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return String(Math.round(n));
}

export function formatAgeShort(ageHours: number): string {
  if (!Number.isFinite(ageHours) || ageHours < 0) return '0m';
  const mins = Math.max(1, Math.round(ageHours * 60));
  if (mins < 60) return `${mins}m`;
  const hrs = ageHours;
  if (hrs < 24) return `${hrs < 10 ? hrs.toFixed(1).replace(/\.0$/, '') : Math.round(hrs)}h`;
  const days = Math.round(hrs / 24);
  return `${days}d`;
}

const GLOBAL_TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'igsh',
  'ref_src',
  'ref_url',
  'twclid',
  'spm',
  'vd_source',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
]);

export function stripTrackingParams(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  try {
    const u = new URL(rawUrl);
    const host = u.hostname.toLowerCase();
    const isX = host === 'x.com' || host.endsWith('.x.com') || host === 'twitter.com' || host.endsWith('.twitter.com');
    const isYt = host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com');

    const keys = [...u.searchParams.keys()];
    for (const k of keys) {
      const kl = k.toLowerCase();
      if (kl.startsWith('utm_') || GLOBAL_TRACKING_PARAMS.has(kl)) {
        u.searchParams.delete(k);
        continue;
      }
      if (isX && (kl === 's' || kl === 't' || kl === 'cxt')) {
        u.searchParams.delete(k);
        continue;
      }
      if (isYt && (kl === 'si' || kl === 'feature')) {
        u.searchParams.delete(k);
      }
    }
    return u.toString();
  } catch {
    return rawUrl;
  }
}

export function cleanTweetCanonicalUrl(handle: string, statusId: string): string {
  const cleanHandle = String(handle || 'i').replace(/^@/, '').trim() || 'i';
  return `https://x.com/${cleanHandle}/status/${statusId}`;
}

export function toOrigTwitterImageUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (/pbs\.twimg\.com$/i.test(u.hostname) && u.pathname.includes('/media/')) {
      const extMatch = u.pathname.match(/\.([a-z0-9]+)$/i);
      if (extMatch) {
        u.pathname = u.pathname.slice(0, -extMatch[0].length);
        u.searchParams.set('format', extMatch[1].toLowerCase());
      } else if (!u.searchParams.get('format')) {
        u.searchParams.set('format', 'jpg');
      }
      u.searchParams.set('name', 'orig');
      return u.toString();
    }
  } catch {}
  return rawUrl;
}

export function expandShortUrlsInText(
  text: string,
  urlMap: ReadonlyMap<string, string>,
  stripTrailingMediaTco = true,
): string {
  if (!text) return '';
  let out = text.replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/g, (shortUrl) => {
    const expanded = urlMap.get(shortUrl);
    if (expanded) return stripTrackingParams(expanded);
    return shortUrl;
  });
  if (stripTrailingMediaTco) {
    out = out.replace(/(?:\s+https?:\/\/t\.co\/[A-Za-z0-9]+)+$/g, '').trim();
  }
  return out.trim();
}

export interface TweetMarkdownInput {
  id?: string;
  authorName: string;
  authorHandle: string;
  url: string;
  createdAtMs?: number;
  text: string;
  translation?: string;
  media?: XTweetMediaItem[];
  quote?: {
    authorName: string;
    authorHandle: string;
    url?: string;
    text: string;
    translation?: string;
  };
}

function formatIsoDate(ms?: number): string {
  if (!ms || ms <= 0) return '';
  try {
    const d = new Date(ms);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return '';
  }
}

export function formatTweetMarkdown(input: TweetMarkdownInput): string {
  const lines: string[] = [];
  const handle = input.authorHandle ? `@${input.authorHandle.replace(/^@/, '')}` : '';
  const authorLine = input.authorName && handle && input.authorName !== handle
    ? `**${input.authorName}** (${handle})`
    : `**${input.authorName || handle || 'X User'}**`;
  const dateStr = formatIsoDate(input.createdAtMs);
  const cleanUrl = stripTrackingParams(input.url);

  lines.push(`${authorLine}${dateStr ? ` · ${dateStr}` : ''}`);
  if (cleanUrl) lines.push(cleanUrl);
  lines.push('');

  if (input.text.trim()) {
    lines.push(input.text.trim());
  }

  if (input.translation && input.translation.trim()) {
    lines.push('');
    lines.push(
      input.translation
        .trim()
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n'),
    );
  }

  if (input.media && input.media.length > 0) {
    lines.push('');
    input.media.forEach((m, idx) => {
      if (m.type === 'photo') {
        lines.push(`![image-${idx + 1}](${m.bestUrl})`);
      } else {
        lines.push(`[${m.type === 'animated_gif' ? 'GIF' : 'Video'} ${idx + 1}](${m.bestUrl})`);
      }
    });
  }

  if (input.quote && (input.quote.text.trim() || input.quote.translation?.trim())) {
    lines.push('');
    const qHandle = input.quote.authorHandle ? `@${input.quote.authorHandle.replace(/^@/, '')}` : '';
    const qHeader = `> **${input.quote.authorName || qHandle}**${qHandle && input.quote.authorName !== qHandle ? ` (${qHandle})` : ''}${input.quote.url ? ` — ${stripTrackingParams(input.quote.url)}` : ''}`;
    lines.push(qHeader);
    if (input.quote.text.trim()) {
      lines.push('>');
      for (const l of input.quote.text.trim().split('\n')) {
        lines.push(`> ${l}`);
      }
    }
    if (input.quote.translation && input.quote.translation.trim()) {
      lines.push('>');
      for (const l of input.quote.translation.trim().split('\n')) {
        lines.push(`> *${l}*`);
      }
    }
  }

  return lines.join('\n').trim();
}

export function formatThreadMarkdown(items: TweetMarkdownInput[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return formatTweetMarkdown(items[0]);

  const first = items[0];
  const handle = first.authorHandle ? `@${first.authorHandle.replace(/^@/, '')}` : '';
  const dateStr = formatIsoDate(first.createdAtMs);
  const header = [
    `# Thread by ${first.authorName || handle || 'X User'}${handle && first.authorName !== handle ? ` (${handle})` : ''}`,
    `${dateStr ? `${dateStr} · ` : ''}${stripTrackingParams(first.url)}`,
    '',
  ];

  const sections = items.map((it, idx) => {
    const body: string[] = [`### ${idx + 1}/${items.length}`];
    if (it.text.trim()) body.push(it.text.trim());
    if (it.translation && it.translation.trim()) {
      body.push('');
      body.push(
        it.translation
          .trim()
          .split('\n')
          .map((l) => `> ${l}`)
          .join('\n'),
      );
    }
    if (it.media && it.media.length > 0) {
      body.push('');
      it.media.forEach((m, mi) => {
        body.push(m.type === 'photo' ? `![image-${idx + 1}-${mi + 1}](${m.bestUrl})` : `[Video](${m.bestUrl})`);
      });
    }
    if (it.quote && it.quote.text.trim()) {
      body.push('');
      const qh = it.quote.authorHandle ? `@${it.quote.authorHandle.replace(/^@/, '')}` : '';
      body.push(`> **${it.quote.authorName || qh}**: ${it.quote.text.trim().replace(/\n+/g, ' ')}`);
    }
    return body.join('\n');
  });

  return [...header, sections.join('\n\n---\n\n')].join('\n').trim();
}

export function snowflakeToMs(id: string): number {
  try {
    const ms = Number((BigInt(id) >> 22n) + 1288834974657n);
    return ms > 1288834974657 ? ms : 0;
  } catch {
    return 0;
  }
}

export function parseCompactCount(raw: string): number {
  const s = String(raw || '').trim().replace(/,/g, '');
  if (!s) return 0;
  const m = s.match(/(\d+(?:\.\d+)?)\s*([KMBkmb万萬亿億])?/);
  if (!m) return 0;
  const num = parseFloat(m[1]);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const unit = (m[2] || '').toUpperCase();
  if (unit === 'K') return Math.round(num * 1_000);
  if (unit === 'M') return Math.round(num * 1_000_000);
  if (unit === 'B') return Math.round(num * 1_000_000_000);
  if (unit === '万' || unit === '萬') return Math.round(num * 10_000);
  if (unit === '亿' || unit === '億') return Math.round(num * 100_000_000);
  return Math.round(num);
}

/**
 * Extracts a numeric tweet status ID owned directly by `article` (not a nested quote article).
 */
export function extractArticleStatusInfo(article: HTMLElement): { id: string; handle: string; timeLink: HTMLAnchorElement | null } | null {
  const links = [...article.querySelectorAll<HTMLAnchorElement>('a[href*="/status/"]')];
  let best: { id: string; handle: string; timeLink: HTMLAnchorElement | null } | null = null;
  for (const a of links) {
    if (a.closest('article') !== article) continue;
    const href = a.getAttribute('href') || '';
    const m = href.match(/^\/([^/]+)\/status\/(\d{6,})(?:\/|$|\?)/);
    if (!m) continue;
    const handle = m[1];
    const id = m[2];
    const hasTime = Boolean(a.querySelector('time')) || /\S/.test((a.textContent || '').trim());
    if (hasTime) {
      return { id, handle, timeLink: a };
    }
    if (!best) best = { id, handle, timeLink: a };
  }
  return best;
}
