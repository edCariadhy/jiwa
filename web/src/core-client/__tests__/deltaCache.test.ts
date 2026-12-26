import { describe, expect, it } from "vitest";
import type { MeasureDTO, MeasureMetaDTO, ScoreDTO, ScoreDelta } from "../../contracts";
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
});
