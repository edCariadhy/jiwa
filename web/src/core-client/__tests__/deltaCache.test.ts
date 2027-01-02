import { describe, expect, it } from "vitest";
import type {
  AddSpanPayload,
  BuiltinTimbrePresetID,
  Command,
  CustomTimbrePreset,
  DirectionCategory,
  DirectionPlacement,
  DirectionSpanDTO,
  DirectorNoteDTO,
  DynamicLevel,
  MeasureDTO,
  MeasureMetaDTO,
  PartTimbre,
  PartTimbrePlan,
  PlaybackPlan,
  RemoveDirectorNote,
  ScoreDTO,
  ScoreDelta,
  SetDynamic,
  SpanDTO,
  TimedEvent,
  TimbrePresetID,
  TimbreShape,
  UpsertDirection,
  UpsertDirectorNote,
} from "../../contracts";
import { ImmutableDeltaScoreCache } from "../deltaCache";

function makeMeasure(id: string, index: number, staffNum: number, isBar0 = false): { meta: MeasureMetaDTO; measure: MeasureDTO } {
  return {
    meta: isBar0
      ? {
          measureId: id,
          index,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
          tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
        }
      : { measureId: id, index },
    measure: {
      measureId: id,
      voices: [
        {
          voiceId: `v_${staffNum}_${index + 1}`,
          events: [
            {
              eventId: `e_${staffNum}_${index + 1}`,
              kind: "rest",
              duration: { num: 1, den: 1 },
            },
          ],
        },
      ],
    },
  };
}

function makeSATBPianoScore(count: number): ScoreDTO {
  const metas: MeasureMetaDTO[] = [];
  for (let i = 0; i < count; i++) {
    metas.push(makeMeasure(`m_${i + 1}`, i, 0, i === 0).meta);
  }
  const makeMeasures = (staffNum: number) =>
    Array.from({ length: count }, (_, i) => makeMeasure(`m_${i + 1}`, i, staffNum, i === 0).measure);

  return {
    schemaVersion: "2.0",
    nextId: count * 12 + 20,
    metadata: { title: "SATB + Piano", composer: "" },
    measureMap: metas,
    parts: [
      { partId: "p_1", name: "Soprano", shortName: "S", role: "soprano", staves: [{ staffId: "s_1", clef: "treble", measures: makeMeasures(1) }] },
      { partId: "p_2", name: "Alto", shortName: "A", role: "alto", staves: [{ staffId: "s_2", clef: "treble", measures: makeMeasures(2) }] },
      { partId: "p_3", name: "Tenor", shortName: "T", role: "tenor", staves: [{ staffId: "s_3", clef: "treble-8vb", measures: makeMeasures(3) }] },
      { partId: "p_4", name: "Bass", shortName: "B", role: "bass", staves: [{ staffId: "s_4", clef: "bass", measures: makeMeasures(4) }] },
      {
        partId: "p_5",
        name: "Piano",
        shortName: "Pno",
        role: "piano",
        staves: [
          { staffId: "s_5", clef: "treble", measures: makeMeasures(5) },
          { staffId: "s_6", clef: "bass", measures: makeMeasures(6) },
        ],
      },
    ],
    spans: [],
  };
}

describe("ImmutableDeltaScoreCache", () => {
  it("applies single-measure O(k) multistaff patch immutably across 6 staves without mutating untouched parts", () => {
    const initial = makeSATBPianoScore(4);
    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const delta: ScoreDelta = {
      nextId: 100,
      measureOrderChanged: false,
      spansChanged: true,
      spans: [{ spanId: "dyn_99", kind: "dynamic", staffId: "s_2", startEventId: "e_98", level: "mf" }],
      updatedMeasures: [
        {
          measureId: "m_2",
          meta: { measureId: "m_2", index: 1 },
          staffMeasures: [
            {
              partId: "p_2",
              staffId: "s_2",
              measure: {
                measureId: "m_2",
                voices: [
                  {
                    voiceId: "v_2_2",
                    events: [
                      {
                        eventId: "e_98",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "E", alter: 0, octave: 4 },
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const next = cache.applyDelta(delta);
    expect(next).not.toBe(initial);
    expect(next.nextId).toBe(100);
    expect(next.spans).toHaveLength(1);
    expect(next.parts[1]?.staves[0]?.measures[1]?.voices[0]?.events[0]?.eventId).toBe("e_98");
    // Untouched parts and untouched measures retain exact referential equality
    expect(next.parts[0]).toBe(initial.parts[0]);
    expect(next.parts[4]).toBe(initial.parts[4]);
    expect(next.parts[1]?.staves[0]?.measures[0]).toBe(initial.parts[1]?.staves[0]?.measures[0]);
  });

  it("handles multistaff measure append/delete splice and metadata updates across 300 measures", () => {
    const score300 = makeSATBPianoScore(300);
    const cache = new ImmutableDeltaScoreCache();
    cache.replace(score300);

    const ids301 = [...score300.measureMap.map((m) => m.measureId), "m_301"];
    const staffMeasures = [
      { partId: "p_1", staffId: "s_1", measure: makeMeasure("m_301", 300, 1).measure },
      { partId: "p_2", staffId: "s_2", measure: makeMeasure("m_301", 300, 2).measure },
      { partId: "p_3", staffId: "s_3", measure: makeMeasure("m_301", 300, 3).measure },
      { partId: "p_4", staffId: "s_4", measure: makeMeasure("m_301", 300, 4).measure },
      { partId: "p_5", staffId: "s_5", measure: makeMeasure("m_301", 300, 5).measure },
      { partId: "p_5", staffId: "s_6", measure: makeMeasure("m_301", 300, 6).measure },
    ];

    const appended = cache.applyDelta({
      nextId: 5000,
      metadata: { title: "Choral Symphony", composer: "Jiwa" },
      measureOrderChanged: true,
      measureIds: ids301,
      spansChanged: false,
      updatedMeasures: [
        {
          measureId: "m_301",
          meta: makeMeasure("m_301", 300, 1).meta,
          staffMeasures,
        },
      ],
    });

    expect(appended.measureMap).toHaveLength(301);
    expect(appended.parts[4]?.staves[1]?.measures).toHaveLength(301);
    expect(appended.metadata).toEqual({ title: "Choral Symphony", composer: "Jiwa" });
    expect(appended.parts[4]?.staves[1]?.measures[300]?.measureId).toBe("m_301");

    const idsRemoved = ids301.slice(0, 300);
    const deleted = cache.applyDelta({
      nextId: 5000,
      measureOrderChanged: true,
      measureIds: idsRemoved,
      spansChanged: false,
      updatedMeasures: [],
    });
    expect(deleted.measureMap).toHaveLength(300);
    expect(deleted.parts[0]?.staves[0]?.measures).toHaveLength(300);
    expect(deleted.parts[4]?.staves[1]?.measures).toHaveLength(300);
  });

  it("applies ChordEventDTO, 4-voice measures, and TieSpanDTO.tiePitch deltas cleanly", () => {
    const initial = makeSATBPianoScore(2);
    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const chordDelta: ScoreDelta = {
      nextId: 250,
      measureOrderChanged: false,
      spansChanged: true,
      spans: [
        {
          spanId: "tie_c4",
          kind: "tie",
          staffId: "s_5",
          voiceSlot: 3,
          startEventId: "e_ch_1",
          endEventId: "e_ch_2",
          tiePitch: { step: "C", alter: 0, octave: 4 },
        },
      ],
      updatedMeasures: [
        {
          measureId: "m_1",
          meta: initial.measureMap[0]!,
          staffMeasures: [
            {
              partId: "p_5",
              staffId: "s_5",
              measure: {
                measureId: "m_1",
                voices: [0, 1, 2, 3].map((slot) => ({
                  voiceId: `v_5_1_${slot}`,
                  events:
                    slot === 3
                      ? [
                          {
                            eventId: "e_ch_1",
                            kind: "chord" as const,
                            duration: { num: 1, den: 1 },
                            pitches: [
                              { step: "C", alter: 0, octave: 4 },
                              { step: "E", alter: 0, octave: 4 },
                              { step: "G", alter: 0, octave: 4 },
                            ],
                          },
                        ]
                      : [
                          {
                            eventId: `e_r_${slot}`,
                            kind: "rest" as const,
                            duration: { num: 1, den: 1 },
                          },
                        ],
                })),
              },
            },
          ],
        },
      ],
    };

    const next = cache.applyDelta(chordDelta);
    const m0 = next.parts[4]?.staves[0]?.measures[0];
    expect(m0?.voices).toHaveLength(4);
    const ev = m0?.voices[3]?.events[0];
    expect(ev?.kind).toBe("chord");
    if (ev?.kind === "chord") {
      expect(ev.pitches).toHaveLength(3);
    }
    expect(next.spans).toHaveLength(1);
    expect(next.spans[0]).toMatchObject({
      kind: "tie",
      voiceSlot: 3,
      tiePitch: { step: "C", alter: 0, octave: 4 },
    });
  });

  it("FIX-AC2-01: preserves non-empty customTimbres and per-part timbre across single-measure PutEvent delta", () => {
    const customPreset: CustomTimbrePreset = {
      id: "velvet-choir",
      name: "Velvet Choir",
      basePresetId: "choir-aah",
      shape: { brightnessPct: 40, warmthPct: 85, vibratoDepthCents: 0 },
    };
    const base = makeSATBPianoScore(4);
    const sopranoTimbre: PartTimbre = { presetId: "custom:velvet-choir", shape: { attackMs: 55 } };
    const bassTimbre: PartTimbre = { presetId: "pizzicato-strings" };
    const initial: ScoreDTO = {
      ...base,
      customTimbres: [customPreset],
      parts: base.parts.map((p, idx) => {
        if (idx === 0) return { ...p, timbre: sopranoTimbre };
        if (idx === 3) return { ...p, timbre: bassTimbre };
        return p;
      }),
    };
    const initialSnapshotJson = JSON.stringify(initial);

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const next = cache.applyDelta({
      nextId: 120,
      measureOrderChanged: false,
      spansChanged: false,
      updatedMeasures: [
        {
          measureId: "m_2",
          meta: { measureId: "m_2", index: 1 },
          staffMeasures: [
            {
              partId: "p_1",
              staffId: "s_1",
              measure: {
                measureId: "m_2",
                voices: [
                  {
                    voiceId: "v_1_2",
                    events: [
                      {
                        eventId: "e_timbre_1",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "G", alter: 0, octave: 4 },
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(next).not.toBe(initial);
    expect(next.customTimbres).toEqual([customPreset]);
    expect(next.parts[0]?.timbre).toEqual(sopranoTimbre);
    expect(next.parts[3]?.timbre).toEqual(bassTimbre);
    // FIX-AC2-04: referential sharing and zero mutation on prev
    expect(next.parts[3]).toBe(initial.parts[3]);
    expect(JSON.stringify(initial)).toBe(initialSnapshotJson);
  });

  it("FIX-AC2-02: keeps customTimbres absent (undefined, not []) when omitted on previous snapshot", () => {
    const initial = makeSATBPianoScore(2);
    expect("customTimbres" in initial).toBe(false);

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const next = cache.applyDelta({
      nextId: 130,
      measureOrderChanged: false,
      spansChanged: false,
      updatedMeasures: [
        {
          measureId: "m_1",
          meta: initial.measureMap[0]!,
          staffMeasures: [
            {
              partId: "p_1",
              staffId: "s_1",
              measure: {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: "v_1_1",
                    events: [
                      {
                        eventId: "e_absent_1",
                        kind: "note",
                        duration: { num: 1, den: 2 },
                        pitch: { step: "C", alter: 0, octave: 5 },
                      },
                    ],
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect("customTimbres" in next).toBe(false);
    expect(next.customTimbres).toBeUndefined();
    expect(JSON.stringify(next)).not.toContain("customTimbres");
  });

  it("FIX-AC2-03 & FIX-AC2-04: preserves explicit empty customTimbres: [] and PartDTO.timbre across measureOrderChanged splice", () => {
    const base = makeSATBPianoScore(3);
    const feltPiano: PartTimbre = { presetId: "felt-piano" };
    const initial: ScoreDTO = {
      ...base,
      customTimbres: [],
      parts: base.parts.map((p, idx) => (idx === 4 ? { ...p, timbre: feltPiano } : p)),
    };
    const prevPartsRef = initial.parts;
    const prevMeasure0Ref = initial.parts[0]?.staves[0]?.measures[0];

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const next = cache.applyDelta({
      nextId: 200,
      measureOrderChanged: true,
      measureIds: ["m_1", "m_2", "m_3", "m_4"],
      spansChanged: false,
      updatedMeasures: [
        {
          measureId: "m_4",
          meta: makeMeasure("m_4", 3, 0).meta,
          staffMeasures: [
            { partId: "p_1", staffId: "s_1", measure: makeMeasure("m_4", 3, 1).measure },
            { partId: "p_2", staffId: "s_2", measure: makeMeasure("m_4", 3, 2).measure },
            { partId: "p_3", staffId: "s_3", measure: makeMeasure("m_4", 3, 3).measure },
            { partId: "p_4", staffId: "s_4", measure: makeMeasure("m_4", 3, 4).measure },
            { partId: "p_5", staffId: "s_5", measure: makeMeasure("m_4", 3, 5).measure },
            { partId: "p_5", staffId: "s_6", measure: makeMeasure("m_4", 3, 6).measure },
          ],
        },
      ],
    });

    expect(next).not.toBe(initial);
    expect(Array.isArray(next.customTimbres)).toBe(true);
    expect(next.customTimbres).toEqual([]);
    expect(next.parts[4]?.timbre).toEqual(feltPiano);
    expect(next.parts[4]?.staves[1]?.measures).toHaveLength(4);
    expect(initial.parts).toBe(prevPartsRef);
    expect(initial.parts[0]?.staves[0]?.measures[0]).toBe(prevMeasure0Ref);
    expect(initial.parts[4]?.staves[1]?.measures).toHaveLength(3);
  });

  it("FIX-AC1-01..03: re-exports all 14 built-in presets, 12-key PartTimbrePlan, and timbre commands from contracts barrel", () => {
    const builtins: readonly BuiltinTimbrePresetID[] = [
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
    const customRef: TimbrePresetID = "custom:velvet-choir";
    const shape: TimbreShape = {
      brightnessPct: 40,
      attackMs: 30,
      releaseMs: 200,
      vibratoDepthCents: 0,
      vibratoRateTenthsHz: 50,
      warmthPct: 85,
      vowelMorphPct: 0,
    };
    const partTimbre: PartTimbre = { presetId: customRef, shape };
    const customPreset: CustomTimbrePreset = {
      id: "velvet-choir",
      name: "Velvet Choir",
      basePresetId: "choir-aah",
      shape,
    };
    const cmds: readonly Command[] = [
      {
        type: "AddPart",
        role: "piano",
        name: "Piano",
        shortName: "Pno",
        clefs: ["treble", "bass"],
        timbre: { presetId: "grand-piano" },
      },
      { type: "SetPartTimbre", partId: "p_1", timbre: partTimbre },
      { type: "SetPartTimbre", partId: "p_1", timbre: null },
      { type: "SaveCustomTimbre", preset: customPreset },
      { type: "DeleteCustomTimbre", id: "velvet-choir" },
    ];
    const planEntry: PartTimbrePlan = {
      partId: "p_1",
      presetId: customRef,
      basePresetId: "choir-aah",
      instrument: "vocal",
      midiProgram: 53,
      brightnessPct: 40,
      attackMs: 30,
      releaseMs: 200,
      vibratoDepthCents: 0,
      vibratoRateTenthsHz: 50,
      warmthPct: 85,
      vowelMorphPct: 0,
    };
    const plan: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 120,
      totalDurationBeat: { num: 4, den: 1 },
      totalDurationSec: 8,
      partTimbres: [planEntry],
      events: [],
      playheadSpans: [],
      measureSpans: [],
    };

    expect(builtins).toHaveLength(14);
    expect(cmds).toHaveLength(5);
    expect(Object.keys(planEntry)).toHaveLength(12);
    expect(plan.partTimbres?.[0]?.presetId).toBe("custom:velvet-choir");
  });

  it("AC-3a: inserts directorNotes from absent prev snapshot without mutating frozen prev", () => {
    const initial = Object.freeze(makeSATBPianoScore(2));
    expect(Object.prototype.hasOwnProperty.call(initial, "directorNotes")).toBe(false);

    const dn1: DirectorNoteDTO = Object.freeze({ noteId: "dn_1", measureId: "m_1", text: "Warm tone" });
    const delta: ScoreDelta = Object.freeze({
      nextId: 101,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: true,
      directorNotes: Object.freeze([dn1]),
    });

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);
    const next = cache.applyDelta(delta);

    expect(next).not.toBe(initial);
    expect(Object.prototype.hasOwnProperty.call(initial, "directorNotes")).toBe(false);
    expect(next.directorNotes).toEqual([dn1]);
  });

  it("AC-3b: updates existing directorNotes without mutating frozen prev.directorNotes", () => {
    const dn1: DirectorNoteDTO = Object.freeze({ noteId: "dn_1", measureId: "m_1", text: "Cue violins" });
    const dn2: DirectorNoteDTO = Object.freeze({ noteId: "dn_2", measureId: "m_2", partId: "p_1", text: "Hold fermata" });
    const prevNotes = Object.freeze([dn1]);
    const initial = Object.freeze({ ...makeSATBPianoScore(2), directorNotes: prevNotes });

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);
    const next = cache.applyDelta(
      Object.freeze({
        nextId: 102,
        measureOrderChanged: false,
        updatedMeasures: [],
        spansChanged: false,
        directorNotesChanged: true,
        directorNotes: Object.freeze([dn1, dn2]),
      }),
    );

    expect(next.directorNotes).toEqual([dn1, dn2]);
    expect(initial.directorNotes).toBe(prevNotes);
    expect(initial.directorNotes).toHaveLength(1);
  });

  it("AC-3c: omits directorNotes own property when directorNotesChanged is true and directorNotes is undefined", () => {
    const dn1: DirectorNoteDTO = { noteId: "dn_1", measureId: "m_1", text: "Clear me" };
    const initial: ScoreDTO = { ...makeSATBPianoScore(2), directorNotes: [dn1] };

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);
    const next = cache.applyDelta({
      nextId: 103,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: true,
    });

    expect(Object.prototype.hasOwnProperty.call(next, "directorNotes")).toBe(false);
    expect(next.directorNotes).toBeUndefined();
    expect(JSON.stringify(next)).not.toContain("directorNotes");
  });

  it("AC-3d: omits directorNotes own property when directorNotesChanged is true and directorNotes is empty []", () => {
    const dn1: DirectorNoteDTO = { noteId: "dn_1", measureId: "m_1", text: "Clear me" };
    const initial: ScoreDTO = { ...makeSATBPianoScore(2), directorNotes: [dn1] };

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);
    const next = cache.applyDelta({
      nextId: 104,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: true,
      directorNotes: [],
    });

    expect(Object.prototype.hasOwnProperty.call(next, "directorNotes")).toBe(false);
    expect(next.directorNotes).toBeUndefined();
    expect(JSON.stringify(next)).not.toContain("directorNotes");
  });

  it("AC-3e: preserves prev.directorNotes by exact reference on unrelated edits (false, omitted, and stale payload)", () => {
    const dn1: DirectorNoteDTO = Object.freeze({ noteId: "dn_1", measureId: "m_1", text: "Keep ref" });
    const dnStale: DirectorNoteDTO = { noteId: "dn_99", measureId: "m_2", text: "Stale" };
    const prevNotes = Object.freeze([dn1]);
    const initial = Object.freeze({ ...makeSATBPianoScore(2), directorNotes: prevNotes });

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const nextFalse = cache.applyDelta({
      nextId: 105,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: false,
    });
    expect(nextFalse.directorNotes).toBe(prevNotes);

    const nextOmitted = cache.applyDelta({
      nextId: 106,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
    });
    expect(nextOmitted.directorNotes).toBe(prevNotes);

    const nextStale = cache.applyDelta({
      nextId: 107,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: false,
      directorNotes: [dnStale],
    });
    expect(nextStale.directorNotes).toBe(prevNotes);
  });

  it("AC-3f: keeps directorNotes own property omitted on unrelated edits when absent on prev", () => {
    const initial = Object.freeze(makeSATBPianoScore(2));
    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const nextOmitted = cache.applyDelta({
      nextId: 108,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
    });
    expect(Object.prototype.hasOwnProperty.call(nextOmitted, "directorNotes")).toBe(false);

    const nextFalseWithStale = cache.applyDelta({
      nextId: 109,
      measureOrderChanged: false,
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: false,
      directorNotes: [{ noteId: "dn_stale", measureId: "m_1", text: "Ignored" }],
    });
    expect(Object.prototype.hasOwnProperty.call(nextFalseWithStale, "directorNotes")).toBe(false);
  });

  it("AC-3: handles directorNotes across measureOrderChanged delete splice (pruned vs preserved)", () => {
    const dn1: DirectorNoteDTO = Object.freeze({ noteId: "dn_1", measureId: "m_1", text: "Bar 1 note" });
    const dn3: DirectorNoteDTO = Object.freeze({ noteId: "dn_3", measureId: "m_3", text: "Bar 3 note" });
    const prevNotes = Object.freeze([dn1, dn3]);
    const initial = Object.freeze({ ...makeSATBPianoScore(3), directorNotes: prevNotes });

    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    // Measure order change without directorNotesChanged preserves prevNotes reference.
    const preserved = cache.applyDelta({
      nextId: 110,
      measureOrderChanged: true,
      measureIds: ["m_1", "m_2"],
      updatedMeasures: [],
      spansChanged: false,
    });
    expect(preserved.measureMap).toHaveLength(2);
    expect(preserved.directorNotes).toBe(prevNotes);

    // Measure order change with directorNotesChanged: true and []/undefined omits key.
    const pruned = cache.applyDelta({
      nextId: 111,
      measureOrderChanged: true,
      measureIds: ["m_2"],
      updatedMeasures: [],
      spansChanged: false,
      directorNotesChanged: true,
      directorNotes: [],
    });
    expect(pruned.measureMap).toHaveLength(1);
    expect(Object.prototype.hasOwnProperty.call(pruned, "directorNotes")).toBe(false);
  });

  it("AC-1 & AC-2: re-exports 13 DynamicLevel, Direction/DirectorNote DTOs, commands, TimedEvent.timbrePresetId, and rejects invalid shapes", () => {
    const dynamics: readonly DynamicLevel[] = [
      "ppp",
      "pp",
      "p",
      "mp",
      "mf",
      "f",
      "ff",
      "fff",
      "sfz",
      "sf",
      "fz",
      "fp",
      "sfp",
    ];
    const categories: readonly DirectionCategory[] = ["technique", "expression", "tempo", "rehearsal"];
    const placements: readonly DirectionPlacement[] = ["above", "below"];

    const dirSpan: DirectionSpanDTO = {
      spanId: "dir_1",
      kind: "direction",
      staffId: "s_1",
      startEventId: "e_1",
      category: "technique",
      text: "pizz.",
      placement: "above",
    };
    const asSpan: SpanDTO = dirSpan;
    const barNote: DirectorNoteDTO = { noteId: "dn_1", measureId: "m_1", text: "Watch cutoff" };
    const partNote: DirectorNoteDTO = { noteId: "dn_2", measureId: "m_2", partId: "p_1", text: "Play near bridge" };

    const addDirPayload: AddSpanPayload = {
      kind: "direction",
      staffId: "s_1",
      startEventId: "e_1",
      category: "rehearsal",
      text: "A",
    };
    const setDynCmd: SetDynamic = { type: "SetDynamic", staffId: "s_1", startEventId: "e_1", level: "sfz" };
    const clearDynCmd: SetDynamic = { type: "SetDynamic", staffId: "s_1", startEventId: "e_1", level: null };
    const upsertDirCmd: UpsertDirection = {
      type: "UpsertDirection",
      spanId: "dir_1",
      staffId: "s_1",
      startEventId: "e_1",
      category: "expression",
      text: "dolce",
      placement: "below",
    };
    const upsertNoteCmd: UpsertDirectorNote = {
      type: "UpsertDirectorNote",
      measureId: "m_1",
      partId: "p_1",
      text: "Breath mark",
    };
    const removeNoteCmd: RemoveDirectorNote = { type: "RemoveDirectorNote", noteId: "dn_1" };
    const commands: readonly Command[] = [
      { type: "AddSpan", span: addDirPayload },
      setDynCmd,
      clearDynCmd,
      upsertDirCmd,
      upsertNoteCmd,
      removeNoteCmd,
    ];

    const timedEvent: TimedEvent = {
      eventId: "e_1",
      partId: "p_1",
      staffId: "s_1",
      voiceSlot: 0,
      measureId: "m_1",
      instrument: "strings",
      timbrePresetId: "pizzicato-strings",
      startBeat: { num: 0, den: 1 },
      durationBeat: { num: 1, den: 4 },
      startSec: 0,
      durationSec: 0.5,
      timingOffsetUs: 0,
      midiPitch: 67,
      velocity: 90,
      endVelocity: 90,
    };

    // Compile-time mutant killers verifying required-nullable level and exact unions.
    // @ts-expect-error SetDynamic.level is required nullable, never optional
    const missingLevel: SetDynamic = { type: "SetDynamic", staffId: "s_1", startEventId: "e_1" };
    // @ts-expect-error rfz is not a valid DynamicLevel token
    const badDynamic: DynamicLevel = "rfz";
    // @ts-expect-error ornament is not a valid DirectionCategory
    const badCategory: DirectionCategory = "ornament";
    // @ts-expect-error left is not a valid DirectionPlacement
    const badPlacement: DirectionPlacement = "left";
    // @ts-expect-error DirectionSpanDTO requires category and text
    const badDirSpan: DirectionSpanDTO = { spanId: "dir_2", kind: "direction", staffId: "s_1", startEventId: "e_1" };
    // @ts-expect-error AddSpanPayload direction variant requires category and text
    const badAddDir: AddSpanPayload = { kind: "direction", staffId: "s_1", startEventId: "e_1" };

    expect(dynamics).toHaveLength(13);
    expect(categories).toHaveLength(4);
    expect(placements).toHaveLength(2);
    expect(asSpan.kind).toBe("direction");
    expect([barNote, partNote]).toHaveLength(2);
    expect(commands).toHaveLength(6);
    expect(timedEvent.timbrePresetId).toBe("pizzicato-strings");
    expect([missingLevel, badDynamic, badCategory, badPlacement, badDirSpan, badAddDir]).toHaveLength(6);
  });
});
