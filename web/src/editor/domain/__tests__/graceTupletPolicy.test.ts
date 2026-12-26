import { describe, expect, it } from "vitest";
import type { ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { CursorPosition } from "../cursor";
import { GraceTupletBadgeSpec, GraceTupletPolicy } from "../graceTupletPolicy";
import { Selection2D } from "../selection2d";

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Grace & Tuplet Test", composer: "" },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
      },
    ],
    parts: [
      {
        partId: "p1",
        name: "Melody",
        shortName: "M",
        role: "melody",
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
                    events: [
                      {
                        eventId: "e_acc",
                        kind: "note",
                        duration: { num: 0, den: 1 },
                        pitch: { step: "D", alter: 0, octave: 4 },
                        grace: { kind: "acciaccatura", displayDuration: { num: 1, den: 8 } },
                      },
                      {
                        eventId: "e_n1",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "C", alter: 0, octave: 4 },
                      },
                      {
                        eventId: "e_n2",
                        kind: "note",
                        duration: { num: 1, den: 12 },
                        pitch: { step: "E", alter: 0, octave: 4 },
                        tuplet: { groupId: "tup_1", actualNotes: 3, normalNotes: 2, writtenDuration: { num: 1, den: 8 } },
                      },
                      {
                        eventId: "e_r1",
                        kind: "rest",
                        duration: { num: 2, den: 3 },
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
    spans: [],
  };
}

describe("GraceTupletPolicy & GraceTupletBadgeSpec", () => {
  it("formats grace:acc, grace:unacc, and tuplet M:N badges", () => {
    const score = makeScore();
    const evs = score.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
    expect(GraceTupletBadgeSpec.fromEvent(evs[0]!).format()).toBe("grace:acc");
    expect(
      GraceTupletBadgeSpec.fromEvent({
        eventId: "e_app",
        kind: "note",
        duration: { num: 0, den: 1 },
        pitch: { step: "D", alter: 0, octave: 4 },
        grace: { kind: "appoggiatura", displayDuration: { num: 1, den: 8 } },
      }).format(),
    ).toBe("grace:unacc");
    expect(GraceTupletBadgeSpec.fromEvent(evs[2]!).format()).toBe("tuplet 3:2");
    expect(GraceTupletBadgeSpec.fromEvent(evs[1]!).isEmpty()).toBe(true);
    expect(GraceTupletBadgeSpec.fromEvent(null).isEmpty()).toBe(true);
  });

  it("synthesizes InsertGraceNote with diatonic pitch above note and pitchInput on rest", () => {
    const score = makeScore();
    const noteCursor = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.ZERO);
    const cmdNote = GraceTupletPolicy.buildCommand(
      { type: "InsertGraceNote", kind: "acciaccatura" },
      score,
      noteCursor,
      null,
      null,
    );
    expect(cmdNote).toEqual({
      type: "InsertGraceNote",
      partId: "p1",
      staffId: "s1",
      measureId: "m1",
      voiceId: "v1",
      targetEventId: "e_n1",
      kind: "acciaccatura",
      displayDuration: { num: 1, den: 8 },
      pitch: { step: "D", alter: 0, octave: 4 },
    });

    const restSel = Selection2D.single(score, "e_r1");
    const cmdRest = GraceTupletPolicy.buildCommand(
      { type: "InsertGraceNote", kind: "appoggiatura" },
      score,
      noteCursor,
      restSel,
      null,
    );
    expect(cmdRest).toMatchObject({
      type: "InsertGraceNote",
      targetEventId: "e_r1",
      kind: "appoggiatura",
      pitchInput: { step: "C" },
    });
  });

  it("rejects invalid ToggleGraceSlash, nested ApplyTuplet, and non-tuplet RemoveTuplet (F-12N3)", () => {
    const score = makeScore();
    const metricCursor = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.ZERO);
    const graceCursor = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.ZERO, "e_acc");
    const tupletSel = Selection2D.single(score, "e_n2");

    // ToggleGraceSlash rejects non-grace note, accepts grace note
    expect(GraceTupletPolicy.buildCommand({ type: "ToggleGraceSlash" }, score, metricCursor, null, null)).toBeNull();
    expect(GraceTupletPolicy.buildCommand({ type: "ToggleGraceSlash" }, score, graceCursor, null, null)).toEqual({
      type: "ToggleGraceSlash",
      measureId: "m1",
      voiceId: "v1",
      eventId: "e_acc",
    });

    // ApplyTuplet rejects grace note and existing tuplet member, accepts metric note
    expect(GraceTupletPolicy.buildCommand({ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 }, score, graceCursor, null, null)).toBeNull();
    expect(GraceTupletPolicy.buildCommand({ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 }, score, metricCursor, tupletSel, null)).toBeNull();
    expect(GraceTupletPolicy.buildCommand({ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 }, score, metricCursor, null, null)).toEqual({
      type: "ApplyTuplet",
      measureId: "m1",
      voiceId: "v1",
      eventId: "e_n1",
      actualNotes: 3,
      normalNotes: 2,
    });

    // RemoveTuplet rejects non-tuplet, accepts tuplet member
    expect(GraceTupletPolicy.buildCommand({ type: "RemoveTuplet" }, score, metricCursor, null, null)).toBeNull();
    expect(GraceTupletPolicy.buildCommand({ type: "RemoveTuplet" }, score, metricCursor, tupletSel, null)).toEqual({
      type: "RemoveTuplet",
      measureId: "m1",
      voiceId: "v1",
      groupId: "tup_1",
    });
  });

  it("reconciles cursor and selection cleanly after grace insert or tuplet removal", () => {
    const score = makeScore();
    const metricCursor = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.ZERO);
    const recGrace = GraceTupletPolicy.reconcileAfterDispatch(score, metricCursor, null, "e_acc", null);
    expect(recGrace.cursor.eventId).toBe("e_acc");
    expect(recGrace.lastEnteredEventId).toBe("e_acc");

    const preDeleteScore: ScoreDTO = {
      ...score,
      parts: score.parts.map((p) => ({
        ...p,
        staves: p.staves.map((st) => ({
          ...st,
          measures: st.measures.map((m) => ({
            ...m,
            voices: m.voices.map((v) => ({
              ...v,
              events: [
                ...v.events,
                { eventId: "e_deleted_tuplet_rest", kind: "rest" as const, duration: { num: 1, den: 12 } },
              ],
            })),
          })),
        })),
      })),
    };
    const danglingSel = Selection2D.single(preDeleteScore, "e_deleted_tuplet_rest");
    expect(danglingSel).not.toBeNull();
    const recFallback = GraceTupletPolicy.reconcileAfterDispatch(
      score,
      metricCursor,
      danglingSel,
      undefined,
      "e_deleted_tuplet_rest",
    );
    expect(recFallback.cursor.eventId).toBeNull();
    expect(recFallback.lastEnteredEventId).toBe("e_n1");
    expect(recFallback.selection?.primaryEventId).toBe("e_n1");
  });
});
