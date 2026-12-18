import { useEffect, useRef, useState } from 'preact/hooks';
import { BookOpen, Cloud, FilePlus2, Folder, Library, Link2, Pencil, Search, Settings2, Star, Trash2, X } from 'lucide-preact';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import { loadSettings, onSettingsChanged } from '@/core/storage';
import { paperUrl } from '@/core/paper-links';
import type { AppSettings } from '@/core/types';
import { labelsFor } from './labels';
import { fingerprint, library, listPapers, makePaper, removePaper, savePaper, updatePaper, type Paper } from './library';
import { Reader } from './Reader';
import { SyncPanel } from './SyncPanel';
import './paper.css';

GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdf.worker.min.mjs');

async function parse(file: Blob) {
  return getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: chrome.runtime.getURL('pdfjs/cmaps/'),
    standardFontDataUrl: chrome.runtime.getURL('pdfjs/standard_fonts/'),
    wasmUrl: chrome.runtime.getURL('pdfjs/wasm/'),
    useWasm: false,
  }).promise;
}

export function PdfViewerApp() {
  const [settings, setSettings] = useState<AppSettings>();
  const [papers, setPapers] = useState<Paper[]>([]);
  const [current, setCurrent] = useState<{ pdf: PDFDocumentProxy; paper: Paper }>();
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [starred, setStarred] = useState(false);
  const [url, setUrl] = useState('');
  const [needsAccess, setNeedsAccess] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Paper>();
  const [sync, setSync] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const label = labelsFor(settings?.uiLang ?? 'auto');
  const refresh = async () => setPapers(await listPapers());

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (reason) { setError(String(reason)); }
    finally { setBusy(false); }
  }

  async function open(file: Blob, name: string, show = true, citation?: URLSearchParams) {
    const id = await fingerprint(file);
    const pdf = await parse(file);
    try {
      const { info } = await pdf.getMetadata();
      const metadata = info as { Title?: string; Author?: string };
      const title = citation?.get('title')?.trim() || metadata.Title?.trim() || name.replace(/\.pdf$/i, '') || 'PDF';
      const author = citation?.get('author')?.trim() || metadata.Author || '';
      const paper = await savePaper(makePaper(id, title, author, pdf.numPages), file);
      if (show) {
        const updated = await updatePaper(id, { opened: Date.now(), pages: pdf.numPages, page: Math.min(paper.page, pdf.numPages) });
        history.replaceState(null, '', `?doc=${id}`);
        setCurrent({ pdf, paper: updated });
      } else await pdf.destroy();
      return paper;
    } catch (reason) {
      await pdf.destroy();
      throw reason;
    }
  }

  async function openSaved(id: string) {
    const file = await (await library()).get('files', id);
    if (!file) throw new Error('PDF not found');
    await open(file, 'PDF');
  }

  async function openUrl(raw: string, grant = false, citation?: URLSearchParams) {
    const source = paperUrl(raw.trim(), true);
    if (!source) throw new Error(label('invalid'));
    const permission = { origins: [`${new URL(source).origin}/*`] };
    if (grant && !await chrome.permissions.request(permission)) throw new Error(label('permission'));
    try {
      const response = await fetch(source, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await open(await response.blob(), new URL(source).pathname.split('/').pop() || 'PDF', true, citation);
      setUrl('');
      setNeedsAccess(false);
    } catch (reason) {
      if (!await chrome.permissions.contains(permission)) setNeedsAccess(true);
      throw reason;
    }
  }

  function importFiles(files?: FileList | null) {
    if (!files?.length || sync || edit) return;
    const items = Array.from(files);
    void run(async () => {
      try {
        for (const file of items) await open(file, file.name, items.length === 1);
      } finally { await refresh(); }
    });
  }

  useEffect(() => {
    void run(async () => {
      setSettings(await loadSettings());
      await refresh();
      const params = new URLSearchParams(location.search);
      const id = params.get('doc');
      const source = params.get('url');
      if (id) await openSaved(id);
      else if (source) {
        setUrl(source);
        history.replaceState(null, '', location.pathname);
        await openUrl(source, false, params);
      }
    });
    return onSettingsChanged(setSettings);
  }, []);
  useEffect(() => {
    document.title = current ? `${current.paper.title} · Paraline Paper` : 'Paraline Paper';
    return () => { void current?.pdf.destroy(); };
  }, [current]);

  const visible = papers.filter(paper => (!starred || paper.starred) && (!folder || paper.folder === folder) &&
    [paper.title, paper.author, paper.tags, paper.folder, paper.note].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  if (!settings && !error) return <div class="paper-app" role="status">{label('loading')}</div>;
  return <div class="paper-app">
    {current && settings ? <Reader key={current.paper.id} pdf={current.pdf} initial={current.paper} settings={settings} back={() => {
      history.replaceState(null, '', location.pathname);
      setCurrent(undefined);
      void run(refresh);
    }} /> : <main class="shelf" onDragOver={event => event.preventDefault()} onDrop={event => {
      event.preventDefault(); importFiles(event.dataTransfer?.files);
    }}>
      <header class="paper-row">
        <img src="icons/icon32.png" alt="" /><strong>Paraline Paper</strong>
        <div class="spacer" />
        <button disabled={busy} onClick={() => setSync(true)}><Cloud />{label('sync')}</button>
        <button title={label('model')} onClick={() => chrome.runtime.openOptionsPage()}><Settings2 /></button>
      </header>
      <section class="library">
        <div class="paper-row"><h1><Library /> {label('library')}</h1><small>{papers.length}</small></div>
        <form class="paper-row imports" onSubmit={event => { event.preventDefault(); void run(() => openUrl(url, needsAccess)); }}>
          <input type="file" accept="application/pdf,.pdf" multiple hidden disabled={busy} ref={picker} onChange={event => { importFiles(event.currentTarget.files); event.currentTarget.value = ''; }} />
          <button type="button" class="primary" disabled={busy} onClick={() => picker.current?.click()}><FilePlus2 />{label('pdfOpenLocal')}</button>
          <label><Link2 /><input type="url" value={url} required placeholder={label('pdfUrlPlaceholder')} onInput={event => { setUrl(event.currentTarget.value); setNeedsAccess(false); }} /></label>
          <button disabled={!url.trim() || busy}>{label(needsAccess ? 'access' : 'pdfLoad')}</button>
        </form>
        {busy && <p role="status">{label('loading')}</p>}
        {error && <p role="alert">{error}</p>}
        <div class="paper-row filters">
          <label><Search /><input type="search" placeholder={label('search')} value={query} onInput={event => setQuery(event.currentTarget.value)} /></label>
          <button aria-pressed={starred} title={label('star')} onClick={() => setStarred(!starred)}><Star /></button>
          <Folder /><select aria-label={label('folder')} value={folder} onChange={event => setFolder(event.currentTarget.value)}>
            <option value="">{label('all')}</option>
            {[...new Set(papers.map(paper => paper.folder).filter(Boolean))].map(name => <option>{name}</option>)}
          </select>
        </div>
        {!visible.length && !busy && <div class="empty"><BookOpen /><p>{label(papers.length ? 'noResults' : 'empty')}</p></div>}
        {visible.map(paper => <article key={paper.id} class="paper-row library-item">
          <button title={label('star')} class={paper.starred ? 'favorite' : ''} onClick={() => run(async () => {
            await updatePaper(paper.id, { starred: !paper.starred, edited: Date.now() }); await refresh();
          })}><Star /></button>
          <button class="paper-title" onClick={() => run(() => openSaved(paper.id))}>
            <strong>{paper.title}</strong>
            <small>{[paper.author, paper.folder, paper.tags, new Date(paper.opened).toLocaleDateString()].filter(Boolean).join(' · ')}</small>
          </button>
          <div class="progress" title={label('progress')}><small>{paper.page} / {paper.pages}</small><progress value={paper.page} max={paper.pages} /></div>
          <button title={label('edit')} onClick={() => setEdit(paper)}><Pencil /></button>
          <button title={label('remove')} onClick={() => { if (confirm(label('removeLocal'))) void run(async () => { await removePaper(paper.id); setFolder(''); await refresh(); }); }}><Trash2 /></button>
        </article>)}
      </section>
      {edit && <div class="scrim"><form class="sheet" onSubmit={event => {
        event.preventDefault();
        void run(async () => {
          const { title, author, tags, folder } = edit;
          await updatePaper(edit.id, { title, author, tags, folder, edited: Date.now() });
          setFolder(''); setEdit(undefined); await refresh();
        });
      }}>
        <div class="paper-row"><h2>{label('edit')}</h2><div class="spacer" /><button type="button" title={label('close')} onClick={() => setEdit(undefined)}><X /></button></div>
        {(['title', 'author', 'folder', 'tags'] as const).map(field => <label>{label(field)}<input required={field === 'title'} value={edit[field]} onInput={event => setEdit({ ...edit, [field]: event.currentTarget.value })} /></label>)}
        <button class="primary" disabled={!edit.title.trim() || busy}>{label('save')}</button>
      </form></div>}
      {sync && <SyncPanel label={label} papers={papers} refresh={refresh} onClose={() => setSync(false)} importPdf={(file, title) => open(file, title, false)} />}
    </main>}
  </div>;
}
