import { describe, expect, it } from "vitest";
import { EngraverError } from "../core/errors";
import { Rational } from "../core/rational";
import { MetricContext } from "../core/metricContext";
import { DurationSpec } from "../core/duration";
import { KeySignatureSpec } from "../core/keySignature";
import { RenderConfig } from "../core/renderConfig";

describe("Rational", () => {
  it("normalizes GCD, canonical zero, and rejects invalid denominators or non-integers", () => {
    const r = Rational.of(2, 4);
    expect(r.num).toBe(1);
    expect(r.den).toBe(2);

    const zero = Rational.of(0, 7);
    expect(zero.num).toBe(0);
    expect(zero.den).toBe(1);
    expect(zero.equals(Rational.ZERO)).toBe(true);

    expect(() => Rational.of(1, 0)).toThrowError(EngraverError);
    expect(() => Rational.of(1, -4)).toThrowError(EngraverError);
    expect(() => Rational.of(1.5, 4)).toThrowError(EngraverError);
    expect(() => Rational.of(1, NaN)).toThrowError(EngraverError);
    try {
      Rational.of(1, 0);
    } catch (err) {
      expect(err).toBeInstanceOf(EngraverError);
      expect((err as EngraverError).code).toBe("ErrInvalidScoreInput");
    }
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

  it("enforces strict EI-2 <mRest> predicate across 4/4, 2/4, 5/10, 8/10, 3/4, and pickup bars", () => {
    const ctx44 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 4, beatType: 4 }, false);
    expect(ctx44.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 1 } }])).toBe(true);

    const ctx24 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 2, beatType: 4 }, false);
    expect(ctx24.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } }])).toBe(true);

    const ctx510 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 5, beatType: 10 }, false);
    expect(ctx510.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 2 } }])).toBe(true);

    const ctx810 = new MetricContext({ measureId: "m_1", index: 0 }, { beats: 8, beatType: 10 }, false);
    expect(ctx810.isWholeBarMRest([{ eventId: "e_1", kind: "rest", duration: { num: 4, den: 5 } }])).toBe(true);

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
  });
});

describe("DurationSpec", () => {
  it("emits plain dyadic @dur for 1/1..1/32", () => {
    for (const den of [1, 2, 4, 8, 16, 32] as const) {
      const spec = DurationSpec.fromRational(Rational.of(1, den));
      expect(spec.dur).toBe(String(den));
      expect(spec.isTuplet()).toBe(false);
      expect(spec.wrapXml(`<note xml:id="e_1" dur="${spec.dur}"/>`)).toBe(`<note xml:id="e_1" dur="${den}"/>`);
    }
  });

  it("emits exact rational non-dyadic tuplet ratios per EI-3", () => {
    const tenth = DurationSpec.fromRational(Rational.of(1, 10));
    expect(tenth.dur).toBe("8");
    expect(tenth.isTuplet()).toBe(true);
    expect(tenth.tuplet).toEqual({ num: 5, numbase: 4 });
    expect(tenth.wrapXml(`<note xml:id="e_1" dur="8"/>`)).toBe(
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

describe("RenderConfig", () => {
  it("validates options, computes Verovio dimensions, and supports value equality", () => {
    const cfg = RenderConfig.fromOptions({ pageWidthPx: 920 });
    expect(cfg.scale).toBe(40);
    expect(cfg.toVerovioOptions()).toEqual({
      scale: 40,
      pageWidth: 2300,
      pageHeight: 3000,
      adjustPageHeight: true,
      svgViewBox: true,
      mmOutput: false,
      breaks: "auto",
      header: "none",
      footer: "none",
      pageMarginTop: 40,
      pageMarginBottom: 40,
      pageMarginLeft: 40,
      pageMarginRight: 40,
      svgHtml5: false,
      svgBoundingBoxes: false,
    });

    const same = RenderConfig.fromOptions({ pageWidthPx: 920, scale: 40 });
    const diff = RenderConfig.fromOptions({ pageWidthPx: 1000, scale: 40 });
    expect(cfg.equals(same)).toBe(true);
    expect(cfg.equals(diff)).toBe(false);
    expect(cfg.equals(null)).toBe(false);

    expect(() => RenderConfig.fromOptions({ pageWidthPx: 0 })).toThrowError(EngraverError);
    expect(() => RenderConfig.fromOptions({ pageWidthPx: 920, scale: 10 })).toThrowError(EngraverError);
    expect(() => RenderConfig.fromOptions({ pageWidthPx: 920, scale: 120 })).toThrowError(EngraverError);
  });
});
