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
});
