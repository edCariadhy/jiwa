import { describe, expect, it } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import { KeyIntentPolicy } from "../keyIntentPolicy";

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
    const announce = blockedToggle.effects.find((e) => e.type === "AnnouncePolite");
    expect(announce?.type).toBe("AnnouncePolite");
    if (announce?.type === "AnnouncePolite") {
      expect(announce.message).toContain("Edit copy");
      expect(announce.message).not.toContain("Fork to Arrange");
    }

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

  it("keeps errorBanner and warnings independent across DismissError, DismissWarnings, load, preset, edit, and boot (FX-9.4–FX-9.7)", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    const w1 = { code: "WarnUnclosedSpan" as const, measureNumber: 1, element: "dynamic", message: "Deferred dynamic" };
    const w2 = { code: "WarnUnclosedSpan" as const, measureNumber: 2, element: "wedge", message: "Unclosed wedge" };

    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Load with warnings clears any prior errorBanner and sets warnings (FX-9.6)
    session.applyAction({ type: "DispatchFailed", error: { code: "ErrUnsupportedMusicXML", message: "Old error" } });
    const loaded = session.applyAction({
      type: "DispatchSucceeded",
      origin: "load",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      warnings: [w1, w2],
    });
    expect(loaded.state.errorBanner).toBeNull();
    expect(loaded.state.warnings).toEqual([w1, w2]);

    // Edit preserves unread import warnings
    const edited = session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score,
      history: { ...CLEAN_HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_s1",
    });
    expect(edited.state.warnings).toEqual([w1, w2]);

    // Both active -> DismissError clears errorBanner & overflowActive while preserving warnings (FX-9.4)
    session.applyAction({ type: "DispatchFailed", error: { code: "ErrBarOverflow", message: "Bar full" } });
    expect(session.snapshot().overflowActive).toBe(true);
    const dismissErr = session.applyAction({ type: "DismissError" });
    expect(dismissErr.state.errorBanner).toBeNull();
    expect(dismissErr.state.overflowActive).toBe(false);
    expect(dismissErr.state.warnings).toEqual([w1, w2]);

    // Both active -> DismissWarnings clears warnings while preserving errorBanner & overflowActive (FX-9.5)
    session.applyAction({ type: "DispatchFailed", error: { code: "ErrBarOverflow", message: "Bar full again" } });
    const dismissWarn = session.applyAction({ type: "DismissWarnings" });
    expect(dismissWarn.state.warnings).toEqual([]);
    expect(dismissWarn.state.errorBanner).toBe("Bar full again");
    expect(dismissWarn.state.overflowActive).toBe(true);

    // Preset resets warnings
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "load",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      warnings: [w1],
    });
    const presetRes = session.applyAction({
      type: "DispatchSucceeded",
      origin: "preset",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
    });
    expect(presetRes.state.warnings).toEqual([]);

    // BootSucceeded clears stale warnings (FX-9.7)
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "load",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      warnings: [w1],
    });
    const rebooted = session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });
    expect(rebooted.state.errorBanner).toBeNull();
    expect(rebooted.state.warnings).toEqual([]);
  });

  it("F-12A/B/C: handles Q chord mode, Shift+interval stack, Shift+Backspace pop, 4-voice Add/Cycle/Remove, and mutual exclusion with X", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Enter Q mode -> mutual exclusion with X
    const qOn = session.applyAction({ type: "ToggleSameStaffChordMode" });
    expect(qOn.state.chordInputMode).toBe(true);
    expect(qOn.state.chordStack).toBeNull();

    // Entering B on existing G4 dispatches AddChordTone with origin "chord-entry" + AuditionChord
    const addTone = session.applyAction({ type: "EnterPitch", step: "B" });
    const addEff = addTone.effects.find((e) => e.type === "DispatchCommand");
    expect(addEff).toMatchObject({
      type: "DispatchCommand",
      origin: "chord-entry",
      command: { type: "AddChordTone", eventId: "e_s1", pitch: { step: "B", alter: 0, octave: 4 } },
    });
    expect(addTone.effects.some((e) => e.type === "AuditionChord")).toBe(true);

    // Shift+3 adds diatonic 3rd above G4 -> B4
    const intRes = session.applyAction({ type: "AddChordInterval", interval: 3 });
    expect(intRes.effects.some((e) => e.type === "DispatchCommand" && e.command.type === "AddChordTone")).toBe(true);

    // Shift+Backspace on single note politely refuses without mutating
    const popSingle = session.applyAction({ type: "RemoveTopChordTone" });
    expect(popSingle.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(popSingle.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);

    // Upgrade e_s1 to a 2-tone chord and verify pop + SetChordPitches accidental
    const chordScore: ScoreDTO = {
      ...score,
      parts: score.parts.map((p, idx) =>
        idx !== 0
          ? p
          : {
              ...p,
              staves: p.staves.map((st) => ({
                ...st,
                measures: st.measures.map((m) => ({
                  ...m,
                  voices: m.voices.map((v) => ({
                    ...v,
                    events: v.events.map((ev) =>
                      ev.eventId === "e_s1"
                        ? {
                            eventId: "e_s1",
                            kind: "chord" as const,
                            duration: ev.duration,
                            pitches: [
                              { step: "C", alter: 0, octave: 4 },
                              { step: "E", alter: 0, octave: 4 },
                            ],
                          }
                        : ev,
                    ),
                  })),
                })),
              })),
            },
      ),
    };
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "chord-entry",
      score: chordScore,
      history: { ...CLEAN_HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_s1",
    });
    expect(session.snapshot().cursor.offset?.equals(Rational.ZERO)).toBe(true);

    const popChord = session.applyAction({ type: "RemoveTopChordTone" });
    expect(popChord.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "chord-entry",
      command: { type: "RemoveChordTone", eventId: "e_s1", pitch: { step: "E", alter: 0, octave: 4 } },
    });

    const accChord = session.applyAction({ type: "SetAccidental", alter: 1 });
    expect(accChord.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      command: { type: "SetChordPitches", eventId: "e_s1" },
    });

    // Switching to X exits Q mode
    const xOn = session.applyAction({ type: "ToggleChordStack" });
    expect(xOn.state.substate).toBe("ChordStack");
    expect(xOn.state.chordInputMode).toBe(false);

    // AddVoice dispatches origin "voice"; RemoveActiveVoice on V1 is refused
    const addV = session.applyAction({ type: "AddVoice" });
    expect(addV.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "voice",
      command: { type: "AddVoice", staffId: "s_s", measureId: "m1" },
    });
    const remV1 = session.applyAction({ type: "RemoveActiveVoice" });
    expect(remV1.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(remV1.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);

    // Single-voice CycleVoiceSlot announces polite hint
    const cycHint = session.applyAction({ type: "CycleVoiceSlot" });
    expect(cycHint.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);
  });

  it("F-12A/F-13A/B: handles expression commands in NoteEntry, rest fermata, rest rejection, and Rehearse block", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Simulate NoteEntry auto-advancing cursor onto trailing event while lastEnteredEventId points to e_s1.
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score,
      history: { ...CLEAN_HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_s1",
    });

    const stacc = session.applyAction({ type: "ToggleArticulation", articulation: "staccato" });
    expect(stacc.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "ToggleArticulation", eventId: "e_s1", articulation: "staccato" },
    });

    const ferm = session.applyAction({ type: "ToggleFermata" });
    expect(ferm.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetFermata", eventId: "e_s1", fermata: "normal" },
    });

    const trill = session.applyAction({ type: "ToggleOrnament", ornament: "trill" });
    expect(trill.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "ToggleOrnament", eventId: "e_s1", ornament: "trill" },
    });

    // Selected rest (Alto e_a1): articulation/ornament reject politely, fermata succeeds.
    session.applyAction({ type: "PointerClickEvent", eventId: "e_a1" });
    const badArt = session.applyAction({ type: "ToggleArticulation", articulation: "accent" });
    expect(badArt.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(badArt.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);

    const badOrn = session.applyAction({ type: "ToggleOrnament", ornament: "turn" });
    expect(badOrn.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(badOrn.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);

    const restFerm = session.applyAction({ type: "ToggleFermata" });
    expect(restFerm.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetFermata", eventId: "e_a1", fermata: "normal" },
    });

    // Rehearse posture blocks expression mutations.
    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    const blocked = session.applyAction({ type: "ToggleFermata" });
    expect(blocked.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
  });

  it("F-12A/F-12N3: dispatches grace/tuplet commands with origin 'grace-tuplet' and politely rejects Shift+N on non-grace", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Shift+N on non-grace note emits polite announcement, zero DispatchCommand
    const badSlash = session.applyAction({ type: "ToggleGraceSlash" });
    expect(badSlash.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(badSlash.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);

    // / inserts acciaccatura with origin "grace-tuplet"
    const acc = session.applyAction({ type: "InsertGraceNote", kind: "acciaccatura" });
    expect(acc.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "grace-tuplet",
      command: { type: "InsertGraceNote", kind: "acciaccatura", targetEventId: "e_s1" },
    });

    // Y applies 3:2 triplet with origin "grace-tuplet"
    const tup = session.applyAction({ type: "ApplyTuplet", actualNotes: 3, normalNotes: 2 });
    expect(tup.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "grace-tuplet",
      command: { type: "ApplyTuplet", eventId: "e_s1", actualNotes: 3, normalNotes: 2 },
    });

    // Clicking a grace note preserves cursor.eventId
    const scoreWithGrace: ScoreDTO = {
      ...score,
      parts: score.parts.map((p, idx) =>
        idx !== 0
          ? p
          : {
              ...p,
              staves: p.staves.map((st) => ({
                ...st,
                measures: st.measures.map((m) => ({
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
                    ],
                  })),
                })),
              })),
            },
      ),
    };
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "grace-tuplet",
      score: scoreWithGrace,
      history: { ...CLEAN_HIST, revision: 2, isDirty: true },
      diagnostics: [],
      createdEventId: "e_g1",
    });
    expect(session.snapshot().cursor.eventId).toBe("e_g1");

    const okSlash = session.applyAction({ type: "ToggleGraceSlash" });
    expect(okSlash.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "grace-tuplet",
      command: { type: "ToggleGraceSlash", eventId: "e_g1" },
    });
  });

  it("F-12A/F-12N2: delegates repeat/volta/barline actions to RepeatVoltaPolicy and politely no-ops empty ClearVolta", () => {
    const session = EditorSessionFactory.createBooting();
    const score = makeScore();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // ClearVolta on measure without volta emits polite announcement, zero DispatchCommand
    const emptyClear = session.applyAction({ type: "ClearVolta", wholeGroup: true });
    expect(emptyClear.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(emptyClear.effects).toEqual([
      { type: "AnnouncePolite", message: "No volta ending on the active measure." },
    ]);

    const repStart = session.applyAction({ type: "ToggleRepeat", side: "start" });
    expect(repStart.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "ToggleRepeat", measureId: "m1", side: "start" },
    });

    const cycleBar = session.applyAction({ type: "CycleBarline" });
    expect(cycleBar.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetBarline", measureId: "m1", barlineRight: "double" },
    });

    const cycleVolta = session.applyAction({ type: "CycleVolta" });
    expect(cycleVolta.effects.find((e) => e.type === "DispatchCommand")).toMatchObject({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetVolta", measureIds: ["m1"], numbers: [1], openRight: false },
    });
  });

  it("AC-1: tracks loopRepCount across 18-step wrap sequence, pause/resume preservation, and resets (M1.1–M1.6)", () => {
    const score = makeScore();
    const tick = (timeSec: number) => ({
      type: "PlayheadTick" as const,
      frame: {
        timeSec,
        effectiveRateBps: 10000,
        activeMeasureId: "m1",
        activeEventIdsByStaff: {},
        progressInMeasure: 0,
        activeEventId: null,
        progressInEvent: 0,
      },
    });

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Step 0: Initial state
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 1: SetLoopBracket([0, 0])
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 2: Play from Stopped
    session.applyAction({ type: "PlayToggle" });
    expect(session.snapshot().transport).toBe("Playing");
    expect(session.snapshot().loopRepCount).toBe(1);

    // Steps 3–5: Forward ticks + 40ms jitter (< 50ms)
    session.applyAction(tick(0.40));
    expect(session.snapshot().loopRepCount).toBe(1);
    session.applyAction(tick(2.45));
    expect(session.snapshot().loopRepCount).toBe(1);
    session.applyAction(tick(2.41));
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame?.timeSec).toBe(2.41);

    // Step 6: Wrap > 50ms -> 2
    session.applyAction(tick(0.05));
    expect(session.snapshot().loopRepCount).toBe(2);
    expect(session.snapshot().activePlayheadFrame?.timeSec).toBe(0.05);

    // Step 7: Second wrap -> 3
    session.applyAction(tick(2.48));
    session.applyAction(tick(0.02));
    expect(session.snapshot().loopRepCount).toBe(3);
    expect(session.snapshot().activePlayheadFrame?.timeSec).toBe(0.02);

    // Step 8: Pause preserves rep count & activePlayheadFrame (M1.5)
    session.applyAction({ type: "PlayToggle" });
    expect(session.snapshot().transport).toBe("Paused");
    expect(session.snapshot().loopRepCount).toBe(3);
    expect(session.snapshot().activePlayheadFrame?.timeSec).toBe(0.02);

    // Step 9: Resume preserves rep count & activePlayheadFrame (M1.5)
    session.applyAction({ type: "PlayToggle" });
    expect(session.snapshot().transport).toBe("Playing");
    expect(session.snapshot().loopRepCount).toBe(3);
    expect(session.snapshot().activePlayheadFrame?.timeSec).toBe(0.02);

    // Step 10: Forward tick after resume does not falsely bump
    session.applyAction(tick(0.12));
    expect(session.snapshot().loopRepCount).toBe(3);

    // Boundary checks while playing: exact 0.05 (M1.1) vs 0.051 (M1.2)
    session.applyAction(tick(1.05));
    session.applyAction(tick(1.00));
    expect(session.snapshot().loopRepCount).toBe(3);
    session.applyAction(tick(1.051));
    session.applyAction(tick(1.00));
    expect(session.snapshot().loopRepCount).toBe(4);

    // Step 11: ToggleLoopBracket off resets to 1
    session.applyAction({ type: "ToggleLoopBracket" });
    expect(session.snapshot().rehearsal.loopBracket).toBeNull();
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 12: Backward jump with loop off stays 1
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(1);

    // Step 13: SetLoopBracket while playing resets to 1
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(2);
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 1 } });
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 14: PlayFromStart resets to 1
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(3);
    session.applyAction({ type: "PlayFromStart" });
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 15: StopRequested resets to 1
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(3);
    session.applyAction({ type: "StopRequested" });
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 16: PlaybackEnded resets to 1
    session.applyAction({ type: "PlayToggle" });
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(2);
    session.applyAction({ type: "PlaybackEnded" });
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().activePlayheadFrame).toBeNull();

    // Step 17: Score load/preset resets to 1
    session.applyAction({ type: "PlayToggle" });
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(2);
    session.applyAction({ type: "DispatchSucceeded", origin: "load", score, history: CLEAN_HIST, diagnostics: [] });
    expect(session.snapshot().loopRepCount).toBe(1);
    expect(session.snapshot().rehearsal.loopBracket).toBeNull();

    // VisibilityHidden preserves rep count & activePlayheadFrame (same as pause)
    session.applyAction({ type: "StopRequested" });
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    session.applyAction({ type: "PlayToggle" });
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(2);
    session.applyAction({ type: "VisibilityHidden" });
    expect(session.snapshot().transport).toBe("Paused");
    expect(session.snapshot().loopRepCount).toBe(2);
    expect(session.snapshot().activePlayheadFrame?.timeSec).toBe(0.10);

    // Paused edit stops playback and resets loopRepCount
    session.applyAction({ type: "EnterPitch", step: "C" });
    expect(session.snapshot().transport).toBe("Stopped");
    expect(session.snapshot().loopRepCount).toBe(1);

    // CancelOrNavigate while playing stops playback and resets loopRepCount
    session.applyAction({ type: "PlayToggle" });
    session.applyAction(tick(2.00));
    session.applyAction(tick(0.10));
    expect(session.snapshot().loopRepCount).toBe(2);
    session.applyAction({ type: "CancelOrNavigate" });
    expect(session.snapshot().transport).toBe("Stopped");
    expect(session.snapshot().loopRepCount).toBe(1);
  });

  it("AC-2: resets custom stage positions, loop, rep count, popover, and share link on load/preset (M2.2)", () => {
    const satb = makeScore();
    const divisi: ScoreDTO = {
      ...satb,
      parts: (
        [
          ["p_1", "Soprano 1", "S1", "soprano"],
          ["p_2", "Soprano 2", "S2", "soprano"],
          ["p_3", "Alto 1", "A1", "alto"],
          ["p_4", "Alto 2", "A2", "alto"],
          ["p_5", "Tenor 1", "T1", "tenor"],
          ["p_6", "Tenor 2", "T2", "tenor"],
          ["p_7", "Bass 1", "B1", "bass"],
          ["p_8", "Bass 2", "B2", "bass"],
        ] as const
      ).map(([partId, name, shortName, role], idx) => ({
        partId,
        name,
        shortName,
        role,
        staves: [
          {
            staffId: `s_${idx + 1}`,
            clef: role === "bass" ? "bass" : role === "tenor" ? "treble-8vb" : "treble",
            measures: [{ measureId: "m1", voices: [{ voiceId: `v_${idx + 1}`, events: [] }] }],
          },
        ],
      })),
    };

    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: satb, history: CLEAN_HIST, diagnostics: [] });
    session.applyAction({ type: "SetStagePosition", partId: "p_a", position: { x: 0.9, y: 0.9 } });
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    session.applyAction({ type: "RecordShareLink", url: "http://127.0.0.1:4173/?theme=indigo#s=old", label: "Alto" });

    const presetRes = session.applyAction({
      type: "DispatchSucceeded",
      origin: "preset",
      score: divisi,
      history: CLEAN_HIST,
      diagnostics: [],
    });
    expect(presetRes.state.rehearsal.loopBracket).toBeNull();
    expect(presetRes.state.loopRepCount).toBe(1);
    expect(presetRes.state.activePopover).toBe("none");
    expect(presetRes.state.lastShareLink).toBeNull();
    expect(presetRes.state.rehearsal.stagePositions.size).toBe(8);
    expect(presetRes.state.rehearsal.stagePositions.get("p_1")).toEqual({ x: 0.14, y: 0.18 });
    expect(presetRes.state.rehearsal.stagePositions.get("p_6")).toEqual({ x: 0.38, y: 0.68 });
    expect(presetRes.state.rehearsal.stagePositions.get("p_8")).toEqual({ x: 0.80, y: 0.62 });
    expect(presetRes.effects.some((e) => e.type === "SyncMixState")).toBe(true);
    expect(presetRes.effects.some((e) => e.type === "SyncLoopBracket" && e.loop === null)).toBe(true);
    expect(presetRes.effects.some((e) => e.type === "SyncTempoTrainer")).toBe(true);

    // Repeat with origin: "load"
    session.applyAction({ type: "SetStagePosition", partId: "p_2", position: { x: 0.95, y: 0.95 } });
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    const loadRes = session.applyAction({
      type: "DispatchSucceeded",
      origin: "load",
      score: satb,
      history: CLEAN_HIST,
      diagnostics: [],
    });
    expect(loadRes.state.rehearsal.loopBracket).toBeNull();
    expect(loadRes.state.loopRepCount).toBe(1);
    expect(loadRes.state.rehearsal.stagePositions.get("p_a")).toEqual({ x: 0.78, y: 0.20 });
    expect(loadRes.effects.some((e) => e.type === "SyncMixState")).toBe(true);
    expect(loadRes.effects.some((e) => e.type === "SyncLoopBracket" && e.loop === null)).toBe(true);
    expect(loadRes.effects.some((e) => e.type === "SyncTempoTrainer")).toBe(true);
  });

  it("AC-3: enforces bidirectional activePopover <-> timbrePanelOpen mutual exclusion, posture resets, and legacy ShareRehearsalLink (M3.1–M3.4)", () => {
    const score = makeScore();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });

    // Open share-sheet in Arrange -> open TimbrePanel clears activePopover -> reopen share-sheet clears timbrePanelOpen
    expect(session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" }).state.activePopover).toBe("share-sheet");
    expect(session.snapshot().focusScope).toBe("Canvas");

    const timbreOn = session.applyAction({ type: "ToggleTimbrePanel" });
    expect(timbreOn.state.timbrePanelOpen).toBe(true);
    expect(timbreOn.state.activePopover).toBe("none");
    expect(timbreOn.state.focusScope).toBe("Canvas");

    const shareAgain = session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    expect(shareAgain.state.activePopover).toBe("share-sheet");
    expect(shareAgain.state.timbrePanelOpen).toBe(false);
    expect(shareAgain.state.focusScope).toBe("Canvas");

    // TogglePosture resets activePopover to none
    const toRehearse = session.applyAction({ type: "TogglePosture" });
    expect(toRehearse.state.posture).toBe("rehearse");
    expect(toRehearse.state.activePopover).toBe("none");

    // SetPosture resets activePopover to none
    session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" });
    const toArrange = session.applyAction({ type: "SetPosture", posture: "arrange" });
    expect(toArrange.state.posture).toBe("arrange");
    expect(toArrange.state.activePopover).toBe("none");

    // ForkToArrange resets activePopover to none
    session.applyAction({
      type: "BootSucceeded",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      linkParams: { mode: "rehearse", focus: "a" },
    });
    expect(session.applyAction({ type: "ToggleActivePopover", popover: "share-sheet" }).state.activePopover).toBe("share-sheet");
    const forked = session.applyAction({ type: "ForkToArrange" });
    expect(forked.state.posture).toBe("arrange");
    expect(forked.state.activePopover).toBe("none");

    // Legacy ShareRehearsalLink without optional fields still emits EncodeAndCopyRehearsalLink (M3.4)
    const legacyShare = session.applyAction({ type: "ShareRehearsalLink" });
    expect(legacyShare.effects).toEqual([
      {
        type: "EncodeAndCopyRehearsalLink",
        params: { mode: "rehearse", focus: "a", loop: undefined, rate: 1 },
      },
    ]);
  });

  it("AC-2/AC-9/AC-11: closes AgentModal on Escape, orders TeardownGhostDiffAudio before CommitGhost*, supports 1-step full-score Undo/Redo, and enforces Rehearse airgap", () => {
    const score = makeScore();
    const proposed: ScoreDTO = {
      ...score,
      metadata: { ...score.metadata, title: "Proposed" },
    };
    const priorUndoHist: HistoryMeta = { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false };
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: priorUndoHist, diagnostics: [] });

    // Open modal -> Escape (CancelFocusScope) closes modal and restores Canvas focusScope
    const opened = session.applyAction({ type: "OpenAgentBridge" });
    expect(opened.state.agentModalOpen).toBe(true);
    expect(opened.state.focusScope).toBe("AgentModal");
    const closed = session.applyAction({ type: "CancelFocusScope" });
    expect(closed.state.agentModalOpen).toBe(false);
    expect(closed.state.agentBusy).toBe(false);
    expect(closed.state.focusScope).toBe("Canvas");

    // Command-array Accept emits TeardownGhostDiffAudio strictly before CommitGhostCommands (FIX-AC9-01)
    session.applyAction({ type: "OpenAgentBridge" });
    session.applyAction({
      type: "AgentValidationSucceeded",
      result: {
        ok: true,
        proposal: { kind: "commands", commands: [{ type: "SetTempo", bpm: 112 }] },
        proposedScore: proposed,
        diagnostics: [],
        affectedMeasureIds: ["m1"],
        createdEventIds: [],
        changed: true,
      },
    });
    expect(session.snapshot().agentModalOpen).toBe(false);
    expect(session.snapshot().ghostDiff).not.toBeNull();
    const cmdAccept = session.applyAction({ type: "AcceptGhostDiff" });
    expect(cmdAccept.effects[0]).toEqual({ type: "TeardownGhostDiffAudio" });
    expect(cmdAccept.effects[1]).toMatchObject({ type: "CommitGhostCommands" });

    // Full-score Accept sets replacesUndoHistoryHint, preserves rehearsal state, and supports 1-step Undo -> Redo (FIX-AC9-02)
    session.applyAction({ type: "SetLoopBracket", loop: { startMeasureIndex: 0, endMeasureIndex: 0 } });
    session.applyAction({
      type: "AgentValidationSucceeded",
      result: {
        ok: true,
        proposal: { kind: "full-score", scoreJson: JSON.stringify(proposed), score: proposed },
        proposedScore: proposed,
        diagnostics: [],
        affectedMeasureIds: ["m1"],
        createdEventIds: [],
        changed: true,
      },
    });
    expect(session.snapshot().ghostDiff?.replacesUndoHistoryHint).toBe(true);
    const fullAccept = session.applyAction({ type: "AcceptGhostDiff" });
    expect(fullAccept.effects[0]).toEqual({ type: "TeardownGhostDiffAudio" });
    expect(fullAccept.effects[1]).toEqual({ type: "CommitGhostFullScore", scoreJson: JSON.stringify(proposed) });

    session.applyAction({
      type: "DispatchSucceeded",
      origin: "ghost-accept",
      score: proposed,
      history: CLEAN_HIST,
      diagnostics: [],
    });
    expect(session.snapshot().rehearsal.loopBracket).toEqual({ startMeasureIndex: 0, endMeasureIndex: 0 });
    expect(session.snapshot().ghostFullScoreRollback?.phase).toBe("applied");

    const undoRes = session.applyAction({ type: "Undo" });
    expect(undoRes.effects).toEqual([{ type: "CommitGhostFullScore", scoreJson: JSON.stringify(score) }]);
    expect(undoRes.state.ghostFullScoreRollback?.phase).toBe("undone");

    const redoRes = session.applyAction({ type: "Redo" });
    expect(redoRes.effects).toEqual([{ type: "CommitGhostFullScore", scoreJson: JSON.stringify(proposed) }]);
    expect(redoRes.state.ghostFullScoreRollback?.phase).toBe("applied");

    // Manual Undo while ghostDiff active tears down ghost audio first (FIX-AC9-03)
    session.applyAction({
      type: "AgentValidationSucceeded",
      result: {
        ok: true,
        proposal: { kind: "commands", commands: [{ type: "SetTempo", bpm: 120 }] },
        proposedScore: proposed,
        diagnostics: [],
        affectedMeasureIds: ["m1"],
        createdEventIds: [],
        changed: true,
      },
    });
    const undoMidGhost = session.applyAction({ type: "Undo" });
    expect(undoMidGhost.state.ghostDiff).toBeNull();
    expect(undoMidGhost.effects[0]).toEqual({ type: "TeardownGhostDiffAudio" });

    // Arrange -> Rehearse mid-modal & mid-ghost-diff enforces airgap (FIX-AC11-01..02)
    session.applyAction({ type: "SetBarReviews", items: [{ measureId: "m1", severity: "info", message: "Note" }] });
    session.applyAction({ type: "SelectBarReviewMeasure", measureId: "m1" });
    session.applyAction({ type: "OpenAgentBridge" });
    const toReh = session.applyAction({ type: "SetPosture", posture: "rehearse" });
    expect(toReh.state.agentModalOpen).toBe(false);
    expect(toReh.state.focusScope).toBe("Canvas");
    expect(toReh.state.ghostDiff).toBeNull();
    expect(toReh.state.activeBarReviewMeasureId).toBeNull();
    expect(toReh.effects[0]).toEqual({ type: "TeardownGhostDiffAudio" });

    // Re-sanitizes barReviews on load/preset
    session.applyAction({ type: "SetPosture", posture: "arrange" });
    session.applyAction({ type: "SetBarReviews", items: [{ measureId: "m1", severity: "warning", message: "Keep" }] });
    const shrunk: ScoreDTO = { ...score, measureMap: [{ measureId: "m99", index: 0, timeSignature: { beats: 4, beatType: 4 } }] };
    const loadRes = session.applyAction({ type: "DispatchSucceeded", origin: "load", score: shrunk, history: CLEAN_HIST, diagnostics: [] });
    expect(Object.keys(loadRes.state.barReviews)).toEqual([]);

    // #s= hash boot enforces airgap (FIX-AC11-03)
    const hashRes = session.applyAction({
      type: "BootSucceeded",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      linkParams: { mode: "rehearse", focus: "s" },
    });
    expect(hashRes.state.posture).toBe("rehearse");
    expect(hashRes.state.agentModalOpen).toBe(false);
    expect(hashRes.state.ghostDiff).toBeNull();
    expect(hashRes.state.activeBarReviewMeasureId).toBeNull();
  });

  it("handles typed AddPart forwarding, p_* isolation, FocusPart+Timbre sync, sole-part RemovePart guard, focus recovery, and NoteEntry AddDynamic (AC-2, AC-4)", () => {
    const score = makeScore();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });
    // Put cursor on Alto with stale selection and non-null lastEnteredEventId
    session.applyAction({ type: "PointerClickEvent", eventId: "e_a1" });
    session.applyAction({ type: "EnterNoteEntry" });
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score,
      history: CLEAN_HIST,
      diagnostics: [],
      createdEventId: "e_a1",
    });

    // AddPart forwards insertAfterPartId and timbre strictly typed (zero as any)
    const addRes = session.applyAction({
      type: "AddPart",
      role: "soprano",
      name: "Soprano 2",
      shortName: "S2",
      clefs: ["treble"],
      insertAfterPartId: "p_s",
      timbre: { presetId: "choir-ooh" },
    });
    expect(addRes.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: {
        type: "AddPart",
        role: "soprano",
        name: "Soprano 2",
        shortName: "S2",
        clefs: ["treble"],
        insertAfterPartId: "p_s",
        timbre: { presetId: "choir-ooh" },
      },
    });

    // Go core returns p_5 in createdEventId -> moves cursor to p_5, clears selection, does NOT pollute lastEnteredEventId
    const s2Part = {
      partId: "p_5",
      name: "Soprano 2",
      shortName: "S2",
      role: "soprano" as const,
      staves: [
        {
          staffId: "s_5",
          clef: "treble" as const,
          measures: [
            {
              measureId: "m1",
              voices: [{ voiceId: "v_5", events: [{ eventId: "e_5_1", kind: "rest" as const, duration: { num: 1, den: 1 } }] }],
            },
          ],
        },
      ],
    };
    const withS2: ScoreDTO = {
      ...score,
      parts: [score.parts[0]!, s2Part, ...score.parts.slice(1)],
    };
    const addedDone = session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score: withS2,
      history: CLEAN_HIST,
      diagnostics: [],
      createdEventId: "p_5",
    });
    expect(addedDone.state.cursor.partId).toBe("p_5");
    expect(addedDone.state.cursor.staffId).toBe("s_5");
    expect(addedDone.state.selection).toBeNull();
    expect(addedDone.state.lastEnteredEventId).toBe("e_a1");
    expect(addedDone.state.rehearsal.stagePositions.has("p_5")).toBe(true);

    // ToggleTimbrePanel with explicit partId targets that part; FocusPart syncs timbreTargetPartId when open
    const timbreOpen = session.applyAction({ type: "ToggleTimbrePanel", open: true, partId: "p_t" });
    expect(timbreOpen.state.timbrePanelOpen).toBe(true);
    expect(timbreOpen.state.timbreTargetPartId).toBe("p_t");

    const focusBass = session.applyAction({ type: "FocusPart", partId: "p_b" });
    expect(focusBass.state.cursor.partId).toBe("p_b");
    expect(focusBass.state.cursor.staffId).toBe("s_b");
    expect(focusBass.state.selection).toBeNull();
    expect(focusBass.state.timbreTargetPartId).toBe("p_b");

    // Removing active last part p_b focuses surviving neighbor p_t and purges rehearsal state
    session.applyAction({ type: "SetSpotlight", partId: "p_b" });
    session.applyAction({ type: "ToggleArrangeStaffMute", partId: "p_b" });
    const withoutBass: ScoreDTO = { ...withS2, parts: withS2.parts.slice(0, -1) };
    const remDone = session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score: withoutBass,
      history: CLEAN_HIST,
      diagnostics: [],
    });
    expect(remDone.state.cursor.partId).toBe("p_t");
    expect(remDone.state.rehearsal.stagePositions.has("p_b")).toBe(false);
    expect(remDone.state.rehearsal.mixState).toEqual({ mode: "full", focusedPartId: null, mutedPartIds: [] });
    expect(remDone.effects).toContainEqual({
      type: "SyncMixState",
      mixState: remDone.state.rehearsal.mixState,
    });

    // NoteEntry AddDynamic with selection === null resolves cursor event first (non-silent, atomic SetDynamic)
    const dynRes = session.applyAction({ type: "AddDynamic", level: "mf" });
    expect(dynRes.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetDynamic", staffId: "s_t", startEventId: "e_t1", level: "mf" },
    });

    // Sole-part RemovePart guard blocks dispatch with polite announcement & errorBanner === null
    const soloScore: ScoreDTO = { ...score, parts: [score.parts[0]!] };
    const solo = EditorSessionFactory.createBooting();
    solo.applyAction({ type: "BootSucceeded", score: soloScore, history: CLEAN_HIST, diagnostics: [] });
    const blocked = solo.applyAction({ type: "RemovePart", partId: "p_s" });
    expect(blocked.state.errorBanner).toBeNull();
    expect(blocked.state.score?.parts).toHaveLength(1);
    expect(blocked.effects).toEqual([
      { type: "AnnouncePolite", message: "Cannot remove the only remaining part." },
    ]);
  });
});

describe("EditorSession expressive directions, SetDynamic & 12-trigger inline teardown (AC-1..AC-4)", () => {
  function bootWithDirections() {
    const base = makeScore();
    const score: ScoreDTO = {
      ...base,
      spans: [
        { spanId: "dir_1", kind: "direction", staffId: "s_s", startEventId: "e_s1", category: "expression", text: "dolce", placement: "above" },
      ],
      directorNotes: [
        { noteId: "dn_1", measureId: "m1", text: "Start soft" },
      ],
    };
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [] });
    return { session, score };
  }

  it("emits atomic SetDynamic (sfz -> mf alias -> null clear), multi-staff batch, and guards dyn_*/dir_*/dn_* IDs (AC1-01..05, AC1-B1..B2, AC2-03)", () => {
    const { session, score } = bootWithDirections();

    const sfz = session.applyAction({ type: "SetDynamic", level: "sfz" });
    expect(sfz.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetDynamic", staffId: "s_s", startEventId: "e_s1", level: "sfz" },
    });

    const mfAlias = session.applyAction({ type: "AddDynamic", level: "mf" });
    expect(mfAlias.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetDynamic", staffId: "s_s", startEventId: "e_s1", level: "mf" },
    });

    const cleared = session.applyAction({ type: "SetDynamic", level: null });
    expect(cleared.effects).toContainEqual({
      type: "DispatchCommand",
      origin: "edit",
      command: { type: "SetDynamic", staffId: "s_s", startEventId: "e_s1", level: null },
    });

    // Multi-staff vertical slice emits one atomic BatchCommand of SetDynamic
    session.applyAction({ type: "SelectVerticalSlice" });
    const sliceDyn = session.applyAction({ type: "SetDynamic", level: "ff" });
    const batchEff = sliceDyn.effects.find((e) => e.type === "DispatchCommand");
    expect(batchEff && batchEff.type === "DispatchCommand" && batchEff.command.type).toBe("BatchCommand");
    if (batchEff && batchEff.type === "DispatchCommand" && batchEff.command.type === "BatchCommand") {
      expect(batchEff.command.commands.every((c) => c.type === "SetDynamic")).toBe(true);
      expect(batchEff.command.commands.length).toBeGreaterThanOrEqual(2);
    }

    // Non-event createdEventId prefixes never overwrite lastEnteredEventId
    session.applyAction({ type: "DispatchSucceeded", origin: "edit", score, history: CLEAN_HIST, diagnostics: [], createdEventId: "e_s1" });
    expect(session.snapshot().lastEnteredEventId).toBe("e_s1");
    for (const nonEventId of ["dyn_1", "dir_7", "dn_2"]) {
      session.applyAction({ type: "DispatchSucceeded", origin: "edit", score, history: CLEAN_HIST, diagnostics: [], createdEventId: nonEventId });
      expect(session.snapshot().lastEnteredEventId, nonEventId).toBe("e_s1");
    }

    // Empty score never dispatches empty BatchCommand
    const emptySession = EditorSessionFactory.createBooting();
    const emptyScore: ScoreDTO = { ...score, parts: [] };
    emptySession.applyAction({ type: "BootSucceeded", score: emptyScore, history: CLEAN_HIST, diagnostics: [] });
    const emptyDyn = emptySession.applyAction({ type: "SetDynamic", level: "pp" });
    expect(emptyDyn.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(emptyDyn.effects).toEqual([{ type: "AnnouncePolite", message: "No note selected for dynamic." }]);
  });

  it("isolates InlineTokenEditor keys, keeps openKey constant on PlayheadTick, and toggles notes under hash-lock (AC3-B1, AC3-B2)", () => {
    const { session, score } = bootWithDirections();
    const open = session.applyAction({ type: "OpenDirectionEditor" });
    const openKey = open.state.directionEditor?.openKey;
    expect(open.state.focusScope).toBe("InlineTokenEditor");
    expect(openKey).toBe(1);

    // KeyIntentPolicy blocks A-G, Space, and backslash while mapping Escape -> CancelFocusScope
    const ctx = { posture: "arrange" as const, substate: "NoteEntry" as const, focusScope: "InlineTokenEditor" as const, readOnlyHashLock: false, shortcutModalOpen: false };
    for (const key of ["a", "b", "c", "d", "e", "f", "g", "A", "G", " ", "\\"]) {
      expect(KeyIntentPolicy.resolve({ key, code: key === " " ? "Space" : "", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }, ctx), key).toBeNull();
    }
    expect(KeyIntentPolicy.resolve({ key: "Escape", code: "Escape", shiftKey: false, ctrlKey: false, metaKey: false, altKey: false }, ctx)).toEqual({ type: "CancelFocusScope" });

    // PlayheadTick while open keeps openKey constant & never re-emits FocusScopeElement
    session.applyAction({ type: "PlayToggle" });
    const frame = {
      timeSec: 0.5,
      effectiveRateBps: 10000,
      activeMeasureId: "m1",
      activeEventIdsByStaff: { s_s: "e_s1" },
      progressInMeasure: 0.25,
      activeEventId: "e_s1",
      progressInEvent: 0.5,
    };
    const tick = session.applyAction({ type: "PlayheadTick", frame });
    expect(tick.state.directionEditor?.openKey).toBe(openKey);
    expect(tick.effects).toEqual([{ type: "UpdatePlayheadFastPath", frame }]);

    // ToggleDirectorNotesInRehearse works under readOnlyHashLock with zero AST mutation
    const locked = EditorSessionFactory.createBooting();
    locked.applyAction({ type: "BootSucceeded", score, history: CLEAN_HIST, diagnostics: [], linkParams: { mode: "rehearse", focus: "all", rate: 1 } });
    const toggled = locked.applyAction({ type: "ToggleDirectorNotesInRehearse" });
    expect(toggled.state.directorNotesVisibleInRehearse).toBe(false);
    expect(toggled.state.history.isDirty).toBe(false);
    expect(toggled.effects).toEqual([{ type: "RenderOverlay" }, { type: "AnnouncePolite", message: "Director notes hidden." }]);
  });

  it("executes all 12 atomic inline-editor teardown triggers plus OpenFocusScope/OpenAgentBridge mutual exclusion (AC3)", () => {
    const assertTornDown = (res: ReturnType<ReturnType<typeof EditorSessionFactory.createBooting>["applyAction"]>, label: string) => {
      expect(res.state.directionEditor, label).toBeNull();
      expect(res.state.directorNoteEditor, label).toBeNull();
      expect(res.state.focusScope, label).toBe("Canvas");
      expect(res.effects.some((e) => e.type === "FocusCanvas"), `${label} FocusCanvas`).toBe(true);
    };

    const triggers: readonly [string, (s: ReturnType<typeof bootWithDirections>["session"], sc: ScoreDTO) => ReturnType<typeof s.applyAction>][] = [
      ["1. CancelFocusScope", (s) => s.applyAction({ type: "CancelFocusScope" })],
      ["2. SaveDirectionEditor", (s) => s.applyAction({ type: "SaveDirectionEditor", category: "expression", text: "cantabile" })],
      ["3a. DeleteDirectionEditor", (s) => s.applyAction({ type: "DeleteDirectionEditor" })],
      ["3b. CloseDirectionEditor", (s) => s.applyAction({ type: "CloseDirectionEditor" })],
      ["4. Undo", (s) => s.applyAction({ type: "Undo" })],
      ["5. Redo", (s) => s.applyAction({ type: "Redo" })],
      ["6. TogglePosture", (s) => s.applyAction({ type: "TogglePosture" })],
      ["7. SetPosture", (s) => s.applyAction({ type: "SetPosture", posture: "rehearse" })],
      ["9. BootSucceeded", (s, sc) => s.applyAction({ type: "BootSucceeded", score: sc, history: CLEAN_HIST, diagnostics: [] })],
      ["10a. DispatchSucceeded(load)", (s, sc) => s.applyAction({ type: "DispatchSucceeded", origin: "load", score: sc, history: CLEAN_HIST, diagnostics: [] })],
      ["10b. DispatchSucceeded(preset)", (s, sc) => s.applyAction({ type: "DispatchSucceeded", origin: "preset", score: sc, history: CLEAN_HIST, diagnostics: [] })],
      ["11. ReturnToStudioHome", (s) => s.applyAction({ type: "ReturnToStudioHome" })],
      ["12. Orphaned span after edit", (s, sc) => s.applyAction({ type: "DispatchSucceeded", origin: "edit", score: { ...sc, spans: [] }, history: CLEAN_HIST, diagnostics: [] })],
    ];

    for (const [label, fire] of triggers) {
      const { session, score } = bootWithDirections();
      session.applyAction({ type: "ToggleDirectorNotesInRehearse", visible: false });
      session.applyAction({ type: "OpenDirectionEditorById", spanId: "dir_1" });
      expect(session.snapshot().directionEditor).not.toBeNull();
      const res = fire(session, score);
      assertTornDown(res, label);
      if (label.startsWith("9.") || label.startsWith("10") || label.startsWith("11.")) {
        expect(res.state.directorNotesVisibleInRehearse, `${label} resets visibility`).toBe(true);
      }
    }

    // 8. ForkToArrange (from rehearse hash-lock with pre-set editor snapshot)
    const { session: forkSession, score: forkScore } = bootWithDirections();
    forkSession.applyAction({ type: "BootSucceeded", score: forkScore, history: CLEAN_HIST, diagnostics: [], linkParams: { mode: "rehearse", focus: "all", rate: 1 } });
    const forkRes = forkSession.applyAction({ type: "ForkToArrange" });
    assertTornDown(forkRes, "8. ForkToArrange");

    // Mutual exclusion with OpenFocusScope & OpenAgentBridge
    const { session: excl } = bootWithDirections();
    excl.applyAction({ type: "OpenDirectorNoteEditor", measureId: "m1" });
    expect(excl.snapshot().directorNoteEditor).not.toBeNull();
    const cmdPal = excl.applyAction({ type: "OpenFocusScope", scope: "CommandPalette" });
    expect(cmdPal.state.directorNoteEditor).toBeNull();
    expect(cmdPal.state.focusScope).toBe("CommandPalette");

    excl.applyAction({ type: "CancelFocusScope" });
    excl.applyAction({ type: "OpenDirectionEditor" });
    const agent = excl.applyAction({ type: "OpenAgentBridge" });
    expect(agent.state.directionEditor).toBeNull();
    expect(agent.state.agentModalOpen).toBe(true);
  });
});
