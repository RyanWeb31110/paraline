import { useEffect, useRef, useState } from 'preact/hooks';
import * as pdfjsLib from 'pdfjs-dist';
import { createTranslator } from '@/core/i18n';
import { SUPPORTED_LANGS } from '@/core/languages';
import { loadSettings, onSettingsChanged } from '@/core/storage';
import type { TargetLang, UiLang } from '@/core/types';

// Point PDF.js worker to the extension's bundled worker file
pdfjsLib.GlobalWorkerOptions.workerSrc =
  typeof chrome !== 'undefined' && chrome.runtime?.getURL
    ? chrome.runtime.getURL('pdf.worker.min.mjs')
    : './pdf.worker.min.mjs';

interface ParagraphBlock {
  id: number;
  orig: string;
  trans: string;
  loading: boolean;
  cached?: boolean;
}

interface PdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  hasEOL?: boolean;
}

function groupLinesToParagraphs(lines: Array<{ y: number; text: string }>): string[] {
  const paragraphs: string[] = [];
  let buf = '';
  let prevY: number | null = null;
  for (const ln of lines) {
    const gap = prevY !== null ? Math.abs(prevY - ln.y) : 0;
    if (buf && (gap > 20 || buf.length > 520)) {
      paragraphs.push(buf.trim());
      buf = ln.text;
    } else if (buf && buf.endsWith('-')) {
      buf = buf.slice(0, -1) + ln.text;
    } else {
      buf = buf ? `${buf} ${ln.text}` : ln.text;
    }
    prevY = ln.y;
  }
  if (buf.trim()) paragraphs.push(buf.trim());
  return paragraphs.filter((p) => p.length >= 6);
}

function buildLinesFromItems(items: Array<{ x: number; y: number; str: string }>): Array<{ y: number; text: string }> {
  // Sort top-to-bottom (descending PDF Y), then left-to-right (ascending X)
  const sorted = [...items].sort((a, b) => {
    if (Math.abs(a.y - b.y) > 4) return b.y - a.y;
    return a.x - b.x;
  });
  const lines: Array<{ y: number; text: string }> = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= 4) {
      last.text += (last.text.endsWith('-') ? '' : ' ') + it.str;
    } else {
      lines.push({ y: it.y, text: it.str });
    }
  }
  return lines;
}

function groupTextItemsIntoParagraphs(rawItems: PdfTextItem[], pageWidth: number): string[] {
  // Filter out empty items and 90-degree rotated margin watermarks (e.g. arXiv vertical side stamps)
  const items: Array<{ x: number; xEnd: number; y: number; str: string }> = [];
  for (const item of rawItems) {
    const str = (item.str || '').trim();
    if (!str) continue;
    const t = item.transform || [1, 0, 0, 1, 0, 0];
    // Rotated vertical text has |skew| > 0.5 * |scaleX|
    if (Math.abs(t[1]) > Math.abs(t[0]) * 0.5) continue;
    const x = t[4] ?? 0;
    const y = Math.round((t[5] ?? 0) / 3) * 3;
    const w = item.width ?? 0;
    items.push({ x, xEnd: x + w, y, str });
  }
  if (items.length === 0) return [];

  // Detect 2-column academic papers (e.g. ACL / CVPR / IEEE) cleanly
  const midX = pageWidth * 0.5;
  const crossing = items.filter((it) => it.x < midX - 18 && it.xEnd > midX + 18);
  const leftItems = items.filter((it) => it.xEnd <= midX + 12);
  const rightItems = items.filter((it) => it.x >= midX - 12);

  const isTwoColumn =
    pageWidth > 400 &&
    leftItems.length >= 16 &&
    rightItems.length >= 16 &&
    crossing.length < items.length * 0.14;

  if (isTwoColumn) {
    // Keep full-width top header/title/abstract items above the columns intact, then left col, then right col
    const topBandY = Math.max(
      ...rightItems.map((i) => i.y),
      0,
    );
    const fullTop = crossing.filter((it) => it.y >= topBandY - 12);
    const colItems = items.filter((it) => !fullTop.includes(it));
    const colLeft = colItems.filter((it) => it.x < midX);
    const colRight = colItems.filter((it) => it.x >= midX);
    return [
      ...groupLinesToParagraphs(buildLinesFromItems(fullTop)),
      ...groupLinesToParagraphs(buildLinesFromItems(colLeft)),
      ...groupLinesToParagraphs(buildLinesFromItems(colRight)),
    ];
  }

  return groupLinesToParagraphs(buildLinesFromItems(items));
}

export function PdfViewerApp() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const portRef = useRef<chrome.runtime.Port | null>(null);
  const reqSeqRef = useRef(1);
  const activeRunRef = useRef(0);

  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [docName, setDocName] = useState('');
  const [pageNum, setPageNum] = useState(1);
  const [numPages, setNumPages] = useState(0);
  const [scale, setScale] = useState(1.25);
  const [urlInput, setUrlInput] = useState('');
  const [targetLang, setTargetLang] = useState<TargetLang>('zh-CN');
  const [uiLang, setUiLang] = useState<UiLang>('auto');
  const [paragraphs, setParagraphs] = useState<ParagraphBlock[]>([]);
  const [engineLabel, setEngineLabel] = useState('');
  const [status, setStatus] = useState('');
  const [translating, setTranslating] = useState(false);

  const t = createTranslator(uiLang);

  function cancelActiveTranslation() {
    activeRunRef.current++;
    setTranslating(false);
    setParagraphs((prev) => prev.map((p) => (p.loading ? { ...p, loading: false } : p)));
    try {
      portRef.current?.postMessage({ type: 'cancel' });
      portRef.current?.disconnect();
    } catch {}
    portRef.current = null;
  }

  useEffect(() => {
    void loadSettings().then((s) => {
      setTargetLang(s.targetLang);
      setUiLang(s.uiLang);
    });
    const unsub = onSettingsChanged((s) => setUiLang(s.uiLang));
    const params = new URLSearchParams(location.search);
    const initialUrl = params.get('url');
    if (initialUrl) {
      setUrlInput(initialUrl);
      void openFromUrl(initialUrl);
    }
    return () => {
      unsub();
      try {
        portRef.current?.disconnect();
      } catch {}
    };
  }, []);

  async function openPdfData(data: Uint8Array | string, name: string) {
    cancelActiveTranslation();
    setStatus(t('pdfParsing'));
    try {
      const task = typeof data === 'string' ? pdfjsLib.getDocument(data) : pdfjsLib.getDocument({ data });
      const doc = await task.promise;
      setPdfDoc(doc);
      setDocName(name);
      setNumPages(doc.numPages);
      setPageNum(1);
      setStatus('');
    } catch (err) {
      setStatus(t('pdfLoadFailed', { err: (err as Error).message || String(err) }));
    }
  }

  async function openFromUrl(rawUrl: string) {
    const clean = rawUrl.trim();
    if (!clean) return;
    setStatus(t('pdfFetching'));
    try {
      const origin = new URL(clean).origin + '/*';
      await chrome.permissions.request({ origins: [origin] }).catch(() => {});
      const res = await fetch(clean);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      await openPdfData(buf, clean.split('/').pop() || 'remote.pdf');
    } catch (err) {
      setStatus(t('pdfLoadFailed', { err: (err as Error).message || String(err) }));
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    await openPdfData(buf, file.name);
  }

  // 1. Render PDF canvas (zooming NEVER wipes extracted/translated paragraphs!)
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;
    (async () => {
      const page = await pdfDoc.getPage(pageNum);
      if (cancelled) return;
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        if (ctx) {
          renderTask = page.render({ canvas, canvasContext: ctx, viewport });
          await renderTask.promise.catch(() => {});
        }
      }
    })();
    return () => {
      cancelled = true;
      try {
        renderTask?.cancel();
      } catch {}
    };
  }, [pdfDoc, pageNum, scale]);

  // 2. Extract paragraphs & auto-restore cached translations for current page + targetLang
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    cancelActiveTranslation();
    setEngineLabel('');
    setStatus('');

    (async () => {
      const page = await pdfDoc.getPage(pageNum);
      if (cancelled) return;
      const baseViewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      if (cancelled) return;
      const grouped = groupTextItemsIntoParagraphs(
        textContent.items as PdfTextItem[],
        baseViewport.width,
      );
      const blocks: ParagraphBlock[] = grouped.map((orig, idx) => ({
        id: idx + 1,
        orig,
        trans: '',
        loading: false,
      }));
      setParagraphs(blocks);

      // Auto-restore cached translations for this page (0ms, 0 token)
      if (blocks.length > 0) {
        try {
          const res = (await chrome.runtime.sendMessage({
            type: 'lookupCache',
            domain: 'pdf',
            targetLang,
            items: blocks.map((b) => ({ id: b.id, text: b.orig })),
          })) as { ok?: boolean; engine?: string; hits?: Record<string, string> } | undefined;
          if (cancelled || !res?.ok || !res.hits) return;
          const hitKeys = Object.keys(res.hits);
          if (hitKeys.length > 0) {
            if (res.engine) setEngineLabel(res.engine);
            setParagraphs((prev) =>
              prev.map((p) => {
                const hit = res.hits?.[String(p.id)];
                return hit ? { ...p, trans: hit, cached: true } : p;
              }),
            );
          }
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, targetLang]);

  function translateCurrentPage(skipCache = false) {
    if (!paragraphs.length) return;
    cancelActiveTranslation();

    const runId = ++activeRunRef.current;
    const targets = skipCache ? paragraphs : paragraphs.filter((p) => !p.trans.trim());
    if (targets.length === 0) return;

    const targetIdSet = new Set(targets.map((p) => p.id));
    setTranslating(true);
    setStatus('');
    setParagraphs((prev) =>
      prev.map((p) =>
        targetIdSet.has(p.id)
          ? { ...p, trans: skipCache ? '' : p.trans, loading: true, cached: false }
          : p,
      ),
    );

    // Split into fast mini-batches (max 5 paragraphs / 1400 chars per batch) so first paragraphs stream immediately!
    const batches: Array<Array<{ id: number; text: string }>> = [];
    let cur: Array<{ id: number; text: string }> = [];
    let curChars = 0;
    for (const p of targets) {
      if (cur.length >= 5 || (cur.length > 0 && curChars + p.orig.length > 1400)) {
        batches.push(cur);
        cur = [];
        curChars = 0;
      }
      cur.push({ id: p.id, text: p.orig });
      curChars += p.orig.length;
    }
    if (cur.length) batches.push(cur);

    let port: chrome.runtime.Port;
    try {
      port = chrome.runtime.connect({ name: 'paraline-batch' });
      portRef.current = port;
    } catch (err) {
      setTranslating(false);
      setParagraphs((prev) => prev.map((p) => ({ ...p, loading: false })));
      setStatus(String((err as Error)?.message || err));
      return;
    }

    const inFlight = new Map<number, number[]>();
    let nextBatchIdx = 0;
    const MAX_CONCURRENT = 2;

    const pump = () => {
      if (activeRunRef.current !== runId) return;
      while (inFlight.size < MAX_CONCURRENT && nextBatchIdx < batches.length) {
        const items = batches[nextBatchIdx++];
        const req = reqSeqRef.current++;
        inFlight.set(req, items.map((i) => i.id));
        try {
          port.postMessage({
            type: 'batch',
            req,
            domain: 'pdf',
            targetLang,
            skipCache,
            items,
          });
        } catch (err) {
          inFlight.delete(req);
          setStatus(String((err as Error)?.message || err));
          break;
        }
      }
      if (inFlight.size === 0 && nextBatchIdx >= batches.length) {
        setTranslating(false);
        setParagraphs((prev) => prev.map((p) => ({ ...p, loading: false })));
      }
    };

    port.onMessage.addListener((msg) => {
      if (activeRunRef.current !== runId) return;
      const reqId = Number(msg.req || 0);
      if (!inFlight.has(reqId)) return;

      if (msg.type === 'partial' || msg.type === 'item') {
        if (msg.engine) setEngineLabel(String(msg.engine));
        setParagraphs((prev) =>
          prev.map((p) =>
            p.id === msg.id
              ? {
                  ...p,
                  trans: String(msg.text || ''),
                  loading: msg.type !== 'item',
                  cached: msg.type === 'item' ? Boolean(msg.cached) : p.cached,
                }
              : p,
          ),
        );
      } else if (msg.type === 'done') {
        const ids = inFlight.get(reqId) || [];
        inFlight.delete(reqId);
        if (msg.engine) setEngineLabel(String(msg.engine));
        if (msg.error) setStatus(String(msg.error));
        const doneSet = new Set(ids);
        setParagraphs((prev) => prev.map((p) => (doneSet.has(p.id) ? { ...p, loading: false } : p)));
        pump();
      }
    });

    port.onDisconnect.addListener(() => {
      if (activeRunRef.current !== runId) return;
      portRef.current = null;
      if (inFlight.size > 0 || nextBatchIdx < batches.length) {
        const lastErr = chrome.runtime.lastError?.message || '';
        setStatus(lastErr || t('toastDisconnected'));
      }
      setTranslating(false);
      setParagraphs((prev) => prev.map((p) => ({ ...p, loading: false })));
    });

    pump();
  }

  function exportMarkdown() {
    const md = paragraphs
      .map((p) => `${p.orig}\n\n> ${p.trans || t('pdfUntranslated')}`)
      .join('\n\n---\n\n');
    const blob = new Blob([`# ${docName || 'PDF'} - Page ${pageNum}\n\n${md}`], { type: 'text/markdown;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(docName || 'document').replace(/\.pdf$/i, '')}-p${pageNum}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const hasAnyTrans = paragraphs.some((p) => p.trans);
  const allTranslated = paragraphs.length > 0 && paragraphs.every((p) => p.trans);
  const allCached = allTranslated && paragraphs.every((p) => p.cached);

  return (
    <div
      class="h-full flex flex-col bg-slate-100"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void handleFile(e.dataTransfer?.files?.[0]);
      }}
    >
      {/* Top Toolbar */}
      <header class="h-14 px-4 bg-white border-b border-slate-200 flex items-center gap-3 shrink-0">
        <div class="flex items-center gap-2 font-bold text-slate-900 text-sm">
          <span class="px-2 py-0.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-500 text-white text-xs">
            Paraline PDF
          </span>
          {docName && <span class="max-w-[200px] truncate text-slate-600 font-medium">{docName}</span>}
        </div>

        <label class="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:border-indigo-400 text-xs font-medium cursor-pointer">
          {t('pdfOpenLocal')}
          <input
            type="file"
            accept="application/pdf"
            class="hidden"
            onChange={(e) => void handleFile((e.target as HTMLInputElement).files?.[0])}
          />
        </label>

        <div class="flex items-center gap-1.5 flex-1 max-w-md">
          <input
            type="url"
            value={urlInput}
            placeholder={t('pdfUrlPlaceholder')}
            class="w-full text-xs px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:outline-none focus:border-indigo-500"
            onInput={(e) => setUrlInput((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => e.key === 'Enter' && void openFromUrl(urlInput)}
          />
          <button
            type="button"
            class="px-2.5 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
            onClick={() => void openFromUrl(urlInput)}
          >
            {t('pdfLoad')}
          </button>
        </div>

        <div class="ml-auto flex items-center gap-2">
          {pdfDoc && (
            <>
              <div class="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  disabled={pageNum <= 1}
                  class="px-2 py-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                  onClick={() => setPageNum((n) => Math.max(1, n - 1))}
                >
                  {t('pdfPrev')}
                </button>
                <span class="px-2 font-medium text-slate-700">
                  {pageNum} / {numPages}
                </span>
                <button
                  type="button"
                  disabled={pageNum >= numPages}
                  class="px-2 py-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                  onClick={() => setPageNum((n) => Math.min(numPages, n + 1))}
                >
                  {t('pdfNext')}
                </button>
              </div>

              <div class="flex items-center gap-1 text-xs">
                <button
                  type="button"
                  class="px-2 py-1 rounded border border-slate-200 bg-white cursor-pointer"
                  onClick={() => setScale((s) => Math.max(0.6, +(s - 0.15).toFixed(2)))}
                >
                  -
                </button>
                <span class="w-10 text-center text-slate-600">{Math.round(scale * 100)}%</span>
                <button
                  type="button"
                  class="px-2 py-1 rounded border border-slate-200 bg-white cursor-pointer"
                  onClick={() => setScale((s) => Math.min(2.5, +(s + 0.15).toFixed(2)))}
                >
                  +
                </button>
              </div>
            </>
          )}

          <select
            class="text-xs rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5"
            value={targetLang}
            onChange={(e) => setTargetLang((e.target as HTMLSelectElement).value as TargetLang)}
          >
            {SUPPORTED_LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.native}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!paragraphs.length}
            class="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-cyan-600 text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
            onClick={() => {
              if (translating) cancelActiveTranslation();
              else translateCurrentPage(allTranslated);
            }}
          >
            {translating ? t('pdfTranslating') : allTranslated ? t('xTweetRetranslate') : t('pdfTranslatePage')}
          </button>

          {hasAnyTrans && (
            <button
              type="button"
              class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium hover:border-indigo-400 cursor-pointer"
              onClick={exportMarkdown}
            >
              {t('pdfExportMd')}
            </button>
          )}
        </div>
      </header>

      {status && (
        <div class="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-800">{status}</div>
      )}

      {/* Main Split Pane */}
      {!pdfDoc ? (
        <div class="flex-1 flex items-center justify-center p-8">
          <div class="max-w-md w-full rounded-3xl border-2 border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
            <div class="w-14 h-14 mx-auto rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center text-2xl font-bold">
              PDF
            </div>
            <h1 class="text-lg font-bold text-slate-900">{t('pdfEmptyTitle')}</h1>
            <p class="text-sm text-slate-500 leading-relaxed">{t('pdfEmptyDesc')}</p>
          </div>
        </div>
      ) : (
        <div class="flex-1 grid grid-cols-2 min-h-0">
          {/* Left: PDF Canvas */}
          <div class="overflow-auto p-6 flex justify-center bg-slate-200/70 border-r border-slate-200">
            <canvas ref={canvasRef} class="shadow-lg bg-white rounded-sm h-fit" />
          </div>

          {/* Right: Bilingual Paragraphs */}
          <div class="overflow-auto p-6 bg-white space-y-4">
            <div class="flex items-center justify-between pb-2 border-b border-slate-100">
              <h2 class="text-sm font-bold text-slate-800">
                {t('pdfPageHeading', { page: pageNum, n: paragraphs.length })}
              </h2>
              <div class="flex items-center gap-2 text-xs text-slate-400">
                {allCached && (
                  <span class="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-600 font-semibold text-[11px]">
                    {t('xCachedTag')}
                  </span>
                )}
                <span>{engineLabel || t('pdfStreamTag')}</span>
              </div>
            </div>

            {paragraphs.length === 0 ? (
              <div class="text-sm text-slate-500 py-8 text-center">{t('pdfNoText')}</div>
            ) : (
              paragraphs.map((p) => (
                <div key={p.id} class="rounded-xl border border-slate-200/80 p-4 space-y-2.5">
                  <div class="text-xs leading-relaxed text-slate-500">{p.orig}</div>
                  {p.trans ? (
                    <div class="text-sm leading-7 text-slate-900 bg-indigo-50/50 rounded-lg px-3 py-2 border-l-3 border-indigo-500 whitespace-pre-wrap">
                      {p.trans}
                    </div>
                  ) : p.loading ? (
                    <div class="text-xs text-indigo-500 animate-pulse">{t('pdfTranslating')}</div>
                  ) : (
                    <div class="text-xs text-slate-400">{t('pdfClickTranslateHint')}</div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
