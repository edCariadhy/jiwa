import { describe, expect, it, vi } from "vitest";
import type { BuiltinTimbrePresetID, PartTimbrePlan, PlaybackPlan } from "../contracts";
import { buildAbideWithMeEightBarPlan, createPlaybackTestHarness } from "./__tests__/harness";
import { HybridAuditionVoiceAdapter } from "./adapters/auditionVoice";
import { HybridSampleVoiceAdapter } from "./adapters/hybridVoiceRenderer";
import { WebAudioPartMixBusAdapter } from "./adapters/partMixBus";
import { SYNTH_TIMBRES, SynthFallbackVoiceAdapter } from "./adapters/synthFallbackVoice";
import { WebAudioSessionAdapter } from "./adapters/webAudioSession";
import type { DecodedAudioAsset, SampleLoaderPort, ScheduledNoteCommand } from "./ports";
import { PlaybackDomainError } from "./core/errors";
import { HotSwapReconciler, SustainingVoiceLedger } from "./core/hotSwap";
import { DEFAULT_PART_MIX_POLICY } from "./core/mixAndStage";
import { buildBusAndMixEffects } from "./core/sessionHelpers";
import { velocityToBrightnessScale, velocityToMusicalGain } from "./core/studioExpression";
import {
  BUILTIN_TIMBRE_PRESETS,
  TimbreProfileVO,
  computeAdsrTimings,
  computeBrightnessFilter,
  computeTimbreSignature,
  computeVibratoParams,
  computeWarmthDetune,
  interpolateVowelFormants,
  shouldUseSampleLayerForTimbre,
} from "./core/timbrePresets";
import { ValidatedPlaybackPlan } from "./core/validatedPlan";

const ALL_14_PRESETS: readonly BuiltinTimbrePresetID[] = [
  "choir-aah",
  "choir-ooh",
  "choir-eeh",
  "choir-hum",
  "grand-piano",
  "felt-piano",
  "electric-piano",
  "bowed-strings",
  "pizzicato-strings",
  "clarinet",
  "flute",
  "oboe",
  "french-horn",
  "pipe-organ",
];

function makeTimbrePlan(
  presetId: BuiltinTimbrePresetID,
  overrides?: Partial<PartTimbrePlan>
): PartTimbrePlan {
  const spec = BUILTIN_TIMBRE_PRESETS[presetId];
  return {
    partId: "p_s",
    presetId: spec.id,
    basePresetId: spec.id,
    instrument: spec.instrument,
    midiProgram: spec.midiProgram,
    brightnessPct: spec.brightnessPct,
    attackMs: spec.attackMs,
    releaseMs: spec.releaseMs,
    vibratoDepthCents: spec.vibratoDepthCents,
    vibratoRateTenthsHz: spec.vibratoRateTenthsHz,
    warmthPct: spec.warmthPct,
    vowelMorphPct: spec.vowelMorphPct,
    ...overrides,
  };
}

describe("WPD-01: pure 14-preset catalog, DSP curves, and 4-vowel formants", () => {
  it("FIX-AC4-01: resolves all 14 built-in presets with exact Go parity defaults and recipes", () => {
    expect(Object.keys(BUILTIN_TIMBRE_PRESETS).sort()).toEqual([...ALL_14_PRESETS].sort());

    const expectedRecipes: Record<
      BuiltinTimbrePresetID,
      readonly [string, string, number, number, number, number, number]
    > = {
      "choir-aah": ["sawtooth", "triangle", 9, 0.45, 5.0, 1.1, 0.88],
      "choir-ooh": ["triangle", "sine", 8, 0.5, 3.6, 1.2, 0.9],
      "choir-eeh": ["sawtooth", "sawtooth", 10, 0.4, 7.0, 1.4, 0.86],
      "choir-hum": ["sine", "triangle", 5, 0.55, 2.6, 0.9, 0.92],
      "grand-piano": ["triangle", "sawtooth", 4, 0.35, 8.0, 0.8, 0.22],
      "felt-piano": ["sine", "triangle", 6, 0.48, 3.2, 0.7, 0.18],
      "electric-piano": ["sine", "triangle", 7, 0.42, 6.0, 1.3, 0.3],
      "bowed-strings": ["sawtooth", "sawtooth", 14, 0.65, 6.0, 1.0, 0.9],
      "pizzicato-strings": ["triangle", "sawtooth", 5, 0.35, 7.0, 1.2, 0.08],
      clarinet: ["square", "triangle", 4, 0.3, 4.5, 1.1, 0.85],
      flute: ["sine", "triangle", 3, 0.25, 6.5, 0.9, 0.88],
      oboe: ["sawtooth", "square", 4, 0.38, 7.5, 1.8, 0.86],
      "french-horn": ["sawtooth", "triangle", 6, 0.45, 4.2, 1.3, 0.84],
      "pipe-organ": ["sawtooth", "square", 3, 0.55, 8.5, 0.8, 0.98],
    };

    for (const id of ALL_14_PRESETS) {
      const spec = BUILTIN_TIMBRE_PRESETS[id];
      const vo = TimbreProfileVO.fromDTO(makeTimbrePlan(id));
      expect(vo.recipe()).toMatchObject({
        osc1: expectedRecipes[id][0],
        osc2: expectedRecipes[id][1],
        baseDetuneCents: expectedRecipes[id][2],
        osc2Gain: expectedRecipes[id][3],
        lpfMult: expectedRecipes[id][4],
        lpfQ: expectedRecipes[id][5],
        sustainRatio: expectedRecipes[id][6],
      });
      expect(vo.signature()).toBe(computeTimbreSignature(spec && makeTimbrePlan(id)));
    }

    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("grand-piano"))).toBe(true);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("choir-aah"))).toBe(true);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("choir-ooh"))).toBe(true);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("choir-eeh"))).toBe(true);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("choir-hum"))).toBe(true);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("felt-piano"))).toBe(false);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("electric-piano"))).toBe(false);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("flute"))).toBe(false);
    expect(shouldUseSampleLayerForTimbre(makeTimbrePlan("bowed-strings"))).toBe(false);
  });

  it("FIX-AC4-02: computes monotonic brightness LPF, clamped ADSR, gated LFO, and orthogonal warmth", () => {
    const recipe = BUILTIN_TIMBRE_PRESETS["choir-aah"].recipe;

    // Brightness curve at 440 Hz (baseHz = 2200)
    const b0 = computeBrightnessFilter(440, recipe, 0);
    const b25 = computeBrightnessFilter(440, recipe, 25);
    const b50 = computeBrightnessFilter(440, recipe, 50);
    const b75 = computeBrightnessFilter(440, recipe, 75);
    const b100 = computeBrightnessFilter(440, recipe, 100);
    expect(b0.cutoffHz).toBeCloseTo(550, 3);
    expect(b50.cutoffHz).toBeCloseTo(2200, 3);
    expect(b100.cutoffHz).toBeCloseTo(8800, 3);
    expect(b0.cutoffHz).toBeLessThan(b25.cutoffHz);
    expect(b25.cutoffHz).toBeLessThan(b50.cutoffHz);
    expect(b50.cutoffHz).toBeLessThan(b75.cutoffHz);
    expect(b75.cutoffHz).toBeLessThan(b100.cutoffHz);

    // Clamps low and high frequencies and Q
    expect(computeBrightnessFilter(20, recipe, 0).cutoffHz).toBeGreaterThanOrEqual(120);
    expect(computeBrightnessFilter(4000, BUILTIN_TIMBRE_PRESETS["pipe-organ"].recipe, 100).cutoffHz).toBe(18000);
    expect(b0.q).toBeGreaterThanOrEqual(0.5);
    expect(b100.q).toBeLessThanOrEqual(8.0);

    // ADSR timings + short-note clamp + gain floor
    const longEnv = computeAdsrTimings(200, 300, 1.0);
    expect(longEnv.attackSec).toBeCloseTo(0.2, 5);
    expect(longEnv.releaseSec).toBeCloseTo(0.3, 5);
    expect(longEnv.gainFloor).toBe(0.0001);

    const shortEnv = computeAdsrTimings(500, 100, 0.05);
    expect(shortEnv.attackSec).toBeCloseTo(0.03, 5);
    expect(shortEnv.gainFloor).toBe(0.0001);

    // Vibrato LFO gating
    expect(computeVibratoParams(0, 55).enabled).toBe(false);
    expect(computeVibratoParams(20, 0).enabled).toBe(false);
    const vibOn = computeVibratoParams(20, 55);
    expect(vibOn).toEqual({ enabled: true, depthCents: 20, rateHz: 5.5 });

    // Warmth detune & orthogonality
    const w0 = computeWarmthDetune(recipe, 0);
    const w100 = computeWarmthDetune(recipe, 100);
    expect(w0.detuneCents).toBeCloseTo(recipe.baseDetuneCents * 0.4, 5);
    expect(w100.detuneCents).toBeCloseTo(recipe.baseDetuneCents * 1.6, 5);
    expect(w0.osc2Gain).toBeGreaterThanOrEqual(0.05);
    expect(w100.osc2Gain).toBeLessThanOrEqual(1.0);

    const voDarkWarm = TimbreProfileVO.fromDTO(
      makeTimbrePlan("choir-aah", { brightnessPct: 20, warmthPct: 90 })
    );
    const voBrightWarm = TimbreProfileVO.fromDTO(
      makeTimbrePlan("choir-aah", { brightnessPct: 80, warmthPct: 90 })
    );
    const voDarkCool = TimbreProfileVO.fromDTO(
      makeTimbrePlan("choir-aah", { brightnessPct: 20, warmthPct: 10 })
    );
    expect(voDarkWarm.computeWarmth()).toEqual(voBrightWarm.computeWarmth());
    expect(voDarkWarm.computeBrightnessFilter(440)).toEqual(voDarkCool.computeBrightnessFilter(440));
  });

  it("FIX-AC4-03: interpolates 4-vowel formant continuum anchors, midpoint, and clamps out-of-range inputs", () => {
    const hum = interpolateVowelFormants(0);
    const ooh = interpolateVowelFormants(33);
    const aah = interpolateVowelFormants(67);
    const eeh = interpolateVowelFormants(100);
    const mid = interpolateVowelFormants(50);

    expect(hum.map((b) => b.frequencyHz)).toEqual([280, 900, 2200]);
    expect(ooh.map((b) => b.frequencyHz)).toEqual([325, 700, 2530]);
    expect(aah.map((b) => b.frequencyHz)).toEqual([730, 1090, 2440]);
    expect(eeh.map((b) => b.frequencyHz)).toEqual([270, 2290, 3010]);
    expect(hum.map((b) => b.q)).toEqual([5.0, 7.0, 9.0]);
    expect(hum.map((b) => b.gainLinear)).toEqual([1.0, 0.7, 0.45]);

    expect(mid[0].frequencyHz).toBeCloseTo(527.5, 5);
    expect(mid[1].frequencyHz).toBeCloseTo(895, 5);
    expect(mid[2].frequencyHz).toBeCloseTo(2485, 5);

    expect(interpolateVowelFormants(-25)).toEqual(hum);
    expect(interpolateVowelFormants(150)).toEqual(eeh);
  });
});

describe("WPD-02: optional partTimbres validation & ValidatedPlaybackPlan integration", () => {
  it("FIX-AC7-01: accepts legacy plans omitting partTimbres with undefined timbre lookup", () => {
    const legacyPlan: PlaybackPlan = buildAbideWithMeEightBarPlan(1, 96);
    expect(legacyPlan.partTimbres).toBeUndefined();
    const validated = ValidatedPlaybackPlan.fromDTO(legacyPlan);
    expect(validated.timbreForPart("p_s")).toBeUndefined();
    expect(validated.timbreProfileForPart("p_s")).toBeUndefined();
    expect(validated.partTimbreEntries()).toEqual([]);
  });

  it("FIX-AC7-01b: stores valid partTimbres and informs PartProfileResolver instrument family", () => {
    const base = buildAbideWithMeEightBarPlan(1, 96);
    const plan: PlaybackPlan = {
      ...base,
      partTimbres: [
        makeTimbrePlan("choir-aah", { partId: "p_s" }),
        makeTimbrePlan("flute", { partId: "p_a" }),
        makeTimbrePlan("pizzicato-strings", { partId: "p_b" }),
      ],
    };
    const validated = ValidatedPlaybackPlan.fromDTO(plan);
    expect(validated.timbreForPart("p_s")?.presetId).toBe("choir-aah");
    expect(validated.timbreProfileForPart("p_a")?.signature()).toBe(
      computeTimbreSignature(makeTimbrePlan("flute", { partId: "p_a" }))
    );
    expect(validated.partTimbreEntries()).toHaveLength(3);
    const profiles = validated.partProfiles();
    expect(profiles.find((pr) => pr.partId === "p_a")?.instrument).toBe("woodwind");
    expect(profiles.find((pr) => pr.partId === "p_b")?.instrument).toBe("strings");
  });

  it("FIX-AC7-02: rejects all 12 invalid partTimbres mutant cases with ErrInvalidPlaybackPlan", () => {
    const base = buildAbideWithMeEightBarPlan(1, 96);
    const expectRejected = (partTimbres: unknown) => {
      expect(() =>
        ValidatedPlaybackPlan.fromDTO({ ...base, partTimbres: partTimbres as PartTimbrePlan[] })
      ).toThrowError(PlaybackDomainError);
      try {
        ValidatedPlaybackPlan.fromDTO({ ...base, partTimbres: partTimbres as PartTimbrePlan[] });
      } catch (err) {
        expect((err as PlaybackDomainError).code).toBe("ErrInvalidPlaybackPlan");
      }
    };

    expectRejected("not-an-array");
    expectRejected([makeTimbrePlan("choir-aah", { partId: "" })]); // V1
    expectRejected([makeTimbrePlan("choir-aah", { partId: "P1" }), makeTimbrePlan("flute", { partId: "P1" })]); // V2
    expectRejected([makeTimbrePlan("choir-aah", { presetId: "" })]); // V3
    expectRejected([makeTimbrePlan("choir-aah", { instrument: "laser-harp" as PartTimbrePlan["instrument"] })]); // V4
    expectRejected([makeTimbrePlan("choir-aah", { midiProgram: 0 })]); // V5 low
    expectRejected([makeTimbrePlan("choir-aah", { midiProgram: 129 })]); // V5 high
    expectRejected([makeTimbrePlan("choir-aah", { brightnessPct: -1 })]); // V6
    expectRejected([makeTimbrePlan("choir-aah", { brightnessPct: 101 })]);
    expectRejected([makeTimbrePlan("choir-aah", { brightnessPct: 50.5 })]);
    expectRejected([makeTimbrePlan("choir-aah", { attackMs: 0 })]); // V7
    expectRejected([makeTimbrePlan("choir-aah", { attackMs: 501 })]);
    expectRejected([makeTimbrePlan("choir-aah", { releaseMs: 9 })]); // V8
    expectRejected([makeTimbrePlan("choir-aah", { releaseMs: 2001 })]);
    expectRejected([makeTimbrePlan("choir-aah", { vibratoDepthCents: -1 })]); // V9
    expectRejected([makeTimbrePlan("choir-aah", { vibratoDepthCents: 51 })]);
    expectRejected([makeTimbrePlan("choir-aah", { vibratoRateTenthsHz: -1 })]); // V10
    expectRejected([makeTimbrePlan("choir-aah", { vibratoRateTenthsHz: 101 })]);
    expectRejected([makeTimbrePlan("choir-aah", { warmthPct: -1 })]); // V11
    expectRejected([makeTimbrePlan("choir-aah", { warmthPct: 101 })]);
    expectRejected([makeTimbrePlan("choir-aah", { warmthPct: Number.NaN })]);
    expectRejected([makeTimbrePlan("choir-aah", { vowelMorphPct: -1 })]); // V12
    expectRejected([makeTimbrePlan("choir-aah", { vowelMorphPct: 101 })]);
    expectRejected([makeTimbrePlan("choir-aah", { vowelMorphPct: 66.7 })]);
  });
});

describe("WPD-03: segregated TimbreFormantBusPort, hot-swap diffing & player wiring", () => {
  it("FIX-AC7-03: reconciles timbreSignature (A: unchanged, B: preset swap, C: single slider change)", () => {
    const base = buildAbideWithMeEightBarPlan(1, 96);
    const choirAah = makeTimbrePlan("choir-aah", { partId: "p_s" });
    const flute = makeTimbrePlan("flute", { partId: "p_s" });
    const brighterAah = makeTimbrePlan("choir-aah", { partId: "p_s", brightnessPct: 75 });
    const morphedAah = makeTimbrePlan("choir-aah", { partId: "p_s", vowelMorphPct: 33 });
    const progAah = makeTimbrePlan("choir-aah", { partId: "p_s", midiProgram: 54 });

    const ledger = SustainingVoiceLedger.empty().record([
      {
        voiceId: "v_s_1",
        eventId: "e_p_s_1_1",
        partId: "p_s",
        staffId: "s_s",
        voiceSlot: 0,
        instrument: "vocal",
        midiPitch: 67,
        startSongSec: 0,
        endSongSec: 2.5,
        audioStartSec: 10.0,
        audioEndSec: 12.5,
        timbreSignature: computeTimbreSignature(choirAah),
      },
    ]);
    const reconciler = new HotSwapReconciler();

    // Subcase A: identical timbre -> keep voice, zero fadeOut
    const samePlan = ValidatedPlaybackPlan.fromDTO({ ...base, partTimbres: [choirAah] });
    const recA = reconciler.reconcile(ledger, samePlan, 1.0, 1.0, 11.0, false);
    expect(recA.fadeOutIds).toEqual([]);
    expect(recA.keepIds.has("v_s_1")).toBe(true);

    // Subcase B: preset swap choir-aah -> flute -> fadeOut
    const flutePlan = ValidatedPlaybackPlan.fromDTO({
      ...base,
      scoreRevision: 2,
      partTimbres: [flute],
      events: base.events.map((ev) => (ev.partId === "p_s" ? { ...ev, instrument: "woodwind" } : ev)),
    });
    const recB = reconciler.reconcile(ledger, flutePlan, 1.0, 1.0, 11.0, false);
    expect(recB.fadeOutIds).toEqual(["v_s_1"]);

    // Subcase C: single shaping slider or midiProgram change -> fadeOut
    for (const mutated of [brighterAah, morphedAah, progAah]) {
      const next = ValidatedPlaybackPlan.fromDTO({ ...base, scoreRevision: 2, partTimbres: [mutated] });
      const recC = reconciler.reconcile(ledger, next, 1.0, 1.0, 11.0, false);
      expect(recC.fadeOutIds).toEqual(["v_s_1"]);
    }
  });

  it("FIX-AC7-03b: emits 15ms FadeOutVoice and live ApplyTimbreFormants on hot-swap via WebAudioPlayer", async () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    const base = buildAbideWithMeEightBarPlan(1, 96);
    const plan1: PlaybackPlan = {
      ...base,
      partTimbres: [makeTimbrePlan("choir-aah", { partId: "p_s" })],
    };
    const plan2: PlaybackPlan = {
      ...base,
      scoreRevision: 2,
      partTimbres: [makeTimbrePlan("choir-aah", { partId: "p_s", brightnessPct: 88, vowelMorphPct: 100 })],
    };

    h.player.loadPlan(plan1);
    expect(h.appliedTimbreFormants.some((u) => u.partId === "p_s" && u.timbre?.presetId === "choir-aah")).toBe(true);

    await h.player.play(0);
    h.appliedTimbreFormants.length = 0;
    h.player.hotSwapPlan(plan2);
    h.advanceTime(0.65);
    h.tickLookahead();
    h.tickPlayhead();

    expect(h.fadedOutVoices.some((f) => Math.abs(f.fadeSec - 0.015) < 1e-6)).toBe(true);
    expect(
      h.appliedTimbreFormants.some(
        (u) => u.partId === "p_s" && u.timbre?.brightnessPct === 88 && u.timbre?.vowelMorphPct === 100
      )
    ).toBe(true);
    h.player.dispose();
  });

  it("FIX-AC8-01: supports 1-arg, 2-arg, and 3-arg timbre-aware auditionChord calls", () => {
    const h = createPlaybackTestHarness({ forceSynth: true });
    const flute = makeTimbrePlan("flute", { partId: "p_s" });

    h.player.auditionChord([60, 64, 67]);
    h.player.auditionChord([60, 64, 67], "soprano");
    h.player.auditionChord([60, 64, 67], "soprano", flute);

    expect(h.auditionCalls).toHaveLength(3);
    expect(h.auditionCalls[0]![0]!.timbre).toBeUndefined();
    expect(h.auditionCalls[1]![0]!.role).toBe("soprano");
    expect(h.auditionCalls[1]![0]!.timbre).toBeUndefined();
    expect(h.auditionCalls[2]![0]!.timbre).toEqual(flute);
    h.player.dispose();
  });
});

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

function createFakeAudioEnv(opts?: { includeDetuneOnBufferSource?: boolean }) {
  const createdGains: Array<{
    gain: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const createdBiquads: Array<{
    type: BiquadFilterType;
    frequency: ReturnType<typeof createFakeParam>;
    Q: ReturnType<typeof createFakeParam>;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const createdOscillators: Array<{
    type: OscillatorType;
    frequency: ReturnType<typeof createFakeParam>;
    detune: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    stopCount: number;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];
  const createdSources: Array<{
    buffer: AudioBuffer | null;
    loop: boolean;
    loopStart: number;
    loopEnd: number;
    playbackRate: ReturnType<typeof createFakeParam>;
    detune?: ReturnType<typeof createFakeParam>;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    onended: (() => void) | null;
    stopCount: number;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
  }> = [];

  const ctx = {
    state: "running" as AudioContextState,
    currentTime: 5.0,
    destination: {} as AudioDestinationNode,
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createGain: vi.fn(() => {
      const g = { gain: createFakeParam(1), connect: vi.fn(), disconnect: vi.fn() };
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
        ...(opts?.includeDetuneOnBufferSource === false ? {} : { detune: createFakeParam(0) }),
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
  return { ctx, session, createdGains, createdBiquads, createdOscillators, createdSources };
}

function makeFakeAsset(kind: "piano" | "vocal", zoneId: 42 | 60 | 66 | 72): DecodedAudioAsset {
  return {
    kind,
    zoneId,
    sampleRate: 22050,
    durationSec: 1.0,
    trimmedLeadingSamples: 0,
    loopStartSec: 0,
    loopEndSec: 1.0,
    audioBuffer: { numberOfChannels: 1, length: 22050, sampleRate: 22050, duration: 1.0 } as AudioBuffer,
  };
}

function makeLoader(assets: Partial<Record<"piano" | "vocal", DecodedAudioAsset>>): SampleLoaderPort {
  return {
    ensurePianoZonesDecoded: vi.fn(async () => ({ ok: true as const, decodedCount: 0, elapsedMs: 0 })),
    ensureVocalZonesDecoded: vi.fn(async () => ({ ok: true as const, decodedCount: 0, elapsedMs: 0 })),
    getDecodedAsset: (kind) => assets[kind],
    dispose: vi.fn(),
  };
}

function makeNoteCmd(overrides?: Partial<ScheduledNoteCommand>): ScheduledNoteCommand {
  return {
    voiceId: "v_1",
    eventId: "e_1",
    partId: "p_s",
    staffId: "s_s",
    voiceSlot: 0,
    instrument: "woodwind",
    midiPitch: 69,
    pianoRootMidi: 69,
    pianoPlaybackRate: 1,
    vocalRootMidi: 72,
    vocalPlaybackRate: 1,
    velocity: 90,
    endVelocity: 90,
    audioStartSec: 5.2,
    durationSec: 1.0,
    ...overrides,
  };
}

describe("WPD-04: synth, hybrid sample, and audition DSP adapters", () => {
  it("FIX-AC5-01: shapes SynthFallbackVoiceAdapter with dual osc, LPF, ADSR, warmth, gated LFO, and envelope-last gain", () => {
    const env = createFakeAudioEnv();
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_fl", "clarinet");
    const synth = new SynthFallbackVoiceAdapter(env.session, mixBus, 0.015);

    const flute = makeTimbrePlan("flute", {
      partId: "p_fl",
      vibratoDepthCents: 12,
      vibratoRateTenthsHz: 50,
      brightnessPct: 80,
      warmthPct: 40,
      attackMs: 30,
      releaseMs: 250,
    });
    const oscBefore = env.createdOscillators.length;
    const bqBefore = env.createdBiquads.length;
    synth.scheduleNote(makeNoteCmd({ voiceId: "v_fl_on", partId: "p_fl", timbre: flute }));

    const oscsOn = env.createdOscillators.slice(oscBefore);
    expect(oscsOn).toHaveLength(3);
    expect(oscsOn[0]!.type).toBe("sine");
    expect(oscsOn[1]!.type).toBe("triangle");
    expect(oscsOn[2]!.frequency.value).toBeCloseTo(5.0, 5);
    const lpf = env.createdBiquads.slice(bqBefore)[0]!;
    const expectedLpf = computeBrightnessFilter(440, BUILTIN_TIMBRE_PRESETS.flute.recipe, 80);
    expect(lpf.type).toBe("lowpass");
    expect(lpf.frequency.value).toBeCloseTo(
      Math.max(200, Math.min(18000, expectedLpf.cutoffHz * velocityToBrightnessScale(90))),
      2
    );
    const voiceEnv = env.createdGains.at(-1)!;
    expect(voiceEnv.gain.linearRampToValueAtTime).toHaveBeenCalledWith(velocityToMusicalGain(90, 0.85), 5.23);

    // LFO suppression when depth=0 or rate=0
    for (const suppressed of [
      makeTimbrePlan("flute", { partId: "p_fl", vibratoDepthCents: 0, vibratoRateTenthsHz: 50 }),
      makeTimbrePlan("flute", { partId: "p_fl", vibratoDepthCents: 12, vibratoRateTenthsHz: 0 }),
    ]) {
      const n0 = env.createdOscillators.length;
      synth.scheduleNote(makeNoteCmd({ voiceId: `v_sup_${n0}`, partId: "p_fl", timbre: suppressed }));
      expect(env.createdOscillators.slice(n0)).toHaveLength(2);
    }
    synth.stopAll(0.015);
  });

  it("FIX-AC5-02: preserves legacy 2-oscillator path with envelope-last gain when timbre is undefined", () => {
    const env = createFakeAudioEnv();
    const synth = new SynthFallbackVoiceAdapter(env.session, null, 0.015);
    for (const inst of Object.keys(SYNTH_TIMBRES) as Array<keyof typeof SYNTH_TIMBRES>) {
      const n0 = env.createdOscillators.length;
      synth.scheduleNote(makeNoteCmd({ voiceId: `v_leg_${inst}`, instrument: inst, timbre: undefined }));
      const oscs = env.createdOscillators.slice(n0);
      expect(oscs).toHaveLength(2);
      expect(oscs[0]!.type).toBe(SYNTH_TIMBRES[inst].osc1);
      expect(env.createdGains.at(-1)!.gain.setValueAtTime).toHaveBeenCalledWith(0.0001, 5.2);
    }
    synth.stopAll(0.015);
  });

  it("FIX-AC5-03: routes all 14 presets in HybridSampleVoiceAdapter and falls back cleanly on missing buffer", () => {
    const env = createFakeAudioEnv();
    const loader = makeLoader({
      piano: makeFakeAsset("piano", 66),
      vocal: makeFakeAsset("vocal", 72),
    });
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_s", "soprano");
    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);

    for (const presetId of ALL_14_PRESETS) {
      const t = makeTimbrePlan(presetId, { partId: "p_s" });
      const srcBefore = env.createdSources.length;
      const oscBefore = env.createdOscillators.length;
      const bqBefore = env.createdBiquads.length;
      hybrid.scheduleNote(
        makeNoteCmd({ voiceId: `v_hyb_${presetId}`, partId: "p_s", instrument: t.instrument, timbre: t })
      );
      if (shouldUseSampleLayerForTimbre(t)) {
        expect(env.createdSources.length - srcBefore).toBe(1);
        expect(env.createdBiquads.slice(bqBefore)[0]!.type).toBe("lowpass");
        const vibExpected = t.vibratoDepthCents > 0 && t.vibratoRateTenthsHz > 0 ? 1 : 0;
        expect(env.createdOscillators.length - oscBefore).toBe(vibExpected);
      } else {
        expect(env.createdSources.length - srcBefore).toBe(0);
        expect(env.createdOscillators.length - oscBefore).toBeGreaterThanOrEqual(2);
      }
    }

    // Missing buffer fallback -> delegates to synth without throwing
    const emptyLoader = makeLoader({});
    const fallbackHybrid = new HybridSampleVoiceAdapter(env.session, emptyLoader, mixBus, 0.015);
    const oscBefore = env.createdOscillators.length;
    expect(() =>
      fallbackHybrid.scheduleNote(
        makeNoteCmd({
          voiceId: "v_missing",
          partId: "p_s",
          instrument: "piano",
          timbre: makeTimbrePlan("grand-piano", { partId: "p_s" }),
        })
      )
    ).not.toThrow();
    expect(env.createdOscillators.length - oscBefore).toBeGreaterThanOrEqual(2);

    // Source without detune property still schedules sample cleanly
    const noDetuneEnv = createFakeAudioEnv({ includeDetuneOnBufferSource: false });
    const noDetuneBus = new WebAudioPartMixBusAdapter(noDetuneEnv.session);
    noDetuneBus.ensurePartBus("p_s", "soprano");
    const noDetuneHybrid = new HybridSampleVoiceAdapter(noDetuneEnv.session, loader, noDetuneBus, 0.015);
    expect(() =>
      noDetuneHybrid.scheduleNote(
        makeNoteCmd({
          voiceId: "v_nodet",
          partId: "p_s",
          instrument: "vocal",
          timbre: makeTimbrePlan("choir-aah", { partId: "p_s" }),
        })
      )
    ).not.toThrow();
    expect(noDetuneEnv.createdOscillators).toHaveLength(0);

    hybrid.stopAll(0.015);
    fallbackHybrid.stopAll(0.015);
    noDetuneHybrid.stopAll(0.015);
  });

  it("FIX-AC5-04: enforces idempotent single-stop and disconnects all nodes on onended", () => {
    const env = createFakeAudioEnv();
    const loader = makeLoader({ vocal: makeFakeAsset("vocal", 72) });
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    mixBus.ensurePartBus("p_s", "soprano");
    const hybrid = new HybridSampleVoiceAdapter(env.session, loader, mixBus, 0.015);

    hybrid.scheduleNote(
      makeNoteCmd({
        voiceId: "v_once",
        partId: "p_s",
        instrument: "vocal",
        timbre: makeTimbrePlan("choir-aah", { partId: "p_s" }),
      })
    );
    const src = env.createdSources[0]!;
    const lfo = env.createdOscillators[0]!;
    hybrid.fadeOutVoice("v_once", 5.4, 0.015);
    hybrid.fadeOutVoice("v_once", 5.4, 0.015);
    src.onended?.();
    // 1 initial scheduled stop + 1 fadeOut stop (second fadeOut blocked by stopped guard).
    expect(src.stopCount).toBe(2);
    expect(lfo.stopCount).toBe(2);
    expect(src.disconnect).toHaveBeenCalled();
    expect(lfo.disconnect).toHaveBeenCalled();
  });

  it("FIX-AC8-02: synthesizes timbre-aware auditionChord previews with LPF, ADSR, warmth, and gated LFO", () => {
    const env = createFakeAudioEnv();
    const loader = makeLoader({});
    const mixBus = new WebAudioPartMixBusAdapter(env.session);
    const audition = new HybridAuditionVoiceAdapter(env.session, loader, mixBus, 0.015);

    const fluteOn = makeTimbrePlan("flute", { vibratoDepthCents: 15, vibratoRateTenthsHz: 50 });
    const oscBefore = env.createdOscillators.length;
    const bqBefore = env.createdBiquads.length;
    audition.playChord([
      {
        midiPitch: 60,
        pianoRootMidi: 60,
        pianoPlaybackRate: 1,
        vocalRootMidi: 60,
        vocalPlaybackRate: 1,
        role: "soprano",
        velocity: 88,
        durationSec: 0.65,
        timbre: fluteOn,
      },
    ]);
    expect(env.createdOscillators.slice(oscBefore)).toHaveLength(3);
    expect(env.createdBiquads.slice(bqBefore).some((b) => b.type === "lowpass")).toBe(true);
    expect(audition.activeCount()).toBe(1);

    const fluteOff = makeTimbrePlan("flute", { vibratoDepthCents: 0, vibratoRateTenthsHz: 50 });
    const oscBefore2 = env.createdOscillators.length;
    audition.playChord([
      {
        midiPitch: 64,
        pianoRootMidi: 63,
        pianoPlaybackRate: 1,
        vocalRootMidi: 60,
        vocalPlaybackRate: 1,
        role: "soprano",
        velocity: 88,
        durationSec: 0.65,
        timbre: fluteOff,
      },
    ]);
    expect(env.createdOscillators.slice(oscBefore2)).toHaveLength(2);
    audition.stopAll(0.015);
    expect(audition.activeCount()).toBe(0);
  });
});

describe("WPD-05: live multi-vowel formant morphing & dynamic mix-bus switching", () => {
  it("FIX-AC6-01: morphs vocal formants in place with zero new BiquadFilter allocations", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session);
    bus.ensurePartBus("p_s", "soprano");
    const hum = makeTimbrePlan("choir-hum", { partId: "p_s", vowelMorphPct: 0 });
    const eeh = makeTimbrePlan("choir-eeh", { partId: "p_s", vowelMorphPct: 100 });

    bus.applyTimbreFormants("p_s", hum, 0.02);
    const bpsBefore = env.createdBiquads.filter((b) => b.type === "bandpass");
    expect(bpsBefore).toHaveLength(3);
    expect(bus.getPartTelemetry("p_s")?.activeFormantCount).toBe(3);

    bus.applyTimbreFormants("p_s", eeh, 0.02);
    const bpsAfter = env.createdBiquads.filter((b) => b.type === "bandpass");
    expect(bpsAfter).toHaveLength(3);
    expect(bpsAfter[0]!.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(270, 5.02);
    expect(bpsAfter[1]!.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(2290, 5.02);
    expect(bpsAfter[2]!.frequency.linearRampToValueAtTime).toHaveBeenCalledWith(3010, 5.02);
    expect(bus.getPartTelemetry("p_s")?.vowelMorphPct).toBe(100);
    bus.dispose();
  });

  it("FIX-AC6-01b: preserves Spotlight Lead Blend send gains (0.794 / 0.562) during in-place vocal morph and emits ApplyTimbreFormants before ApplyMix", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session);
    bus.ensurePartBus("p_s", "soprano");
    bus.applyMixTargets(
      [{ partId: "p_s", partMixGain: 1.0, vocalSendGain: 0.794, pianoSendGain: 0.562 }],
      0.015
    );
    const inputs = bus.getPartInputs("p_s")!;
    const vocalRampCalls = (inputs.vocalInput.gain.linearRampToValueAtTime as ReturnType<typeof vi.fn>).mock.calls.length;
    const pianoRampCalls = (inputs.pianoInput.gain.linearRampToValueAtTime as ReturnType<typeof vi.fn>).mock.calls.length;

    // Vocal -> vocal morph (3 -> 3) must preserve Spotlight send gains and not ramp sends back to 1.0 / 0.0.
    bus.applyTimbreFormants("p_s", makeTimbrePlan("choir-ooh", { partId: "p_s", vowelMorphPct: 33 }), 0.02);
    expect(bus.getPartTelemetry("p_s")?.vocalSendGain).toBe(0.794);
    expect(bus.getPartTelemetry("p_s")?.pianoSendGain).toBe(0.562);
    expect(bus.getPartTelemetry("p_s")?.vowelMorphPct).toBe(33);
    expect((inputs.vocalInput.gain.linearRampToValueAtTime as ReturnType<typeof vi.fn>).mock.calls.length).toBe(vocalRampCalls);
    expect((inputs.pianoInput.gain.linearRampToValueAtTime as ReturnType<typeof vi.fn>).mock.calls.length).toBe(pianoRampCalls);
    bus.dispose();

    // Headless vocal -> vocal morph preserves Spotlight send gains in telemetry as well.
    const headlessBus = new WebAudioPartMixBusAdapter(new WebAudioSessionAdapter(() => null));
    headlessBus.ensurePartBus("p_s", "soprano");
    headlessBus.applyMixTargets(
      [{ partId: "p_s", partMixGain: 1.0, vocalSendGain: 0.794, pianoSendGain: 0.562 }],
      0.015
    );
    headlessBus.applyTimbreFormants("p_s", makeTimbrePlan("choir-eeh", { partId: "p_s", vowelMorphPct: 100 }), 0.02);
    expect(headlessBus.getPartTelemetry("p_s")?.vocalSendGain).toBe(0.794);
    expect(headlessBus.getPartTelemetry("p_s")?.pianoSendGain).toBe(0.562);
    headlessBus.dispose();

    // buildBusAndMixEffects emits ApplyTimbreFormants before ApplyMix so ApplyMix owns final send gains.
    const base = buildAbideWithMeEightBarPlan(1, 96);
    const plan = ValidatedPlaybackPlan.fromDTO({
      ...base,
      partTimbres: [makeTimbrePlan("choir-aah", { partId: "p_s" })],
    });
    const effects = buildBusAndMixEffects(
      plan,
      DEFAULT_PART_MIX_POLICY,
      { mode: "spotlight", focusedPartId: "p_s", mutedPartIds: [] },
      new Map(),
      0.015
    );
    const types = effects.map((e) => e.type);
    expect(types.indexOf("ApplyTimbreFormants")).toBeGreaterThan(types.indexOf("EnsurePartBuses"));
    expect(types.indexOf("ApplyTimbreFormants")).toBeLessThan(types.indexOf("ApplyMix"));
  });

  it("FIX-AC6-02: dynamically switches vocal <-> non-vocal (3 <-> 0 filters) preserving partMixGain & stage", () => {
    const env = createFakeAudioEnv();
    const bus = new WebAudioPartMixBusAdapter(env.session);
    bus.ensurePartBus("p_1", "soprano");
    bus.applyMixTargets([{ partId: "p_1", partMixGain: 0.65, vocalSendGain: 1.0, pianoSendGain: 0.0 }], 0.015);
    bus.applyStageParams("p_1", { pan: -0.4, depthGainLinear: 0.8, lpfHz: 3500 }, 0.015);

    const vocalBps = env.createdBiquads.filter((b) => b.type === "bandpass");
    expect(vocalBps).toHaveLength(3);

    // Vocal -> Non-vocal (flute)
    bus.applyTimbreFormants("p_1", makeTimbrePlan("flute", { partId: "p_1" }), 0.015);
    expect(bus.getPartTelemetry("p_1")?.activeFormantCount).toBe(0);
    expect(bus.getPartTelemetry("p_1")?.partMixGain).toBe(0.65);
    expect(bus.getPartTelemetry("p_1")?.pan).toBe(-0.4);
    expect(bus.getPartTelemetry("p_1")?.vocalSendGain).toBe(0.0);
    expect(bus.getPartTelemetry("p_1")?.pianoSendGain).toBe(1.0);
    expect(vocalBps[0]!.disconnect).toHaveBeenCalled();

    // Non-vocal -> Vocal (choir-ooh)
    bus.ensurePartBus("p_2", "piano");
    bus.applyStageParams("p_2", { pan: 0.2, depthGainLinear: 0.9, lpfHz: 3800 }, 0.015);
    expect(bus.getPartTelemetry("p_2")?.activeFormantCount).toBe(0);
    bus.applyTimbreFormants("p_2", makeTimbrePlan("choir-ooh", { partId: "p_2" }), 0.015);
    expect(bus.getPartTelemetry("p_2")?.activeFormantCount).toBe(3);
    expect(bus.getPartTelemetry("p_2")?.vowelMorphPct).toBe(33);
    expect(bus.getPartTelemetry("p_2")?.pan).toBe(0.2);
    expect(bus.getPartTelemetry("p_2")?.vocalSendGain).toBe(1.0);
    expect(bus.getPartTelemetry("p_2")?.pianoSendGain).toBe(0.0);
    bus.dispose();
  });

  it("FIX-AC6-03 & FIX-AC9-02: degrades safely with null AudioContext and makes zero fetch calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const headlessBus = new WebAudioPartMixBusAdapter(new WebAudioSessionAdapter(() => null));
    expect(() => headlessBus.ensurePartBus("p_s", "soprano")).not.toThrow();
    expect(() => headlessBus.applyTimbreFormants("p_s", makeTimbrePlan("choir-aah"), 0.015)).not.toThrow();
    expect(headlessBus.getPartTelemetry("p_s")?.activeFormantCount).toBe(3);
    expect(() => headlessBus.applyTimbreFormants("p_s", makeTimbrePlan("flute"), 0.015)).not.toThrow();
    expect(headlessBus.getPartTelemetry("p_s")?.activeFormantCount).toBe(0);
    headlessBus.dispose();
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
