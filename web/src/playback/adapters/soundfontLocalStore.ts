import { PlaybackDomainError } from "../core/errors";
import { MAX_SOUNDFONT_BYTES, parseSoundFont } from "../core/soundfontParser";
import type {
  LocalSoundFontClearResult,
  LocalSoundFontMetadata,
  LocalSoundFontSaveResult,
  LocalSoundFontStorePort,
  LocalSoundFontStoredBank,
} from "../ports";

export const LOCAL_SOUNDFONT_DB_NAME = "jiwa-local-soundfont-v1";
export const LOCAL_SOUNDFONT_STORE_NAME = "soundfonts";
export const LOCAL_SOUNDFONT_CACHE_NAME = "jiwa-local-soundfont-v1";
export const LOCAL_SOUNDFONT_CACHE_URL = "https://jiwa.local/soundfont/active";

const ACTIVE_KEY = "active";
const META_HEADER = "X-Jiwa-Soundfont-Meta";
const DEFAULT_FILENAME = "local-soundfont.sf2";
const MAX_FILENAME_LEN = 128;
const UNSAFE_NAME_RE = /[/\\\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export interface SoundfontLocalStoreOptions {
  readonly maxBytes?: number;
  readonly indexedDB?: IDBFactory | null;
  readonly cacheStorage?: CacheStorage | null;
  readonly now?: () => number;
}

interface StoredRecord {
  readonly buffer: ArrayBuffer;
  readonly metadata: LocalSoundFontMetadata;
}

function sanitizeSoundFontFilename(raw: string): string {
  const cleaned = raw.replace(UNSAFE_NAME_RE, "").replace(/\s+/g, " ").trim();
  if (cleaned.length === 0) return DEFAULT_FILENAME;
  return cleaned.length > MAX_FILENAME_LEN ? cleaned.slice(0, MAX_FILENAME_LEN) : cleaned;
}

function isStoredRecord(val: unknown): val is StoredRecord {
  if (!val || typeof val !== "object") return false;
  const rec = val as Record<string, unknown>;
  const meta = rec["metadata"] as Record<string, unknown> | undefined;
  return (
    rec["buffer"] instanceof ArrayBuffer &&
    typeof meta === "object" &&
    meta !== null &&
    typeof meta["name"] === "string" &&
    typeof meta["bytes"] === "number" &&
    (meta["format"] === "sf2" || meta["format"] === "sf3") &&
    typeof meta["presetCount"] === "number" &&
    typeof meta["updatedAt"] === "number"
  );
}

function parseMetaHeader(raw: string | null): LocalSoundFontMetadata | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(decodeURIComponent(raw)) as Record<string, unknown>;
    if (typeof p["name"] !== "string" || typeof p["bytes"] !== "number" || (p["format"] !== "sf2" && p["format"] !== "sf3") || typeof p["presetCount"] !== "number" || typeof p["updatedAt"] !== "number") return null;
    return Object.freeze({ name: p["name"], bytes: p["bytes"], format: p["format"], presetCount: p["presetCount"], updatedAt: p["updatedAt"], storage: "cache" });
  } catch { return null; }
}

function openIdb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = factory.open(LOCAL_SOUNDFONT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOCAL_SOUNDFONT_STORE_NAME)) {
        db.createObjectStore(LOCAL_SOUNDFONT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });
}

async function withIdbStore<T>(
  factory: IDBFactory,
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openIdb(factory);
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(LOCAL_SOUNDFONT_STORE_NAME, mode);
      const req = op(tx.objectStore(LOCAL_SOUNDFONT_STORE_NAME));
      let result: T;
      let hasResult = false;
      req.onsuccess = () => { result = req.result; hasResult = true; };
      req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
      tx.oncomplete = () => resolve(hasResult ? result! : (undefined as T));
      tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    });
  } finally {
    try { db.close(); } catch { /* ignore close errors */ }
  }
}

/** Fault-isolated 3-tier local SoundFont store (IndexedDB -> Cache API -> memory). */
export class SoundfontLocalStore implements LocalSoundFontStorePort {
  private readonly maxBytes: number;
  private readonly injectedIdb?: IDBFactory | null;
  private readonly injectedCache?: CacheStorage | null;
  private readonly now: () => number;
  private memoryRecord: StoredRecord | null = null;

  constructor(options?: SoundfontLocalStoreOptions) {
    // Zero constructor I/O: never read globalThis.indexedDB or globalThis.caches here.
    const rawMax = options?.maxBytes ?? MAX_SOUNDFONT_BYTES;
    this.maxBytes = Number.isFinite(rawMax) && rawMax > 0 ? Math.floor(rawMax) : MAX_SOUNDFONT_BYTES;
    this.injectedIdb = options?.indexedDB;
    this.injectedCache = options?.cacheStorage;
    this.now = options?.now ?? (() => Date.now());
  }

  private resolveIdb(): IDBFactory | null {
    if (this.injectedIdb !== undefined) return this.injectedIdb;
    try { return (globalThis as { indexedDB?: IDBFactory }).indexedDB ?? null; }
    catch { return null; }
  }

  private resolveCache(): CacheStorage | null {
    if (this.injectedCache !== undefined) return this.injectedCache;
    try { return (globalThis as { caches?: CacheStorage }).caches ?? null; }
    catch { return null; }
  }

  async save(buffer: ArrayBuffer, name: string): Promise<LocalSoundFontSaveResult> {
    if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) {
      return { ok: false, reason: "empty-buffer", detail: "SoundFont file is empty" };
    }
    if (buffer.byteLength > this.maxBytes) {
      return { ok: false, reason: "size-limit-exceeded", detail: `SoundFont exceeds ${this.maxBytes} bytes` };
    }

    const cloned = buffer.slice(0);
    let parsed;
    try {
      parsed = parseSoundFont(cloned, { maxBytes: this.maxBytes });
    } catch (err) {
      const detail = err instanceof PlaybackDomainError ? err.message : "Invalid SoundFont binary";
      return { ok: false, reason: "invalid-soundfont", detail };
    }

    const baseMeta = {
      name: sanitizeSoundFontFilename(name),
      bytes: cloned.byteLength,
      format: parsed.format,
      presetCount: parsed.presets.length,
      updatedAt: this.now(),
    };

    const idb = this.resolveIdb();
    if (idb) {
      const meta: LocalSoundFontMetadata = Object.freeze({ ...baseMeta, storage: "indexeddb" });
      try {
        await withIdbStore(idb, "readwrite", (store) => store.put({ buffer: cloned, metadata: meta }, ACTIVE_KEY));
        this.memoryRecord = null;
        return { ok: true, metadata: meta };
      } catch { /* fall through to Cache API */ }
    }

    const caches = this.resolveCache();
    if (caches) {
      const meta: LocalSoundFontMetadata = Object.freeze({ ...baseMeta, storage: "cache" });
      try {
        const cache = await caches.open(LOCAL_SOUNDFONT_CACHE_NAME);
        await cache.put(
          LOCAL_SOUNDFONT_CACHE_URL,
          new Response(cloned.slice(0), {
            headers: {
              "Content-Type": "application/octet-stream",
              [META_HEADER]: encodeURIComponent(JSON.stringify(meta)),
            },
          })
        );
        this.memoryRecord = null;
        return { ok: true, metadata: meta };
      } catch { /* fall through to memory */ }
    }

    const meta: LocalSoundFontMetadata = Object.freeze({ ...baseMeta, storage: "memory" });
    this.memoryRecord = { buffer: cloned, metadata: meta };
    return { ok: true, metadata: meta };
  }

  async load(): Promise<LocalSoundFontStoredBank | null> {
    const idb = this.resolveIdb();
    if (idb) {
      try {
        const raw = await withIdbStore<unknown>(idb, "readonly", (store) => store.get(ACTIVE_KEY));
        if (raw !== undefined) {
          const valid = await this.verifyOrEvict(raw, "indexeddb");
          if (valid) return valid;
        }
      } catch { /* fall through */ }
    }

    const caches = this.resolveCache();
    if (caches) {
      try {
        const cache = await caches.open(LOCAL_SOUNDFONT_CACHE_NAME);
        const res = await cache.match(LOCAL_SOUNDFONT_CACHE_URL);
        if (res) {
          const meta = parseMetaHeader(res.headers.get(META_HEADER));
          const buf = await res.arrayBuffer();
          const valid = meta ? await this.verifyOrEvict({ buffer: buf, metadata: meta }, "cache") : null;
          if (valid) return valid;
          if (!meta) await this.clearCacheTier(caches);
        }
      } catch { /* fall through */ }
    }

    if (this.memoryRecord) {
      return { buffer: this.memoryRecord.buffer.slice(0), metadata: this.memoryRecord.metadata };
    }
    return null;
  }

  async getMetadata(): Promise<LocalSoundFontMetadata | null> {
    const idb = this.resolveIdb();
    if (idb) {
      try {
        const raw = await withIdbStore<unknown>(idb, "readonly", (store) => store.get(ACTIVE_KEY));
        if (isStoredRecord(raw)) {
          return Object.freeze({ ...raw.metadata, storage: "indexeddb" });
        }
      } catch { /* fall through */ }
    }

    const caches = this.resolveCache();
    if (caches) {
      try {
        const cache = await caches.open(LOCAL_SOUNDFONT_CACHE_NAME);
        const res = await cache.match(LOCAL_SOUNDFONT_CACHE_URL);
        const meta = res ? parseMetaHeader(res.headers.get(META_HEADER)) : null;
        if (meta) return meta;
      } catch { /* fall through */ }
    }

    return this.memoryRecord?.metadata ?? null;
  }

  async clear(): Promise<LocalSoundFontClearResult> {
    let cleared = this.memoryRecord !== null;
    this.memoryRecord = null;
    const idb = this.resolveIdb();
    if (idb) {
      try {
        const existing = await withIdbStore<unknown>(idb, "readonly", (store) => store.get(ACTIVE_KEY));
        if (existing !== undefined) {
          await withIdbStore(idb, "readwrite", (store) => store.delete(ACTIVE_KEY));
          cleared = true;
        }
      } catch { /* isolate tier error */ }
    }
    const caches = this.resolveCache();
    if (caches) {
      if (await this.clearCacheTier(caches)) cleared = true;
    }
    return { ok: true, cleared };
  }

  private async verifyOrEvict(
    raw: unknown,
    storage: "indexeddb" | "cache"
  ): Promise<LocalSoundFontStoredBank | null> {
    if (!isStoredRecord(raw)) {
      await this.evictTier(storage);
      return null;
    }
    try {
      const copy = raw.buffer.slice(0);
      parseSoundFont(copy, { maxBytes: this.maxBytes });
      return { buffer: copy, metadata: Object.freeze({ ...raw.metadata, storage }) };
    } catch {
      await this.evictTier(storage);
      return null;
    }
  }

  private async evictTier(storage: "indexeddb" | "cache"): Promise<void> {
    if (storage === "indexeddb") {
      const idb = this.resolveIdb();
      if (!idb) return;
      try { await withIdbStore(idb, "readwrite", (store) => store.delete(ACTIVE_KEY)); } catch { /* ignore */ }
      return;
    }
    const caches = this.resolveCache();
    if (caches) await this.clearCacheTier(caches);
  }

  private async clearCacheTier(caches: CacheStorage): Promise<boolean> {
    try {
      const cache = await caches.open(LOCAL_SOUNDFONT_CACHE_NAME);
      return await cache.delete(LOCAL_SOUNDFONT_CACHE_URL);
    } catch {
      return false;
    }
  }
}
