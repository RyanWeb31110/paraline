import { md5 } from '@noble/hashes/legacy.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { library, mergeMarks, updatePaper, type Mark, type Paper, type ZoteroLink } from './library';
import type { Rect } from './document';

export interface ZoteroItem {
  key: string;
  version: number;
  data: {
    itemType: string;
    title?: string;
    filename?: string;
    md5?: string;
    contentType?: string;
    linkMode?: string;
    parentItem?: string;
    annotationType?: string;
    annotationPosition?: string | { rects: Rect[]; pageIndex: number };
    annotationText?: string;
    annotationComment?: string;
    annotationColor?: string;
    note?: string;
    dateModified?: string;
  };
}

export function readMark(item: ZoteroItem, pages: number, id = `zotero-${item.key}`): Mark | undefined {
  const data = item.data;
  if (!['highlight', 'image', 'underline'].includes(data.annotationType || '')) return;
  try {
    const position = typeof data.annotationPosition === 'string' ? JSON.parse(data.annotationPosition) : data.annotationPosition;
    const rects: Rect[] = position.rects;
    const page = position.pageIndex + 1;
    if (!Number.isInteger(page) || page < 1 || page > pages || !Array.isArray(rects) || !rects.length ||
      !rects.every(rect => Array.isArray(rect) && rect.length === 4 && rect.every(Number.isFinite))) return;
    return { id, page, rects, text: data.annotationText ?? '', comment: data.annotationComment ?? '',
      color: data.annotationColor && /^#[0-9a-f]{6}$/i.test(data.annotationColor) ? data.annotationColor : '#ffd400',
      modified: Date.parse(data.dateModified || '') || 0 };
  } catch { return; }
}

export function writeMark(mark: Mark, attachment: string) {
  const pageIndex = mark.page - 1;
  return {
    itemType: 'annotation', parentItem: attachment, annotationType: mark.text ? 'highlight' : 'image',
    ...(mark.text ? { annotationText: mark.text } : {}), annotationComment: mark.comment, annotationColor: mark.color,
    annotationPageLabel: String(mark.page), annotationSortIndex: `${String(pageIndex).padStart(5, '0')}|000000|00000`,
    annotationPosition: JSON.stringify({ pageIndex, rects: mark.rects }),
  };
}

type Fields = Record<string, unknown>;

export class Zotero {
  constructor(private user: string, private key: string, private signal: AbortSignal) {
    if (!/^\d+$/.test(user) || !key) throw new Error('Zotero: User ID / API Key');
  }

  private async request(path: string, body?: URLSearchParams | Fields[], file = false) {
    const headers = new Headers({ Authorization: `Bearer ${this.key}`, 'Zotero-API-Version': '3' });
    if (Array.isArray(body)) headers.set('Content-Type', 'application/json');
    if (body instanceof URLSearchParams) headers.set('If-None-Match', '*');
    const response = await fetch(`https://api.zotero.org/users/${this.user}/items${path}`, {
      headers, method: body ? 'POST' : 'GET', body: Array.isArray(body) ? JSON.stringify(body) : body,
      signal: this.signal, credentials: 'omit', redirect: file ? 'follow' : 'error', cache: 'no-store',
    });
    if (!response.ok) throw new Error(`Zotero HTTP ${response.status}`);
    return response;
  }

  private async write(data: Fields): Promise<string> {
    const response = await this.request('', [data]);
    const result = await response.json();
    const key = result.successful?.[0]?.key || result.success?.[0] || result.unchanged?.[0];
    if (!key) throw new Error(`Zotero: ${result.failed?.[0]?.message || response.status}`);
    return key;
  }

  private async patch(key: string, version: number, fields: Fields) {
    const response = await fetch(`https://api.zotero.org/users/${this.user}/items/${key}`, {
      method: 'PATCH', signal: this.signal, credentials: 'omit', redirect: 'error',
      headers: { Authorization: `Bearer ${this.key}`, 'Zotero-API-Version': '3', 'Content-Type': 'application/json',
        'If-Unmodified-Since-Version': String(version) },
      body: JSON.stringify(fields),
    });
    if (!response.ok) throw new Error(`Zotero HTTP ${response.status}`);
    return Number(response.headers.get('Last-Modified-Version')) || undefined;
  }

  async list(start: number) {
    const response = await this.request(`?itemType=attachment&limit=50&start=${start}&sort=dateModified`);
    const rows: ZoteroItem[] = await response.json();
    const items = rows.filter(({ data }) => data.contentType === 'application/pdf' && data.linkMode?.startsWith('imported_'));
    return { items, more: rows.length === 50 };
  }

  private async children(key: string) {
    const items: ZoteroItem[] = [];
    for (;;) {
      const batch: ZoteroItem[] = await (await this.request(`/${key}/children?limit=100&start=${items.length}`)).json();
      items.push(...batch);
      if (batch.length < 100) return items;
    }
  }

  async importItem(item: ZoteroItem, save: (file: Blob, title: string) => Promise<Paper>) {
    const result = await this.request(`/${item.key}/file`, undefined, true);
    const file = await result.blob();
    if (item.data.md5 && bytesToHex(md5(new Uint8Array(await file.arrayBuffer()))) !== item.data.md5) throw new Error('Zotero: PDF mismatch');
    const paper = await save(file, item.data.filename || item.data.title || 'PDF');
    const database = await library();
    const linkId = `${paper.id}:${this.user}`;
    const previous = await database.get('zotero', linkId);
    const link = previous?.attachment === item.key ? previous : {
      attachment: item.key, uploaded: true, parent: item.data.parentItem, keys: {},
    };
    await database.put('zotero', link, linkId);
    await this.annotations(paper, link, false);
  }

  private async annotations(paper: Paper, link: ZoteroLink, upload: boolean) {
    const database = await library();
    const linkId = `${paper.id}:${this.user}`;
    const children = await this.children(link.attachment);
    const marks = new Map<string, Mark>();
    const reverse = new Map(Object.entries(link.keys).map(([id, key]) => [key, id]));
    for (const child of children) {
      const mark = readMark(child, paper.pages, reverse.get(child.key));
      if (!mark) continue;
      link.keys[mark.id] = child.key;
      marks.set(mark.id, mark);
    }
    await database.put('zotero', link, linkId);
    const merged = mergeMarks(paper.marks, [...marks.values()]);
    await updatePaper(paper.id, { marks: merged });
    if (!upload) return;
    for (const mark of merged) {
      if (mark.deleted) continue;
      const remote = marks.get(mark.id);
      if (remote) {
        if (remote.comment === mark.comment && remote.color === mark.color) continue;
        const item = children.find(child => child.key === link.keys[mark.id])!;
        await this.patch(item.key, item.version, { annotationComment: mark.comment, annotationColor: mark.color });
      } else if (!link.keys[mark.id]) {
        link.keys[mark.id] = await this.write(writeMark(mark, link.attachment));
        await database.put('zotero', link, linkId);
      }
    }
    if (paper.note.trim() && paper.note !== link.lastNote) {
      const node = document.createElement('pre');
      node.textContent = paper.note;
      const note = `<h2>Paraline Paper</h2>${node.outerHTML}`;
      if (link.note) {
        const existing: ZoteroItem = await (await this.request(`/${link.note}`)).json();
        if (link.noteVersion && existing.version !== link.noteVersion) throw new Error('Zotero: note conflict');
        node.textContent = link.lastNote ?? '';
        if (!link.noteVersion && existing.data.note !== `<h2>Paraline Paper</h2>${node.outerHTML}`) throw new Error('Zotero: note conflict');
        link.noteVersion = await this.patch(link.note, existing.version, { note });
      } else {
        link.note = await this.write({ itemType: 'note', ...(link.parent ? { parentItem: link.parent } : {}), note });
      }
      link.lastNote = paper.note;
      await database.put('zotero', link, linkId);
    }
  }

  async sync(paper: Paper) {
    const database = await library();
    const linkId = `${paper.id}:${this.user}`;
    const file = await database.get('files', paper.id);
    if (!file) throw new Error('PDF not found');
    let link = await database.get('zotero', linkId);
    const filename = `${paper.id.slice(0, 16)}.pdf`;
    if (!link) {
      const parent = await this.write({ itemType: 'journalArticle', title: paper.title,
        creators: paper.author ? [{ creatorType: 'author', name: paper.author }] : [] });
      link = { parent, attachment: '', uploaded: false, keys: {} };
      await database.put('zotero', link, linkId);
    }
    if (!link.attachment) {
      link.attachment = await this.write({ itemType: 'attachment', parentItem: link.parent, linkMode: 'imported_file',
        contentType: 'application/pdf', title: paper.title, filename });
      await database.put('zotero', link, linkId);
    }
    if (!link.uploaded) {
      const path = `/${link.attachment}/file`;
      const digest = bytesToHex(md5(new Uint8Array(await file.arrayBuffer())));
      const auth = await this.request(path, new URLSearchParams({ md5: digest, filename, filesize: String(file.size), mtime: String(Date.now()) }));
      const ticket = await auth.json();
      if (!ticket.exists) {
        const url = new URL(ticket.url);
        if (url.protocol !== 'https:' || !/\.(amazonaws\.com|zotero\.org)$/.test(url.hostname)) throw new Error('Invalid storage URL');
        const response = await fetch(url, { method: 'POST', signal: this.signal, credentials: 'omit', redirect: 'error',
          body: new Blob([ticket.prefix, file, ticket.suffix], { type: ticket.contentType }) });
        if (!response.ok) throw new Error(`Storage HTTP ${response.status}`);
        await this.request(path, new URLSearchParams({ upload: ticket.uploadKey }));
      }
      link.uploaded = true;
      await database.put('zotero', link, linkId);
    }
    await this.annotations(paper, link, true);
  }
}
