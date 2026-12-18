import { useEffect, useRef, useState } from 'preact/hooks';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { makeCacheKey } from '@/core/cache';
import type { BatchTranslateItem, TargetLang } from '@/core/types';
import { download, extractPassages, type Passage } from './document';
import { library, type TranslationJob } from './library';
import type { Label } from './labels';

export interface Translation { text: string; cached?: boolean; partial?: boolean }

export function translateBatch(items: BatchTranslateItem[], targetLang: TargetLang, signal: AbortSignal,
  onItem: (id: number, result: Translation) => void, skipCache = false) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const port = chrome.runtime.connect({ name: 'paraline-batch' });
    function end(error?: string) {
      signal.removeEventListener('abort', cancel);
      port.disconnect();
      if (error) reject(new Error(error));
      else resolve();
    }
    function cancel() { end('Cancelled'); }
    signal.addEventListener('abort', cancel, { once: true });
    port.onDisconnect.addListener(() => end(chrome.runtime.lastError?.message || 'Disconnected'));
    port.onMessage.addListener(message => {
      if (signal.aborted) return;
      if (message.type === 'partial' || message.type === 'item') {
        onItem(message.id, { text: message.text, cached: message.cached, partial: message.type === 'partial' });
      }
      if (message.type === 'done' || message.type === 'error') end(message.error);
    });
    port.postMessage({ type: 'batch', req: 1, domain: 'pdf', targetLang, items, skipCache });
  });
}

export function batches(items: Passage[]) {
  const queue: BatchTranslateItem[][] = [];
  let length = 0;
  for (const { id, orig } of items) {
    if (!queue.length || queue.at(-1)!.length >= 5 || length + orig.length > 1400) {
      queue.push([]);
      length = 0;
    }
    queue.at(-1)!.push({ id, text: orig });
    length += orig.length;
  }
  return queue;
}

function emptyJob(): TranslationJob { return { pages: {}, completed: [] }; }

export function useTranslation(pdf: PDFDocumentProxy, docId: string, page: number, passages: Passage[], target: TargetLang,
  model: string, persistent: boolean, label: Label, onError: (message: string) => void) {
  const [translations, setTranslations] = useState<Record<number, Translation>>({});
  const [mode, setMode] = useState<'page' | 'full' | 'pausing' | null>(null);
  const [job, setJob] = useState<TranslationJob>(emptyJob);
  const [ready, setReady] = useState(false);
  const [workingPage, setWorkingPage] = useState(0);
  const key = `${docId}:${makeCacheKey('full-v1', target, 'pdf', model)}`;
  const active = useRef<AbortController>();
  const pause = useRef(false);
  const lookup = useRef<AbortController>();
  const viewing = useRef(page);
  viewing.current = page;

  function stop() {
    active.current?.abort();
    active.current = undefined;
    setMode(null);
    setWorkingPage(0);
  }

  function receive(id: number, translation: Translation) {
    setTranslations(current => ({ ...current, [id]: translation }));
  }

  useEffect(() => {
    stop();
    let stale = false;
    setReady(false);
    setJob(emptyJob());
    if (!persistent) setReady(true);
    else void library().then(database => database.get('translations', key)).then(saved => {
      if (!stale && saved) setJob(saved);
    }).catch(reason => onError(String(reason))).finally(() => { if (!stale) setReady(true); });
    return () => { stale = true; active.current?.abort(); };
  }, [key, persistent]);

  useEffect(() => {
    if (mode === 'page') stop();
    setTranslations({});
    const controller = new AbortController();
    lookup.current = controller;
    if (passages.length) {
      void chrome.runtime.sendMessage({
        type: 'lookupCache', domain: 'pdf', targetLang: target,
        items: passages.map(({ id, orig }) => ({ id, text: orig })),
      }).then(result => {
        if (!result?.ok || controller.signal.aborted) return;
        const restored: Record<number, Translation> = {};
        for (const item of passages) {
          const text = result.hits?.[item.id];
          if (text) restored[item.id] = { text, cached: true };
        }
        setTranslations(current => ({ ...restored, ...current }));
      }).catch(() => {});
    }
    return () => controller.abort();
  }, [page, passages, key, persistent]);

  const shown = { ...translations };
  for (const item of passages) {
    const entry = job.pages[page]?.[item.id];
    if (entry?.source === item.orig && !shown[item.id]) shown[item.id] = { text: entry.text, cached: true };
  }
  const missing = passages.filter(({ id }) => !shown[id]?.text || shown[id].partial);

  async function checkpoint(work: TranslationJob) {
    if (!persistent) return;
    const transaction = (await library()).transaction(['papers', 'translations'], 'readwrite');
    if (!await transaction.objectStore('papers').getKey(docId)) throw new Error('PDF not found');
    await transaction.objectStore('translations').put(work, key);
    await transaction.done;
  }

  async function run(full = false) {
    if (active.current || !ready || (!full && !passages.length)) return;
    lookup.current?.abort();
    pause.current = false;
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setMode(full ? 'full' : 'page');
    try {
      await navigator.locks.request(key, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error(label('runningElsewhere'));
        const work = persistent ? await (await library()).get('translations', key) ?? emptyJob() : structuredClone(job);
        signal.throwIfAborted();
        const trackJob = full || Object.keys(work.pages).length > 0;
        const publish = async () => {
          signal.throwIfAborted();
          if (!trackJob) return;
          await checkpoint(work);
          if (!signal.aborted) setJob({ pages: { ...work.pages }, completed: [...work.completed] });
        };
        for (let number = full ? 1 : page; number <= (full ? pdf.numPages : page); number++) {
          if (pause.current || signal.aborted) break;
          if (full && work.completed.includes(number)) continue;
          setWorkingPage(number);
          let items = passages;
          if (number !== page || !items.length) {
            const proxy = await pdf.getPage(number);
            items = extractPassages(await proxy.getTextContent(), proxy.view);
          }
          const rows = { ...work.pages[number] };
          const force = !full && !missing.length;
          if (!force && number === page) {
            for (const { id, orig } of items) {
              const value = shown[id];
              if (value?.text && !value.partial) rows[id] = { source: orig, text: value.text };
            }
          }
          const targets = items.filter(item => force || rows[item.id]?.source !== item.orig || !rows[item.id].text);
          for (const batch of batches(targets)) {
            if (pause.current || signal.aborted) return;
            try {
              await translateBatch(batch, target, signal, (id, result) => {
                if (viewing.current === number) receive(id, result);
                const source = batch.find(entry => entry.id === id)?.text;
                if (!result.partial && source && result.text.trim()) rows[id] = { source, text: result.text };
              }, force);
              if (batch.some(entry => !rows[entry.id]?.text)) throw new Error(label('noResponse'));
            } finally {
              work.pages[number] = { ...rows };
              if (!signal.aborted) await publish();
            }
          }
          work.pages[number] = rows;
          if (full) work.completed.push(number);
          await publish();
        }
        if (trackJob && !signal.aborted) setJob(work);
      });
    } catch (error) {
      if (!controller.signal.aborted) onError(String(error));
    } finally {
      if (active.current === controller) stop();
    }
  }
  function exportAll(title: string) {
    const output = job.completed.map(number => {
      const entries = Object.values(job.pages[number]).map(row => `${row.source}\n\n> ${row.text.replaceAll('\n', '\n> ')}`);
      return `## ${label('page')} ${number}\n\n${entries.join('\n\n') || label('noSelectable')}`;
    });
    download(`${title}-${target}.md`, `# ${title}\n\n${output.join('\n\n---\n\n')}`);
  }
  async function clearJob() {
    if (active.current || !confirm(label('clearJobPrompt'))) return;
    try {
      await navigator.locks.request(key, { ifAvailable: true }, async lock => {
        if (!lock) throw new Error(label('runningElsewhere'));
        await (await library()).delete('translations', key);
        setJob(emptyJob());
      });
    } catch (error) { onError(String(error)); }
  }
  return {
    translations: shown, mode, run, stop, ready, complete: !missing.length && !!passages.length,
    pause: () => { pause.current = true; setMode('pausing'); }, workingPage,
    done: job.completed.length, skipped: job.completed.filter(number => !Object.keys(job.pages[number]).length).length,
    started: !!job.completed.length || Object.keys(job.pages).length > 0, exportAll, clearJob,
  };
}
