import { describe, expect, it } from "vitest";
import type { HistoryMeta, ScoreDTO } from "../../../contracts";
import { Rational } from "../../../contracts";
import { CursorPosition } from "../cursor";
import {
  CanEditInlineDirectionsSpec,
  DIRECTION_MAX_RUNES,
  DIRECTOR_NOTE_MAX_RUNES,
  DirectionDraftVO,
  DirectionNotesPolicy,
  DirectorNoteDraftVO,
  IsInlineEditorAnchorAliveSpec,
} from "../directionNotesPolicy";
import type { EditorSnapshot } from "../actions";
import { RehearsalState } from "../rehearsalState";
import { DurationSelection } from "../durationSelection";
import { Selection2D } from "../selection2d";
import { RulePackPolicy } from "../rulePackPolicy";
import { AgentBridgePolicy } from "../agentBridgePolicy";

const CLEAN_HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };
const G_CLEF_RUNE = "\u{1D11E}"; // 4 UTF-8 bytes, 2 UTF-16 code units, 1 rune

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 50,
    metadata: { title: "Ode to Joy", composer: "Beethoven" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m2", index: 1 },
      { measureId: "m3", index: 2 },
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
                      { eventId: "e_s1", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "E", alter: 0, octave: 4 } },
                      { eventId: "e_s2", kind: "note", duration: { num: 1, den: 2 }, pitch: { step: "F", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_s2",
                    events: [
                      { eventId: "e_s3", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m3",
                voices: [
                  {
                    voiceId: "v_s3",
                    events: [
                      { eventId: "e_s4", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 5 } },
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
                      { eventId: "e_a1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m2",
                voices: [
                  {
                    voiceId: "v_a2",
                    events: [
                      { eventId: "e_a2", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "D", alter: 0, octave: 4 } },
                    ],
                  },
                ],
              },
              {
                measureId: "m3",
                voices: [
                  {
                    voiceId: "v_a3",
                    events: [
                      { eventId: "e_a3", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "E", alter: 0, octave: 4 } },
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
      { spanId: "dir_1", kind: "direction", staffId: "s_s", startEventId: "e_s1", category: "expression", text: "dolce", placement: "above" },
      { spanId: "dir_2", kind: "direction", staffId: "s_s", startEventId: "e_s2", category: "technique", text: "pizz.", placement: "above" },
    ],
    directorNotes: [
      { noteId: "dn_1", measureId: "m2", text: "Breathe before cadence" },
    ],
  };
}

function makeSnap(score: ScoreDTO = makeScore(), overrides: Partial<EditorSnapshot> = {}): EditorSnapshot {
  return {
    posture: "arrange",
    substate: "NoteEntry",
    transport: "Stopped",
    focusScope: "Canvas",
    dslStripMode: "note",
    shortcutModalOpen: false,
    layoutMode: "continuous",
    notationLens: "western",
    score,
    history: CLEAN_HIST,
    diagnostics: [],
    cursor: CursorPosition.startOfScore(score),
    selection: null,
    duration: DurationSelection.DEFAULT,
    shadowManualOverrideOffset: null,
    chordStack: null,
    chordInputMode: false,
    pedalLock: false,
    rehearsal: RehearsalState.createDefault(score, false),
    loopRepCount: 1,
    activePopover: "none",
    lastShareLink: null,
    hoveredEventId: null,
    lastEnteredEventId: null,
    activePlayheadFrame: null,
    pausedSec: 0,
    overflowActive: false,
    errorBanner: null,
    dslError: null,
    warnings: [],
    timbrePanelOpen: false,
    timbreTargetPartId: null,
    timbreTargetPartIds: [],
    storedCustomTimbres: [],
    hydratedCustomTimbreIds: [],
    ...RulePackPolicy.initialSnapshotFields(),
    ...AgentBridgePolicy.initialSnapshotFields(),
    ...DirectionNotesPolicy.initialSnapshotFields(),
    ...overrides,
  };
}

describe("DirectionDraftVO & DirectorNoteDraftVO Unicode rune validation (AC-4, F-1, M5)", () => {
  it("enforces 1..120 true Unicode scalar values and trims whitespace for directions", () => {
    for (const blank of ["", "   ", "\t\n  "]) {
      expect(DirectionDraftVO.parse("expression", blank)).toEqual({
        ok: false,
        error: "Direction text cannot be empty.",
      });
    }

    const trimmed = DirectionDraftVO.parse("expression", "  dolce  ");
    expect(trimmed.ok).toBe(true);
    if (trimmed.ok) {
      expect(trimmed.draft.text()).toBe("dolce");
      expect(trimmed.draft.runeCount()).toBe(5);
      expect(trimmed.draft.category()).toBe("expression");
      expect(trimmed.draft.placement()).toBe("above");
      expect(trimmed.draft.toUpsertCommand("s_s", "e_s1", "dir_1")).toEqual({
        type: "UpsertDirection",
        spanId: "dir_1",
        staffId: "s_s",
        startEventId: "e_s1",
        category: "expression",
        text: "dolce",
        placement: "above",
      });
    }

    expect(DirectionDraftVO.parse("tempo", "a".repeat(DIRECTION_MAX_RUNES)).ok).toBe(true);
    expect(DirectionDraftVO.parse("tempo", "a".repeat(DIRECTION_MAX_RUNES + 1)).ok).toBe(false);

    // 120 four-byte G-clef runes = 240 UTF-16 units = 480 UTF-8 bytes -> MUST PASS (kills M5)
    const multiByte120 = G_CLEF_RUNE.repeat(120);
    expect(multiByte120.length).toBe(240);
    const parsedMulti = DirectionDraftVO.parse("expression", multiByte120);
    expect(parsedMulti.ok).toBe(true);
    if (parsedMulti.ok) {
      expect(parsedMulti.draft.runeCount()).toBe(120);
    }
    expect(DirectionDraftVO.parse("expression", G_CLEF_RUNE.repeat(121)).ok).toBe(false);
  });

  it("enforces 1..280 true Unicode scalar values and trims whitespace for director notes", () => {
    for (const blank of ["", "   ", "\t\n  "]) {
      expect(DirectorNoteDraftVO.parse(blank)).toEqual({
        ok: false,
        error: "Director note cannot be empty.",
      });
    }

    const ok280 = DirectorNoteDraftVO.parse(G_CLEF_RUNE.repeat(DIRECTOR_NOTE_MAX_RUNES));
    expect(ok280.ok).toBe(true);
    if (ok280.ok) {
      expect(ok280.draft.runeCount()).toBe(280);
      expect(ok280.draft.toUpsertCommand("m2")).toEqual({
        type: "UpsertDirectorNote",
        measureId: "m2",
        text: G_CLEF_RUNE.repeat(280),
      });
    }
    expect(DirectorNoteDraftVO.parse(G_CLEF_RUNE.repeat(DIRECTOR_NOTE_MAX_RUNES + 1)).ok).toBe(false);
  });
});

describe("Specifications: CanEditInlineDirectionsSpec & IsInlineEditorAnchorAliveSpec", () => {
  it("checks posture, hash lock, score presence, and orphaned anchors", () => {
    const score = makeScore();
    const editSpec = new CanEditInlineDirectionsSpec();
    expect(editSpec.isSatisfiedBy(makeSnap(score))).toBe(true);
    expect(editSpec.isSatisfiedBy(makeSnap(score, { posture: "rehearse" }))).toBe(false);
    expect(editSpec.isSatisfiedBy(makeSnap(score, { rehearsal: RehearsalState.createDefault(score, true) }))).toBe(false);

    const aliveSpec = new IsInlineEditorAnchorAliveSpec();
    expect(aliveSpec.isSatisfiedBy({
      score,
      directionEditor: { openKey: 1, spanId: "dir_1", staffId: "s_s", startEventId: "e_s1", category: "expression", text: "dolce", placement: "above", error: null },
      directorNoteEditor: null,
    })).toBe(true);
    expect(aliveSpec.isSatisfiedBy({
      score,
      directionEditor: { openKey: 1, spanId: "dir_missing", staffId: "s_s", startEventId: "e_s1", category: "expression", text: "dolce", placement: "above", error: null },
      directorNoteEditor: null,
    })).toBe(false);
    expect(aliveSpec.isSatisfiedBy({
      score,
      directionEditor: null,
      directorNoteEditor: { openKey: 2, noteId: "dn_missing", measureId: "m2", measureNumber: 2, text: "x", error: null },
    })).toBe(false);
    expect(aliveSpec.isSatisfiedBy({
      score,
      directionEditor: null,
      directorNoteEditor: { openKey: 2, noteId: null, measureId: "m_gone", measureNumber: 2, text: "x", error: null },
    })).toBe(false);
  });
});

describe("DirectionNotesPolicy transitions, edit-in-place, mutual exclusion & Rehearse toggle (AC-1, AC-3, AC-4, M6, M11)", () => {
  it("supports edit-in-place lookup vs forceNew for directions and director notes (AC4-07, AC4-08, M6)", () => {
    const score = makeScore();
    const base = makeSnap(score);

    // Default open on e_s1 edits existing dir_1 in-place
    const openDir = DirectionNotesPolicy.applyAction({ type: "OpenDirectionEditor" }, base);
    expect(openDir.state.focusScope).toBe("InlineTokenEditor");
    expect(openDir.state.directionEditor).toMatchObject({
      openKey: 1,
      spanId: "dir_1",
      staffId: "s_s",
      startEventId: "e_s1",
      category: "expression",
      text: "dolce",
      placement: "above",
      error: null,
    });
    expect(openDir.effects).toEqual([
      { type: "FocusScopeElement", scope: "InlineTokenEditor", target: "direction-editor" },
    ]);

    // forceNew keeps the open anchor but clears spanId for co-located insert
    const openNewDir = DirectionNotesPolicy.applyAction({ type: "OpenDirectionEditor", forceNew: true }, openDir.state);
    expect(openNewDir.state.directionEditor).toMatchObject({
      openKey: 2,
      spanId: null,
      staffId: "s_s",
      startEventId: "e_s1",
      text: "",
    });

    // Opening director note editor enforces mutual exclusion & monotonic openKey
    const openNote = DirectionNotesPolicy.applyAction({ type: "OpenDirectorNoteEditor", measureId: "m2" }, openNewDir.state);
    expect(openNote.state.directionEditor).toBeNull();
    expect(openNote.state.directorNoteEditor).toMatchObject({
      openKey: 3,
      noteId: "dn_1",
      measureId: "m2",
      measureNumber: 2,
      text: "Breathe before cadence",
      error: null,
    });
    expect(openNote.effects).toEqual([
      { type: "FocusScopeElement", scope: "InlineTokenEditor", target: "director-note-editor" },
    ]);

    const openNewNote = DirectionNotesPolicy.applyAction({ type: "OpenDirectorNoteEditor", forceNew: true }, openNote.state);
    expect(openNewNote.state.directorNoteEditor).toMatchObject({
      openKey: 4,
      noteId: null,
      measureId: "m2",
      text: "",
    });
  });

  it("resolves director note measure priority chain (explicit -> selection -> cursor -> ghost-end last -> first) (AC4-B2)", () => {
    const score = makeScore();
    const sel = Selection2D.single(score, "e_s3")!; // m2
    const atM3 = CursorPosition.slot("p_s", "s_s", 0, "v_s3", "m3", Rational.ZERO);
    const ghost = CursorPosition.ghostEnd("p_s", "s_s", 0);

    // Explicit measureId wins over selection & cursor
    expect(DirectionNotesPolicy.applyAction(
      { type: "OpenDirectorNoteEditor", measureId: "m1" },
      makeSnap(score, { selection: sel, cursor: atM3 }),
    ).state.directorNoteEditor?.measureId).toBe("m1");

    // Selection wins over cursor
    expect(DirectionNotesPolicy.applyAction(
      { type: "OpenDirectorNoteEditor" },
      makeSnap(score, { selection: sel, cursor: atM3 }),
    ).state.directorNoteEditor?.measureId).toBe("m2");

    // Cursor wins when no selection
    expect(DirectionNotesPolicy.applyAction(
      { type: "OpenDirectorNoteEditor" },
      makeSnap(score, { cursor: atM3 }),
    ).state.directorNoteEditor?.measureId).toBe("m3");

    // Ghost-end resolves last measure (m3)
    expect(DirectionNotesPolicy.applyAction(
      { type: "OpenDirectorNoteEditor" },
      makeSnap(score, { cursor: ghost }),
    ).state.directorNoteEditor?.measureId).toBe("m3");
  });

  it("keeps editor open on validation failure and dispatches zero commands; valid save closes & focuses Canvas", () => {
    const score = makeScore();
    const opened = DirectionNotesPolicy.applyAction({ type: "OpenDirectionEditorById", spanId: "dir_1" }, makeSnap(score)).state;

    const bad = DirectionNotesPolicy.applyAction(
      { type: "SaveDirectionEditor", category: "expression", text: "   " },
      opened,
    );
    expect(bad.state.directionEditor?.error).toBe("Direction text cannot be empty.");
    expect(bad.state.focusScope).toBe("InlineTokenEditor");
    expect(bad.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(bad.effects).toEqual([{ type: "AnnounceAssertive", message: "Direction text cannot be empty." }]);

    const good = DirectionNotesPolicy.applyAction(
      { type: "SaveDirectionEditor", category: "expression", text: "  cantabile  ", placement: "below" },
      { ...bad.state, transport: "Paused", pausedSec: 2 },
    );
    expect(good.state.directionEditor).toBeNull();
    expect(good.state.focusScope).toBe("Canvas");
    expect(good.state.transport).toBe("Stopped");
    expect(good.effects).toEqual([
      { type: "StopPlayback" },
      {
        type: "DispatchCommand",
        origin: "edit",
        command: {
          type: "UpsertDirection",
          spanId: "dir_1",
          staffId: "s_s",
          startEventId: "e_s1",
          category: "expression",
          text: "cantabile",
          placement: "below",
        },
      },
      { type: "FocusCanvas" },
    ]);
  });

  it("routes QuickTechniqueDirection to existing technique span on same beat and new span on next beat", () => {
    const score = makeScore();
    // Cursor on e_s2 already has dir_2 (technique "pizz.") -> reuses spanId
    const atS2 = CursorPosition.slot("p_s", "s_s", 0, "v_s1", "m1", Rational.of(1, 2));
    const replace = DirectionNotesPolicy.applyAction(
      { type: "QuickTechniqueDirection", text: "arco" },
      makeSnap(score, { cursor: atS2 }),
    );
    expect(replace.effects).toEqual([
      {
        type: "DispatchCommand",
        origin: "edit",
        command: {
          type: "UpsertDirection",
          spanId: "dir_2",
          staffId: "s_s",
          startEventId: "e_s2",
          category: "technique",
          text: "arco",
          placement: "above",
        },
      },
    ]);

    // Cursor on e_s1 has only expression dir_1 -> creates new technique span without spanId
    const create = DirectionNotesPolicy.applyAction(
      { type: "QuickTechniqueDirection", text: "pizz." },
      makeSnap(score),
    );
    expect(create.effects).toEqual([
      {
        type: "DispatchCommand",
        origin: "edit",
        command: {
          type: "UpsertDirection",
          staffId: "s_s",
          startEventId: "e_s1",
          category: "technique",
          text: "pizz.",
          placement: "above",
        },
      },
    ]);
  });

  it("allows ToggleDirectorNotesInRehearse in Rehearse and under readOnlyHashLock without mutating AST (AC3-B2, M11)", () => {
    const score = makeScore();
    const locked = makeSnap(score, {
      posture: "rehearse",
      rehearsal: RehearsalState.createDefault(score, true),
    });

    const hidden = DirectionNotesPolicy.applyAction({ type: "ToggleDirectorNotesInRehearse" }, locked);
    expect(hidden.state.directorNotesVisibleInRehearse).toBe(false);
    expect(hidden.state.score).toBe(score);
    expect(hidden.state.history.isDirty).toBe(false);
    expect(hidden.effects).toEqual([
      { type: "RenderOverlay" },
      { type: "AnnouncePolite", message: "Director notes hidden." },
    ]);

    const shown = DirectionNotesPolicy.applyAction({ type: "ToggleDirectorNotesInRehearse", visible: true }, hidden.state);
    expect(shown.state.directorNotesVisibleInRehearse).toBe(true);
    expect(shown.effects).toEqual([
      { type: "RenderOverlay" },
      { type: "AnnouncePolite", message: "Director notes shown." },
    ]);

    // Arrange actions stay blocked in Rehearse
    const blocked = DirectionNotesPolicy.applyAction({ type: "SetDynamic", level: "ff" }, locked);
    expect(blocked.effects).toEqual([{ type: "AnnouncePolite", message: "Rehearse mode is read-only." }]);
  });

  it("dispatches atomic SetDynamic batch for multi-staff selection and never emits empty BatchCommand", () => {
    const score = makeScore();
    const slice = Selection2D.verticalSlice(score, "m1", Rational.ZERO)!;
    const batchRes = DirectionNotesPolicy.applyAction(
      { type: "SetDynamic", level: "ff" },
      makeSnap(score, { selection: slice }),
    );
    expect(batchRes.effects).toEqual([
      {
        type: "DispatchCommand",
        origin: "edit",
        command: {
          type: "BatchCommand",
          label: "Dynamic ff",
          commands: [
            { type: "SetDynamic", staffId: "s_s", startEventId: "e_s1", level: "ff" },
            { type: "SetDynamic", staffId: "s_a", startEventId: "e_a1", level: "ff" },
          ],
        },
      },
    ]);

    const emptyScore: ScoreDTO = { ...score, parts: [] };
    const emptyRes = DirectionNotesPolicy.applyAction(
      { type: "SetDynamic", level: "mf" },
      makeSnap(emptyScore, { selection: null, cursor: CursorPosition.ghostEnd() }),
    );
    expect(emptyRes.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
    expect(emptyRes.effects).toEqual([{ type: "AnnouncePolite", message: "No note selected for dynamic." }]);
  });
});
