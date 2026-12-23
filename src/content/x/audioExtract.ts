// Pure-frontend browser audio extractor for X videos:
// Supports BOTH direct MP4 and HLS (.m3u8 fMP4/AAC audio tracks):
// Fetches lightweight media -> decodes with Web Audio API -> downsamples to 16 kHz (or 12 kHz)
// mono 16-bit PCM WAV -> base64 string ready for Gemini Multimodal or Whisper API.

const MAX_FETCH_BYTES = 48 * 1024 * 1024; // 48 MB safety cap
const MAX_DURATION_SEC = 600; // 10 minutes max to stay within API payload limits

export interface ExtractedAudioWav {
  base64: string;
  durationSec: number;
  sampleRate: number;
  bytes: number;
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

function concatUint8Arrays(parts: Uint8Array[]): ArrayBuffer {
  const total = parts.reduce((acc, p) => acc + p.byteLength, 0);
  const merged = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    merged.set(p, pos);
    pos += p.byteLength;
  }
  return merged.buffer;
}

async function fetchMp4Buffer(
  url: string,
  onProgress?: (pct: number | undefined) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const resp = await fetch(url, { mode: 'cors', credentials: 'omit', signal });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);

  const total = Number(resp.headers.get('content-length') || 0);
  if (total > MAX_FETCH_BYTES) {
    throw new Error(`视频体积过大（${Math.round(total / 1024 / 1024)} MB），暂不支持整段听译`);
  }

  if (!resp.body) {
    return await resp.arrayBuffer();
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

/**
 * Fetches an HLS (.m3u8) playlist (preferring dedicated TYPE=AUDIO fMP4 track, else lowest-bandwidth variant)
 * and concatenates init + media segments into a single decodable ArrayBuffer.
 */
async function fetchHlsBuffer(
  playlistUrl: string,
  onProgress?: (pct: number | undefined) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const fetchText = async (u: string) => {
    const r = await fetch(u, { mode: 'cors', credentials: 'omit', signal });
    if (!r.ok) throw new Error(`HLS HTTP ${r.status}`);
    return await r.text();
  };

  let curUrl = playlistUrl;
  let text = await fetchText(curUrl);

  // If this is a master playlist, pick audio-only track first (super lightweight!), else lowest-bandwidth variant
  if (text.includes('#EXT-X-STREAM-INF') || text.includes('#EXT-X-MEDIA:')) {
    const lines = text.split(/\r?\n/).map((l) => l.trim());
    let picked = '';

    // 1. Prefer dedicated TYPE=AUDIO playlist
    for (const line of lines) {
      if (line.startsWith('#EXT-X-MEDIA:') && /TYPE=AUDIO/i.test(line)) {
        const m = line.match(/URI="([^"]+)"/);
        if (m?.[1]) {
          picked = resolveHlsUri(curUrl, m[1]);
          break;
        }
      }
    }

    // 2. Fallback: lowest-bandwidth #EXT-X-STREAM-INF variant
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

  // Parse media playlist segments (with optional #EXT-X-MAP init segment for fMP4/.m4s)
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let initUrl = '';
  const segUrls: string[] = [];
  let accumSec = 0;
  let nextDur = 0;

  for (const line of lines) {
    if (!line) continue;
    if (line.startsWith('#EXT-X-MAP:')) {
      const m = line.match(/URI="([^"]+)"/);
      if (m?.[1]) initUrl = resolveHlsUri(curUrl, m[1]);
    } else if (line.startsWith('#EXTINF:')) {
      const m = line.match(/#EXTINF:([\d.]+)/);
      nextDur = m ? parseFloat(m[1]) || 0 : 0;
    } else if (!line.startsWith('#')) {
      segUrls.push(resolveHlsUri(curUrl, line));
      accumSec += nextDur || 3;
      nextDur = 0;
      if (accumSec >= MAX_DURATION_SEC) break;
    }
  }

  if (segUrls.length === 0) throw new Error('HLS 播放列表中没有音轨分片');

  const allUrls = initUrl ? [initUrl, ...segUrls] : segUrls;
  const buffers: Uint8Array[] = [];
  let totalBytes = 0;
  let completed = 0;

  // Fetch in small batches of 4 to stay fast and gentle on memory
  const CONCURRENCY = 4;
  for (let i = 0; i < allUrls.length; i += CONCURRENCY) {
    const slice = allUrls.slice(i, i + CONCURRENCY);
    const fetched = await Promise.all(
      slice.map(async (u) => {
        const r = await fetch(u, { mode: 'cors', credentials: 'omit', signal });
        if (!r.ok) throw new Error(`HLS segment HTTP ${r.status}`);
        return new Uint8Array(await r.arrayBuffer());
      }),
    );
    for (const chunk of fetched) {
      totalBytes += chunk.byteLength;
      if (totalBytes > MAX_FETCH_BYTES) {
        throw new Error('视频音轨体积超过 48 MB，暂不支持整段听译');
      }
      buffers.push(chunk);
      completed++;
      onProgress?.(Math.min(99, Math.round((completed / allUrls.length) * 100)));
    }
  }

  return concatUint8Arrays(buffers);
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
  const rawBuffer = isHls
    ? await fetchHlsBuffer(url, (pct) => opts.onStage?.('fetch', pct), opts.signal)
    : await fetchMp4Buffer(url, (pct) => opts.onStage?.('fetch', pct), opts.signal);
  if (opts.signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  opts.onStage?.('decode');
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('当前浏览器不支持 Web Audio API');

  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
  } catch {
    throw new Error('NO_AUDIO');
  } finally {
    ctx.close().catch(() => {});
  }

  if (!decoded || decoded.duration <= 0.1 || decoded.numberOfChannels === 0) {
    throw new Error('NO_AUDIO');
  }

  const durationSec = Math.min(decoded.duration, MAX_DURATION_SEC);
  // Use 16 kHz for <= 5 min videos (optimal Whisper/Gemini clarity) and 12 kHz for 5–10 min to keep payload lean
  const targetRate = durationSec > 300 ? 12000 : 16000;
  const targetFrames = Math.max(1, Math.ceil(durationSec * targetRate));

  const offline = new OfflineAudioContext(1, targetFrames, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0, 0, durationSec);
  const rendered = await offline.startRendering();
  const mono = rendered.getChannelData(0);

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

  const wavBytes = encodeWavPcm16(mono, targetRate);
  const base64 = uint8ToBase64(wavBytes);
  return {
    base64,
    durationSec,
    sampleRate: targetRate,
    bytes: wavBytes.byteLength,
  };
}
