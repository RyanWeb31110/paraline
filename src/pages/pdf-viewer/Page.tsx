import { useEffect, useRef, useState } from 'preact/hooks';
import { TextLayer, type PDFDocumentProxy, type PDFPageProxy, type RenderTask } from 'pdfjs-dist';
import { box, extractPassages, type Passage, type Rect } from './document';
import type { Mark } from './library';
import type { RefObject } from 'preact';

export interface SelectionData {
  text: string;
  page: number;
  rects: Rect[];
  image?: string;
}

interface Props {
  pdf: PDFDocumentProxy;
  page: number;
  zoom: number;
  pane: RefObject<HTMLDivElement>;
  area: boolean;
  focused: Rect[];
  marks: Mark[];
  onSelect: (selection: SelectionData | null) => void;
  onError: (message: string) => void;
  onLocate: (page: number, passage: Passage) => void;
  onAspect?: (ratio: number) => void;
}

type View = ReturnType<PDFPageProxy['getViewport']>;

function project(view: View, rect: Rect) {
  const [left, top, right, bottom] = box(view.convertToViewportRectangle(rect));
  return { left, top, width: right - left, height: bottom - top };
}

function pdfRect(view: View, rect: Rect) {
  return box([...view.convertToPdfPoint(rect[0], rect[1]), ...view.convertToPdfPoint(rect[2], rect[3])]);
}

export function Page({ pdf, page, zoom, pane, area, focused, marks, onAspect, onSelect, onLocate, onError }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const start = useRef<number[]>([]);
  const [drag, setDrag] = useState<Rect>();
  const [width, setWidth] = useState(0);
  const [view, setView] = useState<View>();
  const [passages, setPassages] = useState<Passage[]>([]);

  useEffect(() => {
    const observer = new ResizeObserver(entries => setWidth(Math.floor(entries[0].contentRect.width)));
    observer.observe(pane.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let stale = false;
    pdf.getPage(page).then(async proxy => {
      const text = await proxy.getTextContent();
      if (stale) return;
      const items = extractPassages(text, proxy.view);
      setPassages(items);
    }).catch(error => { if (!stale) onError(String(error)); });
    return () => { stale = true; };
  }, [pdf, page]);

  useEffect(() => {
    if (!width) return;
    let task: RenderTask | undefined;
    let textLayer: TextLayer | undefined;
    let cancelled = false;
    const surface = canvas.current!;
    const container = layer.current!;
    pdf.getPage(page).then(async proxy => {
      if (cancelled) return;
      const base = proxy.getViewport({ scale: 1 });
      onAspect?.(base.width / base.height);
      const viewport = proxy.getViewport({ scale: zoom * width / base.width });
      const ratio = Math.min(2.5, Math.max(1.5, devicePixelRatio), Math.sqrt(16000000 / (viewport.width * viewport.height)));
      setView(viewport);
      surface.width = Math.round(viewport.width * ratio);
      surface.height = Math.round(viewport.height * ratio);
      task = proxy.render({ canvas: surface, viewport, transform: [ratio, 0, 0, ratio, 0, 0] });
      container.style.setProperty('--total-scale-factor', String(viewport.scale * proxy.userUnit));
      textLayer = new TextLayer({ container, viewport, textContentSource: proxy.streamTextContent() });
      await Promise.all([task.promise, textLayer.render()]);
    }).catch(error => { if (!cancelled) onError(String(error)); });
    return () => {
      cancelled = true;
      task?.cancel();
      textLayer?.cancel();
      container.replaceChildren();
    };
  }, [pdf, page, width, zoom]);

  useEffect(() => {
    const scroller = pane.current;
    if (!view || !focused.length || !scroller) return;
    const target = project(view, focused[0]);
    const offset = canvas.current!.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    scroller.scrollTo({ top: offset + target.top - scroller.clientHeight / 4, left: target.left - 35, behavior: 'instant' });
  }, [view, focused]);

  function point(event: PointerEvent) {
    const bounds = canvas.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(bounds.width, event.clientX - bounds.left)), Math.max(0, Math.min(bounds.height, event.clientY - bounds.top))];
  }

  function finish(event: PointerEvent) {
    if (!view || !canvas.current) return;
    const source = canvas.current;
    const bounds = source.getBoundingClientRect();
    if (area && start.current.length) {
      const rect = box([...start.current, ...point(event)]);
      start.current = [];
      setDrag(undefined);
      const [left, top, right, bottom] = rect;
      if (right - left < 6 || bottom - top < 6) return;
      const scale = source.width / bounds.width;
      const crop = document.createElement('canvas');
      const factor = Math.min(scale, 1800 / Math.max(right - left, bottom - top));
      crop.width = (right - left) * factor;
      crop.height = (bottom - top) * factor;
      crop.getContext('2d')!.drawImage(source, left * scale, top * scale, (right - left) * scale, (bottom - top) * scale, 0, 0, crop.width, crop.height);
      onSelect({ page, text: '', rects: [pdfRect(view, rect)], image: crop.toDataURL('image/png') });
      return;
    }
    const selection = window.getSelection();
    if (selection?.rangeCount && !selection.isCollapsed && layer.current?.contains(selection.getRangeAt(0).commonAncestorContainer)) {
      const rects = Array.from(selection.getRangeAt(0).getClientRects())
        .filter(rect => rect.width > 0 && rect.height > 0)
        .map(rect => pdfRect(view, [rect.left - bounds.left, rect.top - bounds.top, rect.right - bounds.left, rect.bottom - bounds.top]));
      const text = selection.toString().trim();
      if (text && rects.length) onSelect({ text, page, rects });
      return;
    }
    onSelect(null);
    const [horizontal, vertical] = view.convertToPdfPoint(event.clientX - bounds.left, event.clientY - bounds.top);
    const passage = passages.find(item => item.rects.some(([left, bottom, right, top]) => horizontal >= left && horizontal <= right && vertical >= bottom && vertical <= top));
    if (passage) onLocate(page, passage);
  }

  return <div class="paper-sheet" data-page={page} style={{ width: view?.width, height: view?.height }}
    onPointerDown={event => {
      if (!area || event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      start.current = point(event);
    }}
    onPointerMove={event => { if (area && start.current.length) setDrag(box([...start.current, ...point(event)])); }}
    onPointerCancel={() => { start.current = []; setDrag(undefined); }}
    onPointerUp={event => { if (event.button === 0) finish(event); }}>
    <canvas ref={canvas} />
    <div ref={layer} class={`paper-text ${area ? 'crosshair' : ''}`} />
    {view && passages.map(item => <i key={item.id} data-anchor={item.id} class="paper-anchor" style={project(view, item.rects[0])} />)}
    {view && marks.flatMap(mark => mark.rects.map(rect => <i class="paper-paint" style={{ ...project(view, rect), background: mark.color }} />))}
    {view && focused.map(rect => <i class="paper-paint focus" style={project(view, rect)} />)}
    {drag && <i class="paper-paint drag" style={{ left: drag[0], top: drag[1], width: drag[2] - drag[0], height: drag[3] - drag[1] }} />}
  </div>;
}

export function PageSlot(props: Props & { current: boolean }) {
  const slot = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [ratio, setRatio] = useState(1 / Math.SQRT2);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: props.pane.current, rootMargin: '70% 0px',
    });
    observer.observe(slot.current!);
    return () => observer.disconnect();
  }, []);
  return <div class="paper-slot" ref={slot} data-slot={props.page} style={{ aspectRatio: String(ratio), width: `${props.zoom * 100}%` }}>
    {(near || props.current) && <Page {...props} onAspect={setRatio} />}
  </div>;
}

function Thumbnail({ pdf, page }: { pdf: PDFDocumentProxy; page: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task: RenderTask | undefined;
    const surface = ref.current!;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      void pdf.getPage(page).then(proxy => {
        if (cancelled) return;
        const viewport = proxy.getViewport({ scale: 240 / proxy.getViewport({ scale: 1 }).width });
        surface.width = 240;
        surface.height = viewport.height;
        task = proxy.render({ canvas: surface, viewport });
        return task.promise;
      }).catch(() => {});
    });
    observer.observe(surface);
    return () => { cancelled = true; observer.disconnect(); task?.cancel(); };
  }, [pdf, page]);
  return <canvas ref={ref} width="120" height="156" />;
}

export function Navigation({ pdf, page, outline, go }: { pdf: PDFDocumentProxy; page: number; outline: boolean; go: (page: number) => void }) {
  type Items = NonNullable<Awaited<ReturnType<PDFDocumentProxy['getOutline']>>>;
  const [items, setItems] = useState<Items>([]);
  useEffect(() => { void pdf.getOutline().then(entries => setItems(entries ?? [])); }, [pdf]);
  const links = (entries: Items, level = 0) => entries.map((entry, index) => <div key={index}>
    <button style={{ paddingLeft: 8 + level * 10 }} onClick={async () => {
      const dest = typeof entry.dest === 'string' ? await pdf.getDestination(entry.dest) : entry.dest;
      if (dest) go(1 + (typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0])));
    }}>{entry.title}</button>
    {links(entry.items, level + 1)}
  </div>);
  return <nav class="paper-nav">
    {outline && items.length ? links(items) : Array.from({ length: pdf.numPages }, (_, index) =>
      <button key={index} class="thumbnail" aria-current={page === index + 1} onClick={() => go(index + 1)}>
        <Thumbnail pdf={pdf} page={index + 1} />{index + 1}
      </button>)}
  </nav>;
}
