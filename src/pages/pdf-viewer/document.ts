import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

export type Rect = [number, number, number, number];
export interface Passage {
  id: number;
  orig: string;
  rects: Rect[];
}
export type PageText = Awaited<ReturnType<PDFPageProxy['getTextContent']>>;
type Word = { left: number; right: number; baseline: number; height: number; str: string };

function paragraphs(words: Word[]): Omit<Passage, 'id'>[] {
  const lines: Word[] = [];
  for (const word of words.sort((first, second) => Math.abs(second.baseline - first.baseline) > 3
    ? second.baseline - first.baseline : first.left - second.left)) {
    const prev = lines.at(-1);
    if (!prev || Math.abs(prev.baseline - word.baseline) > 3) {
      lines.push({ ...word });
    } else {
      prev.str += (word.left - prev.right > 1 ? ' ' : '') + word.str;
      prev.right = Math.max(prev.right, word.right);
      prev.height = Math.max(prev.height, word.height);
    }
  }
  const result: Omit<Passage, 'id'>[] = [];
  let previous: Word | undefined;
  for (const line of lines) {
    const last = result.at(-1);
    if (!last || !previous || previous.baseline - line.baseline > previous.height * 1.75 ||
        Math.abs(line.height - previous.height) > 2 || last.orig.length > 510 ||
        (line.left > previous.left + 8 && /[.!?。]$/.test(previous.str))) {
      result.push({ orig: line.str, rects: [] });
    } else {
      last.orig = last.orig.endsWith('-') ? last.orig.slice(0, -1) + line.str : `${last.orig} ${line.str}`;
    }
    result.at(-1)!.rects.push([line.left, line.baseline - line.height * 0.2, line.right, line.baseline + line.height * 0.85]);
    previous = line;
  }
  return result;
}

export function extractPassages(text: PageText, view: number[]): Passage[] {
  const words: Word[] = [];
  for (const item of text.items) {
    if (!('str' in item) || !item.str.trim()) continue;
    const [horizontal, skew, , , left, baseline] = item.transform;
    if (Math.abs(skew) > Math.abs(horizontal) * 0.5) continue;
    words.push({ left, right: left + item.width, baseline, height: item.height || 10, str: item.str.trim() });
  }
  const middle = (view[0] + view[2]) / 2;
  const wide = words.filter(word => word.left < middle - 16 && word.right > middle + 16);
  const left = words.filter(word => word.right <= middle + 10);
  const right = words.filter(word => word.left >= middle - 10);
  let groups = [words];
  if (view[2] - view[0] > 400 && left.length >= 16 && right.length >= 16 && wide.length < words.length * 0.14) {
    const top = Math.max(...right.map(word => word.baseline)) - 12;
    const header = new Set(wide.filter(word => word.baseline >= top));
    groups = [[...header], words.filter(word => !header.has(word) && word.left < middle), words.filter(word => word.left >= middle)];
  }
  return groups.flatMap(paragraphs).map((entry, index) => ({ ...entry, id: index + 1 }));
}

export interface Source { page: number; id: number; orig: string }

export async function readPaper(pdf: PDFDocumentProxy, signal: AbortSignal, progress: (page: number) => void) {
  const sources: Source[] = [];
  for (let page = 1; page <= pdf.numPages; page++) {
    signal.throwIfAborted();
    progress(page);
    const proxy = await pdf.getPage(page);
    const passages = extractPassages(await proxy.getTextContent(), proxy.view);
    for (const { id, orig } of passages) sources.push({ page, id, orig });
  }
  return sources;
}

export function contextFor(sources: Source[], question: string, budget = 48000) {
  const all = sources.map(({ page, id, orig }) => `[${page}:${id}] ${orig}`);
  if (all.join('\n').length <= budget) return all.join('\n');
  const terms = new Set(question.toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\d]{2,}/gu) || []);
  const ranked = all.map((line, index) => {
    const lower = line.toLowerCase();
    const score = [...terms].reduce((sum, term) => sum + Number(lower.includes(term)), 0);
    return { index, score };
  });
  const chosen = new Set<number>();
  let length = 0;
  function include(index: number) {
    if (chosen.has(index) || !all[index] || length + all[index].length + 1 > budget) return;
    chosen.add(index);
    length += all[index].length + 1;
  }
  include(0);
  include(all.length - 1);
  if (terms.size) {
    for (const { index, score } of ranked.sort((first, second) => second.score - first.score)) {
      if (!score || length > budget * 0.7) break;
      include(index);
      include(index + 1);
    }
  }
  for (let step = 2; step <= all.length * 2 && length < budget; step *= 2) {
    for (let offset = 1; offset < step; offset += 2) include(Math.floor(offset * all.length / step));
  }
  return [...chosen].sort((first, second) => first - second).map(index => all[index]).join('\n');
}

export function box(coords: number[]): Rect {
  return [Math.min(coords[0], coords[2]), Math.min(coords[1], coords[3]), Math.max(coords[0], coords[2]), Math.max(coords[1], coords[3])];
}

export function transcriptionText(content: string, formula: boolean) {
  const text = content.trim().replace(/^```[^\n]*\n|\n```$/g, '').trim();
  if (formula) {
    for (const [start, end] of [['$$', '$$'], ['\\[', '\\]'], ['\\(', '\\)'], ['$', '$']]) {
      if (text.startsWith(start) && text.endsWith(end) && text.length > start.length + end.length) {
        return text.slice(start.length, -end.length).trim();
      }
    }
  }
  return text;
}

export function download(name: string, content: Blob | string, type = 'text/markdown') {
  const anchor = document.createElement('a');
  anchor.href = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type }) : content);
  anchor.download = name.replace(/[/\\:*?"<>|]/g, '_');
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1500);
}
