import { describe, expect, it, vi } from 'vitest';
import { paperSource, paperUrl } from '@/core/paper-links';
import { callModel } from '@/core/llm';
import type { ModelProfile } from '@/core/types';
import { box, contextFor, extractPassages, transcriptionText, type PageText } from '@/pages/pdf-viewer/document';
import { makePaper, mergeMarks, type Mark } from '@/pages/pdf-viewer/library';
import { davFolder, mergePaper, parseIndex } from '@/pages/pdf-viewer/webdav';
import { readMark, writeMark } from '@/pages/pdf-viewer/zotero';

const id = 'f'.repeat(64);
const mark: Mark = { id: 'abc', page: 2, comment: 'Consider', text: 'a theorem', color: '#ffd400', modified: 1, rects: [[1, 2, 3, 4]] };

describe('Paper entry points', () => {
  it('handles academic pages and signed PDF URLs without a mandatory file extension', () => {
    expect(paperUrl('https://arxiv.org/abs/1706.03762v3')).toBe('https://arxiv.org/pdf/1706.03762v3');
    expect(paperUrl('https://openreview.net/forum?id=test')).toBe('https://openreview.net/pdf?id=test');
    expect(paperUrl('https://aclanthology.org/2024.acl-long.1/')).toBe('https://aclanthology.org/2024.acl-long.1.pdf');
    expect(paperUrl('https://example.org/test.PDF?token=a%20b')).toBe('https://example.org/test.PDF?token=a%20b');
    expect(paperSource('scholar.google.co.uk')).toBe(true);
    expect(paperSource('otherarxiv.org')).toBe(false);
  });
  it('does not accept arbitrary scripts, credentialed URLs, or local paths', () => {
    for (const value of ['javascript:alert(1)', 'file:///tmp/paper.pdf', 'https://user@example.org/a.pdf', 'data:,not-pdf']) {
      expect(paperUrl(value, true)).toBeUndefined();
    }
  });
});

describe('PDF text indexing and coordinates', () => {
  it('orders columns vertically and ignores the rotated stamp', () => {
    const rows = Array.from({ length: 16 }, (_, index) => [50, 325].map(left => ({
      transform: [12, 0, 0, 12, left, 700 - 14 * index], width: 220, height: 12, str: `${left}:${index}`,
    }))).flat();
    const items = [{ transform: [0, 12, -12, 0, 12, 220], str: 'stamp', width: 100, height: 12 }, ...rows];
    const passages = extractPassages({ items, styles: {}, lang: null } as unknown as PageText, [0, 0, 600, 760]);
    expect(passages).toHaveLength(2);
    expect(passages[0].orig).toContain('50:14 50:15');
    expect(passages[1].orig.startsWith('325:0')).toBe(true);
    expect(passages[0].rects).toHaveLength(16);
    expect(box([9, 2, 5, 1])).toEqual([5, 1, 9, 2]);
  });
  it('retrieves relevant material beyond the prompt budget while preserving source markers', () => {
    const sources = Array.from({ length: 150 }, (_, index) => ({ page: index + 1, id: 1, orig: index === 112 ? 'anisotropy' : 'data data data' }));
    const context = contextFor(sources, 'anisotropy', 200);
    expect(context.length).toBeLessThanOrEqual(200);
    expect(context).toContain('[113:1] anisotropy');
    expect(context).toContain('[1:1]');
    expect(context).toContain('[150:1]');
  });
});

describe('Paper synchronization', () => {
  it('merges progress independently, keeps both concurrently edited notes and respects removed highlights', () => {
    const paper = makePaper(id, 'A', 'B', 4);
    const remote = { ...paper, opened: 20, page: 3, noted: 20, note: 'remote', marks: [mark] };
    const local = { ...paper, opened: 10, noted: 30, note: 'local', marks: [{ ...mark, modified: 2, deleted: true }] };
    const result = mergePaper(local, remote, 'earlier');
    expect(result.page).toBe(3);
    expect(result.note).toContain('remote');
    expect(result.note).toContain('local');
    expect(mergePaper(local, remote, 'local').note).toBe('remote');
    expect(mergeMarks(result.marks, [mark])).toEqual(local.marks);
  });
  it('rejects invalid server paths, invalid hashes, duplicate records and malformed coordinates', () => {
    expect(() => davFolder('http://example.org/')).toThrow();
    expect(() => davFolder('https://user@example.org/dav/')).toThrow();
    expect(davFolder('https://example.org/dav')).toBe('https://example.org/dav/');
    const paper = makePaper(id, 'Paper', '', 4);
    expect(parseIndex({ version: 1, papers: [paper] })).toEqual([paper]);
    for (const entries of [[paper, paper], [{ ...paper, id: '../x' }], [{ ...paper, marks: [{ ...mark, rects: [[1]] }] }]]) {
      expect(() => parseIndex({ version: 1, papers: entries })).toThrow();
    }
  });
  it('round trips Zotero positions and ignores unsupported or invalid annotations', () => {
    const data = writeMark(mark, 'ATTACH');
    const item = { key: 'key', version: 1, data };
    expect(JSON.parse(data.annotationPosition).pageIndex).toBe(1);
    expect(readMark(item, 3)).toMatchObject({ text: mark.text, rects: mark.rects, page: 2, comment: mark.comment });
    expect(readMark(item, 1)).toBeUndefined();
    expect(readMark({ ...item, data: { ...data, annotationPosition: 'bad' } }, 3)).toBeUndefined();
  });
});

describe('Vision request formats', () => {
  it('removes only the outer formula delimiters before inserting into Markdown notes', () => {
    for (const content of ['$$a^2$$', '```latex\n\\[a^2\\]\n```', '\\(a^2\\)', '$a^2$', 'a^2']) {
      expect(transcriptionText(content, true)).toBe('a^2');
    }
    expect(transcriptionText('```markdown\n| $x$ |\n```', false)).toBe('| $x$ |');
  });

  it('passes cropped PNGs using the configured native provider dialect', async () => {
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const profile: ModelProfile = { id: 'test', base: 'http://localhost:1234/v1', model: 'vision', apiType: 'openai', apiKey: '', label: 'test', provider: 'custom' };
      for (const apiType of ['openai', 'anthropic', 'gemini'] as const) {
        await callModel({ ...profile, apiType }, 'transcribe', 'extract', { pngBase64: 'YWJj' });
      }
      const bodies = (fetchMock.mock.calls as unknown as [string, RequestInit][]).map(([, request]) => JSON.parse(String(request.body)));
      expect(bodies[0].messages[1].content[1].image_url.url).toBe('data:image/png;base64,YWJj');
      expect(bodies[1].messages[0].content[0].source.data).toBe('YWJj');
      expect(bodies[2].contents[0].parts[0].inlineData.data).toBe('YWJj');
    } finally { vi.unstubAllGlobals(); }
  });
});
