import { describe, expect, it } from "vitest";
import type { HistoryMeta, PartDTO, ScoreDTO } from "../../../contracts";
import { CursorPosition } from "../cursor";
import { EditorSessionFactory } from "../editorSession";
import {
  CANONICAL_PART_ROLES,
  EnsemblePartBadgeSpec,
  EnsemblePartPolicy,
  TRANSPOSITION_PRESETS,
  TranspositionSelectModel,
} from "../ensemblePartPolicy";
import { Selection2D } from "../selection2d";

const HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(overrides?: Partial<ScoreDTO>): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Ensemble Test", composer: "Tester" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: -3, mode: "major" } },
      { measureId: "m2", index: 1, keySignature: { fifths: 0, mode: "major" } },
    ],
    parts: [
      {
        partId: "p1",
        name: "Clarinet in Bb",
        shortName: "Cl.",
        role: "clarinet",
        transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
        staves: [
          {
            staffId: "s1",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v1",
                    events: [{ eventId: "e1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } }],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v2",
                    events: [{ eventId: "e2", kind: "rest", duration: { num: 1, den: 1 } }],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p2",
        name: "Piano",
        shortName: "Pno.",
        role: "piano",
        staves: [
          {
            staffId: "s2",
            clef: "treble",
            measures: [
              { measureId: "m1", voices: [{ voiceId: "v3", events: [{ eventId: "e3", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } }] }] },
              { measureId: "m2", voices: [{ voiceId: "v4", events: [{ eventId: "e4", kind: "rest", duration: { num: 1, den: 1 } }] }] },
            ],
          },
        ],
      },
    ],
    spans: [],
    ...overrides,
  };
}

describe("EnsemblePartPolicy, EnsemblePartBadgeSpec & TranspositionSelectModel", () => {
  it("exports all 12 canonical roles and 6 canonical transposition presets", () => {
    expect(CANONICAL_PART_ROLES).toHaveLength(12);
    expect(CANONICAL_PART_ROLES).toContain("violin");
    expect(CANONICAL_PART_ROLES).toContain("viola");
    expect(CANONICAL_PART_ROLES).toContain("cello");
    expect(CANONICAL_PART_ROLES).toContain("clarinet");
    expect(CANONICAL_PART_ROLES).toContain("horn");
    expect(CANONICAL_PART_ROLES).toContain("organ");
    expect(TRANSPOSITION_PRESETS.map((p) => p.id)).toEqual([
      "concert",
      "bb",
      "f",
      "eb",
      "a",
      "octave-down",
    ]);
  });

  it("computes exact integer written key signatures across all presets, chromatic fallback, and [-7..+7] wrap", () => {
    const score = makeScore();
    // Concert Eb (-3) + Bb clarinet (-1, -2 -> delta -2) => written F (-1)
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(score, "p1", 0)).toEqual({ fifths: -1, mode: "major" });
    // Concert C (0) at m2 + Bb clarinet => written D (+2)
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(score, "p1", 1)).toEqual({ fifths: 2, mode: "major" });
    // Concert C part (piano) stays Eb (-3) at m1
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(score, "p2", 0)).toEqual({ fifths: -3, mode: "major" });

    // Horn in F (-4, -7 -> delta -1) on Concert C => written G (+1)
    const fScore = makeScore({
      measureMap: [{ measureId: "m1", index: 0, keySignature: { fifths: 0, mode: "major" } }],
      parts: [{ ...score.parts[0]!, transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 } }],
    });
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(fScore, "p1", 0).fifths).toBe(1);

    // Eb (-5, -9 -> delta -3) on Concert C => written A (+3)
    const ebScore = makeScore({
      measureMap: [{ measureId: "m1", index: 0, keySignature: { fifths: 0, mode: "major" } }],
      parts: [{ ...score.parts[0]!, transpose: { diatonic: -5, chromatic: -9, octaveChange: 0 } }],
    });
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(ebScore, "p1", 0).fifths).toBe(3);

    // A (-2, -3 -> delta +3) on Concert C => written Eb (-3)
    const aScore = makeScore({
      measureMap: [{ measureId: "m1", index: 0, keySignature: { fifths: 0, mode: "major" } }],
      parts: [{ ...score.parts[0]!, transpose: { diatonic: -2, chromatic: -3, octaveChange: 0 } }],
    });
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(aScore, "p1", 0).fifths).toBe(-3);

    // Octave down (0, 0, -1 -> delta 0) preserves key signature
    const octScore = makeScore({
      measureMap: [{ measureId: "m1", index: 0, keySignature: { fifths: -2, mode: "minor" } }],
      parts: [{ ...score.parts[0]!, transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 } }],
    });
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(octScore, "p1", 0)).toEqual({ fifths: -2, mode: "minor" });

    // Chromatic-only fallback (diatonic=0, chromatic=-2 -> pc 10 -> canonical -2) on Concert C => written D (+2)
    const chromScore = makeScore({
      measureMap: [{ measureId: "m1", index: 0, keySignature: { fifths: 0, mode: "major" } }],
      parts: [{ ...score.parts[0]!, transpose: { diatonic: 0, chromatic: -2, octaveChange: 0 } }],
    });
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(chromScore, "p1", 0).fifths).toBe(2);

    // Wrap [-7..+7]: Concert Db (-5) + A (-2, -3 -> delta +3) => -8 wraps to +4 (E major)
    const wrapScore = makeScore({
      measureMap: [{ measureId: "m1", index: 0, keySignature: { fifths: -5, mode: "major" } }],
      parts: [{ ...score.parts[0]!, transpose: { diatonic: -2, chromatic: -3, octaveChange: 0 } }],
    });
    expect(EnsemblePartPolicy.resolveWrittenKeySignature(wrapScore, "p1", 0).fifths).toBe(4);
  });

  it("shifts sounding MIDI pitches and clamps to [21..108]", () => {
    const score = makeScore();
    expect(EnsemblePartPolicy.toSoundingMidiPitches(score, "p1", [60, 64, 67])).toEqual([58, 62, 65]);
    expect(EnsemblePartPolicy.toSoundingMidiPitches(score, "p1", [21, 22])).toEqual([21, 21]);
    expect(EnsemblePartPolicy.toSoundingMidiPitches(score, "p2", [60, 64, 67])).toEqual([60, 64, 67]);

    const highScore = makeScore({
      parts: [{ ...score.parts[0]!, transpose: { diatonic: 0, chromatic: 0, octaveChange: 1 } }],
    });
    expect(EnsemblePartPolicy.toSoundingMidiPitches(highScore, "p1", [100, 108])).toEqual([108, 108]);
  });

  it("produces empty EnsemblePartBadgeSpec on Concert C and descriptive badges on transposed/custom parts", () => {
    const score = makeScore();
    expect(EnsemblePartBadgeSpec.fromPart(score.parts[1]).isEmpty()).toBe(true);
    expect(EnsemblePartBadgeSpec.fromPart(score.parts[1]).tokens()).toEqual([]);
    expect(EnsemblePartBadgeSpec.fromPart(score.parts[1]).format()).toBe("");

    const zeroPart: PartDTO = { ...score.parts[0]!, transpose: { diatonic: 0, chromatic: 0, octaveChange: 0 } };
    expect(EnsemblePartBadgeSpec.fromPart(zeroPart).isEmpty()).toBe(true);

    expect(EnsemblePartBadgeSpec.fromPart(score.parts[0]).tokens()).toEqual(["in Bb (-2)"]);

    const customPart: PartDTO = { ...score.parts[0]!, transpose: { diatonic: -3, chromatic: -5, octaveChange: 0 } };
    expect(EnsemblePartBadgeSpec.fromPart(customPart).tokens()).toEqual(["in Custom (-5)"]);
  });

  it("round-trips canonical presets and dynamic custom options via TranspositionSelectModel", () => {
    const score = makeScore();
    const concert = TranspositionSelectModel.fromPart(score.parts[1]);
    expect(concert.selectedValue).toBe("concert");
    expect(concert.customOption()).toBeNull();
    expect(TranspositionSelectModel.parseOptionValue("concert")).toEqual({ ok: true, transpose: null });

    const bb = TranspositionSelectModel.fromPart(score.parts[0]);
    expect(bb.selectedValue).toBe("bb");
    expect(bb.customOption()).toBeNull();
    expect(TranspositionSelectModel.parseOptionValue("bb")).toEqual({
      ok: true,
      transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
    });

    const customPart: PartDTO = { ...score.parts[0]!, transpose: { diatonic: -3, chromatic: -5, octaveChange: 0 } };
    const custom = TranspositionSelectModel.fromPart(customPart);
    expect(custom.selectedValue).toBe("custom:-3:-5:0");
    expect(custom.customOption()).toEqual({ value: "custom:-3:-5:0", label: "Custom (-5)" });
    expect(TranspositionSelectModel.parseOptionValue("custom:-3:-5:0")).toEqual({
      ok: true,
      transpose: { diatonic: -3, chromatic: -5, octaveChange: 0 },
    });
    expect(TranspositionSelectModel.parseOptionValue("bogus")).toEqual({ ok: false });
  });

  it("normalizes zero transposition to null and resolves active part from selection/cursor", () => {
    const score = makeScore();
    const sel = Selection2D.single(score, "e3");
    const cursor = CursorPosition.startOfScore(score);
    expect(EnsemblePartPolicy.resolveActivePart(score, cursor, sel)?.partId).toBe("p2");
    expect(EnsemblePartPolicy.resolveActivePart(score, cursor, null)?.partId).toBe("p1");

    expect(
      EnsemblePartPolicy.buildCommand(
        { type: "SetPartTransposition", transpose: { diatonic: 0, chromatic: 0, octaveChange: 0 } },
        score,
        cursor,
        null,
      ),
    ).toEqual({
      type: "SetPartTransposition",
      partId: "p1",
      transpose: null,
    });
  });

  it("wires SetPartInstrument, SetPartTransposition, written-key chord stacking & sounding audition in EditorSession", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: HIST, diagnostics: [] });

    const instRes = session.applyAction({ type: "SetPartInstrument", role: "horn" });
    expect(instRes.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetPartInstrument", partId: "p1", role: "horn" },
    });

    const trRes = session.applyAction({
      type: "SetPartTransposition",
      transpose: { diatonic: 0, chromatic: 0, octaveChange: 0 },
    });
    expect(trRes.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetPartTransposition", partId: "p1", transpose: null },
    });

    // Stack +3rd on written C4 in Bb clarinet under Concert Eb (-3) => written key is F (-1), so +3rd is E4 (natural, NOT Eb4)
    // and sounding audition shifts [C4(60), E4(64)] by -2 => [58, 62]
    const chordRes = session.applyAction({ type: "AddChordInterval", interval: 3 });
    expect(chordRes.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "chord-entry",
      command: {
        type: "AddChordTone",
        measureId: "m1",
        voiceId: "v1",
        eventId: "e1",
        pitch: { step: "E", alter: 0, octave: 4 },
      },
    });
    expect(chordRes.effects).toContainEqual({
      type: "AuditionChord",
      pitches: [58, 62],
      partRole: "clarinet",
      timbre: {
        partId: "p1",
        presetId: "clarinet",
        basePresetId: "clarinet",
        instrument: "woodwind",
        midiProgram: 72,
        brightnessPct: 48,
        attackMs: 22,
        releaseMs: 130,
        vibratoDepthCents: 5,
        vibratoRateTenthsHz: 48,
        warmthPct: 68,
        vowelMorphPct: 0,
      },
    });
  });
});
