import { describe, expect, it, vi } from "vitest";
import { SPOTLIGHT_NON_FOCUSED_GAIN } from "../../core/mixAndStage";
import { WebAudioPartMixBusAdapter } from "../partMixBus";
import { FetchWebAudioSampleLoader } from "../sampleLoader";
import { WebAudioSessionAdapter } from "../webAudioSession";

function createFakeParam(initial = 1) {
  const param = {
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
  };
  return param;
}

function createFakeAudioEnv(decodedChannelData?: Float32Array) {
  const biquads: Array<{ type: BiquadFilterType; frequency: ReturnType<typeof createFakeParam>; Q: ReturnType<typeof createFakeParam> }> = [];
  const panners: Array<{ pan: ReturnType<typeof createFakeParam> }> = [];
  const compressors: Array<{
    threshold: ReturnType<typeof createFakeParam>;
    knee: ReturnType<typeof createFakeParam>;
    ratio: ReturnType<typeof createFakeParam>;
    attack: ReturnType<typeof createFakeParam>;
    release: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const gains: Array<{
    gain: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const sampleRate = 44100;
  const rawSamples = decodedChannelData ?? new Float32Array(sampleRate);

  const makeAudioBuffer = (channels: number, length: number, sr: number): AudioBuffer => {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate: sr,
      duration: length / sr,
      getChannelData: (ch: number) => data[ch]!,
    } as unknown as AudioBuffer;
  };

  const ctx = {
    state: "running" as AudioContextState,
    currentTime: 2.0,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn((channels: number, length: number, sr: number) =>
      makeAudioBuffer(channels, length, sr)
    ),
    decodeAudioData: vi.fn(async () => {
      const buf = makeAudioBuffer(1, rawSamples.length, sampleRate);
      buf.getChannelData(0).set(rawSamples);
      return buf;
    }),
    createGain: vi.fn(() => {
      const g = { gain: createFakeParam(1), connect: vi.fn(), disconnect: vi.fn() };
      gains.push(g);
      return g as unknown as GainNode;
    }),
    createBiquadFilter: vi.fn(() => {
      const f = {
        type: "lowpass" as BiquadFilterType,
        frequency: createFakeParam(1000),
        Q: createFakeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      biquads.push(f);
      return f as unknown as BiquadFilterNode;
    }),
    createStereoPanner: vi.fn(() => {
      const p = { pan: createFakeParam(0), connect: vi.fn(), disconnect: vi.fn() };
      panners.push(p);
      return p as unknown as StereoPannerNode;
    }),
    createConvolver: vi.fn(() => ({
      buffer: null as AudioBuffer | null,
      normalize: true,
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => {
      const c = {
        threshold: createFakeParam(-24),
        knee: createFakeParam(30),
        ratio: createFakeParam(12),
        attack: createFakeParam(0.003),
        release: createFakeParam(0.25),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      compressors.push(c);
      return c as unknown as DynamicsCompressorNode;
    }),
  } as unknown as AudioContext;

  const session = new WebAudioSessionAdapter(() => ctx);
  session.unlockSync();
  return { ctx, session, biquads, panners, compressors, gains };
}

describe("FetchWebAudioSampleLoader (v2.0 dual-asset)", () => {
  it("fetches relative Piano MP3s (with silence trim) and Vocal WAVs (with zero-crossing verification)", async () => {
    const sr = 44100;
    const priming = Math.round(sr * 0.02);
    const pianoPcm = new Float32Array(sr);
    pianoPcm.fill(0.5, priming);

    const env = createFakeAudioEnv(pianoPcm);
    const fetchedUrls: string[] = [];

    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        fetchedUrls.push(url);
        expect(url).not.toMatch(/^https?:\/\//);
        return { ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(16) } as unknown as Response;
      }),
    });

    const pRes = await loader.ensurePianoZonesDecoded([42, 66], 250);
    expect(pRes).toMatchObject({ ok: true, decodedCount: 2 });
    expect(fetchedUrls).toEqual(["./audio/piano-42-gb2.mp3", "./audio/piano-66-gb4.mp3"]);
    expect(loader.getDecodedAsset("piano", 42)!.trimmedLeadingSamples).toBe(priming);

    // Vocal WAV seamless buffer
    const seamlessVocal = new Float32Array(13230);
    seamlessVocal[0] = 0.25;
    seamlessVocal[seamlessVocal.length - 1] = 0.2501;
    (env.ctx.decodeAudioData as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => ({
      numberOfChannels: 1,
      length: seamlessVocal.length,
      sampleRate: 22050,
      duration: 0.6,
      getChannelData: () => seamlessVocal,
    }));

    const vRes = await loader.ensureVocalZonesDecoded([60], 250);
    expect(vRes).toMatchObject({ ok: true, decodedCount: 1 });
    expect(loader.getDecodedAsset("vocal", 60)!.trimmedLeadingSamples).toBe(0);

    // Discontinuous Vocal WAV returns loop-discontinuity failure
    const brokenVocal = new Float32Array(13230);
    brokenVocal[0] = 0.0;
    brokenVocal[brokenVocal.length - 1] = 0.5;
    (env.ctx.decodeAudioData as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => ({
      numberOfChannels: 1,
      length: brokenVocal.length,
      sampleRate: 22050,
      duration: 0.6,
      getChannelData: () => brokenVocal,
    }));

    const badV = await loader.ensureVocalZonesDecoded([48], 250);
    expect(badV.ok).toBe(false);
    if (!badV.ok) {
      expect(badV.reason).toBe("loop-discontinuity");
    }

    loader.dispose();
    expect(loader.getDecodedAsset("piano", 42)).toBeUndefined();
  });

  it("returns timeout when sample decode exceeds decodeTimeoutMs", async () => {
    const env = createFakeAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("Aborted")));
          })
      ),
    });

    const res = await loader.ensurePianoZonesDecoded([60], 20);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toBe("timeout");
  });
});

describe("WebAudioPartMixBusAdapter", () => {
  it("builds 3-band formant bank, master compressor, and ramps Spotlight/Hard-Solo/Missing-One/Stage smoothly over 15ms", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session);

    bus.ensurePartBus("p_s", "soprano");
    bus.ensurePartBus("p_a", "alto");

    // 1 master compressor, 2 panners, 2x(1 depth LPF + 3 formant bandpass) = 8 biquads
    expect(env.compressors).toHaveLength(1);
    expect(env.panners).toHaveLength(2);
    expect(env.biquads.filter((b) => b.type === "bandpass")).toHaveLength(6);
    expect(env.biquads.filter((b) => b.type === "lowpass")).toHaveLength(2);

    // Spotlight on Alto
    bus.applyMixTargets(
      [
        { partId: "p_s", partMixGain: SPOTLIGHT_NON_FOCUSED_GAIN, vocalSendGain: 1.0, pianoSendGain: 0.0 },
        { partId: "p_a", partMixGain: 1.0, vocalSendGain: 0.794, pianoSendGain: 0.562 },
      ],
      0.015
    );
    expect(bus.getPartTelemetry("p_s")!.partMixGain).toBe(SPOTLIGHT_NON_FOCUSED_GAIN);
    expect(bus.getPartTelemetry("p_a")!.pianoSendGain).toBe(0.562);

    // 2D Stage update ramps pan, depthGain, and LPF over 15ms
    bus.applyStageParams("p_s", { pan: -0.85, depthGainLinear: 0.501, lpfHz: 2800 }, 0.015);
    expect(env.panners[0]!.pan.linearRampToValueAtTime).toHaveBeenCalledWith(-0.85, 2.015);
    expect(bus.getPartTelemetry("p_s")!.lpfHz).toBe(2800);

    // Headless no-op safety when AudioContext is null
    const headlessBus = new WebAudioPartMixBusAdapter(new WebAudioSessionAdapter(() => null));
    headlessBus.ensurePartBus("p_s", "soprano");
    headlessBus.applyMixTargets(
      [{ partId: "p_s", partMixGain: 0.0, vocalSendGain: 1.0, pianoSendGain: 0.0 }],
      0.015
    );
    expect(headlessBus.getPartTelemetry("p_s")!.partMixGain).toBe(0.0);

    bus.dispose();
    headlessBus.dispose();
  });

  it("EMP6 / FIX-AC10-02: allocates 0 formant bandpass filters for non-vocal roles and rebuilds bus on role switch", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session);

    for (const [id, role] of [
      ["p_pno", "piano"],
      ["p_cl", "clarinet"],
      ["p_vn", "violin"],
      ["p_hn", "horn"],
      ["p_org", "organ"],
    ] as const) {
      bus.ensurePartBus(id, role);
      expect(bus.getPartTelemetry(id)!.vocalSendGain).toBe(0.0);
      expect(bus.getPartTelemetry(id)!.pianoSendGain).toBe(1.0);
    }
    expect(env.biquads.filter((b) => b.type === "bandpass")).toHaveLength(0);

    // Live role change from melody -> clarinet disconnects formant bank and preserves partMixGain/stage
    bus.ensurePartBus("p_live", "melody");
    expect(env.biquads.filter((b) => b.type === "bandpass")).toHaveLength(3);
    bus.applyMixTargets([{ partId: "p_live", partMixGain: 0.5, vocalSendGain: 1.0, pianoSendGain: 0.0 }], 0.015);
    bus.ensurePartBus("p_live", "clarinet");
    expect(env.biquads.filter((b) => b.type === "bandpass")).toHaveLength(3);
    expect(bus.getPartTelemetry("p_live")!.role).toBe("clarinet");
    expect(bus.getPartTelemetry("p_live")!.partMixGain).toBe(0.5);
    expect(bus.getPartTelemetry("p_live")!.vocalSendGain).toBe(0.0);
    expect(bus.getPartTelemetry("p_live")!.pianoSendGain).toBe(1.0);

    bus.dispose();
  });

  it("AC-4: wires headroomTrim (0.42) -> safety peak limiter (-2 dB, 4, 12:1, 0.003, 0.08) -> destination with reverb summed pre-trim", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session, { initialReverbWetGain: 0.3 });

    const master1 = bus.getMasterNode();
    const master2 = bus.getMasterNode();
    expect(master1).not.toBeNull();
    expect(master2).toBe(master1);
    expect(env.compressors).toHaveLength(1);

    const headroomTrim = env.gains[0]!;
    const limiter = env.compressors[0]!;
    expect(master1).toBe(headroomTrim);
    expect(headroomTrim.gain.setValueAtTime).toHaveBeenCalledWith(0.42, 2.0);
    expect(headroomTrim.gain.value).toBeCloseTo(0.42, 4);
    expect(headroomTrim.connect).toHaveBeenCalledWith(limiter);
    expect(headroomTrim.connect).not.toHaveBeenCalledWith(env.ctx.destination);
    expect(limiter.connect).toHaveBeenCalledWith(env.ctx.destination);

    expect(limiter.threshold.value).toBeCloseTo(-2, 4);
    expect(limiter.knee.value).toBeCloseTo(4, 4);
    expect(limiter.ratio.value).toBeCloseTo(12, 4);
    expect(limiter.attack.value).toBeCloseTo(0.003, 5);
    expect(limiter.release.value).toBeCloseTo(0.08, 4);

    // Dry part bus and wet reverb return both connect into headroomTrim (pre-limiter)
    bus.ensurePartBus("p_s", "soprano");
    const reverbReturn = env.gains.find(
      (g) => g !== headroomTrim && g.connect.mock.calls.some((call) => call[0] === headroomTrim)
    );
    expect(reverbReturn).toBeDefined();
    expect(env.compressors).toHaveLength(1);

    bus.dispose();
  });

  it("AC-5: falls back cleanly without createDynamicsCompressor and disposes masterOut + masterLimiter idempotently", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session);
    bus.getMasterNode();
    const headroomTrim = env.gains[0]!;
    const limiter = env.compressors[0]!;

    // First dispose disconnects both nodes; throwing on masterOut must not skip limiter
    headroomTrim.disconnect.mockImplementationOnce(() => {
      throw new Error("disconnect boom");
    });
    expect(() => bus.dispose()).not.toThrow();
    expect(headroomTrim.disconnect).toHaveBeenCalledTimes(1);
    expect(limiter.disconnect).toHaveBeenCalledTimes(1);

    // Second dispose is a safe no-op
    expect(() => bus.dispose()).not.toThrow();
    expect(headroomTrim.disconnect).toHaveBeenCalledTimes(1);
    expect(limiter.disconnect).toHaveBeenCalledTimes(1);

    // Headless context lacking createDynamicsCompressor
    const fallbackGain = { gain: createFakeParam(1), connect: vi.fn(), disconnect: vi.fn() };
    const fallbackCtx = {
      state: "running" as AudioContextState,
      currentTime: 1.0,
      destination: {} as AudioDestinationNode,
      resume: vi.fn(() => Promise.resolve()),
      close: vi.fn(() => Promise.resolve()),
      createGain: vi.fn(() => fallbackGain as unknown as GainNode),
    } as unknown as AudioContext;
    const fallbackSession = new WebAudioSessionAdapter(() => fallbackCtx);
    fallbackSession.unlockSync();
    const fallbackBus = new WebAudioPartMixBusAdapter(fallbackSession);

    const master = fallbackBus.getMasterNode();
    expect(master).toBe(fallbackGain);
    expect(fallbackGain.gain.setValueAtTime).toHaveBeenCalledWith(0.42, 1.0);
    expect(fallbackGain.connect).toHaveBeenCalledWith(fallbackCtx.destination);
    expect(() => fallbackBus.dispose()).not.toThrow();
    expect(fallbackGain.disconnect).toHaveBeenCalledTimes(1);
  });
});
