import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PartTimbrePlan, TimedEvent } from "../../../contracts/playback";
import { resolvePlaybackConfig } from "../../config";
import type { SoundbankManifest } from "../../core/soundbankManifest";
import { velocityToBrightnessScale, velocityToMusicalGain } from "../../core/studioExpression";
import type {
  AudioSessionPort,
  ClockPort,
  FrameSchedulerPort,
  PartMixBusPort,
  SampleLoaderPort,
  ScheduledNoteCommand,
  SoundbankLoaderPort,
  SoundbankProgressEvent,
  VoiceRendererPort,
} from "../../ports";
import { WebAudioPlayer } from "../../webAudioPlayer";
import type { WebAudioPartMixBusAdapter } from "../partMixBus";
import { LazySoundEngineRegistry } from "../soundEngineRegistry";
import { SoundfontEngine } from "../soundfontEngine";
import {
  LOCAL_SOUNDFONT_CACHE_NAME,
  LOCAL_SOUNDFONT_CACHE_URL,
  LOCAL_SOUNDFONT_DB_NAME,
  LOCAL_SOUNDFONT_STORE_NAME,
  SoundfontLocalStore,
} from "../soundfontLocalStore";
import type { WebAudioSessionAdapter } from "../webAudioSession";

const enc = new TextEncoder();

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.byteLength, 0));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.byteLength; }
  return out;
}
function writeAscii(dst: Uint8Array, offset: number, text: string): void {
  dst.set(enc.encode(text), offset);
}
function chunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.byteLength & 1;
  const out = new Uint8Array(8 + data.byteLength + pad);
  writeAscii(out, 0, fourcc);
  new DataView(out.buffer).setUint32(4, data.byteLength, true);
  out.set(data, 8);
  return out;
}
function listChunk(listType: string, children: readonly Uint8Array[]): Uint8Array {
  return chunk("LIST", concatBytes([enc.encode(listType), ...children]));
}
function riffSfbk(children: readonly Uint8Array[]): ArrayBuffer {
  const body = concatBytes([enc.encode("sfbk"), ...children]);
  const out = new Uint8Array(8 + body.byteLength);
  writeAscii(out, 0, "RIFF");
  new DataView(out.buffer).setUint32(4, body.byteLength, true);
  out.set(body, 8);
  return out.buffer;
}
function makeIfil(major: number, minor: number): Uint8Array {
  const b = new Uint8Array(4);
  const dv = new DataView(b.buffer);
  dv.setUint16(0, major, true);
  dv.setUint16(2, minor, true);
  return chunk("ifil", b);
}
function makePhdr(recs: readonly { name: string; preset: number; bank: number; bagNdx: number }[]): Uint8Array {
  const b = new Uint8Array(recs.length * 38);
  const dv = new DataView(b.buffer);
  recs.forEach((r, i) => {
    const o = i * 38;
    writeAscii(b, o, r.name.slice(0, 20));
    dv.setUint16(o + 20, r.preset, true);
    dv.setUint16(o + 22, r.bank, true);
    dv.setUint16(o + 24, r.bagNdx, true);
  });
  return b;
}
function makeBags(ndxs: readonly number[]): Uint8Array {
  const b = new Uint8Array(ndxs.length * 4);
  const dv = new DataView(b.buffer);
  ndxs.forEach((g, i) => dv.setUint16(i * 4, g, true));
  return b;
}
function makeGens(gens: readonly { oper: number; u16?: number; i16?: number }[]): Uint8Array {
  const b = new Uint8Array(gens.length * 4);
  const dv = new DataView(b.buffer);
  gens.forEach((g, i) => {
    dv.setUint16(i * 4, g.oper, true);
    if (g.i16 !== undefined) dv.setInt16(i * 4 + 2, g.i16, true);
    else dv.setUint16(i * 4 + 2, g.u16 ?? 0, true);
  });
  return b;
}
function makeInst(recs: readonly { name: string; bagNdx: number }[]): Uint8Array {
  const b = new Uint8Array(recs.length * 22);
  const dv = new DataView(b.buffer);
  recs.forEach((r, i) => {
    writeAscii(b, i * 22, r.name.slice(0, 20));
    dv.setUint16(i * 22 + 20, r.bagNdx, true);
  });
  return b;
}
function makeShdr(recs: readonly { name: string; start: number; end: number; sl: number; el: number; sr?: number; pitch?: number; type?: number }[]): Uint8Array {
  const b = new Uint8Array(recs.length * 46);
  const dv = new DataView(b.buffer);
  recs.forEach((r, i) => {
    const o = i * 46;
    writeAscii(b, o, r.name.slice(0, 20));
    dv.setUint32(o + 20, r.start, true);
    dv.setUint32(o + 24, r.end, true);
    dv.setUint32(o + 28, r.sl, true);
    dv.setUint32(o + 32, r.el, true);
    dv.setUint32(o + 36, r.sr ?? 44100, true);
    b[o + 40] = r.pitch ?? 60;
    dv.setUint16(o + 44, r.type ?? 1, true);
  });
  return b;
}

function buildSf2Bank(sampleModes = 1, name = "TestSF2"): ArrayBuffer {
  const smpl = new Uint8Array(256 * 2);
  const dv = new DataView(smpl.buffer);
  for (let i = 0; i < 256; i += 1) dv.setInt16(i * 2, i * 50, true);
  return riffSfbk([
    listChunk("INFO", [makeIfil(2, 1), chunk("INAM", enc.encode(`${name}\0`))]),
    listChunk("sdta", [chunk("smpl", smpl)]),
    listChunk("pdta", [
      chunk("phdr", makePhdr([{ name: "Piano", preset: 0, bank: 0, bagNdx: 0 }, { name: "Choir", preset: 52, bank: 0, bagNdx: 1 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 2 }])),
      chunk("pbag", makeBags([0, 1, 2])),
      chunk("pgen", makeGens([{ oper: 41, u16: 0 }, { oper: 41, u16: 1 }])),
      chunk("inst", makeInst([{ name: "P", bagNdx: 0 }, { name: "C", bagNdx: 1 }, { name: "EOI", bagNdx: 2 }])),
      chunk("ibag", makeBags([0, 2, 4])),
      chunk("igen", makeGens([{ oper: 54, u16: sampleModes }, { oper: 53, u16: 0 }, { oper: 54, u16: sampleModes }, { oper: 53, u16: 1 }])),
      chunk("shdr", makeShdr([
        { name: "PianoC4", start: 0, end: 128, sl: 16, el: 112, pitch: 60, type: 1 },
        { name: "ChoirA4", start: 128, end: 256, sl: 144, el: 240, pitch: 69, type: 1 },
        { name: "EOS", start: 0, end: 0, sl: 0, el: 0, sr: 0, type: 0 },
      ])),
    ]),
  ]);
}

function buildSf3Bank(): ArrayBuffer {
  const s0 = new Uint8Array(64).fill(0x11);
  writeAscii(s0, 0, "OggS");
  const s1 = new Uint8Array(76).fill(0x22);
  writeAscii(s1, 0, "OggS");
  return riffSfbk([
    listChunk("INFO", [makeIfil(3, 0), chunk("INAM", enc.encode("TestSF3\0"))]),
    listChunk("sdta", [chunk("smpl", concatBytes([s0, s1]))]),
    listChunk("pdta", [
      chunk("phdr", makePhdr([{ name: "Piano", preset: 0, bank: 0, bagNdx: 0 }, { name: "Choir", preset: 52, bank: 0, bagNdx: 1 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 2 }])),
      chunk("pbag", makeBags([0, 1, 2])),
      chunk("pgen", makeGens([{ oper: 41, u16: 0 }, { oper: 41, u16: 1 }])),
      chunk("inst", makeInst([{ name: "P", bagNdx: 0 }, { name: "C", bagNdx: 1 }, { name: "EOI", bagNdx: 2 }])),
      chunk("ibag", makeBags([0, 2, 4])),
      chunk("igen", makeGens([{ oper: 54, u16: 1 }, { oper: 53, u16: 0 }, { oper: 54, u16: 1 }, { oper: 53, u16: 1 }])),
      chunk("shdr", makeShdr([
        { name: "P_Ogg", start: 0, end: 64, sl: 10, el: 800, sr: 48000, pitch: 60, type: 0x0011 },
        { name: "C_Ogg", start: 64, end: 140, sl: 12, el: 700, sr: 48000, pitch: 69, type: 0x0011 },
        { name: "EOS", start: 0, end: 0, sl: 0, el: 0, sr: 0, type: 0 },
      ])),
    ]),
  ]);
}

function makeFakeIdb(opts?: { failOpen?: Error; failPut?: Error }) {
  const dbMap = new Map<string, Map<string, unknown>>();
  let closes = 0;
  const opens: string[] = [];
  const factory = {
    open(name: string) {
      opens.push(name);
      const req = {
        result: undefined as unknown,
        error: null as Error | null,
        onupgradeneeded: null as null | (() => void),
        onsuccess: null as null | (() => void),
        onerror: null as null | (() => void),
        onblocked: null as null | (() => void),
      };
      queueMicrotask(() => {
        if (opts?.failOpen) {
          req.error = opts.failOpen;
          req.onerror?.();
          return;
        }
        let bucket = dbMap.get(name);
        if (!bucket) { bucket = new Map(); dbMap.set(name, bucket); }
        const db = {
          objectStoreNames: { contains: (s: string) => s === LOCAL_SOUNDFONT_STORE_NAME },
          createObjectStore: () => ({}),
          close: () => { closes += 1; },
          transaction: () => {
            const tx = {
              error: null as Error | null,
              oncomplete: null as null | (() => void),
              onerror: null as null | (() => void),
              onabort: null as null | (() => void),
              objectStore: () => ({
                get: (k: string) => {
                  const r = { result: bucket!.get(k), error: null as Error | null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) };
                  queueMicrotask(() => { r.onsuccess?.(); tx.oncomplete?.(); });
                  return r;
                },
                put: (v: unknown, k: string) => {
                  const r = { result: undefined, error: null as Error | null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) };
                  queueMicrotask(() => {
                    if (opts?.failPut) { r.error = opts.failPut; tx.error = opts.failPut; r.onerror?.(); tx.onerror?.(); return; }
                    bucket!.set(k, v); r.onsuccess?.(); tx.oncomplete?.();
                  });
                  return r;
                },
                delete: (k: string) => {
                  const r = { result: undefined, error: null as Error | null, onsuccess: null as null | (() => void), onerror: null as null | (() => void) };
                  queueMicrotask(() => { bucket!.delete(k); r.onsuccess?.(); tx.oncomplete?.(); });
                  return r;
                },
              }),
            };
            return tx;
          },
        };
        req.result = db;
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { factory: factory as unknown as IDBFactory, opens, getCloses: () => closes, dbMap };
}

function makeFakeCaches() {
  const buckets = new Map<string, Map<string, Response>>();
  const openNames: string[] = [];
  const storage = {
    async open(name: string) {
      openNames.push(name);
      let b = buckets.get(name);
      if (!b) { b = new Map(); buckets.set(name, b); }
      return {
        async match(key: RequestInfo | URL) { const r = b!.get(String(key)); return r ? r.clone() : undefined; },
        async put(key: RequestInfo | URL, res: Response) { b!.set(String(key), res.clone()); },
        async delete(key: RequestInfo | URL) { return b!.delete(String(key)); },
      } as unknown as Cache;
    },
  };
  return { storage: storage as unknown as CacheStorage, buckets, openNames };
}

function makeParam(initial = 1) {
  const calls: { op: string; args: unknown[] }[] = [];
  return {
    value: initial,
    calls,
    setValueAtTime: vi.fn((v: number, t: number) => { calls.push({ op: "set", args: [v, t] }); }),
    linearRampToValueAtTime: vi.fn((v: number, t: number) => { calls.push({ op: "ramp", args: [v, t] }); }),
    cancelScheduledValues: vi.fn((t: number) => { calls.push({ op: "cancel", args: [t] }); }),
  };
}

function makeFakeAudioContext(opts?: {
  state?: AudioContextState;
  decodeImpl?: (buf: ArrayBuffer) => Promise<AudioBuffer>;
  legacyCallbackDecode?: boolean;
}) {
  const order: string[] = [];
  const createdSources: { buffer: AudioBuffer | null; loop: boolean; loopStart: number; loopEnd: number; stop: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; onended: (() => void) | null }[] = [];
  const createdFilters: { type: string; frequency: ReturnType<typeof makeParam>; Q: ReturnType<typeof makeParam>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const createdGains: { gain: ReturnType<typeof makeParam>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
  const decodedBuffersSeen: ArrayBuffer[] = [];

  const makeAudioBuffer = (channels: number, length: number, sampleRate: number): AudioBuffer => {
    const data = new Float32Array(length);
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: () => data,
    } as unknown as AudioBuffer;
  };

  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    state: opts?.state ?? "running",
    createBuffer: vi.fn((ch: number, len: number, sr: number) => makeAudioBuffer(ch, len, sr)),
    createBufferSource: vi.fn(() => {
      order.push("source");
      const s = {
        buffer: null as AudioBuffer | null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: makeParam(1),
        detune: makeParam(0),
        onended: null as (() => void) | null,
        start: vi.fn(),
        stop: vi.fn(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdSources.push(s);
      return s;
    }),
    createBiquadFilter: vi.fn(() => {
      order.push("filter");
      const f = { type: "lowpass", frequency: makeParam(1000), Q: makeParam(1), connect: vi.fn(), disconnect: vi.fn() };
      createdFilters.push(f);
      return f;
    }),
    createOscillator: vi.fn(() => {
      order.push("osc");
      return { type: "sine", frequency: makeParam(5), start: vi.fn(), stop: vi.fn(), connect: vi.fn(), disconnect: vi.fn() };
    }),
    createGain: vi.fn(() => {
      order.push("gain");
      const g = { gain: makeParam(1), connect: vi.fn(), disconnect: vi.fn() };
      createdGains.push(g);
      return g;
    }),
    decodeAudioData: vi.fn((buf: ArrayBuffer, ok?: (b: AudioBuffer) => void, err?: (e: unknown) => void) => {
      decodedBuffersSeen.push(buf);
      if (opts?.legacyCallbackDecode) {
        queueMicrotask(() => {
          const out = makeAudioBuffer(1, 1000, 48000);
          ok?.(out);
        });
        return undefined as unknown as Promise<AudioBuffer>;
      }
      const p = opts?.decodeImpl ? opts.decodeImpl(buf) : Promise.resolve(makeAudioBuffer(1, 1000, 48000));
      if (ok || err) p.then(ok, err);
      return p;
    }),
  };
  return { ctx: ctx as unknown as AudioContext, order, createdSources, createdFilters, createdGains, decodedBuffersSeen };
}

function makeFallbackVoice(): VoiceRendererPort & { scheduled: ScheduledNoteCommand[]; stopped: number; cancelled: number; faded: number } {
  return {
    scheduled: [],
    stopped: 0,
    cancelled: 0,
    faded: 0,
    scheduleNote(cmd) { this.scheduled.push(cmd); },
    cancelVoicesFrom() { this.cancelled += 1; },
    fadeOutVoice() { this.faded += 1; },
    stopAll() { this.stopped += 1; },
  };
}

function makeMixBus() {
  const vocalInput = { id: "vocal" } as unknown as AudioNode;
  const pianoInput = { id: "piano" } as unknown as AudioNode;
  const master = { id: "master" } as unknown as AudioNode;
  return {
    vocalInput,
    pianoInput,
    master,
    bus: {
      getPartInputs: (partId: string) => (partId === "missing" ? null : { vocalInput, pianoInput }),
      getMasterNode: () => master,
      dispose: vi.fn(),
    } as unknown as WebAudioPartMixBusAdapter,
  };
}

function makeNoteCmd(overrides?: Partial<ScheduledNoteCommand>): ScheduledNoteCommand {
  return {
    voiceId: "v1",
    eventId: "e1",
    partId: "soprano",
    staffId: "s1",
    voiceSlot: 1,
    instrument: "vocal",
    midiPitch: 69,
    pianoRootMidi: 60,
    pianoPlaybackRate: 1,
    vocalRootMidi: 60,
    vocalPlaybackRate: 1,
    velocity: 34,
    endVelocity: 114,
    audioStartSec: 1,
    durationSec: 1.5,
    ...overrides,
  };
}

function makeEvent(instrument: TimedEvent["instrument"], midiPitch: number, partId = "soprano"): TimedEvent {
  return {
    eventId: `ev-${partId}-${midiPitch}`,
    measureId: "m1",
    partId,
    staffId: "s1",
    voiceSlot: 1,
    instrument,
    midiPitch,
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 1 },
    startSec: 0,
    durationSec: 1,
    timingOffsetUs: 0,
    velocity: 80,
    endVelocity: 80,
  };
}

const VALID_SF_MANIFEST: SoundbankManifest = {
  schemaVersion: "1.0",
  engineId: "soundfont",
  packId: "jiwa-sf-v1",
  license: "MIT",
  totalBytes: 140 + 512,
  assets: [
    { id: "sf3-main", path: "general.sf3", bytes: 140, format: "sf3" },
    { id: "sf2-alt", path: "general.sf2", bytes: 512, format: "sf2" },
  ],
};

function makeLoader(overrides?: Partial<SoundbankLoaderPort>): SoundbankLoaderPort {
  const sf3 = buildSf3Bank();
  const sf2 = buildSf2Bank();
  return {
    loadManifest: vi.fn(async (_p, opts) => {
      opts?.onProgress?.({ phase: "manifest", assetPath: "soundfont/manifest.json", loadedBytes: 10, totalBytes: 10, fraction: 1, fromCache: false });
      return { ok: true as const, manifest: VALID_SF_MANIFEST, url: "https://example.test/soundfont/manifest.json", fromCache: false };
    }),
    loadAsset: vi.fn(async (p, opts) => {
      opts?.onProgress?.({ phase: "asset", assetPath: p, loadedBytes: 50, totalBytes: 100, fraction: 0.5, fromCache: false });
      opts?.onProgress?.({ phase: "asset", assetPath: p, loadedBytes: 100, totalBytes: 100, fraction: 1, fromCache: false });
      const buf = p.endsWith(".sf3") ? sf3 : sf2;
      return { ok: true as const, buffer: buf.slice(0), url: `https://example.test/${p}`, bytes: buf.byteLength, fromCache: false };
    }),
    dispose: vi.fn(),
    ...overrides,
  };
}

describe("AC-4: SoundfontLocalStore zero cold-boot I/O, validation & 3-tier fallback", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it("T4.1–T4.5 & T4.10: performs zero constructor I/O, rejects empty/oversized/corrupt without touching valid bank, and sanitizes filenames", async () => {
    let globalReads = 0;
    const idbDesc = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    const cacheDesc = Object.getOwnPropertyDescriptor(globalThis, "caches");
    Object.defineProperty(globalThis, "indexedDB", { configurable: true, get: () => { globalReads += 1; return undefined; } });
    Object.defineProperty(globalThis, "caches", { configurable: true, get: () => { globalReads += 1; return undefined; } });
    const fetchSpy = vi.fn();
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchSpy;
    try {
      const bare = new SoundfontLocalStore();
      expect(globalReads).toBe(0);
      expect(fetchSpy).toHaveBeenCalledTimes(0);
      expect(bare).toBeDefined();

      const idb = makeFakeIdb();
      const caches = makeFakeCaches();
      const store = new SoundfontLocalStore({ indexedDB: idb.factory, cacheStorage: caches.storage, now: () => 1234 });

      const emptyRes = await store.save(new ArrayBuffer(0), "empty.sf2");
      expect(!emptyRes.ok && emptyRes.reason).toBe("empty-buffer");

      const smallLimit = new SoundfontLocalStore({ maxBytes: 16, indexedDB: idb.factory, cacheStorage: caches.storage });
      const overRes = await smallLimit.save(buildSf2Bank(), "big.sf2");
      expect(!overRes.ok && overRes.reason).toBe("size-limit-exceeded");

      const longHostile = `../../ch\u0000oir\u202E_${"x".repeat(160)}.sf2`;
      const saved = await store.save(buildSf2Bank(), longHostile);
      expect(saved.ok).toBe(true);
      if (saved.ok) {
        expect(saved.metadata.storage).toBe("indexeddb");
        expect(saved.metadata.name).not.toMatch(/[/\\\u0000\u202E]/);
        expect(saved.metadata.name.length).toBeLessThanOrEqual(128);
      }
      expect(idb.opens).toContain(LOCAL_SOUNDFONT_DB_NAME);
      expect(idb.getCloses()).toBeGreaterThan(0);

      // Corrupt drop must NOT overwrite existing valid bank.
      const corrupt = await store.save(new Uint8Array([1, 2, 3, 4]).buffer, "bad.sf2");
      expect(!corrupt.ok && corrupt.reason).toBe("invalid-soundfont");
      const loaded = await store.load();
      expect(loaded).not.toBeNull();
      expect(loaded!.metadata.format).toBe("sf2");
      expect(fetchSpy).toHaveBeenCalledTimes(0);
    } finally {
      globalThis.fetch = origFetch;
      if (idbDesc) Object.defineProperty(globalThis, "indexedDB", idbDesc); else delete (globalThis as { indexedDB?: unknown }).indexedDB;
      if (cacheDesc) Object.defineProperty(globalThis, "caches", cacheDesc); else delete (globalThis as { caches?: unknown }).caches;
    }
  });

  it("T4.7–T4.9: falls back IndexedDB -> isolated Cache API (Unicode filename) -> memory and evicts corrupt entries on load", async () => {
    const brokenIdb = makeFakeIdb({ failOpen: new Error("SecurityError") });
    const caches = makeFakeCaches();
    const cacheStore = new SoundfontLocalStore({ indexedDB: brokenIdb.factory, cacheStorage: caches.storage });
    const saved = await cacheStore.save(buildSf2Bank(), "Koor_Ščé_🎵.sf2");
    expect(saved.ok).toBe(true);
    if (saved.ok) {
      expect(saved.metadata.storage).toBe("cache");
      expect(saved.metadata.name).toBe("Koor_Ščé_🎵.sf2");
    }
    expect(caches.openNames).toContain(LOCAL_SOUNDFONT_CACHE_NAME);
    expect(caches.openNames).not.toContain("jiwa-soundbanks-v1");
    expect((await cacheStore.load())?.metadata.storage).toBe("cache");

    // Corrupt stored entry in cache is evicted on load().
    const c = await caches.storage.open(LOCAL_SOUNDFONT_CACHE_NAME);
    await c.put(LOCAL_SOUNDFONT_CACHE_URL, new Response(new Uint8Array([9, 9, 9]), {
      headers: { "X-Jiwa-Soundfont-Meta": encodeURIComponent(JSON.stringify({ name: "c.sf2", bytes: 3, format: "sf2", presetCount: 1, updatedAt: 1 })) },
    }));
    expect(await cacheStore.load()).toBeNull();
    expect(await c.match(LOCAL_SOUNDFONT_CACHE_URL)).toBeUndefined();

    // Memory fallback when both IDB and Cache API are null.
    const memStore = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    const memSaved = await memStore.save(buildSf3Bank(), "mem.sf3");
    expect(memSaved.ok && memSaved.metadata.storage).toBe("memory");
    expect((await memStore.load())?.metadata.format).toBe("sf3");
    expect((await memStore.clear()).ok).toBe(true);
    expect(await memStore.load()).toBeNull();
  });
});

describe("AC-5, AC-6, AC-7 & AC-8: SoundfontEngine precedence, zero-detach decode, DSP & teardown", () => {
  it("T5.1–T5.5: prefers local bank (0 remote calls), selects .sf3 over .sf2, rejects wrong engineId, and reuses warm bank", async () => {
    const localStore = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    await localStore.save(buildSf2Bank(), "Mine.sf2");
    const loader = makeLoader();
    const audio = makeFakeAudioContext();
    const engine = new SoundfontEngine({
      soundbankLoader: loader,
      getLocalStore: async () => localStore,
      audioSession: { getAudioContext: () => audio.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: makeFallbackVoice(),
    });
    const resLocal = await engine.activate({ signal: new AbortController().signal, events: [makeEvent("piano", 60)] });
    expect(resLocal.ok).toBe(true);
    expect(loader.loadManifest).toHaveBeenCalledTimes(0);
    expect(loader.loadAsset).toHaveBeenCalledTimes(0);

    // Clear local -> remote prefers .sf3 with monotonic progress ending at 1.
    await localStore.clear();
    const progress: number[] = [];
    const resRemote = await engine.activate({
      signal: new AbortController().signal,
      events: [makeEvent("piano", 60)],
      onProgress: (ev: SoundbankProgressEvent) => { if (ev.fraction !== null) progress.push(ev.fraction); },
    });
    expect(resRemote.ok).toBe(true);
    expect(loader.loadManifest).toHaveBeenCalledWith(
      "soundfont/manifest.json",
      expect.objectContaining({ bypassCache: true })
    );
    expect(loader.loadAsset).toHaveBeenCalledWith("general.sf3", expect.anything());
    for (const [, opts] of (loader.loadAsset as ReturnType<typeof vi.fn>).mock.calls) {
      expect(opts?.bypassCache).not.toBe(true);
    }
    for (let i = 1; i < progress.length; i += 1) expect(progress[i]!).toBeGreaterThanOrEqual(progress[i - 1]!);
    expect(progress[progress.length - 1]).toBe(1);

    // Second activate reuses parsed bank without re-downloading.
    const callsBefore = (loader.loadAsset as ReturnType<typeof vi.fn>).mock.calls.length;
    expect((await engine.activate({ signal: new AbortController().signal, events: [makeEvent("piano", 60)] })).ok).toBe(true);
    expect((loader.loadAsset as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBefore);

    // Wrong engineId manifest fails with invalid-manifest.
    const badEngine = new SoundfontEngine({
      soundbankLoader: makeLoader({
        loadManifest: vi.fn(async () => ({
          ok: true as const,
          manifest: { ...VALID_SF_MANIFEST, engineId: "cc0-acoustic" as const },
          url: "https://example.test/m.json",
          fromCache: false,
        })),
      }),
      getLocalStore: async () => new SoundfontLocalStore({ indexedDB: null, cacheStorage: null }),
      audioSession: { getAudioContext: () => audio.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: makeFallbackVoice(),
    });
    const badRes = await badEngine.activate({ signal: new AbortController().signal });
    expect(!badRes.ok && badRes.reason).toBe("invalid-manifest");
    engine.dispose();
    badEngine.dispose();
  });

  it("T6.1–T6.5: decodes SF2 synchronously (0 decodeAudioData), isolates SF3 buffers, dedupes concurrent SF3, handles null ctx & HTTP 503", async () => {
    const sf2Store = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    await sf2Store.save(buildSf2Bank(), "pcm.sf2");
    const audioSf2 = makeFakeAudioContext();
    const sf2Engine = new SoundfontEngine({
      soundbankLoader: makeLoader(),
      getLocalStore: async () => sf2Store,
      audioSession: { getAudioContext: () => audioSf2.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: makeFallbackVoice(),
    });
    expect((await sf2Engine.activate({ signal: new AbortController().signal, events: [makeEvent("piano", 60)] })).ok).toBe(true);
    expect(audioSf2.ctx.createBuffer).toHaveBeenCalledTimes(1);
    expect(audioSf2.ctx.decodeAudioData).toHaveBeenCalledTimes(0);

    // SF3: isolated slice buffer (never detached) + single-flight concurrent dedupe + legacy callback support.
    const sf3Store = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    await sf3Store.save(buildSf3Bank(), "vorbis.sf3");
    const audioSf3 = makeFakeAudioContext({ legacyCallbackDecode: true });
    const fb = makeFallbackVoice();
    const sf3Engine = new SoundfontEngine({
      soundbankLoader: makeLoader(),
      getLocalStore: async () => sf3Store,
      audioSession: { getAudioContext: () => audioSf3.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: fb,
    });
    expect((await sf3Engine.activate({ signal: new AbortController().signal, events: [] })).ok).toBe(true);
    // Two concurrent notes for the same SF3 sample -> sync fallback + exactly 1 decodeAudioData.
    sf3Engine.scheduleNote(makeNoteCmd({ voiceId: "v1" }));
    sf3Engine.scheduleNote(makeNoteCmd({ voiceId: "v2" }));
    expect(fb.scheduled).toHaveLength(2);
    expect(audioSf3.decodedBuffersSeen).toHaveLength(1);
    expect(audioSf3.decodedBuffersSeen[0]!.byteLength).toBe(76);
    await new Promise((r) => setTimeout(r, 10));

    // Unlock-safe null AudioContext activates cleanly.
    const nullCtxEngine = new SoundfontEngine({
      soundbankLoader: makeLoader(),
      getLocalStore: async () => sf3Store,
      audioSession: { getAudioContext: () => null } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: makeFallbackVoice(),
    });
    expect((await nullCtxEngine.activate({ signal: new AbortController().signal, events: [makeEvent("vocal", 69)] })).ok).toBe(true);

    // HTTP 503 falls back cleanly via LazySoundEngineRegistry.
    const reg = new LazySoundEngineRegistry();
    reg.register("soundfont", async () => new SoundfontEngine({
      soundbankLoader: makeLoader({
        loadManifest: vi.fn(async () => ({ ok: false as const, reason: "http-error" as const, detail: "HTTP 503", status: 503 })),
      }),
      getLocalStore: async () => new SoundfontLocalStore({ indexedDB: null, cacheStorage: null }),
      audioSession: { getAudioContext: () => audioSf2.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: makeFallbackVoice(),
    }));
    const failRes = await reg.activate("soundfont");
    expect(failRes.ok).toBe(false);
    expect(failRes.activeEngineId).toBe("fast-offline");

    sf2Engine.dispose();
    sf3Engine.dispose();
    nullCtxEngine.dispose();
    reg.dispose();
  });

  it("T7.1–T7.5 & T8.1–T8.5: builds exact DSP graph (GainNode last), hairpin ramps, loops only 1/3, zero cc0 import, and non-owning teardown", async () => {
    const engineSrc = fs.readFileSync(path.resolve(__dirname, "../soundfontEngine.ts"), "utf8");
    expect(engineSrc).not.toMatch(/cc0Acoustic/);

    const store = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    await store.save(buildSf2Bank(1), "loop.sf2");
    const audio = makeFakeAudioContext();
    const mix = makeMixBus();
    const fb = makeFallbackVoice();
    const loader = makeLoader();
    const engine = new SoundfontEngine({
      soundbankLoader: loader,
      getLocalStore: async () => store,
      audioSession: { getAudioContext: () => audio.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: mix.bus,
      fallbackVoice: fb,
    });
    const timbre: PartTimbrePlan = {
      partId: "soprano", presetId: "choir-aah", basePresetId: "choir-aah",
      instrument: "vocal", midiProgram: 53, brightnessPct: 58, attackMs: 45,
      releaseMs: 260, vibratoDepthCents: 12, vibratoRateTenthsHz: 52, warmthPct: 62, vowelMorphPct: 67,
    };
    await engine.activate({ signal: new AbortController().signal, events: [makeEvent("vocal", 69)], partTimbres: [timbre] });
    engine.scheduleNote(makeNoteCmd({ timbre, velocity: 34, endVelocity: 114 }));

    expect(audio.order).toEqual(["source", "filter", "gain"]);
    expect(audio.createdSources[0]!.loop).toBe(true);
    expect(audio.createdGains[0]!.connect).toHaveBeenCalledWith(mix.vocalInput);
    const filterCalls = audio.createdFilters[0]!.frequency.calls;
    expect(filterCalls.some((c) => c.op === "ramp" && (c.args[0] as number) > (filterCalls[0]!.args[0] as number))).toBe(true);
    expect(velocityToMusicalGain(114, 0.9)).toBeGreaterThan(velocityToMusicalGain(34, 0.9));
    expect(velocityToBrightnessScale(114)).toBeGreaterThan(velocityToBrightnessScale(34));

    // Explicitly elevated vibrato attaches LFO and ramps lfoGain smoothly from 0 to excess cents.
    audio.order.length = 0;
    audio.createdGains.length = 0;
    const boostedTimbre: PartTimbrePlan = { ...timbre, vibratoDepthCents: 30 };
    engine.scheduleNote(makeNoteCmd({ voiceId: "v-boost", timbre: boostedTimbre, velocity: 80, endVelocity: 80 }));
    expect(audio.order).toEqual(["source", "filter", "osc", "gain", "gain"]);
    expect(audio.createdGains[0]!.gain.calls[0]).toEqual({ op: "set", args: [0, 1] });
    expect(audio.createdGains[0]!.gain.calls[1]!.op).toBe("ramp");
    expect((audio.createdGains[0]!.gain.calls[1]!.args[0] as number)).toBeCloseTo(18, 6);
    expect((audio.createdGains[0]!.gain.calls[1]!.args[1] as number)).toBeGreaterThan(1);

    // Idempotent stop / deactivate retains cache / non-owning dispose does not dispose shared collaborators.
    engine.cancelVoicesFrom(0);
    engine.fadeOutVoice("v1", 1, 0.02);
    engine.stopAll(0.02);
    engine.stopAll(0.02);
    engine.deactivate(0.02);
    engine.dispose();
    expect(loader.dispose).not.toHaveBeenCalled();
    expect(mix.bus.dispose).not.toHaveBeenCalled();

    // sampleModes === 2 disables loop.
    const noLoopStore = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    await noLoopStore.save(buildSf2Bank(2), "noloop.sf2");
    const audioNoLoop = makeFakeAudioContext();
    const noLoopEngine = new SoundfontEngine({
      soundbankLoader: loader,
      getLocalStore: async () => noLoopStore,
      audioSession: { getAudioContext: () => audioNoLoop.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: mix.bus,
      fallbackVoice: fb,
    });
    await noLoopEngine.activate({ signal: new AbortController().signal, events: [makeEvent("vocal", 69)] });
    noLoopEngine.scheduleNote(makeNoteCmd());
    expect(audioNoLoop.createdSources[0]!.loop).toBe(false);
    noLoopEngine.dispose();
  });
});

describe("AC-9: WebAudioPlayer local SoundFont control port & generation-fenced hot-swap", () => {
  function makePlayer(forceSynth = false) {
    const store = new SoundfontLocalStore({ indexedDB: null, cacheStorage: null });
    const audio = makeFakeAudioContext();
    const loader = makeLoader();
    const reg = new LazySoundEngineRegistry({ forceSynth, releaseFadeSec: 0.015 });
    let activateCalls = 0;
    const engine = new SoundfontEngine({
      soundbankLoader: loader,
      getLocalStore: async () => store,
      audioSession: { getAudioContext: () => audio.ctx } as unknown as WebAudioSessionAdapter,
      mixBus: makeMixBus().bus,
      fallbackVoice: makeFallbackVoice(),
    });
    reg.register("soundfont", async () => ({
      id: "soundfont",
      activate: (opts) => { activateCalls += 1; return engine.activate(opts); },
      getVoiceRenderer: () => engine.getVoiceRenderer(),
      deactivate: (f) => engine.deactivate(f),
      dispose: () => engine.dispose(),
    }));
    const player = new WebAudioPlayer({
      config: resolvePlaybackConfig({ forceSynth, qualityMode: "fast-offline" }, "", {}),
      audioSession: { unlockSync: () => "running", probeClockAdvance: async () => true, getCurrentTimeSec: () => 0, close: async () => {} } as AudioSessionPort,
      audioContextClock: { nowSec: () => 0, isRunning: () => true, kind: () => "audio-context" } as ClockPort,
      performanceClock: { nowSec: () => 0, isRunning: () => true, kind: () => "performance" } as ClockPort,
      sampleLoader: { ensurePianoZonesDecoded: async () => ({ ok: true, decodedCount: 0, elapsedMs: 0 }), ensureVocalZonesDecoded: async () => ({ ok: true, decodedCount: 0, elapsedMs: 0 }), getDecodedAsset: () => undefined, dispose: vi.fn() } as SampleLoaderPort,
      mixBus: { ensurePartBus: () => {}, applyMixTargets: () => {}, applyStageParams: () => {}, dispose: () => {} } as PartMixBusPort,
      hybridVoice: makeFallbackVoice(),
      synthVoice: makeFallbackVoice(),
      auditionVoice: { playChord: () => {}, stopAll: () => {} },
      scheduler: { startLookahead: () => {}, stopLookahead: () => {}, startPlayheadLoop: () => {}, stopPlayheadLoop: () => {} } as FrameSchedulerPort,
      soundEngineRegistry: reg,
      loadLocalSoundFontStore: async () => store,
    });
    return { player, store, loader, getActivateCalls: () => activateCalls };
  }

  it("T9.2–T9.9: enforces disposed, forceSynth, active hot-swap, corrupt drop preservation, clear revert, and activate:false", async () => {
    const { player, store, getActivateCalls } = makePlayer(false);
    expect(player.getLocalSoundFont()).toBeNull();

    // Non-active drop with activate:false saves without switching engine.
    const deferredDrop = await player.loadLocalSoundFont(buildSf2Bank(), "Draft.sf2", { activate: false });
    expect(deferredDrop.ok).toBe(true);
    expect(player.getLocalSoundFont()?.name).toBe("Draft.sf2");
    expect(player.getSoundEngine()).toBe("fast-offline");

    // Non-active drop (default activate:true) switches to soundfont.
    const activeDrop = await player.loadLocalSoundFont(buildSf2Bank(), "Active1.sf2");
    expect(activeDrop.ok).toBe(true);
    expect(player.getSoundEngine()).toBe("soundfont");
    expect(getActivateCalls()).toBe(1);

    // Dropping a new valid file while already active triggers forceReload hot-swap.
    const swapDrop = await player.loadLocalSoundFont(buildSf3Bank(), "Active2.sf3");
    expect(swapDrop.ok).toBe(true);
    expect(player.getLocalSoundFont()?.name).toBe("Active2.sf3");
    expect(getActivateCalls()).toBe(2);

    // Corrupt drop while active rejects without reloading or overwriting Active2.sf3.
    const badDrop = await player.loadLocalSoundFont(new Uint8Array([0, 1, 2]).buffer, "Corrupt.sf2");
    expect(!badDrop.ok && badDrop.reason).toBe("invalid-soundfont");
    expect(player.getLocalSoundFont()?.name).toBe("Active2.sf3");
    expect(getActivateCalls()).toBe(2);

    // Clear while active triggers forceReload revert to remote manifest.
    const cleared = await player.clearLocalSoundFont();
    expect(cleared.ok && cleared.cleared).toBe(true);
    expect(player.getLocalSoundFont()).toBeNull();
    expect(getActivateCalls()).toBe(3);

    // Disposed player rejects cleanly with 0 storage writes.
    player.dispose();
    expect(player.getLocalSoundFont()).toBeNull();
    const dispSave = await player.loadLocalSoundFont(buildSf2Bank(), "Late.sf2");
    expect(!dispSave.ok && dispSave.reason).toBe("disposed");
    const dispClear = await player.clearLocalSoundFont();
    expect(!dispClear.ok && dispClear.reason).toBe("disposed");

    // forceSynth lock blocks save but allows clear while staying fast-offline.
    const locked = makePlayer(true);
    const lockedSave = await locked.player.loadLocalSoundFont(buildSf2Bank(), "Locked.sf2");
    expect(!lockedSave.ok && lockedSave.reason).toBe("force-synth-locked");
    expect(await locked.store.load()).toBeNull();
    await locked.store.save(buildSf2Bank(), "Preexisting.sf2");
    const lockedClear = await locked.player.clearLocalSoundFont();
    expect(lockedClear.ok && lockedClear.cleared).toBe(true);
    expect(locked.player.getSoundEngine()).toBe("fast-offline");
    locked.player.dispose();
    expect(await store.load()).toBeNull();
  });
});
