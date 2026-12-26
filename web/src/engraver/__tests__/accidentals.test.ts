import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Alter, Pitch } from "../../contracts/score";
import { KeySignatureSpec } from "../core/keySignature";
import { BarAccidentalState } from "../core/accidentals";

interface AccidentalFixture {
  cases: Array<{
    id: string;
    keySignature?: { fifths: number; mode: "major" | "minor" };
    steps?: Array<{
      expectedPitch: Pitch;
      expectedMeiAccid: string | null;
    }>;
    nextBarFirstNote?: {
      expectedPitch: Pitch;
      expectedMeiCautionaryAccid: string;
    };
  }>;
}

const fixturePath = resolve(
  __dirname,
  "../../../../docs/epics/single-score-mvp/fixtures/key-sig-accidentals.fixture.json"
);
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as AccidentalFixture;

describe("BarAccidentalState (AC-6)", () => {
  it("matches golden key-sig-accidentals vectors including cautionary reset", () => {
    const gMajCase = fixture.cases.find((c) => c.id === "g-major-f-sharp-natural-flat-and-next-bar-reset")!;
    let state = BarAccidentalState.initial(KeySignatureSpec.fromDTO(gMajCase.keySignature!));

    const r0 = state.resolveNote(gMajCase.steps![0]!.expectedPitch);
    expect(r0.accid).toBeNull();
    expect(r0.accidGes).toBe("s");
    expect(r0.isCautionary).toBe(false);
    state = r0.nextState;

    const r1 = state.resolveNote(gMajCase.steps![1]!.expectedPitch);
    expect(r1.accid).toBe("n");
    expect(r1.isCautionary).toBe(false);
    state = r1.nextState;

    const r2 = state.resolveNote(gMajCase.steps![2]!.expectedPitch);
    expect(r2.accid).toBe("f");
    expect(r2.isCautionary).toBe(false);
    state = r2.nextState;

    // Next bar F#4 emits cautionary sharp
    state = state.advanceBar();
    const nextBar = state.resolveNote(gMajCase.nextBarFirstNote!.expectedPitch);
    expect(nextBar.accid).toBe(gMajCase.nextBarFirstNote!.expectedMeiCautionaryAccid);
    expect(nextBar.isCautionary).toBe(true);

    // Second F#4 in the same bar suppresses cautionary accidental
    const secondInNextBar = nextBar.nextState.resolveNote(gMajCase.nextBarFirstNote!.expectedPitch);
    expect(secondInNextBar.accid).toBeNull();
    expect(secondInNextBar.accidGes).toBe("s");
    expect(secondInNextBar.isCautionary).toBe(false);
  });

  it("matches F major Bb4 -> B4 -> B#4 vector", () => {
    const fMajCase = fixture.cases.find((c) => c.id === "f-major-b-flat-natural-sharp")!;
    let state = BarAccidentalState.initial(KeySignatureSpec.fromDTO(fMajCase.keySignature!));

    for (const step of fMajCase.steps!) {
      const res = state.resolveNote(step.expectedPitch);
      expect(res.accid).toBe(step.expectedMeiAccid);
      state = res.nextState;
    }
  });

  it("suppresses redundant same-bar accidentals, isolates octaves, and expires cautionary after 1 bar", () => {
    const cMaj = KeySignatureSpec.fromDTO({ fifths: 0, mode: "major" });
    let state = BarAccidentalState.initial(cMaj);

    // First F#4 emits sharp, second F#4 in same bar suppresses @accid and keeps @accid.ges="s"
    const s1 = state.resolveNote({ step: "F", alter: 1, octave: 4 });
    expect(s1.accid).toBe("s");
    const s2 = s1.nextState.resolveNote({ step: "F", alter: 1, octave: 4 });
    expect(s2.accid).toBeNull();
    expect(s2.accidGes).toBe("s");

    // F5 in the same bar is independent of F4
    const f5 = s2.nextState.resolveNote({ step: "F", alter: 0, octave: 5 });
    expect(f5.accid).toBeNull();
    expect(f5.accidGes).toBeNull();

    // Advance one bar without touching F4 -> cautionary expires on bar after next
    const bar1 = f5.nextState.advanceBar();
    const bar2 = bar1.advanceBar();
    const f4InBar2 = bar2.resolveNote({ step: "F", alter: 0 as Alter, octave: 4 });
    expect(f4InBar2.accid).toBeNull();
    expect(f4InBar2.isCautionary).toBe(false);
  });

  it("resolves 2-layer voices chronologically so Layer 2 observes Layer 1 accidentals and clears on resetKeySignature", () => {
    const cMaj = KeySignatureSpec.fromDTO({ fifths: 0, mode: "major" });
    const state = BarAccidentalState.initial(cMaj);

    // Layer 1 has F#4 at beat 0 (1/2) then F#4 at beat 1/2 (1/2)
    // Layer 2 has rest (1/4), then F#4 at beat 1/4 (1/4), then F♮4 at beat 1/2 (1/2)
    const { resolvedByEventId, nextState } = state.resolveMeasureVoices([
      {
        voiceId: "v_1",
        events: [
          { eventId: "e_l1_0", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "F", alter: 1, octave: 4 } },
          { eventId: "e_l1_1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "F", alter: 1, octave: 4 } },
        ],
      },
      {
        voiceId: "v_2",
        events: [
          { eventId: "e_l2_r", kind: "rest", duration: { num: 1, den: 4 } },
          { eventId: "e_l2_1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
          { eventId: "e_l2_2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "F", alter: 0, octave: 4 } },
        ],
      },
    ]);

    // Chronological order:
    // 1. onset 0, layer 1: e_l1_0 (F#4) -> accid="s"
    // 2. onset 1/4, layer 2: e_l2_1 (F#4) -> observes Layer 1 F#4 -> accid=null, accidGes="s"
    // 3. onset 1/2, layer 1: e_l1_1 (F#4) -> still F#4 -> accid=null, accidGes="s"
    // 4. onset 1/2, layer 2: e_l2_2 (F♮4) -> cancels back to natural -> accid="n"
    expect(resolvedByEventId.get("e_l1_0")?.accid).toBe("s");
    expect(resolvedByEventId.get("e_l2_1")?.accid).toBeNull();
    expect(resolvedByEventId.get("e_l2_1")?.accidGes).toBe("s");
    expect(resolvedByEventId.get("e_l1_1")?.accid).toBeNull();
    expect(resolvedByEventId.get("e_l1_1")?.accidGes).toBe("s");
    expect(resolvedByEventId.get("e_l2_2")?.accid).toBe("n");
    expect(resolvedByEventId.get("e_l2_r")).toBeUndefined();

    // Advance bar then reset key signature to G major (1s): clears cautionary F♮4 and adopts F# default
    const afterBar = nextState.advanceBar();
    const gMaj = KeySignatureSpec.fromDTO({ fifths: 1, mode: "major" });
    const reset = afterBar.resetKeySignature(gMaj);
    const fSharpInGMaj = reset.resolveNote({ step: "F", alter: 1, octave: 4 });
    expect(fSharpInGMaj.accid).toBeNull();
    expect(fSharpInGMaj.accidGes).toBe("s");
    expect(fSharpInGMaj.isCautionary).toBe(false);
  });

  it("resolves chord per-tone accidentals with octave isolation, same-octave split alters, and 4-layer propagation (F-09B)", () => {
    const cMaj = KeySignatureSpec.fromDTO({ fifths: 0, mode: "major" });
    const state = BarAccidentalState.initial(cMaj);

    // [F#4, F♮5] in C major -> F#4 gets accid="s", F5 stays natural with no bleed
    const { resolvedByEventId, resolvedChordByEventId, nextState } = state.resolveMeasureVoices([
      {
        voiceId: "v_1",
        events: [
          {
            eventId: "e_ch1",
            kind: "chord",
            duration: { num: 1, den: 2 },
            pitches: [
              { step: "F", alter: 1, octave: 4 },
              { step: "F", alter: 0, octave: 5 },
            ],
          },
          { eventId: "e_r1", kind: "rest", duration: { num: 1, den: 2 } },
        ],
      },
      {
        voiceId: "v_2",
        events: [{ eventId: "e_r2", kind: "rest", duration: { num: 1, den: 1 } }],
      },
      {
        voiceId: "v_3",
        events: [
          { eventId: "e_r3", kind: "rest", duration: { num: 1, den: 4 } },
          { eventId: "e_l3", kind: "note", duration: { num: 3, den: 4 }, pitch: { step: "F", alter: 1, octave: 4 } },
        ],
      },
      {
        voiceId: "v_4",
        events: [
          { eventId: "e_r4", kind: "rest", duration: { num: 1, den: 2 } },
          {
            eventId: "e_split",
            kind: "chord",
            duration: { num: 1, den: 2 },
            pitches: [
              { step: "F", alter: 0, octave: 4 },
              { step: "F", alter: 1, octave: 4 },
            ],
          },
        ],
      },
    ]);

    const ch1Tones = resolvedChordByEventId.get("e_ch1")!;
    expect(ch1Tones).toHaveLength(2);
    expect(ch1Tones[0]!.accid).toBe("s");
    expect(ch1Tones[1]!.accid).toBeNull();
    expect(ch1Tones[1]!.accidGes).toBeNull();

    // Layer 3 F#4 observes Layer 1 chord F#4
    expect(resolvedByEventId.get("e_l3")?.accid).toBeNull();
    expect(resolvedByEventId.get("e_l3")?.accidGes).toBe("s");

    // Same-octave split alter [F♮4, F#4] emits explicit @accid on both tones
    const splitTones = resolvedChordByEventId.get("e_split")!;
    expect(splitTones).toHaveLength(2);
    expect(splitTones[0]!.accid).toBe("n");
    expect(splitTones[1]!.accid).toBe("s");

    // Next bar F♮4 carries cautionary natural because final alter of F:4 was F# (+1 != 0)
    const nextBar = nextState.advanceBar().resolveNote({ step: "F", alter: 0, octave: 4 });
    expect(nextBar.accid).toBe("n");
    expect(nextBar.isCautionary).toBe(true);
  });

  it("sorts cross-voice grace notes strictly before equal-onset main notes and trailing Nachschlag last (F-09C, M-21)", () => {
    const cMaj = KeySignatureSpec.fromDTO({ fifths: 0, mode: "major" });
    const state = BarAccidentalState.initial(cMaj);

    // Voice 1 has main F#4 at beat 0 and main G#4 at beat 1/2
    // Voice 2 has leading grace F#4 at beat 0 (must resolve BEFORE Voice 1 main F#4!)
    // and trailing Nachschlag G#4 at offset 1/1 (must resolve AFTER Voice 1 G#4!)
    const { resolvedByEventId, nextState } = state.resolveMeasureVoices([
      {
        voiceId: "v_1",
        events: [
          { eventId: "v1_main_f", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "F", alter: 1, octave: 4 } },
          { eventId: "v1_main_g", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "G", alter: 1, octave: 4 } },
        ],
      },
      {
        voiceId: "v_2",
        events: [
          {
            eventId: "v2_grace_f",
            kind: "note",
            duration: { num: 0, den: 1 },
            pitch: { step: "F", alter: 1, octave: 4 },
            grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 16 } },
          },
          { eventId: "v2_rest", kind: "rest", duration: { num: 1, den: 1 } },
          {
            eventId: "v2_trail_g",
            kind: "note",
            duration: { num: 0, den: 1 },
            pitch: { step: "G", alter: 1, octave: 4 },
            grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 8 } },
          },
        ],
      },
    ]);

    // Leading grace F#4 emits sharp; equal-onset main F#4 observes grace sharp!
    expect(resolvedByEventId.get("v2_grace_f")?.accid).toBe("s");
    expect(resolvedByEventId.get("v1_main_f")?.accid).toBeNull();
    expect(resolvedByEventId.get("v1_main_f")?.accidGes).toBe("s");

    // Main G#4 emits sharp; trailing Nachschlag G#4 observes main G#4!
    expect(resolvedByEventId.get("v1_main_g")?.accid).toBe("s");
    expect(resolvedByEventId.get("v2_trail_g")?.accid).toBeNull();
    expect(resolvedByEventId.get("v2_trail_g")?.accidGes).toBe("s");

    expect(nextState.advanceBar().resolveNote({ step: "F", alter: 0, octave: 4 }).isCautionary).toBe(true);
  });
});
