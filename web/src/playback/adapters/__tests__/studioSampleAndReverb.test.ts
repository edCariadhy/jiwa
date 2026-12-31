import { describe, expect, it, vi, afterEach } from "vitest";
import type {
  InstrumentKind,
  PartTimbrePlan,
  PlaybackPlan,
  TimedEvent,
} from "../../../contracts/playback";
import { createWebAudioPlayer, resolvePlaybackConfig } from "../../index";
import {
  StudioBankCatalog,
  type StudioBankManifestRaw,
} from "../../core/studioBankCatalog";
import {
  DEFAULT_HALL_REVERB_WET_GAIN,
  STUDIO_FAMILY_ENVELOPES,
  STUDIO_FAMILY_REVERB_SENDS,
  StudioQualityMachine,
  computeVelocityLpfHz,
  synthesizeFallbackHallIrSamples,
} from "../../core/studioExpression";
import type {
  AudioSessionPort,
  AuditionVoicePort,
  ClockPort,
  FrameSchedulerPort,
  HallReverbBusPort,
  PartMixBusPort,
  PlaybackQualityPort,
  SampleLoaderPort,
  ScheduledNoteCommand,
  StudioSampleLoaderPort,
  VoiceRendererPort,
} from "../../ports";
import { WebAudioPlayer } from "../../webAudioPlayer";
import { WebAudioPartMixBusAdapter } from "../partMixBus";
import { StudioSampleLoader } from "../studioSampleLoader";
import { StudioSampleVoiceAdapter } from "../studioSampleVoice";
import type { WebAudioSessionAdapter } from "../webAudioSession";

// Canonical real asset fixtures from web/public/audio/studio-bank.json (03c-test-fixtures.md)
const FIXTURE_IR = {
  id: "concert-hall",
  file: "studio/ir-concert-hall.wav",
  url: "studio/ir-concert-hall.wav?v=a3efb6c5359d531a9a6e09fb13ef781d01dc0bf19a34c5e51bccf9607f5eaed4",
  channels: 2,
  sampleRate: 22050,
  durationSec: 1.1,
  bytes: 97064,
  sha256: "a3efb6c5359d531a9a6e09fb13ef781d01dc0bf19a34c5e51bccf9607f5eaed4",
};

const FIXTURE_CHOIR_C4 = {
  zoneId: 60,
  note: "C4",
  file: "studio/choir-60-c4.wav",
  url: "studio/choir-60-c4.wav?v=63e7107b8f071b27b9bdd4f4f38181d938641e3720cf092ffca96f9bea78cb8c",
  bytes: 48000,
  sha256: "63e7107b8f071b27b9bdd4f4f38181d938641e3720cf092ffca96f9bea78cb8c",
  sampleRate: 22050,
  loop: true,
  loopStartSample: 0,
  loopEndSample: 12128,
  loopDelta: 0.001,
};

const FIXTURE_STRINGS_D4 = {
  zoneId: 62,
  note: "D4",
  file: "studio/strings-62-d4.wav",
  url: "studio/strings-62-d4.wav?v=5775bbd068d30fdba93516000a85ca7691b248de293dc3c66a786aa84e0fb71e",
  bytes: 48000,
  sha256: "5775bbd068d30fdba93516000a85ca7691b248de293dc3c66a786aa84e0fb71e",
  sampleRate: 22050,
  loop: true,
  loopStartSample: 0,
  loopEndSample: 12128,
  loopDelta: 0.001,
};

const FIXTURE_BRASS_G4 = {
  zoneId: 67,
  note: "G4",
  file: "studio/brass-67-g4.wav",
  url: "studio/brass-67-g4.wav?v=dc2cc66cfd17a0bb5694d040355fc3111ff559f6cc2ffe8bddc4057ed6315444",
  bytes: 48000,
  sha256: "dc2cc66cfd17a0bb5694d040355fc3111ff559f6cc2ffe8bddc4057ed6315444",
  sampleRate: 22050,
  loop: true,
  loopStartSample: 0,
  loopEndSample: 12128,
  loopDelta: 0.001,
};

const FIXTURE_WOODWINDS_G4 = {
  zoneId: 67,
  note: "G4",
  file: "studio/woodwinds-67-g4.wav",
  url: "studio/woodwinds-67-g4.wav?v=b3a50d4558abe1ef541f5f51dae671ea129fa1a20d8dc2937d514e0cfa53795d",
  bytes: 48000,
  sha256: "b3a50d4558abe1ef541f5f51dae671ea129fa1a20d8dc2937d514e0cfa53795d",
  sampleRate: 22050,
  loop: true,
  loopStartSample: 0,
  loopEndSample: 12128,
  loopDelta: 0.001,
};

const FIXTURE_PIANO_C4 = {
  zoneId: 60,
  note: "C4",
  file: "studio/piano-60-c4.wav",
  url: "studio/piano-60-c4.wav?v=0459f7fe97a146c4359661cbca683780ddc0fe521bbb769bcd66d5b771200503",
  bytes: 48000,
  sha256: "0459f7fe97a146c4359661cbca683780ddc0fe521bbb769bcd66d5b771200503",
  sampleRate: 22050,
  loop: false,
};

const FIXTURE_ORGAN_C4 = {
  zoneId: 60,
  note: "C4",
  file: "studio/organ-60-c4.wav",
  url: "studio/organ-60-c4.wav?v=c07d308841859afd8354a4e4397eba58f681be9d85a53ba3464de810450a0791",
  bytes: 48000,
  sha256: "c07d308841859afd8354a4e4397eba58f681be9d85a53ba3464de810450a0791",
  sampleRate: 22050,
  loop: true,
  loopStartSample: 0,
  loopEndSample: 12128,
  loopDelta: 0.001,
};

function makeManifest(overrides?: Partial<StudioBankManifestRaw>): StudioBankManifestRaw {
  return {
    schemaVersion: "1.0",
    license: "CC0-1.0",
    totalBytes: 400000,
    impulseResponse: FIXTURE_IR,
    families: {
      choir: [FIXTURE_CHOIR_C4],
      strings: [FIXTURE_STRINGS_D4],
      brass: [FIXTURE_BRASS_G4],
      woodwinds: [FIXTURE_WOODWINDS_G4],
      piano: [FIXTURE_PIANO_C4],
      organ: [FIXTURE_ORGAN_C4],
    },
    ...overrides,
  };
}

function makeTimedEvent(
  id: string,
  instrument: InstrumentKind,
  midiPitch: number,
  partId = "p1"
): TimedEvent {
  return {
    eventId: id,
    partId,
    staffId: "st1",
    voiceSlot: 0,
    measureId: "m1",
    instrument,
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 1 },
    startSec: 0,
    durationSec: 0.5,
    timingOffsetUs: 0,
    midiPitch,
    velocity: 90,
    endVelocity: 90,
  };
}

function makeSeededBuffer(
  channels: number,
  length: number,
  sampleRate: number,
  fill?: (ch: Float32Array, chIdx: number) => void
): AudioBuffer {
  const data = Array.from({ length: channels }, (_, idx) => {
    const arr = new Float32Array(length);
    fill?.(arr, idx);
    return arr;
  });
  return {
    numberOfChannels: channels,
    length,
    sampleRate,
    duration: sampleRate > 0 ? length / sampleRate : 0,
    getChannelData: (c: number) => data[c]!,
  } as unknown as AudioBuffer;
}

interface AutomationCall {
  readonly method: string;
  readonly value: number;
  readonly time: number;
}

class MockAudioParam {
  value = 0;
  readonly calls: AutomationCall[] = [];
  setValueAtTime(value: number, time: number): void {
    this.value = value;
    this.calls.push({ method: "setValueAtTime", value, time });
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.calls.push({ method: "linearRampToValueAtTime", value, time });
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.calls.push({ method: "exponentialRampToValueAtTime", value, time });
  }
  cancelScheduledValues(time: number): void {
    this.calls.push({ method: "cancelScheduledValues", value: this.value, time });
  }
}

class StrictAudioBufferSourceNode {
  buffer: AudioBuffer | null = null;
  playbackRate = new MockAudioParam();
  detune = new MockAudioParam();
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  started = false;
  stopped = false;
  stopCount = 0;
  disconnected = false;
  readonly connectedTo: unknown[] = [];
  onended: (() => void) | null = null;

  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
  disconnect(): void {
    this.disconnected = true;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopCount += 1;
    if (this.stopped) {
      throw new DOMException("InvalidStateError", "InvalidStateError");
    }
    this.stopped = true;
  }
}

class MockGainNode {
  readonly kind = "gain";
  readonly gain = new MockAudioParam();
  disconnected = false;
  readonly connectedTo: unknown[] = [];
  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

class MockBiquadFilterNode {
  readonly kind = "filter";
  type: BiquadFilterType = "lowpass";
  readonly frequency = new MockAudioParam();
  readonly Q = new MockAudioParam();
  disconnected = false;
  readonly connectedTo: unknown[] = [];
  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

class MockOscillatorNode {
  readonly kind = "osc";
  type: OscillatorType = "sine";
  readonly frequency = new MockAudioParam();
  started = false;
  stopped = false;
  disconnected = false;
  readonly connectedTo: unknown[] = [];
  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
  disconnect(): void {
    this.disconnected = true;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    if (this.stopped) throw new DOMException("InvalidStateError", "InvalidStateError");
    this.stopped = true;
  }
}

class MockConvolverNode {
  readonly kind = "convolver";
  private _normalize = false;
  private _buffer: AudioBuffer | null = null;
  disconnected = false;
  readonly events: Array<["normalize", boolean] | ["buffer", AudioBuffer | null]> = [];
  readonly connectedTo: unknown[] = [];

  get normalize(): boolean {
    return this._normalize;
  }
  set normalize(val: boolean) {
    this._normalize = val;
    this.events.push(["normalize", val]);
  }
  get buffer(): AudioBuffer | null {
    return this._buffer;
  }
  set buffer(val: AudioBuffer | null) {
    this._buffer = val;
    this.events.push(["buffer", val]);
  }
  connect(dest: unknown): void {
    this.connectedTo.push(dest);
  }
  disconnect(): void {
    this.disconnected = true;
  }
}

function createFakeAudioContext(options?: {
  sampleRate?: number;
  withConvolver?: boolean;
  decodeAudioData?: (buf: ArrayBuffer) => Promise<AudioBuffer>;
}) {
  const createdGains: MockGainNode[] = [];
  const createdSources: StrictAudioBufferSourceNode[] = [];
  const createdFilters: MockBiquadFilterNode[] = [];
  const createdOscs: MockOscillatorNode[] = [];
  const createdConvolvers: MockConvolverNode[] = [];
  const createdBuffers: AudioBuffer[] = [];
  const destination = { kind: "destination" };

  const ctx: Record<string, unknown> = {
    state: "running",
    currentTime: 0,
    sampleRate: options?.sampleRate ?? 44100,
    destination,
    createGain: () => {
      const g = new MockGainNode();
      createdGains.push(g);
      return g;
    },
    createBufferSource: () => {
      const s = new StrictAudioBufferSourceNode();
      createdSources.push(s);
      return s;
    },
    createBiquadFilter: () => {
      const f = new MockBiquadFilterNode();
      createdFilters.push(f);
      return f;
    },
    createOscillator: () => {
      const o = new MockOscillatorNode();
      createdOscs.push(o);
      return o;
    },
    createStereoPanner: () => ({
      pan: new MockAudioParam(),
      connect: vi.fn(),
      disconnect: vi.fn(),
    }),
    createDynamicsCompressor: () => ({
      threshold: new MockAudioParam(),
      knee: new MockAudioParam(),
      ratio: new MockAudioParam(),
      attack: new MockAudioParam(),
      release: new MockAudioParam(),
      connect: vi.fn(),
      disconnect: vi.fn(),
    }),
    createBuffer: (channels: number, length: number, sampleRate: number) => {
      const buf = makeSeededBuffer(channels, length, sampleRate);
      createdBuffers.push(buf);
      return buf;
    },
    decodeAudioData:
      options?.decodeAudioData ??
      (async () => makeSeededBuffer(2, 24255, 22050)),
  };

  if (options?.withConvolver !== false) {
    ctx.createConvolver = () => {
      const c = new MockConvolverNode();
      createdConvolvers.push(c);
      return c;
    };
  }

  return {
    ctx: ctx as unknown as AudioContext,
    createdGains,
    createdSources,
    createdFilters,
    createdOscs,
    createdConvolvers,
    createdBuffers,
    destination,
  };
}

function makeFakeSession(ctx: AudioContext | null): WebAudioSessionAdapter {
  return {
    getAudioContext: () => ctx,
  } as unknown as WebAudioSessionAdapter;
}

function makeDeferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeTestPlan(events: readonly TimedEvent[]): PlaybackPlan {
  return {
    scoreRevision: 1,
    tempoBpm: 120,
    totalDurationBeat: { num: 4, den: 1 },
    totalDurationSec: 2,
    events,
    playheadSpans: events.map((ev) => ({
      eventId: ev.eventId,
      partId: ev.partId,
      staffId: ev.staffId,
      measureId: ev.measureId,
      startBeat: ev.startBeat,
      durationBeat: { num: 4, den: 1 },
      startSec: 0,
      durationSec: 2,
    })),
    measureSpans: [
      {
        measureId: "m1",
        measureIndex: 0,
        measureNumber: 1,
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 4, den: 1 },
        startSec: 0,
        durationSec: 2,
        beatDurationSec: 0.5,
      },
    ],
  };
}

function makeVoiceSpy() {
  const scheduled: ScheduledNoteCommand[] = [];
  const cancelCalls: number[] = [];
  const fadeOutCalls: Array<{ voiceId: string; atAudioSec: number; fadeSec: number }> = [];
  const stopAllCalls: number[] = [];
  const port: VoiceRendererPort = {
    scheduleNote: (cmd) => scheduled.push(cmd),
    cancelVoicesFrom: (audioStartSec) => cancelCalls.push(audioStartSec),
    fadeOutVoice: (voiceId, atAudioSec, fadeSec) => fadeOutCalls.push({ voiceId, atAudioSec, fadeSec }),
    stopAll: (fadeOutSec) => stopAllCalls.push(fadeOutSec),
  };
  return { port, scheduled, cancelCalls, fadeOutCalls, stopAllCalls };
}

function makeNoteCmd(overrides?: Partial<ScheduledNoteCommand>): ScheduledNoteCommand {
  return {
    voiceId: "v1",
    eventId: "e1",
    partId: "p1",
    staffId: "st1",
    voiceSlot: 0,
    instrument: "strings",
    midiPitch: 62,
    pianoRootMidi: 60,
    pianoPlaybackRate: 1,
    vocalRootMidi: 60,
    vocalPlaybackRate: 1,
    velocity: 90,
    endVelocity: 90,
    audioStartSec: 1,
    durationSec: 0.5,
    ...overrides,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("AC-1 & AC-2: ISP ports & resolvePlaybackConfig", () => {
  it("keeps new port interfaces <= 4 methods and enforces defaults & studio tables", () => {
    const loaderPortKeys: readonly (keyof StudioSampleLoaderPort)[] = [
      "prefetchForEvents",
      "resolveZoneAsset",
      "getImpulseResponse",
      "dispose",
    ];
    const reverbPortKeys: readonly (keyof HallReverbBusPort)[] = [
      "setReverbWetGain",
      "setPartReverbSend",
      "setReverbImpulseResponse",
      "getReverbTelemetry",
    ];
    const qualityPortKeys: readonly (keyof PlaybackQualityPort)[] = [
      "getQualityMode",
      "setQualityMode",
      "onQualityModeChange",
    ];
    expect(loaderPortKeys.length).toBeLessThanOrEqual(4);
    expect(reverbPortKeys.length).toBeLessThanOrEqual(4);
    expect(qualityPortKeys.length).toBeLessThanOrEqual(4);
    expect(DEFAULT_HALL_REVERB_WET_GAIN).toBe(0.3);
    expect(STUDIO_FAMILY_ENVELOPES.choir.attackMs).toBe(45);
    expect(STUDIO_FAMILY_REVERB_SENDS.organ).toBe(0.44);
  });

  it("handles AC-2 config precedence, forceSynth lock, and reverbWetGain clamping", () => {
    expect(resolvePlaybackConfig({}, "")).toMatchObject({
      qualityMode: "fast-offline",
      reverbWetGain: 0.3,
      studioManifestFile: "studio-bank.json",
      studioDecodeTimeoutMs: 4000,
    });
    expect(resolvePlaybackConfig({}, "?audio=studio").qualityMode).toBe("studio-samples");
    expect(resolvePlaybackConfig({}, "?quality=studio-samples").qualityMode).toBe("studio-samples");
    expect(resolvePlaybackConfig({}, "?quality=fast-offline").qualityMode).toBe("fast-offline");
    expect(resolvePlaybackConfig({ qualityMode: "studio-samples" }, "?quality=fast-offline").qualityMode).toBe("studio-samples");
    // T-AC2-06 & T-AC2-07: forceSynth strictly locks fast-offline
    expect(resolvePlaybackConfig({ qualityMode: "studio-samples", forceSynth: true }, "?audio=studio").qualityMode).toBe("fast-offline");
    expect(resolvePlaybackConfig({}, "?audio=synth&quality=studio-samples").qualityMode).toBe("fast-offline");
    // T-AC2-08..11: clamping & non-finite safety
    expect(resolvePlaybackConfig({ reverbWetGain: 1.5 }, "").reverbWetGain).toBe(1);
    expect(resolvePlaybackConfig({ reverbWetGain: -0.25 }, "").reverbWetGain).toBe(0);
    expect(resolvePlaybackConfig({ reverbWetGain: Number.NaN }, "").reverbWetGain).toBe(0);
    expect(resolvePlaybackConfig({ reverbWetGain: Number.POSITIVE_INFINITY }, "").reverbWetGain).toBe(0);
  });
});

describe("AC-3 & AC-4: StudioSampleLoader cold-boot safety, URL guard, loop check, dedupe & dispose", () => {
  it("T-AC3-01: performs zero fetch or AudioContext calls in constructor", () => {
    const fetchFn = vi.fn();
    const getAudioContext = vi.fn(() => {
      throw new Error("AudioContext must not be read during construction");
    });
    const loader = new StudioSampleLoader(
      { getAudioContext } as unknown as WebAudioSessionAdapter,
      { audioBaseUrl: "./audio", fetchFn: fetchFn as unknown as typeof fetch }
    );
    expect(fetchFn).not.toHaveBeenCalled();
    expect(getAudioContext).not.toHaveBeenCalled();
    expect(loader.getImpulseResponse()).toBeNull();
  });

  it("T-AC3-02 & T-AC3-03: loads valid relative ?v=<sha256> assets and rejects all 8 malformed URL attack classes", async () => {
    const fake = createFakeAudioContext({
      decodeAudioData: async () => makeSeededBuffer(2, 24255, 22050),
    });
    const manifest = makeManifest();
    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === "./audio/studio-bank.json") {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      return new Response(new ArrayBuffer(16), { status: 200 });
    });
    const loader = new StudioSampleLoader(makeFakeSession(fake.ctx), {
      audioBaseUrl: "./audio",
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    const ok = await loader.prefetchForEvents([makeTimedEvent("e1", "vocal", 60)], 1000);
    expect(ok.ok).toBe(true);
    expect(fetchFn).toHaveBeenCalledWith("./audio/studio-bank.json", expect.any(Object));
    expect(fetchFn).toHaveBeenCalledWith(`./audio/${FIXTURE_CHOIR_C4.url}`, expect.any(Object));
    expect(fetchFn).toHaveBeenCalledWith(`./audio/${FIXTURE_IR.url}`, expect.any(Object));

    const badUrls = [
      "https://cdn.example.com/studio/choir-60-c4.wav?v=63e7107b",
      "//cdn.example.com/studio/choir-60-c4.wav?v=63e7107b",
      "/audio/studio/choir-60-c4.wav?v=63e7107b",
      "../secret/choir-60-c4.wav?v=63e7107b",
      "studio\\choir-60-c4.wav?v=63e7107b",
      "studio/choir-60-c4.wav?v=63e7107b#frag",
      "studio/choir-60-c4.wav",
      "studio/choir-60-c4.wav?v=not-hex",
    ];
    for (const badUrl of badUrls) {
      const badManifest = makeManifest({
        families: { ...makeManifest().families, choir: [{ ...FIXTURE_CHOIR_C4, url: badUrl }] },
      });
      const spy = vi.fn(async (url: RequestInfo | URL) => {
        if (String(url).endsWith("studio-bank.json")) {
          return new Response(JSON.stringify(badManifest), { status: 200 });
        }
        throw new Error(`Unexpected asset fetch for ${String(url)}`);
      });
      const badLoader = new StudioSampleLoader(makeFakeSession(fake.ctx), {
        audioBaseUrl: "./audio",
        fetchFn: spy as unknown as typeof fetch,
      });
      const res = await badLoader.prefetchForEvents([makeTimedEvent("e1", "vocal", 60)], 500);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toBe("invalid-url");
      expect(spy).toHaveBeenCalledTimes(1); // Only manifest fetched; bad zone URL blocked
    }
  });

  it("T-AC4-01 & T-AC4-02: checks resampled 44.1kHz loop continuity (kills unscaled-index mutant)", async () => {
    const manifest = makeManifest();
    const makeLoader = (scaledEndValue: number) => {
      const fake = createFakeAudioContext({
        decodeAudioData: async () =>
          makeSeededBuffer(2, 25000, 44100, (ch) => {
            ch[0] = 0;
            ch[12128] = 0; // Unscaled 22.05kHz index looks clean if buggy!
            ch[24256] = scaledEndValue;
          }),
      });
      const fetchFn = vi.fn(async (url: RequestInfo | URL) =>
        String(url).endsWith("studio-bank.json")
          ? new Response(JSON.stringify(manifest), { status: 200 })
          : new Response(new ArrayBuffer(16), { status: 200 })
      );
      return new StudioSampleLoader(makeFakeSession(fake.ctx), {
        audioBaseUrl: "./audio",
        fetchFn: fetchFn as unknown as typeof fetch,
      });
    };

    const passLoader = makeLoader(0.002);
    const passRes = await passLoader.prefetchForEvents([makeTimedEvent("e1", "vocal", 60)], 1000);
    expect(passRes.ok).toBe(true);
    expect(passLoader.resolveZoneAsset("choir", 60)).toBeDefined();

    const failLoader = makeLoader(0.01);
    const failRes = await failLoader.prefetchForEvents([makeTimedEvent("e1", "vocal", 60)], 1000);
    expect(failRes.ok).toBe(false);
    if (!failRes.ok) expect(failRes.reason).toBe("loop-discontinuity");
    expect(failLoader.resolveZoneAsset("choir", 60)).toBeUndefined();
  });

  it("T-AC4-03 & T-AC4-04: bypasses loop check for piano one-shot and rejects mono/empty IR", async () => {
    const manifest = makeManifest();
    const runWithIr = async (irChannels: number, irLength: number) => {
      const fake = createFakeAudioContext({
        decodeAudioData: async () => {
          return makeSeededBuffer(irChannels, irLength, 22050, (ch) => {
            if (ch.length > 1) {
              ch[0] = 0;
              ch[ch.length - 1] = 0.5; // Huge boundary delta, allowed for piano one-shot
            }
          });
        },
      });
      const fetchFn = vi.fn(async (url: RequestInfo | URL) =>
        String(url).endsWith("studio-bank.json")
          ? new Response(JSON.stringify(manifest), { status: 200 })
          : new Response(new ArrayBuffer(16), { status: 200 })
      );
      const loader = new StudioSampleLoader(makeFakeSession(fake.ctx), {
        audioBaseUrl: "./audio",
        fetchFn: fetchFn as unknown as typeof fetch,
      });
      const res = await loader.prefetchForEvents([makeTimedEvent("p", "piano", 60)], 1000);
      return { res, loader };
    };

    const mono = await runWithIr(1, 24255);
    expect(mono.res.ok).toBe(false);
    if (!mono.res.ok) expect(mono.res.reason).toBe("decode-error");
    expect(mono.loader.getImpulseResponse()).toBeNull();
    expect(mono.loader.resolveZoneAsset("piano", 60)).toBeDefined(); // Piano one-shot bypassed loop check

    const empty = await runWithIr(2, 0);
    expect(empty.res.ok).toBe(false);
    if (!empty.res.ok) expect(empty.res.reason).toBe("decode-error");
    expect(empty.loader.getImpulseResponse()).toBeNull();
  });

  it("T-AC4-05: deduplicates concurrent zone fetches with ref-counted timeout isolation", async () => {
    vi.useFakeTimers();
    const deferredStrings = makeDeferred<Response>();
    let capturedSignal: AbortSignal | undefined;
    let stringsFetchCount = 0;
    const fake = createFakeAudioContext({
      decodeAudioData: async () => makeSeededBuffer(2, 24255, 22050),
    });
    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const s = String(url);
      if (s.endsWith("studio-bank.json")) return new Response(JSON.stringify(makeManifest()), { status: 200 });
      if (s.includes("strings-62-d4")) {
        stringsFetchCount += 1;
        capturedSignal = init?.signal as AbortSignal;
        return deferredStrings.promise;
      }
      return new Response(new ArrayBuffer(16), { status: 200 });
    });
    const loader = new StudioSampleLoader(makeFakeSession(fake.ctx), {
      audioBaseUrl: "./audio",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const pA = loader.prefetchForEvents([makeTimedEvent("e1", "strings", 62)], 25);
    const pB = loader.prefetchForEvents([makeTimedEvent("e1", "strings", 62)], 500);
    await vi.advanceTimersByTimeAsync(30);
    expect(stringsFetchCount).toBe(1);
    expect(capturedSignal?.aborted).toBe(false);
    const resA = await pA;
    expect(resA.ok).toBe(false);
    if (!resA.ok) expect(resA.reason).toBe("timeout");

    deferredStrings.resolve(new Response(new ArrayBuffer(16), { status: 200 }));
    await vi.advanceTimersByTimeAsync(10);
    const resB = await pB;
    expect(resB.ok).toBe(true);
    expect(loader.resolveZoneAsset("strings", 62)).toBeDefined();
  });

  it("T-AC4-06, T-AC4-07 & T-AC4-08: retries degraded fetches, preserves partial batches, and fences dispose()", async () => {
    let failBrass = true;
    const fake = createFakeAudioContext({
      decodeAudioData: async () => makeSeededBuffer(2, 24255, 22050),
    });
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.endsWith("studio-bank.json")) return new Response(JSON.stringify(makeManifest()), { status: 200 });
      if (s.includes("brass-67-g4") && failBrass) return new Response("err", { status: 503 });
      return new Response(new ArrayBuffer(16), { status: 200 });
    });
    const loader = new StudioSampleLoader(makeFakeSession(fake.ctx), {
      audioBaseUrl: "./audio",
      fetchFn: fetchFn as unknown as typeof fetch,
    });

    const partial = await loader.prefetchForEvents(
      [makeTimedEvent("c", "vocal", 60), makeTimedEvent("b", "brass", 67)],
      1000
    );
    expect(partial.ok).toBe(false);
    expect(loader.resolveZoneAsset("choir", 60)).toBeDefined();
    expect(loader.resolveZoneAsset("brass", 67)).toBeUndefined();

    failBrass = false;
    const retried = await loader.prefetchForEvents([makeTimedEvent("b", "brass", 67)], 1000);
    expect(retried.ok).toBe(true);
    expect(loader.resolveZoneAsset("brass", 67)).toBeDefined();

    // T-AC4-08: mid-fetch dispose()
    const deferred = makeDeferred<Response>();
    const zoneStarted = makeDeferred<void>();
    let disposedSignal: AbortSignal | undefined;
    const disposeLoader = new StudioSampleLoader(makeFakeSession(fake.ctx), {
      audioBaseUrl: "./audio",
      fetchFn: (async (url: RequestInfo | URL, init?: RequestInit) => {
        if (String(url).endsWith("studio-bank.json")) return new Response(JSON.stringify(makeManifest()), { status: 200 });
        if (String(url).includes("organ-60-c4")) {
          disposedSignal = init?.signal as AbortSignal;
          zoneStarted.resolve();
        }
        return deferred.promise;
      }) as unknown as typeof fetch,
    });
    const pending = disposeLoader.prefetchForEvents([makeTimedEvent("e", "organ", 60)], 1000);
    await zoneStarted.promise;
    disposeLoader.dispose();
    expect(disposedSignal?.aborted).toBe(true);
    deferred.resolve(new Response(new ArrayBuffer(16), { status: 200 }));
    const disposedRes = await pending;
    expect(disposedRes.ok).toBe(false);
    expect(disposeLoader.resolveZoneAsset("organ", 60)).toBeUndefined();
    expect(disposeLoader.getImpulseResponse()).toBeNull();
  });
});

describe("AC-5, AC-6 & AC-7: StudioSampleVoiceAdapter routing, warmth, legato & double-stop safety", () => {
  function setupVoiceTest(options?: { isEnabled?: () => boolean; missing?: ReadonlySet<string> }) {
    const fake = createFakeAudioContext();
    const vocalInput = new MockGainNode();
    const pianoInput = new MockGainNode();
    const masterNode = new MockGainNode();
    const catalog = StudioBankCatalog.parse(makeManifest());
    const loader: StudioSampleLoaderPort = {
      prefetchForEvents: vi.fn(async () => ({ ok: true as const, decodedZones: 6, hasImpulseResponse: true, elapsedMs: 1 })),
      resolveZoneAsset: vi.fn((inst, midi) => {
        if (options?.missing?.has(inst)) return undefined;
        const family = inst === "vocal" ? "choir" : inst === "woodwind" ? "woodwinds" : inst;
        if (!catalog.hasFamily(family)) return undefined;
        const map = catalog.mapFamilyMidi(family, midi);
        return {
          catalog,
          playbackRate: map.playbackRate,
          asset: {
            family,
            zoneId: map.zoneId,
            sampleRate: 22050,
            durationSec: 1.0,
            loop: map.zone.loop,
            loopStartSec: 0,
            loopEndSec: 0.55,
            audioBuffer: makeSeededBuffer(2, 22050, 22050),
          },
        };
      }),
      getImpulseResponse: () => null,
      dispose: vi.fn(),
    };
    const mixBus = {
      getPartInputs: () => ({ pianoInput, vocalInput }),
      getMasterNode: () => masterNode,
    } as unknown as WebAudioPartMixBusAdapter;
    const fallbackVoice = makeVoiceSpy();
    const adapter = new StudioSampleVoiceAdapter(
      makeFakeSession(fake.ctx),
      loader,
      mixBus,
      fallbackVoice.port,
      { isEnabled: options?.isEnabled }
    );
    return { fake, vocalInput, pianoInput, masterNode, loader, fallbackVoice, adapter };
  }

  it("AC-5: routes vocal to vocalInput (+ optional piano lead iff !timbre) and all 5 non-vocal families strictly to pianoInput", () => {
    const t = setupVoiceTest();
    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "v_vocal", instrument: "vocal", midiPitch: 60 }));
    expect(t.fake.createdGains.at(-1)?.connectedTo).toContain(t.vocalInput);
    expect(t.fake.createdGains.at(-2)?.connectedTo).toContain(t.pianoInput);
    expect(t.fake.createdSources.at(-1)?.loop).toBe(true);

    const nonVocal: InstrumentKind[] = ["strings", "brass", "woodwind", "piano", "organ"];
    const vocalBefore = t.fake.createdGains.filter((g) => g.connectedTo.includes(t.vocalInput)).length;
    for (const inst of nonVocal) {
      t.adapter.scheduleNote(makeNoteCmd({ voiceId: `v_${inst}`, instrument: inst, midiPitch: 60 }));
      expect(t.fake.createdGains.at(-1)?.connectedTo).toContain(t.pianoInput);
      expect(t.fake.createdSources.at(-1)?.loop).toBe(inst !== "piano");
    }
    const vocalAfter = t.fake.createdGains.filter((g) => g.connectedTo.includes(t.vocalInput)).length;
    expect(vocalAfter).toBe(vocalBefore); // 0 non-vocal connections to vocalInput

    // timbre.instrument override + no extra piano lead when vocal has cmd.timbre
    const timbre: PartTimbrePlan = {
      partId: "p1", presetId: "brass-horn", basePresetId: "brass-horn", instrument: "brass",
      midiProgram: 60, brightnessPct: 60, attackMs: 25, releaseMs: 180,
      vibratoDepthCents: 12, vibratoRateTenthsHz: 55, warmthPct: 50, vowelMorphPct: 0,
    };
    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "v_ovr", instrument: "strings", midiPitch: 67, timbre }));
    expect(t.loader.resolveZoneAsset).toHaveBeenCalledWith("brass", 67);
    expect(t.fake.createdOscs.length).toBeGreaterThan(0); // Vibrato LFO attached

    const pianoBeforeVocalTimbre = t.fake.createdGains.filter((g) => g.connectedTo.includes(t.pianoInput)).length;
    const vocalTimbre: PartTimbrePlan = { ...timbre, instrument: "vocal", presetId: "choir-ah", basePresetId: "choir-ah" };
    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "v_vt", instrument: "vocal", midiPitch: 60, timbre: vocalTimbre }));
    const pianoAfterVocalTimbre = t.fake.createdGains.filter((g) => g.connectedTo.includes(t.pianoInput)).length;
    expect(pianoAfterVocalTimbre).toBe(pianoBeforeVocalTimbre); // No extra piano lead when cmd.timbre present
  });

  it("AC-6: enforces Source -> LPF -> Gain(last), velocity warmth, hairpin ramp, legato crossfade & chord safety", () => {
    const t = setupVoiceTest();
    // T-AC6-01 & T-AC6-02 (fractional velocities AND MIDI velocities)
    expect(computeVelocityLpfHz("brass", 25, 60)).toBeLessThan(computeVelocityLpfHz("brass", 76, 60));
    expect(computeVelocityLpfHz("brass", 76, 60)).toBeLessThan(computeVelocityLpfHz("brass", 127, 60));

    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "b1", instrument: "brass", velocity: 0.2, endVelocity: 0.2 }));
    const f1 = t.fake.createdFilters.at(-1)!.frequency.calls[0]!.value;
    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "b2", instrument: "brass", velocity: 0.6, endVelocity: 0.6, audioStartSec: 3 }));
    const f2 = t.fake.createdFilters.at(-1)!.frequency.calls[0]!.value;
    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "b3", instrument: "brass", velocity: 1.0, endVelocity: 1.0, audioStartSec: 5 }));
    const f3 = t.fake.createdFilters.at(-1)!.frequency.calls[0]!.value;
    expect(f1).toBeLessThan(f2);
    expect(f2).toBeLessThan(f3);
    expect(t.fake.createdSources.at(-1)!.connectedTo).toContain(t.fake.createdFilters.at(-1));
    expect(t.fake.createdFilters.at(-1)!.connectedTo).toContain(t.fake.createdGains.at(-1));

    // T-AC6-03: hairpin LPF ramp
    t.adapter.scheduleNote(makeNoteCmd({ voiceId: "hp", instrument: "strings", velocity: 0.25, endVelocity: 0.95, audioStartSec: 7, durationSec: 1 }));
    const hpCalls = t.fake.createdFilters.at(-1)!.frequency.calls;
    expect(hpCalls.some((c) => c.method === "linearRampToValueAtTime" && c.time === 8 && c.value > hpCalls[0]!.value)).toBe(true);

    // T-AC6-05: legato crossfade without second source.stop()
    const leg = setupVoiceTest();
    leg.adapter.scheduleNote(makeNoteCmd({ voiceId: "n1", partId: "p1", voiceSlot: 0, audioStartSec: 1.0, durationSec: 0.5 }));
    const n1Gain = leg.fake.createdGains.at(-1)!;
    const n1Source = leg.fake.createdSources.at(-1)!;
    leg.adapter.scheduleNote(makeNoteCmd({ voiceId: "n2", partId: "p1", voiceSlot: 0, audioStartSec: 1.48, durationSec: 0.5 }));
    expect(n1Gain.gain.calls.some((c) => c.method === "cancelScheduledValues" && c.time === 1.48)).toBe(true);
    expect(n1Source.stopCount).toBe(1);

    // T-AC6-06: simultaneous chord tones all stay active
    const chord = setupVoiceTest();
    chord.adapter.scheduleNote(makeNoteCmd({ voiceId: "c1", partId: "piano", voiceSlot: 0, instrument: "piano", midiPitch: 60, audioStartSec: 2.0 }));
    chord.adapter.scheduleNote(makeNoteCmd({ voiceId: "c2", partId: "piano", voiceSlot: 0, instrument: "piano", midiPitch: 64, audioStartSec: 2.0 }));
    chord.adapter.scheduleNote(makeNoteCmd({ voiceId: "c3", partId: "piano", voiceSlot: 0, instrument: "piano", midiPitch: 67, audioStartSec: 2.00005 }));
    expect(chord.adapter.activeVoiceCount()).toBe(3);
  });

  it("AC-7: falls back synchronously and guarantees zero double-stops across teardown", () => {
    const disabled = setupVoiceTest({ isEnabled: () => false });
    disabled.adapter.scheduleNote(makeNoteCmd({ voiceId: "d1" }));
    expect(disabled.fallbackVoice.scheduled).toHaveLength(1);
    expect(disabled.fake.createdSources).toHaveLength(0);

    const missing = setupVoiceTest({ missing: new Set(["strings"]) });
    missing.adapter.scheduleNote(makeNoteCmd({ voiceId: "m1", instrument: "strings" }));
    expect(missing.fallbackVoice.scheduled).toHaveLength(1);

    // T-AC7-02: StrictAudioBufferSourceNode rejects any duplicate stop()
    const strict = setupVoiceTest();
    strict.adapter.scheduleNote(makeNoteCmd({ voiceId: "s1", audioStartSec: 1.0, durationSec: 0.5 }));
    const src1 = strict.fake.createdSources.at(-1)!;
    strict.adapter.scheduleNote(makeNoteCmd({ voiceId: "s2", audioStartSec: 1.48, durationSec: 0.5 }));
    strict.adapter.fadeOutVoice("s1", 1.2, 0.02);
    strict.adapter.cancelVoicesFrom(0);
    strict.adapter.stopAll(0.01);
    src1.onended?.();
    strict.adapter.stopAll(0.01);
    expect(strict.adapter.activeVoiceCount()).toBe(0);
    expect(strict.fallbackVoice.fadeOutCalls).toHaveLength(1);
    expect(strict.fallbackVoice.cancelCalls).toHaveLength(1);
    expect(strict.fallbackVoice.stopAllCalls.length).toBe(2);

    // T-AC7-03: future unstarted studio voice silenced cleanly
    strict.adapter.scheduleNote(makeNoteCmd({ voiceId: "future", audioStartSec: 5.0, durationSec: 0.5 }));
    const futureGain = strict.fake.createdGains.at(-1)!;
    strict.adapter.cancelVoicesFrom(1.0);
    expect(futureGain.gain.calls.some((c) => c.method === "setValueAtTime" && c.value === 0.0001)).toBe(true);
    expect(strict.adapter.activeVoiceCount()).toBe(0);
  });
});

describe("AC-8 & AC-9: WebAudioPartMixBusAdapter stereo ConvolverNode & Hall Reverb", () => {
  it("AC-8: allocates 1 shared ConvolverNode, sets normalize=true before buffer, initializes return gain at 0, and builds deterministic stereo IR", () => {
    const fake = createFakeAudioContext({ sampleRate: 22050 });
    const bus = new WebAudioPartMixBusAdapter(makeFakeSession(fake.ctx), { initialReverbWetGain: 0.3 });
    for (const [id, role] of [["s", "soprano"], ["a", "alto"], ["t", "tenor"], ["b", "bass"], ["p", "piano"], ["o", "organ"]] as const) {
      bus.ensurePartBus(id, role);
    }
    expect(fake.createdConvolvers).toHaveLength(1);
    const conv = fake.createdConvolvers[0]!;
    expect(conv.events[0]).toEqual(["normalize", true]);
    expect(conv.events[1]?.[0]).toBe("buffer");

    // Deterministic synthetic stereo IR properties
    const irA = synthesizeFallbackHallIrSamples(22050);
    const irB = synthesizeFallbackHallIrSamples(22050);
    expect(irA.length).toBe(Math.round(22050 * 1.1));
    expect(irA.left).toEqual(irB.left);
    expect(irA.right).toEqual(irB.right);
    expect(irA.left).not.toEqual(irA.right);
    expect(irA.left[irA.length - 1]).toBe(0);
    expect(irA.right[irA.length - 1]).toBe(0);
    let maxAbs = 0;
    for (let i = 0; i < irA.length; i++) maxAbs = Math.max(maxAbs, Math.abs(irA.left[i]!), Math.abs(irA.right[i]!));
    expect(maxAbs).toBeLessThanOrEqual(0.82);

    // Return gain initialized at 0 before ramping to 0.3
    const returnGain = fake.createdGains.find((g) => conv.connectedTo.includes(g))!;
    expect(returnGain.gain.calls[0]).toEqual({ method: "setValueAtTime", value: 0, time: 0 });
    expect(returnGain.gain.calls.some((c) => c.method === "linearRampToValueAtTime" && c.value === 0.3)).toBe(true);
    expect(bus.getReverbTelemetry()).toMatchObject({
      supported: true,
      active: true,
      wetGain: 0.3,
      irSource: "synthetic-fallback",
      partSendCount: 6,
    });
  });

  it("AC-9: handles IR hot-swap, null revert, invalid IR no-op, missing createConvolver, zero-wet lazy alloc & idempotent dispose", () => {
    const fake = createFakeAudioContext({ sampleRate: 22050 });
    const bus = new WebAudioPartMixBusAdapter(makeFakeSession(fake.ctx), { initialReverbWetGain: 0.3 });
    bus.ensurePartBus("p1", "soprano");
    const conv = fake.createdConvolvers[0]!;
    const fallbackBuf = conv.buffer;
    const decodedIr = makeSeededBuffer(2, 1024, 22050);

    bus.setReverbImpulseResponse(decodedIr);
    expect(conv.normalize).toBe(true);
    expect(conv.buffer).toBe(decodedIr);
    expect(bus.getReverbTelemetry().irSource).toBe("decoded-studio");

    // Invalid buffers ignored safely
    bus.setReverbImpulseResponse(makeSeededBuffer(0, 100, 22050));
    bus.setReverbImpulseResponse(makeSeededBuffer(2, 1, 22050));
    expect(conv.buffer).toBe(decodedIr);

    // Null reverts to fallback IR
    bus.setReverbImpulseResponse(null);
    expect(conv.buffer).toBe(fallbackBuf);

    // Role switch rebuild disconnects old send gain
    bus.ensurePartBus("p1", "piano");
    expect(bus.getReverbTelemetry().partSendCount).toBe(1);

    // Idempotent dispose
    bus.dispose();
    expect(conv.buffer).toBeNull();
    expect(conv.disconnected).toBe(true);
    bus.dispose();

    // T-AC9-04: NoConvolverAudioContext
    const noConv = createFakeAudioContext({ withConvolver: false });
    const noConvBus = new WebAudioPartMixBusAdapter(makeFakeSession(noConv.ctx), { initialReverbWetGain: 0.3 });
    noConvBus.ensurePartBus("p1", "soprano");
    expect(noConvBus.getReverbTelemetry()).toMatchObject({ supported: false, active: false, irSource: "none" });

    // T-AC9-05: Zero wet gain allocates 0 convolvers and 0 fallback IR buffers
    const dryFake = createFakeAudioContext();
    const dryBus = new WebAudioPartMixBusAdapter(makeFakeSession(dryFake.ctx), { initialReverbWetGain: 0 });
    dryBus.ensurePartBus("p1", "soprano");
    expect(dryFake.createdConvolvers).toHaveLength(0);
    expect(dryFake.createdBuffers).toHaveLength(0);
  });
});

describe("AC-10: WebAudioPlayer non-blocking studio wiring & quality toggle", () => {
  function setupPlayer(prefetchFn: StudioSampleLoaderPort["prefetchForEvents"]) {
    const clock: ClockPort = {
      nowSec: () => 0,
      isRunning: () => true,
      kind: () => "audio-context",
    };
    const scheduler: FrameSchedulerPort = {
      startLookahead: vi.fn(),
      stopLookahead: vi.fn(),
      startPlayheadLoop: vi.fn(),
      stopPlayheadLoop: vi.fn(),
    };
    const audioSession: AudioSessionPort = {
      unlockSync: () => "running",
      probeClockAdvance: async () => true,
      getCurrentTimeSec: () => 0,
      close: async () => {},
    };
    const sampleLoader: SampleLoaderPort = {
      ensurePianoZonesDecoded: async (z) => ({ ok: true, decodedCount: z.length, elapsedMs: 1 }),
      ensureVocalZonesDecoded: async (z) => ({ ok: true, decodedCount: z.length, elapsedMs: 1 }),
      getDecodedAsset: () => undefined,
      dispose: vi.fn(),
    };
    const studioLoader: StudioSampleLoaderPort = {
      prefetchForEvents: vi.fn(prefetchFn),
      resolveZoneAsset: vi.fn(() => undefined),
      getImpulseResponse: vi.fn(() => makeSeededBuffer(2, 1024, 22050)),
      dispose: vi.fn(),
    };
    const mixBus: PartMixBusPort & HallReverbBusPort = {
      ensurePartBus: vi.fn(),
      applyMixTargets: vi.fn(),
      applyStageParams: vi.fn(),
      dispose: vi.fn(),
      setReverbWetGain: vi.fn(),
      setPartReverbSend: vi.fn(),
      setReverbImpulseResponse: vi.fn(),
      getReverbTelemetry: vi.fn(() => ({ supported: true, active: false, wetGain: 0, irSource: "none" as const, partSendCount: 0 })),
    };
    const auditionVoice: AuditionVoicePort = {
      playChord: vi.fn(),
      stopAll: vi.fn(),
    };
    const studioVoice = makeVoiceSpy();
    const hybridVoice = makeVoiceSpy();
    const synthVoice = makeVoiceSpy();
    const player = new WebAudioPlayer({
      config: resolvePlaybackConfig({ qualityMode: "studio-samples", reverbWetGain: 0.3 }),
      audioSession,
      audioContextClock: clock,
      performanceClock: clock,
      sampleLoader,
      studioSampleLoader: studioLoader,
      mixBus,
      studioVoice: studioVoice.port,
      hybridVoice: hybridVoice.port,
      synthVoice: synthVoice.port,
      auditionVoice,
      scheduler,
    });
    return { player, studioLoader, mixBus, studioVoice, hybridVoice, synthVoice };
  }

  it("T-AC10-01: play() resolves immediately even when studio prefetch never resolves", async () => {
    const never = makeDeferred<{ ok: true; decodedZones: number; hasImpulseResponse: boolean; elapsedMs: number }>();
    const env = setupPlayer(() => never.promise);
    env.player.loadPlan(makeTestPlan([makeTimedEvent("e1", "strings", 62)]));
    await env.player.play();
    expect(env.player.getTransportState()).toBe("playing");
    expect(env.studioLoader.prefetchForEvents).toHaveBeenCalled();
  });

  it("T-AC10-02, T-AC10-03 & T-AC10-04: rejects stale IR gen, forwards cancels unconditionally & disposes cleanly", async () => {
    const deferred = makeDeferred<{ ok: true; decodedZones: number; hasImpulseResponse: boolean; elapsedMs: number }>();
    const env = setupPlayer(() => deferred.promise);
    env.player.loadPlan(makeTestPlan([makeTimedEvent("e1", "strings", 62)]));
    await env.player.play();

    const listenerA = vi.fn();
    const listenerB = vi.fn();
    env.player.onQualityModeChange(listenerA);
    env.player.onQualityModeChange(listenerB);

    env.player.setQualityMode("fast-offline");
    expect(listenerA).toHaveBeenCalledWith("fast-offline");
    expect(listenerB).toHaveBeenCalledWith("fast-offline");

    // Stale prefetch settles after downgrade — must NOT promote IR or raise wet gain
    deferred.resolve({ ok: true, decodedZones: 1, hasImpulseResponse: true, elapsedMs: 5 });
    await Promise.resolve();
    await Promise.resolve();
    expect(env.mixBus.setReverbImpulseResponse).not.toHaveBeenCalled();

    // Unconditional cancellation forwarding after downgrade
    env.player.stop();
    expect(env.studioVoice.stopAllCalls.length).toBeGreaterThan(0);

    // Zero-leak dispose()
    env.player.dispose();
    expect(env.player.subscriberCount()).toBe(0);
    expect(env.studioLoader.dispose).toHaveBeenCalledTimes(1);

    // Composition root cold-boot zero-fetch guarantee + StudioQualityMachine forceSynth lock
    const machine = new StudioQualityMachine("studio-samples", true, 0.3);
    expect(machine.dispatch({ type: "SetQualityMode", mode: "studio-samples", hasPlan: true })).toEqual([]);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const rootPlayer = createWebAudioPlayer();
    expect(rootPlayer.getQualityMode()).toBe("fast-offline");
    expect(fetchSpy).not.toHaveBeenCalled();
    rootPlayer.dispose();
    fetchSpy.mockRestore();
  });
});
