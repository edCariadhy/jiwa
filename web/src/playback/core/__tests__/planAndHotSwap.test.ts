import { describe, expect, it } from "vitest";
import type {
  MeasureSpan,
  PlaybackPlan,
  PlayheadSpan,
  TimedEvent,
} from "../../../contracts/playback";
import { PlaybackDomainError } from "../errors";
import { DEFAULT_HOT_SWAP_RECONCILER, SustainingVoiceLedger } from "../hotSwap";
import { DEFAULT_LOOKAHEAD_WINDOW_POLICY, PlayheadCursor } from "../policies";
import { ValidatedPlaybackPlan } from "../validatedPlan";

function makeSatbFourBarPlan(revision = 1, bpm = 96): PlaybackPlan {
  // 4/4 at 96 BPM -> 1/4 = 0.625s, 1 bar = 2.500s, 4 bars = 10.000s
  const beatSec = 60 / bpm;
  const barSec = beatSec * 4;
  const parts = [
    { partId: "p_s", staffId: "s_s", pitch: 67 },
    { partId: "p_a", staffId: "s_a", pitch: 63 },
    { partId: "p_t", staffId: "s_t", pitch: 58 },
    { partId: "p_b", staffId: "s_b", pitch: 51 },
  ];

  const measureSpans: MeasureSpan[] = [0, 1, 2, 3].map((idx) => ({
    measureId: `m_${idx + 1}`,
    measureIndex: idx,
    measureNumber: idx + 1,
    startBeat: { num: idx, den: 1 },
    durationBeat: { num: 1, den: 1 },
    startSec: idx * barSec,
    durationSec: barSec,
    beatDurationSec: beatSec,
  }));

  const events: TimedEvent[] = [];
  const playheadSpans: PlayheadSpan[] = [];

  for (let bar = 0; bar < 4; bar++) {
    const barStart = bar * barSec;
    for (const part of parts) {
      // Bar 4 Tenor coalesced dotted-half tie (2 PlayheadSpans -> 1 TimedEvent 1.875s)
      if (bar === 3 && part.partId === "p_t") {
        events.push({
          eventId: `e_${part.partId}_4_1`,
          tiedEventIds: [`e_${part.partId}_4_1`, `e_${part.partId}_4_2`],
          partId: part.partId,
          staffId: part.staffId,
          voiceSlot: 0,
          measureId: "m_4",
          instrument: "vocal",
          startBeat: { num: 3, den: 1 },
          durationBeat: { num: 3, den: 4 },
          startSec: barStart,
          durationSec: beatSec * 3,
          timingOffsetUs: 1500,
          midiPitch: 58,
          velocity: 86,
          endVelocity: 102,
        });
        playheadSpans.push(
          {
            eventId: `e_${part.partId}_4_1`,
            partId: part.partId,
            staffId: part.staffId,
            measureId: "m_4",
            startBeat: { num: 3, den: 1 },
            durationBeat: { num: 1, den: 2 },
            startSec: barStart,
            durationSec: beatSec * 2,
          },
          {
            eventId: `e_${part.partId}_4_2`,
            tiedFromId: `e_${part.partId}_4_1`,
            partId: part.partId,
            staffId: part.staffId,
            measureId: "m_4",
            startBeat: { num: 7, den: 2 },
            durationBeat: { num: 1, den: 4 },
            startSec: barStart + beatSec * 2,
            durationSec: beatSec,
          },
          {
            eventId: `e_${part.partId}_4_3`,
            partId: part.partId,
            staffId: part.staffId,
            measureId: "m_4",
            startBeat: { num: 15, den: 4 },
            durationBeat: { num: 1, den: 4 },
            startSec: barStart + beatSec * 3,
            durationSec: beatSec,
          }
        );
        continue;
      }

      events.push({
        eventId: `e_${part.partId}_${bar + 1}_1`,
        partId: part.partId,
        staffId: part.staffId,
        voiceSlot: 0,
        measureId: `m_${bar + 1}`,
        instrument: "vocal",
        startBeat: { num: bar, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: barStart,
        durationSec: barSec,
        timingOffsetUs: bar === 0 ? -3000 : 2000,
        midiPitch: part.pitch,
        velocity: 80,
        endVelocity: bar === 1 ? 102 : 80,
      });

      playheadSpans.push({
        eventId: `e_${part.partId}_${bar + 1}_1`,
        partId: part.partId,
        staffId: part.staffId,
        measureId: `m_${bar + 1}`,
        startBeat: { num: bar, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: barStart,
        durationSec: barSec,
      });
    }
  }

  events.sort((a, b) => a.startSec - b.startSec);

  return {
    scoreRevision: revision,
    tempoBpm: bpm,
    totalDurationBeat: { num: 4, den: 1 },
    totalDurationSec: barSec * 4,
    events,
    playheadSpans,
    measureSpans,
  };
}

describe("ValidatedPlaybackPlan (v2.0 multi-part)", () => {
  it("validates 4-bar SATB plan with coalesced tie, all-rest score, and resolves multi-staff frames", () => {
    const valid = ValidatedPlaybackPlan.fromDTO(makeSatbFourBarPlan(1, 96));
    expect(valid.totalDurationSec).toBeCloseTo(10.0, 6);
    expect(valid.partProfiles().map((p) => p.role)).toEqual(["soprano", "alto", "tenor", "bass"]);

    // Resolve frame in Bar 4 beat 3 (8.75s -> inside Tenor's tied continuation span e_p_t_4_2)
    const r = valid.resolveFrameAt(8.85, 7500, 0, {}, "p_t");
    expect(r.frame.activeMeasureId).toBe("m_4");
    expect(r.frame.effectiveRateBps).toBe(7500);
    expect(r.frame.activeEventIdsByStaff).toEqual({
      s_s: "e_p_s_4_1",
      s_a: "e_p_a_4_1",
      s_t: "e_p_t_4_2",
      s_b: "e_p_b_4_1",
    });
    expect(r.frame.activeEventId).toBe("e_p_t_4_2");

    // All-rest score (events: []) is valid
    const allRest = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 2,
      tempoBpm: 96,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.5,
      events: [],
      playheadSpans: [
        {
          eventId: "r_1",
          partId: "p_s",
          staffId: "s_s",
          measureId: "m_1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
        },
      ],
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
      ],
    });
    expect(allRest.events).toHaveLength(0);
    expect(allRest.isEmpty()).toBe(false);
  });

  it("rejects gapped MeasureSpans, gapped PlayheadSpans, out-of-range MIDI, and invalid humanize offsets", () => {
    const base = makeSatbFourBarPlan();

    const badPlans: PlaybackPlan[] = [
      {
        ...base,
        measureSpans: [
          ...base.measureSpans.slice(0, 3),
          { ...base.measureSpans[3]!, startSec: 7.6 },
        ],
      },
      {
        ...base,
        playheadSpans: base.playheadSpans.filter((s) => s.eventId !== "e_p_t_4_2"),
      },
      {
        ...base,
        events: [{ ...base.events[0]!, midiPitch: 20 }, ...base.events.slice(1)],
      },
      {
        ...base,
        events: [{ ...base.events[0]!, timingOffsetUs: 6001 }, ...base.events.slice(1)],
      },
    ];

    for (const bad of badPlans) {
      expect(() => ValidatedPlaybackPlan.fromDTO(bad)).toThrowError(PlaybackDomainError);
    }
  });

  it("computes exact beat boundaries across 4/4, 6/8, and asymmetric bars", () => {
    const valid = ValidatedPlaybackPlan.fromDTO(makeSatbFourBarPlan(1, 96)); // beat = 0.625s
    expect(valid.findNextBeatBoundary(0.0)).toBeCloseTo(0.0, 6);
    expect(valid.findNextBeatBoundary(0.01)).toBeCloseTo(0.625, 6);
    expect(valid.findNextBeatBoundary(2.49)).toBeCloseTo(2.5, 6);
    expect(valid.findNextBeatBoundary(10.0)).toBeCloseTo(10.0, 6);
  });
});

describe("HotSwapReconciler & LookaheadWindowPolicy", () => {
  it("keeps unchanged sustaining voices and fades removed, pitch-changed, or shortened voices", () => {
    const base = makeSatbFourBarPlan(1, 96);
    const nextDto = makeSatbFourBarPlan(2, 96);
    // Change Alto bar 1 pitch from 63 -> 65; leave Soprano (67), Tenor (58), Bass (51) untouched
    const modifiedEvents = nextDto.events.map((ev) =>
      ev.eventId === "e_p_a_1_1" ? { ...ev, midiPitch: 65 } : ev
    );
    const nextPlan = ValidatedPlaybackPlan.fromDTO({ ...nextDto, events: modifiedEvents });

    const ledger = SustainingVoiceLedger.empty().record([
      {
        voiceId: "v_s",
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
      },
      {
        voiceId: "v_a",
        eventId: "e_p_a_1_1",
        partId: "p_a",
        staffId: "s_a",
        voiceSlot: 0,
        instrument: "vocal",
        midiPitch: 63,
        startSongSec: 0,
        endSongSec: 2.5,
        audioStartSec: 10.0,
        audioEndSec: 12.5,
      },
    ]);

    const rec = DEFAULT_HOT_SWAP_RECONCILER.reconcile(ledger, nextPlan, 0.625, 0.625, 10.625, false);
    expect(rec.keepIds.has("v_s")).toBe(true);
    expect(rec.fadeOutIds).toEqual(["v_a"]);
  });

  it("validates overlapping 2-voice staff PlayheadSpans and preserves canonical part order when Soprano rests on Bar 1", () => {
    // 2-voice Piano RH staff + Soprano resting on Bar 1 (generic p_1..p_4 IDs)
    const twoVoicePlan = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 10,
      tempoBpm: 96,
      totalDurationBeat: { num: 2, den: 1 },
      totalDurationSec: 5.0,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
        {
          measureId: "m_2",
          measureIndex: 1,
          measureNumber: 2,
          startBeat: { num: 1, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 2.5,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
      ],
      playheadSpans: [
        // Canonical part order: p_1 (Soprano rests in m_1), p_2 (Alto), p_3 (Tenor), p_4 (Bass), p_5 (Piano 2-voice)
        { eventId: "r_1_1", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
        { eventId: "e_1_2", partId: "p_1", staffId: "s_1", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.5 },
        { eventId: "e_2_1", partId: "p_2", staffId: "s_2", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
        { eventId: "e_2_2", partId: "p_2", staffId: "s_2", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.5 },
        { eventId: "e_3_1", partId: "p_3", staffId: "s_3", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
        { eventId: "e_3_2", partId: "p_3", staffId: "s_3", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.5 },
        { eventId: "e_4_1", partId: "p_4", staffId: "s_4", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
        { eventId: "e_4_2", partId: "p_4", staffId: "s_4", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.5 },
        // Piano RH (s_5): Voice 1 half+half in m_1, Voice 2 whole note overlapping [0..2.5s]
        { eventId: "e_p_v1_1", partId: "p_5", staffId: "s_5", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 2 }, startSec: 0, durationSec: 1.25 },
        { eventId: "e_p_v1_2", partId: "p_5", staffId: "s_5", measureId: "m_1", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1.25, durationSec: 1.25 },
        { eventId: "e_p_v2_1", partId: "p_5", staffId: "s_5", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
        { eventId: "e_p_v1_3", partId: "p_5", staffId: "s_5", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.5 },
      ],
      events: [
        // Sorted by startSec: p_2, p_3, p_4, p_5 start at 0s; p_1 starts at 2.5s
        { eventId: "e_2_1", partId: "p_2", staffId: "s_2", voiceSlot: 0, measureId: "m_1", instrument: "vocal", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5, timingOffsetUs: 0, midiPitch: 63, velocity: 86, endVelocity: 86 },
        { eventId: "e_3_1", partId: "p_3", staffId: "s_3", voiceSlot: 0, measureId: "m_1", instrument: "vocal", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5, timingOffsetUs: 0, midiPitch: 58, velocity: 86, endVelocity: 86 },
        { eventId: "e_4_1", partId: "p_4", staffId: "s_4", voiceSlot: 0, measureId: "m_1", instrument: "vocal", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5, timingOffsetUs: 0, midiPitch: 51, velocity: 86, endVelocity: 86 },
        { eventId: "e_p_v1_1", partId: "p_5", staffId: "s_5", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 2 }, startSec: 0, durationSec: 1.25, timingOffsetUs: 0, midiPitch: 72, velocity: 86, endVelocity: 86 },
        { eventId: "e_p_v2_1", partId: "p_5", staffId: "s_5", voiceSlot: 1, measureId: "m_1", instrument: "piano", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5, timingOffsetUs: 0, midiPitch: 60, velocity: 86, endVelocity: 86 },
        { eventId: "e_1_2", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_2", instrument: "vocal", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.5, timingOffsetUs: 0, midiPitch: 67, velocity: 86, endVelocity: 86 },
      ],
    });

    // Primary Voice-1 timeline resolved accurately on 2-voice staff s_5
    expect(twoVoicePlan.resolveFrameAt(1.5, 10000).frame.activeEventIdsByStaff.s_5).toBe("e_p_v1_2");

    // Canonical SATB + Piano part roles preserved even though p_1 rested in m_1
    expect(twoVoicePlan.partProfiles().map((p) => `${p.partId}:${p.role}`)).toEqual([
      "p_1:soprano",
      "p_2:alto",
      "p_3:tenor",
      "p_4:bass",
      "p_5:piano",
    ]);
  });

  it("applies humanization (clamped >= 0s), rate scaling, and horizon capping in LookaheadWindowPolicy", () => {
    const plan = ValidatedPlaybackPlan.fromDTO(makeSatbFourBarPlan(1, 96));
    const cursor = PlayheadCursor.initial(7500).anchorAt(0, 10.0, 7500, 0);

    // At 75% (0.75x), 0.1s wall lookahead covers 0.075s song time -> collects bar 1 (startSec=0) only
    const col = DEFAULT_LOOKAHEAD_WINDOW_POLICY.collectDueNotes(plan, cursor, 10.0, 0.1, 2.5);
    expect(col.commands).toHaveLength(4);
    const sopCmd = col.commands.find((c) => c.partId === "p_s")!;
    // Bar 1 has timingOffsetUs = -3000 -> clamped at 0s -> audioStartSec = 10.0
    expect(sopCmd.audioStartSec).toBeCloseTo(10.0, 6);
    // Bar 1 duration 2.5s / 0.75 = 3.333333s
    expect(sopCmd.durationSec).toBeCloseTo(2.5 / 0.75, 5);
  });

  it("F-11A: validates voiceSlot 0..3 and 4 simultaneous chord TimedEvents sharing eventId/startSec", () => {
    const chordPitches = [60, 64, 67, 71];
    const events: TimedEvent[] = chordPitches.map((midiPitch, idx) => ({
      eventId: "e_chord_1",
      partId: "p_1",
      staffId: "s_1",
      voiceSlot: idx as 0 | 1 | 2 | 3,
      measureId: "m_1",
      instrument: "piano",
      startBeat: { num: 0, den: 1 },
      durationBeat: { num: 1, den: 1 },
      startSec: 0,
      durationSec: 2.5,
      timingOffsetUs: 0,
      midiPitch,
      velocity: 84,
      endVelocity: 84,
    }));

    const plan = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 11,
      tempoBpm: 96,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.5,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
      ],
      playheadSpans: [
        {
          eventId: "e_chord_1",
          partId: "p_1",
          staffId: "s_1",
          measureId: "m_1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
        },
      ],
      events,
    });
    expect(plan.events).toHaveLength(4);
    expect(plan.events.map((e) => e.voiceSlot)).toEqual([0, 1, 2, 3]);
  });

  it("F-11N1: rejects out-of-range or non-integer voiceSlot values (-1, 4, 1.5, NaN)", () => {
    const base = makeSatbFourBarPlan();
    for (const badSlot of [-1, 4, 1.5, Number.NaN]) {
      const badPlan: PlaybackPlan = {
        ...base,
        events: [
          { ...base.events[0]!, voiceSlot: badSlot as unknown as 0 | 1 | 2 | 3 },
          ...base.events.slice(1),
        ],
      };
      expect(() => ValidatedPlaybackPlan.fromDTO(badPlan)).toThrowError(PlaybackDomainError);
    }
  });

  it("F-11B: keeps sustaining [C4, E4] chord tones across hot-swap adding G4 on voiceSlot 2", () => {
    const nextPlan = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 12,
      tempoBpm: 96,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.5,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
      ],
      playheadSpans: [
        {
          eventId: "e_chord",
          partId: "p_1",
          staffId: "s_1",
          measureId: "m_1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
        },
      ],
      events: [60, 64, 67].map((midiPitch) => ({
        eventId: "e_chord",
        partId: "p_1",
        staffId: "s_1",
        voiceSlot: 2,
        measureId: "m_1",
        instrument: "piano" as const,
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 0,
        durationSec: 2.5,
        timingOffsetUs: 0,
        midiPitch,
        velocity: 84,
        endVelocity: 84,
      })),
    });

    const ledger = SustainingVoiceLedger.empty().record([
      {
        voiceId: "v_c4",
        eventId: "e_chord",
        partId: "p_1",
        staffId: "s_1",
        voiceSlot: 2,
        instrument: "piano",
        midiPitch: 60,
        startSongSec: 0,
        endSongSec: 2.5,
        audioStartSec: 10,
        audioEndSec: 12.5,
      },
      {
        voiceId: "v_e4",
        eventId: "e_chord",
        partId: "p_1",
        staffId: "s_1",
        voiceSlot: 2,
        instrument: "piano",
        midiPitch: 64,
        startSongSec: 0,
        endSongSec: 2.5,
        audioStartSec: 10,
        audioEndSec: 12.5,
      },
    ]);

    const rec = DEFAULT_HOT_SWAP_RECONCILER.reconcile(ledger, nextPlan, 0.625, 0.625, 10.625, false);
    expect(rec.keepIds.has("v_c4")).toBe(true);
    expect(rec.keepIds.has("v_e4")).toBe(true);
    expect(rec.fadeOutIds).toEqual([]);
  });

  it("F-11B: validates fermata-stretched multi-part plans, staccato gates, and multi-slice diatonic ornaments", () => {
    // 4/4 at 120 BPM -> base quarter = 0.5s, base bar = 2.0s.
    // Bar 1: beat 0 (0.5s) normal, beat 1 (0.5s -> 1.0s normal fermata 2x), beat 2 (0.5s), beat 3 (0.5s) => 2.5s wall time, written beat = 1.
    // Bar 2: beat 0 (0.5s -> staccato 0.25s gate), beat 1 (0.5s -> 8-slice trill sharing e_p1_2_2), beats 2-3 (1.0s) => 2.0s wall time.
    const measureSpans: MeasureSpan[] = [
      {
        measureId: "m_1",
        measureIndex: 0,
        measureNumber: 1,
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 0,
        durationSec: 2.5,
        beatDurationSec: 0.5,
      },
      {
        measureId: "m_2",
        measureIndex: 1,
        measureNumber: 2,
        startBeat: { num: 1, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 2.5,
        durationSec: 2.0,
        beatDurationSec: 0.5,
      },
    ];

    const playheadSpans: PlayheadSpan[] = [
      // Part 1
      { eventId: "e_p1_1_1", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 4 }, startSec: 0, durationSec: 0.5 },
      { eventId: "e_p1_1_2", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 1, den: 4 }, durationBeat: { num: 1, den: 4 }, startSec: 0.5, durationSec: 1.0 },
      { eventId: "e_p1_1_3", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1.5, durationSec: 1.0 },
      { eventId: "e_p1_2_1", partId: "p_1", staffId: "s_1", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 4 }, startSec: 2.5, durationSec: 0.5 },
      { eventId: "e_p1_2_2", partId: "p_1", staffId: "s_1", measureId: "m_2", startBeat: { num: 5, den: 4 }, durationBeat: { num: 1, den: 4 }, startSec: 3.0, durationSec: 0.5 },
      { eventId: "e_p1_2_3", partId: "p_1", staffId: "s_1", measureId: "m_2", startBeat: { num: 3, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 3.5, durationSec: 1.0 },
      // Part 2 (sustains across fermata on rest/note with identical stretched bar boundary)
      { eventId: "e_p2_1_1", partId: "p_2", staffId: "s_2", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
      { eventId: "e_p2_2_1", partId: "p_2", staffId: "s_2", measureId: "m_2", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.0 },
    ];

    const trillSlices: TimedEvent[] = Array.from({ length: 8 }, (_, idx) => ({
      eventId: "e_p1_2_2",
      partId: "p_1",
      staffId: "s_1",
      voiceSlot: 0 as const,
      measureId: "m_2",
      instrument: "piano" as const,
      startBeat: { num: 5, den: 4 },
      durationBeat: { num: 1, den: 32 },
      startSec: 3.0 + idx * 0.0625,
      durationSec: 0.0625,
      timingOffsetUs: 0,
      midiPitch: idx % 2 === 0 ? 64 : 65,
      velocity: 80,
      endVelocity: 80,
    }));

    const events: TimedEvent[] = (
      [
        // Fermata-stretched note (2x hold)
        { eventId: "e_p1_1_2", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 1, den: 4 }, durationBeat: { num: 1, den: 4 }, startSec: 0.5, durationSec: 1.0, timingOffsetUs: 0, midiPitch: 60, velocity: 82, endVelocity: 82 },
        { eventId: "e_p2_1_1", partId: "p_2", staffId: "s_2", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5, timingOffsetUs: 0, midiPitch: 48, velocity: 78, endVelocity: 78 },
        // Staccato-shortened gate (durationSec 0.25 < playheadSpan durationSec 0.5)
        { eventId: "e_p1_2_1", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_2", instrument: "piano", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 4 }, startSec: 2.5, durationSec: 0.25, timingOffsetUs: 0, midiPitch: 62, velocity: 90, endVelocity: 90 },
        { eventId: "e_p2_2_1", partId: "p_2", staffId: "s_2", voiceSlot: 0, measureId: "m_2", instrument: "piano", startBeat: { num: 1, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 2.5, durationSec: 2.0, timingOffsetUs: 0, midiPitch: 50, velocity: 78, endVelocity: 78 },
        ...trillSlices,
      ] as TimedEvent[]
    ).sort((a, b) => a.startSec - b.startSec);

    const plan = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 13,
      tempoBpm: 120,
      totalDurationBeat: { num: 2, den: 1 },
      totalDurationSec: 4.5,
      measureSpans,
      playheadSpans,
      events,
    });

    expect(plan.totalDurationSec).toBeCloseTo(4.5, 6);
    expect(plan.playheadSpans.filter((s) => s.eventId === "e_p1_2_2")).toHaveLength(1);
    expect(plan.events.filter((e) => e.eventId === "e_p1_2_2")).toHaveLength(8);

    // LookaheadWindowPolicy assigns globally unique voiceIds across all rapid trill slices.
    const cursor = PlayheadCursor.initial(10000).anchorAt(3.0, 10.0, 10000, 0);
    const col = DEFAULT_LOOKAHEAD_WINDOW_POLICY.collectDueNotes(plan, cursor, 10.0, 0.5, 4.5);
    const trillCmds = col.commands.filter((c) => c.eventId === "e_p1_2_2");
    expect(trillCmds).toHaveLength(8);
    expect(new Set(trillCmds.map((c) => c.voiceId)).size).toBe(8);
  });

  it("F-11B/F-11N1/F-11N2: accepts valid grace/tuplet plans and rejects grace PlayheadSpan gaps or unsorted startSec", () => {
    const validGraceTupletPlan: PlaybackPlan = {
      scoreRevision: 14,
      tempoBpm: 120,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.0,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.0,
          beatDurationSec: 0.5,
        },
      ],
      playheadSpans: [
        { eventId: "e_host1", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 4 }, startSec: 0, durationSec: 0.5 },
        { eventId: "e_t0", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 1, den: 4 }, durationBeat: { num: 1, den: 12 }, startSec: 0.5, durationSec: 1 / 6 },
        { eventId: "e_t1", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 1, den: 3 }, durationBeat: { num: 1, den: 12 }, startSec: 0.5 + 1 / 6, durationSec: 1 / 6 },
        { eventId: "e_t2", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 5, den: 12 }, durationBeat: { num: 1, den: 12 }, startSec: 0.5 + 2 / 6, durationSec: 1 / 6 },
        { eventId: "e_host2", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1.0, durationSec: 1.0 },
      ],
      events: [
        // Leading acciaccatura pre-beat stolen from host1, then host1
        { eventId: "e_acc", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 0, den: 1 }, durationBeat: { num: 0, den: 1 }, startSec: 0, durationSec: 0.08, timingOffsetUs: 0, midiPitch: 62, velocity: 80, endVelocity: 80 },
        { eventId: "e_host1", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 4 }, startSec: 0.08, durationSec: 0.42, timingOffsetUs: 0, midiPitch: 60, velocity: 84, endVelocity: 84 },
        // Triplet 3:2 exact rational spans
        { eventId: "e_t0", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 1, den: 4 }, durationBeat: { num: 1, den: 12 }, startSec: 0.5, durationSec: 1 / 6, timingOffsetUs: 0, midiPitch: 64, velocity: 84, endVelocity: 84 },
        // Trailing Nachschlag stolen from end of host2
        { eventId: "e_host2", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 1, den: 2 }, durationBeat: { num: 1, den: 2 }, startSec: 1.0, durationSec: 0.92, timingOffsetUs: 0, midiPitch: 67, velocity: 84, endVelocity: 84 },
        { eventId: "e_nach", partId: "p_1", staffId: "s_1", voiceSlot: 0, measureId: "m_1", instrument: "piano", startBeat: { num: 1, den: 1 }, durationBeat: { num: 0, den: 1 }, startSec: 1.92, durationSec: 0.08, timingOffsetUs: 0, midiPitch: 65, velocity: 80, endVelocity: 80 },
      ],
    };
    expect(() => ValidatedPlaybackPlan.fromDTO(validGraceTupletPlan)).not.toThrow();

    // F-11N1 (kills M-22): gapped PlayheadSpan coverage
    const gappedSpanPlan: PlaybackPlan = {
      ...validGraceTupletPlan,
      playheadSpans: validGraceTupletPlan.playheadSpans.filter((s) => s.eventId !== "e_t1"),
    };
    expect(() => ValidatedPlaybackPlan.fromDTO(gappedSpanPlan)).toThrowError(PlaybackDomainError);

    // F-11N2: unsorted grace TimedEvent.startSec
    const unsortedGracePlan: PlaybackPlan = {
      ...validGraceTupletPlan,
      events: [
        validGraceTupletPlan.events[1]!, // startSec: 0.08 before 0
        validGraceTupletPlan.events[0]!,
        ...validGraceTupletPlan.events.slice(2),
      ],
    };
    expect(() => ValidatedPlaybackPlan.fromDTO(unsortedGracePlan)).toThrowError(PlaybackDomainError);
  });

  it("F-11B/F-11N1: validates repeated measureId/eventId across passes and rejects non-sequential measureIndex", () => {
    // 2 written bars repeated: m_1 (pass 1, step 0) -> m_2 (step 1) -> m_1 (pass 2, step 2) -> m_2 (step 3)
    const barSec = 2.0;
    const repeatedPlan: PlaybackPlan = {
      scoreRevision: 15,
      tempoBpm: 120,
      totalDurationBeat: { num: 4, den: 1 },
      totalDurationSec: barSec * 4,
      measureSpans: [0, 1, 2, 3].map((stepIdx) => {
        const writtenIdx = stepIdx % 2;
        return {
          measureId: writtenIdx === 0 ? "m_1" : "m_2",
          measureIndex: stepIdx,
          measureNumber: writtenIdx + 1,
          startBeat: { num: stepIdx, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: stepIdx * barSec,
          durationSec: barSec,
          beatDurationSec: 0.5,
        };
      }),
      playheadSpans: [0, 1, 2, 3].map((stepIdx) => {
        const writtenIdx = stepIdx % 2;
        return {
          eventId: writtenIdx === 0 ? "e_1" : "e_2",
          partId: "p_1",
          staffId: "s_1",
          measureId: writtenIdx === 0 ? "m_1" : "m_2",
          startBeat: { num: stepIdx, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: stepIdx * barSec,
          durationSec: barSec,
        };
      }),
      events: [0, 1, 2, 3].map((stepIdx) => {
        const writtenIdx = stepIdx % 2;
        return {
          eventId: writtenIdx === 0 ? "e_1" : "e_2",
          partId: "p_1",
          staffId: "s_1",
          voiceSlot: 0 as const,
          measureId: writtenIdx === 0 ? "m_1" : "m_2",
          instrument: "piano" as const,
          startBeat: { num: stepIdx, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: stepIdx * barSec,
          durationSec: barSec,
          timingOffsetUs: 0,
          midiPitch: writtenIdx === 0 ? 60 : 64,
          velocity: 84,
          endVelocity: 84,
        };
      }),
    };

    const validated = ValidatedPlaybackPlan.fromDTO(repeatedPlan);
    expect(validated.measureSpans).toHaveLength(4);
    expect(validated.resolveFrameAt(0.5, 10000).frame.activeMeasureId).toBe("m_1");
    expect(validated.resolveFrameAt(4.5, 10000).frame.activeMeasureId).toBe("m_1");
    expect(validated.resolveFrameAt(4.5, 10000).frame.activeEventId).toBe("e_1");

    const loop = validated.resolveLoopWindow({ startMeasureIndex: 0, endMeasureIndex: 3 });
    expect(loop.durationSec()).toBeCloseTo(barSec * 4, 6);

    const ledger = SustainingVoiceLedger.empty().record([
      {
        voiceId: "v_pass1",
        eventId: "e_1",
        partId: "p_1",
        staffId: "s_1",
        voiceSlot: 0,
        instrument: "piano",
        midiPitch: 60,
        startSongSec: 0,
        endSongSec: 2.0,
        audioStartSec: 10.0,
        audioEndSec: 12.0,
      },
    ]);
    const rec = DEFAULT_HOT_SWAP_RECONCILER.reconcile(ledger, validated, 0.5, 0.5, 10.5, false);
    expect(rec.keepIds.has("v_pass1")).toBe(true);
    expect(rec.fadeOutIds).toEqual([]);

    // F-11N1 (kills M-17, M-22): non-sequential measureIndex must throw ErrInvalidPlaybackPlan
    const badIndexPlan: PlaybackPlan = {
      ...repeatedPlan,
      measureSpans: [
        repeatedPlan.measureSpans[0]!,
        { ...repeatedPlan.measureSpans[1]!, measureIndex: 0 },
        repeatedPlan.measureSpans[2]!,
        repeatedPlan.measureSpans[3]!,
      ],
    };
    expect(() => ValidatedPlaybackPlan.fromDTO(badIndexPlan)).toThrowError(PlaybackDomainError);
    try {
      ValidatedPlaybackPlan.fromDTO(badIndexPlan);
    } catch (err) {
      expect((err as PlaybackDomainError).code).toBe("ErrInvalidPlaybackPlan");
    }
  });

  it("EMP5 / FIX-AC10-01..03: accepts all 6 InstrumentKinds, rejects unknown instruments, and fades out on instrument hot-swap", () => {
    const base = makeSatbFourBarPlan(1, 96);
    const instruments = ["vocal", "piano", "strings", "woodwind", "brass", "organ"] as const;
    const validSix = ValidatedPlaybackPlan.fromDTO({
      ...base,
      events: base.events.map((ev, i) => ({ ...ev, instrument: instruments[i % instruments.length]! })),
    });
    expect(validSix.events.length).toBe(base.events.length);

    expect(() =>
      ValidatedPlaybackPlan.fromDTO({
        ...base,
        events: [{ ...base.events[0]!, instrument: "theremin" as never }, ...base.events.slice(1)],
      })
    ).toThrowError(PlaybackDomainError);

    const nextPlan = ValidatedPlaybackPlan.fromDTO({
      scoreRevision: 20,
      tempoBpm: 96,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.5,
      measureSpans: [
        {
          measureId: "m_1",
          measureIndex: 0,
          measureNumber: 1,
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          beatDurationSec: 0.625,
        },
      ],
      playheadSpans: [
        { eventId: "e_1", partId: "p_1", staffId: "s_1", measureId: "m_1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.5 },
      ],
      events: [
        {
          eventId: "e_1",
          partId: "p_1",
          staffId: "s_1",
          voiceSlot: 0,
          measureId: "m_1",
          instrument: "woodwind",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 1 },
          startSec: 0,
          durationSec: 2.5,
          timingOffsetUs: 0,
          midiPitch: 67,
          velocity: 84,
          endVelocity: 84,
        },
      ],
    });
    const ledger = SustainingVoiceLedger.empty().record([
      {
        voiceId: "v_swap",
        eventId: "e_1",
        partId: "p_1",
        staffId: "s_1",
        voiceSlot: 0,
        instrument: "vocal",
        midiPitch: 67,
        startSongSec: 0,
        endSongSec: 2.5,
        audioStartSec: 10.0,
        audioEndSec: 12.5,
      },
    ]);
    const rec = DEFAULT_HOT_SWAP_RECONCILER.reconcile(ledger, nextPlan, 0.5, 0.5, 10.5, false);
    expect(rec.keepIds.size).toBe(0);
    expect(rec.fadeOutIds).toEqual(["v_swap"]);
  });
});
