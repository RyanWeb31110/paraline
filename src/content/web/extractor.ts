import { isLikelyTargetLang } from '@/core/parsers';
import type { TargetLang } from '@/core/types';

const BLOCK_SELECTOR = [
  'p',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'dd',
  'dt',
  'figcaption',
  'td',
  'th',
  '[data-testid="tweetText"]',
].join(',');

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'SVG',
  'MATH',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'BUTTON',
  'NAV',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'IFRAME',
]);

export interface ExtractedBlock {
  el: HTMLElement;
  text: string;
}

function isSkippedAncestor(el: HTMLElement): boolean {
  let cur: HTMLElement | null = el;
  while (cur) {
    if (SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.isContentEditable) return true;
    if (cur.hasAttribute('data-paraline-ignore') || cur.classList.contains('paraline-trans')) return true;
    if (cur.getAttribute('translate') === 'no') return true;
    cur = cur.parentElement;
  }
  return false;
}

function hasTranslatableChildBlock(el: HTMLElement): boolean {
  if (el.matches('[data-testid="tweetText"]')) return false;
  const nested = el.querySelector('p, blockquote, h1, h2, h3, h4, h5, h6, ul, ol');
  return !!nested;
}

export function extractCleanText(el: HTMLElement): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.nodeValue || '');
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elem = node as HTMLElement;
    if (SKIP_TAGS.has(elem.tagName)) return;
    if (elem.classList.contains('paraline-trans') || elem.hasAttribute('data-paraline-ignore')) return;
    if (elem.tagName === 'BR') {
      parts.push('\n');
      return;
    }
    for (const child of elem.childNodes) walk(child);
  };
  walk(el);
  return parts.join('').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

export function findTranslatableBlocks(root: ParentNode, targetLang: TargetLang): ExtractedBlock[] {
  const results: ExtractedBlock[] = [];
  const candidates = root.querySelectorAll<HTMLElement>(BLOCK_SELECTOR);
  for (const el of candidates) {
    if (el.dataset.paralineState) continue;
    if (isSkippedAncestor(el)) continue;
    if (hasTranslatableChildBlock(el)) continue;

    // Skip invisible tiny elements
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;

    const text = extractCleanText(el);
    if (text.length < 4) continue;
    // Skip pure numbers / punctuation / URLs
    if (/^[\d\s.,:;!?/%$€¥£+\-–—()[\]{}]+$/.test(text)) continue;
    if (/^https?:\/\/\S+$/.test(text)) continue;
    if (isLikelyTargetLang(text, targetLang)) continue;

    results.push({ el, text });
  }
  return results;
}
