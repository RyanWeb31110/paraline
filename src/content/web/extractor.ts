import { isLikelyTargetLang } from '@/core/parsers';
import type { TargetLang, TranslateScope } from '@/core/types';

export type ElementKind = 'block' | 'heading' | 'compact';

export interface ExtractedBlock {
  el: HTMLElement;
  text: string;
  kind: ElementKind;
}

const PRIMARY_SELECTOR = [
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
  'time',
  'summary',
  '[data-testid="tweetText"]',
].join(',');

const INTERACTIVE_SELECTOR = 'a, button, [role="button"], [role="link"], [role="tab"], span, div';

const ALWAYS_SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'CODE',
  'PRE',
  'KBD',
  'SAMP',
  'VAR',
  'SVG',
  'MATH',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'CANVAS',
  'VIDEO',
  'AUDIO',
  'IFRAME',
  'IMG',
  'PICTURE',
  'FIGURE',
]);

const NAV_CHROME_TAGS = new Set(['NAV', 'HEADER', 'FOOTER']);

function isIgnoredElement(el: HTMLElement, scope: TranslateScope): boolean {
  let cur: HTMLElement | null = el;
  while (cur) {
    if (ALWAYS_SKIP_TAGS.has(cur.tagName)) return true;
    if (cur.isContentEditable) return true;
    if (
      cur.hasAttribute('data-paraline-ignore') ||
      cur.classList.contains('paraline-trans') ||
      cur.classList.contains('paraline-orig')
    ) {
      return true;
    }
    if (cur.getAttribute('translate') === 'no' || cur.classList.contains('notranslate')) return true;
    if (scope !== 'full' && NAV_CHROME_TAGS.has(cur.tagName)) return true;
    if (scope === 'content' && cur.tagName === 'ASIDE') return true;
    cur = cur.parentElement;
  }
  return false;
}

function isBrandOrIconOnly(el: HTMLElement): boolean {
  const aria = (el.getAttribute('aria-label') || '').toLowerCase();
  if (aria.includes('home') || aria.includes('logo')) return true;
  if (el.tagName === 'A' && el.getAttribute('href') === '/' && el.textContent && el.textContent.trim().length <= 16) {
    return true;
  }
  return false;
}

function hasDirectText(el: HTMLElement): boolean {
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE && (child.nodeValue || '').trim().length > 0) {
      return true;
    }
  }
  return false;
}

function hasNestedBlock(el: HTMLElement): boolean {
  if (el.matches('[data-testid="tweetText"]')) return false;
  return Boolean(
    el.querySelector('p, blockquote, h1, h2, h3, h4, h5, h6, ul, ol, article, section, table, pre'),
  );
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
    if (ALWAYS_SKIP_TAGS.has(elem.tagName)) return;
    if (elem.classList.contains('paraline-trans') || elem.hasAttribute('data-paraline-ignore')) return;
    if (elem.tagName === 'BR') {
      parts.push('\n');
      return;
    }
    for (const child of elem.childNodes) walk(child);
  };
  walk(el);
  return parts
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function isTranslatableText(text: string, targetLang: TargetLang): boolean {
  if (text.length < 2) return false;
  if (/^[\d\s.,:;!?/%$€¥£+\-–—()[\]{}↗→←↑↓•·|#@*+=<>~`'"\\]+$/.test(text)) return false;
  if (/^https?:\/\/\S+$/.test(text)) return false;
  if (/^@[\w.-]+$/.test(text)) return false;
  if (isLikelyTargetLang(text, targetLang)) return false;
  return true;
}

export function classifyElement(el: HTMLElement, text: string): ElementKind {
  const tag = el.tagName;
  if (tag === 'H1' || tag === 'H2' || tag === 'H3') return 'heading';
  if (tag === 'H4') {
    const fs = parseFloat(getComputedStyle(el).fontSize || '16');
    if (fs >= 20) return 'heading';
  }
  if (
    tag === 'BUTTON' ||
    tag === 'TIME' ||
    el.getAttribute('role') === 'button' ||
    el.getAttribute('role') === 'tab' ||
    el.closest('nav, header, footer, aside')
  ) {
    return 'compact';
  }
  if ((tag === 'A' || tag === 'SPAN') && text.length <= 48) {
    return 'compact';
  }
  if (text.length <= 36 && !/[.!?。！？]/.test(text)) {
    const rect = el.getBoundingClientRect();
    if (rect.height > 0 && rect.height <= 36) {
      const display = getComputedStyle(el).display;
      if (display.includes('inline') || display.includes('flex') || tag === 'DIV' || tag === 'SPAN') {
        return 'compact';
      }
    }
  }
  return 'block';
}

function getScopeRoot(root: ParentNode, scope: TranslateScope): ParentNode {
  if (scope === 'content' && root === document.body) {
    return document.querySelector('main, article, [role="main"]') || document.body;
  }
  return root;
}

export function findTranslatableBlocks(
  root: ParentNode,
  targetLang: TargetLang,
  scope: TranslateScope = 'smart',
): ExtractedBlock[] {
  const results: ExtractedBlock[] = [];
  const seen = new Set<HTMLElement>();
  const scanRoot = getScopeRoot(root, scope);

  const tryAdd = (el: HTMLElement, requireDirectText: boolean) => {
    if (seen.has(el) || el.dataset.paralineState) return;
    if (isIgnoredElement(el, scope)) return;
    if (isBrandOrIconOnly(el)) return;
    let anc = el.parentElement;
    while (anc) {
      if (seen.has(anc) || anc.dataset.paralineState) return;
      anc = anc.parentElement;
    }
    if (hasNestedBlock(el)) return;
    if (requireDirectText && !hasDirectText(el)) return;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const text = extractCleanText(el);
    if (!isTranslatableText(text, targetLang)) return;

    if (requireDirectText && (el.tagName === 'DIV' || el.tagName === 'SPAN')) {
      if (el.querySelector('a, button') && text.length < 60) return;
    }

    const kind = classifyElement(el, text);
    seen.add(el);
    results.push({ el, text, kind });
  };

  // Pass 1: Semantic prose & headings
  scanRoot.querySelectorAll<HTMLElement>(PRIMARY_SELECTOR).forEach((el) => tryAdd(el, false));

  // Pass 2: Interactive links, buttons, TOC items, metadata spans & modern React/Next.js leaf divs
  if (scope !== 'content') {
    scanRoot.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR).forEach((el) => {
      const isControl =
        el.tagName === 'A' ||
        el.tagName === 'BUTTON' ||
        el.getAttribute('role') === 'button' ||
        el.getAttribute('role') === 'link' ||
        el.getAttribute('role') === 'tab';
      tryAdd(el, !isControl);
    });
  } else {
    scanRoot.querySelectorAll<HTMLElement>('div').forEach((el) => tryAdd(el, true));
  }

  return results;
}

export function findHoverCandidate(
  target: Element | null,
  targetLang: TargetLang,
  scope: TranslateScope,
): ExtractedBlock | null {
  let cur: HTMLElement | null = target instanceof HTMLElement ? target : null;
  for (let depth = 0; cur && depth < 6; depth++, cur = cur.parentElement) {
    if (cur === document.body || cur === document.documentElement) break;
    if (isIgnoredElement(cur, scope)) return null;
    if (isBrandOrIconOnly(cur)) return null;
    if (hasNestedBlock(cur)) continue;

    const isGoodTag =
      cur.matches(PRIMARY_SELECTOR) ||
      cur.tagName === 'A' ||
      cur.tagName === 'BUTTON' ||
      ((cur.tagName === 'DIV' || cur.tagName === 'SPAN') && hasDirectText(cur));
    if (!isGoodTag) continue;

    const text = extractCleanText(cur);
    if (!isTranslatableText(text, targetLang)) continue;
    if (text.length > 2200) continue;

    return { el: cur, text, kind: classifyElement(cur, text) };
  }
  return null;
}
