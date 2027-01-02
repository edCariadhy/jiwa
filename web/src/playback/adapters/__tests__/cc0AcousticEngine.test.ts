import { describe, expect, it, vi } from "vitest";
import type { InstrumentKind, PartTimbrePlan, TimedEvent } from "../../../contracts/playback";
import { parseSoundbankManifest, type SoundbankManifest } from "../../core/soundbankManifest";
import { velocityToBrightnessScale, velocityToMusicalGain } from "../../core/studioExpression";
import type {
  ScheduledNoteCommand,
  SoundbankAssetLoadResult,
  SoundbankLoadOptions,
  SoundbankLoaderPort,
  SoundbankManifestLoadResult,
  SoundbankProgressEvent,
  VoiceRendererPort,
} from "../../ports";
import { Cc0AcousticEngine, DEFAULT_CC0_MANIFEST_PATH } from "../cc0AcousticEngine";
import type { WebAudioPartMixBusAdapter } from "../partMixBus";
import { LazySoundEngineRegistry } from "../soundEngineRegistry";
import type { WebAudioSessionAdapter } from "../webAudioSession";

const FX_MULTIZONE_RAW = {
  schemaVersion: "1.0" as const,
  engineId: "cc0-acoustic" as const,
  packId: "jiwa-cc0-chamber-v1",
  license: "CC0-1.0",
  totalBytes: 1200000,
  assets: [
    {
      id: "piano-c4-pp",
      path: "piano/c4-pp.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "piano",
      rootMidi: 60,
      minMidi: 21,
      maxMidi: 108,
      minVelocity: 0,
      maxVelocity: 50,
      sampleRate: 48000,
      loop: false,
    },
    {
      id: "piano-c4-mf",
      path: "piano/c4-mf.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "piano",
      rootMidi: 60,
      minMidi: 21,
      maxMidi: 108,
      minVelocity: 51,
      maxVelocity: 90,
      sampleRate: 48000,
      loop: false,
    },
    {
      id: "piano-c4-ff",
      path: "piano/c4-ff.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "piano",
      rootMidi: 60,
      minMidi: 21,
      maxMidi: 108,
      minVelocity: 91,
      maxVelocity: 127,
      sampleRate: 48000,
      loop: false,
    },
    {
      id: "choir-a4-loop",
      path: "choir/a4-ah.ogg",
      bytes: 180000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "vocals",
      rootMidi: 69,
      minMidi: 55,
      maxMidi: 84,
      minVelocity: 0,
      maxVelocity: 127,
      sampleRate: 48000,
      loop: true,
      loopStartSample: 12000,
      loopEndSample: 108000,
    },
    {
      id: "strings-c4",
      path: "strings/c4.ogg",
      bytes: 180000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "strings",
      rootMidi: 60,
      sampleRate: 44100,
      loop: false,
    },
    {
      id: "organ-c3",
      path: "organ/c3.ogg",
      bytes: 190000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "organ",
      rootMidi: 48,
      sampleRate: 48000,
      loop: true,
      loopStartSample: 4800,
      loopEndSample: 96000,
    },
    {
      id: "pack-license-note",
      path: "meta/readme.txt",
      bytes: 50000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "metadata-readme",
    },
  ],
};

const FX_WRONG_ENGINE_RAW = {
  schemaVersion: "1.0" as const,
  engineId: "soundfont" as const,
  packId: "sf2-wrong",
  license: "MIT",
  totalBytes: 1024,
  assets: [
    {
      id: "choir-sf2",
      path: "sf2/choir.sf2",
      bytes: 1024,
      format: "sf2" as const,
      mime: "application/octet-stream",
    },
  ],
};

const FX_EIGHT_ZONES_MANIFEST = parseSoundbankManifest({
  schemaVersion: "1.0",
  engineId: "cc0-acoustic",
  packId: "eight-zones-v1",
  license: "CC0-1.0",
  totalBytes: 8000,
  assets: Array.from({ length: 8 }, (_, i) => ({
    id: `piano-z${i}`,
    path: `piano/z${i}.ogg`,
    bytes: 1000,
    format: "ogg" as const,
    mime: "audio/ogg",
    family: "piano",
    rootMidi: 48 + i * 3,
    minMidi: 48 + i * 3,
    maxMidi: 48 + i * 3 + 2,
    sampleRate: 48000,
    loop: false,
  })),
});

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeEvent(
  eventId: string,
  instrument: InstrumentKind,
  midiPitch: number,
  velocity: number,
  endVelocity = velocity,
  durationSec = 0.5
): TimedEvent {
  return {
    eventId,
    measureId: "m-1",
    partId: instrument === "vocal" ? "soprano" : instrument,
    staffId: `${instrument}-staff`,
    voiceSlot: 1,
    instrument,
    midiPitch,
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 1 },
    startSec: 0,
    durationSec,
    timingOffsetUs: 0,
    velocity,
    endVelocity,
  };
}

function makeNoteCmd(overrides: Partial<ScheduledNoteCommand> = {}): ScheduledNoteCommand {
  return {
    voiceId: "v-1",
    eventId: "ev-1",
    partId: "soprano",
    staffId: "soprano-staff",
    voiceSlot: 1,
    instrument: "vocal",
    midiPitch: 69,
    pianoRootMidi: 60,
    pianoPlaybackRate: 1,
    vocalRootMidi: 60,
    vocalPlaybackRate: 1,
    velocity: 34,
    endVelocity: 114,
    audioStartSec: 1.0,
    durationSec: 2.0,
    ...overrides,
  };
}

interface ParamCall {
  readonly op: "set" | "linearRamp" | "cancel";
  readonly value?: number;
  readonly time: number;
}

interface RecordedNode {
  readonly kind: "source" | "filter" | "gain" | "osc";
  readonly connectedTo: unknown[];
  readonly disconnected: { count: number };
  readonly params: Record<string, ParamCall[]>;
  readonly node: Record<string, unknown>;
  readonly starts: number[];
  readonly stops: number[];
}

function makeFakeAudioParam() {
  const calls: ParamCall[] = [];
  const param = {
    value: 0,
    setValueAtTime(v: number, t: number) {
      param.value = v;
      calls.push({ op: "set", value: v, time: t });
    },
    linearRampToValueAtTime(v: number, t: number) {
      param.value = v;
      calls.push({ op: "linearRamp", value: v, time: t });
    },
    cancelScheduledValues(t: number) {
      calls.push({ op: "cancel", time: t });
    },
  };
  return { param, calls };
}

function createFakeAudioContext(opts?: {
  state?: AudioContextState;
  durationSec?: number;
  sampleRate?: number;
  legacyDecode?: boolean;
  doubleCallbackDecode?: boolean;
  decodeFailPaths?: Set<string>;
  throwOnSecondStop?: boolean;
}) {
  const allocOrder: string[] = [];
  const nodes: RecordedNode[] = [];
  const decodedBuffersSeen: ArrayBuffer[] = [];
  const durationSec = opts?.durationSec ?? 3.0;
  const sampleRate = opts?.sampleRate ?? 48000;

  const makeNodeBase = (kind: RecordedNode["kind"], params: Record<string, ParamCall[]>, node: Record<string, unknown>) => {
    const rec: RecordedNode = {
      kind,
      connectedTo: [],
      disconnected: { count: 0 },
      params,
      node,
      starts: [],
      stops: [],
    };
    node.connect = (dest: unknown) => {
      rec.connectedTo.push(dest);
    };
    node.disconnect = () => {
      rec.disconnected.count += 1;
    };
    allocOrder.push(kind);
    nodes.push(rec);
    return rec;
  };

  const makeAudioBuffer = (sr = sampleRate, dur = durationSec): AudioBuffer =>
    ({
      sampleRate: sr,
      duration: dur,
      length: Math.max(1, Math.round(sr * dur)),
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(Math.max(1, Math.round(sr * dur))),
    }) as unknown as AudioBuffer;

  const ctx = {
    state: opts?.state ?? ("running" as AudioContextState),
    currentTime: 0.5,
    sampleRate,
    createBufferSource() {
      const rate = makeFakeAudioParam();
      const detune = makeFakeAudioParam();
      let stopCount = 0;
      const node: Record<string, unknown> = {
        buffer: null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: rate.param,
        detune: detune.param,
        onended: null,
      };
      const rec = makeNodeBase("source", { playbackRate: rate.calls, detune: detune.calls }, node);
      node.start = (t: number) => {
        rec.starts.push(t);
      };
      node.stop = (t: number) => {
        stopCount += 1;
        if (opts?.throwOnSecondStop && stopCount > 1) {
          throw new Error("InvalidStateError: cannot call stop more than once");
        }
        rec.stops.push(t);
      };
      return node as unknown as AudioBufferSourceNode;
    },
    createBiquadFilter() {
      const frequency = makeFakeAudioParam();
      const q = makeFakeAudioParam();
      const node: Record<string, unknown> = {
        type: "lowpass",
        frequency: frequency.param,
        Q: q.param,
      };
      makeNodeBase("filter", { frequency: frequency.calls, Q: q.calls }, node);
      return node as unknown as BiquadFilterNode;
    },
    createGain() {
      const gain = makeFakeAudioParam();
      const node: Record<string, unknown> = { gain: gain.param };
      makeNodeBase("gain", { gain: gain.calls }, node);
      return node as unknown as GainNode;
    },
    createOscillator() {
      const frequency = makeFakeAudioParam();
      const node: Record<string, unknown> = { type: "sine", frequency: frequency.param };
      const rec = makeNodeBase("osc", { frequency: frequency.calls }, node);
      node.start = (t: number) => {
        rec.starts.push(t);
      };
      node.stop = (t: number) => {
        rec.stops.push(t);
      };
      return node as unknown as OscillatorNode;
    },
    decodeAudioData(
      buf: ArrayBuffer,
      onSuccess?: (decoded: AudioBuffer) => void,
      onError?: (err: Error) => void
    ): Promise<AudioBuffer> {
      decodedBuffersSeen.push(buf);
      const marker = new Uint8Array(buf)[0];
      const shouldFail = marker === 0xee;
      const decoded = makeAudioBuffer();
      if (opts?.legacyDecode) {
        if (shouldFail) {
          onError?.(new Error("decode-failed"));
          if (opts.doubleCallbackDecode) onSuccess?.(decoded);
        } else {
          onSuccess?.(decoded);
          if (opts.doubleCallbackDecode) onError?.(new Error("ignored-second"));
        }
        return new Promise<AudioBuffer>(() => {});
      }
      if (shouldFail) return Promise.reject(new Error("decode-failed"));
      return Promise.resolve(decoded);
    },
  };

  return {
    ctx: ctx as unknown as AudioContext,
    allocOrder,
    nodes,
    decodedBuffersSeen,
    makeAudioBuffer,
  };
}

function createFakeMixBus(opts?: { hasPartBus?: boolean }) {
  const hasPartBus = opts?.hasPartBus ?? true;
  const vocalInput = { id: "vocalInput" } as unknown as GainNode;
  const pianoInput = { id: "pianoInput" } as unknown as GainNode;
  const masterNode = { id: "masterNode" } as unknown as AudioNode;
  const dispose = vi.fn();
  return {
    bus: {
      getPartInputs: vi.fn(() => (hasPartBus ? { vocalInput, pianoInput } : null)),
      getMasterNode: vi.fn(() => masterNode),
      dispose,
    } as unknown as WebAudioPartMixBusAdapter,
    vocalInput,
    pianoInput,
    masterNode,
    dispose,
  };
}

function createFakeFallbackVoice() {
  const scheduled: ScheduledNoteCommand[] = [];
  return {
    voice: {
      scheduleNote: vi.fn((cmd: ScheduledNoteCommand) => scheduled.push(cmd)),
      cancelVoicesFrom: vi.fn(),
      fadeOutVoice: vi.fn(),
      stopAll: vi.fn(),
    } as VoiceRendererPort,
    scheduled,
  };
}

function createFakeSession(ctx: AudioContext | null) {
  const getAudioContext = vi.fn(() => ctx);
  const close = vi.fn(async () => {});
  return {
    session: { getAudioContext, close } as unknown as WebAudioSessionAdapter,
    getAudioContext,
    close,
  };
}

function createFakeLoader(manifest: SoundbankManifest = parseSoundbankManifest(FX_MULTIZONE_RAW)) {
  const assetBuffers = new Map<string, ArrayBuffer>();
  const loadManifest = vi.fn<SoundbankLoaderPort["loadManifest"]>(
    async (manifestPath: string, options?: SoundbankLoadOptions): Promise<SoundbankManifestLoadResult> => {
      options?.onProgress?.({
        engineId: "cc0-acoustic",
        phase: "manifest",
        assetPath: manifestPath,
        loadedBytes: 100,
        totalBytes: 100,
        fraction: 1,
        fromCache: false,
      });
      return { ok: true, manifest, url: `https://example.org/${manifestPath}`, fromCache: false };
    }
  );
  const loadAsset = vi.fn<SoundbankLoaderPort["loadAsset"]>(
    async (assetPath: string, options?: SoundbankLoadOptions): Promise<SoundbankAssetLoadResult> => {
      const buf = new Uint8Array([1, 2, 3, 4]).buffer;
      assetBuffers.set(assetPath, buf);
      options?.onProgress?.({
        engineId: "cc0-acoustic",
        phase: "asset",
        assetPath,
        loadedBytes: options.expectedBytes ?? 4,
        totalBytes: options.expectedBytes ?? 4,
        fraction: 1,
        fromCache: false,
      });
      return { ok: true, buffer: buf, url: `https://example.org/${assetPath}`, bytes: buf.byteLength, fromCache: false };
    }
  );
  const dispose = vi.fn();
  return {
    loader: { loadManifest, loadAsset, dispose } as SoundbankLoaderPort,
    loadManifest,
    loadAsset,
    dispose,
    assetBuffers,
  };
}

describe("AC-4: two-stage activation & strict manifest validation", () => {
  it("T4.1-T4.4 uses default/custom manifest path, Stage-1-only on empty events, selective prefetch & cache reuse", async () => {
    const fakeCtx = createFakeAudioContext();
    const session = createFakeSession(fakeCtx.ctx);
    const mix = createFakeMixBus();
    const fallback = createFakeFallbackVoice();
    const loader = createFakeLoader();

    const engine = new Cc0AcousticEngine({
      soundbankLoader: loader.loader,
      audioSession: session.session,
      mixBus: mix.bus,
      fallbackVoice: fallback.voice,
    });
    expect(DEFAULT_CC0_MANIFEST_PATH).toBe("cc0/manifest.json");
    expect(loader.loadManifest).toHaveBeenCalledTimes(0);
    expect(session.getAudioContext).toHaveBeenCalledTimes(0);

    // T4.2: empty events -> Stage 1 only, 0 asset fetches, 0 AudioContext lookups.
    const rEmpty = await engine.activate({ signal: new AbortController().signal, events: [] });
    expect(rEmpty).toEqual({ ok: true });
    expect(loader.loadManifest).toHaveBeenCalledWith("cc0/manifest.json", expect.objectContaining({ bypassCache: true }));
    expect(loader.loadAsset).toHaveBeenCalledTimes(0);
    expect(session.getAudioContext).toHaveBeenCalledTimes(0);

    // T4.3: selective prefetch skips unused zones & missing brass.
    const events = [
      makeEvent("ev-piano-sub", "piano", 21, 70),
      makeEvent("ev-piano-top", "piano", 108, 105),
      makeEvent("ev-sop-pp", "vocal", 69, 34),
      makeEvent("ev-brass", "brass", 60, 80),
    ];
    const rScore = await engine.activate({ signal: new AbortController().signal, events });
    expect(rScore).toEqual({ ok: true });
    expect(loader.loadAsset.mock.calls.map((c) => c[0])).toEqual([
      "piano/c4-mf.ogg",
      "piano/c4-ff.ogg",
      "choir/a4-ah.ogg",
    ]);
    for (const [, opts] of loader.loadAsset.mock.calls) {
      expect(opts?.bypassCache).not.toBe(true);
    }

    // T4.4: re-activate with cached zones -> 0 fetches, 0 extra AudioContext lookups.
    loader.loadAsset.mockClear();
    session.getAudioContext.mockClear();
    const rAgain = await engine.activate({ signal: new AbortController().signal, events });
    expect(rAgain).toEqual({ ok: true });
    expect(loader.loadAsset).toHaveBeenCalledTimes(0);
    expect(session.getAudioContext).toHaveBeenCalledTimes(0);

    // Custom manifestPath & M4.1 wrong engineId -> invalid-manifest.
    const badLoader = createFakeLoader(parseSoundbankManifest(FX_WRONG_ENGINE_RAW));
    const badEngine = new Cc0AcousticEngine({
      soundbankLoader: badLoader.loader,
      audioSession: session.session,
      mixBus: mix.bus,
      fallbackVoice: fallback.voice,
      manifestPath: "custom/pack.json",
    });
    const rBad = await badEngine.activate({ signal: new AbortController().signal, events: [] });
    expect(badLoader.loadManifest).toHaveBeenCalledWith("custom/pack.json", expect.any(Object));
    expect(rBad.ok).toBe(false);
    if (!rBad.ok) expect(rBad.reason).toBe("invalid-manifest");
  });
});

describe("AC-5: cache reuse, bounded concurrency, monotonic progress, slice(0) & abort", () => {
  it("T5.1-T5.3 reuses cache after deactivate, caps concurrency <= 4, and emits monotonic progress", async () => {
    let inFlight = 0;
    let peakInFlight = 0;
    const progressEvents: SoundbankProgressEvent[] = [];
    const fakeCtx = createFakeAudioContext();
    const session = createFakeSession(fakeCtx.ctx);
    const mix = createFakeMixBus();
    const fallback = createFakeFallbackVoice();

    const loadManifest = vi.fn<SoundbankLoaderPort["loadManifest"]>(async (p, opts) => {
      opts?.onProgress?.({ phase: "manifest", assetPath: p, loadedBytes: 50, totalBytes: 100, fraction: 0.5, fromCache: false });
      return { ok: true, manifest: FX_EIGHT_ZONES_MANIFEST, url: `https://example.org/${p}`, fromCache: false };
    });
    const loadAsset = vi.fn<SoundbankLoaderPort["loadAsset"]>(async (p, opts) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 8));
      opts?.onProgress?.({ phase: "asset", assetPath: p, loadedBytes: 500, totalBytes: 1000, fraction: 0.5, fromCache: false });
      await new Promise((r) => setTimeout(r, 5));
      opts?.onProgress?.({ phase: "asset", assetPath: p, loadedBytes: 1000, totalBytes: 1000, fraction: 1, fromCache: false });
      inFlight -= 1;
      return { ok: true, buffer: new Uint8Array([1, 2]).buffer, url: `https://example.org/${p}`, bytes: 2, fromCache: false };
    });

    const engine = new Cc0AcousticEngine({
      soundbankLoader: { loadManifest, loadAsset, dispose: vi.fn() },
      audioSession: session.session,
      mixBus: mix.bus,
      fallbackVoice: fallback.voice,
    });
    const events = Array.from({ length: 8 }, (_, i) => makeEvent(`ev-${i}`, "piano", 48 + i * 3, 80));
    const res = await engine.activate({
      signal: new AbortController().signal,
      events,
      onProgress: (e) => progressEvents.push(e),
    });
    expect(res).toEqual({ ok: true });
    expect(peakInFlight).toBeLessThanOrEqual(4);
    expect(progressEvents.length).toBeGreaterThan(0);
    let prev = 0;
    for (const ev of progressEvents) {
      expect(ev.engineId).toBe("cc0-acoustic");
      expect(ev.fraction).not.toBeNull();
      expect(ev.fraction!).toBeGreaterThanOrEqual(prev);
      expect(ev.fraction!).toBeLessThanOrEqual(1);
      prev = ev.fraction!;
    }
    expect(prev).toBe(1);

    // T5.1: deactivate + re-activate -> 0 manifest, 0 asset fetches.
    engine.deactivate(0.01);
    loadManifest.mockClear();
    loadAsset.mockClear();
    expect(await engine.activate({ signal: new AbortController().signal, events })).toEqual({ ok: true });
    expect(loadManifest).toHaveBeenCalledTimes(0);
    expect(loadAsset).toHaveBeenCalledTimes(0);
  });

  it("advances monotonic progress per completed zone when stream Content-Length is unknown", async () => {
    const progressEvents: SoundbankProgressEvent[] = [];
    const fakeCtx = createFakeAudioContext();
    const loadAsset = vi.fn<SoundbankLoaderPort["loadAsset"]>(async (p, opts) => {
      opts?.onProgress?.({ phase: "asset", assetPath: p, loadedBytes: 500, totalBytes: null, fraction: null, fromCache: false });
      return { ok: true, buffer: new Uint8Array([1, 2]).buffer, url: `https://example.org/${p}`, bytes: 2, fromCache: false };
    });
    const engine = new Cc0AcousticEngine({
      soundbankLoader: {
        loadManifest: async (p) => ({ ok: true, manifest: FX_EIGHT_ZONES_MANIFEST, url: p, fromCache: false }),
        loadAsset,
        dispose: vi.fn(),
      },
      audioSession: createFakeSession(fakeCtx.ctx).session,
      mixBus: createFakeMixBus().bus,
      fallbackVoice: createFakeFallbackVoice().voice,
      maxConcurrentLoads: 1,
    });
    const events = [makeEvent("ev-0", "piano", 48, 80), makeEvent("ev-1", "piano", 51, 80)];
    const res = await engine.activate({
      signal: new AbortController().signal,
      events,
      onProgress: (ev) => progressEvents.push(ev),
    });
    expect(res).toEqual({ ok: true });
    const fractions = progressEvents.map((e) => e.fraction!);
    expect(fractions.some((f) => f > 0 && f < 1)).toBe(true);
    expect(fractions[fractions.length - 1]).toBe(1);
    for (let i = 1; i < fractions.length; i += 1) {
      expect(fractions[i]!).toBeGreaterThanOrEqual(fractions[i - 1]!);
    }
  });

  it("T5.4 clones buffer with slice(0) and supports legacy callback decodeAudioData", async () => {
    const legacyCtx = createFakeAudioContext({ legacyDecode: true, doubleCallbackDecode: true });
    const session = createFakeSession(legacyCtx.ctx);
    const loader = createFakeLoader();
    const engine = new Cc0AcousticEngine({
      soundbankLoader: loader.loader,
      audioSession: session.session,
      mixBus: createFakeMixBus().bus,
      fallbackVoice: createFakeFallbackVoice().voice,
    });
    const res = await engine.activate({
      signal: new AbortController().signal,
      events: [makeEvent("ev-p", "piano", 60, 70)],
    });
    expect(res).toEqual({ ok: true });
    const originalBuf = loader.assetBuffers.get("piano/c4-mf.ogg")!;
    expect(legacyCtx.decodedBuffersSeen).toHaveLength(1);
    expect(legacyCtx.decodedBuffersSeen[0]).not.toBe(originalBuf);
  });

  it("T5.5 deduplicates concurrent zone decodes with ref-counted abort", async () => {
    const deferred = createDeferred<SoundbankAssetLoadResult>();
    let capturedSignal: AbortSignal | undefined;
    const loadAsset = vi.fn<SoundbankLoaderPort["loadAsset"]>(async (_p, opts) => {
      capturedSignal = opts?.signal;
      return deferred.promise;
    });
    const fakeCtx = createFakeAudioContext();
    const engine = new Cc0AcousticEngine({
      soundbankLoader: {
        loadManifest: async (p) => ({
          ok: true,
          manifest: parseSoundbankManifest(FX_MULTIZONE_RAW),
          url: p,
          fromCache: false,
        }),
        loadAsset,
        dispose: vi.fn(),
      },
      audioSession: createFakeSession(fakeCtx.ctx).session,
      mixBus: createFakeMixBus().bus,
      fallbackVoice: createFakeFallbackVoice().voice,
    });
    const ev = [makeEvent("ev-p", "piano", 60, 70)];
    const ac1 = new AbortController();
    const ac2 = new AbortController();
    const p1 = engine.activate({ signal: ac1.signal, events: ev });
    const p2 = engine.activate({ signal: ac2.signal, events: ev });
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(loadAsset).toHaveBeenCalledTimes(1);

    // Aborting first caller keeps shared fetch alive.
    ac1.abort();
    const r1 = await p1;
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.reason).toBe("cancelled");
    expect(capturedSignal?.aborted).toBe(false);

    // Aborting second caller cancels shared underlying fetch.
    ac2.abort();
    const r2 = await p2;
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.reason).toBe("cancelled");
    expect(capturedSignal?.aborted).toBe(true);
    deferred.resolve({ ok: false, reason: "aborted", detail: "cancelled" });
  });
});

describe("AC-6: HTTP 503, offline, timeout, closed context & partial/total zone fallback", () => {
  it("T6.1 falls back to fast-offline through LazySoundEngineRegistry on manifest errors", async () => {
    const reasons = ["http-error", "offline", "timeout", "invalid-manifest"] as const;
    for (const reason of reasons) {
      const registry = new LazySoundEngineRegistry();
      registry.register("cc0-acoustic", async () =>
        new Cc0AcousticEngine({
          soundbankLoader: {
            loadManifest: async () => ({ ok: false, reason, detail: `fail:${reason}`, status: 503 }),
            loadAsset: vi.fn(),
            dispose: vi.fn(),
          },
          audioSession: createFakeSession(createFakeAudioContext().ctx).session,
          mixBus: createFakeMixBus().bus,
          fallbackVoice: createFakeFallbackVoice().voice,
        })
      );
      const res = await registry.activate("cc0-acoustic", []);
      expect(res.ok).toBe(false);
      expect(res.activeEngineId).toBe("fast-offline");
    }
  });

  it("T6.2 survives partial zone decode failure and delegates failed zone to fallback", async () => {
    const fakeCtx = createFakeAudioContext();
    const fallback = createFakeFallbackVoice();
    const engine = new Cc0AcousticEngine({
      soundbankLoader: {
        loadManifest: async (p) => ({
          ok: true,
          manifest: parseSoundbankManifest(FX_MULTIZONE_RAW),
          url: p,
          fromCache: false,
        }),
        loadAsset: async (p) => {
          if (p.includes("choir")) return { ok: true, buffer: new Uint8Array([0xee]).buffer, url: p, bytes: 1, fromCache: false };
          return { ok: true, buffer: new Uint8Array([1, 2]).buffer, url: p, bytes: 2, fromCache: false };
        },
        dispose: vi.fn(),
      },
      audioSession: createFakeSession(fakeCtx.ctx).session,
      mixBus: createFakeMixBus().bus,
      fallbackVoice: fallback.voice,
    });
    const res = await engine.activate({
      signal: new AbortController().signal,
      events: [makeEvent("ev-p", "piano", 60, 70), makeEvent("ev-v", "vocal", 69, 70)],
    });
    expect(res).toEqual({ ok: true });
    engine.scheduleNote(makeNoteCmd({ voiceId: "vp", instrument: "piano", partId: "piano", midiPitch: 60, velocity: 70, endVelocity: 70 }));
    expect(fallback.scheduled).toHaveLength(0);
    engine.scheduleNote(makeNoteCmd({ voiceId: "vv", instrument: "vocal", partId: "soprano", midiPitch: 69, velocity: 70, endVelocity: 70 }));
    expect(fallback.scheduled).toHaveLength(1);
  });

  it("T6.3 triggers registry fallback when 0 required zones decode", async () => {
    const registry = new LazySoundEngineRegistry();
    registry.register("cc0-acoustic", async () =>
      new Cc0AcousticEngine({
        soundbankLoader: {
          loadManifest: async (p) => ({
            ok: true,
            manifest: parseSoundbankManifest(FX_MULTIZONE_RAW),
            url: p,
            fromCache: false,
          }),
          loadAsset: async (p) => ({ ok: true, buffer: new Uint8Array([0xee]).buffer, url: p, bytes: 1, fromCache: false }),
          dispose: vi.fn(),
        },
        audioSession: createFakeSession(createFakeAudioContext().ctx).session,
        mixBus: createFakeMixBus().bus,
        fallbackVoice: createFakeFallbackVoice().voice,
      })
    );
    const res = await registry.activate("cc0-acoustic", [makeEvent("ev-p", "piano", 60, 70)]);
    expect(res.ok).toBe(false);
    expect(res.activeEngineId).toBe("fast-offline");
  });

  it("T6.4 fast-fails BEFORE loadAsset when AudioContext is null or closed", async () => {
    for (const ctx of [null, createFakeAudioContext({ state: "closed" }).ctx]) {
      const loader = createFakeLoader();
      const engine = new Cc0AcousticEngine({
        soundbankLoader: loader.loader,
        audioSession: createFakeSession(ctx).session,
        mixBus: createFakeMixBus().bus,
        fallbackVoice: createFakeFallbackVoice().voice,
      });
      const res = await engine.activate({
        signal: new AbortController().signal,
        events: [makeEvent("ev-p", "piano", 60, 70)],
      });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe("activation-failed");
      expect(loader.loadAsset).toHaveBeenCalledTimes(0);
    }
  });
});

describe("AC-7: DSP graph order, mix bus routing, calibrated hairpins, loops & vibrato", () => {
  it("T7.1-T7.5 enforces signal graph order, mix-bus routing, gain/brightness hairpins, loop bounds & optional vibrato", async () => {
    const fakeCtx = createFakeAudioContext({ durationSec: 3.0, sampleRate: 44100 });
    const mix = createFakeMixBus();
    const engine = new Cc0AcousticEngine({
      soundbankLoader: createFakeLoader().loader,
      audioSession: createFakeSession(fakeCtx.ctx).session,
      mixBus: mix.bus,
      fallbackVoice: createFakeFallbackVoice().voice,
    });
    await engine.activate({
      signal: new AbortController().signal,
      events: [makeEvent("ev-v", "vocal", 69, 34, 114, 2.0), makeEvent("ev-p", "piano", 60, 70, 70, 1.0)],
    });

    // T7.1, T7.3, T7.4: Vocal hairpin with loop at 48000 Hz (0.25s..2.25s).
    engine.scheduleNote(makeNoteCmd({ voiceId: "vh", instrument: "vocal", midiPitch: 69, velocity: 34, endVelocity: 114, durationSec: 2.0 }));
    expect(fakeCtx.allocOrder).toEqual(["source", "filter", "gain"]);
    const [src, flt, gn] = fakeCtx.nodes;
    expect(src!.connectedTo[0]).toBe(flt!.node);
    expect(flt!.connectedTo[0]).toBe(gn!.node);
    expect(gn!.connectedTo[0]).toBe(mix.vocalInput);
    expect(src!.node.loop).toBe(true);
    expect(src!.node.loopStart).toBeCloseTo(0.25, 6);
    expect(src!.node.loopEnd).toBeCloseTo(2.25, 6);
    expect(flt!.node.type).toBe("lowpass");
    const freqCalls = flt!.params.frequency!;
    const setFreq = freqCalls.find((c) => c.op === "set")!.value!;
    const rampFreq = freqCalls.find((c) => c.op === "linearRamp")!.value!;
    expect(rampFreq / setFreq).toBeCloseTo(velocityToBrightnessScale(114) / velocityToBrightnessScale(34), 2);
    const gainRamps = gn!.params.gain!.filter((c) => c.op === "linearRamp").map((c) => c.value!);
    expect(gainRamps[0]).toBeCloseTo(velocityToMusicalGain(34, 0.9), 6);
    expect(gainRamps[1]).toBeCloseTo(velocityToMusicalGain(114, 0.9), 6);

    // Flat velocity -> no redundant filter ramp; piano -> pianoInput.
    fakeCtx.allocOrder.length = 0;
    fakeCtx.nodes.length = 0;
    engine.scheduleNote(makeNoteCmd({ voiceId: "vp", partId: "piano", instrument: "piano", midiPitch: 60, velocity: 70, endVelocity: 70, durationSec: 1.0 }));
    expect(fakeCtx.allocOrder).toEqual(["source", "filter", "gain"]);
    expect(fakeCtx.nodes[2]!.connectedTo[0]).toBe(mix.pianoInput);
    expect(fakeCtx.nodes[1]!.params.frequency!.some((c) => c.op === "linearRamp")).toBe(false);

    // Default choir-aah vibrato produces zero LFO oscillator and preserves Bass vocal formants.
    fakeCtx.allocOrder.length = 0;
    fakeCtx.nodes.length = 0;
    const defaultChoirTimbre: PartTimbrePlan = {
      partId: "soprano",
      presetId: "choir-aah",
      basePresetId: "choir-aah",
      instrument: "vocal",
      midiProgram: 53,
      brightnessPct: 58,
      attackMs: 45,
      releaseMs: 260,
      vibratoDepthCents: 12,
      vibratoRateTenthsHz: 52,
      warmthPct: 62,
      vowelMorphPct: 67,
    };
    engine.scheduleNote(makeNoteCmd({ voiceId: "vv-default", midiPitch: 48, velocity: 80, endVelocity: 80, timbre: defaultChoirTimbre }));
    expect(fakeCtx.allocOrder).toEqual(["source", "filter", "gain"]);
    expect(fakeCtx.nodes[1]!.params.frequency!.find((c) => c.op === "set")!.value!).toBeGreaterThanOrEqual(2400);

    // Explicitly elevated vibrato attaches LFO and ramps lfoGain smoothly from 0 to excess cents.
    fakeCtx.allocOrder.length = 0;
    fakeCtx.nodes.length = 0;
    const elevatedVibratoTimbre: PartTimbrePlan = { ...defaultChoirTimbre, vibratoDepthCents: 30 };
    engine.scheduleNote(makeNoteCmd({ voiceId: "vv-boost", timbre: elevatedVibratoTimbre }));
    expect(fakeCtx.allocOrder).toEqual(["source", "filter", "osc", "gain", "gain"]);
    const lfoGainCalls = fakeCtx.nodes[3]!.params.gain!;
    expect(lfoGainCalls[0]).toEqual({ op: "set", value: 0, time: 1.0 });
    expect(lfoGainCalls[1]!.op).toBe("linearRamp");
    expect(lfoGainCalls[1]!.value).toBeCloseTo(18, 6);
    expect(lfoGainCalls[1]!.time).toBeGreaterThan(1.0);

    // Missing part bus falls back to masterNode; short buffer clamps loopEnd.
    const shortCtx = createFakeAudioContext({ durationSec: 2.0, sampleRate: 48000 });
    const masterMix = createFakeMixBus({ hasPartBus: false });
    const shortEngine = new Cc0AcousticEngine({
      soundbankLoader: createFakeLoader().loader,
      audioSession: createFakeSession(shortCtx.ctx).session,
      mixBus: masterMix.bus,
      fallbackVoice: createFakeFallbackVoice().voice,
    });
    await shortEngine.activate({ signal: new AbortController().signal, events: [makeEvent("ev-v", "vocal", 69, 34)] });
    shortEngine.scheduleNote(makeNoteCmd({ voiceId: "vs" }));
    expect(shortCtx.nodes[0]!.node.loopEnd).toBeCloseTo(2.0, 6);
    expect(shortCtx.nodes[2]!.connectedTo[0]).toBe(masterMix.masterNode);
  });
});

describe("AC-8: sync fallback, background warmup, failure isolation & non-owning teardown", () => {
  it("T8.1-T8.5 warms undecoded zone once, suppresses retry storms, replaces duplicate IDs & preserves shared deps", async () => {
    const fakeCtx = createFakeAudioContext({ throwOnSecondStop: true });
    const session = createFakeSession(fakeCtx.ctx);
    const mix = createFakeMixBus();
    const fallback = createFakeFallbackVoice();
    let organFail = true;
    const loadAsset = vi.fn<SoundbankLoaderPort["loadAsset"]>(async (p) => {
      if (p.includes("organ") && organFail) return { ok: false, reason: "http-error", detail: "503" };
      return { ok: true, buffer: new Uint8Array([1, 2]).buffer, url: p, bytes: 2, fromCache: false };
    });
    const loader = {
      loadManifest: vi.fn<SoundbankLoaderPort["loadManifest"]>(async (p) => ({
        ok: true,
        manifest: parseSoundbankManifest(FX_MULTIZONE_RAW),
        url: p,
        fromCache: false,
      })),
      loadAsset,
      dispose: vi.fn(),
    };

    const engine = new Cc0AcousticEngine({
      soundbankLoader: loader,
      audioSession: session.session,
      mixBus: mix.bus,
      fallbackVoice: fallback.voice,
    });

    // Unloaded -> sync fallback.
    engine.scheduleNote(makeNoteCmd({ voiceId: "pre" }));
    expect(fallback.scheduled).toHaveLength(1);

    await engine.activate({ signal: new AbortController().signal, events: [makeEvent("ev-p", "piano", 60, 70)] });
    loadAsset.mockClear();

    // Missing family -> sync fallback, no fetch.
    engine.scheduleNote(makeNoteCmd({ voiceId: "br", instrument: "brass", midiPitch: 60 }));
    expect(loadAsset).toHaveBeenCalledTimes(0);

    // 3 rapid organ notes -> 1 background fetch; after failure, 4th note does NOT retry.
    const organCmd = makeNoteCmd({ voiceId: "org", instrument: "organ", partId: "organ", midiPitch: 48, velocity: 72, endVelocity: 72 });
    engine.scheduleNote(organCmd);
    engine.scheduleNote(organCmd);
    engine.scheduleNote(organCmd);
    expect(loadAsset).toHaveBeenCalledTimes(1);
    await new Promise((r) => setTimeout(r, 10));
    engine.scheduleNote(organCmd);
    expect(loadAsset).toHaveBeenCalledTimes(1);

    // Re-activate clears failedZones so organ can retry.
    organFail = false;
    engine.deactivate(0.01);
    await engine.activate({ signal: new AbortController().signal, events: [makeEvent("ev-p", "piano", 60, 70)] });
    engine.scheduleNote(organCmd);
    expect(loadAsset).toHaveBeenCalledTimes(2);

    // Duplicate voiceId replaces prior voice cleanly; idempotent stopAll -> deactivate -> dispose.
    engine.scheduleNote(makeNoteCmd({ voiceId: "dup", instrument: "piano", partId: "piano", midiPitch: 60, velocity: 70, endVelocity: 70 }));
    const firstSource = fakeCtx.nodes[0]!;
    engine.scheduleNote(makeNoteCmd({ voiceId: "dup", instrument: "piano", partId: "piano", midiPitch: 60, velocity: 70, endVelocity: 70 }));
    expect(firstSource.disconnected.count).toBeGreaterThanOrEqual(1);
    expect(engine.activeVoiceCount()).toBe(1);

    engine.cancelVoicesFrom(0);
    engine.fadeOutVoice("missing", 1, 0.01);
    engine.stopAll(0.01);
    engine.deactivate(0.01);
    engine.dispose();
    expect(fallback.voice.cancelVoicesFrom).toHaveBeenCalled();
    expect(fallback.voice.fadeOutVoice).toHaveBeenCalled();
    expect(fallback.voice.stopAll).toHaveBeenCalled();

    // Non-owning dispose never disposes shared collaborators.
    expect(loader.dispose).toHaveBeenCalledTimes(0);
    expect(session.close).toHaveBeenCalledTimes(0);
    expect(mix.dispose).toHaveBeenCalledTimes(0);
  });
});
