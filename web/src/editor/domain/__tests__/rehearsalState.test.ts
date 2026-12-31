import { describe, expect, it } from "vitest";
import type { EnsemblePreset, PartRole, RehearsalFocus, ScoreDTO } from "../../../contracts";
import {
  buildRehearsalShareUrl,
  CHORAL_ARC_DEFAULTS,
  DIVISI_ARC_DEFAULTS,
  RehearsalState,
  resolvePartShareSlug,
  resolvePartShareSlugs,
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

describe("Share slugs, per-part link overrides & theme URL builder (AC-4)", () => {
  it("resolves SATB unique roles to soprano/alto/tenor/bass (Fixture 4A)", () => {
    const entries = resolvePartShareSlugs(FIXTURE_1B_SATB);
    expect(entries.map((e) => [e.partId, e.slug])).toEqual([
      ["p_1", "soprano"],
      ["p_2", "alto"],
      ["p_3", "tenor"],
      ["p_4", "bass"],
    ]);
    expect(resolvePartShareSlug(FIXTURE_1B_SATB, "p_2")).toBe("alto");
    expect(resolvePartShareSlug(FIXTURE_1B_SATB, "Missing Part!")).toBe("missing-part");
    expect(resolvePartShareSlug(FIXTURE_1B_SATB, "   ")).toBe("part");
  });

  it("resolves SSAATTBB divisi roles to s1..b2 (Fixture 4B)", () => {
    const entries = resolvePartShareSlugs(FIXTURE_1A_SSAATTBB);
    expect(entries.map((e) => [e.partId, e.slug])).toEqual([
      ["p_1", "s1"],
      ["p_2", "s2"],
      ["p_3", "a1"],
      ["p_4", "a2"],
      ["p_5", "t1"],
      ["p_6", "t2"],
      ["p_7", "b1"],
      ["p_8", "b2"],
    ]);
    expect(resolvePartShareSlug(FIXTURE_1A_SSAATTBB, "p_6")).toBe("t2");
  });

  it("sanitizes shared-role shortNames with spaces and punctuation (Fixture 4C)", () => {
    const quartet = makeScoreFromRoster([
      { partId: "p_1", shortName: "Vln 1", role: "violin" },
      { partId: "p_2", shortName: "Vln 2", role: "violin" },
    ]);
    const entries = resolvePartShareSlugs(quartet);
    expect(entries.map((e) => [e.partId, e.slug])).toEqual([
      ["p_1", "vln-1"],
      ["p_2", "vln-2"],
    ]);
  });

  it("guarantees strictly unique lowercase slugs for duplicate roles and duplicate shortNames (Fixture 4D, M4.2)", () => {
    const duplicate = makeScoreFromRoster([
      { partId: "p_1", shortName: "Voice", role: "soprano" },
      { partId: "p_2", shortName: "Voice", role: "soprano" },
      { partId: "p_3", shortName: "Voice", role: "soprano" },
    ]);
    const entries = resolvePartShareSlugs(duplicate);
    const slugs = entries.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(3);
    for (const slug of slugs) {
      expect(slug).toMatch(/^[a-z0-9-]+$/);
    }

    // Even colliding sanitized partIds get deterministic -2, -3 suffixes.
    const collidingIds = makeScoreFromRoster([
      { partId: "p/1", shortName: "Voice", role: "soprano" },
      { partId: "p-1", shortName: "Voice", role: "soprano" },
      { partId: "p 1", shortName: "Voice", role: "soprano" },
    ]);
    const idSlugs = resolvePartShareSlugs(collidingIds).map((e) => e.slug);
    expect(idSlugs).toEqual(["p-1", "p-1-2", "p-1-3"]);
  });

  it("derives share label from trimmed name, then shortName, then role", () => {
    const score = makeScoreFromRoster([
      { partId: "p_1", shortName: "S", role: "soprano" },
      { partId: "p_2", shortName: "A", role: "alto" },
      { partId: "p_3", shortName: " ", role: "tenor" },
    ]);
    const named: ScoreDTO = {
      ...score,
      parts: [
        { ...score.parts[0]!, name: "  Lead Soprano  " },
        { ...score.parts[1]!, name: "   " },
        { ...score.parts[2]!, name: "" },
      ],
    };
    expect(resolvePartShareSlugs(named).map((e) => e.label)).toEqual([
      "Lead Soprano",
      "A",
      "tenor",
    ]);
  });

  it("supports focusPartIdOverride on toRehearsalLinkParams without colliding T2 with T1 (M4.1)", () => {
    const state = RehearsalState.createDefault(FIXTURE_1B_SATB)
      .withSpotlight("p_1")
      .withLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 2 })
      .withTempoRate(8500);

    expect(state.toRehearsalLinkParams(FIXTURE_1B_SATB).focus).toBe("s");
    expect(state.toRehearsalLinkParams(FIXTURE_1B_SATB, null)).toEqual({
      mode: "rehearse",
      focus: "all",
      loop: { startBar: 1, endBar: 3 },
      rate: 0.85,
    });
    const altoParams = state.toRehearsalLinkParams(FIXTURE_1B_SATB, "p_2");
    expect(altoParams.focus).toBe("a");
    expect(altoParams.loop).toEqual({ startBar: 1, endBar: 3 });
    expect(altoParams.rate).toBe(0.85);
    expect(RehearsalState.fromRehearsalLinkParams(FIXTURE_1B_SATB, altoParams).mixState.focusedPartId).toBe("p_2");

    const divisiState = RehearsalState.createDefault(FIXTURE_1A_SSAATTBB)
      .withSpotlight("p_5")
      .withLoopBracket({ startMeasureIndex: 1, endMeasureIndex: 1 })
      .withTempoRate(9000);
    const t2Params = divisiState.toRehearsalLinkParams(FIXTURE_1A_SSAATTBB, "p_6");
    expect(t2Params.focus).toBe("t2");
    expect(t2Params.loop).toEqual({ startBar: 2, endBar: 2 });
    expect(t2Params.rate).toBe(0.9);
    expect(RehearsalState.fromRehearsalLinkParams(FIXTURE_1A_SSAATTBB, t2Params).mixState.focusedPartId).toBe("p_6");
  });

  it("strips transient query params and places ?theme=<mood> strictly before #s= (M4.3, M4.4)", () => {
    expect(
      buildRehearsalShareUrl("http://127.0.0.1:4173/?preset=abide&audio=synth", "#s=abc", "indigo"),
    ).toBe("http://127.0.0.1:4173/?theme=indigo#s=abc");

    const popUrl = buildRehearsalShareUrl("http://127.0.0.1:4173/?foo=bar&preset=satb", "#s=xyz", "pop");
    expect(popUrl).toBe("http://127.0.0.1:4173/?theme=pop#s=xyz");
    expect(popUrl).not.toContain("preset=");
    expect(popUrl).not.toContain("audio=");
    expect(popUrl.indexOf("?theme=pop")).toBeLessThan(popUrl.indexOf("#s=xyz"));

    expect(
      buildRehearsalShareUrl("http://127.0.0.1:4173/", "#s=xyz", "lilac"),
    ).toBe("http://127.0.0.1:4173/?theme=lilac#s=xyz");

    // Empty / null origins and bare/prefixed hashes normalize cleanly.
    expect(buildRehearsalShareUrl("", "1.abc", "indigo")).toBe("?theme=indigo#s=1.abc");
    expect(buildRehearsalShareUrl("null", "s=1.abc", "indigo")).toBe("?theme=indigo#s=1.abc");
    expect(buildRehearsalShareUrl("null/index.html?preset=satb", "#1.abc", "pop")).toBe("?theme=pop#s=1.abc");
    expect(buildRehearsalShareUrl("http://127.0.0.1:4173/#old?preset=1", "#s=1.abc", "lilac")).toBe(
      "http://127.0.0.1:4173/?theme=lilac#s=1.abc",
    );
  });

  it("withReconciledParts preserves dragged positions, seeds divisi defaults for new parts, and purges removed IDs", () => {
    const draggedPos = { x: 0.11, y: 0.44 };
    const initial = RehearsalState.createDefault(FIXTURE_1B_SATB)
      .withStagePosition("p_1", draggedPos)
      .withSpotlight("p_2")
      .withToggleArrangeMute("p_2")
      .withToggleArrangeMute("p_4")
      .withLoopBracket({ startMeasureIndex: 0, endMeasureIndex: 0 })
      .withTempoRate(8500);

    // Add Soprano 2 (S2) -> dragged p_1 stays intact, p_5 gets DIVISI_ARC_DEFAULTS.s2
    const withS2 = makeScoreFromRoster([
      { partId: "p_1", shortName: "S", role: "soprano" },
      { partId: "p_5", shortName: "S2", role: "soprano" },
      { partId: "p_2", shortName: "A", role: "alto" },
      { partId: "p_3", shortName: "T", role: "tenor" },
      { partId: "p_4", shortName: "B", role: "bass" },
    ]);
    const afterAdd = initial.withReconciledParts(withS2);
    expect(afterAdd.stagePositions.get("p_1")).toEqual(draggedPos);
    expect(afterAdd.stagePositions.get("p_5")).toEqual(DIVISI_ARC_DEFAULTS.s2);
    expect(afterAdd.stagePositions.size).toBe(5);
    expect(afterAdd.mixState.focusedPartId).toBe("p_2");
    expect(afterAdd.mixState.mutedPartIds).toEqual(["p_2", "p_4"]);
    expect(afterAdd.loopBracket).toEqual({ startMeasureIndex: 0, endMeasureIndex: 0 });
    expect(afterAdd.tempoTrainer.rateBps).toBe(8500);

    // Remove focused+muted part p_2 -> resets mode to full, focusedPartId null, prunes p_2 from stage & mutes
    const withoutAlto = makeScoreFromRoster([
      { partId: "p_1", shortName: "S", role: "soprano" },
      { partId: "p_5", shortName: "S2", role: "soprano" },
      { partId: "p_3", shortName: "T", role: "tenor" },
      { partId: "p_4", shortName: "B", role: "bass" },
    ]);
    const afterRemove = afterAdd.withReconciledParts(withoutAlto);
    expect(afterRemove.stagePositions.has("p_2")).toBe(false);
    expect(afterRemove.stagePositions.get("p_1")).toEqual(draggedPos);
    expect(afterRemove.mixState).toEqual({
      mode: "full",
      focusedPartId: null,
      mutedPartIds: ["p_4"],
    });
  });
});
