import { describe, expect, it } from "vitest";
import type { EventDTO, ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { CursorPosition } from "../cursor";
import { ExpressionBadgeSpec, ExpressionPolicy, ExpressionTargetSet } from "../expressionPolicy";
import { Selection2D } from "../selection2d";

function makeExprScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Expr Test", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p1",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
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
                        eventId: "e_n1",
                        kind: "note",
                        duration: { num: 1, den: 4 },
                        pitch: { step: "C", alter: 0, octave: 4 },
                        articulations: ["staccato"],
                        fermata: "normal",
                        ornaments: ["trill"],
                      },
                      {
                        eventId: "e_ch",
                        kind: "chord",
                        duration: { num: 1, den: 4 },
                        pitches: [
                          { step: "E", alter: 0, octave: 4 },
                          { step: "G", alter: 0, octave: 4 },
                        ],
                      },
                      {
                        eventId: "e_r1",
                        kind: "rest",
                        duration: { num: 1, den: 4 },
                      },
                      {
                        eventId: "e_r2",
                        kind: "rest",
                        duration: { num: 1, den: 4 },
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        partId: "p2",
        name: "Alto",
        shortName: "A",
        role: "alto",
        staves: [
          {
            staffId: "s2",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v2",
                    events: [{ eventId: "e_a1", kind: "rest", duration: { num: 1, den: 1 } }],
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

describe("ExpressionPolicy, ExpressionTargetSet & ExpressionBadgeSpec", () => {
  it("formats canonical HUD badges in deterministic order", () => {
    const score = makeExprScore();
    const noteEv = CursorPosition.findEventById(score, "e_n1")!.event;
    expect(ExpressionBadgeSpec.fromEvent(noteEv).tokens()).toEqual(["stacc", "fermata", "trill"]);
    expect(ExpressionBadgeSpec.fromEvent(noteEv).format()).toBe("stacc, fermata, trill");

    const angledRest: EventDTO = { eventId: "r_ang", kind: "rest", duration: { num: 1, den: 4 }, fermata: "angled" };
    expect(ExpressionBadgeSpec.fromEvent(angledRest).format()).toBe("fermata (angled)");

    const squareNote: EventDTO = {
      eventId: "n_sq",
      kind: "note",
      duration: { num: 1, den: 4 },
      pitch: { step: "C", alter: 0, octave: 4 },
      articulations: ["accent", "marcato", "tenuto"],
      fermata: "square",
      ornaments: ["turn", "mordent"],
    };
    expect(ExpressionBadgeSpec.fromEvent(squareNote).format()).toBe(
      "acc, marc, ten, fermata (square), turn, mordent",
    );
    expect(ExpressionBadgeSpec.fromEvent(null).isEmpty()).toBe(true);
    expect(ExpressionTargetSet.empty().allHaveArticulation("staccato")).toBe(false);
    expect(ExpressionTargetSet.empty().allHaveFermata()).toBe(false);
    expect(ExpressionTargetSet.empty().allHaveOrnament("trill")).toBe(false);
  });

  it("targets lastEnteredEventId in NoteEntry (including trailing auto-rest and ghost end)", () => {
    const score = makeExprScore();
    const cursorOnRest = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.fromFraction({ num: 1, den: 2 }));

    expect(
      ExpressionPolicy.buildCommand(
        { type: "ToggleArticulation", articulation: "accent" },
        score,
        cursorOnRest,
        null,
        "e_n1",
      ),
    ).toEqual({
      type: "ToggleArticulation",
      measureId: "m1",
      voiceId: "v1",
      eventId: "e_n1",
      articulation: "accent",
    });

    // Fermata (H) immediately after entering a note targets lastEnteredEventId, NOT trailing rest.
    expect(
      ExpressionPolicy.buildCommand(
        { type: "ToggleFermata" },
        score,
        cursorOnRest,
        null,
        "e_n1",
      ),
    ).toEqual({
      type: "SetFermata",
      measureId: "m1",
      voiceId: "v1",
      eventId: "e_n1",
      fermata: null,
    });

    // Ghost-end cursor after last bar still targets lastEnteredEventId.
    const ghostTargets = ExpressionPolicy.resolveTargets(
      score,
      CursorPosition.ghostEnd(),
      null,
      "e_ch",
      false,
    );
    expect(ghostTargets.primary()?.event.eventId).toBe("e_ch");

    // Stepping to another staff (s2) stops matching s1's lastEnteredEventId and resolves s2's rest.
    const altoCursor = CursorPosition.slot("p2", "s2", 0, "v2", "m1", Rational.ZERO);
    expect(ExpressionPolicy.resolveHudEvent(score, altoCursor, null, "e_n1")?.eventId).toBe("e_a1");
  });

  it("never falls back from rest-only Selection2D to lastEnteredEventId on pitched expressions", () => {
    const score = makeExprScore();
    const restSel = Selection2D.single(score, "e_r1");
    const cursor = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.fromFraction({ num: 1, den: 2 }));

    expect(
      ExpressionPolicy.buildCommand(
        { type: "ToggleArticulation", articulation: "staccato" },
        score,
        cursor,
        restSel,
        "e_n1",
      ),
    ).toBeNull();
    expect(
      ExpressionPolicy.buildCommand(
        { type: "ToggleOrnament", ornament: "trill" },
        score,
        cursor,
        restSel,
        "e_n1",
      ),
    ).toBeNull();

    // Fermata IS allowed on selected rest.
    expect(
      ExpressionPolicy.buildCommand({ type: "ToggleFermata" }, score, cursor, restSel, "e_n1"),
    ).toEqual({
      type: "SetFermata",
      measureId: "m1",
      voiceId: "v1",
      eventId: "e_r1",
      fermata: "normal",
    });
  });

  it("emits uniform BatchCommand on mixed multi-event selections (toggle missing ON, all-present OFF)", () => {
    const score = makeExprScore();
    const cursor = CursorPosition.slot("p1", "s1", 0, "v1", "m1", Rational.ZERO);
    const mixedSel = Selection2D.single(score, "e_n1")!.extendHorizontal(score, 1);

    // e_n1 has staccato, e_ch does not -> only e_ch is toggled ON uniformly.
    const staccCmd = ExpressionPolicy.buildCommand(
      { type: "ToggleArticulation", articulation: "staccato" },
      score,
      cursor,
      mixedSel,
      null,
    );
    expect(staccCmd).toEqual({
      type: "ToggleArticulation",
      measureId: "m1",
      voiceId: "v1",
      eventId: "e_ch",
      articulation: "staccato",
    });

    // Neither has tenuto -> BatchCommand adds tenuto to both.
    const tenCmd = ExpressionPolicy.buildCommand(
      { type: "ToggleArticulation", articulation: "tenuto" },
      score,
      cursor,
      mixedSel,
      null,
    );
    expect(tenCmd).toEqual({
      type: "BatchCommand",
      label: "Toggle tenuto",
      commands: [
        { type: "ToggleArticulation", measureId: "m1", voiceId: "v1", eventId: "e_n1", articulation: "tenuto" },
        { type: "ToggleArticulation", measureId: "m1", voiceId: "v1", eventId: "e_ch", articulation: "tenuto" },
      ],
    });

    // e_n1 has fermata, e_ch does not -> BatchCommand sets normal on both.
    const fermCmd = ExpressionPolicy.buildCommand(
      { type: "ToggleFermata" },
      score,
      cursor,
      mixedSel,
      null,
    );
    expect(fermCmd).toEqual({
      type: "BatchCommand",
      label: "Set fermata",
      commands: [
        { type: "SetFermata", measureId: "m1", voiceId: "v1", eventId: "e_n1", fermata: "normal" },
        { type: "SetFermata", measureId: "m1", voiceId: "v1", eventId: "e_ch", fermata: "normal" },
      ],
    });
  });
});
