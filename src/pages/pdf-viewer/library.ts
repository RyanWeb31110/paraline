import { openDB, type DBSchema } from 'idb';
import type { Rect } from './document';
import type { Answer } from './assistant';

export interface NoteCopy { id: string; note: string; saved: number }
export interface PageResult { source: string; text: string }
export interface TranslationJob {
  pages: Record<number, Record<number, PageResult>>;
  completed: number[];
}

export const colors = ['#ffd400', '#5fb236', '#2ea8e5', '#e56eee', '#ff6666'];

export interface Mark {
  id: string;
  page: number;
  rects: Rect[];
  text: string;
  comment: string;
  color: string;
  modified: number;
  deleted?: boolean;
}

export interface Paper {
  id: string;
  title: string;
  author: string;
  pages: number;
  page: number;
  opened: number;
  starred: boolean;
  folder: string;
  tags: string;
  edited: number;
  note: string;
  noted: number;
  marks: Mark[];
}

export interface ZoteroLink {
  attachment: string;
  parent?: string;
  uploaded: boolean;
  keys: Record<string, string>;
  note?: string;
  noteVersion?: number;
  lastNote?: string;
}

interface Library extends DBSchema {
  papers: { key: string; value: Paper };
  files: { key: string; value: Blob };
  zotero: { key: string; value: ZoteroLink };
  dav: { key: string; value: string };
  discussions: { key: string; value: Answer[] };
  copies: { key: string; value: NoteCopy[] };
  translations: { key: string; value: TranslationJob };
}

let connection: ReturnType<typeof openDB<Library>> | undefined;
export function library() {
  return connection ??= openDB<Library>('paraline_paper', 2, {
    upgrade(database, previous) {
      if (!previous) {
        database.createObjectStore('papers', { keyPath: 'id' });
        database.createObjectStore('files');
        database.createObjectStore('zotero');
        database.createObjectStore('dav');
      }
      database.createObjectStore('discussions');
      database.createObjectStore('copies');
      database.createObjectStore('translations');
    },
    blocking() { void connection?.then(database => database.close()); connection = undefined; },
  });
}

export async function fingerprint(file: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

export function makePaper(id: string, title: string, author: string, pages: number): Paper {
  return {
    id, title, author, pages, page: 1, opened: Date.now(), starred: false, folder: '', tags: '',
    edited: 0, note: '', noted: 0, marks: [],
  };
}

export async function listPapers() {
  return (await (await library()).getAll('papers')).sort((first, second) => second.opened - first.opened);
}

export async function savePaper(paper: Paper, file: Blob) {
  const transaction = (await library()).transaction(['papers', 'files'], 'readwrite');
  const current = await transaction.objectStore('papers').get(paper.id);
  if (!current) {
    await transaction.objectStore('files').add(file, paper.id);
    await transaction.objectStore('papers').add(paper);
  }
  await transaction.done;
  return current ?? paper;
}

export async function updatePaper(id: string, patch: Partial<Paper>) {
  const transaction = (await library()).transaction('papers', 'readwrite');
  const current = await transaction.store.get(id);
  if (!current) throw new Error('PDF not found');
  const next = { ...current, ...patch, id };
  if (patch.marks) next.marks = mergeMarks(current.marks, patch.marks);
  await transaction.store.put(next);
  await transaction.done;
  return next;
}

export async function saveNote(id: string, expected: string, note: string, mergeId?: string) {
  const transaction = (await library()).transaction(['papers', 'copies'], 'readwrite');
  const papers = transaction.objectStore('papers');
  const current = await papers.get(id);
  if (!current) throw new Error('PDF not found');
  const copies = transaction.objectStore('copies');
  const conflict = current.note !== expected && current.note !== note;
  if (conflict || mergeId) {
    const previous = (await copies.get(id) ?? []).filter(copy => copy.id !== mergeId);
    if (conflict && current.note) previous.unshift({ id: crypto.randomUUID(), note: current.note, saved: current.noted });
    await copies.put(previous, id);
  }
  await papers.put({ ...current, note, noted: Date.now() });
  await transaction.done;
  return conflict;
}

export async function storeAnswer(id: string, answer?: Answer) {
  const transaction = (await library()).transaction(['papers', 'discussions'], 'readwrite');
  if (!await transaction.objectStore('papers').getKey(id)) throw new Error('PDF not found');
  const store = transaction.objectStore('discussions');
  const entries = await store.get(id) ?? [];
  const next = answer ? [...entries.filter(item => answer.action !== 'overview' || item.action !== 'overview' || item.scope !== answer.scope), answer]
    : entries.filter(item => item.action === 'overview');
  await store.put(next, id);
  await transaction.done;
  return next;
}

export async function removePaper(id: string) {
  const transaction = (await library()).transaction(['files', 'papers', 'dav', 'zotero', 'discussions', 'copies', 'translations'], 'readwrite');
  await transaction.objectStore('papers').delete(id);
  await transaction.objectStore('discussions').delete(id);
  await transaction.objectStore('copies').delete(id);
  await transaction.objectStore('files').delete(id);
  const range = IDBKeyRange.bound(`${id}:`, `${id}:\uffff`);
  await transaction.objectStore('dav').delete(range);
  await transaction.objectStore('zotero').delete(range);
  await transaction.objectStore('translations').delete(range);
  await transaction.done;
}

export function mergeMarks(first: Mark[], second: Mark[]) {
  const result = new Map<string, Mark>();
  for (const mark of [...first, ...second]) {
    if ((result.get(mark.id)?.modified ?? -1) <= mark.modified) result.set(mark.id, mark);
  }
  return [...result.values()].sort((left, right) => left.page - right.page || left.id.localeCompare(right.id));
}

export function markdownNotes(paper: Paper) {
  const marks = paper.marks.filter(mark => !mark.deleted).map(mark =>
    `> **p. ${mark.page}** ${mark.text.replaceAll('\n', '\n> ')}\n\n${mark.comment}`);
  return [`# ${paper.title}`, paper.author, paper.note, ...marks].filter(Boolean).join('\n\n');
}
