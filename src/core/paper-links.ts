export function paperUrl(raw: string, allowUnknown = false): string | undefined {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
    const host = url.hostname;
    if (/(^|\.)arxiv\.org$/.test(host) && /^\/(abs|pdf|html)\/.+/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/^\/(abs|html)\//, '/pdf/');
    } else if (host === 'openreview.net' && /^\/(forum|pdf)$/.test(url.pathname) && url.searchParams.has('id')) {
      url.pathname = '/pdf';
    } else if (host === 'aclanthology.org' && /^\/[\w.-]+\.\d+\/?$/.test(url.pathname)) {
      url.pathname = url.pathname.replace(/\/?$/, '.pdf');
    } else if (host === 'huggingface.co' && /^\/papers\/\d{4}\.\d+(v\d+)?$/.test(url.pathname)) {
      return `https://arxiv.org/pdf/${url.pathname.split('/').pop()}`;
    } else if (!allowUnknown && !/\.pdf$/i.test(url.pathname)) return;
    return url.href;
  } catch {
    return;
  }
}

export function paperSource(host: string) {
  return /(^|\.)(arxiv\.org|openreview\.net|aclanthology\.org|thecvf\.com|mlr\.press|neurips\.cc|semanticscholar\.org|biorxiv\.org|medrxiv\.org|huggingface\.co)$/.test(host) ||
    /^scholar\.google\.(?:[a-z]{2,3}|(?:co|com)\.[a-z]{2})$/.test(host);
}
