import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlaybackPlan, TimedEvent } from "../../../contracts/playback";
import { createWebAudioPlayer } from "../../index";
import { createLiveWebAudioPlaybackRuntime, createLiveWebAudioPlayerCore } from "../../liveRuntime";
import { resolvePlaybackConfig } from "../../config";
import type {
  AudioSessionPort,
  ClockPort,
  FrameSchedulerPort,
  PartMixBusPort,
  SampleLoaderPort,
  SoundbankProgressEvent,
  SoundEnginePlugin,
  SoundEnginePluginActivateOptions,
  SoundEngineStatus,
  VoiceRendererPort,
} from "../../ports";
import {
  DEFAULT_SOUNDBANK_CACHE_NAME,
  LazySoundbankLoader,
} from "../lazySoundbankLoader";
import {
  LazySoundEngineRegistry,
  createLazyStudioEngineLoader,
} from "../soundEngineRegistry";

const FX_MANIFEST_VALID = {
  schemaVersion: "1.0",
  engineId: "cc0-acoustic",
  packId: "chamber-strings-v1",
  license: "CC0-1.0",
  totalBytes: 4200000,
  assets: [
    {
      id: "violin-c4",
      path: "strings/violin-c4.ogg",
      bytes: 2000000,
      format: "ogg",
      mime: "audio/ogg",
    },
    {
      id: "cello-c3",
      path: "strings/cello-c3.ogg",
      bytes: 2200000,
      format: "ogg",
      mime: "audio/ogg",
    },
  ],
};

function createFakeCacheStorage(opts?: {
  openError?: Error;
  putError?: Error;
}) {
  const store = new Map<string, Map<string, Response>>();
  const open = vi.fn(async (name: string) => {
    if (opts?.openError) throw opts.openError;
    let bucket = store.get(name);
    if (!bucket) {
      bucket = new Map<string, Response>();
      store.set(name, bucket);
    }
    const cache = {
      match: vi.fn(async (key: RequestInfo | URL) => {
        const res = bucket!.get(String(key));
        return res ? res.clone() : undefined;
      }),
      put: vi.fn(async (key: RequestInfo | URL, res: Response) => {
        if (opts?.putError) throw opts.putError;
        bucket!.set(String(key), res.clone());
      }),
      delete: vi.fn(async (key: RequestInfo | URL) => bucket!.delete(String(key))),
    };
    return cache as unknown as Cache;
  });
  return {
    storage: { open } as unknown as CacheStorage,
    open,
    store,
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createFakeVoice(): VoiceRendererPort & {
  scheduled: number;
  cancelled: number;
  faded: number;
  stopped: number;
} {
  return {
    scheduled: 0,
    cancelled: 0,
    faded: 0,
    stopped: 0,
    scheduleNote() {
      this.scheduled += 1;
    },
    cancelVoicesFrom() {
      this.cancelled += 1;
    },
    fadeOutVoice() {
      this.faded += 1;
    },
    stopAll() {
      this.stopped += 1;
    },
  };
}

function createFakePlan(): PlaybackPlan {
  const event: TimedEvent = {
    eventId: "ev-1",
    measureId: "m-1",
    partId: "soprano",
    staffId: "soprano-staff",
    voiceSlot: 1,
    instrument: "vocal",
    midiPitch: 60,
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 1 },
    startSec: 0,
    durationSec: 0.5,
    timingOffsetUs: 0,
    velocity: 80,
    endVelocity: 80,
  };
  return {
    scoreRevision: 1,
    tempoBpm: 120,
    totalDurationBeat: { num: 2, den: 1 },
    totalDurationSec: 1.0,
    events: [event],
    measureSpans: [
      {
        measureId: "m-1",
        measureIndex: 0,
        measureNumber: 1,
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 2, den: 1 },
        startSec: 0,
        durationSec: 1.0,
        beatDurationSec: 0.5,
      },
    ],
    playheadSpans: [
      {
        eventId: "ev-1",
        measureId: "m-1",
        partId: "soprano",
        staffId: "soprano-staff",
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 2, den: 1 },
        startSec: 0,
        durationSec: 1.0,
      },
    ],
  };
}

describe("AC-5: zero cold-boot I/O & fault-isolated Cache API", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("performs zero fetch, caches.open, or globalThis.caches reads at construction and defers invalid baseUrl", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    let globalCachesReads = 0;
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, "caches");
    Object.defineProperty(globalThis, "caches", {
      configurable: true,
      get() {
        globalCachesReads += 1;
        return undefined;
      },
    });
    try {
      const loader = new LazySoundbankLoader({ fetchFn: fetchSpy });
      expect(fetchSpy).toHaveBeenCalledTimes(0);
      expect(globalCachesReads).toBe(0);
      loader.dispose();

      const badLoader = new LazySoundbankLoader({
        baseUrl: "javascript:alert(1)",
        fetchFn: fetchSpy,
      });
      const res = await badLoader.loadManifest("cc0/manifest.json");
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe("invalid-url");
      expect(fetchSpy).toHaveBeenCalledTimes(0);
      badLoader.dispose();
    } finally {
      if (origDesc) Object.defineProperty(globalThis, "caches", origDesc);
      else delete (globalThis as { caches?: unknown }).caches;
    }
  });

  it("persists validated 200 manifests to jiwa-soundbanks-v1 and serves repeat loads offline from cache", async () => {
    const fakeCache = createFakeCacheStorage();
    const manifestJson = JSON.stringify(FX_MANIFEST_VALID);
    const fetchOk = vi.fn<typeof fetch>(async () =>
      new Response(manifestJson, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const loader1 = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: fetchOk,
      cacheStorage: fakeCache.storage,
    });
    const first = await loader1.loadManifest("cc0/manifest.json");
    expect(first.ok).toBe(true);
    if (first.ok) {
      expect(first.fromCache).toBe(false);
      expect(first.manifest.packId).toBe("chamber-strings-v1");
    }
    expect(fakeCache.open).toHaveBeenCalledWith(DEFAULT_SOUNDBANK_CACHE_NAME);
    expect(fetchOk).toHaveBeenCalledTimes(1);

    const fetchOffline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    const loader2 = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: fetchOffline,
      cacheStorage: fakeCache.storage,
    });
    const events: SoundbankProgressEvent[] = [];
    const second = await loader2.loadManifest("cc0/manifest.json", {
      onProgress: (ev) => events.push(ev),
    });
    expect(fetchOffline).toHaveBeenCalledTimes(0);
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.fromCache).toBe(true);
    expect(events).toHaveLength(1);
    expect(events[0]?.fromCache).toBe(true);
    expect(events[0]?.fraction).toBe(1);
  });

  it("degrades silently on missing caches, SecurityError, and QuotaExceededError", async () => {
    const json = JSON.stringify(FX_MANIFEST_VALID);
    const makeFetch = () =>
      vi.fn<typeof fetch>(async () => new Response(json, { status: 200 }));

    const noCaches = new LazySoundbankLoader({
      fetchFn: makeFetch(),
    });
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, "caches");
    Object.defineProperty(globalThis, "caches", { configurable: true, value: undefined });
    try {
      expect((await noCaches.loadManifest("m.json")).ok).toBe(true);
    } finally {
      if (origDesc) Object.defineProperty(globalThis, "caches", origDesc);
      else delete (globalThis as { caches?: unknown }).caches;
    }

    const secCache = createFakeCacheStorage({ openError: new Error("SecurityError") });
    const secLoader = new LazySoundbankLoader({
      fetchFn: makeFetch(),
      cacheStorage: secCache.storage,
    });
    expect((await secLoader.loadManifest("m.json")).ok).toBe(true);

    const quotaCache = createFakeCacheStorage({ putError: new Error("QuotaExceededError") });
    const quotaLoader = new LazySoundbankLoader({
      fetchFn: makeFetch(),
      cacheStorage: quotaCache.storage,
    });
    expect((await quotaLoader.loadManifest("m.json")).ok).toBe(true);
  });

  it("never caches non-200, opaque, redirected, truncated, oversized, or invalid manifests and evicts corrupt cache entries", async () => {
    const fakeCache = createFakeCacheStorage();
    const badResponses = [
      new Response("err", { status: 503 }),
      new Response("missing", { status: 404 }),
      new Response("partial", { status: 206 }),
      {
        status: 200,
        type: "opaque",
        redirected: false,
        headers: new Headers(),
      } as unknown as Response,
      {
        status: 200,
        type: "basic",
        redirected: true,
        headers: new Headers(),
      } as unknown as Response,
      new Response("abc", {
        status: 200,
        headers: { "Content-Length": "10" },
      }),
      new Response("{invalid", { status: 200 }),
    ];

    for (let i = 0; i < badResponses.length; i += 1) {
      const loader = new LazySoundbankLoader({
        baseUrl: "https://cdn.example.org/banks/",
        fetchFn: vi.fn<typeof fetch>(async () => badResponses[i]!),
        cacheStorage: fakeCache.storage,
      });
      const res = await loader.loadManifest(`bad-${i}.json`);
      expect(res.ok).toBe(false);
    }
    const bucket = fakeCache.store.get(DEFAULT_SOUNDBANK_CACHE_NAME);
    expect(bucket?.size ?? 0).toBe(0);

    // Corrupt cached manifest is evicted and replaced by network fetch.
    const url = "https://cdn.example.org/banks/corrupt.json";
    const c = await fakeCache.storage.open(DEFAULT_SOUNDBANK_CACHE_NAME);
    await c.put(url, new Response("{corrupt", { status: 200 }));
    const loader = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify(FX_MANIFEST_VALID), { status: 200 })
      ),
      cacheStorage: fakeCache.storage,
    });
    const repaired = await loader.loadManifest("corrupt.json");
    expect(repaired.ok).toBe(true);
    if (repaired.ok) expect(repaired.fromCache).toBe(false);
    const cachedAfter = await c.match(url);
    expect(await cachedAfter?.text()).toContain("chamber-strings-v1");
  });
});

describe("AC-6: streaming progress, single-flight dedupe, ref-counted abort & error containment", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("streams monotonic progress, releases reader lock, handles unknown Content-Length, and falls back to arrayBuffer", async () => {
    const chunk = new Uint8Array(250).fill(7);
    let released = false;
    const rawReader = {
      idx: 0,
      async read() {
        if (this.idx >= 4) return { done: true, value: undefined };
        this.idx += 1;
        return { done: false, value: chunk.slice() };
      },
      async cancel() {},
      releaseLock() {
        released = true;
      },
    };
    const loader = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: vi.fn<typeof fetch>(async () => ({
        status: 200,
        type: "basic",
        redirected: false,
        headers: new Headers({ "Content-Length": "1000" }),
        body: { getReader: () => rawReader },
      } as unknown as Response)),
      cacheStorage: createFakeCacheStorage().storage,
    });

    const progress: SoundbankProgressEvent[] = [];
    const throwingProgress = () => {
      throw new Error("boom");
    };
    const [resA, resB] = await Promise.all([
      loader.loadAsset("strings/v.ogg", { onProgress: throwingProgress }),
      loader.loadAsset("strings/v.ogg", { onProgress: (ev) => progress.push(ev) }),
    ]);
    expect(resA.ok && resB.ok).toBe(true);
    expect(released).toBe(true);
    expect(progress.map((p) => p.loadedBytes)).toEqual([250, 500, 750, 1000]);
    expect(progress.map((p) => p.fraction)).toEqual([0.25, 0.5, 0.75, 1]);

    // Isolated ArrayBuffer copies (mutating A does not mutate B).
    if (resA.ok && resB.ok) {
      const viewA = new Uint8Array(resA.buffer);
      const viewB = new Uint8Array(resB.buffer);
      viewA[0] = 0xff;
      expect(viewB[0]).toBe(7);
    }

    // Unknown Content-Length emits null totalBytes & fraction.
    const unknownProgress: SoundbankProgressEvent[] = [];
    const unknownLoader = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: vi.fn<typeof fetch>(async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              controller.enqueue(new Uint8Array([1, 2, 3]));
              controller.close();
            },
          }),
          { status: 200 }
        )
      ),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const unk = await unknownLoader.loadAsset("strings/unk.ogg", {
      onProgress: (ev) => unknownProgress.push(ev),
    });
    expect(unk.ok).toBe(true);
    expect(unknownProgress[0]?.totalBytes).toBeNull();
    expect(unknownProgress[0]?.fraction).toBeNull();

    // arrayBuffer() fallback when body is absent.
    const fbProgress: SoundbankProgressEvent[] = [];
    const fbLoader = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: vi.fn<typeof fetch>(async () => ({
        status: 200,
        type: "basic",
        redirected: false,
        headers: new Headers(),
        body: undefined,
        arrayBuffer: async () => new Uint8Array([9, 8, 7]).buffer,
      } as unknown as Response)),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const fb = await fbLoader.loadAsset("strings/fb.ogg", {
      onProgress: (ev) => fbProgress.push(ev),
    });
    expect(fb.ok).toBe(true);
    expect(fbProgress).toHaveLength(1);
    expect(fbProgress[0]?.fraction).toBe(1);
    expect(fbProgress[0]?.fromCache).toBe(false);
  });

  it("uses ref-counted abort, enforces mid-stream size limit, and contains errors & dispose", async () => {
    const deferred = createDeferred<Response>();
    let capturedSignal: AbortSignal | undefined;
    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      capturedSignal = init?.signal as AbortSignal | undefined;
      return deferred.promise;
    });
    const loader = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      fetchFn: fetchMock,
      cacheStorage: createFakeCacheStorage().storage,
    });

    const ac1 = new AbortController();
    const p1 = loader.loadAsset("shared.ogg", { signal: ac1.signal });
    const p2 = loader.loadAsset("shared.ogg", { timeoutMs: 5000 });
    await Promise.resolve();
    await Promise.resolve();
    ac1.abort();
    const r1 = await p1;
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.reason).toBe("aborted");
    expect(capturedSignal?.aborted).toBe(false);
    deferred.resolve(new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }));
    const r2 = await p2;
    expect(r2.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Mid-stream size limit overrun aborts immediately.
    let cancelled = false;
    let lockedReleased = false;
    const overLoader = new LazySoundbankLoader({
      baseUrl: "https://cdn.example.org/banks/",
      maxAssetBytes: 100,
      fetchFn: vi.fn<typeof fetch>(async () => ({
        status: 200,
        type: "basic",
        redirected: false,
        headers: new Headers({ "Content-Length": "100" }),
        body: {
          getReader: () => ({
            read: async () => ({ done: false, value: new Uint8Array(101) }),
            cancel: async () => {
              cancelled = true;
            },
            releaseLock: () => {
              lockedReleased = true;
            },
          }),
        },
      } as unknown as Response)),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const over = await overLoader.loadAsset("over.ogg");
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.reason).toBe("size-limit-exceeded");
    expect(cancelled).toBe(true);
    expect(lockedReleased).toBe(true);

    // HTTP 503, offline, timeout, and dispose.
    const err503 = new LazySoundbankLoader({
      fetchFn: vi.fn<typeof fetch>(async () => new Response("nope", { status: 503 })),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const r503 = await err503.loadAsset("a.ogg");
    expect(!r503.ok && r503.reason).toBe("http-error");

    const offlineLoader = new LazySoundbankLoader({
      fetchFn: vi.fn<typeof fetch>(async () => {
        throw new TypeError("Failed to fetch");
      }),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const rOff = await offlineLoader.loadAsset("a.ogg");
    expect(!rOff.ok && rOff.reason).toBe("offline");

    vi.useFakeTimers();
    const hangLoader = new LazySoundbankLoader({
      fetchFn: vi.fn<typeof fetch>(() => new Promise<Response>(() => {})),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const timeoutP = hangLoader.loadAsset("hang.ogg", { timeoutMs: 25 });
    const disposeP = hangLoader.loadAsset("dispose.ogg", { timeoutMs: 5000 });
    await vi.advanceTimersByTimeAsync(30);
    expect((await timeoutP).ok).toBe(false);
    hangLoader.dispose();
    const rDisp = await disposeP;
    expect(!rDisp.ok && rDisp.reason).toBe("disposed");

    // Defect 2 regression: dispose() must abort and resolve in-flight bypassCache: true transfers.
    let bypassSignal: AbortSignal | undefined;
    const bypassLoader = new LazySoundbankLoader({
      fetchFn: vi.fn<typeof fetch>((_url, init) => {
        bypassSignal = init?.signal as AbortSignal | undefined;
        return new Promise<Response>(() => {});
      }),
      cacheStorage: createFakeCacheStorage().storage,
    });
    const bypassPromise = bypassLoader.loadAsset("bypass.ogg", { bypassCache: true, timeoutMs: 5000 });
    await Promise.resolve();
    await Promise.resolve();
    expect(bypassSignal?.aborted).toBe(false);
    bypassLoader.dispose();
    expect(bypassSignal?.aborted).toBe(true);
    const bypassRes = await bypassPromise;
    expect(!bypassRes.ok && bypassRes.reason).toBe("disposed");
  });

  it("refreshes manifests network-first with cache: no-cache on bypassCache: true and falls back to cache only on offline/timeout", async () => {
    const fakeCache = createFakeCacheStorage();
    const baseUrl = "https://cdn.example.org/banks/";
    const manifestUrl = `${baseUrl}cc0/manifest.json`;
    const v1 = { ...FX_MANIFEST_VALID, packId: "chamber-v1", license: "CC0-1.0" };
    const v2 = { ...FX_MANIFEST_VALID, packId: "vocalset-v2", license: "CC-BY-4.0" };
    const cache = await fakeCache.storage.open(DEFAULT_SOUNDBANK_CACHE_NAME);
    await cache.put(manifestUrl, new Response(JSON.stringify(v1), { status: 200 }));

    let seenInit: RequestInit | undefined;
    const fetchV2 = vi.fn<typeof fetch>(async (_url, init) => {
      seenInit = init;
      return new Response(JSON.stringify(v2), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const loader = new LazySoundbankLoader({ baseUrl, fetchFn: fetchV2, cacheStorage: fakeCache.storage });
    const refreshed = await loader.loadManifest("cc0/manifest.json", { bypassCache: true });
    expect(refreshed.ok).toBe(true);
    if (refreshed.ok) {
      expect(refreshed.fromCache).toBe(false);
      expect(refreshed.manifest.packId).toBe("vocalset-v2");
      expect(refreshed.manifest.license).toBe("CC-BY-4.0");
    }
    expect(seenInit?.cache).toBe("no-cache");
    expect(await (await cache.match(manifestUrl))?.text()).toContain("vocalset-v2");

    // Offline fallback serves cached v2 with 1 network attempt.
    const fetchOffline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    const offlineLoader = new LazySoundbankLoader({ baseUrl, fetchFn: fetchOffline, cacheStorage: fakeCache.storage });
    const offlineRes = await offlineLoader.loadManifest("cc0/manifest.json", { bypassCache: true });
    expect(fetchOffline).toHaveBeenCalledTimes(1);
    expect(offlineRes.ok).toBe(true);
    if (offlineRes.ok) {
      expect(offlineRes.fromCache).toBe(true);
      expect(offlineRes.manifest.packId).toBe("vocalset-v2");
    }

    // Timeout fallback serves cached v2 with 1 network attempt.
    vi.useFakeTimers();
    const fetchHang = vi.fn<typeof fetch>(() => new Promise<Response>(() => {}));
    const timeoutLoader = new LazySoundbankLoader({ baseUrl, fetchFn: fetchHang, cacheStorage: fakeCache.storage });
    const timeoutP = timeoutLoader.loadManifest("cc0/manifest.json", { bypassCache: true, timeoutMs: 25 });
    await vi.advanceTimersByTimeAsync(30);
    const timeoutRes = await timeoutP;
    expect(fetchHang).toHaveBeenCalledTimes(1);
    expect(timeoutRes.ok).toBe(true);
    if (timeoutRes.ok) {
      expect(timeoutRes.fromCache).toBe(true);
      expect(timeoutRes.manifest.packId).toBe("vocalset-v2");
    }
    vi.useRealTimers();

    // Offline with empty cache fails cleanly with 1 attempt.
    const emptyCache = createFakeCacheStorage();
    const emptyOffline = vi.fn<typeof fetch>(async () => {
      throw new TypeError("Failed to fetch");
    });
    const emptyLoader = new LazySoundbankLoader({ baseUrl, fetchFn: emptyOffline, cacheStorage: emptyCache.storage });
    const emptyRes = await emptyLoader.loadManifest("cc0/manifest.json", { bypassCache: true });
    expect(emptyOffline).toHaveBeenCalledTimes(1);
    expect(!emptyRes.ok && emptyRes.reason).toBe("offline");

    // Caller abort and dispose MUST NOT fall back to cache.
    const abortAc = new AbortController();
    const abortLoader = new LazySoundbankLoader({
      baseUrl,
      fetchFn: vi.fn<typeof fetch>(() => new Promise<Response>(() => {})),
      cacheStorage: fakeCache.storage,
    });
    const abortP = abortLoader.loadManifest("cc0/manifest.json", { bypassCache: true, signal: abortAc.signal });
    await Promise.resolve();
    await Promise.resolve();
    abortAc.abort();
    const abortRes = await abortP;
    expect(!abortRes.ok && abortRes.reason).toBe("aborted");

    const disposeLoader = new LazySoundbankLoader({
      baseUrl,
      fetchFn: vi.fn<typeof fetch>(() => new Promise<Response>(() => {})),
      cacheStorage: fakeCache.storage,
    });
    const dispP = disposeLoader.loadManifest("cc0/manifest.json", { bypassCache: true });
    await Promise.resolve();
    await Promise.resolve();
    disposeLoader.dispose();
    const dispRes = await dispP;
    expect(!dispRes.ok && dispRes.reason).toBe("disposed");

    // Binary assets without bypassCache remain cache-first.
    const fetchAsset = vi.fn<typeof fetch>(async () => new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }));
    const assetLoader = new LazySoundbankLoader({ baseUrl, fetchFn: fetchAsset, cacheStorage: fakeCache.storage });
    const a1 = await assetLoader.loadAsset("v2/choir/c4.ogg");
    const a2 = await assetLoader.loadAsset("v2/choir/c4.ogg");
    expect(a1.ok && !a1.fromCache).toBe(true);
    expect(a2.ok && a2.fromCache).toBe(true);
    expect(fetchAsset).toHaveBeenCalledTimes(1);
  });
});

describe("AC-7 & AC-8: 4-mode lazy registry, generation fencing, teardown & forceSynth", () => {
  it("keeps fast-offline built-in, falls back when unregistered, lazily imports studio, and preserves filename guardrail", async () => {
    const registry = new LazySoundEngineRegistry();
    expect((await registry.activate("fast-offline")).ok).toBe(true);

    const unregCc0 = await registry.activate("cc0-acoustic");
    expect(unregCc0.ok).toBe(false);
    if (!unregCc0.ok) {
      expect(unregCc0.reason).toBe("not-registered");
      expect(unregCc0.activeEngineId).toBe("fast-offline");
    }
    const unregSf = await registry.activate("soundfont");
    expect(unregSf.ok).toBe(false);
    if (!unregSf.ok) expect(unregSf.reason).toBe("not-registered");

    let loaderCalls = 0;
    const voice = createFakeVoice();
    registry.register("cc0-acoustic", async () => {
      loaderCalls += 1;
      return {
        id: "cc0-acoustic",
        activate: async () => ({ ok: true }),
        getVoiceRenderer: () => voice,
        deactivate: () => {},
        dispose: () => {},
      };
    });
    expect(loaderCalls).toBe(0);
    expect((await registry.activate("cc0-acoustic")).ok).toBe(true);
    expect(loaderCalls).toBe(1);

    // Dynamic import seam for studio-samples.
    const studioLoader = createLazyStudioEngineLoader({
      audioSession: { getAudioContext: () => null } as never,
      studioSampleLoader: {
        prefetchForEvents: vi.fn(async () => ({
          ok: true as const,
          decodedZones: 0,
          hasImpulseResponse: false,
          elapsedMs: 1,
        })),
        resolveZoneAsset: () => undefined,
        getImpulseResponse: () => null,
        dispose: vi.fn(),
      },
      mixBus: {} as never,
      fallbackVoice: voice,
      releaseFadeSec: 0.015,
      studioDecodeTimeoutMs: 1000,
    });
    const studioPlugin = await studioLoader();
    expect(studioPlugin.id).toBe("studio-samples");
    studioPlugin.dispose();

    // Static source checks: zero static soundfont / cc0Acoustic / StudioSampleVoiceAdapter imports in cold boot.
    const playbackDir = path.resolve(__dirname, "../..");
    const srcDir = path.resolve(playbackDir, "..");
    const liveRuntimeSrc = fs.readFileSync(path.join(playbackDir, "liveRuntime.ts"), "utf8");
    const registrySrc = fs.readFileSync(path.join(playbackDir, "adapters/soundEngineRegistry.ts"), "utf8");
    const playerSrc = fs.readFileSync(path.join(playbackDir, "webAudioPlayer.ts"), "utf8");
    const mainSrc = fs.readFileSync(path.join(srcDir, "main.ts"), "utf8");
    expect(liveRuntimeSrc).not.toMatch(/import\s+\{\s*StudioSampleVoiceAdapter\s*\}/);
    expect(liveRuntimeSrc).not.toMatch(/^\s*import\b[^;]*cc0Acoustic/m);
    expect(registrySrc).not.toMatch(/^\s*import\b[^;]*cc0Acoustic/m);
    for (const [label, src] of [
      ["liveRuntime.ts", liveRuntimeSrc],
      ["soundEngineRegistry.ts", registrySrc],
      ["webAudioPlayer.ts", playerSrc],
      ["main.ts", mainSrc],
    ] as const) {
      expect(src, `static soundfont import in ${label}`).not.toMatch(/^\s*import\b[^;]*from\s+["'][^"']*soundfont[^"']*["']/im);
    }
  });

  it("fences stale rapid switches & progress, deactivates outgoing plugins, skips self-deactivate, and honors forceSynth", async () => {
    const registry = new LazySoundEngineRegistry({ releaseFadeSec: 0.02 });
    const statuses: SoundEngineStatus[] = [];
    registry.onStatusChange((s) => statuses.push(s));

    const deferredA = createDeferred<{ ok: true }>();
    let signalA: AbortSignal | undefined;
    let progressA: ((e: SoundbankProgressEvent) => void) | undefined;
    const pluginA: SoundEnginePlugin & { deactivated: number; disposed: number } = {
      id: "cc0-acoustic",
      deactivated: 0,
      disposed: 0,
      async activate(opts: SoundEnginePluginActivateOptions) {
        signalA = opts.signal;
        progressA = opts.onProgress;
        return deferredA.promise;
      },
      getVoiceRenderer: () => null,
      deactivate() {
        this.deactivated += 1;
      },
      dispose() {
        this.disposed += 1;
      },
    };
    const pluginB: SoundEnginePlugin & { deactivated: number; disposed: number } = {
      id: "soundfont",
      deactivated: 0,
      disposed: 0,
      async activate() {
        return { ok: true };
      },
      getVoiceRenderer: () => null,
      deactivate() {
        this.deactivated += 1;
      },
      dispose() {
        this.disposed += 1;
      },
    };

    registry.register("cc0-acoustic", async () => pluginA);
    registry.register("soundfont", async () => pluginB);

    const pA = registry.activate("cc0-acoustic");
    await Promise.resolve();
    const pB = registry.activate("soundfont");
    expect(signalA?.aborted).toBe(true);
    const rB = await pB;
    expect(rB.ok).toBe(true);
    expect(registry.getStatus().activeEngineId).toBe("soundfont");

    const countBeforeStale = statuses.length;
    progressA?.({ phase: "asset", assetPath: "stale.ogg", loadedBytes: 10, totalBytes: 20, fraction: 0.5, fromCache: false });
    deferredA.resolve({ ok: true });
    const rA = await pA;
    await Promise.resolve();
    await Promise.resolve();
    expect(rA.ok).toBe(false);
    if (!rA.ok) expect(rA.reason).toBe("cancelled");
    expect(statuses.length).toBe(countBeforeStale);
    expect(registry.getStatus().activeEngineId).toBe("soundfont");
    expect(pluginA.disposed).toBe(1);

    // Same-engine reactivate does not self-deactivate.
    expect((await registry.activate("soundfont")).ok).toBe(true);
    expect(pluginB.deactivated).toBe(0);

    // Failing next switch deactivates outgoing pluginB and falls back to fast-offline.
    registry.register("studio-samples", async () => ({
      id: "studio-samples",
      async activate() {
        throw new Error("boom");
      },
      getVoiceRenderer: () => null,
      deactivate() {},
      dispose() {},
    }));
    const failSwitch = await registry.activate("studio-samples");
    expect(failSwitch.ok).toBe(false);
    expect(pluginB.deactivated).toBe(1);
    expect(registry.getStatus().activeEngineId).toBe("fast-offline");

    // forceSynth lock blocks loader invocation.
    const locked = new LazySoundEngineRegistry({ forceSynth: true });
    let lockedLoaderCalls = 0;
    locked.register("cc0-acoustic", async () => {
      lockedLoaderCalls += 1;
      return pluginA;
    });
    const lockedRes = await locked.activate("cc0-acoustic");
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) expect(lockedRes.reason).toBe("force-synth-locked");
    expect(lockedLoaderCalls).toBe(0);
    expect(locked.getStatus().generation).toBe(1);
  });
});

describe("AC-9: WebAudioPlayer & liveRuntime integration", () => {
  it("keeps cold boot I/O-free, syncs quality/engine bidirectionally, deduplicates teardown, and clears listeners on dispose", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy;
    try {
      const live = createLiveWebAudioPlaybackRuntime();
      const compat = createWebAudioPlayer();
      expect(fetchSpy).toHaveBeenCalledTimes(0);
      expect(live.player.getSoundEngine()).toBe("fast-offline");
      live.player.dispose();
      compat.dispose();

      // Default cc0-acoustic & soundfont registrations stay lazy (0 cold-boot I/O) and overridable.
      let overrideUsed = false;
      let sfOverrideUsed = false;
      const core = createLiveWebAudioPlayerCore(undefined, {
        registerSoundEngines: ({ registrar }) => {
          registrar.register("cc0-acoustic", async () => {
            overrideUsed = true;
            return {
              id: "cc0-acoustic",
              activate: async () => ({ ok: true }),
              getVoiceRenderer: () => createFakeVoice(),
              deactivate: () => {},
              dispose: () => {},
            };
          });
          registrar.register("soundfont", async () => {
            sfOverrideUsed = true;
            return {
              id: "soundfont",
              activate: async () => ({ ok: true }),
              getVoiceRenderer: () => createFakeVoice(),
              deactivate: () => {},
              dispose: () => {},
            };
          });
        },
      });
      expect(fetchSpy).toHaveBeenCalledTimes(0);
      expect((await core.soundEngineRegistry.activate("cc0-acoustic")).ok).toBe(true);
      expect(overrideUsed).toBe(true);
      expect((await core.soundEngineRegistry.activate("soundfont")).ok).toBe(true);
      expect(sfOverrideUsed).toBe(true);
      core.player.dispose();
      core.soundbankLoader.dispose();
    } finally {
      globalThis.fetch = origFetch;
    }

    let lookaheadCb: (() => void) | null = null;
    const fireLookahead = () => {
      lookaheadCb?.();
    };
    const nowSec = 10.0;
    const audioSession: AudioSessionPort = {
      unlockSync: () => "running",
      probeClockAdvance: async () => true,
      getCurrentTimeSec: () => nowSec,
      close: async () => {},
    };
    const audioContextClock: ClockPort = { nowSec: () => nowSec, isRunning: () => true, kind: () => "audio-context" };
    const performanceClock: ClockPort = { nowSec: () => nowSec, isRunning: () => true, kind: () => "performance" };
    const sampleLoader: SampleLoaderPort = {
      ensurePianoZonesDecoded: async (z) => ({ ok: true, decodedCount: z.length, elapsedMs: 1 }),
      ensureVocalZonesDecoded: async (z) => ({ ok: true, decodedCount: z.length, elapsedMs: 1 }),
      getDecodedAsset: () => undefined,
      dispose: vi.fn(),
    };
    const mixBus: PartMixBusPort = {
      ensurePartBus: () => {},
      applyMixTargets: () => {},
      applyStageParams: () => {},
      dispose: () => {},
    };
    const scheduler: FrameSchedulerPort = {
      startLookahead: (_interval, cb) => {
        lookaheadCb = cb;
      },
      stopLookahead: () => {
        lookaheadCb = null;
      },
      startPlayheadLoop: () => {},
      stopPlayheadLoop: () => {},
    };
    const hybridVoice = createFakeVoice();
    const synthVoice = createFakeVoice();
    const studioVoice = createFakeVoice();
    const pluginVoice = createFakeVoice();
    const registry = new LazySoundEngineRegistry({ releaseFadeSec: 0.015 });
    const disposeSpy = vi.spyOn(registry, "dispose");
    registry.register("cc0-acoustic", async () => ({
      id: "cc0-acoustic",
      activate: async () => ({ ok: true }),
      getVoiceRenderer: () => pluginVoice,
      deactivate: () => {},
      dispose: () => {},
    }));

    const { WebAudioPlayer } = await import("../../webAudioPlayer");
    const player = new WebAudioPlayer({
      config: resolvePlaybackConfig({ forceSynth: false, qualityMode: "fast-offline" }, "", {}),
      audioSession,
      audioContextClock,
      performanceClock,
      sampleLoader,
      mixBus,
      studioVoice,
      hybridVoice,
      synthVoice,
      auditionVoice: { playChord: () => {}, stopAll: () => {} },
      scheduler,
      soundEngineRegistry: registry,
    });

    const baseSubs = player.subscriberCount();
    const unsub = player.onSoundEngineStatus(() => {});
    expect(player.subscriberCount()).toBe(baseSubs + 1);

    player.setQualityMode("studio-samples");
    expect(player.getQualityMode()).toBe("studio-samples");

    const activated = await player.setSoundEngine("cc0-acoustic");
    expect(activated.ok).toBe(true);
    expect(player.getSoundEngine()).toBe("cc0-acoustic");
    expect(player.getQualityMode()).toBe("fast-offline");

    player.loadPlan(createFakePlan());
    await player.play(0);
    fireLookahead();
    expect(pluginVoice.scheduled).toBeGreaterThan(0);

    player.stop();
    expect(pluginVoice.stopped).toBeGreaterThan(0);

    // Calling setQualityMode("fast-offline") downgrades cc0-acoustic back to fast-offline.
    player.setQualityMode("fast-offline");
    await Promise.resolve();
    expect(player.getSoundEngine()).toBe("fast-offline");

    unsub();
    player.onSoundEngineStatus(() => {});
    player.dispose();
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(player.subscriberCount()).toBe(0);

    // Deduplicated teardown when plugin returns same instance as studioVoice.
    const sharedStudio = createFakeVoice();
    const dedupRegistry = new LazySoundEngineRegistry({ releaseFadeSec: 0.015 });
    dedupRegistry.register("studio-samples", async () => ({
      id: "studio-samples",
      activate: async () => ({ ok: true }),
      getVoiceRenderer: () => sharedStudio,
      deactivate: () => {},
      dispose: () => {},
    }));
    const dedupPlayer = new WebAudioPlayer({
      config: resolvePlaybackConfig({ forceSynth: false, qualityMode: "fast-offline" }, "", {}),
      audioSession,
      audioContextClock,
      performanceClock,
      sampleLoader,
      mixBus,
      studioVoice: sharedStudio,
      hybridVoice: createFakeVoice(),
      synthVoice: createFakeVoice(),
      auditionVoice: { playChord: () => {}, stopAll: () => {} },
      scheduler,
      soundEngineRegistry: dedupRegistry,
    });
    await dedupPlayer.setSoundEngine("studio-samples");
    dedupPlayer.loadPlan(createFakePlan());
    await dedupPlayer.play(0);
    sharedStudio.stopped = 0;
    dedupPlayer.stop();
    expect(sharedStudio.stopped).toBe(1);
    dedupPlayer.dispose();

    // Defect 1 regression: omitted soundEngineRegistry with injected studioVoice activates cleanly.
    const injectedStudio = createFakeVoice();
    const defaultRegPlayer = new WebAudioPlayer({
      config: resolvePlaybackConfig({ forceSynth: false, qualityMode: "fast-offline" }, "", {}),
      audioSession,
      audioContextClock,
      performanceClock,
      sampleLoader,
      mixBus,
      studioVoice: injectedStudio,
      hybridVoice: createFakeVoice(),
      synthVoice: createFakeVoice(),
      auditionVoice: { playChord: () => {}, stopAll: () => {} },
      scheduler,
    });
    defaultRegPlayer.setQualityMode("studio-samples");
    await Promise.resolve();
    expect(defaultRegPlayer.getQualityMode()).toBe("studio-samples");
    expect(defaultRegPlayer.getSoundEngine()).toBe("studio-samples");

    defaultRegPlayer.setQualityMode("fast-offline");
    await Promise.resolve();
    expect(defaultRegPlayer.getSoundEngine()).toBe("fast-offline");

    const studioAct = await defaultRegPlayer.setSoundEngine("studio-samples");
    expect(studioAct.ok).toBe(true);
    expect(defaultRegPlayer.getQualityMode()).toBe("studio-samples");
    expect(defaultRegPlayer.getSoundEngine()).toBe("studio-samples");
    defaultRegPlayer.dispose();
  });
});
