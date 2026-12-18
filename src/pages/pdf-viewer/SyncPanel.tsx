import { useEffect, useRef, useState } from 'preact/hooks';
import { Download, RefreshCw, Square, X } from 'lucide-preact';
import type { Label } from './labels';
import type { Paper } from './library';
import { davFolder, syncDav } from './webdav';
import { Zotero, type ZoteroItem } from './zotero';

export function SyncPanel({ label, papers, importPdf, refresh, onClose }: {
  label: Label; papers: Paper[]; importPdf: (file: Blob, name: string) => Promise<Paper>;
  refresh: () => Promise<void>; onClose: () => void;
}) {
  const [dav, setDav] = useState(true);
  const [url, setUrl] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [credentials, setCredentials] = useState({ user: '', key: '' });
  const [id, setId] = useState('');
  const [items, setItems] = useState<ZoteroItem[]>([]);
  const [next, setNext] = useState(0);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController>();
  const [remember, setRemember] = useState({ dav: false, zotero: false });
  const [loaded, setLoaded] = useState(false);
  const connection = dav ? 'dav' : 'zotero';
  useEffect(() => {
    void chrome.storage.session.get(['dav', 'zotero']).then(saved => {
      if (saved.dav) {
        setUrl(saved.dav.url);
        setUser(saved.dav.user);
        setPassword(saved.dav.password);
      }
      if (saved.zotero) setCredentials(saved.zotero);
      setRemember({ dav: !!saved.dav, zotero: !!saved.zotero });
    }).catch(reason => setError(String(reason))).finally(() => setLoaded(true));
    return () => active.current?.abort();
  }, []);

  async function execute(task: (signal: AbortSignal) => Promise<string>) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError('');
    setStatus(label('loading'));
    try {
      const origins = dav ? [`${new URL(davFolder(url)).origin}/*`] : ['https://api.zotero.org/*', 'https://*.s3.amazonaws.com/*'];
      if (!await chrome.permissions.request({ origins })) throw new Error(label('permission'));
      controller.signal.throwIfAborted();
      const result = await task(controller.signal);
      if (remember[connection]) await chrome.storage.session.set({ [connection]: dav ? { url, user, password } : credentials });
      setStatus(result);
    } catch (reason) {
      setStatus('');
      if (!controller.signal.aborted) setError(String(reason));
    } finally {
      active.current = undefined;
      setBusy(false);
      await refresh();
    }
  }

  const client = (signal: AbortSignal) => new Zotero(credentials.user.trim(), credentials.key.trim(), signal);
  function browse(start: number) {
    void execute(async signal => {
      const result = await client(signal).list(start);
      setItems(start ? [...items, ...result.items] : result.items);
      setNext(result.more ? start + 50 : 0);
      return result.items.length || result.more ? '' : label('noResults');
    });
  }
  const selected = papers.find(paper => paper.id === id);
  return <div class="scrim"><div class="sheet" role="dialog" aria-label={label('sync')}>
    <div class="paper-row"><h2>{label('sync')}</h2><div class="spacer" />
      {busy ? <button onClick={() => active.current?.abort()}><Square />{label('stop')}</button> : <button title={label('close')} onClick={onClose}><X /></button>}
    </div>
    <fieldset disabled={busy || !loaded}>
      <div class="paper-row">
        {['WebDAV', 'Zotero'].map(name => <button aria-pressed={dav === (name === 'WebDAV')} onClick={() => {
          setDav(name === 'WebDAV'); setStatus(''); setError('');
        }}>{name}</button>)}
      </div>
      <label class="session-option"><input type="checkbox" checked={remember[connection]} onChange={event => {
        const checked = event.currentTarget.checked;
        setRemember({ ...remember, [connection]: checked });
        if (!checked) void chrome.storage.session.remove(connection).catch(reason => setError(String(reason)));
      }} />{label('rememberSession')}</label>
      {dav ? <>
        <label>{label('server')}<input type="url" placeholder="https://" value={url} onInput={event => {
          const value = event.currentTarget.value.trim();
          if (url !== value) setPassword('');
          setUrl(value);
        }} /></label>
        <label>{label('user')}<input value={user} onInput={event => setUser(event.currentTarget.value)} /></label>
        <label>{label('password')}<input type="password" autoComplete="off" value={password} onInput={event => setPassword(event.currentTarget.value)} /></label>
        <button class="primary" disabled={!url} onClick={() => execute(async signal => {
          const { count, repaired } = await syncDav({ url, user, password }, signal, setStatus, label('syncConflict'));
          return `${label('synced')} · ${count}${repaired ? ` · ${label('repair')} ${repaired}` : ''}`;
        })}><RefreshCw />{label('syncAll')}</button>
      </> : <>
        {(['user', 'key'] as const).map(field => <label>{field === 'user' ? 'Zotero User ID' : 'Zotero API Key'}
          <input type={field === 'key' ? 'password' : 'text'} autoComplete="off" value={credentials[field]} onInput={event => {
            setCredentials({ ...credentials, [field]: event.currentTarget.value }); setItems([]); setNext(0);
          }} /></label>)}
        <select value={id} onChange={event => setId(event.currentTarget.value)} aria-label={label('library')}>
          <option value="">{label('library')}…</option>
          {papers.map(paper => <option value={paper.id}>{paper.title}</option>)}
        </select>
        <button class="primary" disabled={!selected || !credentials.user || !credentials.key} onClick={() => execute(async signal => {
          await client(signal).sync(selected!); return label('synced');
        })}><RefreshCw />{label('upload')}</button>
        <button disabled={!credentials.user || !credentials.key} onClick={() => browse(0)}>{label('loadItems')}</button>
        <div class="remote-items">
          {items.map(item => <div class="paper-row" key={item.key}>
            <span class="ellipsis">{item.data.filename || item.data.title}</span>
            <button onClick={() => execute(async signal => {
              await client(signal).importItem(item, importPdf); return label('synced');
            })}><Download />{label('import')}</button>
          </div>)}
          {next > 0 && <button onClick={() => browse(next)}>{label('more')}</button>}
        </div>
      </>}
    </fieldset>
    {status && <small role="status">{status}</small>}
    {error && <p role="alert">{error}</p>}
  </div></div>;
}
