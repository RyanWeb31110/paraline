// Translation cache: in-memory LRU + IndexedDB persistence with per-channel/model isolation,
// 64-bit dual hashing, batch lookup, LRU eviction, hit savings stats, and JSON export/import.

const DB_NAME = 'paraline_cache_v1';
const DB_VERSION = 2;
const STORE_NAME = 'translations';
const META_STORE = 'meta';
const MAX_MEM = 1000;
const MAX_DB_ENTRIES = 10000;
const PRUNE_EVERY_WRITES = 40;

export interface CacheEntry {
  k: string;
  v: string;
  e?: string;
  t: number;
  u: number;
  l?: number;
}

export interface CacheStats {
  count: number;
  hits: number;
  savedChars: number;
}

const memCache = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;
let writesSincePrune = 0;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null, retryLater = false) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (retryLater) dbPromise = null;
      resolve(db);
    };
    // Safety timeout: IndexedDB must NEVER deadlock translation requests
    const timer = setTimeout(() => finish(null, true), 2000);
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        let store: IDBObjectStore;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          store = db.createObjectStore(STORE_NAME, { keyPath: 'k' });
        } else {
          store = req.transaction!.objectStore(STORE_NAME);
        }
        if (!store.indexNames.contains('by_lastUsed')) {
          store.createIndex('by_lastUsed', 'u', { unique: false });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: 'k' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        finish(db, false);
      };
      req.onblocked = () => finish(null, true);
      req.onerror = () => finish(null, true);
    } catch {
      finish(null, true);
    }
  });
  return dbPromise;
}

export function normalizeCacheText(text: string): string {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Builds a strict per-channel + per-model scope tag so different models or API relays
 * never cross-contaminate each other's cached translations.
 */
export function makeProfileCacheTag(
  profile: { provider?: string; base?: string; model?: string } | null | undefined,
): string {
  if (!profile) return 'google';
  const provider = String(profile.provider || 'custom').trim().toLowerCase();
  const base = String(profile.base || '').trim().toLowerCase().replace(/\/+$/, '');
  const model = String(profile.model || '').trim();
  return `${provider}|${base}|${model}`;
}

function fnv1a32(str: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// 64-bit dual FNV-1a hash over normalized text + strict channel/model tag
export function makeCacheKey(text: string, targetLang: string, domain: string, modelTag: string): string {
  const norm = normalizeCacheText(text);
  const input = `${targetLang}|${domain}|${modelTag}|${norm}`;
  const h1 = fnv1a32(input, 0x811c9dc5).toString(36);
  const h2 = fnv1a32(`${norm.length}:${input}`, 0x9e3779b1).toString(36);
  return `${targetLang}_${domain}_${h1}${h2}_${norm.length}`;
}

function setMem(key: string, val: string) {
  if (memCache.has(key)) memCache.delete(key);
  else if (memCache.size >= MAX_MEM) {
    const first = memCache.keys().next().value;
    if (first) memCache.delete(first);
  }
  memCache.set(key, val);
}

export async function getCached(key: string): Promise<string | null> {
  const mem = memCache.get(key);
  if (mem !== undefined) {
    setMem(key, mem);
    return mem;
  }
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const entry = req.result as CacheEntry | undefined;
        const val = entry?.v;
        if (val) {
          setMem(key, val);
          // Refresh LRU timestamp lazily without blocking read
          void touchEntries([key]);
        }
        resolve(val ?? null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedBatch(keys: string[]): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const missing: string[] = [];

  for (const key of keys) {
    const mem = memCache.get(key);
    if (mem !== undefined) {
      setMem(key, mem);
      result.set(key, mem);
    } else {
      missing.push(key);
    }
  }

  if (missing.length === 0) return result;

  const db = await openDb();
  if (!db) return result;

  return new Promise((resolve) => {
    const touched: string[] = [];
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      let left = missing.length;
      for (const key of missing) {
        const req = store.get(key);
        req.onsuccess = () => {
          const entry = req.result as CacheEntry | undefined;
          if (entry?.v) {
            setMem(key, entry.v);
            result.set(key, entry.v);
            touched.push(key);
          }
          if (--left === 0) {
            if (touched.length > 0) void touchEntries(touched);
            resolve(result);
          }
        };
        req.onerror = () => {
          if (--left === 0) {
            if (touched.length > 0) void touchEntries(touched);
            resolve(result);
          }
        };
      }
    } catch {
      resolve(result);
    }
  });
}

async function touchEntries(keys: string[]): Promise<void> {
  const db = await openDb();
  if (!db || keys.length === 0) return;
  const now = Date.now();
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const key of keys) {
        const req = store.get(key);
        req.onsuccess = () => {
          const entry = req.result as CacheEntry | undefined;
          if (entry && now - (entry.u || entry.t || 0) > 60_000) {
            entry.u = now;
            store.put(entry);
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function pruneIfNeeded(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const countReq = store.count();
      countReq.onsuccess = () => {
        const total = countReq.result || 0;
        const excess = total - MAX_DB_ENTRIES;
        if (excess <= 0) {
          resolve();
          return;
        }
        // Delete oldest ~excess + 200 entries by lastUsed index
        let toDelete = excess + 200;
        const idx = store.index('by_lastUsed');
        const cursorReq = idx.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor && toDelete > 0) {
            memCache.delete(String(cursor.primaryKey));
            cursor.delete();
            toDelete--;
            cursor.continue();
          }
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function setCached(
  key: string,
  value: string,
  meta?: { engine?: string; sourceLen?: number },
): Promise<void> {
  if (!value || !value.trim()) return;
  setMem(key, value);
  const db = await openDb();
  if (!db) return;
  const now = Date.now();
  const entry: CacheEntry = {
    k: key,
    v: value,
    e: meta?.engine,
    t: now,
    u: now,
    l: meta?.sourceLen,
  };
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  writesSincePrune++;
  if (writesSincePrune >= PRUNE_EVERY_WRITES) {
    writesSincePrune = 0;
    void pruneIfNeeded();
  }
}

export async function recordCacheHits(hitCount: number, savedChars: number): Promise<void> {
  if (hitCount <= 0) return;
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(META_STORE, 'readwrite');
      const store = tx.objectStore(META_STORE);
      const req = store.get('stats');
      req.onsuccess = () => {
        const cur = (req.result as { k: string; hits?: number; savedChars?: number } | undefined) || {
          k: 'stats',
          hits: 0,
          savedChars: 0,
        };
        store.put({
          k: 'stats',
          hits: (cur.hits || 0) + hitCount,
          savedChars: (cur.savedChars || 0) + Math.max(0, savedChars),
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCacheStats(): Promise<CacheStats> {
  const db = await openDb();
  if (!db) return { count: memCache.size, hits: 0, savedChars: 0 };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME, META_STORE], 'readonly');
      let count = 0;
      let hits = 0;
      let savedChars = 0;
      const cReq = tx.objectStore(STORE_NAME).count();
      cReq.onsuccess = () => {
        count = cReq.result || 0;
      };
      const mReq = tx.objectStore(META_STORE).get('stats');
      mReq.onsuccess = () => {
        const res = mReq.result as { hits?: number; savedChars?: number } | undefined;
        hits = res?.hits || 0;
        savedChars = res?.savedChars || 0;
      };
      tx.oncomplete = () => resolve({ count, hits, savedChars });
      tx.onerror = () => resolve({ count: memCache.size, hits: 0, savedChars: 0 });
    } catch {
      resolve({ count: memCache.size, hits: 0, savedChars: 0 });
    }
  });
}

export async function countCacheEntries(): Promise<number> {
  const s = await getCacheStats();
  return s.count;
}

export async function clearCache(): Promise<void> {
  memCache.clear();
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME, META_STORE], 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.objectStore(META_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function exportCacheEntries(): Promise<CacheEntry[]> {
  const db = await openDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as CacheEntry[]) || []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function importCacheEntries(entries: unknown): Promise<number> {
  if (!Array.isArray(entries)) return 0;
  const db = await openDb();
  if (!db) return 0;
  const now = Date.now();
  const valid: CacheEntry[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<CacheEntry>;
    if (typeof item.k !== 'string' || !item.k || typeof item.v !== 'string' || !item.v.trim()) continue;
    valid.push({
      k: item.k,
      v: item.v,
      e: typeof item.e === 'string' ? item.e : undefined,
      t: typeof item.t === 'number' ? item.t : now,
      u: typeof item.u === 'number' ? item.u : now,
      l: typeof item.l === 'number' ? item.l : undefined,
    });
  }
  if (valid.length === 0) return 0;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const entry of valid) {
        setMem(entry.k, entry.v);
        store.put(entry);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  void pruneIfNeeded();
  return valid.length;
}
