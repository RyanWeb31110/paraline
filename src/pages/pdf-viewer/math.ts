import katex from 'katex';
import 'katex/dist/katex.min.css';

export function typeset(root: HTMLElement) {
  for (const span of root.querySelectorAll<HTMLElement>('[data-math]')) {
    const expression = span.dataset.math!;
    const displayMode = expression.startsWith('$$') || expression.startsWith('\\[');
    const trim = displayMode || expression.startsWith('\\(') ? 2 : 1;
    katex.render(expression.slice(trim, -trim), span, { displayMode, trust: false, throwOnError: false, maxSize: 12, maxExpand: 500 });
    delete span.dataset.math;
  }
}
