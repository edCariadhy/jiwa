import { describe, expect, it } from "vitest";
import type { MeasureMetaDTO, ScoreDTO } from "../../../contracts";
import { CursorPosition } from "../cursor";
import { RepeatVoltaBadgeSpec, RepeatVoltaPolicy } from "../repeatVoltaPolicy";
import { Selection2D } from "../selection2d";

function makeScore(measureMap?: MeasureMetaDTO[]): ScoreDTO {
  const map: MeasureMetaDTO[] = measureMap ?? [
    { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
    { measureId: "m2", index: 1 },
    { measureId: "m3", index: 2 },
    { measureId: "m4", index: 3 },
  ];
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Repeat Test", composer: "" },
    measureMap: map,
    parts: [
      {
        partId: "p1",
        name: "Melody",
        shortName: "M",
        role: "melody",
        staves: [
          {
            staffId: "s1",
            clef: "treble",
            measures: map.map((m) => ({
              measureId: m.measureId,
              voices: [
                {
                  voiceId: `v_${m.measureId}`,
                  events: [{ eventId: `e_${m.measureId}`, kind: "rest", duration: { num: 1, den: 1 } }],
                },
              ],
            })),
          },
        ],
      },
    ],
    spans: [],
  };
}

describe("RepeatVoltaBadgeSpec", () => {
  it("formats left/right barlines, repeat counts, and volta endings", () => {
    expect(RepeatVoltaBadgeSpec.fromMeasureMeta(null).isEmpty()).toBe(true);
    expect(RepeatVoltaBadgeSpec.fromMeasureMeta({ measureId: "m1", index: 0 }).tokens()).toEqual([]);
    expect(
      RepeatVoltaBadgeSpec.fromMeasureMeta({
        measureId: "m1",
        index: 0,
        barlineLeft: "repeat-start",
        barlineRight: "repeat-end",
        repeatTimes: 3,
        volta: { groupId: "g1", numbers: [1], openRight: false },
      }).format(),
    ).toBe("|: :| ×3 1.");
    expect(
      RepeatVoltaBadgeSpec.fromMeasureMeta({
        measureId: "m2",
        index: 1,
        barlineLeft: "double",
        barlineRight: "double",
      }).tokens(),
    ).toEqual(["||"]);
    expect(
      RepeatVoltaBadgeSpec.fromMeasureMeta({
        measureId: "m3",
        index: 2,
        barlineRight: "repeat-both",
        volta: { groupId: "g2", numbers: [2], text: "2.", openRight: true },
      }).format(),
    ).toBe(":|: 2.");
    expect(
      RepeatVoltaBadgeSpec.fromMeasureMeta({
        measureId: "m4",
        index: 3,
        barlineRight: "final",
      }).tokens(),
    ).toEqual(["|]"]);
  });
});

describe("RepeatVoltaPolicy", () => {
  it("resolves active measure and contiguous multi-bar selection in ascending order", () => {
    const score = makeScore();
    const cursorAtM2 = CursorPosition.slot("p1", "s1", 0, "v_m2", "m2", { num: 0, den: 1 } as never);
    expect(RepeatVoltaPolicy.resolveActiveMeasureId(score, cursorAtM2, null)).toBe("m2");
    expect(RepeatVoltaPolicy.resolveActiveMeasureId(score, CursorPosition.ghostEnd(), null)).toBe("m4");

    const s1 = Selection2D.single(score, "e_m2")!;
    const s2 = Selection2D.single(score, "e_m3")!;
    const range: Selection2D = { ...s1, startMeasureIdx: s2.startMeasureIdx, endMeasureIdx: s1.startMeasureIdx } as Selection2D;
    expect(RepeatVoltaPolicy.resolveContiguousMeasureIds(score, cursorAtM2, range)).toEqual(["m2", "m3"]);
  });

  it("cycles right barlines regular -> double -> final -> regular without touching barlineLeft", () => {
    const score = makeScore([
      { measureId: "m1", index: 0, barlineLeft: "repeat-start" },
      { measureId: "m2", index: 1, barlineLeft: "repeat-start", barlineRight: "double" },
      { measureId: "m3", index: 2, barlineLeft: "repeat-start", barlineRight: "final" },
    ]);
    const mkSel = (evId: string) => Selection2D.single(score, evId)!;

    expect(
      RepeatVoltaPolicy.buildCommand({ type: "CycleBarline" }, score, CursorPosition.startOfScore(score), mkSel("e_m1")),
    ).toEqual({ type: "SetBarline", measureId: "m1", barlineRight: "double" });
    expect(
      RepeatVoltaPolicy.buildCommand({ type: "CycleBarline" }, score, CursorPosition.startOfScore(score), mkSel("e_m2")),
    ).toEqual({ type: "SetBarline", measureId: "m2", barlineRight: "final" });
    expect(
      RepeatVoltaPolicy.buildCommand({ type: "CycleBarline" }, score, CursorPosition.startOfScore(score), mkSel("e_m3")),
    ).toEqual({ type: "SetBarline", measureId: "m3", barlineRight: "" });
  });

  it("cycles voltas none -> 1. closed -> 2. open (expanding group) -> clear", () => {
    const scoreNone = makeScore();
    const sel1 = Selection2D.single(scoreNone, "e_m1")!;
    expect(
      RepeatVoltaPolicy.buildCommand({ type: "CycleVolta" }, scoreNone, CursorPosition.startOfScore(scoreNone), sel1),
    ).toEqual({ type: "SetVolta", measureIds: ["m1"], numbers: [1], openRight: false });

    const scoreV1 = makeScore([
      { measureId: "m1", index: 0, volta: { groupId: "g1", numbers: [1], openRight: false } },
      { measureId: "m2", index: 1, volta: { groupId: "g1", numbers: [1], openRight: false } },
      { measureId: "m3", index: 2 },
    ]);
    expect(
      RepeatVoltaPolicy.buildCommand({ type: "CycleVolta" }, scoreV1, CursorPosition.startOfScore(scoreV1), Selection2D.single(scoreV1, "e_m1")!),
    ).toEqual({ type: "SetVolta", measureIds: ["m1", "m2"], numbers: [2], openRight: true });

    const scoreV2 = makeScore([
      { measureId: "m1", index: 0, volta: { groupId: "g2", numbers: [2], openRight: true } },
    ]);
    expect(
      RepeatVoltaPolicy.buildCommand({ type: "CycleVolta" }, scoreV2, CursorPosition.startOfScore(scoreV2), Selection2D.single(scoreV2, "e_m1")!),
    ).toEqual({ type: "ClearVolta", measureId: "m1", wholeGroup: true });
  });

  it("F-12N2: returns null with polite message when ClearVolta targets a measure with no volta", () => {
    const score = makeScore();
    const cmd = RepeatVoltaPolicy.buildCommand(
      { type: "ClearVolta", wholeGroup: true },
      score,
      CursorPosition.startOfScore(score),
      Selection2D.single(score, "e_m1")!,
    );
    expect(cmd).toBeNull();
    expect(RepeatVoltaPolicy.rejectionMessage({ type: "ClearVolta", wholeGroup: true })).toBe(
      "No volta ending on the active measure.",
    );
  });
});
