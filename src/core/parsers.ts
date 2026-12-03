import type { ComposeVariant, TargetLang } from './types';

function stripCodeFences(s: string): string {
  return s.replace(/^\s*```[a-zA-Z]*\r?\n/, '').replace(/\r?\n```\s*$/, '');
}

// ---------------- Batch Translation Stream Parser (@@<id>) ----------------
const BATCH_HEADER = /^@@(\d+)[ \t]*$/gm;

export function makeBatchParser(
  onItem: (id: number, text: string) => void,
  onPartial?: (id: number, text: string) => void,
  done = new Set<number>(),
) {
  let buf = '';
  const shown: Record<number, number> = {};

  const flush = (final: boolean) => {
    const clean = stripCodeFences(buf);
    const heads = [...clean.matchAll(BATCH_HEADER)];
    heads.forEach((h, i) => {
      const id = Number(h[1]);
      if (done.has(id)) return;
      const next = heads[i + 1];
      const raw = clean.slice((h.index ?? 0) + h[0].length, next ? next.index : undefined);
      const body = raw.replace(/^\r?\n/, '').replace(/\s+$/, '');
      if (!next && !final) {
        if (onPartial && body.length - (shown[id] || 0) >= 4) {
          shown[id] = body.length;
          onPartial(id, body);
        }
        return;
      }
      if (!body) return;
      done.add(id);
      onItem(id, body);
    });
  };

  return {
    push(chunk: string) {
      buf += chunk;
      flush(false);
    },
    end() {
      flush(true);
    },
  };
}

// ---------------- 5-Direction Compose Stream Parser (@@1..@@5) ----------------
const COMPOSE_HEADER = /^@@([1-5])(?:[ \t][^\n]*)?[ \t]*$/gm;
const COMPOSE_FALLBACK_HEADER = /^(?:#{1,3}\s*|\*\*\s*)([1-5])[.):：、\s][^\n]*$/gm;

export function parseComposeBlock(rawBody: string): ComposeVariant {
  const body = rawBody.replace(/^\r?\n+/, '').replace(/\s+$/, '');
  if (!body) return { note: '', text: '' };
  const lines = body.split(/\r?\n/);
  let note = '';
  let idx = 0;
  while (idx < lines.length && !lines[idx].trim()) idx++;
  if (idx < lines.length) {
    const nm = lines[idx].match(/^(?:NOTE|说明|语气|方向说明)\s*[:：]\s*(.*)$/i);
    if (nm) {
      note = nm[1].trim();
      idx++;
    }
  }
  while (idx < lines.length && !lines[idx].trim()) idx++;
  let textLines = lines.slice(idx);
  if (textLines.length) {
    const tm = textLines[0].match(/^(?:TEXT|推文|译文|英文)\s*[:：]\s*(.*)$/i);
    if (tm) {
      if (tm[1].trim()) textLines[0] = tm[1];
      else textLines = textLines.slice(1);
    }
  }
  const text = stripCodeFences(textLines.join('\n')).replace(/^\n+/, '').replace(/\s+$/, '');
  return { note, text };
}

export function makeComposeParser(
  onItem: (idx: number, variant: ComposeVariant) => void,
  onPartial?: (idx: number, variant: ComposeVariant) => void,
  done = new Set<number>(),
) {
  let buf = '';
  const shown: Record<number, number> = {};

  const parseWith = (re: RegExp, final: boolean) => {
    const cleanBuf = stripCodeFences(buf);
    const heads = [...cleanBuf.matchAll(re)];
    heads.forEach((h, i) => {
      const idx = Number(h[1]) - 1;
      if (idx < 0 || idx > 4 || done.has(idx)) return;
      const next = heads[i + 1];
      const slice = cleanBuf.slice((h.index ?? 0) + h[0].length, next ? next.index : undefined);
      const parsed = parseComposeBlock(slice);
      if (!next && !final) {
        if (onPartial && (parsed.text || parsed.note)) {
          const sigLen = parsed.text.length + parsed.note.length;
          if (sigLen - (shown[idx] || 0) >= 4) {
            shown[idx] = sigLen;
            onPartial(idx, parsed);
          }
        }
        return;
      }
      if (!parsed.text) return;
      done.add(idx);
      onItem(idx, parsed);
    });
    return heads.length;
  };

  return {
    push(chunk: string) {
      buf += chunk;
      parseWith(COMPOSE_HEADER, false);
    },
    end() {
      const count = parseWith(COMPOSE_HEADER, true);
      if (count === 0) parseWith(COMPOSE_FALLBACK_HEADER, true);
    },
  };
}

// ---------------- Multi-Script Language Detection Helpers ----------------
const HAN_RE = /[\u3400-\u9fff\uf900-\ufaff]/g;
const KANA_RE = /[\u3040-\u30ff]/g;
const HANGUL_RE = /[\uac00-\ud7af]/g;
const CYRILLIC_RE = /[\u0400-\u04ff]/g;
const ARABIC_RE = /[\u0600-\u06ff]/g;
const DEVANAGARI_RE = /[\u0900-\u097f]/g;
const THAI_RE = /[\u0e00-\u0e7f]/g;
const LATIN_WORD_RE = /[A-Za-z]{2,}/g;
const NON_EN_LATIN_RE = /[áéíóúñüçàèìòùâêîôûäößãõłśźżćęąńğışăđơưÁÉÍÓÚÑÜÇÀÈÌÒÙÂÊÎÔÛÄÖÃÕŁŚŹŻĆĘĄŃĞİŞĂĐƠƯ]/g;
const VIET_SPECIFIC_RE = /[ăđơưệộậựảẻỉỏủỷằắẳẵặầấẩẫậềếểễệồốổỗộờớởỡợừứửữự]/gi;

export function countScripts(text: string) {
  const cleaned = text
    .replace(/\[\[P\d+\]\]/g, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[@#$][\w\u4e00-\u9fff]+/g, ' ');
  return {
    han: (cleaned.match(HAN_RE) || []).length,
    kana: (cleaned.match(KANA_RE) || []).length,
    hangul: (cleaned.match(HANGUL_RE) || []).length,
    cyrillic: (cleaned.match(CYRILLIC_RE) || []).length,
    arabic: (cleaned.match(ARABIC_RE) || []).length,
    devanagari: (cleaned.match(DEVANAGARI_RE) || []).length,
    thai: (cleaned.match(THAI_RE) || []).length,
    latin: (cleaned.match(LATIN_WORD_RE) || []).length,
    nonEnLatin: (cleaned.match(NON_EN_LATIN_RE) || []).length,
    viet: (cleaned.match(VIET_SPECIFIC_RE) || []).length,
  };
}

export function detectDominantScript(text: string): string {
  const c = countScripts(text);
  if (c.kana >= 2 && c.kana >= c.han * 0.15) return 'ja';
  if (c.han >= 2 && c.han >= c.latin) return 'zh';
  if (c.hangul >= 2) return 'ko';
  if (c.cyrillic >= 3) return 'cyrillic';
  if (c.arabic >= 3) return 'ar';
  if (c.devanagari >= 3) return 'hi';
  if (c.thai >= 3) return 'th';
  if (c.viet >= 2) return 'vi';
  if (c.latin >= 2 && c.nonEnLatin === 0) return 'en';
  if (c.latin >= 2) return 'latin-other';
  return 'unknown';
}

export function isJapaneseText(text: string): boolean {
  const c = countScripts(text);
  return c.kana >= 2 && c.kana >= c.han * 0.15;
}

export function hasChineseDraft(text: string): boolean {
  if (!text.trim()) return false;
  const c = countScripts(text);
  return c.han >= 1 && !(c.kana >= 2 && c.kana >= c.han * 0.15);
}

/**
 * Checks whether a block of text is already very likely written in `targetLang`
 * so the web translator can skip translating paragraphs already in the target language.
 */
export function isLikelyTargetLang(text: string, targetLang: TargetLang): boolean {
  const c = countScripts(text);
  switch (targetLang) {
    case 'zh-CN':
    case 'zh-TW':
      return c.han >= 2 && c.han >= c.latin * 1.2 && c.kana < 2;
    case 'ja':
      return c.kana >= 2;
    case 'ko':
      return c.hangul >= 2;
    case 'ru':
    case 'uk':
      return c.cyrillic >= 3 && c.cyrillic >= c.latin * 2;
    case 'ar':
      return c.arabic >= 3;
    case 'hi':
      return c.devanagari >= 3;
    case 'th':
      return c.thai >= 3;
    case 'vi':
      return c.viet >= 2;
    case 'en':
      return (
        c.latin >= 2 &&
        c.han === 0 &&
        c.kana === 0 &&
        c.hangul === 0 &&
        c.cyrillic === 0 &&
        c.arabic === 0 &&
        c.devanagari === 0 &&
        c.thai === 0 &&
        c.nonEnLatin === 0
      );
    default:
      // For shared Latin-script languages (es, fr, de, pt, it, id, tr, pl, nl),
      // don't skip purely by script so English -> Spanish/French/German always translates.
      return false;
  }
}

/**
 * Determines whether a user's draft in an input box should trigger the floating
 * "✦ 5选写作" hint pill or X send interception for the chosen `composeTargetLang`.
 */
export function shouldAutoSuggestCompose(text: string, composeTargetLang: TargetLang): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  const c = countScripts(trimmed);
  const totalMeaningful =
    c.han + c.kana + c.hangul + c.cyrillic + c.arabic + c.devanagari + c.thai + c.latin;
  if (totalMeaningful < 1) return false;

  if (composeTargetLang === 'en') {
    // Non-Latin characters or accented European characters clearly indicate non-English input
    return (
      c.han >= 1 ||
      c.kana >= 1 ||
      c.hangul >= 1 ||
      c.cyrillic >= 2 ||
      c.arabic >= 2 ||
      c.devanagari >= 2 ||
      c.thai >= 2 ||
      c.nonEnLatin >= 1
    );
  }
  return !isLikelyTargetLang(trimmed, composeTargetLang);
}

// X (Twitter) weighted character count: URL = 23, Latin/ASCII = 1, CJK/Emoji = 2
export function xCharCount(text: string): number {
  if (!text) return 0;
  const replaced = text.replace(/https?:\/\/\S+/g, 'x'.repeat(23));
  let total = 0;
  for (const ch of replaced) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp <= 0x10ff || (cp >= 0x2000 && cp <= 0x206f)) total += 1;
    else total += 2;
  }
  return total;
}
