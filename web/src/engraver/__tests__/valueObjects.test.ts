import { describe, expect, it } from "vitest";
import type { ScoreDTO } from "../../contracts/score";
import { Rational } from "../../contracts/rational";
import { ClefSpec } from "../core/clef";
import { DurationSpec } from "../core/duration";
import { EngraverError } from "../core/errors";
import { EventExpressionSpec } from "../core/expression";
import { KeySignatureSpec } from "../core/keySignature";
import { MetricContext } from "../core/metricContext";
import { RenderConfig } from "../core/renderConfig";
import { SpanIndex, type EventLocation } from "../core/spanIndex";
import { GraceTupletSpec, TupletGroupSpec, groupLayerItems } from "../core/tupletGrace";
import { RepeatVoltaSpec, VoltaEndingSpec, groupSectionRuns } from "../core/repeats";
import { TranspositionSpec, isValidPartRole } from "../core/scoreDef";

describe("Rational", () => {
  it("normalizes GCD, canonical zero, and rejects invalid denominators or non-integers", () => {
    const r = Rational.of(2, 4);
    expect(r.num).toBe(1);
    expect(r.den).toBe(2);

    const zero = Rational.of(0, 7);
    expect(zero.num).toBe(0);
    expect(zero.den).toBe(1);
    expect(zero.equals(Rational.ZERO)).toBe(true);

    expect(() => Rational.of(1, 0)).toThrowError(RangeError);
    expect(() => Rational.of(1, -4)).toThrowError(RangeError);
    expect(() => Rational.of(1.5, 4)).toThrowError(RangeError);
    expect(() => Rational.of(1, NaN)).toThrowError(RangeError);
  });

  it("performs exact arithmetic with zero float drift", () => {
    let sum = Rational.ZERO;
    const sixteenth = Rational.of(1, 16);
    for (let i = 0; i < 16; i++) {
      sum = sum.add(sixteenth);
    }
    expect(sum.equals(Rational.WHOLE)).toBe(true);
    expect(sum.num).toBe(1);
    expect(sum.den).toBe(1);

    expect(Rational.of(3, 4).sub(Rational.of(1, 4)).equals(Rational.of(1, 2))).toBe(true);
    expect(Rational.of(5, 10).equals(Rational.of(1, 2))).toBe(true);
    expect(Rational.of(8, 10).equals(Rational.of(4, 5))).toBe(true);
    expect(Rational.of(3, 10).mul(Rational.of(2, 3)).equals(Rational.of(1, 5))).toBe(true);
    expect(Rational.of(1, 8).div(Rational.of(1, 10)).equals(Rational.of(5, 4))).toBe(true);
  });

  it("computes isDyadic and exact integer bucketIndex", () => {
    expect(Rational.of(1, 1).isDyadic()).toBe(true);
    expect(Rational.of(1, 8).isDyadic()).toBe(true);
    expect(Rational.of(1, 16).isDyadic()).toBe(true);
    expect(Rational.of(1, 10).isDyadic()).toBe(false);
    expect(Rational.of(3, 4).isDyadic()).toBe(false);

    const quarter = Rational.of(1, 4);
    expect(Rational.of(0, 1).bucketIndex(quarter)).toBe(0);
    expect(Rational.of(1, 8).bucketIndex(quarter)).toBe(0);
    expect(Rational.of(1, 4).bucketIndex(quarter)).toBe(1);
    expect(Rational.of(5, 8).bucketIndex(quarter)).toBe(2);

    const tenth = Rational.of(1, 10);
    expect(Rational.of(3, 10).bucketIndex(tenth)).toBe(3);
  });
});

describe("ClefSpec", () => {
  it("maps all 5 Epic 2 clefs to exact MEI 5.0 attributes", () => {
    expect(ClefSpec.fromKind("treble").toMeiAttrs()).toBe('clef.shape="G" clef.line="2"');
    expect(ClefSpec.fromKind("treble-8vb").toMeiAttrs()).toBe(
      'clef.shape="G" clef.line="2" clef.dis="8" clef.dis.place="below"'
    );
    expect(ClefSpec.fromKind("alto").toMeiAttrs()).toBe('clef.shape="C" clef.line="3"');
    expect(ClefSpec.fromKind("tenor").toMeiAttrs()).toBe('clef.shape="C" clef.line="4"');
    expect(ClefSpec.fromKind("bass").toMeiAttrs()).toBe('clef.shape="F" clef.line="4"');
  });

  it("rejects unknown clefs with ErrInvalidScoreInput", () => {
    expect(() => ClefSpec.fromKind("french-violin" as never)).toThrowError(EngraverError);
    try {
      ClefSpec.fromKind("percussion" as never);
      expect.unreachable();
    } catch (err) {
      expect((err as EngraverError).code).toBe("ErrInvalidScoreInput");
    }
  });
});

describe("MetricContext", () => {
  it("computes pickup metricOrigin, effectiveCapacity, and displayBarNumber", () => {
    const pickupCtx = new MetricContext(
      {
        measureId: "m_1",
        index: 0,
        timeSignature: { beats: 3, beatType: 4 },
        capacityOverride: { num: 1, den: 4 },
      },
      { beats: 3, beatType: 4 },
      true
    );

    expect(pickupCtx.isPickup()).toBe(true);
    expect(pickupCtx.barDuration().equals(Rational.of(3, 4))).toBe(true);
    expect(pickupCtx.effectiveCapacity().equals(Rational.of(1, 4))).toBe(true);
    expect(pickupCtx.metricOrigin().equals(Rational.of(1, 2))).toBe(true);
    expect(pickupCtx.displayBarNumber(0)).toBe(0);

    const bar1Ctx = new MetricContext(
      { measureId: "m_2", index: 1 },
      { beats: 3, beatType: 4 },
      true
    );
    expect(bar1Ctx.isPickup()).toBe(false);
    expect(bar1Ctx.effectiveCapacity().equals(Rational.of(3, 4))).toBe(true);
    expect(bar1Ctx.metricOrigin().equals(Rational.ZERO)).toBe(true);
    expect(bar1Ctx.displayBarNumber(1)).toBe(1);

    const regularBar0 = new MetricContext(
      { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
      { beats: 4, beatType: 4 },
      false
    );
    expect(regularBar0.displayBarNumber(0)).toBe(1);
  });

  it("enforces strict EI-2 <mRest> predicate including multi-voice voiceCount === 1 guard", () => {
    const ctx44 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 4, beatType: 4 }, false);
    const fullRest = [{ eventId: "e_1", kind: "rest" as const, duration: { num: 1, den: 1 } }];
    expect(ctx44.isWholeBarMRest(fullRest)).toBe(true);
    expect(ctx44.isWholeBarMRest(fullRest, 1)).toBe(true);
    expect(ctx44.isWholeBarMRest(fullRest, 2)).toBe(false);

    const ctx24 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 2, beatType: 4 }, false);
    expect(ctx24.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } }], 1)).toBe(true);

    const ctx510 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 5, beatType: 10 }, false);
    expect(ctx510.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } }], 1)).toBe(true);

    const ctx810 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 8, beatType: 10 }, false);
    expect(ctx810.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 4, den: 5 } }], 1)).toBe(true);

    const ctx34 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 3, beatType: 4 }, false);
    expect(
      ctx34.isWholeBarMRest([
        { eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } },
        { eventId: "e_2", kind: "rest", duration: { num: 1, den: 4 } },
      ])
    ).toBe(false);

    const pickup34 = new MetricContext(
      { measureId: "m_1", index: 0, capacityOverride: { num: 1, den: 4 } },
      { beats: 3, beatType: 4 },
      true
    );
    expect(pickup34.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 4 } }])).toBe(false);

    expect(
      ctx44.isWholeBarMRest([
        { eventId: "e_1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } },
      ])
    ).toBe(false);

    // Tuplet rest and grace-note bar never collapse to <mRest> (F-09C, F-09N2, M-20)
    expect(
      ctx44.isWholeBarMRest([
        {
          eventId: "r_tup",
          kind: "rest",
          duration: { num: 1, den: 1 },
          tuplet: { groupId: "g_bar", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 3, den: 2 } },
        },
      ])
    ).toBe(false);
    expect(
      ctx44.isWholeBarMRest([
        {
          eventId: "g_bar",
          kind: "note",
          duration: { num: 0, den: 1 },
          pitch: { step: "C", alter: 0, octave: 5 },
          grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
        },
        { eventId: "r_full", kind: "rest", duration: { num: 1, den: 1 } },
      ])
    ).toBe(false);
  });
});

describe("DurationSpec", () => {
  it("emits plain dyadic @dur for 1/1..1/32", () => {
    for (const den of [1, 2, 4, 8, 16, 32] as const) {
      const spec = DurationSpec.fromRational(Rational.of(1, den));
      expect(spec.dur).toBe(String(den));
      expect(spec.dots).toBe(0);
      expect(spec.isTuplet()).toBe(false);
      expect(spec.isFlagged()).toBe(den >= 8);
      expect(spec.toMeiAttrs()).toBe(`dur="${den}"`);
      expect(spec.wrapXml(`<note xml:id="e_1" ${spec.toMeiAttrs()}/>`)).toBe(
        `<note xml:id="e_1" dur="${den}"/>`
      );
    }
  });

  it("prioritizes single-dotted (3/2..3/64) and double-dotted (7/4..7/128) dyadic durations before <tuplet>", () => {
    const dottedHalf = DurationSpec.fromRational(Rational.of(3, 4));
    expect(dottedHalf.dur).toBe("2");
    expect(dottedHalf.dots).toBe(1);
    expect(dottedHalf.isTuplet()).toBe(false);
    expect(dottedHalf.isFlagged()).toBe(false);
    expect(dottedHalf.toMeiAttrs()).toBe('dur="2" dots="1"');

    const dottedQuarter = DurationSpec.fromRational(Rational.of(3, 8));
    expect(dottedQuarter.dur).toBe("4");
    expect(dottedQuarter.dots).toBe(1);
    expect(dottedQuarter.isTuplet()).toBe(false);
    expect(dottedQuarter.isFlagged()).toBe(false);
    expect(dottedQuarter.toMeiAttrs()).toBe('dur="4" dots="1"');

    const dottedEighth = DurationSpec.fromRational(Rational.of(3, 16));
    expect(dottedEighth.dur).toBe("8");
    expect(dottedEighth.dots).toBe(1);
    expect(dottedEighth.isTuplet()).toBe(false);
    expect(dottedEighth.isFlagged()).toBe(true);
    expect(dottedEighth.toMeiAttrs()).toBe('dur="8" dots="1"');

    const doubleDottedQuarter = DurationSpec.fromRational(Rational.of(7, 16));
    expect(doubleDottedQuarter.dur).toBe("4");
    expect(doubleDottedQuarter.dots).toBe(2);
    expect(doubleDottedQuarter.isTuplet()).toBe(false);
    expect(doubleDottedQuarter.isFlagged()).toBe(false);
    expect(doubleDottedQuarter.toMeiAttrs()).toBe('dur="4" dots="2"');

    const doubleDottedEighth = DurationSpec.fromRational(Rational.of(7, 32));
    expect(doubleDottedEighth.dur).toBe("8");
    expect(doubleDottedEighth.dots).toBe(2);
    expect(doubleDottedEighth.isFlagged()).toBe(true);
    expect(doubleDottedEighth.toMeiAttrs()).toBe('dur="8" dots="2"');
  });

  it("emits exact rational non-dyadic tuplet ratios per EI-3", () => {
    const tenth = DurationSpec.fromRational(Rational.of(1, 10));
    expect(tenth.dur).toBe("8");
    expect(tenth.dots).toBe(0);
    expect(tenth.isTuplet()).toBe(true);
    expect(tenth.isFlagged()).toBe(false);
    expect(tenth.tuplet).toEqual({ num: 5, numbase: 4 });
    expect(tenth.wrapXml(`<note xml:id="e_1" ${tenth.toMeiAttrs()}/>`)).toBe(
      `<tuplet num="5" numbase="4" bracket.visible="false" num.visible="false"><note xml:id="e_1" dur="8"/></tuplet>`
    );

    const threeTenths = DurationSpec.fromRational(Rational.of(3, 10));
    expect(threeTenths.dur).toBe("2");
    expect(threeTenths.tuplet).toEqual({ num: 5, numbase: 3 });

    const fourFifths = DurationSpec.fromRational(Rational.of(4, 5));
    expect(fourFifths.dur).toBe("1");
    expect(fourFifths.tuplet).toEqual({ num: 5, numbase: 4 });

    const twoFifths = DurationSpec.fromRational(Rational.of(2, 5));
    expect(twoFifths.dur).toBe("2");
    expect(twoFifths.tuplet).toEqual({ num: 5, numbase: 4 });
  });
});

describe("KeySignatureSpec", () => {
  it("resolves defaultAlter and MEI @keysig across -7..+7", () => {
    const cMaj = KeySignatureSpec.fromDTO({ fifths: 0, mode: "major" });
    expect(cMaj.toMeiKeySig()).toBe("0");
    expect(cMaj.defaultAlter("F")).toBe(0);

    const gMaj = KeySignatureSpec.fromDTO({ fifths: 1, mode: "major" });
    expect(gMaj.toMeiKeySig()).toBe("1s");
    expect(gMaj.defaultAlter("F")).toBe(1);
    expect(gMaj.defaultAlter("C")).toBe(0);

    const aMaj = KeySignatureSpec.fromDTO({ fifths: 3, mode: "major" });
    expect(aMaj.toMeiKeySig()).toBe("3s");
    expect(aMaj.defaultAlter("F")).toBe(1);
    expect(aMaj.defaultAlter("C")).toBe(1);
    expect(aMaj.defaultAlter("G")).toBe(1);
    expect(aMaj.defaultAlter("D")).toBe(0);

    const ebMaj = KeySignatureSpec.fromDTO({ fifths: -3, mode: "major" });
    expect(ebMaj.toMeiKeySig()).toBe("3f");
    expect(ebMaj.defaultAlter("B")).toBe(-1);
    expect(ebMaj.defaultAlter("E")).toBe(-1);
    expect(ebMaj.defaultAlter("A")).toBe(-1);
    expect(ebMaj.defaultAlter("D")).toBe(0);

    const sevenSharps = KeySignatureSpec.fromDTO({ fifths: 7, mode: "major" });
    expect(sevenSharps.toMeiKeySig()).toBe("7s");
    expect(sevenSharps.defaultAlter("B")).toBe(1);

    const sevenFlats = KeySignatureSpec.fromDTO({ fifths: -7, mode: "minor" });
    expect(sevenFlats.toMeiKeySig()).toBe("7f");
    expect(sevenFlats.defaultAlter("F")).toBe(-1);

    expect(() => KeySignatureSpec.fromDTO({ fifths: 8, mode: "major" })).toThrowError(EngraverError);
    expect(() => KeySignatureSpec.fromDTO({ fifths: -8, mode: "major" })).toThrowError(EngraverError);
  });
});

describe("SpanIndex", () => {
  const locations = new Map<string, EventLocation>([
    ["e_1", { measureId: "m_1", staffId: "s_1", voiceId: "v_1", voiceSlot: 0 }],
    ["e_2", { measureId: "m_1", staffId: "s_1", voiceId: "v_1", voiceSlot: 0 }],
    ["e_3", { measureId: "m_2", staffId: "s_1", voiceId: "v_1", voiceSlot: 0 }],
    ["e_4", { measureId: "m_2", staffId: "s_2", voiceId: "v_2", voiceSlot: 0 }],
  ]);
  const staffN = new Map<string, number>([
    ["s_1", 1],
    ["s_2", 2],
  ]);

  function makeScore(spans: ScoreDTO["spans"]): ScoreDTO {
    return {
      schemaVersion: "2.0",
      nextId: 10,
      metadata: { title: "Span Test", composer: "Test" },
      measureMap: [
        {
          measureId: "m_1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
        },
        { measureId: "m_2", index: 1 },
      ],
      parts: [],
      spans,
    };
  }

  it("indexes spans by origin measure, tracks tied continuations, and serializes MEI 5.0 XML", () => {
    const score = makeScore([
      { spanId: "t_1", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_2", endEventId: "e_3" },
      { spanId: "sl_1", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "e_1", endEventId: "e_2" },
      { spanId: "dyn_1", kind: "dynamic", staffId: "s_1", startEventId: "e_1", level: "mf" },
      { spanId: "hp_1", kind: "hairpin", staffId: "s_1", startEventId: "e_1", endEventId: "e_3", direction: "cresc" },
      { spanId: "hp_2", kind: "hairpin", staffId: "s_2", startEventId: "e_4", endEventId: "e_4", direction: "dim" },
    ]);

    const idx = SpanIndex.fromScore(score, locations, staffN);
    expect(idx.isTiedContinuation("e_3")).toBe(true);
    expect(idx.isTiedContinuation("e_2")).toBe(false);
    expect(idx.spansStartingInMeasure("m_1")).toHaveLength(4);
    expect(idx.spansStartingInMeasure("m_2")).toHaveLength(1);

    const m1Xml = idx.serializeMeasureSpansXml("m_1", staffN, "  ");
    expect(m1Xml).toEqual([
      '  <tie xml:id="t_1" staff="1" startid="#e_2" endid="#e_3"/>',
      '  <slur xml:id="sl_1" staff="1" startid="#e_1" endid="#e_2"/>',
      '  <dynam xml:id="dyn_1" staff="1" startid="#e_1">mf</dynam>',
      '  <hairpin xml:id="hp_1" staff="1" form="cres" startid="#e_1" endid="#e_3"/>',
    ]);

    const m2Xml = idx.serializeMeasureSpansXml("m_2", staffN, "  ");
    expect(m2Xml).toEqual([
      '  <hairpin xml:id="hp_2" staff="2" form="dim" startid="#e_4" endid="#e_4"/>',
    ]);
  });

  it("rejects dangling span references or unknown staffId with ErrInvalidScoreInput", () => {
    expect(() =>
      SpanIndex.fromScore(
        makeScore([
          { spanId: "t_bad", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_1", endEventId: "e_missing" },
        ]),
        locations,
        staffN
      )
    ).toThrowError(EngraverError);

    expect(() =>
      SpanIndex.fromScore(
        makeScore([
          { spanId: "dyn_bad", kind: "dynamic", staffId: "s_999", startEventId: "e_1", level: "f" },
        ]),
        locations,
        staffN
      )
    ).toThrowError(EngraverError);
  });

  it("resolves partial chord ties to child-note xml:ids, enforces per-MIDI non-branching, and applies two-pass lyrics guard (F-09A, M-18)", () => {
    const c4 = { step: "C" as const, alter: 0 as const, octave: 4 };
    const e4 = { step: "E" as const, alter: 0 as const, octave: 4 };
    const g4 = { step: "G" as const, alter: 0 as const, octave: 4 };
    const b4 = { step: "B" as const, alter: 0 as const, octave: 4 };
    const a4 = { step: "A" as const, alter: 0 as const, octave: 4 };
    const c5 = { step: "C" as const, alter: 0 as const, octave: 5 };

    const chordLocations = new Map<string, EventLocation>([
      [
        "e_12",
        {
          measureId: "m_1",
          staffId: "s_1",
          voiceId: "v_1",
          voiceSlot: 0,
          event: { eventId: "e_12", kind: "chord", duration: { num: 1, den: 2 }, pitches: [c4, e4, g4, b4] },
        },
      ],
      [
        "e_13",
        {
          measureId: "m_2",
          staffId: "s_1",
          voiceId: "v_1",
          voiceSlot: 0,
          event: { eventId: "e_13", kind: "chord", duration: { num: 1, den: 2 }, pitches: [c4, e4, a4, c5] },
        },
      ],
      [
        "e_n1",
        {
          measureId: "m_1",
          staffId: "s_1",
          voiceId: "v_2",
          voiceSlot: 1,
          event: { eventId: "e_n1", kind: "note", duration: { num: 1, den: 2 }, pitch: c4 },
        },
      ],
      [
        "e_c2",
        {
          measureId: "m_2",
          staffId: "s_1",
          voiceId: "v_2",
          voiceSlot: 1,
          event: { eventId: "e_c2", kind: "chord", duration: { num: 1, den: 2 }, pitches: [c4, e4] },
        },
      ],
      [
        "e_n2",
        {
          measureId: "m_1",
          staffId: "s_1",
          voiceId: "v_3",
          voiceSlot: 2,
          event: { eventId: "e_n2", kind: "note", duration: { num: 1, den: 2 }, pitch: e4 },
        },
      ],
      [
        "e_r1",
        {
          measureId: "m_1",
          staffId: "s_1",
          voiceId: "v_4",
          voiceSlot: 3,
          event: { eventId: "e_r1", kind: "rest", duration: { num: 1, den: 2 } },
        },
      ],
      [
        "e_full1",
        {
          measureId: "m_1",
          staffId: "s_2",
          voiceId: "v_5",
          voiceSlot: 0,
          event: { eventId: "e_full1", kind: "chord", duration: { num: 1, den: 2 }, pitches: [c4, e4] },
        },
      ],
      [
        "e_full2",
        {
          measureId: "m_2",
          staffId: "s_2",
          voiceId: "v_5",
          voiceSlot: 0,
          event: { eventId: "e_full2", kind: "chord", duration: { num: 1, den: 2 }, pitches: [c4, e4] },
        },
      ],
    ]);

    const score = makeScore([
      // 2-of-4 partial chord->chord ties
      { spanId: "t_c4", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: c4 },
      { spanId: "t_e4", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: e4 },
      // Legacy note->chord without tiePitch
      { spanId: "t_nc", kind: "tie", staffId: "s_1", voiceSlot: 1, startEventId: "e_n1", endEventId: "e_c2" },
      // Legacy chord->note without tiePitch
      { spanId: "t_cn", kind: "tie", staffId: "s_1", voiceSlot: 2, startEventId: "e_c2", endEventId: "e_n2" },
      // Fully-tied chord on s_2
      { spanId: "t_f0", kind: "tie", staffId: "s_2", voiceSlot: 0, startEventId: "e_full1", endEventId: "e_full2", tiePitch: c4 },
      { spanId: "t_f1", kind: "tie", staffId: "s_2", voiceSlot: 0, startEventId: "e_full1", endEventId: "e_full2", tiePitch: e4 },
      // Slur targeting chord directly in voiceSlot 3
      { spanId: "sl_c", kind: "slur", staffId: "s_1", voiceSlot: 3, startEventId: "e_12", endEventId: "e_13" },
    ]);

    const idx = SpanIndex.fromScore(score, chordLocations, staffN);
    // Partially tied chord preserves lyrics (NOT a tied continuation)
    expect(idx.isTiedContinuation("e_13")).toBe(false);
    // Fully tied chord suppresses lyrics
    expect(idx.isTiedContinuation("e_full2")).toBe(true);

    const m1Xml = idx.serializeMeasureSpansXml("m_1", staffN, "");
    expect(m1Xml).toContain('<tie xml:id="t_c4" staff="1" startid="#e_12__p0" endid="#e_13__p0"/>');
    expect(m1Xml).toContain('<tie xml:id="t_e4" staff="1" startid="#e_12__p1" endid="#e_13__p1"/>');
    expect(m1Xml).toContain('<tie xml:id="t_nc" staff="1" startid="#e_n1" endid="#e_c2__p0"/>');
    expect(m1Xml).toContain('<slur xml:id="sl_c" staff="1" startid="#e_12" endid="#e_13"/>');

    const m2Xml = idx.serializeMeasureSpansXml("m_2", staffN, "");
    expect(m2Xml).toContain('<tie xml:id="t_cn" staff="1" startid="#e_c2__p1" endid="#e_n2"/>');

    // Reject ambiguous chord->chord without tiePitch
    expect(() =>
      SpanIndex.fromScore(
        makeScore([{ spanId: "t_amb", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13" }]),
        chordLocations,
        staffN
      )
    ).toThrowError(EngraverError);

    // Reject duplicate outgoing tie on same (eventId, midi)
    expect(() =>
      SpanIndex.fromScore(
        makeScore([
          { spanId: "t_dup1", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: c4 },
          { spanId: "t_dup2", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_n1", tiePitch: c4 },
        ]),
        chordLocations,
        staffN
      )
    ).toThrowError(EngraverError);

    // Reject tiePitch on non-tie span
    expect(() =>
      SpanIndex.fromScore(
        makeScore([
          { spanId: "sl_bad", kind: "slur", staffId: "s_1", voiceSlot: 0, startEventId: "e_12", endEventId: "e_13", tiePitch: c4 } as unknown as ScoreDTO["spans"][number],
        ]),
        chordLocations,
        staffN
      )
    ).toThrowError(EngraverError);

    // Reject out-of-range voiceSlot (-1 / 4)
    expect(() =>
      SpanIndex.fromScore(
        makeScore([
          { spanId: "sl_v4", kind: "slur", staffId: "s_1", voiceSlot: 4 as never, startEventId: "e_12", endEventId: "e_13" },
        ]),
        chordLocations,
        staffN
      )
    ).toThrowError(EngraverError);

    // Reject rest endpoint on tie
    expect(() =>
      SpanIndex.fromScore(
        makeScore([
          { spanId: "t_rest", kind: "tie", staffId: "s_1", voiceSlot: 0, startEventId: "e_r1", endEventId: "e_n1" },
        ]),
        chordLocations,
        staffN
      )
    ).toThrowError(EngraverError);
  });
});

describe("RenderConfig", () => {
  it("supports continuous vertical-system flow (default) and paginated Print/PDF modes", () => {
    const continuous = RenderConfig.fromOptions({ pageWidthPx: 920 });
    expect(continuous.scale).toBe(40);
    expect(continuous.layoutMode).toBe("continuous");
    expect(continuous.toVerovioOptions()).toEqual({
      font: "Bravura",
      scale: 40,
      pageWidth: 2300,
      pageHeight: 60000,
      adjustPageHeight: true,
      svgViewBox: true,
      mmOutput: false,
      breaks: "auto",
      condense: "none",
      mnumInterval: 1,
      dynamDist: 2,
      lyricTopMinMargin: 3,
      lyricWordSpace: 1.6,
      spacingStaff: 14,
      spacingSystem: 8,
      svgAdditionalAttribute: [
        "staff@n",
        "layer@n",
        "measure@n",
        "tie@staff",
        "slur@staff",
        "dynam@staff",
        "hairpin@staff",
      ],
      svgCss:
        'g.syl text, g.label text, g.labelAbbr text, g.mNum text, g.voltaBracket text, g.dir text, g.tempo text { font-family: "Newsreader", Georgia, serif; } g.mNum text { fill: #55607B; font-style: italic; } g.ending + g.measure > g.mNum { transform: translateY(-340px); }',
      header: "none",
      footer: "none",
      pageMarginTop: 60,
      pageMarginBottom: 40,
      pageMarginLeft: 40,
      pageMarginRight: 40,
      svgHtml5: false,
      svgBoundingBoxes: false,
    });

    const paginated = RenderConfig.fromOptions({ pageWidthPx: 920, layoutMode: "paginated" });
    expect(paginated.layoutMode).toBe("paginated");
    expect(paginated.toVerovioOptions().pageHeight).toBe(3000);
    expect(paginated.toVerovioOptions().adjustPageHeight).toBe(false);
    expect(paginated.toVerovioOptions().breaks).toBe("auto");

    const same = RenderConfig.fromOptions({ pageWidthPx: 920, scale: 40, layoutMode: "continuous" });
    const diffWidth = RenderConfig.fromOptions({ pageWidthPx: 1000, scale: 40 });
    expect(continuous.equals(same)).toBe(true);
    expect(continuous.equals(paginated)).toBe(false);
    expect(continuous.equals(diffWidth)).toBe(false);
    expect(continuous.equals(null)).toBe(false);

    expect(() => RenderConfig.fromOptions({ pageWidthPx: 0 })).toThrowError(EngraverError);
    expect(() => RenderConfig.fromOptions({ pageWidthPx: 920, scale: 10 })).toThrowError(EngraverError);
    expect(() => RenderConfig.fromOptions({ pageWidthPx: 920, scale: 120 })).toThrowError(EngraverError);
    expect(() =>
      RenderConfig.fromOptions({ pageWidthPx: 920, layoutMode: "ribbon" as never })
    ).toThrowError(EngraverError);
  });
});

describe("EventExpressionSpec", () => {
  it("maps canonical articulations, fermatas, and ornaments to MEI tokens and deterministic control descriptors", () => {
    const plain = EventExpressionSpec.fromEvent({
      eventId: "e_plain",
      kind: "note",
      duration: { num: 1, den: 4 },
      pitch: { step: "C", alter: 0, octave: 4 },
    });
    expect(plain.hasArticulations()).toBe(false);
    expect(plain.articulationMeiTokens()).toEqual([]);
    expect(plain.fermataControl("e_plain", 1)).toBeNull();
    expect(plain.ornamentControls("e_plain", 1)).toEqual([]);

    const noteSpec = EventExpressionSpec.fromEvent({
      eventId: "e_expr",
      kind: "note",
      duration: { num: 1, den: 4 },
      pitch: { step: "C", alter: 0, octave: 4 },
      articulations: ["staccato", "accent", "marcato", "tenuto"],
      fermata: "angled",
      ornaments: ["trill", "turn", "mordent"],
    });
    expect(noteSpec.hasArticulations()).toBe(true);
    expect(noteSpec.articulationMeiTokens()).toEqual(["stacc", "acc", "marc", "ten"]);
    expect(noteSpec.fermataControl("e_expr", 2)).toEqual({
      xmlId: "fm_e_expr",
      staffN: 2,
      targetEventId: "e_expr",
      form: "norm",
      shape: "angular",
      place: "above",
    });
    expect(noteSpec.ornamentControls("e_expr", 2)).toEqual([
      { kind: "trill", xmlId: "tr_e_expr", staffN: 2, targetEventId: "e_expr", form: null, place: "above" },
      { kind: "turn", xmlId: "tu_e_expr", staffN: 2, targetEventId: "e_expr", form: "upper", place: "above" },
      { kind: "mordent", xmlId: "mo_e_expr", staffN: 2, targetEventId: "e_expr", form: "lower", place: "above" },
    ]);

    const restNormal = EventExpressionSpec.fromEvent({
      eventId: "r_1",
      kind: "rest",
      duration: { num: 1, den: 1 },
      fermata: "normal",
    });
    expect(restNormal.hasArticulations()).toBe(false);
    expect(restNormal.fermataControl("r_1", 1)).toEqual({
      xmlId: "fm_r_1",
      staffN: 1,
      targetEventId: "r_1",
      form: "norm",
      shape: null,
      place: "above",
    });

    const restSquare = EventExpressionSpec.fromEvent({
      eventId: "r_2",
      kind: "rest",
      duration: { num: 1, den: 4 },
      fermata: "square",
    });
    expect(restSquare.fermataControl("r_2", 3)?.shape).toBe("square");

    expect(
      EventExpressionSpec.collectControlIds({
        eventId: "e_ids",
        kind: "chord",
        duration: { num: 1, den: 4 },
        pitches: [
          { step: "C", alter: 0, octave: 4 },
          { step: "E", alter: 0, octave: 4 },
        ],
        fermata: "normal",
        ornaments: ["trill", "turn", "mordent"],
      })
    ).toEqual(["fm_e_ids", "tr_e_ids", "tu_e_ids", "mo_e_ids"]);
  });

  it("enforces Go-core validation parity for enums, canonical order, duplicates, prototype keys, and rest restrictions (F-09N1)", () => {
    const check = (ev: Parameters<typeof EventExpressionSpec.validateEvent>[0]) => {
      const reasons: string[] = [];
      EventExpressionSpec.validateEvent(ev, reasons);
      return reasons;
    };

    // Valid rest with empty arrays or omitted
    expect(check({ eventId: "r_ok", kind: "rest", duration: { num: 1, den: 4 }, fermata: "angled" })).toEqual([]);
    expect(
      check({
        eventId: "r_empty",
        kind: "rest",
        duration: { num: 1, den: 4 },
        articulations: [],
        ornaments: [],
      } as unknown as Parameters<typeof EventExpressionSpec.validateEvent>[0])
    ).toEqual([]);

    // Reject articulations/ornaments on rest (non-empty or non-array)
    expect(
      check({
        eventId: "r_art",
        kind: "rest",
        duration: { num: 1, den: 4 },
        articulations: ["staccato"],
      } as unknown as Parameters<typeof EventExpressionSpec.validateEvent>[0]).join(" ")
    ).toContain("articulations");
    expect(
      check({
        eventId: "r_art_bad",
        kind: "rest",
        duration: { num: 1, den: 4 },
        articulations: "staccato",
      } as unknown as Parameters<typeof EventExpressionSpec.validateEvent>[0]).join(" ")
    ).toContain("articulations");
    expect(
      check({
        eventId: "r_orn",
        kind: "rest",
        duration: { num: 1, den: 4 },
        ornaments: ["trill"],
      } as unknown as Parameters<typeof EventExpressionSpec.validateEvent>[0]).join(" ")
    ).toContain("ornaments");

    // Reject invalid enums (including prototype keys)
    expect(
      check({
        eventId: "n_bad_art",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        articulations: ["staccatissimo" as never],
      }).join(" ")
    ).toContain("Invalid articulation");
    expect(
      check({
        eventId: "n_proto",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        fermata: "toString" as never,
      }).join(" ")
    ).toContain("Invalid fermata");
    expect(
      check({
        eventId: "n_bad_orn",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        ornaments: ["schleifer" as never],
      }).join(" ")
    ).toContain("Invalid ornament");

    // Reject duplicate and unsorted lists
    expect(
      check({
        eventId: "n_dup_art",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        articulations: ["staccato", "staccato"],
      }).join(" ")
    ).toContain("Duplicate articulation");
    expect(
      check({
        eventId: "n_unsort_art",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        articulations: ["accent", "staccato"],
      }).join(" ")
    ).toContain("order");
    expect(
      check({
        eventId: "n_nonadj_dup_art",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        articulations: ["accent", "staccato", "accent"],
      }).join(" ")
    ).toContain("Duplicate articulation");
    expect(
      check({
        eventId: "n_dup_orn",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        ornaments: ["mordent", "mordent"],
      }).join(" ")
    ).toContain("Duplicate ornament");
    expect(
      check({
        eventId: "n_unsort_orn",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 4 },
        ornaments: ["turn", "trill"],
      }).join(" ")
    ).toContain("order");
  });
});

describe("DurationSpec 64th & GraceTupletSpec / TupletGroupSpec (EM2)", () => {
  it("supports plain, single-dotted, and double-dotted 64th durations and marks 64th as flagged", () => {
    const d64 = DurationSpec.fromRational(Rational.of(1, 64));
    expect(d64.dur).toBe("64");
    expect(d64.dots).toBe(0);
    expect(d64.isTuplet()).toBe(false);
    expect(d64.isFlagged()).toBe(true);

    const dotted64 = DurationSpec.fromRational(Rational.of(3, 128));
    expect(dotted64.dur).toBe("64");
    expect(dotted64.dots).toBe(1);
    expect(dotted64.isTuplet()).toBe(false);
    expect(dotted64.isFlagged()).toBe(true);

    const doubleDotted64 = DurationSpec.fromRational(Rational.of(7, 256));
    expect(doubleDotted64.dur).toBe("64");
    expect(doubleDotted64.dots).toBe(2);
    expect(doubleDotted64.isTuplet()).toBe(false);
    expect(doubleDotted64.isFlagged()).toBe(true);
  });

  it("validates grace and tuplet events with Go-core parity (F-09N1)", () => {
    const checkEv = (ev: ScoreDTO["parts"][0]["staves"][0]["measures"][0]["voices"][0]["events"][0]): string[] => {
      const reasons: string[] = [];
      GraceTupletSpec.validateEvent(ev, Rational.fromFraction(ev.duration), reasons);
      return reasons;
    };

    // Valid grace note (acciaccatura & appoggiatura) across 1/4..1/64 + single-dotted
    for (const kind of ["acciaccatura", "appoggiatura"] as const) {
      for (const [num, den] of [[1, 4], [1, 8], [1, 16], [1, 32], [1, 64], [3, 16], [3, 8]] as const) {
        expect(
          checkEv({
            eventId: `g_${kind}_${num}_${den}`,
            kind: "note",
            duration: { num: 0, den: 1 },
            pitch: { step: "D", alter: 0, octave: 5 },
            grace: { kind, displayDuration: { num, den } },
          })
        ).toEqual([]);
      }
    }

    // Valid grace chord
    expect(
      checkEv({
        eventId: "gc_1",
        kind: "chord",
        duration: { num: 0, den: 1 },
        pitches: [
          { step: "C", alter: 0, octave: 5 },
          { step: "E", alter: 0, octave: 5 },
        ],
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
      })
    ).toEqual([]);

    // Reject grace on rest
    expect(
      checkEv({
        eventId: "g_rest",
        kind: "rest",
        duration: { num: 0, den: 1 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
      } as never).join(" ")
    ).toContain("Rest event g_rest must not carry grace metadata");

    // Reject non-zero grace duration
    expect(
      checkEv({
        eventId: "g_nz",
        kind: "note",
        duration: { num: 1, den: 16 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
      }).join(" ")
    ).toContain("zero metric duration");

    // Reject invalid grace kind, double-dotted / non-dyadic displayDuration, lyrics, fermata, tuplet
    expect(
      checkEv({
        eventId: "g_kind",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "mordent" as never, displayDuration: { num: 1, den: 8 } },
      }).join(" ")
    ).toContain("Invalid grace kind");
    expect(
      checkEv({
        eventId: "g_disp_dd",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 7, den: 32 } },
      }).join(" ")
    ).toContain("Invalid grace displayDuration");
    expect(
      checkEv({
        eventId: "g_disp_half",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 2 } },
      }).join(" ")
    ).toContain("Invalid grace displayDuration");
    expect(
      checkEv({
        eventId: "g_disp_tup",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 12 } },
      }).join(" ")
    ).toContain("Invalid grace displayDuration");
    expect(
      checkEv({
        eventId: "g_lyr",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        lyrics: [{ verse: 1, text: "la", syllabic: "single" }],
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
      }).join(" ")
    ).toContain("must not carry lyrics");
    expect(
      checkEv({
        eventId: "g_fm",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        fermata: "normal",
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
      }).join(" ")
    ).toContain("must not carry fermata");
    expect(
      checkEv({
        eventId: "g_tup",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 5 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
        tuplet: {
          groupId: "t1",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
        },
      }).join(" ")
    ).toContain("must not carry tuplet");

    // Valid corpus tuplet ratios: 3:2 (1/12), 9:6 (1/24), 11:12 (3/88), 13:12 (3/104)
    for (const [actual, normal, wNum, wDen, dNum, dDen] of [
      [3, 2, 1, 8, 1, 12],
      [9, 6, 1, 16, 1, 24],
      [11, 12, 1, 32, 3, 88],
      [13, 12, 1, 32, 3, 104],
    ] as const) {
      expect(
        checkEv({
          eventId: `t_${actual}_${normal}`,
          kind: "note",
          duration: { num: dNum, den: dDen },
          pitch: { step: "C", alter: 0, octave: 5 },
          tuplet: {
            groupId: `grp_${actual}`,
            actualNotes: actual,
            normalNotes: normal,
            writtenDuration: { num: wNum, den: wDen },
            showNumber: "actual",
          },
        })
      ).toEqual([]);
    }

    // Valid tuplet chord and rest
    expect(
      checkEv({
        eventId: "t_rest",
        kind: "rest",
        duration: { num: 1, den: 12 },
        tuplet: {
          groupId: "grp_3",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
        },
      })
    ).toEqual([]);
    expect(
      checkEv({
        eventId: "t_ch",
        kind: "chord",
        duration: { num: 1, den: 12 },
        pitches: [
          { step: "C", alter: 0, octave: 5 },
          { step: "E", alter: 0, octave: 5 },
        ],
        tuplet: {
          groupId: "grp_3",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
          bracket: true,
          showNumber: "both",
        },
      })
    ).toEqual([]);

    // Reject quantized/mismatched tuplet duration (341/4096) and bad fields
    expect(
      checkEv({
        eventId: "t_quant",
        kind: "note",
        duration: { num: 341, den: 4096 },
        pitch: { step: "C", alter: 0, octave: 5 },
        tuplet: {
          groupId: "grp_q",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
        },
      }).join(" ")
    ).toContain("Tuplet duration mismatch");
    expect(
      checkEv({
        eventId: "t_empty_gid",
        kind: "note",
        duration: { num: 1, den: 12 },
        pitch: { step: "C", alter: 0, octave: 5 },
        tuplet: {
          groupId: "  ",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
        },
      }).join(" ")
    ).toContain("Invalid tuplet groupId");
    expect(
      checkEv({
        eventId: "t_bad_actual",
        kind: "note",
        duration: { num: 1, den: 4 },
        pitch: { step: "C", alter: 0, octave: 5 },
        tuplet: {
          groupId: "g1",
          actualNotes: 1,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
        },
      }).join(" ")
    ).toContain("Invalid tuplet actualNotes");
    expect(
      checkEv({
        eventId: "t_bad_normal",
        kind: "note",
        duration: { num: 1, den: 8 },
        pitch: { step: "C", alter: 0, octave: 5 },
        tuplet: {
          groupId: "g1",
          actualNotes: 3,
          normalNotes: 0,
          writtenDuration: { num: 1, den: 8 },
        },
      }).join(" ")
    ).toContain("Invalid tuplet normalNotes");
    expect(
      checkEv({
        eventId: "t_bad_written",
        kind: "note",
        duration: { num: 1, den: 12 },
        pitch: { step: "C", alter: 0, octave: 5 },
        tuplet: {
          groupId: "g1",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 12 },
        },
      }).join(" ")
    ).toContain("Invalid tuplet writtenDuration");
    expect(
      checkEv({
        eventId: "t_bad_flags",
        kind: "note",
        duration: { num: 1, den: 12 },
        pitch: { step: "C", alter: 0, octave: 5 },
        tuplet: {
          groupId: "g1",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
          bracket: "yes" as never,
          showNumber: "fraction" as never,
        },
      }).join(" ")
    ).toMatch(/Invalid tuplet bracket flag.*Invalid tuplet showNumber/);
  });

  it("validates voice tuplet groupId contiguity, ratio consistency, and builds TupletGroupSpec via groupLayerItems", () => {
    const tNote = (id: string, groupId: string, actualNotes = 3, normalNotes = 2, writtenDen = 8) => ({
      eventId: id,
      kind: "note" as const,
      duration: { num: normalNotes, den: actualNotes * writtenDen },
      pitch: { step: "C" as const, alter: 0 as const, octave: 5 },
      tuplet: {
        groupId,
        actualNotes,
        normalNotes,
        writtenDuration: { num: 1, den: writtenDen },
      },
    });
    const plain = (id: string) => ({
      eventId: id,
      kind: "note" as const,
      duration: { num: 1, den: 4 },
      pitch: { step: "D" as const, alter: 0 as const, octave: 5 },
    });

    const nonContigReasons: string[] = [];
    GraceTupletSpec.validateVoiceTupletGroups("v1", [tNote("e1", "g1"), plain("p1"), tNote("e2", "g1")], nonContigReasons);
    expect(nonContigReasons.join(" ")).toContain("Non-contiguous tuplet groupId g1");

    const mismatchReasons: string[] = [];
    GraceTupletSpec.validateVoiceTupletGroups(
      "v1",
      [tNote("e1", "g1", 3, 2, 8), tNote("e2", "g1", 5, 4, 8)],
      mismatchReasons
    );
    expect(mismatchReasons.join(" ")).toContain("mismatched ratio");

    // Continuously beamed 3:2 eighth triplet -> bracket.visible="false"
    const beamed = TupletGroupSpec.fromEvents([tNote("e1", "g1"), tNote("e2", "g1"), tNote("e3", "g1")]);
    expect(beamed.innerItems).toHaveLength(1);
    expect(beamed.innerItems[0]?.kind).toBe("beam");
    expect(beamed.toMeiOpenAttrs()).toBe('num="3" numbase="2" bracket.visible="false" num.visible="true"');

    // Triplet with rest breaks inner beam, keeps single <tuplet>, sets bracket.visible="true"
    const withRest = groupLayerItems([
      { kind: "single", event: tNote("e1", "g2") },
      {
        kind: "single",
        event: {
          eventId: "r1",
          kind: "rest",
          duration: { num: 1, den: 12 },
          tuplet: { groupId: "g2", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
        },
      },
      { kind: "single", event: tNote("e3", "g2") },
    ]);
    expect(withRest).toHaveLength(1);
    expect(withRest[0]?.kind).toBe("tuplet");
    if (withRest[0]?.kind === "tuplet") {
      expect(withRest[0].group.innerItems).toHaveLength(3);
      expect(withRest[0].group.bracketVisible).toBe(true);
    }

    // Quarter-note triplet is never beamed; showNumber="both" / "none"
    const q1 = {
      ...tNote("q1", "gq", 3, 2, 4),
      tuplet: {
        groupId: "gq",
        actualNotes: 3,
        normalNotes: 2,
        writtenDuration: { num: 1, den: 4 },
        showNumber: "both" as const,
      },
    };
    const qGrp = TupletGroupSpec.fromEvents([q1, tNote("q2", "gq", 3, 2, 4), tNote("q3", "gq", 3, 2, 4)]);
    expect(qGrp.innerItems.every((i) => i.kind === "single")).toBe(true);
    expect(qGrp.toMeiOpenAttrs()).toBe(
      'num="3" numbase="2" bracket.visible="true" num.visible="true" num.format="ratio"'
    );

    const hiddenNum = TupletGroupSpec.fromEvents([
      {
        ...tNote("h1", "gh", 3, 2, 8),
        tuplet: {
          groupId: "gh",
          actualNotes: 3,
          normalNotes: 2,
          writtenDuration: { num: 1, den: 8 },
          bracket: true,
          showNumber: "none",
        },
      },
    ]);
    expect(hiddenNum.toMeiOpenAttrs()).toBe('num="3" numbase="2" bracket.visible="true" num.visible="false"');

    // Legacy non-dyadic event still requests legacy wrapper
    expect(GraceTupletSpec.fromEvent(plain("p1")).shouldWrapLegacyTuplet()).toBe(true);
    expect(GraceTupletSpec.fromEvent(tNote("e1", "g1")).shouldWrapLegacyTuplet()).toBe(false);
  });
});

describe("RepeatVoltaSpec, VoltaEndingSpec & groupSectionRuns", () => {
  it("validates barline placement, repeatTimes bounds/coupling, and volta payloads (F-09N1, M-19)", () => {
    const check = (meta: Parameters<typeof RepeatVoltaSpec.validateMeasure>[0]) => {
      const reasons: string[] = [];
      RepeatVoltaSpec.validateMeasure(meta, 0, reasons);
      return reasons;
    };

    const base = { measureId: "m1", index: 0 };

    // Valid omitted, empty strings, and canonical placements
    expect(check(base)).toEqual([]);
    expect(check({ ...base, barlineLeft: "" as never, barlineRight: "" as never, repeatTimes: 0 })).toEqual([]);
    expect(check({ ...base, barlineLeft: "repeat-start", barlineRight: "repeat-end", repeatTimes: 2 })).toEqual([]);
    expect(check({ ...base, barlineLeft: "double", barlineRight: "repeat-both", repeatTimes: 16 })).toEqual([]);
    expect(check({ ...base, barlineRight: "double" })).toEqual([]);
    expect(check({ ...base, barlineRight: "final" })).toEqual([]);

    // Invalid barlineLeft placements
    for (const bad of ["final", "repeat-end", "repeat-both", "heavy-heavy", "toString"]) {
      expect(check({ ...base, barlineLeft: bad as never }).join(" ")).toContain("barlineLeft");
    }

    // Invalid barlineRight placements
    for (const bad of ["repeat-start", "unknown", "constructor"]) {
      expect(check({ ...base, barlineRight: bad as never }).join(" ")).toContain("barlineRight");
    }

    // Invalid repeatTimes bounds and coupling
    for (const bad of [1, 17, -1, 2.5, "3" as never]) {
      expect(
        check({ ...base, barlineRight: "repeat-end", repeatTimes: bad as number }).join(" ")
      ).toContain("repeatTimes");
    }
    for (const nonRepeat of [undefined, "", "double", "final"]) {
      expect(
        check({ ...base, barlineRight: nonRepeat as never, repeatTimes: 3 }).join(" ")
      ).toContain("repeatTimes");
    }

    // Invalid volta payloads
    expect(check({ ...base, volta: null as never }).join(" ")).toContain("volta");
    expect(check({ ...base, volta: { groupId: "  ", numbers: [1] } }).join(" ")).toContain("groupId");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [] } }).join(" ")).toContain("numbers");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [0] } }).join(" ")).toContain("numbers");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [17] } }).join(" ")).toContain("numbers");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [2, 1] } }).join(" ")).toContain("numbers");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [1, 1] } }).join(" ")).toContain("numbers");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [1], text: 123 as never } }).join(" ")).toContain("text");
    expect(check({ ...base, volta: { groupId: "v1", numbers: [1], openRight: "true" as never } }).join(" ")).toContain(
      "openRight"
    );

    // Instance accessors
    const specRepeat = RepeatVoltaSpec.fromMeasureMeta({
      ...base,
      barlineLeft: "repeat-start",
      barlineRight: "repeat-end",
      repeatTimes: 3,
      volta: { groupId: "v1", numbers: [1] },
    });
    expect(specRepeat.leftBarlineStyle()).toBe("repeat-start");
    expect(specRepeat.rightBarlineStyle()).toBe("repeat-end");
    expect(specRepeat.hasRepeat()).toBe(true);
    expect(specRepeat.repeatCount()).toBe(3);
    expect(specRepeat.voltaGroupId()).toBe("v1");

    const specDefaultTimes = RepeatVoltaSpec.fromMeasureMeta({ ...base, barlineRight: "repeat-both" });
    expect(specDefaultTimes.repeatCount()).toBe(2);
    expect(specDefaultTimes.hasRepeat()).toBe(true);

    const specPlain = RepeatVoltaSpec.fromMeasureMeta({ ...base, barlineLeft: "double", barlineRight: "final" });
    expect(specPlain.hasRepeat()).toBe(false);
    expect(specPlain.repeatCount()).toBeNull();
    expect(specPlain.voltaGroupId()).toBeNull();
  });

  it("enforces volta groupId contiguity and metadata equality across MeasureMap (F-09N1, F-09N3, M-20)", () => {
    const checkMap = (map: Parameters<typeof RepeatVoltaSpec.validateMeasureMap>[0]) => {
      const reasons: string[] = [];
      RepeatVoltaSpec.validateMeasureMap(map, reasons);
      return reasons;
    };

    const m = (index: number, volta?: ScoreDTO["measureMap"][number]["volta"]) => ({
      measureId: `m${index + 1}`,
      index,
      ...(volta ? { volta } : {}),
    });

    // Valid 4-bar contiguous volta + open 2nd ending
    const validMap = [
      m(0, { groupId: "vol_1", numbers: [1], openRight: false }),
      m(1, { groupId: "vol_1", numbers: [1], openRight: false }),
      m(2, { groupId: "vol_1", numbers: [1], openRight: false }),
      m(3, { groupId: "vol_1", numbers: [1], openRight: false }),
      m(4, { groupId: "vol_2", numbers: [2], openRight: true }),
    ];
    expect(checkMap(validMap)).toEqual([]);

    // Non-contiguous groupId reuse
    const nonContig = [
      m(0, { groupId: "vol_a", numbers: [1] }),
      m(1),
      m(2, { groupId: "vol_a", numbers: [1] }),
    ];
    expect(checkMap(nonContig).join(" ")).toContain("Non-contiguous volta groupId vol_a");

    // Mismatched numbers, text, openRight within same groupId
    expect(
      checkMap([
        m(0, { groupId: "vol_a", numbers: [1] }),
        m(1, { groupId: "vol_a", numbers: [2] }),
      ]).join(" ")
    ).toContain("numbers");
    expect(
      checkMap([
        m(0, { groupId: "vol_a", numbers: [1], text: "1." }),
        m(1, { groupId: "vol_a", numbers: [1], text: "1st" }),
      ]).join(" ")
    ).toContain("text");
    expect(
      checkMap([
        m(0, { groupId: "vol_a", numbers: [1], openRight: false }),
        m(1, { groupId: "vol_a", numbers: [1], openRight: true }),
      ]).join(" ")
    ).toContain("openRight");

    // groupSectionRuns collapses 4-bar volta into strictly 1 ending run (F-09N3, M-20)
    const runs = groupSectionRuns([m(0), ...validMap.map((x, i) => ({ ...x, index: i + 1 })), m(6)]);
    expect(runs).toHaveLength(4);
    expect(runs[0]).toEqual({ kind: "measure", index: 0 });
    expect(runs[1]?.kind).toBe("ending");
    if (runs[1]?.kind === "ending") {
      expect(runs[1].indices).toEqual([1, 2, 3, 4]);
      expect(runs[1].spec.displayLabel()).toBe("1.");
      expect(runs[1].spec.leftHookSym()).toBe("angledown");
      expect(runs[1].spec.rightHookSym()).toBe("angledown");
    }
    expect(runs[2]?.kind).toBe("ending");
    if (runs[2]?.kind === "ending") {
      expect(runs[2].indices).toEqual([5]);
      expect(runs[2].spec.rightHookSym()).toBe("none");
    }
    expect(runs[3]).toEqual({ kind: "measure", index: 6 });
  });

  it("formats VoltaEndingSpec labels, hook symbols, and escaped MEI attributes", () => {
    const esc = (s: string) =>
      s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

    const multi = VoltaEndingSpec.fromVoltaMeta({ groupId: "v1", numbers: [1, 2] });
    expect(multi.displayLabel()).toBe("1., 2.");
    expect(multi.toMeiAttrs(esc)).toBe('n="1., 2." lendsym="angledown" rendsym="angledown"');

    const custom = VoltaEndingSpec.fromVoltaMeta({
      groupId: "v2",
      numbers: [1, 2],
      text: '  1st & "2nd"  ',
      openRight: true,
    });
    expect(custom.displayLabel()).toBe('1st & "2nd"');
    expect(custom.toMeiAttrs(esc)).toBe('n="1st &amp; &quot;2nd&quot;" lendsym="angledown" rendsym="none"');

    const blankText = VoltaEndingSpec.fromVoltaMeta({ groupId: "v3", numbers: [3], text: "   " });
    expect(blankText.displayLabel()).toBe("3.");
    expect(Object.isFrozen(blankText.numbers)).toBe(true);
  });
});

describe("TranspositionSpec & PartRole taxonomy (EMP2 / FIX-AC8-01..02)", () => {
  it("validates all 12 canonical PartRoles and rejects unknown roles", () => {
    const roles = [
      "soprano",
      "alto",
      "tenor",
      "bass",
      "piano",
      "melody",
      "violin",
      "viola",
      "cello",
      "clarinet",
      "horn",
      "organ",
    ];
    for (const r of roles) expect(isValidPartRole(r)).toBe(true);
    expect(isValidPartRole("theremin")).toBe(false);
    expect(isValidPartRole(null)).toBe(false);
    expect(isValidPartRole(123)).toBe(false);
  });

  it("matches exact Go-core integer lattice across all 6 canonical presets, chromatic-only fallback, and wrap-around", () => {
    const eb = KeySignatureSpec.fromDTO({ fifths: -3, mode: "major" });

    const cases = [
      { dto: undefined, semi: 0, diat: 0, fifths: 0, written: -3, attr: "" },
      { dto: { diatonic: -1, chromatic: -2, octaveChange: 0 }, semi: -2, diat: -1, fifths: -2, written: -1, attr: ' trans.diat="-1" trans.semi="-2"' },
      { dto: { diatonic: -4, chromatic: -7, octaveChange: 0 }, semi: -7, diat: -4, fifths: -1, written: -2, attr: ' trans.diat="-4" trans.semi="-7"' },
      { dto: { diatonic: -5, chromatic: -9, octaveChange: 0 }, semi: -9, diat: -5, fifths: -3, written: 0, attr: ' trans.diat="-5" trans.semi="-9"' },
      { dto: { diatonic: -2, chromatic: -3, octaveChange: 0 }, semi: -3, diat: -2, fifths: 3, written: -6, attr: ' trans.diat="-2" trans.semi="-3"' },
      { dto: { diatonic: 0, chromatic: 0, octaveChange: -1 }, semi: -12, diat: -7, fifths: 0, written: -3, attr: ' trans.diat="-7" trans.semi="-12"' },
    ];

    for (const c of cases) {
      const spec = TranspositionSpec.fromDTO(c.dto);
      expect(spec.transSemi()).toBe(c.semi);
      expect(spec.transDiat()).toBe(c.diat);
      expect(spec.fifthsDelta()).toBe(c.fifths);
      expect(spec.writtenDeltaFifths()).toBe(-c.fifths);
      expect(spec.resolveWrittenKey(eb).fifths).toBe(c.written);
      expect(spec.toMeiTransAttrs()).toBe(c.attr);
      expect(spec.isConcert()).toBe(c.dto === undefined);
    }

    // Chromatic-only fallback (diatonic === 0, chromatic === -2 -> mod12=10 -> -2)
    const chromBb = TranspositionSpec.fromDTO({ chromatic: -2 });
    expect(chromBb.fifthsDelta()).toBe(-2);
    expect(chromBb.resolveWrittenKey(eb).fifths).toBe(-1);

    // Wrap-around into [-7..+7]: F# (+6) with Bb (-2 delta) -> +8 -> -4 (Ab)
    const fSharp = KeySignatureSpec.fromDTO({ fifths: 6, mode: "major" });
    expect(chromBb.resolveWrittenKey(fSharp).fifths).toBe(-4);
    expect(chromBb.resolveWrittenKey(fSharp).mode).toBe("major");
  });

  it("rejects non-nil zero, non-object, non-integer, out-of-bounds, and invalid fifths tolerance", () => {
    const check = (raw: unknown) => {
      const reasons: string[] = [];
      TranspositionSpec.validate(raw, "p_test", reasons);
      return reasons;
    };

    expect(check(undefined)).toEqual([]);
    expect(check({ diatonic: -1, chromatic: -2 })).toEqual([]);
    expect(check(null).join(" ")).toContain("object");
    expect(check([]).join(" ")).toContain("object");
    expect(check({ diatonic: 0, chromatic: 0, octaveChange: 0 }).join(" ")).toContain("zero");
    expect(check({ diatonic: 1.5, chromatic: 2 }).join(" ")).toContain("integers");
    expect(check({ diatonic: 15, chromatic: 25 }).join(" ")).toContain("diatonic");
    expect(check({ diatonic: 0, chromatic: 3 })).toEqual([]);
    expect(check({ diatonic: 0, chromatic: 25 }).join(" ")).toContain("chromatic");
    expect(check({ diatonic: 0, chromatic: 0, octaveChange: 3 }).join(" ")).toContain("octaveChange");
    expect(check({ diatonic: -14, chromatic: -24, octaveChange: -2 }).join(" ")).toContain("semitones");
    expect(check({ diatonic: 1, chromatic: 10 }).join(" ")).toContain("tolerance");
    expect(() => TranspositionSpec.fromDTO({ diatonic: 0, chromatic: 0, octaveChange: 0 })).toThrowError(
      EngraverError
    );
  });
});
