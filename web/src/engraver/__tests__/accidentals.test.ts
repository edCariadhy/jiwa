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
});
