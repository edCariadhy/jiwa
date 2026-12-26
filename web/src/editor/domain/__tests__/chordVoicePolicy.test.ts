import { describe, expect, it } from "vitest";
import type { ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { ChordPitchStack, ChordVoicePolicy, keyAlterForStep, pitchToMidi } from "../chordVoicePolicy";
import { CursorPosition } from "../cursor";
import { Selection2D } from "../selection2d";
import { ShadowRhythmPolicy } from "../shadowRhythm";
import { CanAddVoiceSpec, CanPopChordToneSpec, CanRemoveVoiceSpec } from "../specifications";

function makeFourVoiceChordScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 50,
    metadata: { title: "Chord Test", composer: "" },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 2, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
      },
      { measureId: "m2", index: 1 },
    ],
    parts: [
      {
        partId: "p1",
        name: "Piano",
        shortName: "Pno",
        role: "piano",
        staves: [
          {
            staffId: "s1",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [0, 1, 2, 3].map((slot) => ({
                  voiceId: `v${slot}`,
                  events:
                    slot === 0
                      ? [
                          {
                            eventId: "e_ch1",
                            kind: "chord" as const,
                            duration: { num: 1, den: 1 },
                            pitches: [
                              { step: "D", alter: 0, octave: 4 },
                              { step: "F", alter: 1, octave: 4 },
                              { step: "A", alter: 0, octave: 4 },
                            ],
                          },
                        ]
                      : [{ eventId: `e_r${slot}`, kind: "rest" as const, duration: { num: 1, den: 1 } }],
                })),
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v0_m2",
                    events: [
                      {
                        eventId: "e_ch2",
                        kind: "chord",
                        duration: { num: 1, den: 1 },
                        pitches: [
                          { step: "D", alter: 0, octave: 4 },
                          { step: "F", alter: 1, octave: 4 },
                          { step: "B", alter: 0, octave: 4 },
                        ],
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
    spans: [
      {
        spanId: "tie_d4",
        kind: "tie",
        staffId: "s1",
        voiceSlot: 0,
        startEventId: "e_ch1",
        endEventId: "e_ch2",
        tiePitch: { step: "D", alter: 0, octave: 4 },
      },
      {
        spanId: "tie_fs4",
        kind: "tie",
        staffId: "s1",
        voiceSlot: 0,
        startEventId: "e_ch1",
        endEventId: "e_ch2",
        tiePitch: { step: "F", alter: 1, octave: 4 },
      },
    ],
  };
}

describe("ChordPitchStack & ChordVoicePolicy", () => {
  it("resolves circle-of-fifths key-diatonic accidentals for sharp and flat keys", () => {
    expect(keyAlterForStep("F", { fifths: 2, mode: "major" })).toBe(1);
    expect(keyAlterForStep("C", { fifths: 2, mode: "major" })).toBe(1);
    expect(keyAlterForStep("G", { fifths: 2, mode: "major" })).toBe(0);
    expect(keyAlterForStep("B", { fifths: -3, mode: "major" })).toBe(-1);
    expect(keyAlterForStep("E", { fifths: -3, mode: "major" })).toBe(-1);
    expect(keyAlterForStep("A", { fifths: -3, mode: "major" })).toBe(-1);
    expect(keyAlterForStep("D", { fifths: -3, mode: "major" })).toBe(0);
  });

  it("enforces ascending MIDI order, rejects enharmonic duplicates, and stacks diatonic intervals", () => {
    const c4Stack = ChordPitchStack.fromPitches([{ step: "C", alter: 0, octave: 4 }])!;
    expect(c4Stack.midiValues()).toEqual([60]);
    expect(c4Stack.withAppendedMidi({ step: "B", alter: 1, octave: 3 })).toBeNull(); // MIDI 60 enharmonic dup

    // Sharp key D major: 3rd above D4 is F#4
    const dStack = ChordPitchStack.fromPitches([{ step: "D", alter: 0, octave: 4 }])!;
    const thirdSharp = dStack.resolveDiatonicIntervalAbove(3, { fifths: 2, mode: "major" });
    expect(thirdSharp).toEqual({ step: "F", alter: 1, octave: 4 });

    // Flat key Eb major: 3rd above G4 is Bb4, step E above C4 is Eb4
    const ebThird = ChordPitchStack.fromPitches([{ step: "G", alter: 0, octave: 4 }])!.resolveDiatonicIntervalAbove(
      3,
      { fifths: -3, mode: "major" },
    );
    expect(ebThird).toEqual({ step: "B", alter: -1, octave: 4 });
    const nextE = c4Stack.resolveNextPitchAbove("E", { fifths: -3, mode: "major" });
    expect(nextE).toEqual({ step: "E", alter: -1, octave: 4 });
    expect(pitchToMidi(nextE!)).toBe(63);
  });

  it("builds AddChordTone, RemoveChordTone, PutChord, SetChordPitches, and partial-tie batch commands", () => {
    const score = makeFourVoiceChordScore();
    const loc1 = CursorPosition.findEventById(score, "e_ch1")!;
    const loc2 = CursorPosition.findEventById(score, "e_ch2")!;

    const byStep = ChordVoicePolicy.buildAddChordToneByStep(loc1, "C", { fifths: 2, mode: "major" });
    expect(byStep?.command).toMatchObject({
      type: "AddChordTone",
      eventId: "e_ch1",
      pitch: { step: "C", alter: 1, octave: 5 },
    });
    expect(byStep?.midiPitches).toEqual([62, 66, 69, 73]);

    const byInt = ChordVoicePolicy.buildAddChordToneByInterval(loc1, 3, { fifths: 2, mode: "major" });
    expect(byInt?.command).toMatchObject({
      type: "AddChordTone",
      pitch: { step: "C", alter: 1, octave: 5 },
    });

    const popped = ChordVoicePolicy.buildRemoveTopChordTone(loc1);
    expect(popped?.command).toMatchObject({
      type: "RemoveChordTone",
      pitch: { step: "A", alter: 0, octave: 4 },
    });
    expect(popped?.midiPitches).toEqual([62, 66]);

    const putChord = ChordVoicePolicy.buildPutChordCommand({
      measureId: "m1",
      voiceId: "v0",
      offset: { num: 0, den: 1 },
      duration: { num: 1, den: 4 },
      pitches: [
        { step: "G", alter: 0, octave: 4 },
        { step: "C", alter: 0, octave: 4 },
      ],
    });
    expect(putChord).toMatchObject({
      type: "PutChord",
      pitches: [
        { step: "C", alter: 0, octave: 4 },
        { step: "G", alter: 0, octave: 4 },
      ],
    });

    const tieBatch = ChordVoicePolicy.buildChordTieCommands(loc1, loc2);
    expect(tieBatch?.type).toBe("BatchCommand");
    if (tieBatch?.type === "BatchCommand") {
      expect(tieBatch.commands).toHaveLength(2);
    }
  });

  it("evaluates CanAddVoiceSpec, CanRemoveVoiceSpec, CanPopChordToneSpec & 4-voice cycling/cursor reconciliation", () => {
    const score = makeFourVoiceChordScore();
    const addSpec = new CanAddVoiceSpec();
    const remSpec = new CanRemoveVoiceSpec();
    const popSpec = new CanPopChordToneSpec();

    const cV0M1 = CursorPosition.slot("p1", "s1", 0, "v0", "m1", Rational.ZERO);
    const cV2M1 = CursorPosition.slot("p1", "s1", 2, "v2", "m1", Rational.ZERO);
    const cV0M2 = CursorPosition.slot("p1", "s1", 0, "v0_m2", "m2", Rational.ZERO);

    expect(addSpec.isSatisfiedBy({ score, cursor: cV0M1 })).toBe(false); // already 4 voices
    expect(addSpec.isSatisfiedBy({ score, cursor: cV0M2 })).toBe(true); // m2 has 1 voice
    expect(remSpec.isSatisfiedBy({ score, cursor: cV0M1 })).toBe(false); // V1 protected
    expect(remSpec.isSatisfiedBy({ score, cursor: cV2M1 })).toBe(true);
    expect(popSpec.isSatisfiedBy(score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]!)).toBe(true);
    expect(popSpec.isSatisfiedBy({ eventId: "n1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 4 } })).toBe(false);

    // Cycle V1 -> V2 -> V3 -> V4 -> V1
    const v1 = cV0M1.toggleVoiceSlot(score);
    const v2 = v1.toggleVoiceSlot(score);
    const v3 = v2.toggleVoiceSlot(score);
    const v0Again = v3.toggleVoiceSlot(score);
    expect([v1.voiceSlot, v2.voiceSlot, v3.voiceSlot, v0Again.voiceSlot]).toEqual([1, 2, 3, 0]);
    expect(cV0M1.switchToVoiceSlot(score, 3)?.voiceId).toBe("v3");
    expect(cV0M2.switchToVoiceSlot(score, 2)).toBeNull();

    // Partially tied chord e_ch2 is NOT a tied continuation
    expect(CursorPosition.findTiedContinuationIds(score).has("e_ch2")).toBe(false);

    // Flatten preserves exact slot 3 (no collapse to 0)
    const flatV3 = CursorPosition.flattenEvents(score, "s1", 3);
    expect(flatV3).toHaveLength(1);
    expect(flatV3[0]!.voiceSlot).toBe(3);

    // Selection2D transpose/delete batches accept chords
    const sel = Selection2D.single(score, "e_ch1")!;
    expect(sel.buildTransposeBatch(score, { diatonicSteps: 1 })).toMatchObject({
      type: "BatchCommand",
      commands: [{ type: "TransposeEvent", eventId: "e_ch1" }],
    });
    expect(sel.buildDeleteBatch(score)).toMatchObject({
      type: "BatchCommand",
      commands: [{ type: "DeleteEvent", eventId: "e_ch1" }],
    });

    // Cursor reconciliation clamps slot after voice removal
    const clamped = ChordVoicePolicy.reconcileCursorAfterVoiceMutation(
      score,
      CursorPosition.slot("p1", "s1", 3, "deleted", "m2", Rational.ZERO),
    );
    expect(clamped.voiceSlot).toBe(0);
    expect(clamped.voiceId).toBe("v0_m2");
  });

  it("treats Soprano chords as ShadowRhythm reference events while keeping resolveVocalSliceInfo strictly single-note", () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 10,
      metadata: { title: "Shadow", composer: "" },
      measureMap: [
        { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 } },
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
                      voiceId: "v_s",
                      events: [
                        {
                          eventId: "e_s1",
                          kind: "chord",
                          duration: { num: 1, den: 2 },
                          pitches: [
                            { step: "C", alter: 0, octave: 5 },
                            { step: "E", alter: 0, octave: 5 },
                          ],
                        },
                        { eventId: "e_s2", kind: "rest", duration: { num: 1, den: 2 } },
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
                  voices: [{ voiceId: "v_a", events: [{ eventId: "e_a1", kind: "rest", duration: { num: 1, den: 1 } }] }],
                },
              ],
            },
          ],
        },
      ],
      spans: [],
    };
    const found = ShadowRhythmPolicy.findSopranoNoteAt(score, "m1", Rational.ZERO);
    expect(found?.duration.equals(Rational.of(1, 2))).toBe(true);
    const slice = Selection2D.verticalSlice(score, "m1", Rational.ZERO)!;
    expect(slice.resolveVocalSliceInfo(score)).toBeNull();
  });
});
