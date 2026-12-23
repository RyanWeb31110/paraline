import { getLangMeta } from './languages';
import { geminiCall } from './llm';
import type { ModelProfile, TargetLang, VideoAsrSettings } from './types';

export interface RawSubtitleCue {
  startMs: number;
  endMs: number;
  text: string;
}

export interface TimedSubtitleCue {
  startMs: number;
  endMs: number;
  orig: string;
  trans: string;
}

export const WHISPER_PRESETS: Array<{
  id: string;
  name: string;
  base: string;
  model: string;
  hint: string;
}> = [
  {
    id: 'groq',
    name: 'Groq (Whisper Large v3 Turbo)',
    base: 'https://api.groq.com/openai/v1/audio/transcriptions',
    model: 'whisper-large-v3-turbo',
    hint: '极速 + 免费每日额度',
  },
  {
    id: 'openai',
    name: 'OpenAI (Whisper-1)',
    base: 'https://api.openai.com/v1/audio/transcriptions',
    model: 'whisper-1',
    hint: 'OpenAI 官方语音接口',
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow (SenseVoiceSmall)',
    base: 'https://api.siliconflow.cn/v1/audio/transcriptions',
    model: 'FunAudioLLM/SenseVoiceSmall',
    hint: '中英日韩多语种极速免费',
  },
];

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function parseTimestampToMs(raw: string | number, maxDurationSec?: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw < 0) return 0;
    if (maxDurationSec && maxDurationSec > 0) {
      // Deterministic ms-vs-sec check when clip duration is known
      return raw > maxDurationSec * 10 ? Math.round(raw) : Math.round(raw * 1000);
    }
    return raw > 7200 ? Math.round(raw) : Math.round(raw * 1000);
  }
  const s = String(raw || '').trim().replace(',', '.');
  if (!s) return NaN;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
    if (maxDurationSec && maxDurationSec > 0) {
      return n > maxDurationSec * 10 ? Math.round(n) : Math.round(n * 1000);
    }
    return n > 7200 ? Math.round(n) : Math.round(n * 1000);
  }
  const parts = s.split(':').map((p) => parseFloat(p));
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return NaN;
}

function formatMmSs(sec: number): string {
  const s = Math.max(0, sec);
  const mm = Math.floor(s / 60);
  const rem = s - mm * 60;
  return `${String(mm).padStart(2, '0')}:${rem < 10 ? '0' : ''}${rem.toFixed(1)}`;
}

/**
 * Parses WebVTT (or SRT) text into deduplicated timed subtitle cues.
 */
export function parseWebVtt(vttText: string): RawSubtitleCue[] {
  const clean = String(vttText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const blocks = clean.split(/\n{2,}/);
  const cues: RawSubtitleCue[] = [];

  for (const rawBlock of blocks) {
    const block = rawBlock.trim();
    if (!block) continue;
    if (/^(?:WEBVTT|NOTE|STYLE|REGION)\b/i.test(block)) continue;

    const lines = block.split('\n');
    const timeIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeIdx < 0) continue;

    const timeLine = lines[timeIdx];
    const m = timeLine.match(
      /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/,
    );
    if (!m) continue;

    const startMs = parseTimestampToMs(m[1]);
    const endMs = parseTimestampToMs(m[2]);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;

    const text = decodeBasicEntities(
      lines
        .slice(timeIdx + 1)
        .join(' ')
        .replace(/<\d{1,2}:\d{2}(?::\d{2})?\.\d{1,3}>/g, '')
        .replace(/<\/?[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    );
    if (!text) continue;

    const prev = cues[cues.length - 1];
    if (prev && prev.text === text && startMs <= prev.endMs + 400) {
      prev.endMs = Math.max(prev.endMs, endMs);
      continue;
    }
    cues.push({ startMs, endMs, text });
  }

  return cues;
}

export function normalizeWhisperUrl(base: string): string {
  const clean = String(base || '').trim().replace(/\/+$/, '');
  if (!clean) return 'https://api.groq.com/openai/v1/audio/transcriptions';
  if (/\/audio\/(?:transcriptions|translations)$/i.test(clean)) return clean;
  if (/\/v\d+(?:beta\d*)?$/i.test(clean)) return `${clean}/audio/transcriptions`;
  return `${clean}/v1/audio/transcriptions`;
}

function stripThinkingAndFences(raw: string): string {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

function normalizeCueObj(raw: unknown, maxDurationSec?: number): TimedSubtitleCue | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const startRaw = o.s ?? o.start ?? o.startSec ?? o.startMs ?? o.from;
  const endRaw = o.e ?? o.end ?? o.endSec ?? o.endMs ?? o.to;
  const startMs = parseTimestampToMs(startRaw as string | number, maxDurationSec);
  const endMs = parseTimestampToMs(endRaw as string | number, maxDurationSec);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;

  const orig = String(o.orig ?? o.original ?? o.src ?? o.text ?? o.o ?? '').replace(/\s+/g, ' ').trim();
  const trans = String(o.trans ?? o.translation ?? o.translated ?? o.t ?? '').replace(/\s+/g, ' ').trim();
  if (!orig && !trans) return null;

  const maxMs = maxDurationSec && maxDurationSec > 0 ? Math.round(maxDurationSec * 1000) : 0;
  let safeStart = Math.max(0, startMs);
  if (maxMs > 0 && safeStart >= maxMs) {
    if (safeStart > maxMs + 6000) return null;
    safeStart = Math.max(0, maxMs - 800);
  }
  let safeEnd = Math.max(safeStart + 450, endMs);
  if (maxMs > 0) safeEnd = Math.min(maxMs, safeEnd);
  if (safeEnd <= safeStart) safeEnd = safeStart + 450;

  return {
    startMs: safeStart,
    endMs: safeEnd,
    orig: orig || trans,
    trans: trans || orig,
  };
}

/**
 * Tolerant parser for Gemini multimodal timed bilingual subtitle output.
 * Handles MM:SS.m strings or numeric seconds, clean JSON arrays, markdown-fenced JSON,
 * <think> preambles, truncated JSON arrays, and `[00:01.0 - 00:04.2] orig || trans` line format.
 */
export function parseGeminiSubtitleJson(raw: string, maxDurationSec?: number): TimedSubtitleCue[] {
  const cleaned = stripThinkingAndFences(raw);
  if (!cleaned) return [];

  const out: TimedSubtitleCue[] = [];
  const pushValid = (arr: unknown[]) => {
    for (const item of arr) {
      const cue = normalizeCueObj(item, maxDurationSec);
      if (cue) out.push(cue);
    }
  };

  // 1. Direct JSON parse (array or wrapper object)
  try {
    const firstBracket = cleaned.indexOf('[');
    const lastBracket = cleaned.lastIndexOf(']');
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      const parsed = JSON.parse(cleaned.slice(firstBracket, lastBracket + 1));
      if (Array.isArray(parsed)) pushValid(parsed);
    } else {
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;
      if (Array.isArray(parsed)) pushValid(parsed);
      else if (Array.isArray(parsed?.cues)) pushValid(parsed.cues);
      else if (Array.isArray(parsed?.subtitles)) pushValid(parsed.subtitles);
    }
  } catch {
    // 2. Salvage individual JSON objects from a truncated array
    const objMatches = cleaned.match(/\{[^{}]*\}/g) || [];
    for (const m of objMatches) {
      try {
        const cue = normalizeCueObj(JSON.parse(m), maxDurationSec);
        if (cue) out.push(cue);
      } catch {}
    }
  }

  // 3. Fallback line format: [00:01.2 - 00:04.5] original || translation
  if (out.length === 0) {
    const lines = cleaned.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(
        /^\s*\[?\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?|\d+(?:\.\d+)?)\s*(?:-|-->|–|to)\s*(\d{1,2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?|\d+(?:\.\d+)?)\s*\]?\s*[:\-]?\s*(.+)$/,
      );
      if (!m) continue;
      const startMs = parseTimestampToMs(m[1], maxDurationSec);
      const endMs = parseTimestampToMs(m[2], maxDurationSec);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
      const body = m[3].trim();
      const parts = body.split(/\s*\|\|\s*|\s*\|\s*/);
      const orig = (parts[0] || '').trim();
      const trans = (parts[1] || orig).trim();
      if (!orig) continue;
      const maxMs = maxDurationSec && maxDurationSec > 0 ? Math.round(maxDurationSec * 1000) : 0;
      const safeStart = Math.max(0, startMs);
      if (maxMs > 0 && safeStart >= maxMs) continue;
      const safeEnd = maxMs > 0 ? Math.min(maxMs, Math.max(safeStart + 450, endMs)) : Math.max(safeStart + 450, endMs);
      out.push({ startMs: safeStart, endMs: safeEnd, orig, trans });
    }
  }

  out.sort((a, b) => a.startMs - b.startMs);
  // Prevent overlapping cues from hiding each other
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i].endMs > out[i + 1].startMs) {
      out[i].endMs = Math.max(out[i].startMs + 350, out[i + 1].startMs - 40);
    }
  }
  return out;
}

/**
 * Route A: Single-shot audio transcription + bilingual translation via Gemini Native REST API.
 * Uses MM:SS.m timestamps (Gemini's native audio time format) and short <=34s chunks for tight lip-sync.
 */
export async function transcribeAndTranslateWithGemini(
  profile: ModelProfile,
  wavBase64: string,
  opts: {
    targetLang: TargetLang;
    context?: string;
    durationSec?: number;
    signal?: AbortSignal;
    onProgress?: (info: {
      phase: 'upload' | 'thinking' | 'streaming';
      cues?: TimedSubtitleCue[];
      doneCount?: number;
      coveredSec?: number;
    }) => void;
  },
): Promise<TimedSubtitleCue[]> {
  const langMeta = getLangMeta(opts.targetLang);
  const durStr = opts.durationSec && opts.durationSec > 0 ? opts.durationSec.toFixed(1) : '30.0';
  const system = [
    'You are a precision subtitle transcriber and translator.',
    `Listen to this short audio clip (0.0s to ${durStr}s), transcribe all spoken speech into short subtitle cues (2–5 seconds each), and translate every cue naturally into ${langMeta.promptName}.`,
    'Strict timing & format rules:',
    '1. Output ONLY a valid JSON array — no markdown fences, no commentary.',
    `2. Each element MUST use numeric seconds from 0.0 to ${durStr} with 1 decimal place: {"s":1.2,"e":4.5,"orig":"spoken words","trans":"natural subtitle in target language"}.`,
    '3. Keep timestamps tightly synchronized to the exact moment speech starts and stops in this clip. Do NOT shift speech to 0.0 if there is intro silence or music — record the true second offset.',
    `4. Never exceed ${durStr} seconds. Keep cues strictly non-overlapping and chronological.`,
    '5. If speech is already in the target language, still return the cues with cleaned subtitles in "trans" and verbatim words in "orig".',
    '6. Only return [] if there is truly zero human speech in the clip.',
  ].join('\n');

  const userParts: string[] = [
    `Target subtitle language: ${langMeta.promptName} (${langMeta.native}).`,
  ];
  if (opts.durationSec && opts.durationSec > 0) {
    userParts.push(`Exact audio clip duration: ${durStr} seconds (0.0 to ${durStr}).`);
  }
  if (opts.context && opts.context.trim()) {
    userParts.push(
      `Post text context (use for accurate names, technical terms, and acronyms):\n${opts.context.trim().slice(0, 600)}`,
    );
  }
  userParts.push('Return the JSON array of tightly synced bilingual subtitle cues now:');

  const run = async (allowFastThinkingOff: boolean) => {
    let acc = '';
    let lastCount = 0;
    let sawText = false;
    let sawThinking = false;
    opts.onProgress?.({ phase: 'upload' });

    return await geminiCall(profile, system, userParts.join('\n\n'), {
      audioBase64: { mimeType: 'audio/wav', data: wavBase64 },
      stream: true,
      signal: opts.signal,
      temperature: 0.15,
      useCache: allowFastThinkingOff,
      fast: true,
      onActivity: () => {
        if (!sawText && !sawThinking) {
          sawThinking = true;
          opts.onProgress?.({ phase: 'thinking' });
        }
      },
      onText: (chunk) => {
        sawText = true;
        acc += chunk;
        if (chunk.includes('}')) {
          const partial = parseGeminiSubtitleJson(acc, opts.durationSec);
          if (partial.length > lastCount) {
            lastCount = partial.length;
            const lastEnd = partial[partial.length - 1]?.endMs || 0;
            opts.onProgress?.({
              phase: 'streaming',
              cues: partial,
              doneCount: partial.length,
              coveredSec: lastEnd / 1000,
            });
          }
        }
      },
    });
  };

  let raw: string;
  try {
    raw = await run(true);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (opts.signal?.aborted || (status !== 400 && status !== 422)) throw err;
    raw = await run(false);
  }

  return parseGeminiSubtitleJson(raw, opts.durationSec);
}

/**
 * Route B: Speech-to-text with timestamps via any OpenAI Whisper-compatible endpoint
 * (Groq, OpenAI, SiliconFlow, self-hosted faster-whisper, etc.).
 */
export async function transcribeWithWhisperApi(
  asr: VideoAsrSettings,
  wavBytes: Uint8Array,
  opts: {
    context?: string;
    durationSec?: number;
    signal?: AbortSignal;
  } = {},
): Promise<RawSubtitleCue[]> {
  const url = normalizeWhisperUrl(asr.whisperBase);
  const model = String(asr.whisperModel || '').trim() || 'whisper-large-v3-turbo';
  const apiKey = String(asr.whisperApiKey || '').trim();

  const form = new FormData();
  const buf = wavBytes.buffer.slice(wavBytes.byteOffset, wavBytes.byteOffset + wavBytes.byteLength) as ArrayBuffer;
  form.append('file', new Blob([buf], { type: 'audio/wav' }), 'x-video.wav');
  form.append('model', model);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  if (opts.context && opts.context.trim()) {
    // Whisper prompt improves proper-noun accuracy (capped cleanly at 200 chars)
    form.append('prompt', opts.context.trim().replace(/\s+/g, ' ').slice(0, 200));
  }

  const headers: Record<string, string> = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const resp = await fetch(url, {
    method: 'POST',
    headers,
    body: form,
    signal: opts.signal,
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Whisper HTTP ${resp.status}: ${errText.slice(0, 220)}`);
  }

  const rawText = await resp.text();
  if (!rawText.trim()) return [];

  // Some providers return WebVTT/SRT directly
  if (rawText.trimStart().startsWith('WEBVTT') || /\d{2}:\d{2}\.\d{3}\s*-->/.test(rawText)) {
    return parseWebVtt(rawText);
  }

  let json: {
    text?: string;
    duration?: number;
    segments?: Array<{ start?: number; end?: number; text?: string }>;
  };
  try {
    json = JSON.parse(rawText);
  } catch {
    throw new Error('Whisper endpoint returned non-JSON response');
  }

  if (Array.isArray(json.segments) && json.segments.length > 0) {
    const cues: RawSubtitleCue[] = [];
    for (const seg of json.segments) {
      const text = String(seg.text || '').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const startMs = Math.max(0, Math.round(Number(seg.start || 0) * 1000));
      const endMs = Math.max(startMs + 600, Math.round(Number(seg.end || 0) * 1000));
      cues.push({ startMs, endMs, text });
    }
    return cues;
  }

  // Fallback when endpoint only returns flat { text } without segment timestamps (e.g. SenseVoiceSmall)
  const flat = String(json.text || '').replace(/\s+/g, ' ').trim();
  if (!flat) return [];

  const sentences = flat
    .split(/(?<=[.!?。！？])\s+|(?<=[。！？])/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parts = sentences.length > 0 ? sentences : [flat];
  const totalMs = Math.max(3000, Math.round((Number(json.duration) || opts.durationSec || parts.length * 3.5) * 1000));
  const totalChars = parts.reduce((acc, s) => acc + Math.max(4, s.length), 0);

  let cursor = 0;
  return parts.map((text, idx) => {
    const weight = Math.max(4, text.length) / totalChars;
    const dur = idx === parts.length - 1 ? Math.max(800, totalMs - cursor) : Math.max(1000, Math.round(totalMs * weight));
    const startMs = cursor;
    const endMs = Math.min(totalMs, startMs + dur);
    cursor = endMs;
    return { startMs, endMs, text };
  });
}

export function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}
