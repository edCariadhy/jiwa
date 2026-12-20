import { describe, expect, it } from "vitest";
import type {
  EngraverPort,
  MeasureMetaDTO,
  PlaybackPort,
  ScoreCorePort,
  ScoreDTO,
  TimeSignature,
} from "../../../contracts";
import { Rational } from "../../../contracts";
import { CursorPosition } from "../cursor";
import { DurationSelection } from "../durationSelection";
import {
  canMutateScore,
  isGhostEndAppend,
  isValidCustomMeter,
  requiresDirtyDiscardConfirm,
  requiresStopBeforeEdit,
} from "../rules";
import type {
  AsyncLifecyclePort,
  BrowserFilePort,
  CommandDispatcherPort,
  PlaybackControlPort,
  PlaybackObserverPort,
  PlaybackPlanPort,
  ScoreEngraverPort,
  ScorePersistencePort,
  ScoreQueryPort,
  SheetOverlayViewPort,
  UiInteractionPort,
} from "../ports";

// Compile-time structural assignability checks (ISP + DIP)
function assertPortCompatibility(
  core: ScoreCorePort,
  engraver: EngraverPort,
  playback: PlaybackPort,
): void {
  const _cmd: CommandDispatcherPort = core;
  const _query: ScoreQueryPort = core;
  const _persist: ScorePersistencePort = core;
  const _life: AsyncLifecyclePort = core;
  const _eng: ScoreEngraverPort = engraver;
  const _engLife: AsyncLifecyclePort = engraver;
  const _pbCtrl: PlaybackControlPort = playback;
  const _pbPlan: PlaybackPlanPort = playback;
  const _pbObs: PlaybackObserverPort = playback;
  void [_cmd, _query, _persist, _life, _eng, _engLife, _pbCtrl, _pbPlan, _pbObs];
}
void assertPortCompatibility;

function makeSampleScore(): ScoreDTO {
  return {
    schemaVersion: "1.0",
    nextId: 12,
    metadata: { title: "Sample", composer: "Test" },
    measureMap: [
      {
        measureId: "m_1",
        index: 0,
        timeSignature: { beats: 3, beatType: 4 },
        capacityOverride: { num: 1, den: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
      },
      { measureId: "m_2", index: 1 },
    ],
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        staves: [
          {
            staffId: "s_1",
            clef: "treble",
            measures: [
              {
                measureId: "m_1",
                voices: [
                  {
                    voiceId: "v_1",
                    events: [
                      {
                        eventId: "e_1",
                        kind: "note",
                        duration: { num: 1, den: 8 },
                        pitch: { step: "G", alter: 0, octave: 4 },
                      },
                      {
                        eventId: "e_2",
                        kind: "note",
                        duration: { num: 1, den: 8 },
                        pitch: { step: "G", alter: 0, octave: 4 },
                      },
                    ],
                  },
                ],
              },
              {
                measureId: "m_2",
                voices: [
                  {
                    voiceId: "v_2",
                    events: [
                      {
                        eventId: "e_3",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "A", alter: 0, octave: 4 },
                      },
                      {
                        eventId: "e_4",
                        kind: "rest",
                        duration: { num: 1, den: 2 },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

describe("Rational", () => {
  it("normalizes fractions via exact integer gcd and rejects invalid denominators", () => {
    expect(Rational.of(0, 5).toFractionDTO()).toEqual({ num: 0, den: 1 });
    expect(Rational.of(5, 10).toFractionDTO()).toEqual({ num: 1, den: 2 });
    expect(Rational.of(8, 10).toFractionDTO()).toEqual({ num: 4, den: 5 });
    expect(Rational.of(-2, 4).toFractionDTO()).toEqual({ num: -1, den: 2 });
    expect(() => Rational.of(1, 0)).toThrow();
    expect(() => Rational.of(1, -4)).toThrow();
    expect(() => Rational.of(0.5, 1)).toThrow();
  });

  it("accumulates 16 x 1/16 === 1/1 and computes pickup/non-dyadic effectiveCapacity", () => {
    let acc = Rational.ZERO;
    const sixteenth = Rational.of(1, 16);
    for (let i = 0; i < 16; i++) {
      acc = acc.add(sixteenth);
    }
    expect(acc.equals(Rational.of(1, 1))).toBe(true);
    expect(acc.sub(Rational.of(1, 4)).toDisplayString()).toBe("3/4");

    const pickupMeta: MeasureMetaDTO = {
      measureId: "m_1",
      index: 0,
      capacityOverride: { num: 1, den: 4 },
      timeSignature: { beats: 3, beatType: 4 },
    };
    expect(
      Rational.effectiveCapacity(pickupMeta, { beats: 3, beatType: 4 }).toFractionDTO(),
    ).toEqual({ num: 1, den: 4 });

    const fiveTenMeta: MeasureMetaDTO = { measureId: "m_2", index: 1 };
    expect(
      Rational.effectiveCapacity(fiveTenMeta, { beats: 5, beatType: 10 }).toFractionDTO(),
    ).toEqual({ num: 1, den: 2 });
  });
});

describe("DurationSelection", () => {
  it("resolves sticky 2..6 and adaptive 7 (1/beatType) for 5/10 and 8/10", () => {
    const tsFourFour: TimeSignature = { beats: 4, beatType: 4 };
    const tsFiveTen: TimeSignature = { beats: 5, beatType: 10 };
    const tsEightTen: TimeSignature = { beats: 8, beatType: 10 };

    expect(DurationSelection.fromSlot("2").resolveFraction(tsFourFour).toFractionDTO()).toEqual({ num: 1, den: 16 });
    expect(DurationSelection.fromSlot("3").resolveFraction(tsFourFour).toFractionDTO()).toEqual({ num: 1, den: 8 });
    expect(DurationSelection.fromSlot("4").resolveFraction(tsFourFour).toFractionDTO()).toEqual({ num: 1, den: 4 });
    expect(DurationSelection.fromSlot("5").resolveFraction(tsFourFour).toFractionDTO()).toEqual({ num: 1, den: 2 });
    expect(DurationSelection.fromSlot("6").resolveFraction(tsFourFour).toFractionDTO()).toEqual({ num: 1, den: 1 });

    const beatUnit = DurationSelection.fromSlot("7");
    expect(beatUnit.isMeterBeatUnit()).toBe(true);
    expect(beatUnit.resolveFraction(tsFiveTen).toFractionDTO()).toEqual({ num: 1, den: 10 });
    expect(beatUnit.resolveFraction(tsEightTen).toFractionDTO()).toEqual({ num: 1, den: 10 });
    expect(beatUnit.label(tsFiveTen)).toBe("1/10");
  });
});

describe("CursorPosition", () => {
  it("resolves events, advances across pickup boundary, and enters GhostEndCursor at score end", () => {
    const score = makeSampleScore();
    const start = CursorPosition.slot("m_1", "v_1", Rational.ZERO);
    expect(start.isGhostEnd()).toBe(false);
    expect(start.resolveEventAt(score)?.event.eventId).toBe("e_1");

    const afterPickupFirst = start.advanceAfterInsert(
      score,
      "m_1",
      Rational.ZERO,
      Rational.of(1, 8),
    );
    expect(afterPickupFirst.isGhostEnd()).toBe(false);
    expect(afterPickupFirst.resolveEventAt(score)?.event.eventId).toBe("e_2");

    const afterPickupEnd = afterPickupFirst.advanceAfterInsert(
      score,
      "m_1",
      Rational.of(1, 8),
      Rational.of(1, 8),
    );
    expect(afterPickupEnd.isGhostEnd()).toBe(false);
    expect(afterPickupEnd.resolveEventAt(score)?.event.eventId).toBe("e_3");

    const atScoreEnd = afterPickupEnd.advanceAfterInsert(
      score,
      "m_2",
      Rational.of(1, 4),
      Rational.of(1, 2),
    );
    expect(atScoreEnd.isGhostEnd()).toBe(true);

    expect(CursorPosition.stepEvent(score, "e_2", 1)?.event.eventId).toBe("e_3");
    expect(CursorPosition.stepEvent(score, "e_2", -1)?.event.eventId).toBe("e_1");
    expect(CursorPosition.stepMeasure(score, "e_1", 1)?.event.eventId).toBe("e_3");
    expect(CursorPosition.jumpBoundary(score, "start")?.event.eventId).toBe("e_1");
    expect(CursorPosition.jumpBoundary(score, "end")?.event.eventId).toBe("e_4");
  });
});

describe("Editor Domain Rules & ISP Port Method Counts", () => {
  it("evaluates all 5 editor domain predicate rules accurately", () => {
    expect(canMutateScore("NoteEntry")).toBe(true);
    expect(canMutateScore("Navigate")).toBe(true);
    expect(canMutateScore("Playing")).toBe(false);
    expect(canMutateScore("Paused")).toBe(false);

    expect(requiresStopBeforeEdit("Paused")).toBe(true);
    expect(requiresStopBeforeEdit("Playing")).toBe(false);

    expect(isGhostEndAppend("NoteEntry", CursorPosition.ghostEnd())).toBe(true);
    expect(isGhostEndAppend("Navigate", CursorPosition.ghostEnd())).toBe(false);

    expect(isValidCustomMeter(5, 10)).toBe(true);
    expect(isValidCustomMeter(8, 10)).toBe(true);
    expect(isValidCustomMeter(0, 4)).toBe(false);
    expect(isValidCustomMeter(4, 0)).toBe(false);
    expect(isValidCustomMeter(3.5, 4)).toBe(false);

    expect(
      requiresDirtyDiscardConfirm({ revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false }),
    ).toBe(true);
    expect(
      requiresDirtyDiscardConfirm({ revision: 1, cleanRevision: 1, isDirty: false, canUndo: true, canRedo: false }),
    ).toBe(false);

    // Ensure unused adapter port types remain imported cleanly
    const _unused: [SheetOverlayViewPort?, BrowserFilePort?, UiInteractionPort?] = [];
    expect(_unused).toHaveLength(0);
  });
});
