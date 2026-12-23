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

export function parseTimestampToMs(raw: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw < 0) return 0;
    // Heuristic: values <= 7200 are seconds (videos up to 2h); huge integers are already ms
    return raw > 7200 ? Math.round(raw) : Math.round(raw * 1000);
  }
  const s = String(raw || '').trim().replace(',', '.');
  if (!s) return NaN;
  if (/^\d+(?:\.\d+)?$/.test(s)) {
    const n = parseFloat(s);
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

function normalizeCueObj(raw: unknown): TimedSubtitleCue | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const startRaw = o.s ?? o.start ?? o.startSec ?? o.startMs ?? o.from;
  const endRaw = o.e ?? o.end ?? o.endSec ?? o.endMs ?? o.to;
  const startMs = parseTimestampToMs(startRaw as string | number);
  const endMs = parseTimestampToMs(endRaw as string | number);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return null;

  const orig = String(o.orig ?? o.original ?? o.src ?? o.text ?? o.o ?? '').replace(/\s+/g, ' ').trim();
  const trans = String(o.trans ?? o.translation ?? o.translated ?? o.t ?? '').replace(/\s+/g, ' ').trim();
  if (!orig && !trans) return null;

  const safeStart = Math.max(0, startMs);
  const safeEnd = Math.max(safeStart + 500, endMs);
  return {
    startMs: safeStart,
    endMs: safeEnd,
    orig: orig || trans,
    trans: trans || orig,
  };
}

/**
 * Tolerant parser for Gemini multimodal timed bilingual subtitle output.
 * Handles clean JSON arrays, markdown-fenced JSON, <think> preambles, truncated JSON arrays,
 * and `[00:01.0 - 00:04.2] orig || trans` line format fallback.
 */
export function parseGeminiSubtitleJson(raw: string): TimedSubtitleCue[] {
  const cleaned = stripThinkingAndFences(raw);
  if (!cleaned) return [];

  const out: TimedSubtitleCue[] = [];
  const pushValid = (arr: unknown[]) => {
    for (const item of arr) {
      const cue = normalizeCueObj(item);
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
        const cue = normalizeCueObj(JSON.parse(m));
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
      const startMs = parseTimestampToMs(m[1]);
      const endMs = parseTimestampToMs(m[2]);
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) continue;
      const body = m[3].trim();
      const parts = body.split(/\s*\|\|\s*|\s*\|\s*/);
      const orig = (parts[0] || '').trim();
      const trans = (parts[1] || orig).trim();
      if (!orig) continue;
      out.push({
        startMs: Math.max(0, startMs),
        endMs: Math.max(startMs + 500, endMs),
        orig,
        trans,
      });
    }
  }

  return out.sort((a, b) => a.startMs - b.startMs);
}

/**
 * Route A: Single-shot audio transcription + bilingual translation via Gemini Native REST API.
 * Streams cues progressively and reports real-time progress via `onProgress`.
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
  const system = [
    'You are an expert subtitle transcriber and translator for short social-media videos.',
    `Listen carefully to the audio, transcribe spoken dialogue accurately into short subtitle segments (2–6 seconds each), and translate every segment naturally into ${langMeta.promptName}.`,
    'Rules:',
    '1. Output ONLY a valid JSON array — no markdown fences, no commentary.',
    '2. Each element MUST have exact keys: {"s": start_seconds_number, "e": end_seconds_number, "orig": "spoken words in original language", "trans": "natural concise subtitle in target language"}.',
    '3. Keep timestamps tightly aligned to when each phrase is spoken. Use concise, subtitle-friendly phrasing.',
    '4. If the spoken audio is already in the target language, still return the cues with cleaned subtitles in "trans" and verbatim words in "orig".',
    '5. If there is no spoken speech at all (only music/silence/sound effects), return [].',
  ].join('\n');

  const userParts: string[] = [
    `Target subtitle language: ${langMeta.promptName} (${langMeta.native}).`,
  ];
  if (opts.durationSec && opts.durationSec > 0) {
    userParts.push(`Audio duration: ${opts.durationSec.toFixed(1)}s.`);
  }
  if (opts.context && opts.context.trim()) {
    userParts.push(
      `Post text context (use for accurate names, technical terms, and product acronyms):\n${opts.context.trim().slice(0, 600)}`,
    );
  }
  userParts.push('Return the JSON array of timed bilingual subtitle cues now:');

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
      temperature: 0.2,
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
          const partial = parseGeminiSubtitleJson(acc);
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
    // Enable thinkingBudget=0 on gemini-2.5-flash for 3-5x faster response; auto-fallback if relay rejects it
    raw = await run(true);
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (opts.signal?.aborted || (status !== 400 && status !== 422)) throw err;
    raw = await run(false);
  }

  return parseGeminiSubtitleJson(raw);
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
