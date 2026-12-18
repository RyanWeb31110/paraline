import { useState } from 'preact/hooks';
import { Download, Eye, Pencil, Trash2 } from 'lucide-preact';
import { RichText } from './RichText';
import { colors, type Mark, type NoteCopy, type Paper } from './library';
import type { Rect } from './document';
import type { Label } from './labels';

export function Notes({ paper, copies, label, showMarks, save, navigate, exportNotes }: {
  paper: Paper; copies: NoteCopy[]; label: Label; showMarks: boolean; save: (patch: Partial<Paper>, mergeId?: string) => void;
  navigate: (number: number, rects: Rect[]) => void; exportNotes: () => void;
}) {
  const [preview, setPreview] = useState(false);
  const [filter, setFilter] = useState('');
  function change(id: string, patch: Partial<Mark>) {
    save({ marks: paper.marks.map(mark => mark.id === id ? { ...mark, ...patch, modified: Date.now() } : mark) });
  }
  const entries = paper.marks.filter(mark => !mark.deleted && (!filter || mark.color === filter));
  return <section class="paper-notes">
    <div class="paper-row tools">
      {showMarks ? colors.map(color => <button class="swatch" style={{ background: color }} aria-pressed={filter === color}
        title={label('highlight')} onClick={() => setFilter(filter === color ? '' : color)} />) :
        <button onClick={() => setPreview(!preview)}>{preview ? <Pencil /> : <Eye />}{label(preview ? 'edit' : 'preview')}</button>}
      <div class="spacer" />
      <button onClick={exportNotes}><Download />{label('pdfExportMd')}</button>
    </div>
    {!showMarks && copies.length > 0 && <details class="note-conflicts">
      <summary>{label('noteConflict')} · {copies.length}</summary>
      {copies.map(copy => <section key={copy.id}>
        <small>{new Date(copy.saved).toLocaleString()}</small>
        <pre>{copy.note}</pre>
        <button onClick={() => save({ note: [paper.note, copy.note].filter(Boolean).join('\n\n---\n\n'), noted: Date.now() }, copy.id)}>{label('mergeNote')}</button>
      </section>)}
    </details>}
    {showMarks ? <div class="paper-marks">
      {!entries.length && <small>{label('marks')} · 0</small>}
      {entries.map(mark => <article key={mark.id} style={{ borderLeftColor: mark.color }}>
        <button class="mark-source" onClick={() => navigate(mark.page, mark.rects)}>
          <b>p. {mark.page}</b> {mark.text || label('area')}
        </button>
        <textarea placeholder={label('comment')} value={mark.comment} onInput={event => change(mark.id, { comment: event.currentTarget.value })} />
        <div class="paper-row">
          {colors.map(color => <button class="swatch" title={label('highlight')} style={{ background: color }} aria-pressed={mark.color === color}
            onClick={() => change(mark.id, { color })} />)}
          <div class="spacer" />
          <button title={label('remove')} onClick={() => { if (confirm(`${label('remove')}?`)) change(mark.id, { deleted: true, text: '', comment: '', rects: [] }); }}><Trash2 /></button>
        </div>
      </article>)}
    </div> : preview ? <RichText source={paper.note} /> :
      <textarea class="notebook" placeholder="Markdown" value={paper.note} onInput={event => save({ note: event.currentTarget.value, noted: Date.now() })} />}
  </section>;
}
