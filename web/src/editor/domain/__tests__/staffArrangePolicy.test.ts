import { describe, expect, it } from "vitest";
import type { ClefKind, PartDTO, PartRole, PartTimbre, PartTranspositionDTO, ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { CursorPosition } from "../cursor";
import { EditorSessionFactory } from "../editorSession";
import { Selection2D } from "../selection2d";
import {
  CanRemovePartSpec,
  DivisiPartNameVO,
  IsVocalDivisiEligibleSpec,
  SOLE_PART_REMOVAL_MESSAGE,
  STAFF_ADD_CATALOG,
  StaffArrangePolicy,
} from "../staffArrangePolicy";

function makePart(
  partId: string,
  name: string,
  shortName: string,
  role: PartRole,
  clefs: readonly ClefKind[] = ["treble"],
  extra?: { readonly transpose?: PartTranspositionDTO; readonly timbre?: PartTimbre },
): PartDTO {
  return {
    partId,
    name,
    shortName,
    role,
    ...(extra?.transpose ? { transpose: extra.transpose } : {}),
    ...(extra?.timbre ? { timbre: extra.timbre } : {}),
    staves: clefs.map((clef, idx) => ({
      staffId: `st_${partId}_${idx + 1}`,
      clef,
      measures: [
        {
          measureId: "m1",
          voices: [
            {
              voiceId: `v_${partId}_${idx + 1}_1`,
              events: [
                {
                  eventId: `ev_${partId}_${idx + 1}_1`,
                  kind: "note" as const,
                  duration: { num: 1, den: 1 },
                  pitch: { step: "C" as const, alter: 0 as const, octave: 4 },
                },
              ],
            },
          ],
        },
        {
          measureId: "m2",
          voices: [
            {
              voiceId: `v_${partId}_${idx + 1}_2`,
              events: [
                {
                  eventId: `ev_${partId}_${idx + 1}_2`,
                  kind: "note" as const,
                  duration: { num: 1, den: 1 },
                  pitch: { step: "D" as const, alter: 0 as const, octave: 4 },
                },
              ],
            },
          ],
        },
      ],
    })),
  };
}

function makeScore(parts: readonly PartDTO[]): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Arrange Test", composer: "Tester" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m2", index: 1 },
    ],
    parts,
    spans: [],
  };
}

function makeSatbScore(): ScoreDTO {
  return makeScore([
    makePart("p_s", "Soprano", "S", "soprano", ["treble"]),
    makePart("p_a", "Alto", "A", "alto", ["treble"]),
    makePart("p_t", "Tenor", "T", "tenor", ["treble-8vb"]),
    makePart("p_b", "Bass", "B", "bass", ["bass"]),
  ]);
}

describe("StaffArrangePolicy vocal divisi eligibility & specs (AC-3 Table 3A, AC-4)", () => {
  it("matches exact 12-role vocal divisi eligibility table (M-3.1)", () => {
    const spec = new IsVocalDivisiEligibleSpec();
    const cases: readonly [PartRole, boolean][] = [
      ["soprano", true],
      ["alto", true],
      ["tenor", true],
      ["bass", true],
      ["melody", false],
      ["piano", false],
      ["organ", false],
      ["violin", false],
      ["viola", false],
      ["cello", false],
      ["clarinet", false],
      ["horn", false],
    ];
    for (const [role, expected] of cases) {
      expect(spec.isSatisfiedBy(role), role).toBe(expected);
      expect(StaffArrangePolicy.isVocalDivisiEligible(role), role).toBe(expected);
    }
  });

  it("enforces CanRemovePartSpec strictly for multi-part scores", () => {
    const spec = new CanRemovePartSpec();
    expect(spec.isSatisfiedBy(null)).toBe(false);
    expect(spec.isSatisfiedBy(makeScore([]))).toBe(false);
    expect(spec.isSatisfiedBy(makeScore([makePart("p_mel", "Melody", "Mel", "melody")]))).toBe(false);
    expect(spec.isSatisfiedBy(makeSatbScore())).toBe(true);
    expect(SOLE_PART_REMOVAL_MESSAGE).toBe("Cannot remove the only remaining part.");
  });
});

describe("DivisiPartNameVO & buildSplitDivisiAction (AC-3 Table 3B)", () => {
  it("handles all 8 divisi naming, Roman numeral, and collision cases (M-3.2, M-3.3)", () => {
    const satb = makeSatbScore();

    // First split S, A, T, B
    const s2 = StaffArrangePolicy.buildSplitDivisiAction(satb, "p_s");
    expect(s2).toEqual({
      type: "AddPart",
      role: "soprano",
      name: "Soprano 2",
      shortName: "S2",
      clefs: ["treble"],
      insertAfterPartId: "p_s",
    });
    expect("partId" in (s2 ?? {})).toBe(false);

    expect(StaffArrangePolicy.buildSplitDivisiAction(satb, "p_a")).toMatchObject({
      name: "Alto 2",
      shortName: "A2",
      insertAfterPartId: "p_a",
    });
    expect(StaffArrangePolicy.buildSplitDivisiAction(satb, "p_t")).toMatchObject({
      name: "Tenor 2",
      shortName: "T2",
      clefs: ["treble-8vb"],
      insertAfterPartId: "p_t",
    });
    expect(StaffArrangePolicy.buildSplitDivisiAction(satb, "p_b")).toMatchObject({
      name: "Bass 2",
      shortName: "B2",
      clefs: ["bass"],
      insertAfterPartId: "p_b",
    });

    // Repeated split -> Soprano 3 / S3
    const withS2 = makeScore([
      ...satb.parts,
      makePart("p_s2", "Soprano 2", "S2", "soprano", ["treble"]),
    ]);
    expect(StaffArrangePolicy.buildSplitDivisiAction(withS2, "p_s")).toMatchObject({
      name: "Soprano 3",
      shortName: "S3",
      insertAfterPartId: "p_s",
    });

    // Roman numeral strip -> Soprano I with Soprano 2 existing yields Soprano 3 / S3
    const romanScore = makeScore([
      makePart("p_s1", "Soprano I", "S1", "soprano", ["treble"]),
      makePart("p_s2", "Soprano 2", "S2", "soprano", ["treble"]),
    ]);
    expect(StaffArrangePolicy.buildSplitDivisiAction(romanScore, "p_s1")).toMatchObject({
      name: "Soprano 3",
      shortName: "S3",
      insertAfterPartId: "p_s1",
    });

    // Case-insensitive collision
    const caseCollision = makeScore([
      ...satb.parts,
      makePart("p_s2", "soprano 2", "s2", "soprano", ["treble"]),
    ]);
    expect(StaffArrangePolicy.buildSplitDivisiAction(caseCollision, "p_s")).toMatchObject({
      name: "Soprano 3",
      shortName: "S3",
    });

    // Short-name collision only
    const shortCollision = makeScore([
      ...satb.parts,
      makePart("p_s2", "Sop 2", "S2", "soprano", ["treble"]),
    ]);
    expect(StaffArrangePolicy.buildSplitDivisiAction(shortCollision, "p_s")).toMatchObject({
      name: "Soprano 3",
      shortName: "S3",
    });
  });

  it("rejects non-vocal and missing parts, preserves transpose/timbre, and bounds clefs to 1..2 with role fallback", () => {
    const mixed = makeScore([
      makePart("p_mel", "Melody", "Mel", "melody"),
      makePart("p_pno", "Piano", "Pno", "piano", ["treble", "bass"]),
      makePart("p_sop", "Soprano", "S", "soprano", [], {
        transpose: { diatonic: 0, chromatic: 0, octaveChange: 0 },
        timbre: { presetId: "choir-ooh", shape: { warmthPct: 70 } },
      }),
    ]);

    expect(StaffArrangePolicy.buildSplitDivisiAction(mixed, "p_mel")).toBeNull();
    expect(StaffArrangePolicy.buildSplitDivisiAction(mixed, "p_pno")).toBeNull();
    expect(StaffArrangePolicy.buildSplitDivisiAction(mixed, "p_missing")).toBeNull();

    const split = StaffArrangePolicy.buildSplitDivisiAction(mixed, "p_sop");
    expect(split).toEqual({
      type: "AddPart",
      role: "soprano",
      name: "Soprano 2",
      shortName: "S2",
      clefs: ["treble"],
      transpose: { diatonic: 0, chromatic: 0, octaveChange: 0 },
      timbre: { presetId: "choir-ooh", shape: { warmthPct: 70 } },
      insertAfterPartId: "p_sop",
    });
    expect("partId" in (split ?? {})).toBe(false);
  });

  it("never corrupts short names ending in Roman letters without whitespace (e.g. Vln, Vla)", () => {
    const strings = makeScore([
      makePart("p_vln", "Violin", "Vln", "violin", ["treble"]),
      makePart("p_vla", "Viola", "Vla", "viola", ["alto"]),
    ]);
    const vlnTpl = STAFF_ADD_CATALOG.flatMap((g) => g.items).find((t) => t.id === "violin")!;
    const vlaTpl = STAFF_ADD_CATALOG.flatMap((g) => g.items).find((t) => t.id === "viola")!;
    const nextVln = DivisiPartNameVO.forCatalogTemplate(strings, vlnTpl);
    const nextVla = DivisiPartNameVO.forCatalogTemplate(strings, vlaTpl);
    expect(nextVln.name()).toBe("Violin 2");
    expect(nextVln.shortName()).toBe("Vln 2");
    expect(nextVla.name()).toBe("Viola 2");
    expect(nextVla.shortName()).toBe("Vla 2");
  });
});

describe("STAFF_ADD_CATALOG & buildCatalogAddPartAction (AC-3 Table 3C)", () => {
  it("defines exact 3 groups and 12 canonical staff templates (M-3.4, M-3.5)", () => {
    expect(STAFF_ADD_CATALOG.map((g) => [g.id, g.label, g.items.length])).toEqual([
      ["choir", "Choir", 5],
      ["keyboard", "Keyboard", 2],
      ["strings-winds", "Strings & Winds", 5],
    ]);

    const empty = makeScore([]);
    const piano = StaffArrangePolicy.buildCatalogAddPartAction(empty, "piano");
    expect(piano).toEqual({
      type: "AddPart",
      role: "piano",
      name: "Piano",
      shortName: "Pno",
      clefs: ["treble", "bass"],
    });
    expect("partId" in (piano ?? {})).toBe(false);

    const organ = StaffArrangePolicy.buildCatalogAddPartAction(empty, "organ");
    expect(organ?.clefs).toEqual(["treble", "bass"]);

    const clarinet = StaffArrangePolicy.buildCatalogAddPartAction(empty, "clarinet");
    expect(clarinet?.transpose).toEqual({ diatonic: -1, chromatic: -2, octaveChange: 0 });

    const horn = StaffArrangePolicy.buildCatalogAddPartAction(empty, "horn");
    expect(horn?.transpose).toEqual({ diatonic: -4, chromatic: -7, octaveChange: 0 });

    const tenor = StaffArrangePolicy.buildCatalogAddPartAction(empty, "tenor");
    expect(tenor?.clefs).toEqual(["treble-8vb"]);

    expect(StaffArrangePolicy.buildCatalogAddPartAction(empty, "unknown-template")).toBeNull();
  });

  it("deduplicates repeated catalog additions cleanly (Soprano -> Soprano 2 / S2, Violin -> Violin 2 / Vln 2)", () => {
    const score = makeScore([
      makePart("p_s", "Soprano", "S", "soprano", ["treble"]),
      makePart("p_vln", "Violin", "Vln", "violin", ["treble"]),
    ]);
    expect(StaffArrangePolicy.buildCatalogAddPartAction(score, "soprano")).toMatchObject({
      name: "Soprano 2",
      shortName: "S2",
    });
    expect(StaffArrangePolicy.buildCatalogAddPartAction(score, "violin")).toMatchObject({
      name: "Violin 2",
      shortName: "Vln 2",
    });
  });
});

describe("StaffArrangePolicy focus, part-edit reconciliation & dynamic fallback (AC-2, AC-4)", () => {
  it("applyFocusPart preserves current measure, clears selection, syncs timbre when open, and safely ignores unknown partId", () => {
    const score = makeSatbScore();
    const base = EditorSessionFactory.createBooting().snapshot();
    const snap = {
      ...base,
      posture: "arrange" as const,
      substate: "NoteEntry" as const,
      score,
      cursor: CursorPosition.slot("p_a", "st_p_a_1", 0, "v_p_a_1_2", "m2", Rational.ZERO),
      selection: Selection2D.single(score, "ev_p_a_1_2"),
      timbrePanelOpen: true,
      timbreTargetPartId: "p_a",
      timbreTargetPartIds: ["p_a", "p_t"],
    };

    const focused = StaffArrangePolicy.applyFocusPart("p_b", snap);
    expect(focused.state.cursor.partId).toBe("p_b");
    expect(focused.state.cursor.staffId).toBe("st_p_b_1");
    expect(focused.state.cursor.measureId).toBe("m2");
    expect(focused.state.selection).toBeNull();
    expect(focused.state.timbreTargetPartId).toBe("p_b");
    expect(focused.state.timbreTargetPartIds).toEqual(["p_b"]);
    expect(focused.effects).toEqual([{ type: "RenderOverlay" }]);

    // Closed timbre panel leaves timbreTargetPartId and timbreTargetPartIds unchanged
    const closedRes = StaffArrangePolicy.applyFocusPart("p_t", { ...snap, timbrePanelOpen: false });
    expect(closedRes.state.timbreTargetPartId).toBe("p_a");
    expect(closedRes.state.timbreTargetPartIds).toEqual(["p_a", "p_t"]);

    // Unknown partId is a safe no-op
    const noop = StaffArrangePolicy.applyFocusPart("p_missing", snap);
    expect(noop.state).toBe(snap);
    expect(noop.effects).toEqual([]);
  });

  it("reconcileAfterPartEdit handles p_* AddPart without polluting lastEnteredEventId and recovers neighbor focus on RemovePart", () => {
    const satb = makeSatbScore();
    const addedPart = makePart("p_5", "Soprano 2", "S2", "soprano", ["treble"]);
    const withAdded = makeScore([satb.parts[0]!, addedPart, satb.parts[1]!, satb.parts[2]!, satb.parts[3]!]);
    const prevCursor = CursorPosition.slot("p_a", "st_p_a_1", 0, "v_p_a_1_2", "m2", Rational.ZERO);
    const staleSel = Selection2D.single(satb, "ev_p_a_1_1");

    const addRec = StaffArrangePolicy.reconcileAfterPartEdit({
      prevScore: satb,
      nextScore: withAdded,
      prevCursor,
      nextCursor: prevCursor,
      prevSelection: staleSel,
      prevLastEnteredEventId: "ev_p_a_1_1",
      createdEventId: "p_5",
    });
    expect(addRec.cursor.partId).toBe("p_5");
    expect(addRec.cursor.staffId).toBe("st_p_5_1");
    expect(addRec.cursor.measureId).toBe("m2");
    expect(addRec.selection).toBeNull();
    expect(addRec.lastEnteredEventId).toBe("ev_p_a_1_1");

    // Removing active middle part p_a (idx 1) focuses p_t (idx 1 in surviving array)
    const withoutA = makeScore([satb.parts[0]!, satb.parts[2]!, satb.parts[3]!]);
    const midRec = StaffArrangePolicy.reconcileAfterPartEdit({
      prevScore: satb,
      nextScore: withoutA,
      prevCursor,
      nextCursor: CursorPosition.startOfScore(withoutA),
      prevSelection: staleSel,
      prevLastEnteredEventId: "ev_p_a_1_1",
    });
    expect(midRec.cursor.partId).toBe("p_t");
    expect(midRec.cursor.staffId).toBe("st_p_t_1");
    expect(midRec.cursor.measureId).toBe("m2");
    expect(midRec.selection).toBeNull();
    expect(midRec.lastEnteredEventId).toBeNull();

    // Removing active last part p_b (idx 3) focuses p_t (idx 2)
    const withoutB = makeScore([satb.parts[0]!, satb.parts[1]!, satb.parts[2]!]);
    const bassCursor = CursorPosition.slot("p_b", "st_p_b_1", 0, "v_p_b_1_2", "m2", Rational.ZERO);
    const lastRec = StaffArrangePolicy.reconcileAfterPartEdit({
      prevScore: satb,
      nextScore: withoutB,
      prevCursor: bassCursor,
      nextCursor: CursorPosition.startOfScore(withoutB),
      prevSelection: Selection2D.single(satb, "ev_p_b_1_2"),
      prevLastEnteredEventId: "ev_p_b_1_2",
    });
    expect(lastRec.cursor.partId).toBe("p_t");
    expect(lastRec.cursor.staffId).toBe("st_p_t_1");
    expect(lastRec.cursor.measureId).toBe("m2");
    expect(lastRec.selection).toBeNull();
    expect(lastRec.lastEnteredEventId).toBeNull();

    // Removing inactive part p_s preserves active p_b cursor and surviving selection
    const withoutS = makeScore([satb.parts[1]!, satb.parts[2]!, satb.parts[3]!]);
    const bassSel = Selection2D.single(satb, "ev_p_b_1_2");
    const inactiveRec = StaffArrangePolicy.reconcileAfterPartEdit({
      prevScore: satb,
      nextScore: withoutS,
      prevCursor: bassCursor,
      nextCursor: bassCursor,
      prevSelection: bassSel,
      prevLastEnteredEventId: "ev_p_b_1_2",
    });
    expect(inactiveRec.cursor).toBe(bassCursor);
    expect(inactiveRec.selection).toBe(bassSel);
    expect(inactiveRec.lastEnteredEventId).toBe("ev_p_b_1_2");
  });

  it("reconcileAfterPartEdit ignores non-event createdEventId prefixes (dyn_*, dir_*, dn_*, p_*) and adopts live event IDs (AC2-03, AC2-B2)", () => {
    const satb = makeSatbScore();
    const prevCursor = CursorPosition.slot("p_a", "st_p_a_1", 0, "v_p_a_1_2", "m2", Rational.ZERO);
    for (const nonEventId of ["dyn_1", "dir_7", "dn_2", "p_ghost"]) {
      const res = StaffArrangePolicy.reconcileAfterPartEdit({
        prevScore: satb,
        nextScore: satb,
        prevCursor,
        nextCursor: prevCursor,
        prevSelection: null,
        prevLastEnteredEventId: "ev_p_a_1_1",
        createdEventId: nonEventId,
      });
      expect(res.lastEnteredEventId, nonEventId).toBe("ev_p_a_1_1");
    }

    const adopted = StaffArrangePolicy.reconcileAfterPartEdit({
      prevScore: satb,
      nextScore: satb,
      prevCursor,
      nextCursor: prevCursor,
      prevSelection: null,
      prevLastEnteredEventId: "ev_p_a_1_1",
      createdEventId: "ev_p_s_1_2",
    });
    expect(adopted.lastEnteredEventId).toBe("ev_p_s_1_2");
  });

  it("resolveDynamicFallbackEvent follows the 4-step priority chain and emits SetDynamic (never AddSpan) (AC1-01..03, AC1-B1..B3)", () => {
    const score = makeSatbScore();
    // 1. Event at cursor wins over lastEnteredEventId
    const atEvent = CursorPosition.slot("p_s", "st_p_s_1", 0, "v_p_s_1_1", "m1", Rational.ZERO);
    expect(StaffArrangePolicy.resolveDynamicFallbackEvent(score, atEvent, "ev_p_a_1_1")?.event.eventId).toBe("ev_p_s_1_1");

    // 2. Live lastEnteredEventId on the active staff wins over previousEventBeforeSlot
    const ghostAlto = CursorPosition.ghostEnd("p_a", "st_p_a_1", 0);
    expect(StaffArrangePolicy.resolveDynamicFallbackEvent(score, ghostAlto, "ev_p_a_1_1")?.event.eventId).toBe("ev_p_a_1_1");

    // 3. Previous event before cursor slot wins over cross-staff lastEnteredEventId
    const ghostSoprano = CursorPosition.ghostEnd("p_s", "st_p_s_1", 0);
    expect(StaffArrangePolicy.resolveDynamicFallbackEvent(score, ghostSoprano, "ev_p_a_1_1")?.event.eventId).toBe("ev_p_s_1_2");

    // 4. First event on active staff / score when no event is at cursor, on active staff, or before slot
    const beforeM1Alto = CursorPosition.slot("p_a", "st_p_a_1", 0, "v_p_a_1_1", "m1", Rational.ZERO);
    const emptyEventsScore: ScoreDTO = {
      ...score,
      parts: score.parts.map((p) =>
        p.partId === "p_a"
          ? { ...p, staves: p.staves.map((st) => ({ ...st, measures: [{ measureId: "m1", voices: [{ voiceId: "v_empty", events: [] }] }] })) }
          : p,
      ),
    };
    // Active staff empty -> falls back to first event in score (ev_p_s_1_1)
    expect(StaffArrangePolicy.resolveDynamicFallbackEvent(emptyEventsScore, beforeM1Alto, null)?.event.eventId).toBe("ev_p_s_1_1");

    // Completely empty score -> null (never empty BatchCommand)
    const emptyScore = makeScore([]);
    expect(StaffArrangePolicy.resolveDynamicFallbackEvent(emptyScore, CursorPosition.ghostEnd(), null)).toBeNull();
    expect(StaffArrangePolicy.buildFallbackDynamicCommand(emptyScore, CursorPosition.ghostEnd(), null, "mf")).toBeNull();

    // Command synthesis emits SetDynamic (never AddSpan)
    const setSfz = StaffArrangePolicy.buildFallbackDynamicCommand(score, ghostAlto, "ev_p_a_1_1", "sfz");
    expect(setSfz).toEqual({
      type: "SetDynamic",
      staffId: "st_p_a_1",
      startEventId: "ev_p_a_1_1",
      level: "sfz",
    });
    expect(setSfz?.type).not.toBe("AddSpan");

    const setMf = StaffArrangePolicy.buildFallbackDynamicCommand(score, ghostAlto, "ev_p_a_1_1", "mf");
    expect(setMf).toEqual({
      type: "SetDynamic",
      staffId: "st_p_a_1",
      startEventId: "ev_p_a_1_1",
      level: "mf",
    });

    const clearCmd = StaffArrangePolicy.buildFallbackDynamicCommand(score, ghostAlto, "ev_p_a_1_1", null);
    expect(clearCmd).toEqual({
      type: "SetDynamic",
      staffId: "st_p_a_1",
      startEventId: "ev_p_a_1_1",
      level: null,
    });
  });
});
