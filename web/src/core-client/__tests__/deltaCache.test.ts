import { describe, expect, it } from "vitest";
import type { MeasureDTO, MeasureMetaDTO, ScoreDTO, ScoreDelta } from "../../contracts";
import { ImmutableDeltaScoreCache } from "../deltaCache";

function makeMeasure(id: string, index: number, isBar0 = false): { meta: MeasureMetaDTO; measure: MeasureDTO } {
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
          voiceId: `v_${index + 1}`,
          events: [
            {
              eventId: `e_${index + 1}`,
              kind: "rest",
              duration: { num: 1, den: 1 },
            },
          ],
        },
      ],
    },
  };
}

function makeScore(count: number): ScoreDTO {
  const metas: MeasureMetaDTO[] = [];
  const measures: MeasureDTO[] = [];
  for (let i = 0; i < count; i++) {
    const built = makeMeasure(`m_${i + 1}`, i, i === 0);
    metas.push(built.meta);
    measures.push(built.measure);
  }
  return {
    schemaVersion: "1.0",
    nextId: count * 3 + 5,
    metadata: { title: "Initial", composer: "" },
    measureMap: metas,
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        staves: [{ staffId: "s_1", clef: "treble", measures }],
      },
    ],
  };
}

describe("ImmutableDeltaScoreCache", () => {
  it("applies single-measure O(k) patch immutably without mutating prior snapshot", () => {
    const initial = makeScore(4);
    const cache = new ImmutableDeltaScoreCache();
    cache.replace(initial);

    const delta: ScoreDelta = {
      nextId: 20,
      measureOrderChanged: false,
      updatedMeasures: [
        {
          measureId: "m_2",
          meta: { measureId: "m_2", index: 1 },
          measure: {
            measureId: "m_2",
            voices: [
              {
                voiceId: "v_2",
                events: [
                  {
                    eventId: "e_19",
                    kind: "note",
                    duration: { num: 1, den: 4 },
                    pitch: { step: "C", alter: 0, octave: 4 },
                  },
                ],
              },
            ],
          },
        },
      ],
    };

    const next = cache.applyDelta(delta);
    expect(next).not.toBe(initial);
    expect(next.nextId).toBe(20);
    expect(next.parts[0]?.staves[0]?.measures[1]?.voices[0]?.events[0]?.eventId).toBe("e_19");
    // Unchanged measures keep exact referential equality
    expect(next.parts[0]?.staves[0]?.measures[0]).toBe(initial.parts[0]?.staves[0]?.measures[0]);
    expect(initial.parts[0]?.staves[0]?.measures[1]?.voices[0]?.events[0]?.eventId).toBe("e_2");
  });

  it("handles measure append/delete splice and metadata updates across 300 measures", () => {
    const score300 = makeScore(300);
    const cache = new ImmutableDeltaScoreCache();
    cache.replace(score300);

    const newBuilt = makeMeasure("m_301", 300);
    const ids301 = [...score300.measureMap.map((m) => m.measureId), "m_301"];

    const appended = cache.applyDelta({
      nextId: 910,
      metadata: { title: "Symphony", composer: "Jiwa" },
      measureOrderChanged: true,
      measureIds: ids301,
      updatedMeasures: [
        {
          measureId: "m_301",
          meta: newBuilt.meta,
          measure: newBuilt.measure,
        },
      ],
    });

    expect(appended.measureMap).toHaveLength(301);
    expect(appended.parts[0]?.staves[0]?.measures).toHaveLength(301);
    expect(appended.metadata).toEqual({ title: "Symphony", composer: "Jiwa" });
    expect(appended.parts[0]?.staves[0]?.measures[300]?.measureId).toBe("m_301");

    const idsRemoved = ids301.slice(0, 300);
    const deleted = cache.applyDelta({
      nextId: 910,
      measureOrderChanged: true,
      measureIds: idsRemoved,
      updatedMeasures: [],
    });
    expect(deleted.measureMap).toHaveLength(300);
    expect(deleted.parts[0]?.staves[0]?.measures).toHaveLength(300);
  });
});
