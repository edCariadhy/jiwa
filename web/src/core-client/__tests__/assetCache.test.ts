import { describe, expect, it, vi } from "vitest";
import {
  IMMUTABLE_ASSET_CACHE_NAME,
  VersionedAssetKey,
  CacheableResponsePolicy,
  ImmutableAssetCache,
  fetchImmutableCachedAsset,
} from "../assetCache";
import * as coreClientIndex from "../index";
import { BrowserWasmLoader, appendVersionQuery, clearGoRuntimeTimeouts } from "../wasmLoader";

const BASE_SUBPATH = "https://edcariadhy.github.io/jiwa/";
const IMMUTABLE_BUCKET = "jiwa-immutable-assets-v1";
const HASH_OLD = "aaaaaaaaaaaa";
const HASH_NEW = "bbbbbbbbbbbb";
const WASM_MAGIC_BYTES = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
const WASM_REL_OLD = `./jiwa-core.wasm?v=${HASH_OLD}`;
const WASM_REL_NEW = `./jiwa-core.wasm?v=${HASH_NEW}`;
const WASM_ABS_OLD = `${BASE_SUBPATH}jiwa-core.wasm?v=${HASH_OLD}`;
const WASM_ABS_NEW = `${BASE_SUBPATH}jiwa-core.wasm?v=${HASH_NEW}`;

interface FakeCacheRecord {
  cacheName: string;
  store: Map<string, Response>;
  putCalls: Array<{ key: string; contentType: string | null }>;
  deleteCalls: string[];
  matchCalls: string[];
}

function createFakeCaches(options?: {
  throwOnOpen?: Error;
  throwOnMatch?: Error;
  throwOnPut?: Error;
  throwOnKeys?: Error;
  throwOnDelete?: Error;
  deferPutPromise?: () => Promise<void>;
}) {
  const buckets = new Map<string, FakeCacheRecord>();
  const openCalls: string[] = [];

  const getOrCreate = (name: string): FakeCacheRecord => {
    let rec = buckets.get(name);
    if (!rec) {
      rec = { cacheName: name, store: new Map(), putCalls: [], deleteCalls: [], matchCalls: [] };
      buckets.set(name, rec);
    }
    return rec;
  };

  const cachesImpl = {
    async open(name: string) {
      openCalls.push(name);
      if (options?.throwOnOpen) throw options.throwOnOpen;
      const rec = getOrCreate(name);
      return {
        async match(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.matchCalls.push(key);
          if (options?.throwOnMatch) throw options.throwOnMatch;
          const hit = rec.store.get(key);
          return hit ? hit.clone() : undefined;
        },
        async put(req: RequestInfo | URL, res: Response) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.putCalls.push({ key, contentType: res.headers.get("content-type") });
          if (options?.deferPutPromise) await options.deferPutPromise();
          if (options?.throwOnPut) throw options.throwOnPut;
          if (res.bodyUsed) throw new TypeError("Body already used");
          rec.store.set(key, res.clone());
        },
        async keys() {
          if (options?.throwOnKeys) throw options.throwOnKeys;
          return Array.from(rec.store.keys()).map((url) => new Request(url));
        },
        async delete(req: RequestInfo | URL) {
          const key = typeof req === "string" ? req : req instanceof URL ? req.href : req.url;
          rec.deleteCalls.push(key);
          if (options?.throwOnDelete) throw options.throwOnDelete;
          return rec.store.delete(key);
        },
      };
    },
    async keys() {
      return Array.from(buckets.keys());
    },
    async delete(name: string) {
      return buckets.delete(name);
    },
    async has(name: string) {
      return buckets.has(name);
    },
    async match() {
      return undefined;
    },
  } as unknown as CacheStorage;

  return { cachesImpl, buckets, openCalls, seed: getOrCreate };
}

function makeWasmResponse(contentType = "application/wasm"): Response {
  return new Response(WASM_MAGIC_BYTES, {
    status: 200,
    headers: { "content-type": contentType },
  });
}

async function flushAsyncTasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

describe("VersionedAssetKey & CacheableResponsePolicy", () => {
  it("normalizes relative URLs and rejects missing, blank, or dev versions", () => {
    const key = VersionedAssetKey.parse(WASM_REL_NEW, BASE_SUBPATH);
    expect(key?.href).toBe(WASM_ABS_NEW);
    expect(key?.origin).toBe("https://edcariadhy.github.io");
    expect(key?.pathname).toBe("/jiwa/jiwa-core.wasm");
    expect(key?.version).toBe(HASH_NEW);
    expect(key?.isStaleVariantOf(WASM_ABS_OLD)).toBe(true);
    expect(key?.isStaleVariantOf(WASM_ABS_NEW)).toBe(false);
    expect(key?.isStaleVariantOf(`${BASE_SUBPATH}wasm_exec.js?v=${HASH_OLD}`)).toBe(false);
    expect(key?.isStaleVariantOf(`https://other.origin/jiwa/jiwa-core.wasm?v=${HASH_OLD}`)).toBe(false);

    expect(VersionedAssetKey.parse("./jiwa-core.wasm", BASE_SUBPATH)).toBeNull();
    expect(VersionedAssetKey.parse("./jiwa-core.wasm?v=dev", BASE_SUBPATH)).toBeNull();
    expect(VersionedAssetKey.parse("./jiwa-core.wasm?v=%20%20", BASE_SUBPATH)).toBeNull();
  });

  it("checks strict 200 non-opaque cacheability and streaming WASM MIME", () => {
    const policy = new CacheableResponsePolicy();
    expect(policy.isCacheable(makeWasmResponse())).toBe(true);
    expect(policy.isCacheable(new Response("partial", { status: 206 }))).toBe(false);
    expect(policy.isCacheable(new Response("missing", { status: 404 }))).toBe(false);
    expect(policy.isCacheable(new Response("error", { status: 500 }))).toBe(false);
    expect(policy.isCacheable({ ok: true, status: 200, type: "opaque" } as Response)).toBe(false);
    expect(policy.isCacheable({ ok: true, status: 200, type: "opaqueredirect" } as Response)).toBe(false);

    expect(policy.supportsStreamingWasm(makeWasmResponse("application/wasm; charset=utf-8"))).toBe(true);
    expect(policy.supportsStreamingWasm(makeWasmResponse("application/octet-stream"))).toBe(false);
  });
});

describe("assetCache (AC-1 & AC-2)", () => {
  it("T1.1: exports exact shared bucket name", () => {
    expect(IMMUTABLE_ASSET_CACHE_NAME).toBe(IMMUTABLE_BUCKET);
  });

  it("T1.2: serves subpath cache hit with 0 fetches and unconsumed Response", async () => {
    const fake = createFakeCaches();
    fake.seed(IMMUTABLE_BUCKET).store.set(WASM_ABS_OLD, makeWasmResponse());
    const fetchImpl = vi.fn(async () => makeWasmResponse());

    const res = await fetchImmutableCachedAsset(WASM_REL_OLD, {
      baseUrl: BASE_SUBPATH,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
    });

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/wasm");
    expect(res.bodyUsed).toBe(false);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(WASM_MAGIC_BYTES);
  });

  it("T1.3: stores synchronous clone on miss preserving Content-Type and unconsumed caller body", async () => {
    const fake = createFakeCaches();
    const fetchImpl = vi.fn(async () => makeWasmResponse());

    const res = await fetchImmutableCachedAsset(WASM_REL_OLD, {
      baseUrl: BASE_SUBPATH,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
    });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(res.bodyUsed).toBe(false);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(WASM_MAGIC_BYTES);

    await flushAsyncTasks();
    const stored = fake.buckets.get(IMMUTABLE_BUCKET)?.store.get(WASM_ABS_OLD);
    expect(stored).toBeDefined();
    expect(stored?.headers.get("content-type")).toBe("application/wasm");
    expect(new Uint8Array(await stored!.arrayBuffer())).toEqual(WASM_MAGIC_BYTES);
  });

  it("T1.4: resolves immediately without awaiting cache.put()", async () => {
    const neverResolving = new Promise<void>(() => {});
    const fake = createFakeCaches({ deferPutPromise: () => neverResolving });
    const fetchImpl = vi.fn(async () => makeWasmResponse());

    const res = await fetchImmutableCachedAsset(WASM_REL_NEW, {
      baseUrl: BASE_SUBPATH,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
    });

    expect(res.bodyUsed).toBe(false);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(WASM_MAGIC_BYTES);
    expect(fake.buckets.get(IMMUTABLE_BUCKET)?.putCalls).toHaveLength(1);
  });

  it("T1.5: honors custom cacheName option", async () => {
    const fake = createFakeCaches();
    const fetchImpl = vi.fn(async () => makeWasmResponse());

    await new ImmutableAssetCache({
      baseUrl: BASE_SUBPATH,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
      cacheName: "custom-test-v1",
    }).fetch(WASM_REL_NEW);

    await flushAsyncTasks();
    expect(fake.openCalls).toEqual(["custom-test-v1"]);
    expect(fake.buckets.get("custom-test-v1")?.store.has(WASM_ABS_NEW)).toBe(true);
    expect(fake.buckets.has(IMMUTABLE_BUCKET)).toBe(false);
  });

  it("T2.1: prunes only stale variants matching same origin and pathname", async () => {
    const fake = createFakeCaches();
    const siblingKey = `${BASE_SUBPATH}wasm_exec.js?v=${HASH_OLD}`;
    const otherOriginKey = `https://other.origin/jiwa/jiwa-core.wasm?v=${HASH_OLD}`;
    const rec = fake.seed(IMMUTABLE_BUCKET);
    rec.store.set(WASM_ABS_OLD, makeWasmResponse());
    rec.store.set(siblingKey, new Response("export {};", { status: 200 }));
    rec.store.set(otherOriginKey, makeWasmResponse());

    const fetchImpl = vi.fn(async () => makeWasmResponse());
    await fetchImmutableCachedAsset(WASM_REL_NEW, {
      baseUrl: BASE_SUBPATH,
      fetchImpl,
      cachesImpl: fake.cachesImpl,
    });
    await flushAsyncTasks();

    expect(rec.store.has(WASM_ABS_NEW)).toBe(true);
    expect(rec.store.has(WASM_ABS_OLD)).toBe(false);
    expect(rec.store.has(siblingKey)).toBe(true);
    expect(rec.store.has(otherOriginKey)).toBe(true);
  });

  it("T2.2–T2.4: rejects 206, 404, 500, opaque, and opaqueredirect responses", async () => {
    const cases: Response[] = [
      new Response("partial", { status: 206 }),
      new Response("not found", { status: 404 }),
      new Response("server error", { status: 500 }),
      {
        ok: true,
        status: 200,
        type: "opaque",
        headers: new Headers(),
        clone() {
          return this;
        },
      } as unknown as Response,
      {
        ok: true,
        status: 200,
        type: "opaqueredirect",
        headers: new Headers(),
        clone() {
          return this;
        },
      } as unknown as Response,
    ];

    for (const candidate of cases) {
      const fake = createFakeCaches();
      const fetchImpl = vi.fn(async () => candidate);
      const res = await fetchImmutableCachedAsset(WASM_REL_NEW, {
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      await flushAsyncTasks();
      expect(res.status).toBe(candidate.status);
      expect(fake.buckets.get(IMMUTABLE_BUCKET)?.putCalls ?? []).toHaveLength(0);
    }
  });

  it("T2.5–T2.6: bypasses Cache API for missing, dev, and whitespace ?v=", async () => {
    const fake = createFakeCaches();
    const fetchImpl = vi.fn(async () => makeWasmResponse());

    for (const url of ["./jiwa-core.wasm", "./jiwa-core.wasm?v=dev", "./jiwa-core.wasm?v=%20%20"]) {
      const res = await fetchImmutableCachedAsset(url, {
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      expect(res.status).toBe(200);
    }

    expect(fake.openCalls).toHaveLength(0);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("T2.7–T2.9: degrades silently on missing caches, SecurityError, and QuotaExceededError", async () => {
    const fetchImpl = vi.fn(async () => makeWasmResponse());

    // T2.7: null/undefined caches
    const rMissing = await fetchImmutableCachedAsset(WASM_REL_NEW, {
      baseUrl: BASE_SUBPATH,
      fetchImpl,
      cachesImpl: null,
    });
    expect(rMissing.status).toBe(200);

    // T2.8: SecurityError on open / match
    for (const opts of [
      { throwOnOpen: new DOMException("denied", "SecurityError") },
      { throwOnMatch: new DOMException("denied", "SecurityError") },
    ]) {
      const fake = createFakeCaches(opts);
      const res = await fetchImmutableCachedAsset(WASM_REL_NEW, {
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      expect(res.status).toBe(200);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(WASM_MAGIC_BYTES);
    }

    // T2.9: QuotaExceededError on put / keys / delete
    for (const opts of [
      { throwOnPut: new DOMException("quota", "QuotaExceededError") },
      { throwOnKeys: new DOMException("quota", "QuotaExceededError") },
      { throwOnDelete: new DOMException("quota", "QuotaExceededError") },
    ]) {
      const fake = createFakeCaches(opts);
      if (opts.throwOnDelete) {
        fake.seed(IMMUTABLE_BUCKET).store.set(WASM_ABS_OLD, makeWasmResponse());
      }
      const res = await fetchImmutableCachedAsset(WASM_REL_NEW, {
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      await flushAsyncTasks();
      expect(res.bodyUsed).toBe(false);
      expect(new Uint8Array(await res.arrayBuffer())).toEqual(WASM_MAGIC_BYTES);
    }
  });
});

describe("BrowserWasmLoader integration & exports (AC-3)", () => {
  function stubGoRuntime() {
    const scope = globalThis as unknown as Record<string, unknown>;
    const prevGo = scope["Go"];
    const prevCore = scope["__jiwaCore"];

    class FakeGo {
      public importObject: WebAssembly.Imports = {};
      public exited = false;
      public async run(): Promise<void> {
        scope["__jiwaCore"] = {
          dispose: vi.fn(),
        };
      }
    }
    scope["Go"] = FakeGo;
    delete scope["__jiwaCore"];

    return () => {
      if (prevGo === undefined) delete scope["Go"];
      else scope["Go"] = prevGo;
      if (prevCore === undefined) delete scope["__jiwaCore"];
      else scope["__jiwaCore"] = prevCore;
    };
  }

  it("T3.1: populates shared cache and calls instantiateStreaming on application/wasm", async () => {
    const restoreGo = stubGoRuntime();
    const fake = createFakeCaches();
    const fetchImpl = vi.fn(async () => makeWasmResponse("application/wasm"));
    const instantiateStreamingSpy = vi
      .spyOn(WebAssembly, "instantiateStreaming")
      .mockResolvedValue({ instance: {} as WebAssembly.Instance, module: {} as WebAssembly.Module });

    try {
      const loader = new BrowserWasmLoader({
        wasmUrl: WASM_REL_NEW,
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      const bridge = await loader.load();
      await flushAsyncTasks();

      expect(bridge.isReady()).toBe(true);
      expect(instantiateStreamingSpy).toHaveBeenCalledTimes(1);
      expect(fake.buckets.get(IMMUTABLE_BUCKET)?.store.has(WASM_ABS_NEW)).toBe(true);
      loader.dispose();
    } finally {
      restoreGo();
    }
  });

  it("T3.2: skips instantiateStreaming when Content-Type is not application/wasm", async () => {
    const restoreGo = stubGoRuntime();
    const fake = createFakeCaches();
    const fetchImpl = vi.fn(async () => makeWasmResponse("application/octet-stream"));
    const streamingSpy = vi.spyOn(WebAssembly, "instantiateStreaming");
    const instantiateSpy = vi
      .spyOn(WebAssembly, "instantiate")
      .mockResolvedValue({ instance: {} as WebAssembly.Instance, module: {} as WebAssembly.Module } as never);

    try {
      const loader = new BrowserWasmLoader({
        wasmUrl: WASM_REL_NEW,
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      await loader.load();
      await flushAsyncTasks();

      expect(streamingSpy).not.toHaveBeenCalled();
      expect(instantiateSpy).toHaveBeenCalledTimes(1);
      loader.dispose();
    } finally {
      restoreGo();
    }
  });

  it("T3.3: falls back to arrayBuffer() + instantiate when instantiateStreaming rejects", async () => {
    const restoreGo = stubGoRuntime();
    const fake = createFakeCaches();
    const fetchImpl = vi.fn(async () => makeWasmResponse("application/wasm"));
    const streamingSpy = vi
      .spyOn(WebAssembly, "instantiateStreaming")
      .mockRejectedValue(new TypeError("streaming compile failed"));
    const instantiateSpy = vi
      .spyOn(WebAssembly, "instantiate")
      .mockResolvedValue({ instance: {} as WebAssembly.Instance, module: {} as WebAssembly.Module } as never);

    try {
      const loader = new BrowserWasmLoader({
        wasmUrl: WASM_REL_NEW,
        baseUrl: BASE_SUBPATH,
        fetchImpl,
        cachesImpl: fake.cachesImpl,
      });
      await loader.load();
      await flushAsyncTasks();

      expect(streamingSpy).toHaveBeenCalledTimes(1);
      expect(instantiateSpy).toHaveBeenCalledTimes(1);
      loader.dispose();
    } finally {
      restoreGo();
    }
  });

  it("T3.4: preserves wasmLoader signatures and core-client barrel re-exports", () => {
    expect(appendVersionQuery("./jiwa-core.wasm", HASH_NEW)).toBe(`./jiwa-core.wasm?v=${HASH_NEW}`);
    expect(typeof clearGoRuntimeTimeouts).toBe("function");
    expect(coreClientIndex.IMMUTABLE_ASSET_CACHE_NAME).toBe(IMMUTABLE_BUCKET);
    expect(coreClientIndex.fetchImmutableCachedAsset).toBe(fetchImmutableCachedAsset);
  });
});
