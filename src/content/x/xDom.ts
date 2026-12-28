// Shared DOM discovery helpers for X (Twitter)
// Supports both Classic React-Native-Web X (with data-testid attributes)
// and New Tailwind X Web v2 (zero data-testid, native <textarea>, nested <article> quotes).

export const CLASSIC_TWEET_TEXT_SEL = '[data-testid="tweetText"]';
export const CLASSIC_TWEET_ARTICLE_SEL = 'article[data-testid="tweet"]';
export const CLASSIC_EDITOR_SEL = '[data-testid^="tweetTextarea_"][contenteditable="true"]';
export const CLASSIC_SEND_SEL = '[data-testid="tweetButton"], [data-testid="tweetButtonInline"]';
export const FILE_INPUT_SEL = 'input[data-testid="fileInput"], input[type="file"][accept*="image"]';

function isParalineOwned(el: Element): boolean {
  return Boolean(
    el.closest('[data-paraline-ignore], [data-paraline-x], .plx-tt-host, .plx-mr-host, .plx-art-fixed-host'),
  );
}

/**
 * Returns all tweet <article> elements on the page (both Classic and New Tailwind X).
 * In New X, quote tweets are nested <article> elements inside an outer <article>.
 */
export function findTweetArticles(root: ParentNode = document): HTMLElement[] {
  const classic = [...root.querySelectorAll<HTMLElement>(CLASSIC_TWEET_ARTICLE_SEL)];
  if (classic.length > 0) return classic;

  return [...root.querySelectorAll<HTMLElement>('article')].filter((art) => {
    if (isParalineOwned(art)) return false;
    return Boolean(
      art.querySelector('a[href*="/status/"], div[lang][dir="auto"], p[lang][dir="auto"], [role="group"]'),
    );
  });
}

/**
 * Returns true if `el` is a tweet text block in either Classic X or New Tailwind X.
 */
export function isTweetTextElement(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (el.matches(CLASSIC_TWEET_TEXT_SEL)) return true;
  if (!el.matches('div[lang][dir="auto"], p[lang][dir="auto"]')) return false;
  if (!el.closest('article')) return false;
  if (isParalineOwned(el)) return false;
  if (el.closest('[contenteditable="true"], button, [role="group"], nav, header, footer, a[href], [data-block="true"]')) {
    return false;
  }
  if (el.querySelector('article, div[lang][dir="auto"], p[lang][dir="auto"]')) return false;
  return true;
}

/**
 * Finds all tweet text elements across Classic X and New Tailwind X without duplicates.
 */
export function findTweetTextElements(root: ParentNode = document): HTMLElement[] {
  const out: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  // 1. Classic X: [data-testid="tweetText"]
  root.querySelectorAll<HTMLElement>(CLASSIC_TWEET_TEXT_SEL).forEach((el) => {
    if (!seen.has(el) && !isParalineOwned(el)) {
      seen.add(el);
      out.push(el);
    }
  });

  // 2. New Tailwind X: <div lang="..." dir="auto"> directly owned by an <article>
  const articles = root instanceof HTMLElement && root.tagName === 'ARTICLE'
    ? [root, ...root.querySelectorAll<HTMLElement>('article')]
    : [...root.querySelectorAll<HTMLElement>('article')];

  for (const article of articles) {
    if (isParalineOwned(article)) continue;
    // Skip articles that already have classic tweetText directly owned by them
    const hasOwnClassic = [...article.querySelectorAll<HTMLElement>(CLASSIC_TWEET_TEXT_SEL)].some(
      (el) => el.closest('article') === article,
    );
    if (hasOwnClassic) continue;

    article.querySelectorAll<HTMLElement>('div[lang][dir="auto"], p[lang][dir="auto"]').forEach((el) => {
      if (seen.has(el)) return;
      if (el.closest('article') !== article) return;
      if (!isTweetTextElement(el)) return;
      seen.add(el);
      out.push(el);
    });
  }

  return out;
}

/**
 * Checks whether `el` is inside any tweet text block (Classic or New X).
 */
export function isInsideTweetText(el: Element): boolean {
  if (el.closest(CLASSIC_TWEET_TEXT_SEL)) return true;
  let cur: Element | null = el;
  while (cur) {
    if (isTweetTextElement(cur)) return true;
    if (cur.tagName === 'ARTICLE') break;
    cur = cur.parentElement;
  }
  return false;
}

/**
 * Checks whether `container` contains any tweet text block (Classic or New X).
 */
export function containsTweetText(container: HTMLElement): boolean {
  if (container.querySelector(CLASSIC_TWEET_TEXT_SEL)) return true;
  const langEls = container.querySelectorAll('div[lang][dir="auto"], p[lang][dir="auto"]');
  for (const el of langEls) {
    if (isTweetTextElement(el)) return true;
  }
  return false;
}

/**
 * Finds the true engagement action bar ([role="group"] with reply/repost/like/bookmark/share buttons)
 * directly owned by `article`, ignoring media/video player [role="group"] wrappers.
 */
export function findTweetActionBar(article: HTMLElement): HTMLElement | null {
  const groups = [...article.querySelectorAll<HTMLElement>('[role="group"]')].filter(
    (g) => g.closest('article') === article && !isParalineOwned(g),
  );
  if (groups.length === 0) return null;

  // Prefer a [role="group"] that has no <video>, isn't a media wrapper, and contains engagement buttons (>= 3 buttons or reply/like/bookmark/share)
  const engagement = groups.filter((g) => {
    if (g.querySelector('video')) return false;
    const aria = (g.getAttribute('aria-label') || '').trim();
    if (/^(?:video|影片|视频|動画|동영상|image|圖片|图片|media|媒體|媒体)$/i.test(aria)) return false;
    const btns = g.querySelectorAll('button');
    if (btns.length >= 3) return true;
    return Boolean(
      g.querySelector(
        '[data-testid="reply"], [data-testid="like"], [data-testid="bookmark"], [data-testid="removeBookmark"], button[aria-label*="bookmark" i], button[aria-label*="書籤"], button[aria-label*="书签"], button[aria-label*="share" i], button[aria-label*="分享"]',
      ),
    );
  });

  if (engagement.length > 0) return engagement[engagement.length - 1];
  // Fallback: last non-video group
  const nonVideo = groups.filter((g) => !g.querySelector('video'));
  return nonVideo.length > 0 ? nonVideo[nonVideo.length - 1] : null;
}

/**
 * Returns the logical tweet scope (outer <article>, nested quote <article>, or classic quote card box)
 * that owns `el`.
 */
export function findTweetScope(el: HTMLElement): HTMLElement | null {
  const article = el.closest<HTMLElement>('article');
  if (!article) return null;

  // Classic X quote tweets live inside a div[role="link"] or [tabindex="0"] with [data-testid="User-Name"]
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== article) {
    const isClassicQuoteBox =
      (cur.getAttribute('role') === 'link' || cur.getAttribute('tabindex') === '0') &&
      Boolean(cur.querySelector('[data-testid="User-Name"]'));
    if (isClassicQuoteBox) return cur;
    cur = cur.parentElement;
  }

  // In New Tailwind X, quote tweets are nested <article> elements, so `el.closest('article')`
  // already isolates the inner quote tweet from the outer tweet.
  return article;
}

/**
 * Checks whether `el` is an X post/reply editor (Classic Draft.js contenteditable or New Tailwind <textarea>).
 */
export function isXEditorElement(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  if (isParalineOwned(el)) return false;
  if (el.matches(CLASSIC_EDITOR_SEL)) return true;
  if (el.tagName === 'TEXTAREA') {
    const ta = el as HTMLTextAreaElement;
    if (ta.readOnly || ta.disabled) return false;
    return findComposerForNode(el) !== null;
  }
  if (el.getAttribute('contenteditable') === 'true' && el.getAttribute('role') === 'textbox') {
    return findComposerForNode(el) !== null;
  }
  return false;
}

/**
 * Reads plain text from either a native <textarea> or a Draft.js contenteditable editor.
 */
export function getXEditorText(ed: HTMLElement): string {
  if (ed instanceof HTMLTextAreaElement || ed instanceof HTMLInputElement) {
    return (ed.value || '').replace(/\u200B/g, '');
  }
  const blocks = ed.querySelectorAll<HTMLElement>('[data-block="true"]');
  const draft = blocks.length
    ? Array.from(blocks, (block) => block.textContent ?? '').join('\n')
    : ed.innerText || ed.textContent || '';
  return draft.replace(/\u200B/g, '');
}

/**
 * Finds all post/reply editor elements inside a composer container.
 */
export function findEditorsInComposer(comp: HTMLElement): HTMLElement[] {
  const classic = [...comp.querySelectorAll<HTMLElement>(CLASSIC_EDITOR_SEL)].filter((el) => !isParalineOwned(el));
  if (classic.length > 0) return classic;

  const textareas = [...comp.querySelectorAll<HTMLTextAreaElement>('textarea')].filter(
    (ta) => !ta.readOnly && !ta.disabled && !isParalineOwned(ta),
  );
  if (textareas.length > 0) return textareas;

  return [...comp.querySelectorAll<HTMLElement>('[contenteditable="true"][role="textbox"]')].filter(
    (el) => !isParalineOwned(el),
  );
}

function isMediaTileButton(btn: HTMLButtonElement, comp: HTMLElement): boolean {
  let cur: HTMLElement | null = btn.parentElement;
  for (let i = 0; cur && cur !== comp && i < 4; i++, cur = cur.parentElement) {
    if (cur.querySelector('img[src^="blob:"], img[src^="data:image/"]')) return true;
  }
  return false;
}

/**
 * Finds the primary submit (Post / Reply / 貼文 / 回覆) button inside a composer container.
 * Works across Classic X (data-testid) and New Tailwind X (locale-agnostic structural detection).
 */
export function findSendButtonInComposer(comp: HTMLElement): HTMLElement | null {
  const classic = comp.querySelector<HTMLElement>(CLASSIC_SEND_SEL);
  if (classic) return classic;

  // In New Tailwind X, the toolbar ends with the submit <button>:
  // - non-empty visible text (icon toolbar buttons all have empty text + aria-label)
  // - no <svg> child (unlike "Tag people" / "Add description" media buttons)
  // - not inside a blob: image tile (unlike "Edit" / "Retry" / "Remove")
  // - last matching button in DOM order inside the composer
  const buttons = [...comp.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !isParalineOwned(b));
  for (let i = buttons.length - 1; i >= 0; i--) {
    const b = buttons[i];
    const txt = (b.innerText || b.textContent || '').trim();
    if (!txt || txt.length > 32) continue;
    if (b.querySelector('svg')) continue;
    if (isMediaTileButton(b, comp)) continue;
    return b;
  }
  return null;
}

function isXArticleEditorPage(): boolean {
  try {
    return /^\/(?:compose\/articles|i\/articles|articles\/edit)\b/i.test(location.pathname);
  } catch {
    return false;
  }
}

function isValidNewComposerContainer(cur: HTMLElement): boolean {
  if (cur.tagName === 'MAIN' || cur.tagName === 'BODY' || cur.tagName === 'HTML') return false;
  if (cur.querySelector('main, header[role="banner"], nav[role="navigation"]')) return false;
  // Never hijack X Articles long-form editor (allow tweet modal dialogs opened over it)
  if (isXArticleEditorPage() && !cur.closest('[role="dialog"]')) return false;
  // Exclude profile edit / login / search forms that also contain inputs + textareas
  if (cur.querySelector('input[type="text"], input[type="email"], input[type="password"], input[type="search"]')) {
    return false;
  }
  const editor = cur.querySelector<HTMLElement>(
    'textarea:not([readonly]):not([disabled]), [contenteditable="true"][role="textbox"]',
  );
  if (!editor) return false;

  const fileInput = cur.querySelector<HTMLInputElement>(FILE_INPUT_SEL);
  if (!fileInput) return false;

  // Ensure it actually has a composer toolbar (multiple buttons + submit button)
  const btnCount = cur.querySelectorAll('button').length;
  if (btnCount < 3) return false;

  const sendBtn = findSendButtonInComposer(cur);
  if (!sendBtn) return false;

  // In X tweet/reply composers, the submit button sits below the text editor;
  // in X Articles editor, the Publish button sits in the top header ABOVE the editor.
  const edRect = editor.getBoundingClientRect();
  const btnRect = sendBtn.getBoundingClientRect();
  if (edRect.height > 0 && btnRect.height > 0 && btnRect.bottom < edRect.top - 8) {
    return false;
  }
  // Never inject pill buttons into a vertical-column wrapper around a header button
  try {
    const parentCs = sendBtn.parentElement ? getComputedStyle(sendBtn.parentElement) : null;
    if (parentCs && (parentCs.display === 'flex' || parentCs.display === 'inline-flex') && parentCs.flexDirection.startsWith('column')) {
      return false;
    }
  } catch {}

  return true;
}

/**
 * Walks up from any node inside a composer to return the tightest composer container.
 */
export function findComposerForNode(node: Element | null): HTMLElement | null {
  if (!node) return null;
  let cur: HTMLElement | null = node as HTMLElement;
  for (let i = 0; cur && i < 16; i++, cur = cur.parentElement) {
    if (cur.querySelector(CLASSIC_EDITOR_SEL) && cur.querySelector(CLASSIC_SEND_SEL)) {
      return cur;
    }
    if (isValidNewComposerContainer(cur)) {
      return cur;
    }
  }
  return null;
}

/**
 * Finds all active post/reply composer containers on the page (Classic X + New Tailwind X).
 */
export function findAllComposers(root: ParentNode = document): HTMLElement[] {
  const out: HTMLElement[] = [];
  const seen = new Set<HTMLElement>();

  // 1. Classic X via send buttons
  root.querySelectorAll<HTMLElement>(CLASSIC_SEND_SEL).forEach((btn) => {
    const comp = findComposerForNode(btn);
    if (comp && !seen.has(comp)) {
      seen.add(comp);
      out.push(comp);
    }
  });

  // 2. New Tailwind X via composer file inputs
  root.querySelectorAll<HTMLInputElement>(FILE_INPUT_SEL).forEach((input) => {
    const comp = findComposerForNode(input);
    if (comp && !seen.has(comp)) {
      seen.add(comp);
      out.push(comp);
    }
  });

  return out;
}

function isInsideQuotedTweetCard(img: HTMLImageElement): boolean {
  if (img.closest('article')) return true;
  // Classic X quote-tweet card inside composer [data-testid="attachments"] is a div with author avatar + User-Name / tweetText
  const boundary = img.closest<HTMLElement>('[data-testid="attachments"], [role="dialog"], main') || document.body;
  let cur: HTMLElement | null = img.parentElement;
  for (let depth = 0; cur && cur !== boundary && depth < 8; depth++, cur = cur.parentElement) {
    if (
      cur.querySelector('[data-testid="User-Name"], [data-testid="tweetText"], img[src*="profile_images"]') &&
      !cur.querySelector('input[type="file"], textarea, [data-testid^="tweetTextarea_"]')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Checks if `el` is an uploaded attachment preview image inside a composer (never a profile avatar, emoji, or quoted tweet photo).
 */
export function isComposerAttachmentImage(img: HTMLImageElement, insideExplicitAttachments = false): boolean {
  if (isParalineOwned(img)) return false;
  // Never pick up images belonging to a quoted tweet card inside a quote-composer
  if (isInsideQuotedTweetCard(img)) return false;
  const src = img.getAttribute('src') || img.currentSrc || '';
  if (!src) return false;
  if (/twimg\.com\/(?:emoji|profile_images|profile_banners)/i.test(src)) return false;
  if (src.startsWith('blob:') || src.startsWith('data:image/')) {
    return true;
  }
  if (!insideExplicitAttachments) return false;
  if (/pbs\.twimg\.com\/media/i.test(src)) return true;
  const r = img.getBoundingClientRect();
  return r.width >= 48 && r.height >= 48;
}

function isHorizontalContainer(el: HTMLElement | null): boolean {
  if (!el) return false;
  try {
    const cs = getComputedStyle(el);
    if (cs.display === 'flex' || cs.display === 'inline-flex') {
      return cs.flexDirection === 'row' || cs.flexDirection === 'row-reverse';
    }
    if (cs.display === 'grid' || cs.display === 'inline-grid') {
      const cols = cs.gridTemplateColumns.trim().split(/\s+/).filter(Boolean);
      return cols.length > 1;
    }
  } catch {}
  return false;
}

/**
 * Finds the media attachments container inside a composer scope.
 * Classic X: [data-testid="attachments"]
 * New Tailwind X: tightest vertical-flow ancestor of all blob:/data: attachment previews that doesn't wrap the editor, quoted tweet, or toolbar.
 */
export function findAttachmentsContainer(scope: HTMLElement): HTMLElement | null {
  const classic = scope.querySelector<HTMLElement>('[data-testid="attachments"]');
  if (classic) return classic;

  const imgs = [...scope.querySelectorAll<HTMLImageElement>('img')].filter((img) =>
    isComposerAttachmentImage(img, false),
  );
  if (imgs.length === 0) return null;

  // Compute lowest common ancestor of all attachment images inside `scope`
  let lca: HTMLElement | null = imgs[0].parentElement;
  while (lca && lca !== scope) {
    if (imgs.every((img) => lca!.contains(img))) break;
    lca = lca.parentElement;
  }
  if (!lca || lca === scope) return null;

  const editors = findEditorsInComposer(scope);
  const fileInput = scope.querySelector(FILE_INPUT_SEL);
  const sendBtn = findSendButtonInComposer(scope);

  // Ascend to include the media section wrapper (e.g. "Tag people" / "Add description" row)
  // while stopping strictly before any ancestor that also wraps the editor, quoted tweet, fileInput, or submit button,
  // and ensuring the final anchor's parent is NOT a horizontal flex/grid row (which would place the bar side-by-side).
  let cur: HTMLElement = lca;
  while (cur.parentElement && cur.parentElement !== scope) {
    const parent = cur.parentElement;
    if (editors.some((ed) => parent.contains(ed))) break;
    if (fileInput && parent.contains(fileInput)) break;
    if (sendBtn && parent.contains(sendBtn)) break;
    if (parent.querySelector('article')) break;
    // Stop if moving up would make our new parent a horizontal row (like [avatar, rightColumn])
    if (isHorizontalContainer(parent.parentElement) && !isHorizontalContainer(parent)) {
      cur = parent;
      break;
    }
    cur = parent;
  }

  // Final safety check: never insert a full-width reorder bar as a sibling inside a horizontal flex/grid row
  if (isHorizontalContainer(cur.parentElement)) {
    return null;
  }
  return cur;
}
