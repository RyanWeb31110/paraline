import { paperSource, paperUrl } from '@/core/paper-links';

export function installPaperButtons() {
  if (!paperSource(location.hostname)) return;
  const scan = () => {
    const results = new Set<Element>();
    const arxiv = /(^|\.)arxiv\.org$/.test(location.hostname);
    const detail = arxiv && location.pathname.startsWith('/abs/');
    const primary = detail ? document.querySelector<HTMLAnchorElement>('a[aria-describedby="download-button-info"][href*="/pdf/"]')
      ?? document.querySelector<HTMLAnchorElement>('a[href*="/pdf/"]') : null;
    const seen = new Set<string>();
    for (const link of document.querySelectorAll<HTMLAnchorElement>('a[href]')) {
      const href = link.getAttribute('href')?.trim();
      const eligible = href && !href.startsWith('#') && (detail ? link === primary : !arxiv || link.pathname.startsWith('/pdf/'));
      const url = eligible ? paperUrl(link.href, !!link.closest('.gs_or_ggsm') && /\[PDF\]/i.test(link.textContent || '')) : undefined;
      const result = link.closest('.gs_r');
      const next = link.nextElementSibling as HTMLElement | null;
      const existing = next?.hasAttribute('data-paraline-paper') ? next : null;
      if (!url || seen.has(url) || (result && results.has(result)) || link.closest('[data-paraline-ignore]')) {
        existing?.remove();
        continue;
      }
      if (result) results.add(result);
      seen.add(url);
      if (existing?.dataset.paralinePaper === url) continue;
      existing?.remove();
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Paraline PDF';
      button.title = url;
      button.dataset.paralinePaper = url;
      button.dataset.paralineIgnore = '1';
      button.style.cssText = 'font:600 12px/1.6 system-ui;margin-inline:6px;padding:1px 7px;border:1px solid #c7d2fe;color:#4338ca;background:#eef2ff;border-radius:5px;cursor:pointer;white-space:nowrap';
      button.onclick = (event) => {
        event.stopPropagation();
        if (!event.isTrusted) return;
        const title = detail ? document.querySelector<HTMLMetaElement>('meta[name="citation_title"]')?.content : undefined;
        const author = detail ? Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="citation_author"]'), meta => meta.content).join('; ') : undefined;
        void chrome.runtime.sendMessage({ type: 'openPdfViewer', url, title, author });
      };
      link.after(button);
    }
  };
  scan();
  let timer = 0;
  new MutationObserver(() => {
    if (!timer) timer = window.setTimeout(() => { timer = 0; scan(); }, 300);
  }).observe(document.body, { childList: true, subtree: true, attributeFilter: ['href'] });
}
