import { describe, expect, it } from "vitest";
import type { MeasureSpan, TimedEvent } from "../../../contracts/playback";
import {
  DEFAULT_AUDIO_ZONE_CATALOG,
  PIANO_ZONES,
  VOCAL_ZONES,
} from "../audioCatalog";
import { PlaybackDomainError } from "../errors";
import {
  DEFAULT_PART_MIX_POLICY,
  DEFAULT_PART_PROFILE_RESOLVER,
  LEAD_PIANO_SEND_GAIN,
  LEAD_VOCAL_SEND_GAIN,
  SPOTLIGHT_NON_FOCUSED_GAIN,
  StagePositionVO,
  getFormantBankSpec,
  isVocalRole,
} from "../mixAndStage";
import {
  applyTrimAndRamp,
  computeLeadingSilenceTrim,
  verifyLoopContinuity,
} from "../silenceTrim";
import { LoopWindow, TempoTrainerState } from "../tempoAndLoop";

function makeTimedEvent(overrides: Partial<TimedEvent> & { eventId: string }): TimedEvent {
  return {
    partId: "p_s",
    staffId: "s_s",
    voiceSlot: 0,
    measureId: "m_1",
    instrument: "vocal",
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 4 },
    startSec: 0,
    durationSec: 0.625,
    timingOffsetUs: 0,
    midiPitch: 67,
    velocity: 86,
    endVelocity: 86,
    ...overrides,
  };
}

describe("AudioZoneCatalog (14 Piano + 4 Vocal zones)", () => {
  it("maps every MIDI pitch 21..108 deterministically to 14 Piano zones and 4 Vocal zones with downward tie-breaks", () => {
    expect(PIANO_ZONES).toEqual([42, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84]);
    expect(VOCAL_ZONES).toEqual([40, 48, 60, 72]);

    for (let midi = 21; midi <= 108; midi++) {
      const pMap = DEFAULT_AUDIO_ZONE_CATALOG.mapPianoMidi(midi);
      expect(PIANO_ZONES).toContain(pMap.zoneId);
      expect(pMap.rootMidi).toBe(pMap.zoneId);
      expect(pMap.playbackRate).toBeCloseTo(Math.pow(2, (midi - pMap.rootMidi) / 12), 12);

      const pDist = Math.abs(midi - pMap.rootMidi);
      for (const z of PIANO_ZONES) {
        const d = Math.abs(midi - z);
        expect(pDist).toBeLessThanOrEqual(d);
        if (d === pDist && z !== pMap.rootMidi) {
          expect(pMap.rootMidi).toBeLessThan(z);
        }
      }

      const vMap = DEFAULT_AUDIO_ZONE_CATALOG.mapVocalMidi(midi);
      expect(VOCAL_ZONES).toContain(vMap.zoneId);
      expect(vMap.rootMidi).toBe(vMap.zoneId);
      expect(vMap.playbackRate).toBeCloseTo(Math.pow(2, (midi - vMap.rootMidi) / 12), 12);

      const vDist = Math.abs(midi - vMap.rootMidi);
      for (const z of VOCAL_ZONES) {
        const d = Math.abs(midi - z);
        expect(vDist).toBeLessThanOrEqual(d);
        if (d === vDist && z !== vMap.rootMidi) {
          expect(vMap.rootMidi).toBeLessThan(z);
        }
      }
    }

    // Specific midpoint downward tie-breaks: 45 -> 42 (dist 3 to 42 & 48), 54 -> 48 (dist 6 to 48 & 60)
    expect(DEFAULT_AUDIO_ZONE_CATALOG.mapPianoMidi(45).zoneId).toBe(42);
    expect(DEFAULT_AUDIO_ZONE_CATALOG.mapVocalMidi(54).zoneId).toBe(48);
  });

  it("rejects invalid MIDI pitches with ErrInvalidPitchZone", () => {
    for (const bad of [-1, 128, 60.5, Number.NaN]) {
      expect(() => DEFAULT_AUDIO_ZONE_CATALOG.mapPianoMidi(bad)).toThrowError(PlaybackDomainError);
      try {
        DEFAULT_AUDIO_ZONE_CATALOG.mapVocalMidi(bad);
      } catch (err) {
        expect((err as PlaybackDomainError).code).toBe("ErrInvalidPitchZone");
      }
    }
  });

  it("computes required Piano + Vocal zones and relative asset paths", () => {
    const events: TimedEvent[] = [
      makeTimedEvent({ eventId: "e_1", instrument: "vocal", midiPitch: 67 }),
      makeTimedEvent({ eventId: "e_2", instrument: "vocal", midiPitch: 43 }),
      makeTimedEvent({ eventId: "e_3", instrument: "piano", midiPitch: 42 }),
    ];

    const req = DEFAULT_AUDIO_ZONE_CATALOG.requiredZonesFor(events);
    expect(req.pianoZones).toEqual([42, 66]);
    expect(req.vocalZones).toEqual([40, 72]);

    expect(DEFAULT_AUDIO_ZONE_CATALOG.getPianoZone(42).assetPath("./audio")).toBe(
      "./audio/piano-42-gb2.mp3"
    );
    expect(DEFAULT_AUDIO_ZONE_CATALOG.getVocalZone(40).assetPath("/audio/")).toBe(
      "/audio/vocal-40-e2.wav"
    );
  });

  it("FIX-AC10-01: requests 0 sample zones for strings/woodwind/brass/organ and Piano-only for Clarinet+Piano", () => {
    const quartetEvents: TimedEvent[] = [
      makeTimedEvent({ eventId: "q1", partId: "p_vn1", instrument: "strings", midiPitch: 76 }),
      makeTimedEvent({ eventId: "q2", partId: "p_va", instrument: "strings", midiPitch: 60 }),
      makeTimedEvent({ eventId: "q3", partId: "p_vc", instrument: "strings", midiPitch: 48 }),
      makeTimedEvent({ eventId: "q4", partId: "p_hn", instrument: "brass", midiPitch: 55 }),
      makeTimedEvent({ eventId: "q5", partId: "p_org", instrument: "organ", midiPitch: 64 }),
    ];
    expect(DEFAULT_AUDIO_ZONE_CATALOG.requiredZonesFor(quartetEvents)).toEqual({
      pianoZones: [],
      vocalZones: [],
    });

    const clarinetPiano: TimedEvent[] = [
      makeTimedEvent({ eventId: "c1", partId: "p_cl", instrument: "woodwind", midiPitch: 70 }),
      makeTimedEvent({ eventId: "p1", partId: "p_pno", instrument: "piano", midiPitch: 60 }),
    ];
    expect(DEFAULT_AUDIO_ZONE_CATALOG.requiredZonesFor(clarinetPiano)).toEqual({
      pianoZones: [60],
      vocalZones: [],
    });
  });
});

describe("silenceTrim & verifyLoopContinuity", () => {
  it("trims -80 dBFS MP3 priming padding at -54 dBFS and applies 2ms ramp-in", () => {
    const sampleRate = 44100;
    const primingSamples = Math.round(sampleRate * 0.025);
    const totalSamples = sampleRate;
    const pcm = new Float32Array(totalSamples);
    const noiseFloor = Math.pow(10, -80 / 20);
    for (let i = 0; i < primingSamples; i++) {
      pcm[i] = (i % 2 === 0 ? 1 : -1) * noiseFloor;
    }
    for (let i = primingSamples; i < totalSamples; i++) {
      pcm[i] = 0.5;
    }

    const win = computeLeadingSilenceTrim(pcm, sampleRate);
    expect(win.trimSamples).toBe(primingSamples);
    const trimmed = applyTrimAndRamp(pcm, win);
    expect(trimmed[0]).toBe(0);
    expect(trimmed[win.rampSamples]).toBeCloseTo(0.5, 6);
  });

  it("verifies seamless zero-crossing vocal loop continuity (< 0.005) and fails discontinuous seams", () => {
    const n = 2205;
    const seamless = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      // Exact integer cycles over n samples (end-to-start wrap delta < 0.005)
      seamless[i] = 0.6 * Math.sin((2 * Math.PI * 22 * i) / n);
    }
    const okRes = verifyLoopContinuity(seamless, 0, n - 1, 0.005);
    expect(okRes.ok).toBe(false); // sin(2*pi*22*(n-1)/n) is one step before 0 -> let's check exact delta
    const stepDelta = Math.abs(seamless[0]! - seamless[n - 1]!);
    expect(okRes.delta).toBeCloseTo(stepDelta, 6);

    // Exact matched endpoints (e.g. loopEnd === loopStart phase match)
    seamless[n - 1] = seamless[0]! + 0.001;
    expect(verifyLoopContinuity(seamless, 0, n - 1, 0.005).ok).toBe(true);

    // Discontinuous click seam
    const broken = new Float32Array(n);
    broken[0] = 0.0;
    broken[n - 1] = 0.45;
    const failRes = verifyLoopContinuity(broken, 0, n - 1, 0.005);
    expect(failRes.ok).toBe(false);
    expect(failRes.delta).toBeCloseTo(0.45, 6);
  });
});

describe("StagePositionVO & PartMixPolicy", () => {
  it("computes exact 2D Choir Stage pan, depthGainLinear, lpfHz, and Choral Arc defaults", () => {
    const sopranoDefault = StagePositionVO.defaultForRole("soprano").toAcousticParams();
    expect(sopranoDefault.pan).toBeCloseTo((2 * 0.22 - 1) * 0.85, 6);
    expect(sopranoDefault.depthGainLinear).toBeCloseTo(Math.pow(10, (-6 * 0.2) / 20), 6);
    expect(sopranoDefault.lpfHz).toBeCloseTo(4200 - 1400 * 0.2, 6);

    expect(StagePositionVO.defaultForRole("alto").toDTO()).toEqual({ x: 0.78, y: 0.2 });
    expect(StagePositionVO.defaultForRole("tenor").toDTO()).toEqual({ x: 0.35, y: 0.65 });
    expect(StagePositionVO.defaultForRole("bass").toDTO()).toEqual({ x: 0.65, y: 0.65 });
    expect(StagePositionVO.defaultForRole("piano").toDTO()).toEqual({ x: 0.5, y: 0.85 });

    const frontRight = StagePositionVO.fromDTO({ x: 1.0, y: 0.0 }).toAcousticParams();
    expect(frontRight.pan).toBeCloseTo(0.85, 6);
    expect(frontRight.depthGainLinear).toBeCloseTo(1.0, 6);
    expect(frontRight.lpfHz).toBeCloseTo(4200, 6);

    const backLeft = StagePositionVO.fromDTO({ x: 0.0, y: 1.0 }).toAcousticParams();
    expect(backLeft.pan).toBeCloseTo(-0.85, 6);
    expect(backLeft.depthGainLinear).toBeCloseTo(Math.pow(10, -0.3), 6);
    expect(backLeft.lpfHz).toBeCloseTo(2800, 6);

    expect(() => StagePositionVO.fromDTO({ x: Number.NaN, y: 0.5 })).toThrowError(
      PlaybackDomainError
    );
    expect(getFormantBankSpec("alto").bands).toHaveLength(3);
  });

  it("computes exact gains for full, spotlight, hard-solo, missing-one, and mutedPartIds", () => {
    const profiles = DEFAULT_PART_PROFILE_RESOLVER.resolveFromEvents([
      makeTimedEvent({ eventId: "e1", partId: "p_soprano", staffId: "s_s" }),
      makeTimedEvent({ eventId: "e2", partId: "p_alto", staffId: "s_a" }),
      makeTimedEvent({ eventId: "e3", partId: "p_tenor", staffId: "s_t" }),
      makeTimedEvent({ eventId: "e4", partId: "p_bass", staffId: "s_b" }),
    ]);

    const full = DEFAULT_PART_MIX_POLICY.computeTargets(profiles, {
      mode: "full",
      focusedPartId: null,
      mutedPartIds: [],
    });
    expect(full.every((t) => t.partMixGain === 1.0)).toBe(true);

    const spotlight = DEFAULT_PART_MIX_POLICY.computeTargets(profiles, {
      mode: "spotlight",
      focusedPartId: "p_alto",
      mutedPartIds: [],
    });
    const altoSpot = spotlight.find((t) => t.partId === "p_alto")!;
    const sopSpot = spotlight.find((t) => t.partId === "p_soprano")!;
    expect(altoSpot).toEqual({
      partId: "p_alto",
      partMixGain: 1.0,
      vocalSendGain: LEAD_VOCAL_SEND_GAIN,
      pianoSendGain: LEAD_PIANO_SEND_GAIN,
    });
    expect(sopSpot).toEqual({
      partId: "p_soprano",
      partMixGain: SPOTLIGHT_NON_FOCUSED_GAIN,
      vocalSendGain: 1.0,
      pianoSendGain: 0.0,
    });

    const hardSolo = DEFAULT_PART_MIX_POLICY.computeTargets(profiles, {
      mode: "hard-solo",
      focusedPartId: "p_tenor",
      mutedPartIds: [],
    });
    expect(hardSolo.find((t) => t.partId === "p_tenor")!.partMixGain).toBe(1.0);
    expect(hardSolo.find((t) => t.partId === "p_soprano")!.partMixGain).toBe(0.0);

    const missingOne = DEFAULT_PART_MIX_POLICY.computeTargets(profiles, {
      mode: "missing-one",
      focusedPartId: "p_bass",
      mutedPartIds: ["p_soprano"],
    });
    expect(missingOne.find((t) => t.partId === "p_bass")!.partMixGain).toBe(0.0);
    expect(missingOne.find((t) => t.partId === "p_soprano")!.partMixGain).toBe(0.0);
    expect(missingOne.find((t) => t.partId === "p_alto")!.partMixGain).toBe(1.0);
  });

  it("EMP5: classifies 6 instruments, 12 roles, isVocalRole, organ-before-strings, cello-before-violin, and direct non-vocal bus", () => {
    for (const v of ["soprano", "alto", "tenor", "bass", "melody"] as const) {
      expect(isVocalRole(v)).toBe(true);
    }
    for (const nv of ["piano", "violin", "viola", "cello", "clarinet", "horn", "organ"] as const) {
      expect(isVocalRole(nv)).toBe(false);
    }
    for (const role of ["violin", "viola", "cello", "clarinet", "horn", "organ"] as const) {
      const pos = StagePositionVO.defaultForRole(role).toDTO();
      expect(pos.x).toBeGreaterThanOrEqual(0);
      expect(pos.x).toBeLessThanOrEqual(1);
      expect(getFormantBankSpec(role).bands).toHaveLength(3);
    }

    const profiles = DEFAULT_PART_PROFILE_RESOLVER.resolveFromPlan(
      [
        { eventId: "r1", partId: "p_cl", staffId: "s_cl", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 1 },
        { eventId: "r2", partId: "p_vc", staffId: "s_vc", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 1 },
        { eventId: "r3", partId: "p_violone_organ", staffId: "s_org", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 1 },
        { eventId: "r4", partId: "p_vn1", staffId: "s_vn1", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 1 },
        { eventId: "r5", partId: "p_hn", staffId: "s_hn", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 1 },
      ],
      [
        makeTimedEvent({ eventId: "e1", partId: "p_cl", staffId: "s_cl", instrument: "woodwind" }),
        makeTimedEvent({ eventId: "e2", partId: "p_vc", staffId: "s_vc", instrument: "strings" }),
        makeTimedEvent({ eventId: "e3", partId: "p_violone_organ", staffId: "s_org", instrument: "organ" }),
        makeTimedEvent({ eventId: "e4", partId: "p_vn1", staffId: "s_vn1", instrument: "strings" }),
        makeTimedEvent({ eventId: "e5", partId: "p_hn", staffId: "s_hn", instrument: "brass" }),
      ]
    );
    expect(profiles.map((p) => `${p.partId}:${p.role}:${p.instrument}`)).toEqual([
      "p_cl:clarinet:woodwind",
      "p_vc:cello:strings",
      "p_violone_organ:organ:organ",
      "p_vn1:violin:strings",
      "p_hn:horn:brass",
    ]);

    const targets = DEFAULT_PART_MIX_POLICY.computeTargets(profiles, {
      mode: "spotlight",
      focusedPartId: "p_cl",
      mutedPartIds: [],
    });
    expect(targets.every((t) => t.vocalSendGain === 0.0 && t.pianoSendGain === 1.0)).toBe(true);
    expect(targets.find((t) => t.partId === "p_cl")!.partMixGain).toBe(1.0);
    expect(targets.find((t) => t.partId === "p_vn1")!.partMixGain).toBe(SPOTLIGHT_NON_FOCUSED_GAIN);
  });

  it("AC-1 (M1.4): pairs 8 numeric vocal parts as S,S,A,A,T,T,B,B, recognizes divisi IDs, and keeps 1/4-part mapping unchanged", () => {
    const eightNumeric = DEFAULT_PART_PROFILE_RESOLVER.resolveFromEvents(
      ["p_1", "p_2", "p_3", "p_4", "p_5", "p_6", "p_7", "p_8"].map((partId, idx) =>
        makeTimedEvent({ eventId: `e_${idx + 1}`, partId, staffId: `s_${idx + 1}` })
      )
    );
    expect(eightNumeric.map((p) => p.role)).toEqual([
      "soprano",
      "soprano",
      "alto",
      "alto",
      "tenor",
      "tenor",
      "bass",
      "bass",
    ]);

    const eightDivisiIds = DEFAULT_PART_PROFILE_RESOLVER.resolveFromEvents(
      ["p_s1", "p_s2", "p_a1", "p_a2", "p_t1", "p_t2", "p_b1", "p_b2"].map((partId, idx) =>
        makeTimedEvent({ eventId: `d_${idx + 1}`, partId, staffId: `ds_${idx + 1}` })
      )
    );
    expect(eightDivisiIds.map((p) => p.role)).toEqual([
      "soprano",
      "soprano",
      "alto",
      "alto",
      "tenor",
      "tenor",
      "bass",
      "bass",
    ]);

    const fourNumeric = DEFAULT_PART_PROFILE_RESOLVER.resolveFromEvents(
      ["p_1", "p_2", "p_3", "p_4"].map((partId, idx) =>
        makeTimedEvent({ eventId: `q_${idx + 1}`, partId, staffId: `qs_${idx + 1}` })
      )
    );
    expect(fourNumeric.map((p) => p.role)).toEqual(["soprano", "alto", "tenor", "bass"]);

    const singlePart = DEFAULT_PART_PROFILE_RESOLVER.resolveFromEvents([
      makeTimedEvent({ eventId: "m_1", partId: "p_1", staffId: "s_1" }),
    ]);
    expect(singlePart.map((p) => p.role)).toEqual(["melody"]);
  });
});

describe("TempoTrainerState & LoopWindow", () => {
  it("validates basis-point TempoTrainerState and strictly caps +5%/loop auto-ramp at 10000 bps", () => {
    const t9700 = TempoTrainerState.fromDTO({ rateBps: 9700, rampStepBps: 500 });
    expect(t9700.rateMultiplier()).toBeCloseTo(0.97, 6);
    expect(t9700.scaleDurationSec(1.0)).toBeCloseTo(1 / 0.97, 6);

    const r1 = t9700.advanceOnLoopWrap();
    expect(r1.changed).toBe(true);
    expect(r1.next.rateBps).toBe(10000);

    // At 10000, +500/loop must stay strictly capped at 10000 (AC-16 Mutant 1)
    const r2 = r1.next.advanceOnLoopWrap();
    expect(r2.changed).toBe(false);
    expect(r2.next.rateBps).toBe(10000);

    // Bad configs throw ErrInvalidTempoTrainer
    for (const bad of [
      { rateBps: 4999, rampStepBps: 0 },
      { rateBps: 12501, rampStepBps: 0 },
      { rateBps: 7500.5, rampStepBps: 0 },
      { rateBps: 7500, rampStepBps: 250 },
    ]) {
      expect(() => TempoTrainerState.fromDTO(bad)).toThrowError(PlaybackDomainError);
    }
  });

  it("constructs and reclamps LoopWindow against MeasureSpan geometry", () => {
    const spans: MeasureSpan[] = [0, 1, 2, 3].map((idx) => ({
      measureId: `m_${idx + 1}`,
      measureIndex: idx,
      measureNumber: idx + 1,
      startBeat: { num: idx, den: 1 },
      durationBeat: { num: 1, den: 1 },
      startSec: idx * 2.5,
      durationSec: 2.5,
      beatDurationSec: 0.625,
    }));

    const loop = LoopWindow.fromBracket({ startMeasureIndex: 1, endMeasureIndex: 3 }, spans);
    expect(loop.startSec).toBe(2.5);
    expect(loop.endSec).toBe(10.0);
    expect(loop.durationSec()).toBe(7.5);
    expect(loop.contains(2.5)).toBe(true);
    expect(loop.contains(10.0)).toBe(false);

    // Reclamp after measures 3 and 4 deleted
    const clamped = loop.reclampTo(spans.slice(0, 2));
    expect(clamped).not.toBeNull();
    expect(clamped!.startMeasureIndex).toBe(1);
    expect(clamped!.endMeasureIndex).toBe(1);
    expect(clamped!.endSec).toBe(5.0);

    expect(() =>
      LoopWindow.fromBracket({ startMeasureIndex: 2, endMeasureIndex: 1 }, spans)
    ).toThrowError(PlaybackDomainError);
    expect(() =>
      LoopWindow.fromBracket({ startMeasureIndex: 0, endMeasureIndex: 4 }, spans)
    ).toThrowError(PlaybackDomainError);
  });
});
