import { describe, expect, it, vi } from "vitest";
import type { PartTimbrePlan, PlaybackPlan } from "../../../contracts/playback";
import {
  PureStemExporter,
  StereoPcmBuffer,
  type SlicedRenderNote,
  synthesizeNoteIntoBuffer,
} from "../../core/stemExporter";
import {
  StudioExpressionProfile,
  velocityToBrightnessScale,
  velocityToMusicalGain,
} from "../../core/studioExpression";
import {
  BUILTIN_TIMBRE_PRESETS,
  computeAdsrTimings,
  computeBrightnessFilter,
  computeVibratoParams,
  computeWarmthDetune,
  resolveSynthTimbreRecipe,
} from "../../core/timbrePresets";
import type { ScheduledNoteCommand } from "../../ports";
import { HybridAuditionVoiceAdapter } from "../auditionVoice";
import { HybridSampleVoiceAdapter } from "../hybridVoiceRenderer";
import { WebAudioPartMixBusAdapter } from "../partMixBus";
import { FetchWebAudioSampleLoader } from "../sampleLoader";
import { SYNTH_TIMBRES, SynthFallbackVoiceAdapter } from "../synthFallbackVoice";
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

function createVoiceAudioEnv() {
  const createdSources: Array<{
    buffer: AudioBuffer | null;
    loop: boolean;
    loopStart: number;
    loopEnd: number;
    playbackRate: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    stopCount: number;
  }> = [];

  const createdOscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createFakeParam>;
    detune: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    stopCount: number;
  }> = [];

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

  const createdGains: Array<{ gain: ReturnType<typeof createFakeParam> }> = [];
  const createdBiquads: Array<{
    type: BiquadFilterType;
    frequency: ReturnType<typeof createFakeParam>;
    Q: ReturnType<typeof createFakeParam>;
  }> = [];

  const ctx = {
    state: "running" as AudioContextState,
    currentTime: 5.0,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createBuffer: vi.fn((c: number, l: number, sr: number) => makeAudioBuffer(c, l, sr)),
    decodeAudioData: vi.fn(async () => makeAudioBuffer(1, 22050, 22050)),
    createGain: vi.fn(() => {
      const g = {
        gain: createFakeParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdGains.push(g);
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
      createdBiquads.push(f);
      return f as unknown as BiquadFilterNode;
    }),
    createStereoPanner: vi.fn(() => ({
      pan: createFakeParam(0),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createDynamicsCompressor: vi.fn(() => ({
      threshold: createFakeParam(-12),
      knee: createFakeParam(12),
      ratio: createFakeParam(4),
      attack: createFakeParam(0.005),
      release: createFakeParam(0.12),
      connect: vi.fn(),
      disconnect: vi.fn(),
    })),
    createBufferSource: vi.fn(() => {
      const src = {
        buffer: null as AudioBuffer | null,
        loop: false,
        loopStart: 0,
        loopEnd: 0,
        playbackRate: createFakeParam(1),
        start: vi.fn(),
        stopCount: 0,
        stop: vi.fn(() => {
          src.stopCount++;
          if (src.stopCount > 1) {
            throw new DOMException("Cannot call stop more than once", "InvalidStateError");
          }
        }),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdSources.push(src);
      return src as unknown as AudioBufferSourceNode;
    }),
    createOscillator: vi.fn(() => {
      const osc = {
        type: "sine" as OscillatorType,
        frequency: createFakeParam(440),
        detune: createFakeParam(0),
        start: vi.fn(),
        stopCount: 0,
        stop: vi.fn(() => {
          osc.stopCount++;
          if (osc.stopCount > 1) {
            throw new DOMException("Cannot call stop more than once", "InvalidStateError");
          }
        }),
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      createdOscillators.push(osc);
      return osc as unknown as OscillatorNode;
    }),
  } as unknown as AudioContext;

  const session = new WebAudioSessionAdapter(() => ctx);
  session.unlockSync();
  return { ctx, session, createdSources, createdOscillators, createdGains, createdBiquads };
}

function makeNoteCmd(overrides?: Partial<ScheduledNoteCommand>): ScheduledNoteCommand {
  return {
    voiceId: "v_1",
    eventId: "e_1",
    partId: "p_s",
    staffId: "s_s",
    voiceSlot: 0,
    instrument: "vocal",
    midiPitch: 67,
    pianoRootMidi: 66,
    pianoPlaybackRate: Math.pow(2, 1 / 12),
    vocalRootMidi: 72,
    vocalPlaybackRate: Math.pow(2, -5 / 12),
    velocity: 70,
    endVelocity: 105,
    audioStartSec: 5.2,
    durationSec: 1.0,
    ...overrides,
  };
}

describe("HybridSampleVoiceAdapter, SynthFallbackVoiceAdapter & HybridAuditionVoiceAdapter", () => {
  it("schedules looped Vocal WAV + Piano attack layer, routes through PartMixBus, and prevents double-stop InvalidStateError", async () => {
    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(8),
      })) as unknown as typeof fetch,
    });
    await loader.ensurePianoZonesDecoded([66], 250);
    await loader.ensureVocalZonesDecoded([72], 250);

    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_s", "soprano");

    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_sop_1", audioStartSec: 5.2 }));
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_sop_2", audioStartSec: 6.2 }));
    expect(hybrid.activeVoiceCount()).toBe(2);

    // Vocal layer has loop=true; Piano layer has loop=false
    expect(env.createdSources[0]!.loop).toBe(true);
    expect(env.createdSources[1]!.loop).toBe(false);

    // Fade out v_sop_1 twice -> per-voice stopped guard prevents second stop() call (0 InvalidStateError)
    hybrid.fadeOutVoice("v_sop_1", 5.5, 0.015);
    hybrid.fadeOutVoice("v_sop_1", 5.5, 0.015);
    expect(hybrid.activeVoiceCount()).toBe(1);

    // Cancel future voices >= 6.0 (audioStartSec=6.2 > now=5.0) -> silenced at now=5.0 & stopped at 6.2 (zero 2-7ms click)
    const futureVoiceGain = env.createdGains.at(-1)!;
    hybrid.cancelVoicesFrom(6.0);
    expect(futureVoiceGain.gain.cancelScheduledValues).toHaveBeenCalledWith(5.0);
    expect(futureVoiceGain.gain.setValueAtTime).toHaveBeenCalledWith(0.0001, 5.0);
    expect(env.createdSources[2]!.stop).toHaveBeenCalledWith(6.2);
    hybrid.cancelVoicesFrom(6.0);
    hybrid.stopAll(0.015);
    expect(hybrid.activeVoiceCount()).toBe(0);
  });

  it("handles SynthFallbackVoiceAdapter cancelVoicesFrom, fadeOutVoice, stopAll, and headless null AudioContext", () => {
    const env = createVoiceAudioEnv();
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_a", "alto");

    const synth = new SynthFallbackVoiceAdapter(env.session, mixBus, 0.015);
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_a1", partId: "p_a", audioStartSec: 5.1 }));
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_a2", partId: "p_a", audioStartSec: 5.8 }));
    expect(synth.activeVoiceCount()).toBe(2);

    synth.fadeOutVoice("v_a1", 5.3, 0.015);
    expect(synth.activeVoiceCount()).toBe(1);
    const futureSynthEnv = env.createdGains.at(-1)!;
    synth.cancelVoicesFrom(5.7);
    expect(futureSynthEnv.gain.cancelScheduledValues).toHaveBeenCalledWith(5.0);
    expect(futureSynthEnv.gain.setValueAtTime).toHaveBeenCalledWith(0.0001, 5.0);
    expect(env.createdOscillators[2]!.stop).toHaveBeenCalledWith(5.8);
    expect(synth.activeVoiceCount()).toBe(0);

    // Headless null context safety
    const headlessSession = new WebAudioSessionAdapter(() => null);
    const headlessSynth = new SynthFallbackVoiceAdapter(headlessSession, null, 0.015);
    expect(() => headlessSynth.scheduleNote(makeNoteCmd())).not.toThrow();
    expect(() => headlessSynth.cancelVoicesFrom(0)).not.toThrow();
    expect(() => headlessSynth.fadeOutVoice("v_1", 0, 0.015)).not.toThrow();
    expect(() => headlessSynth.stopAll(0.015)).not.toThrow();
  });

  it("plays Chord-Stack previews in HybridAuditionVoiceAdapter without leaking nodes", () => {
    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
    });
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    const audition = new HybridAuditionVoiceAdapter(env.session, loader, mixBus, 0.015);

    audition.playChord([
      {
        midiPitch: 67,
        pianoRootMidi: 66,
        pianoPlaybackRate: 1.06,
        vocalRootMidi: 72,
        vocalPlaybackRate: 0.75,
        role: "soprano",
        velocity: 88,
        durationSec: 0.65,
      },
      {
        midiPitch: 63,
        pianoRootMidi: 63,
        pianoPlaybackRate: 1.0,
        vocalRootMidi: 60,
        vocalPlaybackRate: 1.19,
        role: "alto",
        velocity: 88,
        durationSec: 0.65,
      },
    ]);
    expect(audition.activeCount()).toBe(2);
    audition.stopAll(0.015);
    expect(audition.activeCount()).toBe(0);
  });

  it("EMP6 / FIX-AC10-02..03: delegates non-sampled instruments with 6 distinct timbres and forwards cancel/fade/stop/activeVoiceCount", () => {
    expect(Object.keys(SYNTH_TIMBRES).sort()).toEqual([
      "brass",
      "organ",
      "piano",
      "strings",
      "vocal",
      "woodwind",
    ]);

    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
    });
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_vn", "violin");
    mixBus.ensurePartBus("p_cl", "clarinet");

    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_vn", partId: "p_vn", instrument: "strings", audioStartSec: 5.2 }));
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_cl", partId: "p_cl", instrument: "woodwind", audioStartSec: 6.2 }));
    expect(hybrid.activeVoiceCount()).toBe(2);
    expect(env.createdSources).toHaveLength(0);
    expect(env.createdOscillators[0]!.type).toBe("sawtooth");
    expect(env.createdOscillators[2]!.type).toBe("square");

    hybrid.fadeOutVoice("v_vn", 5.4, 0.015);
    expect(hybrid.activeVoiceCount()).toBe(1);
    hybrid.cancelVoicesFrom(6.0);
    expect(hybrid.activeVoiceCount()).toBe(0);

    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_org", partId: "p_cl", instrument: "organ", audioStartSec: 5.5 }));
    expect(hybrid.activeVoiceCount()).toBe(1);
    hybrid.stopAll(0.015);
    expect(hybrid.activeVoiceCount()).toBe(0);

    // Audition waveform mapping for chamber roles
    const audition = new HybridAuditionVoiceAdapter(env.session, loader, mixBus, 0.015);
    const oscBefore = env.createdOscillators.length;
    audition.playChord([
      { midiPitch: 67, pianoRootMidi: 66, pianoPlaybackRate: 1, vocalRootMidi: 72, vocalPlaybackRate: 1, role: "violin", velocity: 88, durationSec: 0.4 },
      { midiPitch: 60, pianoRootMidi: 60, pianoPlaybackRate: 1, vocalRootMidi: 60, vocalPlaybackRate: 1, role: "clarinet", velocity: 88, durationSec: 0.4 },
      { midiPitch: 55, pianoRootMidi: 54, pianoPlaybackRate: 1, vocalRootMidi: 60, vocalPlaybackRate: 1, role: "piano", velocity: 88, durationSec: 0.4 },
    ]);
    expect(env.createdOscillators.slice(oscBefore).map((o) => o.type)).toEqual([
      "sawtooth",
      "square",
      "triangle",
    ]);
    audition.stopAll(0.015);
  });

  it("AC-1..3: calibrates velocityToMusicalGain, velocityToBrightnessScale, edge guards, and StudioExpressionProfile delegation", () => {
    const markings = [26, 38, 54, 70, 86, 102, 116, 127];
    const gains90 = markings.map((v) => velocityToMusicalGain(v));
    const gains85 = markings.map((v) => velocityToMusicalGain(v, 0.85));

    // Canonical values & strict monotonicity
    expect(gains90[0]).toBeCloseTo(0.063589, 4);
    expect(gains90[1]).toBeCloseTo(0.105158, 4);
    expect(gains90[2]).toBeCloseTo(0.184832, 4);
    expect(gains90[6]).toBeCloseTo(0.755321, 4);
    expect(gains90[7]).toBeCloseTo(0.9, 4);
    expect(gains85[7]).toBeCloseTo(0.85, 4);
    for (let i = 1; i < markings.length; i++) {
      expect(gains90[i]!).toBeGreaterThan(gains90[i - 1]!);
      expect(gains85[i]!).toBeGreaterThan(gains85[i - 1]!);
    }

    // Calibrated dB contrast at both maxGain=0.9 and maxGain=0.85
    const db = (hi: number, lo: number) => 20 * Math.log10(hi / lo);
    expect(db(gains90[6]!, gains90[2]!)).toBeGreaterThanOrEqual(12);
    expect(db(gains90[6]!, gains90[1]!)).toBeGreaterThanOrEqual(17);
    expect(db(gains90[7]!, gains90[0]!)).toBeGreaterThanOrEqual(22.5);
    expect(db(gains85[6]!, gains85[2]!)).toBeGreaterThanOrEqual(12);
    expect(db(gains85[6]!, gains85[1]!)).toBeGreaterThanOrEqual(17);
    expect(db(gains85[7]!, gains85[0]!)).toBeGreaterThanOrEqual(22.5);

    // Edge guards & fractional monotonicity
    for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(velocityToMusicalGain(bad, 0.9)).toBe(0.001);
      expect(velocityToBrightnessScale(bad)).toBe(0.45);
    }
    expect(velocityToMusicalGain(150, 0.9)).toBe(0.9);
    expect(velocityToMusicalGain(127, 2.0)).toBe(1);
    expect(velocityToMusicalGain(127, 0)).toBe(0.001);
    expect(velocityToMusicalGain(127, -1)).toBe(0.001);
    expect(velocityToMusicalGain(0.25, 0.9)).toBeCloseTo(0.027003, 6);
    expect(velocityToMusicalGain(0.95, 0.9)).toBeCloseTo(0.027049, 6);
    expect(velocityToMusicalGain(0.95, 0.9)).toBeGreaterThan(velocityToMusicalGain(0.25, 0.9));

    // Brightness scale monotonicity & ratio
    const bScales = [0, ...markings].map((v) => velocityToBrightnessScale(v));
    for (let i = 1; i < bScales.length; i++) {
      expect(bScales[i]!).toBeGreaterThan(bScales[i - 1]!);
    }
    expect(velocityToBrightnessScale(150)).toBe(1.25);
    expect(velocityToBrightnessScale(116) / velocityToBrightnessScale(54)).toBeGreaterThan(1.4);
    expect(velocityToBrightnessScale(127) / velocityToBrightnessScale(26)).toBeCloseTo(1.947253, 4);

    // StudioExpressionProfile delegation
    const choirProfile = StudioExpressionProfile.forFamily("choir");
    for (const v of [38, 54, 86, 116, 127]) {
      expect(choirProfile.computeLinearGain(v)).toBe(velocityToMusicalGain(v, 0.9));
    }
  });

  it("AC-6: applies musical gain, velocity brightness, hairpin LPF ramps, clamping, and zero-ramp guards on live voices", async () => {
    const env = createVoiceAudioEnv();
    const loader = new FetchWebAudioSampleLoader(env.session, {
      audioBaseUrl: "./audio",
      silenceThresholdDb: -54,
      maxLeadingTrimMs: 45,
      fetchFn: vi.fn(async () => ({
        ok: true,
        status: 200,
        arrayBuffer: async () => new ArrayBuffer(8),
      })) as unknown as typeof fetch,
    });
    await loader.ensurePianoZonesDecoded([66], 250);
    await loader.ensureVocalZonesDecoded([72], 250);

    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_s", "soprano");
    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);

    // Non-timbre Hybrid path: filter-free + musical gain (0.9)
    const bqBeforeLeg = env.createdBiquads.length;
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_leg", instrument: "piano", velocity: 38, endVelocity: 116 }));
    expect(env.createdBiquads.length).toBe(bqBeforeLeg);
    const legGain = env.createdGains.at(-1)!;
    expect(legGain.gain.setValueAtTime).toHaveBeenCalledWith(velocityToMusicalGain(38, 0.9), 5.2);
    expect(legGain.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityToMusicalGain(116, 0.9), 6.2);

    // Timbre-configured Hybrid path: musical gain (0.9) + hairpin LPF ramp + envelope-last
    const choirTimbre: PartTimbrePlan = {
      partId: "p_s",
      presetId: "choir-aah",
      basePresetId: "choir-aah",
      instrument: "vocal",
      midiProgram: 52,
      brightnessPct: 50,
      attackMs: 30,
      releaseMs: 180,
      vibratoDepthCents: 10,
      vibratoRateTenthsHz: 50,
      warmthPct: 30,
      vowelMorphPct: 0,
    };
    const bqBeforeTimbre = env.createdBiquads.length;
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_hyb_hairpin", timbre: choirTimbre, velocity: 38, endVelocity: 116 }));
    const hybLpf = env.createdBiquads[bqBeforeTimbre]!;
    const baseFreq = 440 * Math.pow(2, (67 - 69) / 12);
    const expectedHybBase = computeBrightnessFilter(baseFreq, BUILTIN_TIMBRE_PRESETS["choir-aah"].recipe, 50).cutoffHz;
    const expectedHybStart = Math.max(200, Math.min(18000, expectedHybBase * velocityToBrightnessScale(38)));
    const expectedHybEnd = Math.max(200, Math.min(18000, expectedHybBase * velocityToBrightnessScale(116)));
    expect(hybLpf.frequency.setValueAtTime).toHaveBeenCalledWith(expectedHybStart, 5.2);
    expect(hybLpf.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(expectedHybEnd, 6.2);
    const hybEnv = env.createdGains.at(-1)!;
    expect(hybEnv.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityToMusicalGain(38, 0.9), 5.23);
    expect(hybEnv.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityToMusicalGain(116, 0.9), 6.2);

    // Hybrid zero-ramp guards: equal velocity & zero duration
    const bqBeforeFlat = env.createdBiquads.length;
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_hyb_flat", timbre: choirTimbre, velocity: 86, endVelocity: 86 }));
    expect(env.createdBiquads[bqBeforeFlat]!.frequency.linearRampToValueAtTime).not.toHaveBeenCalled();

    const bqBeforeZero = env.createdBiquads.length;
    hybrid.scheduleNote(makeNoteCmd({ voiceId: "v_hyb_zero", timbre: choirTimbre, velocity: 38, endVelocity: 116, durationSec: 0 }));
    expect(env.createdBiquads[bqBeforeZero]!.frequency.linearRampToValueAtTime).not.toHaveBeenCalled();

    // SynthFallbackVoiceAdapter: timbre + legacy hairpin LPF ramps + clamps + zero-ramp guards
    const synth = new SynthFallbackVoiceAdapter(env.session, mixBus, 0.015);
    const bqBeforeSynthLeg = env.createdBiquads.length;
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_s_leg", instrument: "piano", velocity: 54, endVelocity: 116 }));
    const sLegLpf = env.createdBiquads[bqBeforeSynthLeg]!;
    const sLegBase = Math.min(8000, baseFreq * SYNTH_TIMBRES.piano.lpfMult);
    expect(sLegLpf.frequency.setValueAtTime).toHaveBeenCalledWith(
      Math.max(200, Math.min(18000, sLegBase * velocityToBrightnessScale(54))),
      5.2
    );
    expect(sLegLpf.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(
      Math.max(200, Math.min(18000, sLegBase * velocityToBrightnessScale(116))),
      6.2
    );
    expect(env.createdGains.at(-1)!.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityToMusicalGain(54, 0.85), 5.205);

    // Upper clamp [200, 18000] Hz
    const bqBeforeClamp = env.createdBiquads.length;
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_s_hi", instrument: "organ", midiPitch: 108, velocity: 127, endVelocity: 127 }));
    expect(env.createdBiquads[bqBeforeClamp]!.frequency.value).toBeLessThanOrEqual(18000);
    expect(env.createdBiquads[bqBeforeClamp]!.frequency.linearRampToValueAtTime).not.toHaveBeenCalled();

    // Lower clamp [200, 18000] Hz on very low pitch
    const bqBeforeLow = env.createdBiquads.length;
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_s_lo", instrument: "brass", midiPitch: 21, velocity: 26, endVelocity: 26 }));
    expect(env.createdBiquads[bqBeforeLow]!.frequency.value).toBeGreaterThanOrEqual(200);

    // Synth zero-duration guard
    const bqBeforeSZero = env.createdBiquads.length;
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_s_zero", instrument: "strings", velocity: 38, endVelocity: 116, durationSec: 0 }));
    expect(env.createdBiquads[bqBeforeSZero]!.frequency.linearRampToValueAtTime).not.toHaveBeenCalled();

    hybrid.stopAll(0.015);
    synth.stopAll(0.015);
  });

  it("AC-7: renders intra-stem dynamic contrast, hairpin brightness swell, and 8kHz Nyquist safety offline", () => {
    const decodePcm = (wavBytes: Uint8Array) => {
      const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
      const sr = view.getUint32(24, true);
      const frames = view.getUint32(40, true) / 4;
      const mono = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        mono[i] = view.getInt16(44 + i * 4, true) / 32768;
      }
      return { sr, mono };
    };
    const windowRms = (samples: Float32Array, start: number, end: number) => {
      let sum = 0;
      const s = Math.max(0, Math.floor(start));
      const e = Math.min(samples.length, Math.floor(end));
      for (let i = s; i < e; i++) sum += samples[i]! * samples[i]!;
      return Math.sqrt(sum / Math.max(1, e - s));
    };
    const hfEnergyRatio = (samples: Float32Array, start: number, end: number) => {
      let diffSq = 0;
      let totalSq = 0;
      const s = Math.max(1, Math.floor(start));
      const e = Math.min(samples.length, Math.floor(end));
      for (let i = s; i < e; i++) {
        const d = samples[i]! - samples[i - 1]!;
        diffSq += d * d;
        totalSq += samples[i]! * samples[i]!;
      }
      return totalSq > 0 ? diffSq / totalSq : 0;
    };

    const makeStemPlan = (
      specs: ReadonlyArray<{ eventId: string; startSec: number; durationSec: number; velocity: number; endVelocity: number }>,
      totalDurationSec: number
    ): PlaybackPlan => ({
      scoreRevision: 1,
      tempoBpm: 120,
      totalDurationBeat: { num: 4, den: 1 },
      totalDurationSec,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 4, den: 1 },
          startSec: 0,
          durationSec: totalDurationSec,
          beatDurationSec: 0.5,
        },
      ],
      playheadSpans: (() => {
        const spans: PlaybackPlan["playheadSpans"][number][] = [];
        let cursor = 0;
        for (const s of specs) {
          if (s.startSec > cursor + 1e-6) {
            spans.push({
              eventId: `rest_${spans.length}`,
              partId: "p_s",
              staffId: "s_s",
              measureId: "m_1",
              startBeat: { num: 0, den: 1 },
              durationBeat: { num: 1, den: 1 },
              startSec: cursor,
              durationSec: s.startSec - cursor,
            });
          }
          spans.push({
            eventId: s.eventId,
            partId: "p_s",
            staffId: "s_s",
            measureId: "m_1",
            startBeat: { num: 0, den: 1 },
            durationBeat: { num: 1, den: 1 },
            startSec: s.startSec,
            durationSec: s.durationSec,
          });
          cursor = s.startSec + s.durationSec;
        }
        if (totalDurationSec > cursor + 1e-6) {
          spans.push({
            eventId: `rest_end`,
            partId: "p_s",
            staffId: "s_s",
            measureId: "m_1",
            startBeat: { num: 0, den: 1 },
            durationBeat: { num: 1, den: 1 },
            startSec: cursor,
            durationSec: totalDurationSec - cursor,
          });
        }
        return spans;
      })(),
      events: specs.map((s) => ({
        eventId: s.eventId,
        partId: "p_s",
        staffId: "s_s",
        voiceSlot: 0,
        measureId: "m_1",
        instrument: "strings",
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: s.startSec,
        durationSec: s.durationSec,
        timingOffsetUs: 0,
        midiPitch: 64,
        velocity: s.velocity,
        endVelocity: s.endVelocity,
      })),
    });

    const exporter = new PureStemExporter();
    // Intra-stem p (54) vs ff (116) — defeats 0.92 peak normalization
    const pVsFf = exporter.renderStem({
      sampleRate: 22050,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      plan: makeStemPlan(
        [
          { eventId: "e_p", startSec: 0.0, durationSec: 0.5, velocity: 54, endVelocity: 54 },
          { eventId: "e_ff", startSec: 1.0, durationSec: 0.5, velocity: 116, endVelocity: 116 },
        ],
        1.8
      ),
    });
    const decodedPFf = decodePcm(pVsFf.wavBytes);
    const rmsP = windowRms(decodedPFf.mono, 0.1 * 22050, 0.45 * 22050);
    const rmsFf = windowRms(decodedPFf.mono, 1.1 * 22050, 1.45 * 22050);
    expect(20 * Math.log10(rmsFf / rmsP)).toBeGreaterThanOrEqual(12);

    // Intra-stem pp (38) vs ff (116)
    const ppVsFf = exporter.renderStem({
      sampleRate: 22050,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      plan: makeStemPlan(
        [
          { eventId: "e_pp", startSec: 0.0, durationSec: 0.5, velocity: 38, endVelocity: 38 },
          { eventId: "e_ff2", startSec: 1.0, durationSec: 0.5, velocity: 116, endVelocity: 116 },
        ],
        1.8
      ),
    });
    const decodedPpFf = decodePcm(ppVsFf.wavBytes);
    const rmsPp = windowRms(decodedPpFf.mono, 0.1 * 22050, 0.45 * 22050);
    const rmsFf2 = windowRms(decodedPpFf.mono, 1.1 * 22050, 1.45 * 22050);
    expect(20 * Math.log10(rmsFf2 / rmsPp)).toBeGreaterThanOrEqual(17);

    // Hairpin crescendo swell (38 -> 116) over 1.2s
    const crescendo = exporter.renderStem({
      sampleRate: 22050,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      plan: makeStemPlan(
        [{ eventId: "e_cresc", startSec: 0.0, durationSec: 1.2, velocity: 38, endVelocity: 116 }],
        1.4
      ),
    });
    const decCresc = decodePcm(crescendo.wavBytes);
    const firstHalfRms = windowRms(decCresc.mono, 0.1 * 22050, 0.4 * 22050);
    const secondHalfRms = windowRms(decCresc.mono, 0.8 * 22050, 1.15 * 22050);
    expect(20 * Math.log10(secondHalfRms / firstHalfRms)).toBeGreaterThanOrEqual(8);
    expect(hfEnergyRatio(decCresc.mono, 0.8 * 22050, 1.15 * 22050)).toBeGreaterThan(
      hfEnergyRatio(decCresc.mono, 0.1 * 22050, 0.4 * 22050)
    );

    // 8000 Hz Nyquist safety & extreme cutoff clamping (high sfz + low ppp)
    const preset = BUILTIN_TIMBRE_PRESETS["bowed-strings"];
    const recipe = resolveSynthTimbreRecipe(preset.id, "strings");
    const makeDirectNote = (cutoffHz: number, lpfHz: number, velocity: number, durSec: number): SlicedRenderNote => ({
      partId: "p_s",
      instrument: "strings",
      midiPitch: 84,
      onsetSec: 0,
      durSec,
      releaseSec: 0.1,
      velocity,
      endVelocity: velocity,
      mixTarget: { partId: "p_s", partMixGain: 1, vocalSendGain: 0, pianoSendGain: 1 },
      stage: { pan: 0, depthGainLinear: 1, lpfHz },
      recipe,
      brightness: { cutoffHz, q: 0.9 },
      adsr: computeAdsrTimings(preset.attackMs, preset.releaseMs, Math.max(0.01, durSec)),
      warmth: computeWarmthDetune(recipe, preset.warmthPct),
      vibrato: computeVibratoParams(0, 0),
      formants: null,
    });

    const buf8k = StereoPcmBuffer.allocate(4000, 8000);
    synthesizeNoteIntoBuffer(buf8k, makeDirectNote(12000, 12000, 127, 0.25));
    synthesizeNoteIntoBuffer(buf8k, makeDirectNote(20, 12000, 26, 0.25));
    synthesizeNoteIntoBuffer(buf8k, makeDirectNote(4000, 3000, 127, 0));
    for (let i = 0; i < buf8k.frameCount; i++) {
      expect(Number.isFinite(buf8k.left[i]!)).toBe(true);
      expect(Number.isFinite(buf8k.right[i]!)).toBe(true);
    }
  });
});
