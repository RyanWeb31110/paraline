import { getLangMeta } from './languages';
import type { TargetLang } from './types';

export type HashtagCategory = 'broad' | 'niche' | 'entity';

export interface HashtagSuggestion {
  tag: string;
  category: HashtagCategory;
  reason: string;
}

const VALID_CATEGORIES = new Set<HashtagCategory>(['broad', 'niche', 'entity']);

export function normalizeHashtag(raw: string): string {
  let s = String(raw || '').trim();
  if (!s) return '';
  // Strip wrapping quotes/backticks/brackets/punctuation
  s = s.replace(/^[`"'[\]({<]+|[`"'[\])}>,.;:!?，。；：！？]+$/g, '').trim();
  if (!s) return '';
  if (!s.startsWith('#')) s = `#${s}`;
  // Remove spaces inside a tag (convert "Build In Public" -> "BuildInPublic")
  const body = s
    .slice(1)
    .replace(/\s+/g, '')
    .replace(/[#@]+/g, '')
    .replace(/[^\p{L}\p{N}_]/gu, '');
  if (!body || body.length > 36) return '';
  // Reject pure numbers (X doesn't linkify pure numeric hashtags like #123)
  if (/^\d+$/.test(body)) return '';
  return `#${body}`;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildTagMatchRegex(normalizedTag: string): RegExp {
  const body = escapeRegExp(normalizedTag.slice(1));
  // Match #tag not preceded or followed by a letter/number/underscore (supports ASCII + CJK)
  return new RegExp(`(?<![\\p{L}\\p{N}_])#${body}(?![\\p{L}\\p{N}_])`, 'giu');
}

export function extractHashtagsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(/(?<![\p{L}\p{N}_])#[\p{L}\p{N}_]+/gu) || [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const norm = normalizeHashtag(m);
    if (!norm) continue;
    const key = norm.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(norm);
    }
  }
  return out;
}

export function hasHashtagInText(text: string, tag: string): boolean {
  const norm = normalizeHashtag(tag);
  if (!norm || !text) return false;
  return buildTagMatchRegex(norm).test(text);
}

/**
 * Losslessly appends or removes a hashtag in a tweet draft:
 * - Adding: appends onto an existing trailing hashtag line (`#A #B`), or starts a clean `\n\n#Tag` footer.
 * - Removing: deletes only that hashtag and tidies surrounding whitespace/empty trailing tag lines.
 */
export function toggleHashtagInText(text: string, rawTag: string): string {
  const tag = normalizeHashtag(rawTag);
  if (!tag) return text;

  const re = buildTagMatchRegex(tag);
  if (re.test(text)) {
    const removed = text
      .replace(re, '')
      // Collapse horizontal spaces left behind on the same line
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      // Clean trailing blank lines if the removed tag was the last one at the end
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd();
    return removed;
  }

  const trimmed = text.trimEnd();
  if (!trimmed) return tag;

  const lines = trimmed.split('\n');
  const lastLine = lines[lines.length - 1].trim();
  // If the last line consists solely of hashtags, append cleanly onto that line
  const isTagOnlyLine = lastLine.length > 0 && /^(?:#[\p{L}\p{N}_]+(?:\s+|$))+$/u.test(lastLine);
  if (isTagOnlyLine) {
    return `${trimmed} ${tag}`;
  }
  return `${trimmed}\n\n${tag}`;
}

export function buildHashtagSystem(noteLang: TargetLang = 'zh-CN'): string {
  const noteMeta = getLangMeta(noteLang);
  return [
    'You are an X (Twitter) distribution & community hashtag strategist.',
    'Given a user post draft (and optional reply/quote context), recommend 7 high-signal, authentic hashtags that real X users actually search and follow.',
    '',
    'Rules:',
    '1. Match the language of the draft: English drafts get natural English CamelCase X tags (e.g. #AI, #BuildInPublic, #OpenSource); Chinese drafts get widely-used Chinese or bilingual tech tags (e.g. #AI, #独立开发, #开源).',
    '2. Cover 3 categories across the 7 tags:',
    '   - "broad": 2 high-reach discovery tags (e.g. #AI, #Tech, #WebDev)',
    '   - "niche": 3 targeted community/topic tags (e.g. #BuildInPublic, #IndieHackers, #AIAgents)',
    '   - "entity": 2 specific product/model/tool/brand tags directly relevant to the post (e.g. #Gemini, #ChromeExtension)',
    '3. NEVER invent long, awkward, or spammy tags nobody searches. No spaces or punctuation inside tags.',
    '4. NEVER repeat hashtags already in the draft or in the excluded list.',
    `5. Write each "reason" concisely in ${noteMeta.promptName} (${noteMeta.native}), under 10 words / 14 CJK chars.`,
    '6. Output ONLY a valid JSON array with no markdown prose outside it:',
    '[{"tag":"#Example","category":"niche","reason":"..."}]',
  ].join('\n');
}

export function buildHashtagUser(
  draft: string,
  opts: { context?: string; previous?: string[]; regenerate?: boolean } = {},
): string {
  const parts: string[] = [];
  if (opts.context?.trim()) {
    parts.push(`Context (replied/quoted post):\n${opts.context.trim().slice(0, 1200)}`);
  }
  parts.push(`User draft:\n${draft.trim().slice(0, 2000)}`);

  const existing = extractHashtagsFromText(draft);
  const excluded = [...new Set([...existing, ...(opts.previous || []).map(normalizeHashtag).filter(Boolean)])];
  if (excluded.length > 0) {
    parts.push(`Do NOT suggest these already-used or previously shown tags: ${excluded.join(', ')}`);
  }
  if (opts.regenerate) {
    parts.push('Suggest a fresh, different set of angles and communities.');
  }
  return parts.join('\n\n');
}

export function parseHashtagSuggestions(raw: string, existingDraft = ''): HashtagSuggestion[] {
  const existingKeys = new Set(extractHashtagsFromText(existingDraft).map((t) => t.toLowerCase()));
  const seen = new Set<string>();
  const out: HashtagSuggestion[] = [];

  const pushItem = (rawTag: unknown, rawCat: unknown, rawReason: unknown) => {
    const tag = normalizeHashtag(String(rawTag || ''));
    if (!tag) return;
    const key = tag.toLowerCase();
    if (seen.has(key) || existingKeys.has(key)) return;
    seen.add(key);
    const catStr = String(rawCat || '').toLowerCase().trim() as HashtagCategory;
    const category: HashtagCategory = VALID_CATEGORIES.has(catStr) ? catStr : 'niche';
    const reason = String(rawReason || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    out.push({ tag, category, reason });
  };

  // Strip inline reasoning blocks (<think>...</think>) emitted by some reasoning relays
  const cleaned = String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<think>[\s\S]*$/gi, '')
    .trim();
  if (!cleaned) return [];

  // 1. Try JSON array extraction (handles ```json fences or surrounding prose)
  const jsonStart = cleaned.indexOf('[');
  const jsonEnd = cleaned.lastIndexOf(']');
  if (jsonStart !== -1 && jsonEnd > jsonStart) {
    try {
      const parsed = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string') {
            pushItem(item, 'niche', '');
          } else if (item && typeof item === 'object') {
            const o = item as Record<string, unknown>;
            pushItem(o.tag ?? o.hashtag ?? o.name, o.category ?? o.type, o.reason ?? o.desc ?? o.note);
          }
        }
      }
    } catch {}
  }

  // 2. Partial JSON object fallback (handles truncated JSON arrays or JSONL objects)
  if (out.length === 0 && cleaned.includes('{')) {
    const objMatches = cleaned.match(/\{[^{}]*"(?:tag|hashtag|name)"[^{}]*\}/gi) || [];
    for (const chunk of objMatches) {
      try {
        const o = JSON.parse(chunk) as Record<string, unknown>;
        pushItem(o.tag ?? o.hashtag ?? o.name, o.category ?? o.type, o.reason ?? o.desc ?? o.note);
      } catch {}
    }
  }

  // 3. Line-by-line / bare #tag fallback if JSON failed or yielded too few items
  if (out.length === 0) {
    for (const line of cleaned.split(/\r?\n/)) {
      const pipe = line.split('|').map((s) => s.trim());
      if (pipe.length >= 2 && pipe[0].includes('#')) {
        pushItem(pipe[0], pipe[1], pipe[2] || '');
        continue;
      }
      const tags = line.match(/(?<![\p{L}\p{N}_])#[\p{L}\p{N}_]+/gu);
      if (tags) {
        for (const t of tags) pushItem(t, 'niche', '');
      }
    }
  }

  return out.slice(0, 9);
}
