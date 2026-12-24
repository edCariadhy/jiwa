import { describe, expect, it } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";

const CLEAN_HIST: HistoryMeta = {
  revision: 1,
  cleanRevision: 1,
  isDirty: false,
  canUndo: false,
  canRedo: false,
};

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 50,
    metadata: { title: "Abide With Me", composer: "W. H. Monk" },
    measureMap: [
      {
        measureId: "m1",
        index: 0,
        timeSignature: { beats: 4, beatType: 4 },
        keySignature: { fifths: 0, mode: "major" },
        tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 },
      },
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
            ],
          },
        ],
      },
    ],
    spans: [],
  };
}

describe("EditorSession Aggregate Root Reducer", () => {
  it("supports Hot Edit-While-Playing without stopping transport (AC-14)", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    const playRes = session.applyAction({ type: "PlayToggle" });
    expect(playRes.state.transport).toBe("Playing");
    expect(playRes.effects.some((e) => e.type === "SyncUnlockAudio")).toBe(true);

    // Edit while Playing
    const editRes = session.applyAction({ type: "EnterPitch", step: "C" });
    expect(editRes.effects.some((e) => e.type === "StopPlayback")).toBe(false);
    expect(editRes.effects.some((e) => e.type === "DispatchCommand")).toBe(true);

    const doneRes = session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score,
      history: { ...CLEAN_HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_s1",
    });
    expect(doneRes.state.transport).toBe("Playing");
    expect(doneRes.effects.some((e) => e.type === "CompileAndHotSwapPlan")).toBe(true);
  });

  it("cancels stale Paused playhead before dispatching Arrange edits", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });
    session.applyAction({ type: "PlayToggle" });
    session.applyAction({ type: "PlayToggle" });
    expect(session.snapshot().transport).toBe("Paused");

    const editRes = session.applyAction({ type: "EnterPitch", step: "D" });
    expect(editRes.state.transport).toBe("Stopped");
    expect(editRes.effects[0]?.type).toBe("StopPlayback");
  });

  it("enforces Shadow Rhythm adoption on Alto rest and Voicing Transform with PedalLock (AC-8, AC-9)", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Step down to Alto
    session.applyAction({ type: "StepStaff", delta: 1 });
    expect(session.snapshot().cursor.staffId).toBe("s_a");

    // EnterPitch adopts Soprano's 1/2 duration
    const putRes = session.applyAction({ type: "EnterPitch", step: "E" });
    const dispatchEff = putRes.effects.find((e) => e.type === "DispatchCommand");
    expect(dispatchEff?.type).toBe("DispatchCommand");
    if (dispatchEff?.type === "DispatchCommand" && dispatchEff.command.type === "PutEvent") {
      expect(dispatchEff.command.duration).toEqual({ num: 1, den: 2 });
      expect(dispatchEff.command.autoTie).toBe(true);
    }

    // Select vertical slice and apply voicing transform with pedalLock
    session.applyAction({ type: "TogglePedalLock" });
    session.applyAction({ type: "SelectVerticalSlice" });
    const voiceRes = session.applyAction({ type: "ApplyVoicing", kind: "invert-up" });
    const voiceEff = voiceRes.effects.find((e) => e.type === "DispatchCommand");
    expect(voiceEff?.type).toBe("DispatchCommand");
    if (voiceEff?.type === "DispatchCommand" && voiceEff.command.type === "ApplyVoicingTransform") {
      expect(voiceEff.command.pedalLock).toBe(true);
      expect(Rational.fromFraction(voiceEff.command.offset).equals(Rational.ZERO)).toBe(true);
    }
  });

  it("enforces ReadOnlyHashLock in Rehearse until ForkToArrange (AC-17)", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({
      type: "BootSucceeded",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      linkParams: { mode: "rehearse", focus: "a", loop: { startBar: 1, endBar: 1 }, rate: 0.8 },
    });
    expect(session.snapshot().posture).toBe("rehearse");
    expect(session.snapshot().rehearsal.readOnlyHashLock).toBe(true);

    // Mutating action blocked
    const blockedEdit = session.applyAction({ type: "EnterPitch", step: "C" });
    expect(blockedEdit.effects.some((e) => e.type === "DispatchCommand")).toBe(false);

    // TogglePosture blocked while hash-locked
    const blockedToggle = session.applyAction({ type: "TogglePosture" });
    expect(blockedToggle.state.posture).toBe("rehearse");

    // ForkToArrange unlocks
    const forked = session.applyAction({ type: "ForkToArrange" });
    expect(forked.state.posture).toBe("arrange");
    expect(forked.state.rehearsal.readOnlyHashLock).toBe(false);
    expect(forked.effects.some((e) => e.type === "ClearLocationHash")).toBe(true);
  });

  it("preserves active score and cursor 100% untouched on ErrBarOverflow / DslSyntaxError (AC-20)", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });
    const beforeCursor = session.snapshot().cursor;

    const failRes = session.applyAction({
      type: "DispatchFailed",
      error: { code: "ErrDslSyntax", message: "Unexpected token" },
      dslError: { column: 3, token: "??", message: "Unexpected token" },
    });
    expect(failRes.state.score).toBe(score);
    expect(failRes.state.cursor.equals(beforeCursor)).toBe(true);
    expect(failRes.state.dslError?.token).toBe("??");
  });

  it("supports idempotent SetPosture, NoteEntry/GhostEnd target continuity, and SaveSucceeded dirty clear", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Idempotent SetPosture("arrange") stays in arrange
    const same = session.applyAction({ type: "SetPosture", posture: "arrange" });
    expect(same.state.posture).toBe("arrange");

    // Enter note so lastEnteredEventId is set, then transpose/delete/accidental in NoteEntry (selection=null)
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score,
      history: { ...CLEAN_HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_s1",
    });

    const trans = session.applyAction({ type: "TransposeSelection", octaves: 1 });
    expect(trans.effects.some((e) => e.type === "DispatchCommand" && e.command.type === "TransposeEvent" && e.command.eventId === "e_s1")).toBe(true);

    const acc = session.applyAction({ type: "SetAccidental", alter: 1 });
    expect(acc.effects.some((e) => e.type === "DispatchCommand" && e.command.type === "SetEventAccidental" && e.command.eventId === "e_s1")).toBe(true);

    const del = session.applyAction({ type: "DeleteSelection" });
    expect(del.effects.some((e) => e.type === "DispatchCommand" && e.command.type === "DeleteEvent" && e.command.eventId === "e_s1")).toBe(true);

    const saved = session.applyAction({ type: "SaveSucceeded", history: CLEAN_HIST });
    expect(saved.state.history.isDirty).toBe(false);
    expect(saved.effects.some((e) => e.type === "SyncUnloadGuard" && !e.isDirty)).toBe(true);
  });
});
