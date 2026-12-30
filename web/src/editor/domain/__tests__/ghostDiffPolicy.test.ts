import { describe, expect, it } from "vitest";
import { Rational, type HistoryMeta, type RenderedScore, type ScoreDTO } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import { BeatDiffKey, EMPTY_GHOST_DIFF_PAGE_OVERLAY, GhostDiffPolicy } from "../ghostDiffPolicy";

const HIST: HistoryMeta = { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false };

function makePairScores(): { readonly original: ScoreDTO; readonly proposed: ScoreDTO } {
  const original: ScoreDTO = {
    schemaVersion: "2.0",
    nextId: 50,
    metadata: { title: "Demo", composer: "A" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 96 } },
      { measureId: "m2", index: 1, timeSignature: { beats: 4, beatType: 4 } },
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
                      { eventId: "old_1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "F", alter: 0, octave: 4 } },
                      { eventId: "old_2", kind: "rest", duration: { num: 1, den: 4 } },
                      { eventId: "old_3", kind: "rest", duration: { num: 1, den: 2 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [{ voiceId: "v_s2", events: [{ eventId: "old_4", kind: "rest", duration: { num: 1, den: 1 } }] }],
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
            clef: "bass",
            measures: [
              {
                measureId: "m1",
                voices: [{ voiceId: "v_a1", events: [{ eventId: "old_5", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_a2",
                    events: [
                      { eventId: "old_6", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 3 } },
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

  // Every eventId is freshly regenerated!
  const proposed: ScoreDTO = {
    ...original,
    metadata: { title: "Demo", composer: "B" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 112 } },
      { measureId: "m2", index: 1, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m3", index: 2, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m4", index: 3, timeSignature: { beats: 4, beatType: 4 } },
    ],
    parts: [
      {
        ...original.parts[0]!,
        staves: [
          {
            staffId: "s_s",
            clef: "treble",
            measures: [
              {
                measureId: "m1",
                voices: [
                  {
                    voiceId: "v_s1_new",
                    events: [
                      // modified F4 -> A4 at beat 0
                      { eventId: "new_1", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "A", alter: 0, octave: 4 } },
                      // added C5 at beat 1/4
                      { eventId: "new_2", kind: "note", duration: { num: 1, den: 4 }, pitch: { step: "C", alter: 0, octave: 5 } },
                      { eventId: "new_3", kind: "rest", duration: { num: 1, den: 2 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [{ voiceId: "v_s2_new", events: [{ eventId: "new_4", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
              {
                measureId: "m3",
                voices: [{ voiceId: "v_s3_new", events: [{ eventId: "new_m3", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
              {
                measureId: "m4",
                voices: [{ voiceId: "v_s4_new", events: [{ eventId: "new_m4", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
            ],
          },
        ],
      },
      {
        ...original.parts[1]!,
        staves: [
          {
            staffId: "s_a",
            clef: "bass",
            measures: [
              {
                measureId: "m1",
                voices: [{ voiceId: "v_a1_new", events: [{ eventId: "new_5", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
              {
                measureId: "m2",
                // removed pitched note -> rest
                voices: [{ voiceId: "v_a2_new", events: [{ eventId: "new_6", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
              {
                measureId: "m3",
                voices: [{ voiceId: "v_a3_new", events: [{ eventId: "new_a3", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
              {
                measureId: "m4",
                voices: [{ voiceId: "v_a4_new", events: [{ eventId: "new_a4", kind: "rest", duration: { num: 1, den: 1 } }] }],
              },
            ],
          },
        ],
      },
    ],
  };
  return { original, proposed };
}

function makeMultiSystemRendered(): RenderedScore {
  return {
    pages: [{ pageIndex: 0, viewBox: "0 0 1000 500", width: 1000, height: 500, svgMarkup: "<svg/>" }],
    events: new Map([
      [
        "old_1",
        {
          eventId: "old_1", partId: "p_s", staffId: "s_s", voiceId: "v_s1", measureId: "m1",
          staffN: 1, layerN: 1, pageIndex: 0, systemIndex: 0,
          bbox: { x: 100, y: 40, width: 20, height: 20 }, anchorX: 110, noteheadCenterY: 70, staffTop: 40, staffBottom: 80,
        },
      ],
      [
        "old_6",
        {
          eventId: "old_6", partId: "p_a", staffId: "s_a", voiceId: "v_a2", measureId: "m2",
          staffN: 2, layerN: 1, pageIndex: 0, systemIndex: 1,
          bbox: { x: 120, y: 310, width: 20, height: 20 }, anchorX: 130, noteheadCenterY: 320, staffTop: 300, staffBottom: 340,
        },
      ],
    ]),
    measures: new Map([
      [
        "m1",
        {
          measureId: "m1", measureNumber: 1, pageIndex: 0, systemIndex: 0,
          bbox: { x: 60, y: 40, width: 300, height: 120 }, contentStartX: 80, contentEndX: 340,
          mNumBBox: null, staffTop: 40, staffBottom: 160,
        },
      ],
      [
        "m2",
        {
          measureId: "m2", measureNumber: 2, pageIndex: 0, systemIndex: 1,
          bbox: { x: 60, y: 220, width: 300, height: 120 }, contentStartX: 80, contentEndX: 340,
          mNumBBox: null, staffTop: 220, staffBottom: 340,
        },
      ],
    ]),
    staves: [
      { partId: "p_s", staffId: "s_s", staffN: 1, pageIndex: 0, systemIndex: 0, staffTop: 40, staffBottom: 80, leftX: 60, rightX: 360 },
      { partId: "p_a", staffId: "s_a", staffN: 2, pageIndex: 0, systemIndex: 0, staffTop: 120, staffBottom: 160, leftX: 60, rightX: 360 },
      { partId: "p_s", staffId: "s_s", staffN: 1, pageIndex: 0, systemIndex: 1, staffTop: 220, staffBottom: 260, leftX: 60, rightX: 360 },
      { partId: "p_a", staffId: "s_a", staffN: 2, pageIndex: 0, systemIndex: 1, staffTop: 300, staffBottom: 340, leftX: 60, rightX: 360 },
    ],
    systems: [],
    staffNByStaffId: new Map([["s_s", 1], ["s_a", 2]]),
    renderDurationMs: 2,
  };
}

describe("GhostDiffPolicy (FIX-AC7-01..03, AC-9)", () => {
  it("classifies added/modified/removed by exact Rational beat key ignoring fresh eventIds and rests", () => {
    const { original, proposed } = makePairScores();
    const diff = GhostDiffPolicy.computeDiff(
      original, proposed, { kind: "full-score", scoreJson: JSON.stringify(proposed), score: proposed }, [], true,
    );
    expect(diff.summary.modifiedCount).toBe(1);
    expect(diff.summary.addedCount).toBe(1);
    expect(diff.summary.removedCount).toBe(1);
    expect(diff.summary.appendedMeasureCount).toBe(2);
    expect(diff.summary.tempoChange).toEqual({ fromBpm: 96, toBpm: 112 });
    expect(diff.summary.metadataChanged).toBe(true);
    expect(diff.replacesUndoHistoryHint).toBe(true);
    expect(diff.auditionTrack).toBe("original");

    const k1 = BeatDiffKey.create({ partId: "p_s", staffId: "s_s", measureId: "m1", voiceSlot: 0, offset: Rational.of(1, 4), graceOrdinal: 0 });
    const k2 = BeatDiffKey.create({ partId: "p_s", staffId: "s_s", measureId: "m1", voiceSlot: 0, offset: Rational.of(2, 8), graceOrdinal: 0 });
    expect(k1.equals(k2)).toBe(true);
  });

  it("projects multi-system StaffHitBox by (staffId, pageIndex, systemIndex) with clef-aware ledger lines and +N bars stub", () => {
    const { original, proposed } = makePairScores();
    const diff = GhostDiffPolicy.computeDiff(
      original, proposed, { kind: "commands", commands: [{ type: "SetTempo", bpm: 112 }] }, [], false,
    );
    const rendered = makeMultiSystemRendered();
    const overlay = GhostDiffPolicy.projectToPage(diff, original, proposed, rendered, 0);

    expect(overlay.markers).toHaveLength(3);
    const sys1Removed = overlay.markers.find((m) => m.status === "removed")!;
    // Must land on system 1 bass staff [300..340], never system 0 [120..160]!
    expect(sys1Removed.cy).toBeGreaterThanOrEqual(290);
    expect(sys1Removed.cy).toBeLessThanOrEqual(340);

    // Bass clef C3 is inside staff (no ledger lines); let's also confirm null short-circuit
    expect(GhostDiffPolicy.projectToPage(null, original, proposed, rendered, 0)).toBe(EMPTY_GHOST_DIFF_PAGE_OVERLAY);

    // +2 bars stub rendered after m2 (final original measure)
    expect(overlay.appendedStub).not.toBeNull();
    expect(overlay.appendedStub?.label).toBe("+2 bars");
    expect(overlay.appendedStub?.x).toBe(350);
  });

  it("emits ledger lines above treble staff and below bass staff, and handles removed measures", () => {
    const { original } = makePairScores();
    const proposed: ScoreDTO = {
      ...original,
      measureMap: [original.measureMap[0]!],
      parts: [
        {
          ...original.parts[0]!,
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
                        // A5 needs ledger line above treble staff (F5 = 38, A5 = 40)
                        { eventId: "hi", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "A", alter: 0, octave: 5 } },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          ...original.parts[1]!,
          staves: [{ staffId: "s_a", clef: "bass", measures: [original.parts[1]!.staves[0]!.measures[0]!] }],
        },
      ],
    };
    const diff = GhostDiffPolicy.computeDiff(
      original, proposed, { kind: "commands", commands: [{ type: "DeleteMeasure", measureId: "m2" }] }, [], false,
    );
    const overlay = GhostDiffPolicy.projectToPage(diff, original, proposed, makeMultiSystemRendered(), 0);
    const highNote = overlay.markers.find((m) => m.status === "modified")!;
    expect(highNote.ledgerLines.length).toBeGreaterThanOrEqual(1);
    expect(overlay.removedMeasures).toHaveLength(1);
    expect(overlay.removedMeasures[0]?.measureId).toBe("m2");
  });

  it("toggles audition track and emits TeardownGhostDiffAudio strictly before commit", () => {
    const { original, proposed } = makePairScores();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: original, history: HIST, diagnostics: [] });
    const diff = GhostDiffPolicy.computeDiff(
      original, proposed, { kind: "commands", commands: [{ type: "SetTempo", bpm: 112 }] }, [], true,
    );
    const withDiff = { ...session.snapshot(), ghostDiff: diff };

    const toggled = GhostDiffPolicy.applyAction({ type: "ToggleGhostAudition" }, withDiff);
    expect(toggled.state.ghostDiff?.auditionTrack).toBe("proposed");
    expect(toggled.effects[0]).toEqual({ type: "SyncGhostAuditionTrack", track: "proposed" });

    const cancelled = GhostDiffPolicy.applyAction({ type: "CancelGhostDiff" }, toggled.state);
    expect(cancelled.state.ghostDiff).toBeNull();
    expect(cancelled.effects[0]).toEqual({ type: "TeardownGhostDiffAudio" });

    const accepted = GhostDiffPolicy.applyAction({ type: "AcceptGhostDiff" }, toggled.state);
    expect(accepted.state.ghostDiff).toBeNull();
    expect(accepted.effects[0]).toEqual({ type: "TeardownGhostDiffAudio" });
    expect(accepted.effects[1]).toMatchObject({ type: "CommitGhostCommands" });
  });
});
