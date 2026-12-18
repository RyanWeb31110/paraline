import { fingerprint, library, listPapers, mergeMarks, savePaper, type Mark, type Paper } from './library';

export interface DavConfig { url: string; user: string; password: string }

export function davFolder(value: string) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('WebDAV: HTTPS required');
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

export function mergePaper(local: Paper, remote: Paper, previousNote?: string): Paper {
  const result = { ...(remote.edited > local.edited ? remote : local) };
  if (local.id !== remote.id) throw new Error('PDF mismatch');
  const latest = remote.opened > local.opened ? remote : local;
  result.page = latest.page;
  result.opened = latest.opened;
  result.marks = mergeMarks(local.marks, remote.marks);
  result.noted = Math.max(local.noted, remote.noted);
  if (local.note === remote.note || remote.note === previousNote || (!remote.noted && !remote.note)) result.note = local.note;
  else if (local.note === previousNote || (!local.noted && !local.note)) result.note = remote.note;
  else {
    result.note = [local.note, remote.note].filter(Boolean).join('\n\n---\n\n');
    result.noted = Date.now();
  }
  return result;
}

const timestamp = (value: number) => Number.isSafeInteger(value) && value >= 0;
function validMark(mark: Mark, pages: number) {
  return typeof mark.id === 'string' && typeof mark.text === 'string' && typeof mark.comment === 'string' &&
    /^#[0-9a-f]{6}$/i.test(mark.color) && timestamp(mark.modified) && Number.isInteger(mark.page) && mark.page >= 1 && mark.page <= pages &&
    Array.isArray(mark.rects) && mark.rects.every(rect => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite));
}

export function parseIndex(data: unknown): Paper[] {
  const payload = data as { version: number; papers: Paper[] };
  if (payload?.version !== 1 || !Array.isArray(payload.papers)) throw new Error('Invalid Paraline index');
  const ids = new Set<string>();
  for (const item of payload.papers) {
    if (!/^[a-f0-9]{64}$/.test(item.id) || ids.has(item.id) || ![item.note, item.title, item.author, item.folder, item.tags].every(value => typeof value === 'string') ||
      typeof item.starred !== 'boolean' || ![item.opened, item.noted, item.edited].every(timestamp) ||
      !Number.isInteger(item.page) || !Number.isInteger(item.pages) || item.page < 1 || item.page > item.pages ||
      !Array.isArray(item.marks) || !item.marks.every(mark => validMark(mark, item.pages))) throw new Error('Invalid Paraline record');
    ids.add(item.id);
  }
  return payload.papers;
}

export async function syncDav(config: DavConfig, signal: AbortSignal, status: (text: string) => void, conflict: string) {
  const folder = davFolder(config.url);
  const auth = btoa(Array.from(new TextEncoder().encode(`${config.user}:${config.password}`), byte => String.fromCharCode(byte)).join(''));
  function request(path: string, body?: Blob, etag?: string, method = body ? 'PUT' : 'GET') {
    const headers = new Headers();
    if (config.user) headers.set('Authorization', `Basic ${auth}`);
    if (body) headers.set(etag ? 'If-Match' : 'If-None-Match', etag || '*');
    return fetch(folder + path, { method, body, headers, signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]), credentials: 'omit', cache: 'no-store', redirect: 'error' });
  }
  async function exists(path: string, id: string, size: number) {
    const head = await request(path, undefined, undefined, 'HEAD');
    if (head.status === 404) return false;
    if (head.ok && !head.headers.has('Content-Encoding') && Number(head.headers.get('Content-Length')) === size) return true;
    if (!head.ok && head.status !== 405 && head.status !== 501) throw new Error(`WebDAV HTTP ${head.status}`);
    const existing = await request(path);
    if (existing.status === 404) return false;
    if (!existing.ok || await fingerprint(await existing.blob()) !== id) throw new Error(conflict);
    return true;
  }
  const database = await library();
  const index = 'paraline-paper-v1.json';
  const response = await request(index);
  if (!response.ok && response.status !== 404) throw new Error(`WebDAV HTTP ${response.status}`);
  const remote = response.ok ? parseIndex(await response.json()) : [];
  const etag = response.ok ? response.headers.get('ETag') : null;
  const all = new Map(remote.map(item => [item.id, item]));
  const local = new Map((await listPapers()).map(item => [item.id, item]));
  const checkpoint = (id: string) => `${id}:${folder}:${config.user}`;
  let repaired = 0;
  for (const [id, item] of local) {
    const cloud = all.get(id);
    const file = await database.get('files', id);
    if (!file) throw new Error(`PDF not found: ${item.title}`);
    const path = `paraline-${id}.pdf`;
    if (cloud) {
      all.set(id, mergePaper(item, cloud, await database.get('dav', checkpoint(id))));
      status(`↔ ${item.title}`);
      if (await exists(path, id, file.size)) continue;
      repaired++;
    }
    status(`↑ ${item.title}`);
    if (await fingerprint(file) !== id) throw new Error('PDF mismatch');
    const uploaded = await request(path, file);
    if (uploaded.status === 412) {
      const existing = await request(path);
      if (!existing.ok || await fingerprint(await existing.blob()) !== id) throw new Error(conflict);
    } else if (!uploaded.ok) throw new Error(`WebDAV HTTP ${uploaded.status}`);
    if (!await exists(path, id, file.size)) throw new Error(`WebDAV: PDF missing: ${item.title}`);
    if (!cloud) all.set(id, item);
  }
  const papers = [...all.values()];
  if (JSON.stringify(papers) !== JSON.stringify(remote)) {
    if (response.ok && (!etag || etag.startsWith('W/'))) throw new Error(conflict);
    const body = new Blob([JSON.stringify({ version: 1, papers })], { type: 'application/json' });
    const written = await request(index, body, etag ?? undefined);
    if (written.status === 412) throw new Error(conflict);
    if (!written.ok) throw new Error(`WebDAV HTTP ${written.status}`);
  }
  for (const item of papers) {
    signal.throwIfAborted();
    const before = local.get(item.id);
    if (!before) {
      status(`↓ ${item.title}`);
      const result = await request(`paraline-${item.id}.pdf`);
      if (!result.ok) throw new Error(`WebDAV HTTP ${result.status}`);
      const file = await result.blob();
      if (await fingerprint(file) !== item.id || !(await file.slice(0, 1024).text()).includes('%PDF-')) throw new Error('PDF mismatch');
      await savePaper(item, file);
    } else {
      const transaction = database.transaction('papers', 'readwrite');
      const now = await transaction.store.get(item.id);
      if (JSON.stringify(before) !== JSON.stringify(now)) throw new Error(conflict);
      await transaction.store.put(item);
      await transaction.done;
    }
    await database.put('dav', item.note, checkpoint(item.id));
  }
  return { count: papers.length, repaired };
}
