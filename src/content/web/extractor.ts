import { isLikelyTargetLang } from '@/core/parsers';
import type { TargetLang, TranslateScope } from '@/core/types';

export type ElementKind = 'block' | 'heading' | 'compact' | 'nav-item' | 'toc-item';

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

/**
 * Detects screen-reader-only / visually-hidden elements (e.g., Tailwind `.sr-only` "(opens in a new window)")
 * so they are never extracted into translated button/link text.
 */
export function isVisuallyHidden(el: HTMLElement): boolean {
  const cls = typeof el.className === 'string' ? el.className : '';
  if (/(?:^|\s)(?:sr-only|visually-hidden|screen-reader-text|cdk-visually-hidden)(?:\s|$)/i.test(cls)) {
    return true;
  }
  try {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    if (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)') return true;
    const w = parseFloat(cs.width);
    const h = parseFloat(cs.height);
    if (w <= 1 && h <= 1 && cs.overflow === 'hidden' && cs.position === 'absolute') return true;
  } catch {}
  return false;
}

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
    if (scope === 'content' && (cur.tagName === 'NAV' || cur.tagName === 'HEADER' || cur.tagName === 'FOOTER' || cur.tagName === 'ASIDE')) {
      return true;
    }
    if (scope === 'smart' && cur.tagName === 'FOOTER') {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function isBrandOrIconOnly(el: HTMLElement): boolean {
  const aria = (el.getAttribute('aria-label') || '').toLowerCase();
  if (aria.includes('home') || aria.includes('logo')) return true;
  if (el.tagName === 'A') {
    const href = el.getAttribute('href') || '';
    if ((href === '/' || href === '#') && el.closest('header, nav') && el.querySelector('svg, img')) {
      const txt = extractCleanText(el);
      if (txt.length <= 16) return true;
    }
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
    if (isVisuallyHidden(elem)) return;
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

function isTopNavItem(el: HTMLElement): boolean {
  if (el.closest('header, [role="banner"]')) return true;
  const nav = el.closest('nav, [role="navigation"]');
  if (!nav) return false;
  const nr = nav.getBoundingClientRect();
  // Horizontal top navbar is wide and short; vertical sidebar TOC is narrow and tall
  return nr.width > 360 && nr.height > 0 && nr.height <= 120;
}

function isSidebarTocItem(el: HTMLElement): boolean {
  if (el.closest('aside')) return true;
  const nav = el.closest('nav, [role="navigation"]');
  if (nav) {
    const nr = nav.getBoundingClientRect();
    if (nr.height > 120 || nr.width <= 360) return true;
  }
  const href = el.tagName === 'A' ? el.getAttribute('href') || '' : el.querySelector('a')?.getAttribute('href') || '';
  if (href.startsWith('#') && href.length > 1) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.width <= 320) return true;
  }
  return false;
}

export function classifyElement(el: HTMLElement, text: string): ElementKind {
  const tag = el.tagName;
  if (tag === 'H1' || tag === 'H2' || tag === 'H3') return 'heading';
  if (tag === 'H4') {
    const fs = parseFloat(getComputedStyle(el).fontSize || '16');
    if (fs >= 20) return 'heading';
  }
  if (isTopNavItem(el)) {
    // Pill / CTA buttons with icons or visible fill/border (e.g. "Log in ∨", "Try ChatGPT ↗") stay inline compact
    try {
      const cs = getComputedStyle(el);
      const hasVisibleBg =
        cs.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
        cs.backgroundColor !== 'transparent';
      const hasVisibleBorder =
        parseFloat(cs.borderTopWidth || '0') > 0 && cs.borderTopStyle !== 'none';
      if (el.querySelector('svg') || hasVisibleBg || hasVisibleBorder) {
        return 'compact';
      }
    } catch {
      if (el.querySelector('svg')) return 'compact';
    }
    return 'nav-item';
  }
  if (isSidebarTocItem(el)) {
    return 'toc-item';
  }
  if (
    tag === 'BUTTON' ||
    tag === 'TIME' ||
    el.getAttribute('role') === 'button' ||
    el.getAttribute('role') === 'tab' ||
    el.closest('footer')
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
    if (isVisuallyHidden(el)) return;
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

  // Pass 2: Interactive links, buttons, top navbar items, left TOC items, metadata spans & leaf divs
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
    if (isVisuallyHidden(cur)) return null;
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
