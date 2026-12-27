import { describe, expect, it } from "vitest";
import type { EnsemblePreset, PartRole, RehearsalFocus, ScoreDTO } from "../../../contracts";
import {
  CHORAL_ARC_DEFAULTS,
  DIVISI_ARC_DEFAULTS,
  RehearsalState,
} from "../rehearsalState";

function makeScoreFromRoster(
  parts: readonly { readonly partId: string; readonly shortName: string; readonly role: PartRole }[],
): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Divisi Fixture", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: parts.map((p, idx) => ({
      partId: p.partId,
      name: p.shortName,
      shortName: p.shortName,
      role: p.role,
      staves: [
        {
          staffId: `s_${idx + 1}`,
          clef: p.role === "bass" ? "bass" : p.role === "tenor" ? "treble-8vb" : "treble",
          measures: [{ measureId: "m1", voices: [{ voiceId: `v_${idx + 1}`, events: [] }] }],
        },
      ],
    })),
    spans: [],
  };
}

const FIXTURE_1A_SSAATTBB = makeScoreFromRoster([
  { partId: "p_1", shortName: "S1", role: "soprano" },
  { partId: "p_2", shortName: "S2", role: "soprano" },
  { partId: "p_3", shortName: "A1", role: "alto" },
  { partId: "p_4", shortName: "A2", role: "alto" },
  { partId: "p_5", shortName: "T1", role: "tenor" },
  { partId: "p_6", shortName: "T2", role: "tenor" },
  { partId: "p_7", shortName: "B1", role: "bass" },
  { partId: "p_8", shortName: "B2", role: "bass" },
]);

const FIXTURE_1B_SATB = makeScoreFromRoster([
  { partId: "p_1", shortName: "S", role: "soprano" },
  { partId: "p_2", shortName: "A", role: "alto" },
  { partId: "p_3", shortName: "T", role: "tenor" },
  { partId: "p_4", shortName: "B", role: "bass" },
]);

const FIXTURE_1C_AMBIGUOUS = makeScoreFromRoster([
  { partId: "p_1", shortName: "S", role: "soprano" },
  { partId: "p_2", shortName: "S", role: "soprano" },
]);

describe("RehearsalState 8-voice divisi links & stage geometry (AC-1)", () => {
  it("accepts ssaattbb-choir as a valid EnsemblePreset (M1.6)", () => {
    const preset: EnsemblePreset = "ssaattbb-choir";
    expect(preset).toBe("ssaattbb-choir");
  });

  it("encodes unique roles as compact aliases, divisi siblings as lowercase s1..b2, and ambiguous duplicates as part:<id> (M1.3)", () => {
    expect(
      RehearsalState.createDefault(FIXTURE_1B_SATB).withSpotlight("p_2").toRehearsalLinkParams(FIXTURE_1B_SATB).focus,
    ).toBe("a");

    expect(
      RehearsalState.createDefault(FIXTURE_1A_SSAATTBB).withSpotlight("p_2").toRehearsalLinkParams(FIXTURE_1A_SSAATTBB).focus,
    ).toBe("s2");
    expect(
      RehearsalState.createDefault(FIXTURE_1A_SSAATTBB).withSpotlight("p_6").toRehearsalLinkParams(FIXTURE_1A_SSAATTBB).focus,
    ).toBe("t2");
    expect(
      RehearsalState.createDefault(FIXTURE_1A_SSAATTBB).withSpotlight("p_8").toRehearsalLinkParams(FIXTURE_1A_SSAATTBB).focus,
    ).toBe("b2");

    expect(
      RehearsalState.createDefault(FIXTURE_1C_AMBIGUOUS).withSpotlight("p_2").toRehearsalLinkParams(FIXTURE_1C_AMBIGUOUS).focus,
    ).toBe("part:p_2");

    // Non-canonical synthetic partId with duplicate non-divisi shortName falls back to role alias
    const synthetic = makeScoreFromRoster([
      { partId: "custom-s1", shortName: "Sop", role: "soprano" },
      { partId: "custom-s2", shortName: "Sop", role: "soprano" },
    ]);
    expect(
      RehearsalState.createDefault(synthetic).withSpotlight("custom-s2").toRehearsalLinkParams(synthetic).focus,
    ).toBe("s");
  });

  it("decodes exact part:<id>, case-insensitive shortName without sibling collision, role aliases, and rejects missing part:<id> without fallback (M1.1, M1.2)", () => {
    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "part:p_6" }).mixState.focusedPartId,
    ).toBe("p_6");

    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "S2" as RehearsalFocus }).mixState.focusedPartId,
    ).toBe("p_2");
    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "t2" }).mixState.focusedPartId,
    ).toBe("p_6");
    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "B2" as RehearsalFocus }).mixState.focusedPartId,
    ).toBe("p_8");

    // Missing explicit part:<id> must stay Full Mix (never silently fall back to p_1)
    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "part:p_999" }).mixState.focusedPartId,
    ).toBeNull();

    // Empty / "all" stays Full Mix
    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "" as RehearsalFocus }).mixState.focusedPartId,
    ).toBeNull();
    expect(
      RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, { mode: "rehearse", focus: "all" }).mixState.focusedPartId,
    ).toBeNull();

    // 4-part role aliases stay intact
    for (const [alias, expectedId] of [
      ["s", "p_1"],
      ["a", "p_2"],
      ["t", "p_3"],
      ["b", "p_4"],
    ] as const) {
      expect(
        RehearsalState.fromRehearsalLinkParams(FIXTURE_1B_SATB, { mode: "rehearse", focus: alias }).mixState.focusedPartId,
      ).toBe(expectedId);
    }
  });

  it("keeps 4-part CHORAL_ARC_DEFAULTS unchanged and spaces 8-voice DIVISI_ARC_DEFAULTS sibling pairs by >= 0.16", () => {
    const satb = RehearsalState.createDefault(FIXTURE_1B_SATB);
    expect(satb.stagePositions.get("p_1")).toEqual(CHORAL_ARC_DEFAULTS.soprano);
    expect(satb.stagePositions.get("p_2")).toEqual(CHORAL_ARC_DEFAULTS.alto);
    expect(satb.stagePositions.get("p_3")).toEqual(CHORAL_ARC_DEFAULTS.tenor);
    expect(satb.stagePositions.get("p_4")).toEqual(CHORAL_ARC_DEFAULTS.bass);

    const divisi = RehearsalState.createDefault(FIXTURE_1A_SSAATTBB);
    expect(divisi.stagePositions.get("p_1")).toEqual(DIVISI_ARC_DEFAULTS.s1);
    expect(divisi.stagePositions.get("p_2")).toEqual(DIVISI_ARC_DEFAULTS.s2);
    expect(divisi.stagePositions.get("p_3")).toEqual(DIVISI_ARC_DEFAULTS.a1);
    expect(divisi.stagePositions.get("p_4")).toEqual(DIVISI_ARC_DEFAULTS.a2);
    expect(divisi.stagePositions.get("p_5")).toEqual(DIVISI_ARC_DEFAULTS.t1);
    expect(divisi.stagePositions.get("p_6")).toEqual(DIVISI_ARC_DEFAULTS.t2);
    expect(divisi.stagePositions.get("p_7")).toEqual(DIVISI_ARC_DEFAULTS.b1);
    expect(divisi.stagePositions.get("p_8")).toEqual(DIVISI_ARC_DEFAULTS.b2);

    for (const [id1, id2] of [
      ["p_1", "p_2"],
      ["p_3", "p_4"],
      ["p_5", "p_6"],
      ["p_7", "p_8"],
    ] as const) {
      const p1 = divisi.stagePositions.get(id1)!;
      const p2 = divisi.stagePositions.get(id2)!;
      expect(Math.abs(p1.x - p2.x)).toBeGreaterThanOrEqual(0.16);
    }
  });

  it("fans out arbitrary duplicate roles horizontally within [0.08, 0.92] with zero overlap (M1.5)", () => {
    const dupState = RehearsalState.createDefault(FIXTURE_1C_AMBIGUOUS);
    const p1 = dupState.stagePositions.get("p_1")!;
    const p2 = dupState.stagePositions.get("p_2")!;

    expect(Math.abs(p1.x - p2.x)).toBeGreaterThan(0);
    expect(p1.x).toBeGreaterThanOrEqual(0.08);
    expect(p2.x).toBeLessThanOrEqual(0.92);
    expect(p1.x === p2.x && p1.y === p2.y).toBe(false);
  });
});
