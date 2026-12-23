// Pure-frontend browser audio extractor for X videos:
// Supports ALL X video delivery formats with zero external dependencies:
// 1. Direct progressive MP4
// 2. HLS MPEG-TS (.m3u8 -> .ts segments) via built-in 188-byte TS -> ADTS AAC demuxer
// 3. HLS fMP4 (.m3u8 -> init.mp4 + .m4s segments, with BYTERANGE & per-segment decode fallback)
// Decodes with Web Audio API -> downsamples to 16 kHz mono 16-bit PCM WAV ->
// splits long audio (>32s) at natural silence valleys (~28s windows) to eliminate ASR timestamp drift.

const MAX_FETCH_BYTES = 48 * 1024 * 1024; // 48 MB safety cap
const MAX_DURATION_SEC = 600; // 10 minutes max
const SINGLE_CHUNK_MAX_SEC = 32; // <= 32s stays a single chunk
const TARGET_CHUNK_SEC = 28; // ideal window for both Gemini & Whisper (30s native window)
const MIN_CHUNK_SEC = 18;
const MAX_CHUNK_SEC = 34;

export interface ExtractedAudioChunk {
  index: number;
  startSec: number;
  endSec: number;
  base64: string;
  bytes: number;
}

export interface ExtractedAudioWav {
  base64: string;
  durationSec: number;
  sampleRate: number;
  bytes: number;
  chunks: ExtractedAudioChunk[];
}

export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Uint8Array {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
    parts.push(String.fromCharCode(...slice));
  }
  return btoa(parts.join(''));
}

/**
 * Pure-JS MPEG-TS (188-byte packet) demuxer extracting raw ADTS AAC / MPEG audio PES payloads
 * so Web Audio API (`AudioContext.decodeAudioData`) can decode `.ts` HLS streams natively.
 */
export function extractAdtsFromMpegTs(data: Uint8Array): Uint8Array | null {
  if (data.length < 376) return null;

  // Locate TS sync byte 0x47 verified at +188
  let start = -1;
  for (let i = 0; i <= Math.min(data.length - 376, 188); i++) {
    if (data[i] === 0x47 && data[i + 188] === 0x47) {
      start = i;
      break;
    }
  }
  if (start < 0) return null;

  const audioPids = new Set<number>();
  const pidActive = new Map<number, boolean>();
  const chunks: Uint8Array[] = [];
  let totalLen = 0;

  for (let off = start; off + 188 <= data.length; off += 188) {
    if (data[off] !== 0x47) continue;
    const pusi = (data[off + 1] & 0x40) !== 0;
    const pid = ((data[off + 1] & 0x1f) << 8) | data[off + 2];
    const afc = (data[off + 3] >> 4) & 0x03;
    // afc 1 = payload only, afc 3 = adaptation field + payload
    if (afc !== 1 && afc !== 3) continue;

    let pStart = off + 4;
    if (afc === 3) {
      const afLen = data[pStart];
      pStart += 1 + afLen;
    }
    const pEnd = off + 188;
    if (pStart >= pEnd) continue;

    if (pusi) {
      // Check PES start code prefix 0x00 0x00 0x01 + audio stream_id (0xC0..0xDF)
      if (
        pStart + 9 <= pEnd &&
        data[pStart] === 0x00 &&
        data[pStart + 1] === 0x00 &&
        data[pStart + 2] === 0x01
      ) {
        const streamId = data[pStart + 3];
        if (streamId >= 0xc0 && streamId <= 0xdf) {
          audioPids.add(pid);
          pidActive.set(pid, true);
          const pesHeaderLen = data[pStart + 8];
          const esStart = pStart + 9 + pesHeaderLen;
          if (esStart < pEnd) {
            const slice = data.subarray(esStart, pEnd);
            chunks.push(slice);
            totalLen += slice.byteLength;
          }
        } else {
          pidActive.set(pid, false);
        }
      } else {
        pidActive.set(pid, false);
      }
    } else if (audioPids.has(pid) && pidActive.get(pid)) {
      const slice = data.subarray(pStart, pEnd);
      chunks.push(slice);
      totalLen += slice.byteLength;
    }
  }

  if (totalLen === 0) return null;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }

  // Trim any leading partial bytes before the first ADTS syncword (0xFFFx)
  for (let i = 0; i < Math.min(out.length - 2, 2048); i++) {
    if (out[i] === 0xff && (out[i + 1] & 0xf6) === 0xf0) {
      return i > 0 ? out.subarray(i) : out;
    }
  }
  return out;
}

function isMpegTsBuffer(data: Uint8Array): boolean {
  if (data.length < 376) return false;
  for (let i = 0; i <= Math.min(data.length - 376, 188); i++) {
    if (data[i] === 0x47 && data[i + 188] === 0x47) return true;
  }
  return false;
}

/**
 * Splits a mono PCM buffer into ~28s chunks at natural low-energy silence valleys
 * so speech is never cut mid-word and chunk start timestamps are exact to the sample.
 */
export function splitAudioAtSilence(
  mono: Float32Array,
  sampleRate: number,
  opts: { singleMaxSec?: number; targetSec?: number; minSec?: number; maxSec?: number } = {},
): Array<{ startSample: number; endSample: number; startSec: number; endSec: number }> {
  const totalSamples = mono.length;
  const totalSec = totalSamples / sampleRate;
  const singleMax = opts.singleMaxSec ?? SINGLE_CHUNK_MAX_SEC;
  const targetSec = opts.targetSec ?? TARGET_CHUNK_SEC;
  const minSec = opts.minSec ?? MIN_CHUNK_SEC;
  const maxSec = opts.maxSec ?? MAX_CHUNK_SEC;

  if (totalSec <= singleMax) {
    return [{ startSample: 0, endSample: totalSamples, startSec: 0, endSec: totalSec }];
  }

  const frameLen = Math.max(1, Math.round(sampleRate * 0.1));
  const frameCount = Math.ceil(totalSamples / frameLen);
  const rms = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const s = f * frameLen;
    const e = Math.min(totalSamples, s + frameLen);
    let sum = 0;
    for (let i = s; i < e; i++) {
      const v = mono[i];
      sum += v * v;
    }
    rms[f] = Math.sqrt(sum / Math.max(1, e - s));
  }

  const ranges: Array<{ startSample: number; endSample: number; startSec: number; endSec: number }> = [];
  let cursorSample = 0;

  while (cursorSample < totalSamples) {
    const remainingSec = (totalSamples - cursorSample) / sampleRate;
    if (remainingSec <= singleMax) {
      ranges.push({
        startSample: cursorSample,
        endSample: totalSamples,
        startSec: cursorSample / sampleRate,
        endSec: totalSamples / sampleRate,
      });
      break;
    }

    const searchStartSec = Math.max(cursorSample / sampleRate + minSec, cursorSample / sampleRate + targetSec - 6);
    const searchEndSec = Math.min(totalSec - 6, cursorSample / sampleRate + maxSec);
    const fStart = Math.min(frameCount - 1, Math.max(0, Math.floor(searchStartSec * 10)));
    const fEnd = Math.min(frameCount - 1, Math.max(fStart, Math.floor(searchEndSec * 10)));

    let bestFrame = Math.min(frameCount - 1, Math.round((cursorSample / sampleRate + targetSec) * 10));
    let bestEnergy = Number.POSITIVE_INFINITY;
    for (let f = fStart; f <= fEnd; f++) {
      const e3 = (rms[Math.max(0, f - 1)] + rms[f] + rms[Math.min(frameCount - 1, f + 1)]) / 3;
      if (e3 < bestEnergy) {
        bestEnergy = e3;
        bestFrame = f;
      }
    }

    const cutSample = Math.min(
      totalSamples,
      Math.max(cursorSample + Math.round(minSec * sampleRate), bestFrame * frameLen),
    );
    ranges.push({
      startSample: cursorSample,
      endSample: cutSample,
      startSec: cursorSample / sampleRate,
      endSec: cutSample / sampleRate,
    });
    cursorSample = cutSample;
  }

  return ranges;
}

function concatUint8Arrays(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.byteLength, 0);
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    merged.set(p, pos);
    pos += p.byteLength;
  }
  return merged;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function fetchMp4Buffer(
  url: string,
  onProgress?: (pct: number | undefined) => void,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const resp = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

  const total = Number(resp.headers.get('content-length') || 0);
  if (total > MAX_FETCH_BYTES) {
    throw new Error(`视频体积过大（${Math.round(total / 1024 / 1024)} MB），暂不支持整段听译`);
  }

  if (!resp.body) {
    return new Uint8Array(await resp.arrayBuffer());
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      loaded += value.byteLength;
      if (loaded > MAX_FETCH_BYTES) {
        reader.cancel().catch(() => {});
        throw new Error('视频体积超过 48 MB，暂不支持整段听译');
      }
      chunks.push(value);
      if (total > 0) {
        onProgress?.(Math.min(99, Math.round((loaded / total) * 100)));
      } else {
        onProgress?.(undefined);
      }
    }
  }

  return concatUint8Arrays(chunks);
}

function resolveHlsUri(baseUrl: string, ref: string): string {
  try {
    return new URL(ref, baseUrl).toString();
  } catch {
    return ref;
  }
}

interface HlsFetchResult {
  initSegment: Uint8Array | null;
  segments: Uint8Array[];
}

interface HlsSegSpec {
  url: string;
  range?: { start: number; end: number };
}

function parseByteRangeAttr(spec: string, prevEnd: number): { start: number; end: number } | undefined {
  const m = spec.match(/^(\d+)(?:@(\d+))?$/);
  if (!m) return undefined;
  const len = Number(m[1]);
  const start = m[2] != null ? Number(m[2]) : prevEnd;
  if (!Number.isFinite(len) || len <= 0 || !Number.isFinite(start) || start < 0) return undefined;
  return { start, end: start + len - 1 };
}

async function fetchHlsSegments(
  playlistUrl: string,
  onProgress?: (pct: number | undefined) => void,
  signal?: AbortSignal,
): Promise<HlsFetchResult> {
  const fetchText = async (u: string) => {
    const r = await fetch(u, { mode: 'cors', credentials: 'omit', signal });
    if (!r.ok) throw new Error(`HLS HTTP ${r.status}`);
    return await r.text();
  };

  let curUrl = playlistUrl;
  let text = await fetchText(curUrl);

  if (text.includes('#EXT-X-STREAM-INF') || text.includes('#EXT-X-MEDIA:')) {
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    let picked = '';

    // 1. Prefer dedicated TYPE=AUDIO playlist (smallest & guaranteed audio)
    for (const line of lines) {
      if (line.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/i.test(line)) {
        const m = line.match(/URI="([^"]+)"/);
        if (m?.[1]) {
          picked = resolveHlsUri(curUrl, m[1]);
          break;
        }
      }
    }

    // 2. Fallback: lowest-bandwidth stream variant
    if (!picked) {
      const variants: Array<{ bw: number; uri: string }> = [];
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('#EXT-X-STREAM-INF:')) {
          const bwMatch = lines[i].match(/BANDWIDTH=(\d+)/);
          const nextUri = lines.slice(i + 1).find((l) => l && !l.startsWith('#'));
          if (nextUri) {
            variants.push({
              bw: bwMatch ? Number(bwMatch[1]) : Number.MAX_SAFE_INTEGER,
              uri: resolveHlsUri(curUrl, nextUri),
            });
          }
        }
      }
      variants.sort((a, b) => a.bw - b.bw);
      if (variants[0]) picked = variants[0].uri;
    }

    if (!picked) throw new Error('未能解析 HLS 音轨列表');
    curUrl = picked;
    text = await fetchText(curUrl);
  }

  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let initSpec: HlsSegSpec | null = null;
  const segSpecs: HlsSegSpec[] = [];
  let accumSec = 0;
  let nextDur = 0;
  let nextRange: { start: number; end: number } | undefined;
  let lastByteEnd = 0;

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-MAP:')) {
      const uriMatch = line.match(/URI="([^"]+)"/);
      const brMatch = line.match(/BYTERANGE="([^"]+)"/);
      if (uriMatch?.[1]) {
        const range = brMatch?.[1] ? parseByteRangeAttr(brMatch[1], 0) : undefined;
        initSpec = { url: resolveHlsUri(curUrl, uriMatch[1]), range };
      }
    } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
      const br = parseByteRangeAttr(line.slice('#EXT-X-BYTERANGE:'.length).trim(), lastByteEnd);
      if (br) {
        nextRange = br;
        lastByteEnd = br.end + 1;
      }
    } else if (line.startsWith('#EXTINF:')) {
      const m = line.match(/#EXTINF:([\d.]+)/);
      nextDur = m ? parseFloat(m[1]) || 0 : 0;
    } else if (!line.startsWith('#')) {
      segSpecs.push({ url: resolveHlsUri(curUrl, line), range: nextRange });
      nextRange = undefined;
      accumSec += nextDur || 3;
      nextDur = 0;
      if (accumSec >= MAX_DURATION_SEC) break;
    }
  }

  if (segSpecs.length === 0) throw new Error('HLS 播放列表中没有音轨分片');

  const fetchOne = async (spec: HlsSegSpec): Promise<Uint8Array> => {
    const headers: Record<string, string> = {};
    if (spec.range) headers.Range = `bytes=${spec.range.start}-${spec.range.end}`;
    const r = await fetch(spec.url, { mode: 'cors', credentials: 'omit', headers, signal });
    if (!r.ok && r.status !== 206) throw new Error(`HLS segment HTTP ${r.status}`);
    return new Uint8Array(await r.arrayBuffer());
  };

  let initSegment: Uint8Array | null = null;
  const segments: Uint8Array[] = [];
  let totalBytes = 0;
  let completed = 0;
  const totalCount = segSpecs.length + (initSpec ? 1 : 0);

  if (initSpec) {
    initSegment = await fetchOne(initSpec);
    totalBytes += initSegment.byteLength;
    completed++;
    onProgress?.(Math.min(99, Math.round((completed / totalCount) * 100)));
  }

  const CONCURRENCY = 4;
  for (let i = 0; i < segSpecs.length; i += CONCURRENCY) {
    const slice = segSpecs.slice(i, i + CONCURRENCY);
    const fetched = await Promise.all(slice.map(fetchOne));
    for (const chunk of fetched) {
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_FETCH_BYTES) {
        throw new Error('视频音轨体积超过 48 MB，暂不支持整段听译');
      }
      segments.push(chunk);
      completed++;
      onProgress?.(Math.min(99, Math.round((completed / totalCount) * 100)));
    }
  }

  return { initSegment, segments };
}

async function resampleToMono16k(decoded: AudioBuffer, maxSec: number): Promise<Float32Array> {
  const targetRate = 16000;
  const durationSec = Math.min(decoded.duration, maxSec);
  const targetFrames = Math.max(1, Math.ceil(durationSec * targetRate));
  const offline = new OfflineAudioContext(1, targetFrames, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0, 0, durationSec);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

async function decodeMono16kFromBytes(
  ctx: AudioContext,
  bytes: Uint8Array,
  maxSec: number,
): Promise<Float32Array> {
  // If this is an MPEG-TS container (.ts), demux raw ADTS AAC first!
  let decodeTarget = bytes;
  if (isMpegTsBuffer(bytes)) {
    const adts = extractAdtsFromMpegTs(bytes);
    if (!adts || adts.byteLength === 0) {
      throw new Error('TS 流中未找到 AAC 音轨');
    }
    decodeTarget = adts;
  }
  const decoded = await ctx.decodeAudioData(toArrayBuffer(decodeTarget));
  if (!decoded || decoded.duration <= 0.05 || decoded.numberOfChannels === 0) {
    throw new Error('NO_AUDIO');
  }
  return await resampleToMono16k(decoded, maxSec);
}

export async function extractAudioWavFromMp4Url(
  url: string,
  opts: {
    onStage?: (stage: 'fetch' | 'decode', pct?: number) => void;
    signal?: AbortSignal;
  } = {},
): Promise<ExtractedAudioWav> {
  opts.onStage?.('fetch', 0);
  const isHls = /\.m3u8(?:\?|#|$)/i.test(url);

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('当前浏览器不支持 Web Audio API');

  let mono: Float32Array;
  const targetRate = 16000;

  if (isHls) {
    const { initSegment, segments } = await fetchHlsSegments(
      url,
      (pct) => opts.onStage?.('fetch', pct),
      opts.signal,
    );
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    opts.onStage?.('decode');

    const ctx = new AudioCtx();
    try {
      const combined = concatUint8Arrays(initSegment ? [initSegment, ...segments] : segments);
      try {
        mono = await decodeMono16kFromBytes(ctx, combined, MAX_DURATION_SEC);
      } catch (wholeErr) {
        // Fallback for fMP4 / multi-segment HLS where Chrome rejects multi-moof concatenation:
        // decode each segment paired with `initSegment` individually and stitch PCM seamlessly!
        if (!initSegment && !isMpegTsBuffer(segments[0])) {
          console.warn('[Paraline XVideo] HLS decode failed for', url, wholeErr);
          throw new Error('音轨解码失败，请刷新页面或换条推文重试');
        }
        const pcmParts: Float32Array[] = [];
        let totalSamples = 0;
        const maxSamples = MAX_DURATION_SEC * targetRate;
        for (const seg of segments) {
          if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          const segBuf = initSegment ? concatUint8Arrays([initSegment, seg]) : seg;
          try {
            const pcm = await decodeMono16kFromBytes(ctx, segBuf, MAX_DURATION_SEC);
            pcmParts.push(pcm);
            totalSamples += pcm.length;
            if (totalSamples >= maxSamples) break;
          } catch {
            // Skip isolated corrupt/empty trailing segment
          }
        }
        if (totalSamples < targetRate * 0.1) {
          console.warn('[Paraline XVideo] HLS per-segment decode failed for', url, wholeErr);
          throw new Error('音轨解码失败，请刷新页面或换条推文重试');
        }
        const finalLen = Math.min(totalSamples, maxSamples);
        mono = new Float32Array(finalLen);
        let pos = 0;
        for (const part of pcmParts) {
          const take = Math.min(part.length, finalLen - pos);
          if (take <= 0) break;
          mono.set(part.subarray(0, take), pos);
          pos += take;
        }
      }
    } finally {
      ctx.close().catch(() => {});
    }
  } else {
    const rawBytes = await fetchMp4Buffer(url, (pct) => opts.onStage?.('fetch', pct), opts.signal);
    if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    opts.onStage?.('decode');

    const ctx = new AudioCtx();
    try {
      mono = await decodeMono16kFromBytes(ctx, rawBytes, MAX_DURATION_SEC);
    } catch (e) {
      if ((e as Error)?.message === 'NO_AUDIO') throw e;
      console.warn('[Paraline XVideo] decodeAudioData failed for', url, e);
      throw new Error('音轨解码失败，请刷新页面或换条推文重试');
    } finally {
      ctx.close().catch(() => {});
    }
  }

  const durationSec = mono.length / targetRate;
  if (durationSec <= 0.1) throw new Error('NO_AUDIO');

  // Quick energy check to detect muted/silent GIF-like videos before wasting API tokens
  let sumSq = 0;
  const step = Math.max(1, Math.floor(mono.length / 8000));
  let count = 0;
  for (let i = 0; i < mono.length; i += step) {
    const v = mono[i];
    sumSq += v * v;
    count++;
  }
  const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
  if (rms < 0.0005) {
    throw new Error('NO_AUDIO');
  }

  const ranges = splitAudioAtSilence(mono, targetRate);
  const chunks: ExtractedAudioChunk[] = ranges.map((r, index) => {
    const slice = mono.subarray(r.startSample, r.endSample);
    const wavBytes = encodeWavPcm16(slice, targetRate);
    return {
      index,
      startSec: r.startSec,
      endSec: r.endSec,
      base64: uint8ToBase64(wavBytes),
      bytes: wavBytes.byteLength,
    };
  });

  const totalBytes = chunks.reduce((acc, c) => acc + c.bytes, 0);
  return {
    base64: chunks.length === 1 ? chunks[0].base64 : '',
    durationSec,
    sampleRate: targetRate,
    bytes: totalBytes,
    chunks,
  };
}
