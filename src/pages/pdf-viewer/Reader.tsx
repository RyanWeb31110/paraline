import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { BookOpen, FileDown, Pause, Play, ScrollText, Trash2 } from 'lucide-preact';
import { makeProfileCacheTag } from '@/core/cache';
import { ArrowLeft, ChevronLeft, ChevronRight, Columns2, Download, FileText, Focus, Highlighter, Languages, Link2, List, MessageSquare, Minus, NotebookPen, PanelLeft, Plus, Scan, Settings2, Sigma, Sparkles, Square, Table2, X } from 'lucide-preact';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { SUPPORTED_LANGS } from '@/core/languages';
import { resolveSceneProfile } from '@/core/storage';
import type { AppSettings, TargetLang } from '@/core/types';
import { download, extractPassages, type Passage, type Rect } from './document';
import { colors, library, markdownNotes, saveNote, updatePaper, type Mark, type NoteCopy, type Paper } from './library';
import { Page, PageSlot, Navigation, type SelectionData } from './Page';
import { Discussion, useAssistant, type Action } from './assistant';
import { useTranslation } from './translation';
import { labelsFor } from './labels';
import { Notes } from './Notes';

const tabs = { translate: Languages, overview: Sparkles, chat: MessageSquare, marks: Highlighter, note: NotebookPen };
type Tab = keyof typeof tabs;

export function Reader({ pdf, initial, settings, back }: {
  pdf: PDFDocumentProxy; initial: Paper; settings: AppSettings; back: () => void;
}) {
  const label = labelsFor(settings.uiLang);
  const [paper, setPaper] = useState(initial);
  const page = paper.page;
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState<Tab>('translate');
  const [nav, setNav] = useState<'' | 'contents' | 'thumbnails'>('');
  const [area, setArea] = useState(false);
  const [selection, setSelection] = useState<SelectionData | null>(null);
  const [focus, setFocus] = useState<Rect[]>([]);
  const [passages, setPassages] = useState<Passage[]>([]);
  const [parallel, setParallel] = useState(true);
  const [linked, setLinked] = useState(true);
  const [continuous, setContinuous] = useState(() => localStorage.getItem('paper-continuous') === 'true');
  const jump = useRef(true);
  const [target, setTarget] = useState(settings.targetLang);
  const [error, setError] = useState('');
  const [copies, setCopies] = useState<NoteCopy[]>([]);
  const noteBase = useRef(initial.note);
  const pendingNote = useRef(Promise.resolve());
  const pane = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const pendingId = useRef<number>();
  const scrollOwner = useRef<EventTarget | null>(null);
  const profile = resolveSceneProfile(settings, 'pdf');
  const translation = useTranslation(pdf, paper.id, page, passages, target, makeProfileCacheTag(profile), settings.cacheEnabled, label, setError);
  const fullBusy = translation.mode === 'full' || translation.mode === 'pausing';
  const fullDone = translation.done === pdf.numPages;
  const assistant = useAssistant(pdf, paper.id, profile, target, label);
  const marks = paper.marks.filter(mark => !mark.deleted);

  async function refreshCopies() {
    setCopies(await (await library()).get('copies', initial.id) ?? []);
  }
  useEffect(() => { void refreshCopies().catch(reason => setError(String(reason))); }, [initial.id]);
  function save(patch: Partial<Paper>, mergeId?: string) {
    setPaper(current => ({ ...current, ...patch }));
    const note = patch.note;
    if (note !== undefined) {
      const expected = noteBase.current;
      noteBase.current = note;
      pendingNote.current = pendingNote.current.then(async () => {
        const conflict = await saveNote(paper.id, expected, note, mergeId);
        if (conflict || mergeId) await refreshCopies();
      }).catch(reason => setError(String(reason)));
      return;
    }
    void updatePaper(paper.id, patch).catch(reason => setError(String(reason)));
  }
  useEffect(() => {
    let stale = false;
    void pdf.getPage(page).then(async proxy => {
      const items = extractPassages(await proxy.getTextContent(), proxy.view);
      if (stale) return;
      setPassages(items);
      if (pendingId.current) setFocus(items.find(item => item.id === pendingId.current)?.rects ?? []);
      pendingId.current = undefined;
    }).catch(reason => { if (!stale) setError(String(reason)); });
    return () => { stale = true; };
  }, [page, pdf]);

  function showSlot(number: number) {
    const scroller = pane.current;
    const slot = scroller?.querySelector<HTMLElement>(`[data-slot="${number}"]`);
    if (scroller && slot) scroller.scrollTop += slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 12;
  }
  useLayoutEffect(() => {
    if (continuous && jump.current) showSlot(page);
    jump.current = false;
  }, [page, continuous, zoom]);
  function navigate(number: number, rects: Rect[] = [], fromScroll = false) {
    if (!Number.isInteger(number) || number < 1 || number > pdf.numPages) return;
    if (number !== page) {
      setPassages([]);
      save({ page: number, opened: Date.now() });
      jump.current = !fromScroll;
      if (!continuous) pane.current?.scrollTo(0, 0);
      list.current?.scrollTo(0, 0);
    } else if (continuous && !fromScroll && !rects.length) showSlot(number);
    setSelection(null);
    setFocus(rects);
    setArea(false);
    setError('');
  }
  function locate(number: number, id: number) {
    if (number === page) setFocus(passages.find(item => item.id === id)?.rects ?? []);
    else { pendingId.current = id; navigate(number); }
  }
  function fromSource(number: number, item: Passage) {
    navigate(number, item.rects);
    setTab('translate');
    requestAnimationFrame(() => list.current?.querySelector(`[data-id="${item.id}"]`)?.scrollIntoView({ block: 'center' }));
  }
  function linkedScroll(from: HTMLDivElement, to: HTMLDivElement | null) {
    const source = from === pane.current;
    const bounds = from.getBoundingClientRect();
    const line = bounds.top + bounds.height * 0.28;
    if (source && continuous) {
      const slot = document.elementsFromPoint(bounds.left + bounds.width / 2, line).find(element => element.hasAttribute('data-slot'));
      const number = Number(slot?.getAttribute('data-slot'));
      if (number && number !== page) { navigate(number, [], true); return; }
    }
    if (!linked || !to || scrollOwner.current !== from || from.scrollHeight <= from.clientHeight) return;
    const anchors = from.querySelectorAll<HTMLElement>(source ? `[data-page="${page}"] [data-anchor]` : '[data-id]');
    let closest: HTMLElement | undefined;
    let distance = Infinity;
    for (const anchor of anchors) {
      const rect = anchor.getBoundingClientRect();
      const gap = Math.max(0, rect.top - line, line - rect.bottom);
      if (gap < distance) { closest = anchor; distance = gap; }
    }
    const id = closest?.dataset.anchor || closest?.dataset.id;
    const match = id && to.querySelector<HTMLElement>(source ? `[data-id="${id}"]` : `[data-page="${page}"] [data-anchor="${id}"]`);
    if (match) to.scrollTop += match.getBoundingClientRect().top - to.getBoundingClientRect().top - to.clientHeight * 0.28;
  }
  const renderPage = (number: number) => {
    const props = {
      pdf, page: number, pane, zoom, area, focused: page === number ? focus : [], onError: setError, onLocate: fromSource,
      marks: marks.filter(mark => mark.page === number),
      onSelect(data: SelectionData | null) {
        if (data && number !== page) navigate(number, [], true);
        setArea(false); setSelection(data); setFocus(data?.rects ?? []);
      },
    };
    return continuous ? <PageSlot key={number} {...props} current={page === number} /> : <Page key={number} {...props} />;
  };
  function addMark(color: string) {
    if (!selection) return;
    const { rects, text } = selection;
    const mark: Mark = { id: crypto.randomUUID(), page: selection.page, rects, text, comment: '', color, modified: Date.now() };
    save({ marks: [...paper.marks, mark] });
    setSelection(null);
    window.getSelection()?.removeAllRanges();
    setTab('marks');
  }
  function action(kind: Action) {
    if (!selection || assistant.pending) return;
    setTab('chat');
    setSelection(null);
    if (kind === 'ask') assistant.setQuote(selection);
    else void assistant.run(kind, selection);
  }
  function exportTranslation() {
    const entries = passages.map(item => `${item.orig}\n\n> ${translation.translations[item.id]?.text || label('pdfUntranslated')}`);
    download(`${paper.title}-p${page}.md`, `# ${paper.title} · ${page}\n\n${entries.join('\n\n---\n\n')}`);
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (event.key === 'Escape') { setSelection(null); setArea(false); setFocus([]); }
      if ((event.target as HTMLElement)?.closest('input,textarea,select') || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === 'ArrowRight') navigate(page + 1);
      if (event.key === 'ArrowLeft') navigate(page - 1);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [page]);

  return <main class="reader">
    <header class="paper-row reader-head">
      <button title={label('library')} onClick={async () => { await pendingNote.current; back(); }}><ArrowLeft /><img src="icons/icon32.png" alt="Paraline" /></button>
      <strong class="ellipsis" title={paper.title}>{paper.title}</strong>
      <div class="paper-row pager">
        <button title={label('pdfPrev')} disabled={page <= 1} onClick={() => navigate(page - 1)}><ChevronLeft /></button>
        <input type="number" aria-label={label('page')} min={1} max={pdf.numPages} value={page}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
          onChange={event => { const next = Number(event.currentTarget.value); event.currentTarget.value = String(page); navigate(next); }} />
        <small>/ {pdf.numPages}</small>
        <button title={label('pdfNext')} disabled={page >= pdf.numPages} onClick={() => navigate(page + 1)}><ChevronRight /></button>
      </div>
      <div class="paper-row">
        <select aria-label={label('translate')} value={target} onChange={event => setTarget(event.currentTarget.value as TargetLang)}>
          {SUPPORTED_LANGS.map(lang => <option key={lang.code} value={lang.code}>{lang.native}</option>)}
        </select>
        <button title={label('model')} onClick={() => chrome.runtime.openOptionsPage()}><Settings2 /></button>
      </div>
    </header>
    {error && <div role="alert" class="paper-row">{error}<button onClick={() => setError('')}><X /></button></div>}
    <div class="workspace">
      <section class="source-pane">
        <div class="paper-row tools">
          <button title={label('thumbnails')} aria-pressed={nav === 'thumbnails'} onClick={() => setNav(nav === 'thumbnails' ? '' : 'thumbnails')}><PanelLeft /></button>
          <button title={label('contents')} aria-pressed={nav === 'contents'} onClick={() => setNav(nav === 'contents' ? '' : 'contents')}><List /></button>
          <button title={label('continuous')} aria-pressed={continuous} onClick={() => {
            jump.current = true;
            localStorage.setItem('paper-continuous', String(!continuous));
            setContinuous(!continuous);
          }}><ScrollText /></button>
          <div class="spacer" />
          <button title={label('zoomOut')} disabled={zoom <= 0.5} onClick={() => setZoom(zoom - 0.125)}><Minus /></button>
          <button title={label('fit')} onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button title={label('zoomIn')} disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.125)}><Plus /></button>
          <div class="spacer" />
          <button title={label('area')} aria-pressed={area} onClick={() => { setArea(!area); setSelection(null); }}><Scan />{label('area')}</button>
          <button title={label('link')} aria-pressed={linked} onClick={() => setLinked(!linked)}><Link2 /></button>
        </div>
        <div class="source-body">
          {nav && <Navigation page={page} pdf={pdf} outline={nav === 'contents'} go={navigate} />}
          <div class="paper-scroll" ref={pane} onPointerEnter={event => scrollOwner.current = event.currentTarget}
            onWheel={event => scrollOwner.current = event.currentTarget} onScroll={event => linkedScroll(event.currentTarget, list.current)}>
            {continuous ? Array.from({ length: pdf.numPages }, (_, index) => renderPage(index + 1)) : renderPage(page)}
          </div>
          {selection && <div class="selection-bar" onMouseDown={event => event.preventDefault()}>
            {selection.image && <><small>{label('vision')}</small><button disabled={!!assistant.pending} onClick={() => action('formula')}><Sigma />{label('formula')}</button>
              <button disabled={!!assistant.pending} onClick={() => action('table')}><Table2 />{label('table')}</button></>}
            {!selection.image && <button disabled={!!assistant.pending} onClick={() => action('translate')}><Languages />{label('translate')}</button>}
            <button disabled={!!assistant.pending} onClick={() => action('explain')}><Sparkles />{label('explain')}</button>
            <button disabled={!!assistant.pending} onClick={() => action('ask')}><MessageSquare />{label('ask')}</button>
            {colors.map(color => <button class="swatch" title={label('highlight')} style={{ background: color }} onClick={() => addMark(color)} />)}
            <button title={label('close')} onClick={() => setSelection(null)}><X /></button>
          </div>}
        </div>
      </section>
      <aside class="reader-aside">
        <div class="paper-row paper-tabs">
          {(Object.keys(tabs) as Tab[]).map(name => {
            const Icon = tabs[name];
            return <button title={label(name)} aria-pressed={tab === name} onClick={() => setTab(name)}><Icon />{label(name)}{name === 'marks' && marks.length > 0 && ` ${marks.length}`}</button>;
          })}
        </div>
        {tab === 'translate' && <>
          <div class="paper-row translation-actions">
            <button class="primary" disabled={!translation.ready || !passages.length || fullBusy} onClick={() => { setError(''); translation.mode === 'page' ? translation.stop() : void translation.run(); }}>
              {translation.mode === 'page' ? <Square /> : <Languages />}{label(translation.mode === 'page' ? 'stop' : translation.complete ? 'xTweetRetranslate' : 'pdfTranslatePage')}
            </button>
            {!fullDone && <button disabled={!translation.ready || translation.mode === 'page' || translation.mode === 'pausing'} onClick={() => {
              if (fullBusy) { translation.pause(); return; }
              if (!translation.started && !confirm(`${label('startFull')} (${pdf.numPages})`)) return;
              setError(''); void translation.run(true);
            }}>{fullBusy ? <Pause /> : translation.started ? <Play /> : <BookOpen />}{label(fullBusy ? 'pauseJob' : translation.started ? 'resumeJob' : 'full')}</button>}
            {fullDone && <button title={label('exportFull')} onClick={() => translation.exportAll(paper.title)}><FileDown />Markdown</button>}
            <small class="ellipsis">{profile?.model || (settings.fallbackToGoogle ? 'Google Translate' : label('noModel'))}</small>
            <div class="spacer" />
            <button title={label(parallel ? 'only' : 'parallel')} aria-pressed={parallel} onClick={() => setParallel(!parallel)}>{parallel ? <Columns2 /> : <FileText />}</button>
            <button title={label('pdfExportMd')} disabled={!passages.length} onClick={exportTranslation}><Download /></button>
          </div>
          {(fullBusy || translation.started) && <div class="paper-row full-progress" role="status">
            <progress value={translation.done} max={pdf.numPages} />
            <small>{fullDone ? label('allDone') : label('translatingAll')} {translation.done}/{pdf.numPages}</small>
            {translation.skipped > 0 && <small>{label('skipPages')} {translation.skipped}</small>}
            {fullBusy ? <button title={label('stop')} onClick={translation.stop}><Square /></button>
              : <button disabled={!!translation.mode} title={label('clearJob')} onClick={translation.clearJob}><Trash2 /></button>}
          </div>}
          <div class="passages" ref={list} onPointerEnter={event => scrollOwner.current = event.currentTarget}
            onWheel={event => scrollOwner.current = event.currentTarget} onScroll={event => linkedScroll(event.currentTarget, pane.current)}>
            {!passages.length && <p>{label('pdfNoText')}</p>}
            {passages.map(item => {
              const translated = translation.translations[item.id];
              return <article data-id={item.id} class={focus === item.rects ? 'active' : ''} key={item.id}
                onClick={() => { if (!window.getSelection()?.toString()) setFocus(item.rects); }}>
                <button title={label('locate')} onClick={() => setFocus([...item.rects])}><Focus />{item.id}</button>
                {parallel && <p>{item.orig}</p>}
                <div>{translated?.text || (!parallel ? label('pdfUntranslated') : '')}{translated?.cached && <small> ✓</small>}</div>
              </article>;
            })}
          </div>
        </>}
        {(tab === 'chat' || tab === 'overview') && <Discussion assistant={assistant} overview={tab === 'overview'} label={label} locate={locate}
          append={text => { save({ note: [paper.note, text].filter(Boolean).join('\n\n'), noted: Date.now() }); setTab('note'); }} />}
        {(tab === 'note' || tab === 'marks') && <Notes paper={paper} copies={copies} label={label} showMarks={tab === 'marks'} save={save} navigate={navigate}
          exportNotes={() => download(`${paper.title}.md`, markdownNotes(paper))} />}
      </aside>
    </div>
  </main>;
}
