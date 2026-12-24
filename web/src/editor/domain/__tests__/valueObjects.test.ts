import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  EngraverPort,
  PlaybackPort,
  ScoreCorePort,
  ScoreDTO,
} from "../../../contracts";
import { Rational } from "../../../contracts";
import { ChordStackSession } from "../chordStack";
import { CursorPosition } from "../cursor";
import { DurationSelection } from "../durationSelection";
import type {
  CommandDispatcherPort,
  PlaybackControlPort,
  PlaybackPlanPort,
  PlaybackRehearsePort,
  ScoreEngraverPort,
  ScoreInteropPort,
  ScorePersistencePort,
  ScoreQueryPort,
} from "../ports";
import { CHORAL_ARC_DEFAULTS, RehearsalState } from "../rehearsalState";
import { Selection2D } from "../selection2d";
import { ShadowRhythmPolicy } from "../shadowRhythm";
import {
  CanApplyVoicingTransformSpec,
  CanHotEditWhilePlayingSpec,
  CanMutateInPostureSpec,
  IsArrangeOnlyOverlayVisibleSpec,
  IsGhostEndAppendSpec,
  IsValidCustomMeterSpec,
  RequiresDirtyDiscardConfirmSpec,
  RequiresStopBeforeEditSpec,
} from "../specifications";

function makeSatbScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Abide With Me", composer: "W. H. Monk" },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: -3, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 96 },
      },
      { measureId: "m2", index: 1 },
    ],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [
          {
            staffId: "s_s",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_s1",
                    events: [
                      { eventId: "e_s1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "G", alter: 0, octave: 4 } },
                      { eventId: "e_s2", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "G", alter: 0, octave: 4 } },
                      { eventId: "e_s3", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_s2",
                    events: [
                      { eventId: "e_s4", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 4 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p_a",
        name: "Alto",
        shortName: "A",
        role: "alto",
        staves: [
          {
            staffId: "s_a",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_a1",
                    events: [
                      { eventId: "e_a1", kind: "rest", duration: { num: 1, den: 2 } },
                      { eventId: "e_a2", kind: "rest", duration: { num: 1, den: 4 } },
                      { eventId: "e_a3", kind: "rest", duration: { num: 1, den: 4 } },
                    ],
                  },
                  {
                    voiceId: "v_a1_v2",
                    events: [
                      { eventId: "e_a1_v2", kind: "rest", duration: { num: 1, den: 1 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_a2",
                    events: [
                      { eventId: "e_a4", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "B", alter: -1, octave: 3 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p_t",
        name: "Tenor",
        shortName: "T",
        role: "tenor",
        staves: [
          {
            staffId: "s_t",
            clef: "treble-8vb",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_t1",
                    events: [
                      { eventId: "e_t1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "B", alter: -1, octave: 3 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_t2",
                    events: [
                      { eventId: "e_t2", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 3 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p_b",
        name: "Bass",
        shortName: "B",
        role: "bass",
        staves: [
          {
            staffId: "s_b",
            clef: "bass",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_b1",
                    events: [
                      { eventId: "e_b1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 3 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_b2",
                    events: [
                      { eventId: "e_b2", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 3 } },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
    spans: [
      {
        spanId: "t_1",
        kind: "tie",
        staffId: "s_b",
        voiceSlot: 0,
        startEventId: "e_b1",
        endEventId: "e_b2",
      },
    ],
  };
}

describe("editor-ui pure multistaff value objects & specifications", () => {
  it("supports multistaff CursorPosition navigation, voice toggle, tied continuations, and cross-barline advance", () => {
    const score = makeSatbScore();
    const start = CursorPosition.startOfScore(score);
    expect(start.staffId).toBe("s_s");
    expect(start.measureId).toBe("m1");

    const downToAlto = CursorPosition.stepStaff(score, "s_s", 0, Rational.of(1, 2), 1);
    expect(downToAlto?.staffId).toBe("s_a");
    expect(downToAlto?.event.eventId).toBe("e_a2");

    const altoCursor = CursorPosition.slot("p_a", "s_a", 0, "v_a1", "m1", Rational.ZERO);
    const v2 = altoCursor.toggleVoiceSlot(score);
    expect(v2.voiceSlot).toBe(1);
    expect(v2.voiceId).toBe("v_a1_v2");

    const tied = CursorPosition.findTiedContinuationIds(score);
    expect(tied.has("e_b2")).toBe(true);
    expect(tied.has("e_b1")).toBe(false);

    // Cross-barline advance: 3/4 offset + 1/2 duration in 4/4 -> m2 at 1/4
    const cross = start.advanceAfterInsert(score, "m1", Rational.of(3, 4), Rational.of(1, 2));
    expect(cross.kind).toBe("slot");
    expect(cross.measureId).toBe("m2");
    expect(cross.offset?.equals(Rational.of(1, 4))).toBe(true);

    // Past end of score -> ghost-end
    const ghost = start.advanceAfterInsert(score, "m2", Rational.ZERO, Rational.ONE);
    expect(ghost.isGhostEnd()).toBe(true);
  });

  it("enforces Selection2D contiguous rectangle normalization, vocal slice filtering, and BatchCommand builders", () => {
    const score = makeSatbScore();
    const single = Selection2D.single(score, "e_s1");
    expect(single?.resolveEventIds(score)).toEqual(["e_s1"]);

    const extended = single!.extendHorizontal(score, 1).extendVertical(score, 1);
    expect(extended.kind).toBe("region-block");
    expect(extended.resolveEventIds(score)).toEqual(["e_s1", "e_s2", "e_a1", "e_a2"]);

    const vSliceM2 = Selection2D.verticalSlice(score, "m2", Rational.ZERO);
    const vocalInfo = vSliceM2!.resolveVocalSliceInfo(score);
    // Bass e_b2 is a tied continuation, so only S, A, T (3 pitched vocal parts) remain
    expect(vocalInfo?.pitchedVocalCount).toBe(3);
    expect(vocalInfo?.eventIds).toEqual(["e_s4", "e_a4", "e_t2"]);

    const transposeBatch = vSliceM2!.buildTransposeBatch(score, { diatonicSteps: 1 });
    expect(transposeBatch.type).toBe("BatchCommand");
    if (transposeBatch.type === "BatchCommand") {
      expect(transposeBatch.commands.length).toBe(4);
    }
  });

  it("computes DurationSelection 1/32, dotted 3/8 & 3/4, and adaptive 1/10", () => {
    const d1 = DurationSelection.fromSlot("1");
    expect(d1.resolveFraction({ beats: 4, beatType: 4 }).equals(Rational.of(1, 32))).toBe(true);

    const dottedQuarter = DurationSelection.fromSlot("4", true);
    expect(dottedQuarter.resolveFraction({ beats: 4, beatType: 4 }).equals(Rational.of(3, 8))).toBe(true);

    const dottedHalf = DurationSelection.fromSlot("5", true);
    expect(dottedHalf.resolveFraction({ beats: 4, beatType: 4 }).equals(Rational.of(3, 4))).toBe(true);

    const beat7 = DurationSelection.fromSlot("7");
    expect(beat7.resolveFraction({ beats: 5, beatType: 10 }).equals(Rational.of(1, 10))).toBe(true);
  });

  it("resolves ShadowRhythmPolicy adoption, manual override, and auto-resume at next Soprano onset", () => {
    const score = makeSatbScore();
    const altoBeat1 = CursorPosition.slot("p_a", "s_a", 0, "v_a1", "m1", Rational.ZERO);

    const stems = ShadowRhythmPolicy.projectBarStems(score, altoBeat1, null);
    expect(stems.map((s) => s.opacity)).toEqual([0.55, 0.30, 0.30]);

    const res1 = ShadowRhythmPolicy.resolveEntryDuration(
      score,
      "arrange",
      "NoteEntry",
      altoBeat1,
      DurationSelection.DEFAULT,
      { beats: 4, beatType: 4 },
      null,
    );
    expect(res1.adopted).toBe(true);
    expect(res1.duration.equals(Rational.of(1, 2))).toBe(true);

    // Manual override on beat 3 (offset 1/2)
    const altoBeat3 = CursorPosition.slot("p_a", "s_a", 0, "v_a1", "m1", Rational.of(1, 2));
    const eighth = DurationSelection.fromSlot("3");
    const resOverride = ShadowRhythmPolicy.resolveEntryDuration(
      score,
      "arrange",
      "NoteEntry",
      altoBeat3,
      eighth,
      { beats: 4, beatType: 4 },
      Rational.of(1, 2),
    );
    expect(resOverride.adopted).toBe(false);
    expect(resOverride.duration.equals(Rational.of(1, 8))).toBe(true);

    // Auto-resume at Beat 4 (offset 3/4) where Soprano has a quarter note
    const altoBeat4 = CursorPosition.slot("p_a", "s_a", 0, "v_a1", "m1", Rational.of(3, 4));
    const resResume = ShadowRhythmPolicy.resolveEntryDuration(
      score,
      "arrange",
      "NoteEntry",
      altoBeat4,
      eighth,
      { beats: 4, beatType: 4 },
      Rational.of(1, 2),
    );
    expect(resResume.adopted).toBe(true);
    expect(resResume.clearOverride).toBe(true);
    expect(resResume.duration.equals(Rational.of(1, 4))).toBe(true);
  });

  it("advances ChordStackSession S->A->T->B and accumulates MIDI pitches", () => {
    const score = makeSatbScore();
    let stack = ChordStackSession.startAt(score, "m1", Rational.ZERO)!;
    expect(stack.activeStaffId()).toBe("s_s");

    const r1 = stack.advanceWithPitch(67);
    expect(r1.completedColumn).toBe(false);
    expect(r1.pitches).toEqual([67]);
    stack = r1.next;

    const r2 = stack.advanceWithPitch(63);
    stack = r2.next;
    const r3 = stack.advanceWithPitch(58);
    stack = r3.next;
    const r4 = stack.advanceWithPitch(51);
    expect(r4.completedColumn).toBe(true);
    expect(r4.pitches).toEqual([67, 63, 58, 51]);
  });

  it("manages RehearsalState Spotlight/HardSolo/MissingOne visibility, Choral Arc, and URL link hydration", () => {
    const score = makeSatbScore();
    const staffN = new Map([
      ["s_s", 1],
      ["s_a", 2],
      ["s_t", 3],
      ["s_b", 4],
    ]);

    const def = RehearsalState.createDefault(score);
    expect(def.stagePositions.get("p_s")).toEqual(CHORAL_ARC_DEFAULTS.soprano);
    expect(def.resolveSpotlightStaffN(score, staffN)).toBeNull();

    const spotA = def.withSpotlight("p_a");
    expect(spotA.resolveSpotlightStaffN(score, staffN)).toBe(2);

    const missingA = def.withToggleMissingOne("p_a");
    // Missing-One keeps muted part 100% visible
    expect(missingA.resolveSpotlightStaffN(score, staffN)).toBeNull();

    const hydratedFullName = RehearsalState.fromRehearsalLinkParams(score, {
      mode: "rehearse",
      focus: "alto" as unknown as "a",
      loop: { startBar: 1, endBar: 2 },
      rate: 0.8,
    });
    expect(hydratedFullName.mixState.focusedPartId).toBe("p_a");
    expect(hydratedFullName.loopBracket).toEqual({ startMeasureIndex: 0, endMeasureIndex: 1 });
    expect(hydratedFullName.tempoTrainer.rateBps).toBe(8000);
    expect(hydratedFullName.readOnlyHashLock).toBe(true);
  });

  it("evaluates all Specification<T> predicates and verifies ISP <= 4 methods/interface in ports.ts", () => {
    const score = makeSatbScore();
    expect(new CanMutateInPostureSpec().isSatisfiedBy({ posture: "arrange", readOnlyHashLock: false })).toBe(true);
    expect(new CanMutateInPostureSpec().isSatisfiedBy({ posture: "rehearse", readOnlyHashLock: false })).toBe(false);
    expect(new CanHotEditWhilePlayingSpec().isSatisfiedBy({ posture: "arrange", transport: "Playing" })).toBe(true);
    expect(new RequiresStopBeforeEditSpec().isSatisfiedBy("Paused")).toBe(true);
    expect(
      new IsGhostEndAppendSpec().isSatisfiedBy({
        posture: "arrange",
        arrangeMode: "NoteEntry",
        cursor: CursorPosition.ghostEnd(),
      }),
    ).toBe(true);
    expect(
      new CanApplyVoicingTransformSpec().isSatisfiedBy({
        posture: "arrange",
        selection: Selection2D.verticalSlice(score, "m2", Rational.ZERO),
        score,
      }),
    ).toBe(true);
    expect(new IsArrangeOnlyOverlayVisibleSpec().isSatisfiedBy("rehearse")).toBe(false);
    expect(new IsValidCustomMeterSpec().isSatisfiedBy({ beats: 5, beatType: 10 })).toBe(true);
    expect(
      new RequiresDirtyDiscardConfirmSpec().isSatisfiedBy({
        revision: 2,
        cleanRevision: 1,
        isDirty: true,
        canUndo: true,
        canRedo: false,
      }),
    ).toBe(true);

    // Compile-time structural assignability checks for ISP slices
    const _checkPorts = (
      core: ScoreCorePort,
      engraver: EngraverPort,
      playback: PlaybackPort,
    ) => {
      const _cmd: CommandDispatcherPort = core;
      const _qry: ScoreQueryPort = core;
      const _per: ScorePersistencePort = core;
      const _int: ScoreInteropPort = core;
      const _eng: ScoreEngraverPort = engraver;
      const _pbc: PlaybackControlPort = playback;
      const _pbp: PlaybackPlanPort = playback;
      const _pbr: PlaybackRehearsePort = playback;
      return [_cmd, _qry, _per, _int, _eng, _pbc, _pbp, _pbr];
    };
    expect(typeof _checkPorts).toBe("function");

    // Static ISP method count check on ports.ts
    const portsSrc = readFileSync(resolve(process.cwd(), "src/editor/domain/ports.ts"), "utf8");
    const ifaceBlocks = portsSrc.match(/export interface \w+\s*\{[^}]+\}/g) ?? [];
    expect(ifaceBlocks.length).toBe(15);
    for (const block of ifaceBlocks) {
      const body = block.slice(block.indexOf("{") + 1, block.lastIndexOf("}"));
      const methodLines = body
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => /^[a-zA-Z_]\w*\s*\(/.test(l));
      expect(methodLines.length, `ISP violation in ${block.slice(0, 40)}`).toBeLessThanOrEqual(4);
    }
  });
});
