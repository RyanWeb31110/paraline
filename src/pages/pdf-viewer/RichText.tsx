import { useLayoutEffect, useRef } from 'preact/hooks';
import DOMPurify from 'dompurify';
import { marked } from 'marked';

const mathPattern = /\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|\$[^$\n]+?\$/g;

export function RichText({ source, citations, locate, title }: {
  source: string;
  citations?: Set<string>;
  locate?: (page: number, passage: number) => void;
  title?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = container.current!;
    const math: string[] = [];
    const text = source.replace(mathPattern, expression => `\uE000${math.push(expression) - 1}\uE001`);
    const fragment = DOMPurify.sanitize(marked.parse(text, { async: false, breaks: true }), {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: ['p', 'br', 'hr', 'ul', 'ol', 'li', 'em', 'strong', 'del', 'pre', 'code', 'blockquote',
        'table', 'tr', 'td', 'th', 'thead', 'tbody', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'],
      ALLOWED_ATTR: [], ALLOW_DATA_ATTR: false,
    });
    if (!fragment) { root.textContent = source; return; }
    const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      const literal = node.parentElement?.closest('pre,code');
      const parts = node.data.split(/(\[\d+:\d+\]|\uE000\d+\uE001)/g);
      if (parts.length < 2) continue;
      node.replaceWith(...parts.map((part, index) => {
        if (index % 2 === 0) return part;
        const token = part.slice(1, -1);
        if (part.startsWith('[')) {
          if (literal || !citations?.has(token)) return part;
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = part;
          button.dataset.cite = token;
          button.title = title ?? '';
          return button;
        }
        const expression = math[Number(token)];
        if (!expression || literal) return expression ?? part;
        const span = document.createElement('span');
        span.textContent = expression;
        span.dataset.math = expression;
        return span;
      }));
    }
    root.replaceChildren(fragment);
    if (math.length) void import('./math').then(({ typeset }) => typeset(root));
  }, [source, citations, title]);
  return <div ref={container} class="markdown" onClick={event => {
    const token = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-cite]')?.dataset.cite;
    if (!token || !citations?.has(token)) return;
    const [page, passage] = token.split(':').map(Number);
    locate?.(page, passage);
  }} />;
}
