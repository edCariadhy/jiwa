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
import {
  ImportFileDescriptor,
  ImportFilePolicy,
  ImportFileRejectedError,
  JIWA_JSON_FILE_ACCEPT,
  MAX_MXL_IMPORT_BYTES,
  MAX_TEXT_IMPORT_BYTES,
  MUSICXML_FILE_ACCEPT,
} from "../importFilePolicy";
import type {
  CommandDispatcherPort,
  PlaybackControlPort,
  PlaybackPlanPort,
  PlaybackRehearsePort,
  ScoreEngraverPort,
  ScoreInteropPort,
  ScorePersistencePort,
  ScoreQueryPort,
  RulePackPort,
} from "../ports";
import { CHORAL_ARC_DEFAULTS, RehearsalState } from "../rehearsalState";
import { CanInteractWithLinterRailSpec, RulePackCatalogVO, RulePackPolicy } from "../rulePackPolicy";
import { Selection2D } from "../selection2d";
import { ShadowRhythmPolicy } from "../shadowRhythm";
import {
  CanApplyVoicingTransformSpec,
  CanHotEditWhilePlayingSpec,
  CanMutateInPostureSpec,
  IsArrangeOnlyOverlayVisibleSpec,
  IsGhostEndAppendSpec,
  IsValidCustomMeterSpec,
  IsValidImportFileSpec,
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
      const _rpk: RulePackPort = core;
      return [_cmd, _qry, _per, _int, _eng, _pbc, _pbp, _pbr, _rpk];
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

  it("validates ImportFileDescriptor, ImportFilePolicy, and IsValidImportFileSpec boundaries (FX-8.1)", () => {
    expect(MAX_MXL_IMPORT_BYTES).toBe(16 * 1024 * 1024);
    expect(MAX_TEXT_IMPORT_BYTES).toBe(32 * 1024 * 1024);
    expect(MUSICXML_FILE_ACCEPT).toContain(".mxl");
    expect(MUSICXML_FILE_ACCEPT).toContain(".musicxml");
    expect(MUSICXML_FILE_ACCEPT).toContain(".xml");
    expect(JIWA_JSON_FILE_ACCEPT).toBe(".json,.jiwa.json");

    const spec = new IsValidImportFileSpec();

    // Case-insensitive .MXL classification and 16 MiB exact boundary
    const mxlExact = ImportFileDescriptor.fromMetadata({ name: "MOZART.MXL", size: MAX_MXL_IMPORT_BYTES });
    expect(mxlExact.kind()).toBe("mxl");
    expect(mxlExact.maxBytes()).toBe(MAX_MXL_IMPORT_BYTES);
    expect(mxlExact.isEmpty()).toBe(false);
    expect(mxlExact.exceedsLimit()).toBe(false);
    expect(mxlExact.toRejectionError()).toBeNull();
    expect(spec.isSatisfiedBy({ name: "MOZART.MXL", size: MAX_MXL_IMPORT_BYTES })).toBe(true);

    const mxlOver = ImportFilePolicy.validateMetadata({ name: "big.mxl", size: MAX_MXL_IMPORT_BYTES + 1 });
    expect(mxlOver.ok).toBe(false);
    if (!mxlOver.ok) {
      expect(mxlOver.error.code).toBe("ErrUnsupportedMusicXML");
      expect(mxlOver.error.message).toContain("16 MiB");
    }
    expect(spec.isSatisfiedBy({ name: "big.mxl", size: MAX_MXL_IMPORT_BYTES + 1 })).toBe(false);

    // .musicxml, .xml, .json, and unknown 32 MiB boundaries
    expect(ImportFileDescriptor.fromMetadata({ name: "a.MUSICXML", size: 10 }).kind()).toBe("musicxml");
    expect(ImportFileDescriptor.fromMetadata({ name: "a.xml", size: 10 }).kind()).toBe("musicxml");
    expect(ImportFileDescriptor.fromMetadata({ name: "a.jiwa.json", size: 10 }).kind()).toBe("json");
    expect(ImportFileDescriptor.fromMetadata({ name: "a.bin", size: 10 }).kind()).toBe("unknown");

    expect(spec.isSatisfiedBy({ name: "a.musicxml", size: MAX_TEXT_IMPORT_BYTES })).toBe(true);
    expect(spec.isSatisfiedBy({ name: "a.musicxml", size: MAX_TEXT_IMPORT_BYTES + 1 })).toBe(false);
    expect(spec.isSatisfiedBy({ name: "a.xml", size: MAX_TEXT_IMPORT_BYTES })).toBe(true);
    expect(spec.isSatisfiedBy({ name: "a.xml", size: MAX_TEXT_IMPORT_BYTES + 1 })).toBe(false);
    expect(spec.isSatisfiedBy({ name: "a.jiwa.json", size: MAX_TEXT_IMPORT_BYTES })).toBe(true);
    expect(spec.isSatisfiedBy({ name: "a.jiwa.json", size: MAX_TEXT_IMPORT_BYTES + 1 })).toBe(false);

    // 0 B, negative, NaN, Infinity
    const empty = ImportFilePolicy.validateMetadata({ name: "empty.mxl", size: 0 });
    expect(empty.ok).toBe(false);
    if (!empty.ok) {
      expect(empty.error.code).toBe("ErrUnsupportedMusicXML");
      expect(empty.error.message).toBe("Cannot import empty file.");
    }
    expect(spec.isSatisfiedBy({ name: "neg.mxl", size: -1 })).toBe(false);
    expect(spec.isSatisfiedBy({ name: "nan.mxl", size: Number.NaN })).toBe(false);
    expect(spec.isSatisfiedBy({ name: "inf.mxl", size: Number.POSITIVE_INFINITY })).toBe(false);

    // toDomainError normalization
    const rejected = new ImportFileRejectedError({ code: "ErrUnsupportedMusicXML", message: "Too big" });
    expect(ImportFilePolicy.toDomainError(rejected)).toEqual({ code: "ErrUnsupportedMusicXML", message: "Too big" });
    expect(ImportFilePolicy.toDomainError(new Error("boom"), "ErrInvalidScore")).toEqual({
      code: "ErrInvalidScore",
      message: "boom",
    });
    expect(ImportFilePolicy.toDomainError("weird", "ErrUnsupportedMusicXML")).toEqual({
      code: "ErrUnsupportedMusicXML",
      message: "weird",
    });
  });

  it("F-12B/F-12N1/F-12N2: handles zero-duration grace notes in CursorPosition, Selection2D, and ShadowRhythmPolicy", () => {
    const base = makeSatbScore();
    const graceScore: ScoreDTO = {
      ...base,
      parts: base.parts.map((part) => {
        if (part.role !== "soprano") return part;
        return {
          ...part,
          staves: part.staves.map((staff) => ({
            ...staff,
            measures: staff.measures.map((m) =>
              m.measureId !== "m1"
                ? m
                : {
                    ...m,
                    voices: m.voices.map((v) => ({
                      ...v,
                      events: [
                        {
                          eventId: "e_g1",
                          kind: "note" as const,
                          duration: { num: 0, den: 1 },
                          pitch: { step: "A" as const, alter: 0, octave: 4 },
                          grace: { kind: "acciaccatura" as const, displayDuration: { num: 1, den: 8 } },
                        },
                        ...v.events,
                        {
                          eventId: "e_g_end",
                          kind: "note" as const,
                          duration: { num: 0, den: 1 },
                          pitch: { step: "E" as const, alter: 0, octave: 4 },
                          grace: { kind: "appoggiatura" as const, displayDuration: { num: 1, den: 8 } },
                        },
                      ],
                    })),
                  },
            ),
          })),
        };
      }),
    };

    // Metric-first fallback when cursor.eventId is null; exact lookup when eventId is set.
    const metricCursor = CursorPosition.slot("p_s", "s_s", 0, "v_s1", "m1", Rational.ZERO);
    expect(metricCursor.resolveEventAt(graceScore)?.event.eventId).toBe("e_s1");
    const graceCursor = CursorPosition.slot("p_s", "s_s", 0, "v_s1", "m1", Rational.ZERO, "e_g1");
    expect(graceCursor.resolveEventAt(graceScore)?.event.eventId).toBe("e_g1");
    expect(graceCursor.equals(metricCursor)).toBe(false);

    // Zero-duration advanceAfterInsert stays anchored in measureId even at offset === capacity (Nachschlag).
    const stayStart = graceCursor.advanceAfterInsert(graceScore, "m1", Rational.ZERO, Rational.ZERO);
    expect(stayStart.kind).toBe("slot");
    expect(stayStart.measureId).toBe("m1");
    expect(stayStart.offset?.equals(Rational.ZERO)).toBe(true);
    const stayEnd = graceCursor.advanceAfterInsert(graceScore, "m1", Rational.ONE, Rational.ZERO);
    expect(stayEnd.kind).toBe("slot");
    expect(stayEnd.measureId).toBe("m1");
    expect(stayEnd.offset?.equals(Rational.ONE)).toBe(true);

    // Selection2D.single resolves zero-duration grace note cleanly.
    const singleGrace = Selection2D.single(graceScore, "e_g1");
    expect(singleGrace?.resolveEventIds(graceScore)).toEqual(["e_g1"]);

    // F-12N2 (kills M-23): extendHorizontal from leading grace includes BOTH grace and following main note.
    const extendedGrace = singleGrace!.extendHorizontal(graceScore, 1);
    expect(extendedGrace.resolveEventIds(graceScore)).toEqual(["e_g1", "e_s1"]);

    // verticalSlice and resolveVocalSliceInfo exclude zero-duration grace notes.
    const vSlice = Selection2D.verticalSlice(graceScore, "m1", Rational.ZERO);
    expect(vSlice?.resolveEventIds(graceScore)).not.toContain("e_g1");
    expect(vSlice?.resolveVocalSliceInfo(graceScore)?.eventIds).not.toContain("e_g1");

    // F-12N1 (kills M-23): ShadowRhythmPolicy ignores soprano grace note (never adopts 0/1 duration).
    const altoBeat1 = CursorPosition.slot("p_a", "s_a", 0, "v_a1", "m1", Rational.ZERO);
    const sopDur = ShadowRhythmPolicy.findSopranoNoteAt(graceScore, "m1", Rational.ZERO);
    expect(sopDur?.duration.equals(Rational.of(1, 2))).toBe(true);
    const stems = ShadowRhythmPolicy.projectBarStems(graceScore, altoBeat1, null);
    expect(stems).toHaveLength(3);
    expect(stems.every((s) => s.duration.num > 0)).toBe(true);
  });

  it("validates RulePackCatalogVO, CanInteractWithLinterRailSpec, and RulePackPolicy transitions", () => {
    const score = makeSatbScore();
    const fallback = RulePackCatalogVO.fromPacks([]);
    expect(fallback.packs().map((p) => p.id)).toEqual(["choral", "strings", "keyboard", "none"]);
    expect(fallback.defaultActive().id).toBe("choral");

    const customActive = { id: "my-pack", name: "My Pack", builtIn: false };
    expect(fallback.resolveActive(customActive)).toEqual(customActive);

    const spec = new CanInteractWithLinterRailSpec();
    expect(spec.isSatisfiedBy({ posture: "arrange", score })).toBe(true);
    expect(spec.isSatisfiedBy({ posture: "rehearse", score })).toBe(false);
    expect(spec.isSatisfiedBy({ posture: "arrange", score: null })).toBe(false);

    const baseSnap = {
      posture: "arrange" as const,
      substate: "NoteEntry" as const,
      score,
      cursor: CursorPosition.startOfScore(score),
      selection: null,
      chordStack: null,
      chordInputMode: false,
      diagnostics: [],
      ...RulePackPolicy.initialSnapshotFields(),
    } as unknown as Parameters<typeof RulePackPolicy.applyAction>[1];

    const openRes = RulePackPolicy.applyAction({ type: "OpenCustomRulePackDrawer" }, baseSnap);
    expect(openRes.state.rulePackCustomOpen).toBe(true);

    const draftRes = RulePackPolicy.applyAction(
      { type: "UpdateCustomRulePackDraft", draft: '{"id":"","ranges":{}}' },
      openRes.state,
    );
    expect(draftRes.state.rulePackCustomDraft).toBe('{"id":"","ranges":{}}');

    const failRes = RulePackPolicy.applyAction(
      { type: "RulePackFailed", error: { code: "ErrInvalidTarget", message: "empty id" } },
      draftRes.state,
    );
    expect(failRes.state.activeRulePack.id).toBe("choral");
    expect(failRes.state.rulePackCustomOpen).toBe(true);
    expect(failRes.state.rulePackCustomDraft).toBe('{"id":"","ranges":{}}');
    expect(failRes.state.rulePackError).toBe("empty id");

    const appliedRes = RulePackPolicy.applyAction(
      {
        type: "RulePackApplied",
        activePack: customActive,
        diagnostics: [
          {
            id: "d1",
            code: "TESSITURA_HIGH",
            severity: "warning",
            message: "high",
            eventIds: ["e_s1"],
            partIds: ["p_s"],
            measureId: "m1",
            rulePackId: "my-pack",
          },
        ],
      },
      failRes.state,
    );
    expect(appliedRes.state.activeRulePack.id).toBe("my-pack");
    expect(appliedRes.state.rulePackCustomOpen).toBe(false);
    expect(appliedRes.state.rulePackError).toBeNull();
    expect(appliedRes.effects.map((e) => e.type)).toEqual(["RenderOverlay", "AnnouncePolite"]);
    expect(appliedRes.effects.some((e) => e.type === "CoalescedRenderScore")).toBe(false);

    const jumpRes = RulePackPolicy.applyAction({ type: "JumpToDiagnostic", eventId: "e_s1" }, appliedRes.state);
    expect(jumpRes.state.substate).toBe("Navigate");
    expect(jumpRes.state.selection?.primaryEventId).toBe("e_s1");
    expect(jumpRes.effects.map((e) => e.type)).toEqual(["RenderOverlay", "ScrollEventIntoView", "FocusCanvas"]);
  });
});
