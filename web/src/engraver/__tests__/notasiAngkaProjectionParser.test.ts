import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { Rational } from "../../contracts/rational";
import type { EventDTO, KeySignature, Pitch, ScoreDTO } from "../../contracts/score";
import { KeySignatureSpec } from "../core/keySignature";
import { parseNotasiAngka } from "../core/notasiAngkaParser";
import {
  MovableDoScale,
  NotasiOverbarPolicy,
  formatDoKeyLabel,
  projectPitchToNotasiDigit,
  projectScoreToNotasiAngka,
  type ProjectedDigit,
  type ProjectedSlot,
} from "../core/notasiAngkaProjection";
import { validateEngraverInput } from "../core/validate";

const ABIDE_WITH_ME: ScoreDTO = JSON.parse(
  readFileSync(resolve(__dirname, "../../editor/adapters/demoAbideWithMe.json"), "utf8")
) as ScoreDTO;

function makeSingleBarScore(
  events: EventDTO[],
  opts?: { beats?: number; beatType?: number; fifths?: number; mode?: "major" | "minor" }
): ScoreDTO {
  const beats = opts?.beats ?? 4;
  const beatType = opts?.beatType ?? 4;
  return {
    schemaVersion: "2.0",
    nextId: 100,
    metadata: { title: "Unit Test", composer: "Tester" },
    measureMap: [
      {
        measureId: "m_1",
        index: 0,
        timeSignature: { beats, beatType },
        keySignature: { fifths: opts?.fifths ?? 0, mode: opts?.mode ?? "major" },
      },
    ],
    parts: [
      {
        partId: "p_1",
        name: "Melody",
        shortName: "M",
        role: "melody",
        staves: [
          {
            staffId: "s_1",
            clef: "treble",
            measures: [{ measureId: "m_1", voices: [{ voiceId: "v_1", events }] }],
          },
        ],
      },
    ],
    spans: [],
  };
}

function collectIds(score: ScoreDTO): string[] {
  const ids: string[] = [];
  for (const m of score.measureMap) ids.push(m.measureId);
  for (const p of score.parts) {
    ids.push(p.partId);
    for (const st of p.staves) {
      ids.push(st.staffId);
      for (const m of st.measures) {
        for (const v of m.voices) {
          ids.push(v.voiceId);
          for (const ev of v.events) ids.push(ev.eventId);
        }
      }
    }
  }
  for (const sp of score.spans) ids.push(sp.spanId);
  return ids;
}

describe("Notasi Angka Projection (AC-1, AC-2)", () => {
  const FIXTURE_1A: readonly [number, string, string][] = [
    [-7, "do = Cb", "do = Cb (la = Ab)"],
    [-6, "do = Gb", "do = Gb (la = Eb)"],
    [-5, "do = Db", "do = Db (la = Bb)"],
    [-4, "do = Ab", "do = Ab (la = F)"],
    [-3, "do = Eb", "do = Eb (la = C)"],
    [-2, "do = Bb", "do = Bb (la = G)"],
    [-1, "do = F", "do = F (la = D)"],
    [0, "do = C", "do = C (la = A)"],
    [1, "do = G", "do = G (la = E)"],
    [2, "do = D", "do = D (la = B)"],
    [3, "do = A", "do = A (la = F#)"],
    [4, "do = E", "do = E (la = C#)"],
    [5, "do = B", "do = B (la = G#)"],
    [6, "do = F#", "do = F# (la = D#)"],
    [7, "do = C#", "do = C# (la = A#)"],
  ];

  it("formats and round-trip parses all 15 major and 15 minor relative movable-do keys (Fixture 1A)", () => {
    for (const [fifths, majorHeader, minorHeader] of FIXTURE_1A) {
      expect(formatDoKeyLabel({ fifths, mode: "major" })).toBe(majorHeader);
      expect(formatDoKeyLabel({ fifths, mode: "minor" })).toBe(minorHeader);
      expect(MovableDoScale.parseDoHeader(majorHeader)?.formatDoLabel()).toBe(majorHeader);
      expect(MovableDoScale.parseDoHeader(minorHeader)?.formatDoLabel()).toBe(minorHeader);
    }
    expect(MovableDoScale.parseDoHeader("do = Eb (la = D)")).toBeNull();
    expect(MovableDoScale.parseDoHeader("do = H")).toBeNull();

    const ebMinor = MovableDoScale.fromKeySignature({ fifths: -3, mode: "minor" });
    expect(ebMinor.projectPitch({ step: "C", alter: 0, octave: 4 }).degree).toBe(6);
  });

  it("projects all 14 Fixture 1B pitches accurately and inverts back losslessly", () => {
    const cases: readonly { pitch: Pitch; fifths: number; expected: ProjectedDigit }[] = [
      { pitch: { step: "E", alter: -1, octave: 4 }, fifths: -3, expected: { degree: 1, octaveOffset: 0, slash: "none" } },
      { pitch: { step: "C", alter: 0, octave: 5 }, fifths: -3, expected: { degree: 6, octaveOffset: 0, slash: "none" } },
      { pitch: { step: "A", alter: 0, octave: 4 }, fifths: -3, expected: { degree: 4, octaveOffset: 0, slash: "raised" } },
      { pitch: { step: "D", alter: 0, octave: 4 }, fifths: -3, expected: { degree: 7, octaveOffset: -1, slash: "none" } },
      { pitch: { step: "F", alter: 0, octave: 4 }, fifths: -3, expected: { degree: 2, octaveOffset: 0, slash: "none" } },
      { pitch: { step: "F", alter: 0, octave: 3 }, fifths: -3, expected: { degree: 2, octaveOffset: -1, slash: "none" } },
      { pitch: { step: "C", alter: 0, octave: 4 }, fifths: -3, expected: { degree: 6, octaveOffset: -1, slash: "none" } },
      { pitch: { step: "G", alter: 0, octave: 2 }, fifths: -3, expected: { degree: 3, octaveOffset: -2, slash: "none" } },
      { pitch: { step: "E", alter: -1, octave: 3 }, fifths: -3, expected: { degree: 1, octaveOffset: -1, slash: "none" } },
      { pitch: { step: "D", alter: -1, octave: 4 }, fifths: -3, expected: { degree: 7, octaveOffset: -1, slash: "lowered" } },
      { pitch: { step: "A", alter: 0, octave: 3 }, fifths: 3, expected: { degree: 1, octaveOffset: 0, slash: "none" } },
      { pitch: { step: "B", alter: 0, octave: 3 }, fifths: 5, expected: { degree: 1, octaveOffset: 0, slash: "none" } },
      { pitch: { step: "C", alter: -1, octave: 4 }, fifths: 0, expected: { degree: 1, octaveOffset: 0, slash: "lowered" } },
      { pitch: { step: "B", alter: 0, octave: 3 }, fifths: 0, expected: { degree: 7, octaveOffset: -1, slash: "none" } },
      { pitch: { step: "E", alter: 1, octave: 4 }, fifths: 0, expected: { degree: 3, octaveOffset: 0, slash: "raised" } },
      { pitch: { step: "F", alter: 0, octave: 4 }, fifths: 0, expected: { degree: 4, octaveOffset: 0, slash: "none" } },
      { pitch: { step: "F", alter: 2, octave: 4 }, fifths: 0, expected: { degree: 4, octaveOffset: 0, slash: "double-raised" } },
      { pitch: { step: "B", alter: -2, octave: 4 }, fifths: 0, expected: { degree: 7, octaveOffset: 0, slash: "double-lowered" } },
    ];
    for (const c of cases) {
      const ks: KeySignature = { fifths: c.fifths, mode: "major" };
      const spec = KeySignatureSpec.fromDTO(ks);
      const digit = projectPitchToNotasiDigit(c.pitch, spec);
      expect(digit).toEqual(c.expected);
      expect(MovableDoScale.fromKeySpec(spec).toPitch(digit)).toEqual(c.pitch);
    }
  });

  it("carries mid-score key changes forward with inline label only on the changing bar (Fixture 1C)", () => {
    const score: ScoreDTO = {
      schemaVersion: "2.0",
      nextId: 20,
      metadata: { title: "Key Change", composer: "Test" },
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" } },
        { measureId: "m_2", index: 1, keySignature: { fifths: -3, mode: "major" } },
        { measureId: "m_3", index: 2 },
      ],
      parts: [{
        partId: "p_1", name: "Melody", shortName: "M", role: "melody",
        staves: [{
          staffId: "s_1", clef: "treble",
          measures: [
            { measureId: "m_1", voices: [{ voiceId: "v_1", events: [{ eventId: "e_1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } }] }] },
            { measureId: "m_2", voices: [{ voiceId: "v_2", events: [
              { eventId: "e_2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "E", alter: -1, octave: 4 } },
              { eventId: "e_3", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "A", alter: 0, octave: 4 } },
            ] }] },
            { measureId: "m_3", voices: [{ voiceId: "v_3", events: [{ eventId: "e_4", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 4 } }] }] },
          ],
        }],
      }],
      spans: [],
    };
    const projected = projectScoreToNotasiAngka(score);
    expect(projected.measures[0]!.keyChangeLabel).toBeNull();
    expect(projected.measures[1]!.keyChangeLabel).toBe("do = Eb");
    expect(projected.measures[2]!.keyChangeLabel).toBeNull();
    expect(projected.measures[1]!.staves[0]!.voices[0]!.events[1]!.primarySlot.digits[0]).toEqual({
      degree: 4, octaveOffset: 0, slash: "raised",
    });
    expect(projected.measures[2]!.staves[0]!.voices[0]!.events[0]!.primarySlot.digits[0]).toEqual({
      degree: 1, octaveOffset: 0, slash: "none",
    });
  });

  it("projects Abide With Me preserving all 91 events, Soprano 4/, Tenor tie e_156, and Bass bar 6 overbar (Fixture 2C)", () => {
    const projected = projectScoreToNotasiAngka(ABIDE_WITH_ME);
    expect(projected.doKeyLabel).toBe("do = Eb");
    expect(projected.staves).toHaveLength(4);

    let eventCount = 0;
    for (const m of projected.measures) {
      for (const st of m.staves) {
        for (const v of st.voices) {
          eventCount += v.events.length;
        }
      }
    }
    expect(eventCount).toBe(91);

    // Soprano 100% undotted middle octave
    for (const m of projected.measures) {
      const soprano = m.staves[0]!;
      for (const ev of soprano.voices[0]!.events) {
        if (ev.primarySlot.kind === "note") {
          expect(ev.primarySlot.digits[0]!.octaveOffset).toBe(0);
        }
      }
    }

    // Soprano bar 7 e_215 -> A4 -> 4/
    const e215 = projected.measures[6]!.staves[0]!.voices[0]!.events.find((e) => e.eventId === "e_215")!;
    expect(e215.primarySlot.digits[0]).toEqual({ degree: 4, octaveOffset: 0, slash: "raised" });

    // Tenor bar 4 e_156 -> tied continuation primary sustain slot
    const e156 = projected.measures[3]!.staves[2]!.voices[0]!.events.find((e) => e.eventId === "e_156")!;
    expect(e156.isTiedContinuation).toBe(true);
    expect(e156.primarySlot.kind).toBe("sustain");

    // Bass bar 6 e_197 sustain dot + e_199 (7,,) grouped under one level-1 overbar in beat bucket 3
    const bassBar6Voice = projected.measures[5]!.staves[3]!.voices[0]!;
    const e197 = bassBar6Voice.events.find((e) => e.eventId === "e_197")!;
    expect(e197.primarySlot.overbarLevel).toBe(0);
    expect(e197.primarySlot.digits[0]).toEqual({ degree: 1, octaveOffset: -1, slash: "none" });
    expect(e197.sustainSlots).toHaveLength(1);
    expect(e197.sustainSlots[0]!.overbarLevel).toBe(1);
    expect(bassBar6Voice.overbarGroups).toEqual([
      {
        level: 1,
        startSlotKey: "e_197#1",
        endSlotKey: "e_199#0",
        startOffset: Rational.of(3, 4),
        endOffset: Rational.of(1, 1),
      },
    ]);
  });

  it("handles meter beatUnits, duration matrix, cross-beat separation, rests, chords, triplets, and grace notes (Fixture 2A/2B)", () => {
    const policy = new NotasiOverbarPolicy();
    expect(policy.beatUnitFor({ beats: 4, beatType: 4 })).toEqual(Rational.of(1, 4));
    expect(policy.beatUnitFor({ beats: 3, beatType: 4 })).toEqual(Rational.of(1, 4));
    expect(policy.beatUnitFor({ beats: 2, beatType: 4 })).toEqual(Rational.of(1, 4));
    expect(policy.beatUnitFor({ beats: 6, beatType: 8 })).toEqual(Rational.of(1, 8));
    expect(policy.beatUnitFor({ beats: 3, beatType: 8 })).toEqual(Rational.of(1, 8));
    expect(policy.beatUnitFor({ beats: 2, beatType: 2 })).toEqual(Rational.of(1, 2));

    // Whole note -> 4 slots at level 0; half rest -> 2 rest slots; dotted 16th -> split 1/16 + 1/32
    const scale = MovableDoScale.fromKeySignature({ fifths: -3, mode: "major" });
    const whole = policy.decomposeEventSlots(
      { eventId: "w", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: -1, octave: 4 } },
      Rational.ZERO,
      { beatUnit: Rational.of(1, 4), metricOrigin: Rational.ZERO, scale, isTiedContinuation: false }
    );
    expect(1 + whole.sustainSlots.length).toBe(4);
    expect(whole.primarySlot.overbarLevel).toBe(0);

    const dotted16 = policy.decomposeEventSlots(
      { eventId: "d16", kind: "note", duration: { num: 3, den: 32 }, pitch: { step: "E", alter: -1, octave: 4 } },
      Rational.ZERO,
      { beatUnit: Rational.of(1, 4), metricOrigin: Rational.ZERO, scale, isTiedContinuation: false }
    );
    expect(dotted16.primarySlot.overbarLevel).toBe(2);
    expect(dotted16.sustainSlots[0]!.overbarLevel).toBe(3);
    const d16Groups = policy.groupOverbars([dotted16.primarySlot, ...dotted16.sustainSlots], Rational.of(1, 4), Rational.ZERO);
    expect(d16Groups.map((g) => [g.level, g.startSlotKey, g.endSlotKey])).toEqual([
      [1, "d16#0", "d16#1"],
      [2, "d16#0", "d16#1"],
      [3, "d16#1", "d16#1"],
    ]);

    // 3/16 + 1/16 nested levels 1 and 2
    const dotted8 = policy.decomposeEventSlots(
      { eventId: "d8", kind: "note", duration: { num: 3, den: 16 }, pitch: { step: "E", alter: -1, octave: 4 } },
      Rational.ZERO,
      { beatUnit: Rational.of(1, 4), metricOrigin: Rational.ZERO, scale, isTiedContinuation: false }
    );
    const s16 = policy.decomposeEventSlots(
      { eventId: "s16", kind: "note", duration: { num: 1, den: 16 }, pitch: { step: "F", alter: 0, octave: 4 } },
      Rational.of(3, 16),
      { beatUnit: Rational.of(1, 4), metricOrigin: Rational.ZERO, scale, isTiedContinuation: false }
    );
    const d8Groups = policy.groupOverbars([dotted8.primarySlot, ...dotted8.sustainSlots, s16.primarySlot], Rational.of(1, 4), Rational.ZERO);
    expect(d8Groups.map((g) => [g.level, g.startSlotKey, g.endSlotKey])).toEqual([
      [1, "d8#0", "s16#0"],
      [2, "d8#1", "s16#0"],
    ]);

    // Cross-beat separation mutant killer: 4 eighths -> 2 separate groups
    const eighths: ProjectedSlot[] = [0, 1, 2, 3].map((i) =>
      policy.decomposeEventSlots(
        { eventId: `e${i}`, kind: "note", duration: { num: 1, den: 8 }, pitch: { step: "E", alter: -1, octave: 4 } },
        Rational.of(i, 8),
        { beatUnit: Rational.of(1, 4), metricOrigin: Rational.ZERO, scale, isTiedContinuation: false }
      ).primarySlot
    );
    expect(policy.groupOverbars(eighths, Rational.of(1, 4), Rational.ZERO)).toHaveLength(2);

    // Rests, descending chord order, triplets, and grace note
    const complex = makeSingleBarScore([
      {
        eventId: "e_gr", kind: "note", duration: { num: 0, den: 1 },
        pitch: { step: "F", alter: 0, octave: 4 },
        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
      },
      {
        eventId: "e_ch", kind: "chord", duration: { num: 1, den: 4 },
        pitches: [
          { step: "E", alter: -1, octave: 4 },
          { step: "G", alter: 0, octave: 4 },
          { step: "B", alter: -1, octave: 4 },
        ],
      },
      { eventId: "e_r", kind: "rest", duration: { num: 1, den: 2 } },
      {
        eventId: "e_t1", kind: "note", duration: { num: 1, den: 12 }, pitch: { step: "E", alter: -1, octave: 4 },
        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
      },
      {
        eventId: "e_t2", kind: "note", duration: { num: 1, den: 12 }, pitch: { step: "F", alter: 0, octave: 4 },
        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
      },
      {
        eventId: "e_t3", kind: "note", duration: { num: 1, den: 12 }, pitch: { step: "G", alter: 0, octave: 4 },
        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
      },
    ], { fifths: -3 });
    const proj = projectScoreToNotasiAngka(complex);
    const evs = proj.measures[0]!.staves[0]!.voices[0]!.events;
    expect(evs[0]!.isGrace).toBe(true);
    expect(evs[0]!.primarySlot.duration).toEqual(Rational.ZERO);
    expect(evs[1]!.primarySlot.digits.map((d) => d.degree)).toEqual([5, 3, 1]);
    expect(evs[2]!.sustainSlots).toHaveLength(1);
    expect(evs[2]!.sustainSlots[0]!.kind).toBe("rest");
    expect(proj.measures[0]!.staves[0]!.voices[0]!.overbarGroups).toEqual([
      {
        level: 1,
        startSlotKey: "e_t1#0",
        endSlotKey: "e_t3#0",
        startOffset: Rational.of(3, 4),
        endOffset: Rational.of(1, 1),
      },
    ]);
  });
});

describe("Notasi Angka Parser (AC-3, AC-4)", () => {
  it("parses four-part SATB Abide With Me excerpt deterministically and round-trips through projection (Fixture 3A)", () => {
    const src = [
      "title: Abide With Me",
      "composer: W. H. Monk",
      "do = Eb",
      "time: 4/4",
      "tempo: 96",
      "S: 3 . 3 2 | 1 . 5 . |",
      "L1(S): A- bide with | me; fast |",
      "A: 1 . 7, 7, | 1 . 1 . |",
      "T: 5, . 5, 4, | 3, . 5, . |",
      "B: 1, . 5,, 5,, | 6,, 5,, 3,, . |",
    ].join("\n");

    const r1 = parseNotasiAngka(src);
    const r2 = parseNotasiAngka(src);
    expect(r1.ok).toBe(true);
    expect(JSON.stringify(r1)).toBe(JSON.stringify(r2));
    if (!r1.ok) return;

    expect(validateEngraverInput(r1.score)).toEqual([]);
    for (const id of collectIds(r1.score)) {
      expect(id).toMatch(/^[a-z]+_[1-9][0-9]*$/);
    }
    const cmdTypes = new Set(r1.commands.map((c) => c.type));
    expect(cmdTypes.has("InitEnsemblePreset")).toBe(true);
    expect(cmdTypes.has("PutEvent")).toBe(true);
    expect(cmdTypes.has("SetEventLyrics")).toBe(true);

    const reprojected = projectScoreToNotasiAngka(r1.score);
    expect(reprojected.doKeyLabel).toBe("do = Eb");
    const sopM1 = reprojected.measures[0]!.staves[0]!.voices[0]!.events;
    expect(sopM1.map((e) => e.primarySlot.digits[0]?.degree)).toEqual([3, 3, 2]);
    expect(sopM1[0]!.lyrics[0]).toEqual({ verse: 1, text: "A", syllabic: "begin" });
    expect(sopM1[1]!.lyrics[0]).toEqual({ verse: 1, text: "bide", syllabic: "end" });
  });

  it("supports minor keys, slashes, octaves, cross-bar ties, nested subdivisions, triplets, slurs, barlines, and L1..L4 (Fixture 3B)", () => {
    const src = [
      "do = Eb (la = C)",
      "time: 4/4",
      "M: |: {1 4/ 7\\} 0 :|: (1 2) (1 2 3) (1 (2 3)) (1 (2 (3 4))) | . 1' 1'' 1,, ||",
      "L1(M): One- -two- three four",
      "L2(M): _ second",
      "L3(M): third",
      "L4(M): fourth",
    ].join("\n");
    const res = parseNotasiAngka(src);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(validateEngraverInput(res.score)).toEqual([]);
    expect(res.score.measureMap[0]!.barlineLeft).toBe("repeat-start");
    expect(res.score.measureMap[0]!.barlineRight).toBe("repeat-both");
    expect(res.score.measureMap[2]!.barlineRight).toBe("double");
    expect(res.score.spans.some((s) => s.kind === "tie")).toBe(true);
    expect(res.score.spans.some((s) => s.kind === "slur")).toBe(true);
    const cmdTypes = new Set(res.commands.map((c) => c.type));
    expect(cmdTypes.has("AddSpan")).toBe(true);
    expect(cmdTypes.has("SetBarline")).toBe(true);

    const m1Evs = res.score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
    const m1Ev0 = m1Evs[0]!;
    const m1Ev1 = m1Evs[1]!;
    const m1Ev2 = m1Evs[2]!;
    expect(m1Ev0.kind === "note" && m1Ev0.lyrics).toEqual([
      { verse: 1, text: "One", syllabic: "begin" },
      { verse: 3, text: "third", syllabic: "single" },
      { verse: 4, text: "fourth", syllabic: "single" },
    ]);
    expect(m1Ev1.kind === "note" && m1Ev1.lyrics).toEqual([
      { verse: 1, text: "two", syllabic: "middle" },
      { verse: 2, text: "second", syllabic: "single" },
    ]);
    expect(m1Ev2.kind === "note" && m1Ev2.lyrics).toEqual([
      { verse: 1, text: "three", syllabic: "end" },
    ]);
  });

  it("rejects all malformed inputs, ceiling breaches, prototype keys, and stays linear-time (Cases 4A..4P)", () => {
    const expectFail = (input: string, code: string) => {
      const res = parseNotasiAngka(input);
      expect(res.ok, `Expected failure ${code} for input`).toBe(false);
      if (!res.ok) {
        expect(res.errors.some((e) => e.code === code), `Got ${JSON.stringify(res.errors)}`).toBe(true);
        expect(res.errors[0]!.line).toBeGreaterThanOrEqual(1);
        expect(res.errors[0]!.column).toBeGreaterThanOrEqual(1);
        expect(res.errors[0]!.message.length).toBeGreaterThan(0);
      }
    };

    expectFail("do = C\ntime: 4/4\nM: 1 2 3 |", "ErrMeasureCapacity"); // 4A
    expectFail("do = C\ntime: 4/4\nM: 1 2 3 4 5 |", "ErrMeasureCapacity"); // 4B
    expectFail("do = H\nM: 1 2 3 4 |", "ErrInvalidHeader"); // 4C
    const badTok = parseNotasiAngka("do = C\nM: 1 2 8 4 |"); // 4D
    expect(badTok.ok).toBe(false);
    if (!badTok.ok) {
      expect(badTok.errors[0]!.code).toBe("ErrSyntax");
      expect(badTok.errors[0]!.column).toBe(8);
    }
    expectFail("do = C\nM: (1 2 3 4 |", "ErrSyntax"); // 4E paren
    expectFail("do = C\nM: {1 2 3 4 |", "ErrSyntax"); // 4E brace
    expectFail("do = C\nM: . 2 3 4 |", "ErrSyntax"); // 4F
    expectFail(" ".repeat(65_537), "ErrInputLimitExceeded"); // 4G
    expectFail("\n".repeat(2_001), "ErrInputLimitExceeded"); // 4H
    expectFail("do = C\nM: ((((1)))) 2 3 4 |", "ErrBeamDepth"); // 4I
    const thirteenValidParts = ["S", "A", "T", "B", "M", "S1", "S2", "A1", "A2", "T1", "T2", "B1", "B2"]
      .map((tag) => `${tag}: 1 2 3 4 |`)
      .join("\n");
    expectFail(`do = C\n${thirteenValidParts}`, "ErrInputLimitExceeded"); // 4J
    expectFail(`do = C\nM: ${"1 2 3 4 | ".repeat(257)}`, "ErrInputLimitExceeded"); // 4K
    const tooManyEvents = `(${"1 ".repeat(65).trim()}) 2 3 4 |`;
    expectFail(`do = C\nM: ${tooManyEvents}`, "ErrInputLimitExceeded"); // 4L
    expectFail("do = C\nM: 1 2 3 4 |\nL5: oops", "ErrInvalidHeader"); // 4M
    expectFail("do = C\nM: 1'''''' 2 3 4 |", "ErrPitchRange"); // 4N high
    expectFail("do = C\nM: 1,,,,, 2 3 4 |", "ErrPitchRange"); // 4N low
    expectFail("__proto__: 1 2 3 4 |\nconstructor: 1 2 3 4 |", "ErrUnknownPart"); // 4O
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    // 4P ReDoS / linear-time guard: 60,000 chars completes well under 200ms
    const payload = `do = C\nM: ${"1 2 3 4 | ".repeat(5_990)}`;
    const start = performance.now();
    const res = parseNotasiAngka(payload.slice(0, 60_000));
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(200);
    expect(res.ok).toBe(false);
  });
});
