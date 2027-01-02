// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { CustomTimbrePreset, HistoryMeta, ScoreDTO } from "../contracts";
import { BUILTIN_TIMBRE_PRESETS } from "../playback/core/timbrePresets";
import { FakeEngraver, FakeFiles, FakePlayback, FakeScoreCore, FakeTimbreStorage } from "./__tests__/fakes";
import { ChromeHeaderView } from "./adapters/chromeHeaderView";
import { CommandPaletteView } from "./adapters/commandPaletteView";
import { DomFocusAdapter, NativeControlKeyGuard } from "./adapters/domFocusAdapter";
import { EditorShell } from "./adapters/editorShell";
import { TimbrePanelView, TimbrePanelViewModel } from "./adapters/timbrePanelView";
import {
  BrowserSoundEnginePreferenceStore,
  LocalSoundFontFileSpec,
  MAX_LOCAL_SOUNDFONT_BYTES,
  SOUND_ENGINE_STORAGE_KEY,
  SoundEnginePreferenceVO,
  SoundEngineStatusViewModel,
  SoundEngineUiStateMachine,
  type SoundEnginePreferenceStorePort,
  type TimbreSoundEngineCallbacks,
} from "./adapters/timbreSoundEngineSection";
import type {
  EditorClearLocalSoundFontResult,
  EditorLoadLocalSoundFontResult,
  EditorLocalSoundFontMetadata,
  EditorSoundEngineActivationResult,
  EditorSoundEngineId,
  EditorSoundEngineStatus,
} from "./adapters/editorSoundEnginePort";
import { CUSTOM_TIMBRES_STORAGE_KEY, TimbreStorageAdapter } from "./adapters/timbreStorageAdapter";
import { EditorSession, EditorSessionFactory } from "./domain/editorSession";
import { CursorPosition } from "./domain/cursor";
import { Selection2D } from "./domain/selection2d";
import {
  RoleSectionGroupSpec,
  SOLE_TARGET_GUARD_MESSAGE,
  TimbreMultiPartPolicy,
  TimbreTargetSetVO,
  UI_MIXED_SHAPE_KEYS,
} from "./domain/timbreMultiPartPolicy";
import {
  CanMutateTimbreSpec,
  CustomTimbreNameVO,
  EDITOR_BUILTIN_TIMBRE_PRESETS,
  TIMBRE_SHAPE_BOUNDS,
  TimbrePolicy,
  TimbreShapeDraftVO,
} from "./domain/timbrePolicy";

function makeScoreWithCustom(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Timbre Fixture", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts: [
      {
        partId: "p_s",
        name: "Soprano",
        shortName: "S",
        role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 4 } }] }] }] }],
      },
      {
        partId: "p_a",
        name: "Alto",
        shortName: "A",
        role: "alto",
        staves: [{ staffId: "s_a", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_a1", events: [{ eventId: "e_a1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
    ],
    spans: [],
    customTimbres: [],
  };
}

describe("ETD-01: TimbrePolicy catalog, value objects, and pure helpers", () => {
  it("matches playback BUILTIN_TIMBRE_PRESETS 1:1 across all 14 presets and has zero forbidden imports", () => {
    const playbackSpecs = Object.values(BUILTIN_TIMBRE_PRESETS);
    expect(EDITOR_BUILTIN_TIMBRE_PRESETS.length).toBe(14);
    expect(EDITOR_BUILTIN_TIMBRE_PRESETS.length).toBe(playbackSpecs.length);

    for (const editorSpec of EDITOR_BUILTIN_TIMBRE_PRESETS) {
      const pb = BUILTIN_TIMBRE_PRESETS[editorSpec.id];
      expect(pb, `missing ${editorSpec.id} in playback catalog`).toBeDefined();
      expect(editorSpec).toEqual({
        id: pb.id,
        displayName: pb.displayName,
        instrument: pb.instrument,
        midiProgram: pb.midiProgram,
        brightnessPct: pb.brightnessPct,
        attackMs: pb.attackMs,
        releaseMs: pb.releaseMs,
        vibratoDepthCents: pb.vibratoDepthCents,
        vibratoRateTenthsHz: pb.vibratoRateTenthsHz,
        warmthPct: pb.warmthPct,
        vowelMorphPct: pb.vowelMorphPct,
      });
    }

    const policySrc = readFileSync(resolve(process.cwd(), "src/editor/domain/timbrePolicy.ts"), "utf8");
    expect(policySrc).not.toMatch(/\.\.\/\.\.\/playback\//);
    expect(policySrc).not.toMatch(/\blocalStorage\b/);
  });

  it("FIX-AC1-01: enforces inclusive integer bounds, float rounding, clamping, and drops non-finite values", () => {
    const draft = TimbreShapeDraftVO.fromShape({
      brightnessPct: 84.6,
      attackMs: 0,
      releaseMs: 9999,
      vibratoDepthCents: 12.4,
      vibratoRateTenthsHz: Number.NaN,
      warmthPct: -10,
      vowelMorphPct: Number.POSITIVE_INFINITY,
    });
    expect(draft.toDTO()).toEqual({
      brightnessPct: 85,
      attackMs: TIMBRE_SHAPE_BOUNDS.attackMs[0],
      releaseMs: TIMBRE_SHAPE_BOUNDS.releaseMs[1],
      vibratoDepthCents: 12,
      warmthPct: 0,
    });
  });

  it("FIX-AC1-02: validates CustomTimbreNameVO trimming, slugging, max lengths, and rejects invalid names", () => {
    const warm = CustomTimbreNameVO.parse("Warm Rehearsal");
    expect(warm.ok).toBe(true);
    if (warm.ok) {
      expect(warm.value.displayName()).toBe("Warm Rehearsal");
      expect(warm.value.slug()).toBe("warm-rehearsal");
      expect(warm.value.presetRef()).toBe("custom:warm-rehearsal");
    }

    const messy = CustomTimbreNameVO.parse("  Choir  Bright!!  ");
    expect(messy.ok && messy.value.slug()).toBe("choir-bright");

    const num = CustomTimbreNameVO.parse("42 Alto Pad (v2)");
    expect(num.ok && num.value.slug()).toBe("42-alto-pad-v2");

    const maxName = "A".repeat(80);
    const maxParsed = CustomTimbreNameVO.parse(maxName);
    expect(maxParsed.ok).toBe(true);
    if (maxParsed.ok) expect(maxParsed.value.slug().length).toBe(40);

    for (const bad of ["", "   ", "!!!", "A".repeat(81)]) {
      expect(CustomTimbreNameVO.parse(bad).ok, `expected rejection for ${JSON.stringify(bad)}`).toBe(false);
    }
  });

  it("FIX-AC1-03: unwraps basePresetId to built-in from default, built-in, and chained custom presets", () => {
    const base = makeScoreWithCustom();
    const fromDefault = TimbrePolicy.buildSaveCustomPreset(base, "p_s", "Default Copy");
    expect(fromDefault.ok).toBe(true);
    if (fromDefault.ok) {
      expect(fromDefault.preset.basePresetId).toBe("choir-aah");
      expect(fromDefault.preset.shape).toBeUndefined();
    }

    const withBuiltin: ScoreDTO = {
      ...base,
      parts: base.parts.map((p) => (p.partId === "p_s" ? { ...p, timbre: { presetId: "flute", shape: { brightnessPct: 85 } } } : p)),
    };
    const fromBuiltin = TimbrePolicy.buildSaveCustomPreset(withBuiltin, "p_s", "Bright Flute");
    expect(fromBuiltin.ok).toBe(true);
    if (fromBuiltin.ok) {
      expect(fromBuiltin.preset).toEqual({
        id: "bright-flute",
        name: "Bright Flute",
        basePresetId: "flute",
        shape: { brightnessPct: 85 },
      });
    }

    const chainedCustom: CustomTimbrePreset[] = [
      { id: "c1", name: "C1", basePresetId: "flute", shape: { brightnessPct: 80 } },
      { id: "c2", name: "C2", basePresetId: "custom:c1", shape: { warmthPct: 30 } },
    ];
    const withChained: ScoreDTO = {
      ...base,
      customTimbres: chainedCustom,
      parts: base.parts.map((p) => (p.partId === "p_s" ? { ...p, timbre: { presetId: "custom:c2", shape: { attackMs: 20 } } } : p)),
    };
    const unwrapped = TimbrePolicy.buildSaveCustomPreset(withChained, "p_s", "Unwrapped Preset");
    expect(unwrapped.ok).toBe(true);
    if (unwrapped.ok) {
      expect(unwrapped.preset.basePresetId).toBe("flute");
      expect(unwrapped.preset.shape).toEqual({ brightnessPct: 80, warmthPct: 30, attackMs: 20 });
    }
  });

  it("FIX-AC1-04: prunes defaults, preserves explicit zero overrides, collapses empty shapes, and deduplicates no-ops", () => {
    const score = makeScoreWithCustom();
    const withFlute: ScoreDTO = {
      ...score,
      parts: score.parts.map((p) => (p.partId === "p_s" ? { ...p, timbre: { presetId: "flute" } } : p)),
    };

    // Flute default vibratoDepthCents is 12 -> explicit 0 must survive pruning
    const zeroVib = TimbrePolicy.buildUpdateShapeCommand(withFlute, "p_s", { vibratoDepthCents: 0 });
    expect(zeroVib).toEqual({
      type: "SetPartTimbre",
      partId: "p_s",
      timbre: { presetId: "flute", shape: { vibratoDepthCents: 0 } },
    });

    // Setting back to flute default brightness (74) collapses shape to undefined
    const backDefault = TimbrePolicy.buildUpdateShapeCommand(
      {
        ...withFlute,
        parts: withFlute.parts.map((p) => (p.partId === "p_s" ? { ...p, timbre: { presetId: "flute", shape: { brightnessPct: 85 } } } : p)),
      },
      "p_s",
      { brightnessPct: 74 },
    );
    expect(backDefault).toEqual({
      type: "SetPartTimbre",
      partId: "p_s",
      timbre: { presetId: "flute" },
    });

    // Duplicate selection or identical shape produces null (no-op)
    expect(TimbrePolicy.buildSetPresetCommand(withFlute, "p_s", "flute")).toBeNull();
    expect(TimbrePolicy.buildUpdateShapeCommand(withFlute, "p_s", { brightnessPct: 74 })).toBeNull();
    expect(TimbrePolicy.buildResetCommand(score, "p_s")).toBeNull();
    expect(TimbrePolicy.buildResetCommand(withFlute, "p_s")).toEqual({
      type: "SetPartTimbre",
      partId: "p_s",
      timbre: null,
    });
  });

  it("evaluates CanMutateTimbreSpec across null, unlocked, and locked scores", () => {
    const spec = new CanMutateTimbreSpec();
    const score = makeScoreWithCustom();
    expect(spec.isSatisfiedBy({ score: null, readOnlyHashLock: false })).toBe(false);
    expect(spec.isSatisfiedBy({ score, readOnlyHashLock: false })).toBe(true);
    expect(spec.isSatisfiedBy({ score, readOnlyHashLock: true })).toBe(false);
  });
});

function makeMemoryStorage(initial?: Record<string, string>) {
  const data = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    data,
    getItem(key: string): string | null { return data.get(key) ?? null; },
    setItem(key: string, value: string): void { data.set(key, value); },
  };
}

describe("ETD-02: TimbreStorageAdapter fault tolerance and test fakes", () => {
  it("FIX-AC4-01: round-trips valid custom presets under jiwa.customTimbres.v1", () => {
    const mem = makeMemoryStorage();
    const adapter = new TimbreStorageAdapter(mem);
    const presets: CustomTimbrePreset[] = [
      { id: "warm-rehearsal", name: "Warm Rehearsal", basePresetId: "choir-aah", shape: { warmthPct: 80, vibratoDepthCents: 0 } },
    ];
    adapter.saveCustomTimbres(presets);
    expect(mem.data.has(CUSTOM_TIMBRES_STORAGE_KEY)).toBe(true);
    expect(adapter.loadCustomTimbres()).toEqual(presets);
  });

  it("FIX-AC4-01: tolerates malformed JSON, non-array payloads, mixed valid/invalid arrays, QuotaExceededError, and SecurityError", () => {
    const badJson = new TimbreStorageAdapter(makeMemoryStorage({ [CUSTOM_TIMBRES_STORAGE_KEY]: "{bad" }));
    expect(badJson.loadCustomTimbres()).toEqual([]);

    const nonArray = new TimbreStorageAdapter(makeMemoryStorage({ [CUSTOM_TIMBRES_STORAGE_KEY]: '{"foo":1}' }));
    expect(nonArray.loadCustomTimbres()).toEqual([]);

    const mixed = new TimbreStorageAdapter(makeMemoryStorage({
      [CUSTOM_TIMBRES_STORAGE_KEY]: JSON.stringify([
        { id: "valid-one", name: "Valid One", basePresetId: "flute", shape: { brightnessPct: 85 } },
        { id: "BAD ID", name: "Bad Slug", basePresetId: "flute" },
        { id: "bad-base", name: "Bad Base", basePresetId: "custom:other" },
        { id: "bad-range", name: "Bad Range", basePresetId: "flute", shape: { brightnessPct: 150 } },
        { id: "valid-one", name: "Duplicate", basePresetId: "oboe" },
        null,
      ]),
    }));
    expect(mixed.loadCustomTimbres()).toEqual([
      { id: "valid-one", name: "Valid One", basePresetId: "flute", shape: { brightnessPct: 85 } },
    ]);

    const quotaStorage = {
      getItem: () => null,
      setItem: () => { throw new Error("QuotaExceededError"); },
    };
    expect(() => new TimbreStorageAdapter(quotaStorage).saveCustomTimbres([
      { id: "warm", name: "Warm", basePresetId: "choir-aah" },
    ])).not.toThrow();

    const securityStorage = {
      getItem: () => { throw new Error("SecurityError"); },
      setItem: () => { throw new Error("SecurityError"); },
    };
    expect(new TimbreStorageAdapter(securityStorage).loadCustomTimbres()).toEqual([]);
  });

  it("wires FakeTimbreStorage and FakePlayback.lastAuditionTimbre", () => {
    const fakeStorage = new FakeTimbreStorage();
    expect(fakeStorage.loadCustomTimbres()).toEqual([]);
    fakeStorage.saveCustomTimbres([{ id: "p1", name: "P1", basePresetId: "flute" }]);
    expect(fakeStorage.saveCount).toBe(1);
    expect(fakeStorage.loadCustomTimbres().length).toBe(1);

    const fakePlayback = new FakePlayback();
    const plan = TimbrePolicy.resolvePartTimbrePlan(makeScoreWithCustom(), "p_s");
    fakePlayback.auditionChord([67], "soprano", plan);
    expect(fakePlayback.lastAuditionTimbre).toEqual(plan);
  });
});

function makeBootedSession(score: ScoreDTO = makeScoreWithCustom(), locked = false): EditorSession {
  const session = EditorSessionFactory.createBooting();
  const history: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };
  session.applyAction({
    type: "BootSucceeded",
    score,
    history,
    diagnostics: [],
    ...(locked ? { linkParams: { mode: "rehearse" as const, focus: "all" as const } } : {}),
  });
  return session;
}

function withPartTimbre(score: ScoreDTO, partId: string, presetId: string, shape?: CustomTimbrePreset["shape"]): ScoreDTO {
  return {
    ...score,
    parts: score.parts.map((p) => (p.partId === partId ? { ...p, timbre: shape ? { presetId, shape } : { presetId } } : p)),
  };
}

describe("ETD-03: EditorSession timbre actions, dual-posture hot-swap, audition, and rehydration", () => {
  it("FIX-AC3-01: enforces CanMutateTimbreSpec across full 5-row posture/lock truth table", () => {
    const spec = new CanMutateTimbreSpec();
    const score = makeScoreWithCustom();
    expect(spec.isSatisfiedBy({ score: null, readOnlyHashLock: false })).toBe(false);
    expect(spec.isSatisfiedBy({ score, readOnlyHashLock: false })).toBe(true); // Arrange unlocked
    expect(spec.isSatisfiedBy({ score, readOnlyHashLock: false })).toBe(true); // Rehearse unlocked (posture-independent)
    expect(spec.isSatisfiedBy({ score, readOnlyHashLock: true })).toBe(false); // Arrange locked
    expect(spec.isSatisfiedBy({ score, readOnlyHashLock: true })).toBe(false); // Rehearse locked

    // Unlocked Rehearse permits timbre edits; readOnlyHashLock blocks mutations while allowing inspection.
    const rehearseSession = makeBootedSession();
    rehearseSession.applyAction({ type: "SetPosture", posture: "rehearse" });
    const allowed = rehearseSession.applyAction({ type: "SetPartTimbrePreset", partId: "p_s", presetId: "flute" });
    expect(allowed.effects).toEqual([{ type: "DispatchTimbreCommand", command: { type: "SetPartTimbre", partId: "p_s", timbre: { presetId: "flute" } } }]);

    const lockedSession = makeBootedSession(makeScoreWithCustom(), true);
    const inspected = lockedSession.applyAction({ type: "SelectTimbrePart", partId: "p_a" });
    expect(inspected.state.timbreTargetPartId).toBe("p_a");
    const blocked = lockedSession.applyAction({ type: "SetPartTimbrePreset", partId: "p_s", presetId: "flute" });
    expect(blocked.effects.some((e) => e.type === "DispatchTimbreCommand")).toBe(false);
    expect(blocked.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);
  });

  it("FIX-AC3-02: hot-swaps live in Arrange and Rehearse with zero StopPlayback, zero CoalescedRenderScore, and preserved cursor", () => {
    for (const posture of ["arrange", "rehearse"] as const) {
      const session = makeBootedSession();
      session.applyAction({ type: "SetPosture", posture });
      session.applyAction({ type: "PlayToggle" });
      const beforeCursor = session.snapshot().cursor;

      const actRes = session.applyAction({ type: "SetPartTimbrePreset", partId: "p_s", presetId: "flute" });
      expect(actRes.effects.some((e) => e.type === "StopPlayback")).toBe(false);
      expect(actRes.effects.some((e) => e.type === "DispatchTimbreCommand")).toBe(true);

      const nextScore = withPartTimbre(session.snapshot().score!, "p_s", "flute");
      const succ = session.applyAction({
        type: "DispatchSucceeded",
        origin: "timbre",
        score: nextScore,
        history: { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
        diagnostics: [],
      });
      expect(succ.effects.some((e) => e.type === "CompileAndHotSwapPlan")).toBe(true);
      expect(succ.effects.some((e) => e.type === "CoalescedRenderScore")).toBe(false);
      expect(succ.effects.some((e) => e.type === "StopPlayback")).toBe(false);
      expect(succ.state.cursor.equals(beforeCursor)).toBe(true);
    }
  });

  it("FIX-AC3-03: attaches resolved PartTimbrePlan on AuditionChord effects", () => {
    const score = withPartTimbre(makeScoreWithCustom(), "p_s", "flute", { brightnessPct: 85 });
    const session = makeBootedSession(score);
    const res = session.applyAction({ type: "AddChordInterval", interval: 3 });
    const audition = res.effects.find((e) => e.type === "AuditionChord");
    expect(audition).toBeDefined();
    if (audition && audition.type === "AuditionChord") {
      expect(audition.timbre).toMatchObject({ partId: "p_s", presetId: "flute", basePresetId: "flute", instrument: "woodwind", brightnessPct: 85 });
    }

    const chordStackSession = makeBootedSession(score);
    chordStackSession.applyAction({ type: "ToggleChordStack" });
    const stackRes = chordStackSession.applyAction({ type: "EnterPitch", step: "C" });
    const stackAudition = stackRes.effects.find((e) => e.type === "AuditionChord");
    expect(stackAudition?.type === "AuditionChord" && stackAudition.timbre?.presetId).toBe("flute");
  });

  it("FIX-AC1-04: deduplicates Check 11 edits to exactly 3 dispatches (input + change pairs)", () => {
    const session = makeBootedSession();
    const open = session.applyAction({ type: "ToggleTimbrePanel", open: true });
    expect(open.state.timbrePanelOpen).toBe(true);
    expect(open.state.timbreTargetPartId).toBe("p_s");

    let dispatchCount = 0;
    const step = (action: Parameters<EditorSession["applyAction"]>[0], nextScore: ScoreDTO) => {
      const res = session.applyAction(action);
      const disp = res.effects.filter((e) => e.type === "DispatchTimbreCommand");
      dispatchCount += disp.length;
      if (disp.length > 0) {
        session.applyAction({
          type: "DispatchSucceeded",
          origin: "timbre",
          score: nextScore,
          history: { revision: 1 + dispatchCount, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
          diagnostics: [],
        });
      }
    };

    const sFlute = withPartTimbre(session.snapshot().score!, "p_s", "flute");
    step({ type: "SetPartTimbrePreset", presetId: "flute" }, sFlute);
    const sBri = withPartTimbre(sFlute, "p_s", "flute", { brightnessPct: 85 });
    step({ type: "UpdatePartTimbreShape", patch: { brightnessPct: 85 } }, sBri);
    step({ type: "UpdatePartTimbreShape", patch: { brightnessPct: 85 } }, sBri);
    const sVib = withPartTimbre(sBri, "p_s", "flute", { brightnessPct: 85, vibratoDepthCents: 15 });
    step({ type: "UpdatePartTimbreShape", patch: { vibratoDepthCents: 15 } }, sVib);
    step({ type: "UpdatePartTimbreShape", patch: { vibratoDepthCents: 15 } }, sVib);

    expect(dispatchCount).toBe(3);

    const closed = session.applyAction({ type: "CloseTimbrePanel" });
    expect(closed.state.timbrePanelOpen).toBe(false);
    expect(closed.effects).toEqual([{ type: "FocusCanvas" }]);
  });

  it("FIX-AC4-02: hydrates stored custom presets cleanly without dirtying score or mutating score.customTimbres", () => {
    const session = makeBootedSession();
    const preset: CustomTimbrePreset = { id: "warm-rehearsal", name: "Warm Rehearsal", basePresetId: "choir-aah", shape: { warmthPct: 80 } };
    const res = session.applyAction({ type: "HydrateStoredCustomTimbres", presets: [preset] });
    expect(res.effects).toEqual([]);
    expect(res.state.history.isDirty).toBe(false);
    expect(res.state.score?.customTimbres).toEqual([]);
    expect(res.state.storedCustomTimbres).toEqual([preset]);
    expect(res.state.hydratedCustomTimbreIds).toEqual(["warm-rehearsal"]);
  });

  it("FIX-AC4-03: atomically rehydrates localStorage-only custom preset via BatchCommand and protects hydrated IDs on undo", () => {
    const hydratedPreset: CustomTimbrePreset = { id: "warm-rehearsal", name: "Warm Rehearsal", basePresetId: "choir-aah", shape: { warmthPct: 80 } };
    const session = makeBootedSession();
    session.applyAction({ type: "HydrateStoredCustomTimbres", presets: [hydratedPreset] });

    const assign = session.applyAction({ type: "SetPartTimbrePreset", partId: "p_s", presetId: "custom:warm-rehearsal" });
    expect(assign.effects).toEqual([
      {
        type: "DispatchTimbreCommand",
        command: {
          type: "BatchCommand",
          label: "rehydrate-timbre",
          commands: [
            { type: "SaveCustomTimbre", preset: hydratedPreset },
            { type: "SetPartTimbre", partId: "p_s", timbre: { presetId: "custom:warm-rehearsal" } },
          ],
        },
      },
    ]);

    const scoreWithCustom: ScoreDTO = {
      ...withPartTimbre(session.snapshot().score!, "p_s", "custom:warm-rehearsal"),
      customTimbres: [hydratedPreset],
    };
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "timbre",
      score: scoreWithCustom,
      history: { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
      diagnostics: [],
    });

    // Undo removes preset from score.customTimbres, but hydratedCustomTimbreIds protects it in storedCustomTimbres.
    const undone = session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score: makeScoreWithCustom(),
      history: { revision: 3, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: true },
      diagnostics: [],
    });
    expect(undone.state.storedCustomTimbres).toEqual([hydratedPreset]);
    expect(undone.effects.some((e) => e.type === "PersistCustomTimbres")).toBe(false);
  });

  it("FIX-AC4-04: removes newly-saved custom preset on undo, safely deletes AST vs storage-only presets, and preserves stored presets on load/preset", () => {
    const freshPreset: CustomTimbrePreset = { id: "bright-choir", name: "Bright Choir", basePresetId: "choir-aah", shape: { brightnessPct: 80 } };
    const localOnlyPreset: CustomTimbrePreset = { id: "local-only", name: "Local Only", basePresetId: "flute" };
    const session = makeBootedSession();
    session.applyAction({ type: "HydrateStoredCustomTimbres", presets: [localOnlyPreset] });

    // Save validation error announces politely without dispatching
    const badSave = session.applyAction({ type: "SaveCustomTimbre", partId: "p_s", name: "   " });
    expect(badSave.effects).toEqual([{ type: "AnnouncePolite", message: "Preset name is required." }]);

    // Dispatch fresh preset success -> upserts into storedCustomTimbres and emits PersistCustomTimbres
    const scoreWithFresh: ScoreDTO = { ...makeScoreWithCustom(), customTimbres: [freshPreset] };
    const saved = session.applyAction({
      type: "DispatchSucceeded",
      origin: "timbre",
      score: scoreWithFresh,
      history: { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
      diagnostics: [],
    });
    expect(saved.state.storedCustomTimbres).toEqual([localOnlyPreset, freshPreset]);
    expect(saved.effects.some((e) => e.type === "PersistCustomTimbres")).toBe(true);

    // Undo of newly-saved (non-hydrated) preset removes it from storedCustomTimbres
    const undoFresh = session.applyAction({
      type: "DispatchSucceeded",
      origin: "edit",
      score: makeScoreWithCustom(),
      history: { revision: 3, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: true },
      diagnostics: [],
    });
    expect(undoFresh.state.storedCustomTimbres).toEqual([localOnlyPreset]);
    expect(undoFresh.effects.some((e) => e.type === "PersistCustomTimbres")).toBe(true);

    // Deleting localStorage-only preset emits PersistCustomTimbres with ZERO Go commands
    const delLocal = session.applyAction({ type: "DeleteCustomTimbre", id: "local-only" });
    expect(delLocal.effects).toEqual([{ type: "PersistCustomTimbres", presets: [] }]);
    expect(delLocal.state.storedCustomTimbres).toEqual([]);

    // Re-save AST-present preset then delete it -> emits PersistCustomTimbres + DeleteCustomTimbre command
    session.applyAction({
      type: "DispatchSucceeded",
      origin: "timbre",
      score: scoreWithFresh,
      history: { revision: 4, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
      diagnostics: [],
    });
    const delAst = session.applyAction({ type: "DeleteCustomTimbre", id: "bright-choir" });
    expect(delAst.effects).toEqual([
      { type: "PersistCustomTimbres", presets: [] },
      { type: "DispatchTimbreCommand", command: { type: "DeleteCustomTimbre", id: "bright-choir" } },
    ]);

    // load and preset preserve storedCustomTimbres untouched
    session.applyAction({ type: "HydrateStoredCustomTimbres", presets: [localOnlyPreset] });
    for (const origin of ["load", "preset"] as const) {
      const switched = session.applyAction({
        type: "DispatchSucceeded",
        origin,
        score: makeScoreWithCustom(),
        history: { revision: 5, cleanRevision: 5, isDirty: false, canUndo: false, canRedo: false },
        diagnostics: [],
      });
      expect(switched.state.storedCustomTimbres).toEqual([localOnlyPreset]);
      expect(switched.effects.some((e) => e.type === "PersistCustomTimbres")).toBe(false);
    }
  });
});

describe("ETD-04: static domain purity guards", () => {
  it("contains zero localStorage tokens across web/src/editor/domain/*.ts", () => {
    const domainDir = resolve(process.cwd(), "src/editor/domain");
    const files = readdirSync(domainDir, { withFileTypes: true })
      .filter((e) => e.isFile() && e.name.endsWith(".ts"));
    for (const entry of files) {
      const src = readFileSync(join(domainDir, entry.name), "utf8");
      expect(src, `localStorage found in ${entry.name}`).not.toMatch(/\blocalStorage\b/);
    }
  });
});

function makePartFixture(partId: string, name: string, shortName: string, role: ScoreDTO["parts"][number]["role"], clef: "treble" | "treble-8vb" | "alto" | "bass" = "treble", timbre?: ScoreDTO["parts"][number]["timbre"]): ScoreDTO["parts"][number] {
  return {
    partId,
    name,
    shortName,
    role,
    ...(timbre ? { timbre } : {}),
    staves: [{
      staffId: `s_${partId}`,
      clef,
      measures: [{
        measureId: "m1",
        voices: [{
          voiceId: `v_${partId}`,
          events: [{ eventId: `e_${partId}`, kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "C", alter: 0, octave: 4 } }],
        }],
      }],
    }],
  };
}

function makeTopologyScore(parts: ScoreDTO["parts"], customTimbres: CustomTimbrePreset[] = []): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 50,
    metadata: { title: "Topology", composer: "Test" },
    measureMap: [{ measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } }],
    parts,
    spans: [],
    customTimbres,
  };
}

function makeSatbFixture(customTimbres: CustomTimbrePreset[] = []): ScoreDTO {
  return makeTopologyScore([
    makePartFixture("p_s", "Soprano", "S", "soprano", "treble"),
    makePartFixture("p_a", "Alto", "A", "alto", "treble"),
    makePartFixture("p_t", "Tenor", "T", "tenor", "treble-8vb"),
    makePartFixture("p_b", "Bass", "B", "bass", "bass"),
  ], customTimbres);
}

describe("ETD-M1: TimbreMultiPartPolicy, TimbreTargetSetVO & RoleSectionGroupSpec", () => {
  it("normalizes targets to score order, deduplicates, and enforces RoleSectionGroupSpec across F-1 topologies", () => {
    const solo = makeTopologyScore([makePartFixture("p_solo", "Melody", "Mel", "soprano")]);
    const upperOnly = makeTopologyScore([
      makePartFixture("p_s", "Soprano", "S", "soprano"),
      makePartFixture("p_a", "Alto", "A", "alto"),
    ]);
    const quartet = makeTopologyScore([
      makePartFixture("p_v1", "Violin I", "Vln I", "violin"),
      makePartFixture("p_v2", "Violin II", "Vln II", "violin"),
      makePartFixture("p_va", "Viola", "Vla", "viola", "alto"),
      makePartFixture("p_vc", "Cello", "Vc", "cello", "bass"),
    ]);
    const satb = makeSatbFixture();

    // AC2-B1: Click order p_b, p_s normalizes strictly to score order p_s, p_b
    const ordered = TimbreTargetSetVO.fromIds(satb, ["p_b", "p_s", "p_b", "p_missing"]);
    expect(ordered.partIds()).toEqual(["p_s", "p_b"]);
    expect(ordered.primaryPartId()).toBe("p_s");
    expect(ordered.size()).toBe(2);
    expect(ordered.isEmpty()).toBe(false);
    expect(ordered.contains("p_b")).toBe(true);
    expect(ordered.isSoleSelected("p_s")).toBe(false);
    expect(ordered.equals(TimbreTargetSetVO.fromIds(satb, ["p_s", "p_b"]))).toBe(true);

    // RoleSectionGroupSpec predicates
    expect(new RoleSectionGroupSpec("all").isSatisfiedBy(satb.parts[0]!)).toBe(true);
    expect(new RoleSectionGroupSpec("upper").isSatisfiedBy(satb.parts[0]!)).toBe(true);
    expect(new RoleSectionGroupSpec("upper").isSatisfiedBy(satb.parts[1]!)).toBe(true);
    expect(new RoleSectionGroupSpec("upper").isSatisfiedBy(satb.parts[2]!)).toBe(false);
    expect(new RoleSectionGroupSpec("lower").isSatisfiedBy(satb.parts[2]!)).toBe(true);
    expect(new RoleSectionGroupSpec("lower").isSatisfiedBy(satb.parts[3]!)).toBe(true);
    expect(new RoleSectionGroupSpec("lower").isSatisfiedBy(satb.parts[0]!)).toBe(false);

    // AC2-06..09: group resolution & proper-subset checks
    expect(TimbreMultiPartPolicy.resolveGroupPartIds(satb, "all")).toEqual(["p_s", "p_a", "p_t", "p_b"]);
    expect(TimbreMultiPartPolicy.resolveGroupPartIds(satb, "upper")).toEqual(["p_s", "p_a"]);
    expect(TimbreMultiPartPolicy.resolveGroupPartIds(satb, "lower")).toEqual(["p_t", "p_b"]);
    expect(TimbreMultiPartPolicy.resolveGroupPartIds(quartet, "lower")).toEqual([]);
    expect(TimbreMultiPartPolicy.hasDistinctGroup(satb, "upper")).toBe(true);
    expect(TimbreMultiPartPolicy.hasDistinctGroup(satb, "lower")).toBe(true);
    expect(TimbreMultiPartPolicy.hasDistinctGroup(upperOnly, "upper")).toBe(false);
    expect(TimbreMultiPartPolicy.hasDistinctGroup(upperOnly, "lower")).toBe(false);
    expect(TimbreMultiPartPolicy.hasDistinctGroup(quartet, "upper")).toBe(false);
    expect(TimbreMultiPartPolicy.hasDistinctGroup(quartet, "lower")).toBe(false);

    expect(TimbreMultiPartPolicy.resolveActiveGroup(solo, ["p_solo"])).toBeNull();
    expect(TimbreMultiPartPolicy.resolveActiveGroup(satb, ["p_s", "p_a", "p_t", "p_b"])).toBe("all");
    expect(TimbreMultiPartPolicy.resolveActiveGroup(satb, ["p_s", "p_a"])).toBe("upper");
    expect(TimbreMultiPartPolicy.resolveActiveGroup(satb, ["p_t", "p_b"])).toBe("lower");
    expect(TimbreMultiPartPolicy.resolveActiveGroup(satb, ["p_s", "p_t"])).toBeNull();
    expect(TimbreMultiPartPolicy.resolveActiveGroup(upperOnly, ["p_s", "p_a"])).toBe("all");
  });

  it("enforces AC2-01..05, AC2-B2, AC2-11..13, and AC2-B3 upward Selection2D resolution", () => {
    const satb = makeSatbFixture();
    // AC2-01..05
    expect(TimbreMultiPartPolicy.togglePartId(satb, ["p_s"], "p_t")).toEqual({ ok: true, targetPartIds: ["p_s", "p_t"] });
    expect(TimbreMultiPartPolicy.togglePartId(satb, ["p_t"], "p_s")).toEqual({ ok: true, targetPartIds: ["p_s", "p_t"] });
    expect(TimbreMultiPartPolicy.togglePartId(satb, ["p_s", "p_t"], "p_s")).toEqual({ ok: true, targetPartIds: ["p_t"] });
    expect(TimbreMultiPartPolicy.togglePartId(satb, ["p_t"], "p_t")).toEqual({ ok: false, reason: SOLE_TARGET_GUARD_MESSAGE });
    expect(TimbreMultiPartPolicy.togglePartId(satb, ["p_s"], "p_nonexistent")).toEqual({ ok: true, targetPartIds: ["p_s"] });
    expect(TimbreTargetSetVO.fromIds(satb, ["p_t"]).isSoleSelected("p_t")).toBe(true);

    // AC2-11 & AC2-B3: downward and reversed upward Selection2D both return ["p_t", "p_b"]
    const tenorEv = CursorPosition.findEventById(satb, "e_p_t")!;
    const bassEv = CursorPosition.findEventById(satb, "e_p_b")!;
    const downward = Selection2D.regionBlock(satb, [2, 3], tenorEv, bassEv);
    const upward = Selection2D.single(satb, "e_p_b")!.extendVertical(satb, -1);
    expect(upward.anchorStaffIdx).toBeGreaterThan(upward.extentStaffIdx);
    expect(TimbreMultiPartPolicy.resolveSelectionPartIds(satb, downward)).toEqual(["p_t", "p_b"]);
    expect(TimbreMultiPartPolicy.resolveSelectionPartIds(satb, upward)).toEqual(["p_t", "p_b"]);

    // 4-tier panel open precedence (AC2-11..13)
    expect(TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(satb, undefined, upward, ["p_s"], "p_s")).toEqual(["p_t", "p_b"]);
    expect(TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(satb, "p_b", Selection2D.single(satb, "e_p_s"), ["p_s", "p_a"], "p_s")).toEqual(["p_b"]);
    expect(TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(satb, "p_a", upward, ["p_s"], "p_s")).toEqual(["p_a"]);
    expect(TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(satb, undefined, null, ["p_b", "p_t"], "p_s")).toEqual(["p_t", "p_b"]);
    expect(TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(satb, undefined, null, ["p_deleted"], "p_a")).toEqual(["p_a"]);
    expect(TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(makeTopologyScore([]), undefined, null, [], null)).toEqual([]);

    // Reconcile lifecycle
    expect(TimbreMultiPartPolicy.reconcileTargetPartIds("load", ["p_t", "p_b"], "p_t", satb)).toEqual(["p_s"]);
    expect(TimbreMultiPartPolicy.reconcileTargetPartIds("preset", ["p_t", "p_b"], "p_t", satb)).toEqual(["p_s"]);
    const withoutA = makeTopologyScore(satb.parts.filter((p) => p.partId !== "p_a"));
    expect(TimbreMultiPartPolicy.reconcileTargetPartIds("edit", ["p_a", "p_t"], "p_a", withoutA)).toEqual(["p_t"]);
    const withoutT = makeTopologyScore(satb.parts.filter((p) => p.partId !== "p_t"));
    expect(TimbreMultiPartPolicy.reconcileTargetPartIds("edit", ["p_t"], "p_t", withoutT)).toEqual(["p_s"]);
    expect(TimbreMultiPartPolicy.reconcileTargetPartIds("edit", ["p_s"], "p_s", makeTopologyScore([]))).toEqual([]);
  });

  it("summarizes mixed state across AC4-01..06 using strictly the 6 UI-editable slider keys", () => {
    expect(UI_MIXED_SHAPE_KEYS).toEqual([
      "brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents", "warmthPct", "vowelMorphPct",
    ]);
    const resolver = (part: ScoreDTO["parts"][number]) => {
      const eff = TimbrePolicy.resolveEffectiveTimbre(part);
      return eff ? { presetId: eff.presetId, values: eff.values } : null;
    };

    // AC4-01: single part
    const satb = makeSatbFixture();
    const s1 = TimbreMultiPartPolicy.summarizeMultiPartTimbre(satb, ["p_s"], resolver);
    expect(s1).toEqual({
      targetPartIds: ["p_s"], primaryPartId: "p_s", presetMixed: false, mixedFields: new Set(), hasMixedValues: false,
    });

    // AC4-02: both undefined -> both default choir-aah
    const s2 = TimbreMultiPartPolicy.summarizeMultiPartTimbre(satb, ["p_s", "p_a"], resolver);
    expect(s2.presetMixed).toBe(false);
    expect(s2.hasMixedValues).toBe(false);

    // AC4-03: undefined vs explicit choir-aah
    const sExplicit = withPartTimbre(satb, "p_t", "choir-aah");
    const s3 = TimbreMultiPartPolicy.summarizeMultiPartTimbre(sExplicit, ["p_s", "p_t"], resolver);
    expect(s3.presetMixed).toBe(false);
    expect(s3.hasMixedValues).toBe(false);

    // AC4-04: choir-aah vs choir-ooh
    const sDiffPreset = withPartTimbre(satb, "p_t", "choir-ooh");
    const s4 = TimbreMultiPartPolicy.summarizeMultiPartTimbre(sDiffPreset, ["p_s", "p_t"], resolver);
    expect(s4.presetMixed).toBe(true);
    expect(s4.mixedFields.has("brightnessPct")).toBe(true);
    expect(s4.mixedFields.has("warmthPct")).toBe(true);
    expect(s4.mixedFields.has("vibratoRateTenthsHz")).toBe(false);
    expect(s4.hasMixedValues).toBe(true);

    // AC4-05: same preset, only brightness differs
    const sDiffBright = withPartTimbre(withPartTimbre(satb, "p_t", "choir-ooh", { brightnessPct: 80 }), "p_b", "choir-ooh");
    const s5 = TimbreMultiPartPolicy.summarizeMultiPartTimbre(sDiffBright, ["p_t", "p_b"], resolver);
    expect(s5.presetMixed).toBe(false);
    expect(Array.from(s5.mixedFields)).toEqual(["brightnessPct"]);
    expect(s5.hasMixedValues).toBe(true);

    // AC4-06: same preset & same overrides
    const sSame = withPartTimbre(
      withPartTimbre(satb, "p_t", "choir-ooh", { brightnessPct: 80, warmthPct: 45 }),
      "p_b",
      "choir-ooh",
      { brightnessPct: 80, warmthPct: 45 },
    );
    const s6 = TimbreMultiPartPolicy.summarizeMultiPartTimbre(sSame, ["p_t", "p_b"], resolver);
    expect(s6.presetMixed).toBe(false);
    expect(s6.mixedFields.size).toBe(0);
    expect(s6.hasMixedValues).toBe(false);
  });
});

describe("ETD-M2: flat atomic BatchCommand synthesis & deduplication (AC3-01..13, AC3-B1..B4)", () => {
  it("synthesizes flat BatchCommand, collapses 1-part and 0-part edits, and preserves explicit 0 overrides", () => {
    const satb = makeSatbFixture();

    // AC3-01: two undefined parts -> flat BatchCommand with 2 SetPartTimbre
    const setBoth = TimbrePolicy.buildSetPresetCommandForParts(satb, ["p_t", "p_b"], "choir-ooh");
    expect(setBoth).toEqual({
      type: "BatchCommand",
      label: "multi-part-timbre",
      commands: [
        { type: "SetPartTimbre", partId: "p_t", timbre: { presetId: "choir-ooh" } },
        { type: "SetPartTimbre", partId: "p_b", timbre: { presetId: "choir-ooh" } },
      ],
    });
    if (setBoth?.type === "BatchCommand") {
      expect(setBoth.commands.every((c) => c.type !== "BatchCommand")).toBe(true); // AC3-B1
    }

    // AC3-02: one already set -> single SetPartTimbre (not 1-item BatchCommand)
    const tSet = withPartTimbre(satb, "p_t", "choir-ooh");
    expect(TimbrePolicy.buildSetPresetCommandForParts(tSet, ["p_t", "p_b"], "choir-ooh")).toEqual({
      type: "SetPartTimbre",
      partId: "p_b",
      timbre: { presetId: "choir-ooh" },
    });

    // AC3-03: both already set -> null
    const bothSet = withPartTimbre(tSet, "p_b", "choir-ooh");
    expect(TimbrePolicy.buildSetPresetCommandForParts(bothSet, ["p_t", "p_b"], "choir-ooh")).toBeNull();

    // Orphan guard: 0 valid targets -> null (no SaveCustomTimbre)
    const warmChoir: CustomTimbrePreset = { id: "warm-choir", name: "Warm Choir", basePresetId: "choir-ooh", shape: { brightnessPct: 30, warmthPct: 88 } };
    expect(TimbrePolicy.buildSetPresetCommandForParts(satb, ["p_missing"], "custom:warm-choir", [warmChoir])).toBeNull();

    // AC3-04 & AC3-B2: unhydrated custom preset across 2 parts -> 1 SaveCustomTimbre + 2 SetPartTimbre, flat
    const rehydrateTwo = TimbrePolicy.buildSetPresetCommandForParts(satb, ["p_t", "p_b"], "custom:warm-choir", [warmChoir]);
    expect(rehydrateTwo).toEqual({
      type: "BatchCommand",
      label: "multi-part-timbre",
      commands: [
        { type: "SaveCustomTimbre", preset: warmChoir },
        { type: "SetPartTimbre", partId: "p_t", timbre: { presetId: "custom:warm-choir" } },
        { type: "SetPartTimbre", partId: "p_b", timbre: { presetId: "custom:warm-choir" } },
      ],
    });
    if (rehydrateTwo?.type === "BatchCommand") {
      expect(rehydrateTwo.commands.every((c) => c.type !== "BatchCommand")).toBe(true);
      expect(rehydrateTwo.commands.filter((c) => c.type === "SaveCustomTimbre").length).toBe(1);
    }

    // AC3-05: single-part unhydrated preserves label "rehydrate-timbre"
    const rehydrateOne = TimbrePolicy.buildSetPresetCommandForParts(satb, ["p_s"], "custom:warm-choir", [warmChoir]);
    expect(rehydrateOne?.type === "BatchCommand" && rehydrateOne.label).toBe("rehydrate-timbre");

    // AC3-06: independent per-part shape update preserves each part's own preset & untouched keys
    const mixedBase = withPartTimbre(
      withPartTimbre(satb, "p_s", "choir-aah", { warmthPct: 20 }),
      "p_t",
      "choir-ooh",
      { attackMs: 90 },
    );
    expect(TimbrePolicy.buildUpdateShapeCommandForParts(mixedBase, ["p_s", "p_t"], { brightnessPct: 80 })).toEqual({
      type: "BatchCommand",
      label: "multi-part-timbre-shape",
      commands: [
        { type: "SetPartTimbre", partId: "p_s", timbre: { presetId: "choir-aah", shape: { brightnessPct: 80, warmthPct: 20 } } },
        { type: "SetPartTimbre", partId: "p_t", timbre: { presetId: "choir-ooh", shape: { brightnessPct: 80, attackMs: 90 } } },
      ],
    });

    // AC3-07: duplicate shape patch collapses to null
    const bothBright = withPartTimbre(
      withPartTimbre(satb, "p_t", "choir-ooh", { brightnessPct: 80 }),
      "p_b",
      "choir-ooh",
      { brightnessPct: 80 },
    );
    expect(TimbrePolicy.buildUpdateShapeCommandForParts(bothBright, ["p_t", "p_b"], { brightnessPct: 80 })).toBeNull();

    // AC3-08 & AC3-B3: explicit 0 survives pruning when base !== 0
    expect(TimbrePolicy.buildUpdateShapeCommandForParts(bothSet, ["p_t", "p_b"], { brightnessPct: 0 })).toEqual({
      type: "BatchCommand",
      label: "multi-part-timbre-shape",
      commands: [
        { type: "SetPartTimbre", partId: "p_t", timbre: { presetId: "choir-ooh", shape: { brightnessPct: 0 } } },
        { type: "SetPartTimbre", partId: "p_b", timbre: { presetId: "choir-ooh", shape: { brightnessPct: 0 } } },
      ],
    });

    // AC3-09..11: reset collapses 0 -> null, 1 -> single, 2 -> flat BatchCommand
    expect(TimbrePolicy.buildResetCommandForParts(satb, ["p_t", "p_b"])).toBeNull();
    expect(TimbrePolicy.buildResetCommandForParts(tSet, ["p_t", "p_b"])).toEqual({
      type: "SetPartTimbre",
      partId: "p_t",
      timbre: null,
    });
    expect(TimbrePolicy.buildResetCommandForParts(bothSet, ["p_t", "p_b"])).toEqual({
      type: "BatchCommand",
      label: "multi-part-timbre-reset",
      commands: [
        { type: "SetPartTimbre", partId: "p_t", timbre: null },
        { type: "SetPartTimbre", partId: "p_b", timbre: null },
      ],
    });

    // AC3-B4: timbrePolicy.ts directly contains "BatchCommand"
    const policySrc = readFileSync(resolve(process.cwd(), "src/editor/domain/timbrePolicy.ts"), "utf8");
    expect(policySrc).toContain("BatchCommand");
  });

  it("summarizes multi-part timbre through TimbrePolicy facade", () => {
    const score = withPartTimbre(makeSatbFixture(), "p_t", "choir-ooh");
    const summary = TimbrePolicy.summarizeMultiPartTimbre(score, ["p_s", "p_t"]);
    expect(summary.presetMixed).toBe(true);
    expect(summary.mixedFields.has("brightnessPct")).toBe(true);
    expect(summary.hasMixedValues).toBe(true);
  });
});

function assertTargetSync(snap: ReturnType<EditorSession["snapshot"]>): void {
  expect(snap.timbreTargetPartId).toBe(snap.timbreTargetPartIds[0] ?? null);
}

describe("ETD-M3: EditorSession multi-part timbre lifecycle, invariants & hot-swap (AC1-01..09, AC1-B1..B3, AC3-12..13)", () => {
  it("synchronizes timbreTargetPartIds and timbreTargetPartId across boot, load, preset, focus, remove, and empty scores", () => {
    // AC1-01: booting
    const session = EditorSessionFactory.createBooting();
    expect(session.snapshot().timbreTargetPartIds).toEqual([]);
    expect(session.snapshot().timbreTargetPartId).toBeNull();
    assertTargetSync(session.snapshot());

    // AC1-02: BootSucceeded SATB
    const satb = makeSatbFixture();
    const hist: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };
    session.applyAction({ type: "BootSucceeded", score: satb, history: hist, diagnostics: [] });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_s"]);
    assertTargetSync(session.snapshot());

    // AC2-08 & AC1-03: load/preset resets multi-part target to first part
    session.applyAction({ type: "SelectTimbreGroup", group: "lower" });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_t", "p_b"]);
    assertTargetSync(session.snapshot());
    for (const origin of ["load", "preset"] as const) {
      const nextScore = makeTopologyScore([makePartFixture("p_1", "One", "1", "soprano"), makePartFixture("p_2", "Two", "2", "alto")]);
      session.applyAction({ type: "DispatchSucceeded", origin, score: nextScore, history: hist, diagnostics: [] });
      expect(session.snapshot().timbreTargetPartIds).toEqual(["p_1"]);
      assertTargetSync(session.snapshot());
    }

    // AC1-05 & AC1-06: FocusPart syncs only when timbre panel is open
    session.applyAction({ type: "BootSucceeded", score: satb, history: hist, diagnostics: [] });
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    session.applyAction({ type: "SelectTimbreGroup", group: "lower" });
    session.applyAction({ type: "FocusPart", partId: "p_a" });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_a"]);
    assertTargetSync(session.snapshot());
    session.applyAction({ type: "CloseTimbrePanel" });
    session.applyAction({ type: "SelectTimbreGroup", group: "lower" });
    session.applyAction({ type: "FocusPart", partId: "p_s" });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_t", "p_b"]);
    assertTargetSync(session.snapshot());

    // AC1-07, AC1-08 & AC1-B3: RemovePart prunes deleted IDs and falls back to surviving first part
    session.applyAction({ type: "ToggleTimbrePart", partId: "p_a" });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_a", "p_t", "p_b"]);
    const withoutA = makeTopologyScore(satb.parts.filter((p) => p.partId !== "p_a"));
    session.applyAction({ type: "DispatchSucceeded", origin: "edit", score: withoutA, history: hist, diagnostics: [] });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_t", "p_b"]);
    assertTargetSync(session.snapshot());
    const onlyS = makeTopologyScore([satb.parts[0]!]);
    session.applyAction({ type: "DispatchSucceeded", origin: "edit", score: onlyS, history: hist, diagnostics: [] });
    expect(session.snapshot().timbreTargetPartIds).toEqual(["p_s"]);
    assertTargetSync(session.snapshot());

    // AC1-09: empty score
    const empty = makeTopologyScore([]);
    session.applyAction({ type: "BootSucceeded", score: empty, history: hist, diagnostics: [] });
    expect(session.snapshot().timbreTargetPartIds).toEqual([]);
    assertTargetSync(session.snapshot());
  });

  it("enforces last-part guard, AC3-12 explicit partId, AC3-13 primary save, read-only #s= inspection, and live hot-swap", () => {
    const satb = makeSatbFixture();
    const session = makeBootedSession(satb);

    // AC2-04: last-part guard emits AnnouncePolite without emptying targets
    const blockedOff = session.applyAction({ type: "ToggleTimbrePart", partId: "p_s" });
    expect(blockedOff.state.timbreTargetPartIds).toEqual(["p_s"]);
    expect(blockedOff.effects).toEqual([{ type: "AnnouncePolite", message: SOLE_TARGET_GUARD_MESSAGE }]);

    // Multi-part selection via group -> ToggleTimbrePanel preserves when no multi-staff selection
    session.applyAction({ type: "SelectTimbreGroup", group: "lower" });
    const reopened = session.applyAction({ type: "ToggleTimbrePanel", open: true });
    expect(reopened.state.timbreTargetPartIds).toEqual(["p_t", "p_b"]);

    // AC3-12: explicit action.partId overrides multi-part target
    const singleOverride = session.applyAction({ type: "UpdatePartTimbreShape", partId: "p_s", patch: { brightnessPct: 85 } });
    expect(singleOverride.effects).toEqual([{
      type: "DispatchTimbreCommand",
      command: { type: "SetPartTimbre", partId: "p_s", timbre: { presetId: "choir-aah", shape: { brightnessPct: 85 } } },
    }]);

    // AC3-13: SaveCustomTimbre derives from primary targeted part (p_t)
    const customScore = withPartTimbre(satb, "p_t", "choir-ooh", { brightnessPct: 72 });
    const saveSession = makeBootedSession(customScore);
    saveSession.applyAction({ type: "SelectTimbreGroup", group: "lower" });
    const saveRes = saveSession.applyAction({ type: "SaveCustomTimbre", name: "Lower Warm" });
    expect(saveRes.effects).toEqual([{
      type: "DispatchTimbreCommand",
      command: {
        type: "SaveCustomTimbre",
        preset: { id: "lower-warm", name: "Lower Warm", basePresetId: "choir-ooh", shape: { brightnessPct: 72 } },
      },
    }]);

    // Live playback hot-swap on multi-part BatchCommand
    session.applyAction({ type: "PlayToggle" });
    const multiDispatch = session.applyAction({ type: "SetPartTimbrePreset", presetId: "choir-ooh" });
    expect(multiDispatch.effects).toEqual([{
      type: "DispatchTimbreCommand",
      command: {
        type: "BatchCommand",
        label: "multi-part-timbre",
        commands: [
          { type: "SetPartTimbre", partId: "p_t", timbre: { presetId: "choir-ooh" } },
          { type: "SetPartTimbre", partId: "p_b", timbre: { presetId: "choir-ooh" } },
        ],
      },
    }]);
    const succ = session.applyAction({
      type: "DispatchSucceeded",
      origin: "timbre",
      score: withPartTimbre(withPartTimbre(satb, "p_t", "choir-ooh"), "p_b", "choir-ooh"),
      history: { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
      diagnostics: [],
    });
    expect(succ.effects.some((e) => e.type === "CompileAndHotSwapPlan")).toBe(true);
    expect(succ.effects.some((e) => e.type === "StopPlayback")).toBe(false);
    expect(succ.effects.some((e) => e.type === "CoalescedRenderScore")).toBe(false);

    // Read-only #s= allows chip/group inspection while blocking mutations
    const locked = makeBootedSession(satb, true);
    expect(locked.applyAction({ type: "SelectTimbreGroup", group: "lower" }).state.timbreTargetPartIds).toEqual(["p_t", "p_b"]);
    expect(locked.applyAction({ type: "ToggleTimbrePart", partId: "p_s" }).state.timbreTargetPartIds).toEqual(["p_s", "p_t", "p_b"]);
    const lockedMut = locked.applyAction({ type: "SetPartTimbrePreset", presetId: "flute" });
    expect(lockedMut.effects.some((e) => e.type === "DispatchTimbreCommand")).toBe(false);
    expect(lockedMut.effects.some((e) => e.type === "AnnouncePolite")).toBe(true);
  });

  it("initializes targets from multi-staff Selection2D when opening panel with no explicit partId (AC2-11)", () => {
    const satb = makeSatbFixture();
    const session = makeBootedSession(satb);
    const upward = Selection2D.single(satb, "e_p_b")!.extendVertical(satb, -1);
    const withSel = new EditorSession({ ...session.snapshot(), selection: upward });
    const opened = withSel.applyAction({ type: "ToggleTimbrePanel", open: true });
    expect(opened.state.timbreTargetPartIds).toEqual(["p_t", "p_b"]);
    assertTargetSync(opened.state);
  });
});

describe("TU4-01: TimbrePanelView & TimbrePanelViewModel", () => {
  it("exposes all 16 data-testid hooks, 14 built-in + custom options, readouts, and always-enabled vowel morph", () => {
    const dispatch = vi.fn();
    const view = new TimbrePanelView({ dispatch });
    document.body.appendChild(view.root);

    const customPreset: CustomTimbrePreset = {
      id: "warm-rehearsal",
      name: "Warm Rehearsal",
      basePresetId: "choir-aah",
      shape: { warmthPct: 80, brightnessPct: 50 },
    };
    const score = makeScoreWithCustom();
    const session = makeBootedSession(score);
    session.applyAction({ type: "HydrateStoredCustomTimbres", presets: [customPreset] });
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(session.snapshot());

    const expectedTestIds = [
      "timbre-panel",
      "timbre-close-btn",
      "timbre-part-select",
      "timbre-preset-select",
      "timbre-slider-brightness",
      "timbre-slider-attack",
      "timbre-slider-release",
      "timbre-slider-vibrato-depth",
      "timbre-slider-warmth",
      "timbre-slider-vowel-morph",
      "timbre-reset-btn",
      "timbre-save-custom-name",
      "timbre-save-custom-btn",
      "timbre-delete-custom-btn",
      "timbre-validation-feedback",
    ];
    for (const tid of expectedTestIds) {
      const el = tid === "timbre-panel" ? view.root : view.root.querySelector(`[data-testid="${tid}"]`);
      expect(el, `missing data-testid=${tid}`).not.toBeNull();
    }

    const presetSelect = view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement;
    expect(presetSelect.querySelectorAll('optgroup[label="Built-In"] option').length).toBe(14);
    expect(presetSelect.querySelectorAll('optgroup[label="Custom"] option').length).toBe(1);
    expect(presetSelect.value).toBe("choir-aah");

    const outputs = Array.from(view.root.querySelectorAll("output")).map((o) => o.textContent ?? "");
    expect(outputs.some((t) => t.endsWith("%"))).toBe(true);
    expect(outputs.some((t) => t.endsWith(" ms"))).toBe(true);
    expect(outputs.some((t) => t.endsWith(" ct"))).toBe(true);
    expect(outputs.some((t) => t.includes("Aah (67%)"))).toBe(true);
    expect(TimbrePanelViewModel.formatVowelMorph(0)).toBe("Hum (0%)");
    expect(TimbrePanelViewModel.formatVowelMorph(33)).toBe("Ooh (33%)");
    expect(TimbrePanelViewModel.formatVowelMorph(67)).toBe("Aah (67%)");
    expect(TimbrePanelViewModel.formatVowelMorph(100)).toBe("Eeh (100%)");

    // Vowel morph stays enabled even on non-vocal presets
    const fluteScore = withPartTimbre(score, "p_s", "flute");
    const fluteSession = makeBootedSession(fluteScore);
    fluteSession.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(fluteSession.snapshot());
    const vowelSlider = view.root.querySelector('[data-testid="timbre-slider-vowel-morph"]') as HTMLInputElement;
    expect(vowelSlider.disabled).toBe(false);

    view.root.remove();
  });

  it("preserves focus across re-renders, handles Escape, read-only #s= lock, and custom name validation", () => {
    const dispatch = vi.fn();
    const view = new TimbrePanelView({ dispatch });
    document.body.appendChild(view.root);

    const session = makeBootedSession();
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(session.snapshot());

    const briSlider = view.root.querySelector('[data-testid="timbre-slider-brightness"]') as HTMLInputElement;
    briSlider.focus();
    briSlider.value = "85";
    briSlider.dispatchEvent(new Event("input", { bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "UpdatePartTimbreShape",
      partId: "p_s",
      patch: { brightnessPct: 85 },
    });

    // Re-rendering updates in place without dropping focus
    view.render(session.snapshot());
    expect(document.activeElement).toBe(briSlider);

    // Invalid custom preset name displays inline feedback with zero dispatch
    dispatch.mockClear();
    const nameInput = view.root.querySelector('[data-testid="timbre-save-custom-name"]') as HTMLInputElement;
    const saveBtn = view.root.querySelector('[data-testid="timbre-save-custom-btn"]') as HTMLButtonElement;
    const feedback = view.root.querySelector('[data-testid="timbre-validation-feedback"]') as HTMLElement;
    nameInput.value = "!!!";
    saveBtn.click();
    expect(dispatch).not.toHaveBeenCalled();
    expect(feedback.textContent).toBe("Preset name must contain at least one letter or digit.");
    expect(nameInput.getAttribute("aria-invalid")).toBe("true");

    // Valid name clears input & feedback and dispatches SaveCustomTimbre
    nameInput.value = "  Warm Choir  ";
    nameInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(dispatch).toHaveBeenCalledWith({
      type: "SaveCustomTimbre",
      partId: "p_s",
      name: "Warm Choir",
    });
    expect(nameInput.value).toBe("");
    expect(feedback.textContent).toBe("");

    // Escape closes drawer and stops propagation
    dispatch.mockClear();
    const escEv = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    nameInput.dispatchEvent(escEv);
    expect(escEv.defaultPrevented).toBe(true);
    expect(dispatch).toHaveBeenCalledWith({ type: "CloseTimbrePanel" });

    // Read-only #s= lock disables all mutating controls
    const lockedSession = makeBootedSession(makeScoreWithCustom(), true);
    lockedSession.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(lockedSession.snapshot());
    expect((view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement).disabled).toBe(true);
    expect((view.root.querySelector('[data-testid="timbre-reset-btn"]') as HTMLButtonElement).disabled).toBe(true);
    expect((view.root.querySelector('[data-testid="timbre-save-custom-name"]') as HTMLInputElement).disabled).toBe(true);
    expect((view.root.querySelector('[data-testid="timbre-save-custom-btn"]') as HTMLButtonElement).disabled).toBe(true);
    expect((view.root.querySelector('[data-testid="timbre-delete-custom-btn"]') as HTMLButtonElement).disabled).toBe(true);
    expect((view.root.querySelector('[data-testid="timbre-slider-vowel-morph"]') as HTMLInputElement).disabled).toBe(true);

    view.root.remove();
  });
});

describe("TU4-02: ChromeHeaderView trigger & CommandPaletteView timbre entries", () => {
  it("mounts timbre-trigger inside palette group, keeps transport=1 and header<=6, and toggles visibility", () => {
    const dispatch = vi.fn();
    const header = new ChromeHeaderView({ dispatch, focusCanvas: vi.fn() });
    const palette = new CommandPaletteView(dispatch);

    expect(header.root.querySelectorAll(".jiwa-header-control").length).toBeLessThanOrEqual(6);
    expect(header.root.querySelectorAll('[data-control-group="transport"] button').length).toBe(1);
    const trigger = header.root.querySelector('[data-control-group="palette"] [data-testid="timbre-trigger"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.hidden).toBe(true);

    const session = makeBootedSession();
    header.render(session.snapshot());
    expect(trigger.hidden).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");

    trigger.click();
    expect(dispatch).toHaveBeenCalledWith({ type: "ToggleTimbrePanel" });

    session.applyAction({ type: "SetPosture", posture: "rehearse" });
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    header.render(session.snapshot());
    expect(trigger.hidden).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-pressed")).toBe("true");

    palette.focus();
    const text = palette.root.textContent ?? "";
    expect(text).toContain("Toggle Timbre Panel");
    expect(text).toContain("Reset Active Part Timbre");
  });
});

describe("TU4-03: DomFocusAdapter & NativeControlKeyGuard isolation matrix", () => {
  it("distinguishes text-entry controls from range/select/button controls", () => {
    const canvas = document.createElement("div");
    const adapter = new DomFocusAdapter(canvas);

    for (const type of ["", "text", "search", "email", "url", "tel", "password", "number"]) {
      const input = document.createElement("input");
      if (type) input.type = type;
      expect(adapter.isEditingTextInput(input), `input[type=${type}]`).toBe(true);
    }
    expect(adapter.isEditingTextInput(document.createElement("textarea"))).toBe(true);
    expect(NativeControlKeyGuard.isTextEntryDescriptor("DIV", "", true)).toBe(true);

    for (const type of ["range", "checkbox", "radio", "button", "submit", "reset"]) {
      const input = document.createElement("input");
      input.type = type;
      expect(adapter.isEditingTextInput(input), `input[type=${type}]`).toBe(false);
    }
    expect(adapter.isEditingTextInput(document.createElement("select"))).toBe(false);
    expect(adapter.isEditingTextInput(document.createElement("button"))).toBe(false);
  });

  it("forwards Space & Cmd/Ctrl+Z/Y/K from sliders/selects while keeping native navigation and button Enter", () => {
    const plain = { ctrlKey: false, metaKey: false, altKey: false };
    const ctrl = { ctrlKey: true, metaKey: false, altKey: false };

    for (const [tag, type] of [["INPUT", "range"], ["SELECT", ""]] as const) {
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: " ", code: "Space", ...plain })).toBe("forward");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "z", code: "KeyZ", ...ctrl })).toBe("forward");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "y", code: "KeyY", ...ctrl })).toBe("forward");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "k", code: "KeyK", ...ctrl })).toBe("forward");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "ArrowRight", code: "ArrowRight", ...plain })).toBe("passthrough");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "Home", code: "Home", ...plain })).toBe("passthrough");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "End", code: "End", ...plain })).toBe("passthrough");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "Enter", code: "Enter", ...plain })).toBe("passthrough");
      expect(NativeControlKeyGuard.classifyCanvasTargetKey(tag, type, { key: "c", code: "KeyC", ...plain })).toBe("passthrough");
    }

    expect(NativeControlKeyGuard.classifyCanvasTargetKey("BUTTON", "", { key: "Enter", code: "Enter", ...plain })).toBe("passthrough");
    expect(NativeControlKeyGuard.classifyCanvasTargetKey("BUTTON", "", { key: " ", code: "Space", ...plain })).toBe("forward");
  });
});

describe("TU4-04: EditorShell timbre hydration, persistence, audition & keyboard routing", () => {
  it("hydrates cleanly without dirtying, persists custom presets, forwards audition timbre, and isolates keys", async () => {
    const preset: CustomTimbrePreset = { id: "warm-rehearsal", name: "Warm Rehearsal", basePresetId: "choir-aah", shape: { warmthPct: 80 } };
    const core = new FakeScoreCore();
    const engraver = new FakeEngraver();
    const playback = new FakePlayback();
    const files = new FakeFiles();
    const storage = new FakeTimbreStorage([preset]);

    const shell = new EditorShell({
      coreLife: core,
      coreCmd: core,
      coreQuery: core,
      corePersist: core,
      coreInterop: core,
      engraver,
      pbCtrl: playback,
      pbPlan: playback,
      pbRehearse: playback,
      pbAudition: playback,
      pbObs: playback,
      pbDispose: playback,
      files,
      timbreStorage: storage,
      config: { initialPreset: "satb-choir" },
    });

    const container = document.createElement("div");
    document.body.appendChild(container);
    await shell.mount(container);

    // Non-dirty hydration
    expect(shell.snapshot().storedCustomTimbres).toEqual([preset]);
    expect(shell.snapshot().history.isDirty).toBe(false);

    // Open drawer & save a new custom preset -> PersistCustomTimbres runs
    shell.dispatch({ type: "ToggleTimbrePanel", open: true });
    await shell.whenPanelsSettled();
    core.score = {
      ...core.score,
      customTimbres: [{ id: "bright-soprano", name: "Bright Soprano", basePresetId: "choir-aah", shape: { brightnessPct: 88 } }],
    };
    shell.dispatch({ type: "SaveCustomTimbre", partId: "p_s", name: "Bright Soprano" });
    expect(storage.saveCount).toBeGreaterThanOrEqual(1);
    expect(storage.presets.some((p) => p.id === "bright-soprano")).toBe(true);

    // AuditionChord forwards resolved PartTimbrePlan to playback
    shell.dispatch({ type: "AddChordInterval", interval: 3 });
    expect(playback.lastAuditionTimbre).toBeDefined();
    expect(playback.lastAuditionTimbre?.partId).toBe("p_s");

    // Keyboard isolation: Space inside text input does NOT toggle playback; Space inside slider DOES
    const nameInput = container.querySelector('[data-testid="timbre-save-custom-name"]') as HTMLInputElement;
    const slider = container.querySelector('[data-testid="timbre-slider-brightness"]') as HTMLInputElement;
    nameInput.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }));
    expect(shell.snapshot().transport).toBe("Stopped");

    slider.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true }));
    expect(shell.snapshot().transport).toBe("Playing");

    shell.dispose();
    container.remove();
  });
});

describe("NPU-02: TimbrePanelView Playback Quality selector", () => {
  it("omits playback-quality-select when quality callbacks are omitted", () => {
    const view = new TimbrePanelView({ dispatch: vi.fn() });
    expect(view.root.querySelector('[data-testid="playback-quality-select"]')).toBeNull();
  });

  it("renders Fast Offline / Studio Samples, notifies changes, snaps back when locked, syncs externally, and stays enabled on read-only #s= links", () => {
    const dispatch = vi.fn();
    let mode: "fast-offline" | "studio-samples" = "fast-offline";
    let locked = false;
    const onSelectQualityMode = vi.fn((next: "fast-offline" | "studio-samples") => {
      if (!locked) mode = next;
    });

    const view = new TimbrePanelView({
      dispatch,
      getQualityMode: () => mode,
      onSelectQualityMode,
    });
    document.body.appendChild(view.root);

    const session = makeBootedSession();
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(session.snapshot());

    const select = view.root.querySelector('[data-testid="playback-quality-select"]') as HTMLSelectElement;
    expect(select).not.toBeNull();
    expect(select.disabled).toBe(false);
    expect(Array.from(select.options).map((o) => [o.value, o.textContent])).toEqual([
      ["fast-offline", "Fast Offline"],
      ["studio-samples", "Studio Samples"],
    ]);
    expect(select.value).toBe("fast-offline");

    // Switching to studio-samples updates mode
    select.value = "studio-samples";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onSelectQualityMode).toHaveBeenCalledWith("studio-samples");
    expect(select.value).toBe("studio-samples");

    // External syncQualityMode updates DOM
    view.syncQualityMode("fast-offline");
    expect(select.value).toBe("fast-offline");

    // Locked (?audio=synth) snaps DOM back immediately to fast-offline
    mode = "fast-offline";
    locked = true;
    view.syncQualityMode("fast-offline");
    onSelectQualityMode.mockClear();
    select.value = "studio-samples";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    expect(onSelectQualityMode).toHaveBeenCalledWith("studio-samples");
    expect(select.value).toBe("fast-offline");

    // Read-only #s= link keeps quality selector enabled while preset select stays disabled
    locked = false;
    const lockedSession = makeBootedSession(makeScoreWithCustom(), true);
    lockedSession.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(lockedSession.snapshot());
    expect(select.disabled).toBe(false);
    expect((view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement).disabled).toBe(true);

    view.root.remove();
  });
});

function makeSeStatus(overrides?: Partial<EditorSoundEngineStatus>): EditorSoundEngineStatus {
  return {
    activeEngineId: "fast-offline",
    requestedEngineId: "fast-offline",
    phase: "idle",
    progress: null,
    generation: 1,
    ...overrides,
  };
}

function makeLocalMeta(overrides?: Partial<EditorLocalSoundFontMetadata>): EditorLocalSoundFontMetadata {
  return {
    name: "test-choir.sf2",
    bytes: 4096,
    format: "sf2",
    presetCount: 2,
    updatedAt: 1000,
    storage: "memory",
    ...overrides,
  };
}

function makeDeferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e?: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function makeMemoryPrefStore(initial: EditorSoundEngineId | null = null) {
  let value: EditorSoundEngineId | null = initial;
  const writes: EditorSoundEngineId[] = [];
  const store: SoundEnginePreferenceStorePort = {
    read: () => value,
    write: (id) => { value = id; writes.push(id); },
  };
  return { store, writes, getValue: () => value };
}

function makeFakeFile(name: string, size: number, arrayBufferImpl?: () => Promise<ArrayBuffer>): File {
  const blob = new Blob([new Uint8Array(0)], { type: "application/octet-stream" });
  const file = new File([blob], name, { type: "application/octet-stream" });
  Object.defineProperty(file, "size", { value: size, configurable: true });
  Object.defineProperty(file, "arrayBuffer", {
    value: arrayBufferImpl ?? (async () => new Uint8Array([1, 2, 3, 4]).buffer),
    configurable: true,
  });
  return file;
}

function attachSelectedFile(input: HTMLInputElement, file: File): void {
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function flushUi(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>((r) => queueMicrotask(r));
}

describe("SEUI-05: Sound Engine Switcher, Dropzone, FileSpec, StateMachine & Coexistence", () => {
  it("AC-3/AC-6: omits sound engine hooks when absent and renders all hooks as native buttons when wired", () => {
    const absent = new TimbrePanelView({ dispatch: vi.fn(), getQualityMode: () => "fast-offline", onSelectQualityMode: vi.fn() });
    expect(absent.root.querySelector('[data-testid="sound-engine-group"]')).toBeNull();
    expect(absent.root.querySelector('[data-testid="soundbank-status"]')).toBeNull();
    expect(absent.root.querySelector('[data-testid="playback-quality-select"]')).not.toBeNull();

    const cb: TimbreSoundEngineCallbacks = {
      getSoundEngineStatus: () => makeSeStatus(),
      onSelectSoundEngine: vi.fn(async (id) => ({ ok: true as const, activeEngineId: id, status: makeSeStatus({ activeEngineId: id, requestedEngineId: id, phase: "ready" }) })),
      getLocalSoundFont: () => null,
      onLoadLocalSoundFont: vi.fn(async () => ({ ok: true as const, metadata: makeLocalMeta() })),
      onClearLocalSoundFont: vi.fn(async () => ({ ok: true as const, cleared: true })),
    };
    const pref = makeMemoryPrefStore("cc0-acoustic");
    const view = new TimbrePanelView({ dispatch: vi.fn(), getQualityMode: () => "fast-offline", onSelectQualityMode: vi.fn(), ...cb, preferenceStore: pref.store });
    const session = makeBootedSession();
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(session.snapshot());

    const requiredIds = [
      "sound-engine-group",
      "sound-engine-mode-fast-offline",
      "sound-engine-mode-studio-samples",
      "sound-engine-mode-cc0-acoustic",
      "sound-engine-mode-soundfont",
      "soundfont-dropzone",
      "soundfont-local-file-input",
      "soundfont-local-pick-btn",
      "soundfont-local-clear-btn",
      "soundfont-local-meta",
      "soundbank-status",
      "playback-quality-select",
    ];
    for (const tid of requiredIds) {
      expect(view.root.querySelector(`[data-testid="${tid}"]`), `missing ${tid}`).not.toBeNull();
    }
    for (const id of ["fast-offline", "studio-samples", "cc0-acoustic", "soundfont"] as const) {
      const btn = view.root.querySelector(`[data-testid="sound-engine-mode-${id}"]`) as HTMLButtonElement;
      expect(btn.tagName).toBe("BUTTON");
      expect(btn.type).toBe("button");
      expect(btn.getAttribute("aria-pressed")).toBe(id === "fast-offline" ? "true" : "false");
    }
    expect((view.root.querySelector('[data-testid="soundfont-local-pick-btn"]') as HTMLButtonElement).tagName).toBe("BUTTON");
    const clearBtn = view.root.querySelector('[data-testid="soundfont-local-clear-btn"]') as HTMLButtonElement;
    expect(clearBtn.tagName).toBe("BUTTON");
    expect(clearBtn.hidden).toBe(true);

    // Passive mount read populates data-saved-engine with 0 auto-switches
    const status = view.root.querySelector('[data-testid="soundbank-status"]') as HTMLElement;
    expect(status.getAttribute("role")).toBe("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.dataset.engine).toBe("fast-offline");
    expect(status.dataset.phase).toBe("idle");
    expect(status.dataset.savedEngine).toBe("cc0-acoustic");
    expect(cb.onSelectSoundEngine).not.toHaveBeenCalled();

    // NativeControlKeyGuard preserves Space/Enter/Escape for native buttons
    const plain = { ctrlKey: false, metaKey: false, altKey: false };
    expect(NativeControlKeyGuard.classifyCanvasTargetKey("BUTTON", "", { key: "Enter", code: "Enter", ...plain })).toBe("passthrough");
    expect(NativeControlKeyGuard.classifyCanvasTargetKey("BUTTON", "", { key: " ", code: "Space", ...plain })).toBe("forward");
  });

  it("AC-5: enforces LocalSoundFontFileSpec extension, empty, and exact 128 MiB boundaries pre-read", () => {
    expect(LocalSoundFontFileSpec.validate(null).ok).toBe(false);
    expect(LocalSoundFontFileSpec.validate({ name: "notes.txt", size: 100 })).toMatchObject({ ok: false, code: "unsupported-extension" });
    expect(LocalSoundFontFileSpec.validate({ name: "choir.wav", size: 100 })).toMatchObject({ ok: false, code: "unsupported-extension" });
    expect(LocalSoundFontFileSpec.validate({ name: "empty.sf2", size: 0 })).toMatchObject({ ok: false, code: "empty-file" });
    expect(LocalSoundFontFileSpec.validate({ name: "exact.sf2", size: MAX_LOCAL_SOUNDFONT_BYTES })).toMatchObject({ ok: true, format: "sf2" });
    expect(LocalSoundFontFileSpec.validate({ name: "UPPER.SF3", size: MAX_LOCAL_SOUNDFONT_BYTES })).toMatchObject({ ok: true, format: "sf3" });
    expect(LocalSoundFontFileSpec.validate({ name: "huge.sf2", size: MAX_LOCAL_SOUNDFONT_BYTES + 1 })).toMatchObject({ ok: false, code: "size-limit-exceeded" });
    expect(LocalSoundFontFileSpec.formatBytes(0)).toBe("0 B");
    expect(LocalSoundFontFileSpec.formatBytes(512)).toBe("512 B");
    expect(LocalSoundFontFileSpec.formatBytes(2048)).toBe("2.0 KB");
    expect(LocalSoundFontFileSpec.formatBytes(2 * 1024 * 1024)).toBe("2.0 MB");
  });

  it("AC-4: validates SoundEnginePreferenceVO and tolerates corrupt/throwing localStorage", () => {
    expect(SoundEnginePreferenceVO.parse("cc0-acoustic")?.engineId()).toBe("cc0-acoustic");
    expect(SoundEnginePreferenceVO.parse("bogus")).toBeNull();
    expect(SoundEnginePreferenceVO.parse(null)).toBeNull();

    const orig = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const store = new BrowserSoundEnginePreferenceStore();
    try {
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem: () => "invalid-engine", setItem: () => { throw new Error("SecurityError"); } },
      });
      expect(store.read()).toBeNull();
      expect(() => store.write("soundfont")).not.toThrow();

      const map = new Map<string, string>();
      Object.defineProperty(globalThis, "localStorage", {
        configurable: true,
        value: { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } },
      });
      store.write("soundfont");
      expect(map.get(SOUND_ENGINE_STORAGE_KEY)).toBe("soundfont");
      expect(store.read()).toBe("soundfont");
    } finally {
      if (orig) Object.defineProperty(globalThis, "localStorage", orig);
    }
  });

  it("AC-3/AC-4: fences out-of-order mode switch & file.arrayBuffer promises, shows %/byte progress, and persists only on ok", async () => {
    let status = makeSeStatus();
    let localMeta: EditorLocalSoundFontMetadata | null = null;
    const cc0Def = makeDeferred<EditorSoundEngineActivationResult>();
    const fastDef = makeDeferred<EditorSoundEngineActivationResult>();
    const onSelect = vi.fn((id: EditorSoundEngineId) => (id === "cc0-acoustic" ? cc0Def.promise : fastDef.promise));
    const bufDef = makeDeferred<ArrayBuffer>();
    const onLoadLocal = vi.fn(async (): Promise<EditorLoadLocalSoundFontResult> => ({ ok: true, metadata: makeLocalMeta() }));
    const onClearLocal = vi.fn(async (): Promise<EditorClearLocalSoundFontResult> => ({ ok: true, cleared: true }));
    const pref = makeMemoryPrefStore(null);

    const view = new TimbrePanelView({
      dispatch: vi.fn(),
      getSoundEngineStatus: () => status,
      onSelectSoundEngine: onSelect,
      getLocalSoundFont: () => localMeta,
      onLoadLocalSoundFont: onLoadLocal,
      onClearLocalSoundFont: onClearLocal,
      preferenceStore: pref.store,
    });
    const statusEl = view.root.querySelector('[data-testid="soundbank-status"]') as HTMLElement;
    const cc0Btn = view.root.querySelector('[data-testid="sound-engine-mode-cc0-acoustic"]') as HTMLButtonElement;
    const fastBtn = view.root.querySelector('[data-testid="sound-engine-mode-fast-offline"]') as HTMLButtonElement;

    // Progress percentage & byte-only fallback formatting
    view.syncSoundEngineStatus(makeSeStatus({
      requestedEngineId: "cc0-acoustic", phase: "loading",
      progress: { phase: "asset", assetPath: "cc0/a.wav", loadedBytes: 500, totalBytes: 1000, fraction: 0.42, fromCache: false },
    }), null);
    expect(statusEl.textContent).toContain("42%");
    view.syncSoundEngineStatus(makeSeStatus({
      requestedEngineId: "cc0-acoustic", phase: "loading",
      progress: { phase: "asset", assetPath: "cc0/a.wav", loadedBytes: 2048, totalBytes: null, fraction: null, fromCache: false },
    }), null);
    expect(statusEl.textContent).toContain("2.0 KB");

    // Stale cc0-acoustic resolving AFTER newer fast-offline click is discarded
    cc0Btn.click();
    expect(cc0Btn.dataset.loading).toBe("true");
    fastBtn.click();
    status = makeSeStatus({ activeEngineId: "fast-offline", requestedEngineId: "fast-offline", phase: "ready" });
    fastDef.resolve({ ok: true, activeEngineId: "fast-offline", status });
    await flushUi();
    status = makeSeStatus({ activeEngineId: "cc0-acoustic", requestedEngineId: "cc0-acoustic", phase: "ready" });
    cc0Def.resolve({ ok: true, activeEngineId: "cc0-acoustic", status });
    await flushUi();
    expect(pref.writes).toEqual(["fast-offline"]);
    expect(statusEl.dataset.savedEngine).toBe("fast-offline");

    // Stale file.arrayBuffer() resolving AFTER newer mode click never calls onLoadLocalSoundFont
    const fileInput = view.root.querySelector('[data-testid="soundfont-local-file-input"]') as HTMLInputElement;
    attachSelectedFile(fileInput, makeFakeFile("slow.sf2", 1024, () => bufDef.promise));
    fastBtn.click();
    status = makeSeStatus({ activeEngineId: "fast-offline", requestedEngineId: "fast-offline", phase: "ready" });
    fastDef.resolve({ ok: true, activeEngineId: "fast-offline", status });
    bufDef.resolve(new Uint8Array([9, 9]).buffer);
    await flushUi();
    expect(onLoadLocal).not.toHaveBeenCalled();

    // Pre-read rejection never calls onLoadLocalSoundFont and resets fileInput.value
    attachSelectedFile(fileInput, makeFakeFile("notes.txt", 100));
    await flushUi();
    expect(onLoadLocal).not.toHaveBeenCalled();
    expect(statusEl.textContent).toContain("Unsupported file type");
    expect(fileInput.value).toBe("");

    // Drag-depth stability over nested children
    const dropzone = view.root.querySelector('[data-testid="soundfont-dropzone"]') as HTMLElement;
    dropzone.dispatchEvent(new Event("dragenter", { bubbles: true }));
    dropzone.dispatchEvent(new Event("dragenter", { bubbles: true }));
    dropzone.dispatchEvent(new Event("dragleave", { bubbles: true }));
    expect(dropzone.classList.contains("is-dragover")).toBe(true);
    dropzone.dispatchEvent(new Event("dragleave", { bubbles: true }));
    expect(dropzone.classList.contains("is-dragover")).toBe(false);

    // Clear pulls fresh status & metadata even when onSoundEngineStatus doesn't push
    localMeta = makeLocalMeta();
    view.syncSoundEngineStatus(makeSeStatus({ activeEngineId: "soundfont", requestedEngineId: "soundfont", phase: "ready" }), localMeta);
    const clearBtn = view.root.querySelector('[data-testid="soundfont-local-clear-btn"]') as HTMLButtonElement;
    expect(clearBtn.hidden).toBe(false);
    expect(view.root.querySelector('[data-testid="soundfont-local-meta"]')?.textContent).toContain("test-choir.sf2 · SF2 · 2 presets · 4.0 KB");
    onClearLocal.mockImplementationOnce(async () => { localMeta = null; status = makeSeStatus({ phase: "ready" }); return { ok: true, cleared: true }; });
    clearBtn.click();
    await flushUi();
    expect(clearBtn.hidden).toBe(true);
    expect(view.root.querySelector('[data-testid="soundfont-local-meta"]')?.textContent).toContain("No local SoundFont loaded");
  });

  it("AC-4/AC-6: handles ?audio=synth lock on switch and local drop, plus read-only #s= enabled parity", async () => {
    const lockedStatus = makeSeStatus({
      activeEngineId: "fast-offline", requestedEngineId: "cc0-acoustic", phase: "fallback",
      fallbackReason: "force-synth-locked", detail: "Locked by ?audio=synth",
    });
    const pref = makeMemoryPrefStore("studio-samples");
    const view = new TimbrePanelView({
      dispatch: vi.fn(),
      getQualityMode: () => "fast-offline",
      onSelectQualityMode: vi.fn(),
      getSoundEngineStatus: () => lockedStatus,
      onSelectSoundEngine: vi.fn(async () => ({
        ok: false as const, activeEngineId: "fast-offline" as const,
        reason: "force-synth-locked" as const, detail: "Locked by ?audio=synth", status: lockedStatus,
      })),
      getLocalSoundFont: () => null,
      onLoadLocalSoundFont: vi.fn(async () => ({
        ok: false as const, reason: "force-synth-locked" as const, detail: "Locked by ?audio=synth",
      })),
      onClearLocalSoundFont: vi.fn(async () => ({ ok: true as const, cleared: false })),
      preferenceStore: pref.store,
    });
    const session = makeBootedSession(makeScoreWithCustom(), true);
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(session.snapshot());

    // Read-only #s= link keeps all sound engine & quality controls enabled
    expect((view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement).disabled).toBe(true);
    expect((view.root.querySelector('[data-testid="playback-quality-select"]') as HTMLSelectElement).disabled).toBe(false);
    expect((view.root.querySelector('[data-testid="sound-engine-mode-cc0-acoustic"]') as HTMLButtonElement).disabled).toBe(false);
    expect((view.root.querySelector('[data-testid="soundfont-local-file-input"]') as HTMLInputElement).disabled).toBe(false);
    expect((view.root.querySelector('[data-testid="soundfont-local-pick-btn"]') as HTMLButtonElement).disabled).toBe(false);

    // Attempt mode switch under ?audio=synth
    (view.root.querySelector('[data-testid="sound-engine-mode-cc0-acoustic"]') as HTMLButtonElement).click();
    await flushUi();
    const statusEl = view.root.querySelector('[data-testid="soundbank-status"]') as HTMLElement;
    expect(statusEl.dataset.fallbackReason).toBe("force-synth-locked");
    expect(statusEl.dataset.phase).toBe("fallback");
    expect((view.root.querySelector('[data-testid="sound-engine-mode-fast-offline"]') as HTMLButtonElement).getAttribute("aria-pressed")).toBe("true");
    expect(pref.writes).toEqual([]);

    // Attempt local .sf2 upload under ?audio=synth
    attachSelectedFile(view.root.querySelector('[data-testid="soundfont-local-file-input"]') as HTMLInputElement, makeFakeFile("choir.sf2", 1024));
    await flushUi();
    expect(statusEl.dataset.fallbackReason).toBe("force-synth-locked");
    expect(statusEl.dataset.phase).toBe("fallback");
    expect(pref.writes).toEqual([]);

    // Direct SoundEngineUiStateMachine + ViewModel sanity check
    const sm = new SoundEngineUiStateMachine(makeSeStatus(), null, null);
    sm.dragEnter();
    expect(SoundEngineStatusViewModel.fromState(sm.snapshot()).isDragOver).toBe(true);
    sm.resetDrag();
    expect(SoundEngineStatusViewModel.fromState(sm.snapshot()).isDragOver).toBe(false);
  });
});

describe("ETUI-04: TimbrePanelView multi-part chips, groups, mixed-state, focus & XSS (AC-5..AC-8)", () => {
  function mountPanel(score: ScoreDTO, readOnly = false) {
    const dispatched: Parameters<EditorSession["applyAction"]>[0][] = [];
    const session = makeBootedSession(score, readOnly);
    const view = new TimbrePanelView({
      dispatch: (action) => {
        dispatched.push(action);
        session.applyAction(action);
      },
    });
    document.body.appendChild(view.root);
    session.applyAction({ type: "ToggleTimbrePanel", open: true });
    view.render(session.snapshot());
    return { view, session, dispatched, cleanup: () => view.root.remove() };
  }

  function makeBootableTopology(defs: ReadonlyArray<{ readonly partId: string; readonly name: string; readonly shortName: string; readonly role: ScoreDTO["parts"][number]["role"] }>): ScoreDTO {
    const base = makeSatbFixture();
    const staffTpl = base.parts[0]!.staves[0]!;
    return {
      ...base,
      parts: defs.map((d) => ({
        partId: d.partId,
        name: d.name,
        shortName: d.shortName,
        role: d.role,
        staves: [{ ...staffTpl, staffId: `st_${d.partId}` }],
      })),
    };
  }

  it("AC-5: adapts chip and section group visibility across solo, SATB, SA-only, and string quartet topologies", () => {
    // Solo 1-part score
    const solo = makeBootableTopology([{ partId: "p_solo", name: "Solo", shortName: "S", role: "soprano" }]);
    const sSolo = mountPanel(solo);
    try {
      expect((sSolo.view.root.querySelector(".jiwa-timbre-groups") as HTMLElement).hidden).toBe(true);
      expect((sSolo.view.root.querySelector(".jiwa-timbre-part-chips") as HTMLElement).hidden).toBe(true);
      expect((sSolo.view.root.querySelector('[data-testid="timbre-part-select"]') as HTMLSelectElement).value).toBe("p_solo");
    } finally { sSolo.cleanup(); }

    // SATB 4-part score
    const satb = makeSatbFixture();
    const sSatb = mountPanel(satb);
    try {
      const chips = Array.from(sSatb.view.root.querySelectorAll('[data-testid="timbre-part-chip"]')) as HTMLButtonElement[];
      expect(chips).toHaveLength(4);
      expect(chips.map((c) => c.dataset.partId)).toEqual(["p_s", "p_a", "p_t", "p_b"]);
      expect(chips.map((c) => c.textContent)).toEqual(["Soprano", "Alto", "Tenor", "Bass"]);
      expect(chips[0]!.getAttribute("aria-pressed")).toBe("true");
      expect(chips[0]!.dataset.soleSelected).toBe("true");
      expect(chips[0]!.disabled).toBe(false);

      const allBtn = sSatb.view.root.querySelector('[data-testid="timbre-group-all"]') as HTMLButtonElement;
      const upperBtn = sSatb.view.root.querySelector('[data-testid="timbre-group-upper"]') as HTMLButtonElement;
      const lowerBtn = sSatb.view.root.querySelector('[data-testid="timbre-group-lower"]') as HTMLButtonElement;
      expect(allBtn.hidden).toBe(false);
      expect(upperBtn.hidden).toBe(false);
      expect(lowerBtn.hidden).toBe(false);

      lowerBtn.click();
      sSatb.view.render(sSatb.session.snapshot());
      expect(lowerBtn.getAttribute("aria-pressed")).toBe("true");
      expect(allBtn.getAttribute("aria-pressed")).toBe("false");
      expect(chips[2]!.getAttribute("aria-pressed")).toBe("true");
      expect(chips[3]!.getAttribute("aria-pressed")).toBe("true");
      expect(chips[0]!.dataset.soleSelected).toBeUndefined();
    } finally { sSatb.cleanup(); }

    // SA-only choir: all visible, upper & lower hidden
    const saOnly = makeBootableTopology([
      { partId: "p_s", name: "Soprano", shortName: "S", role: "soprano" },
      { partId: "p_a", name: "Alto", shortName: "A", role: "alto" },
    ]);
    const sSa = mountPanel(saOnly);
    try {
      expect((sSa.view.root.querySelector('[data-testid="timbre-group-all"]') as HTMLButtonElement).hidden).toBe(false);
      expect((sSa.view.root.querySelector('[data-testid="timbre-group-upper"]') as HTMLButtonElement).hidden).toBe(true);
      expect((sSa.view.root.querySelector('[data-testid="timbre-group-lower"]') as HTMLButtonElement).hidden).toBe(true);
    } finally { sSa.cleanup(); }

    // String Quartet: 4 chips & all visible, upper & lower hidden
    const quartet = makeBootableTopology([
      { partId: "p_v1", name: "Violin I", shortName: "V1", role: "violin" },
      { partId: "p_v2", name: "Violin II", shortName: "V2", role: "violin" },
      { partId: "p_va", name: "Viola", shortName: "Va", role: "viola" },
      { partId: "p_vc", name: "Cello", shortName: "Vc", role: "cello" },
    ]);
    const sQ = mountPanel(quartet);
    try {
      expect(sQ.view.root.querySelectorAll('[data-testid="timbre-part-chip"]')).toHaveLength(4);
      expect((sQ.view.root.querySelector('[data-testid="timbre-group-all"]') as HTMLButtonElement).hidden).toBe(false);
      expect((sQ.view.root.querySelector('[data-testid="timbre-group-upper"]') as HTMLButtonElement).hidden).toBe(true);
      expect((sQ.view.root.querySelector('[data-testid="timbre-group-lower"]') as HTMLButtonElement).hidden).toBe(true);
    } finally { sQ.cleanup(); }
  });

  it("AC-6: displays mixed-state badge, Mixed presets option (preserving 14 built-ins), disabled delete, and Mixed slider outputs", () => {
    const base = makeSatbFixture();
    const customPreset: CustomTimbrePreset = { id: "my-warm", name: "My Warm", basePresetId: "choir-ooh", shape: { brightnessPct: 40 } };
    const mixedScore: ScoreDTO = {
      ...withPartTimbre(
        withPartTimbre(base, "p_s", "custom:my-warm", { brightnessPct: 85 }),
        "p_t",
        "choir-ooh",
        { brightnessPct: 30 },
      ),
      customTimbres: [customPreset],
    };

    const { view, session, dispatched, cleanup } = mountPanel(mixedScore);
    try {
      // Single target: badge hidden
      const badge = view.root.querySelector('[data-testid="timbre-mixed-badge"]') as HTMLParagraphElement;
      expect(badge.hidden).toBe(true);
      expect(badge.getAttribute("role")).toBe("status");
      expect(badge.getAttribute("aria-live")).toBe("polite");

      // Select all 4 parts -> mixed preset & brightness
      session.applyAction({ type: "SelectTimbreGroup", group: "all" });
      view.render(session.snapshot());

      expect(badge.hidden).toBe(false);
      expect(badge.textContent).toContain("Mixed values across 4 parts");

      const presetSelect = view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement;
      expect(presetSelect.value).toBe("");
      expect(presetSelect.dataset.mixed).toBe("true");
      expect(presetSelect.querySelectorAll('optgroup[label="Built-In"] option')).toHaveLength(14);
      const mixedOpt = presetSelect.querySelector('option[value=""]') as HTMLOptionElement;
      expect(mixedOpt.disabled).toBe(true);
      expect(mixedOpt.hidden).toBe(false);
      expect(mixedOpt.textContent).toBe("Mixed presets…");
      expect((view.root.querySelector('[data-testid="timbre-delete-custom-btn"]') as HTMLButtonElement).disabled).toBe(true);

      // Selecting even the primary part's own custom preset fires change
      dispatched.length = 0;
      presetSelect.value = "custom:my-warm";
      presetSelect.dispatchEvent(new Event("change"));
      expect(dispatched).toEqual([{ type: "SetPartTimbrePreset", presetId: "custom:my-warm" }]);

      // Differing slider output reads "Mixed" while staying interactive
      const brightInput = view.root.querySelector('[data-testid="timbre-slider-brightness"]') as HTMLInputElement;
      const brightOut = view.root.querySelector('output[for="jiwa-timbre-slider-brightness"]') as HTMLOutputElement;
      expect(brightInput.disabled).toBe(false);
      expect(brightInput.getAttribute("aria-valuetext")).toBe("Mixed");
      expect(brightOut.textContent).toBe("Mixed");
      expect(brightOut.dataset.mixed).toBe("true");

      // Dragging a mixed slider immediately clears Mixed state
      brightInput.value = "72";
      brightInput.dispatchEvent(new Event("input"));
      expect(brightOut.textContent).toBe("72%");
      expect(brightOut.dataset.mixed).toBeUndefined();
      expect(brightInput.getAttribute("aria-valuetext")).toBeNull();
    } finally { cleanup(); }
  });

  it("AC-7: preserves DOM focus across chip clicks and slider input, invalidates cache on role change, and prevents XSS", () => {
    const xssName = '<img src=x onerror="window.__xss=1">';
    const satb = makeBootableTopology([
      { partId: "p_s", name: xssName, shortName: "S", role: "soprano" },
      { partId: "p_a", name: "Alto", shortName: "A", role: "alto" },
      { partId: "p_t", name: "Tenor", shortName: "T", role: "tenor" },
      { partId: "p_b", name: "Bass", shortName: "B", role: "bass" },
    ]);
    const { view, session, cleanup } = mountPanel(satb);
    try {
      // XSS safety
      const chips = Array.from(view.root.querySelectorAll('[data-testid="timbre-part-chip"]')) as HTMLButtonElement[];
      expect(chips[0]!.textContent).toBe(xssName);
      expect(view.root.querySelectorAll("img")).toHaveLength(0);
      expect((window as unknown as { __xss?: number }).__xss).toBeUndefined();

      // Static source check: zero HTML injection sinks
      for (const rel of [
        "src/editor/adapters/timbrePanelViewModel.ts",
        "src/editor/adapters/timbrePanelView.ts",
        "src/editor/adapters/arrangeRightInspectorView.ts",
      ]) {
        const src = readFileSync(resolve(process.cwd(), rel), "utf8");
        expect(src).not.toMatch(/\b(innerHTML|outerHTML|insertAdjacentHTML)\b/);
      }

      // Focus stability on chip click + re-render
      const altoChip = chips[1]!;
      altoChip.focus();
      expect(document.activeElement).toBe(altoChip);
      altoChip.click();
      view.render(session.snapshot());
      expect(document.activeElement).toBe(altoChip);

      // Focus stability on slider input + re-render
      const brightInput = view.root.querySelector('[data-testid="timbre-slider-brightness"]') as HTMLInputElement;
      brightInput.focus();
      brightInput.value = "77";
      brightInput.dispatchEvent(new Event("input"));
      view.render(session.snapshot());
      expect(document.activeElement).toBe(brightInput);

      // Role change invalidates partOptionsSignature cache and updates data-role
      const updatedRoleScore: ScoreDTO = {
        ...satb,
        parts: satb.parts.map((p) => (p.partId === "p_t" ? { ...p, role: "alto" } : p)),
      };
      session.applyAction({
        type: "DispatchSucceeded",
        origin: "edit",
        score: updatedRoleScore,
        history: { revision: 2, cleanRevision: 1, isDirty: true, canUndo: true, canRedo: false },
        diagnostics: [],
      });
      view.render(session.snapshot());
      const updatedTenorChip = view.root.querySelector('[data-testid="timbre-part-chip"][data-part-id="p_t"]') as HTMLButtonElement;
      expect(updatedTenorChip.dataset.role).toBe("alto");
    } finally { cleanup(); }
  });

  it("AC-8: includes partId for single target, omits partId for multi target, preserves inspection on #s= lock, and hot-swaps during playback", () => {
    const satb = makeSatbFixture();
    const { view, session, dispatched, cleanup } = mountPanel(satb);
    try {
      // Single target includes partId
      dispatched.length = 0;
      const presetSelect = view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement;
      presetSelect.value = "choir-ooh";
      presetSelect.dispatchEvent(new Event("change"));
      expect(dispatched[0]).toEqual({ type: "SetPartTimbrePreset", partId: "p_s", presetId: "choir-ooh" });

      const resetBtn = view.root.querySelector('[data-testid="timbre-reset-btn"]') as HTMLButtonElement;
      dispatched.length = 0;
      resetBtn.click();
      expect(dispatched[0]).toEqual({ type: "ResetPartTimbre", partId: "p_s" });

      // Multi target omits partId on preset/shape/reset, keeps partId on SaveCustomTimbre
      session.applyAction({ type: "SelectTimbreGroup", group: "lower" });
      view.render(session.snapshot());
      dispatched.length = 0;
      presetSelect.value = "choir-ooh";
      presetSelect.dispatchEvent(new Event("change"));
      expect(dispatched[0]).toEqual({ type: "SetPartTimbrePreset", presetId: "choir-ooh" });

      const brightInput = view.root.querySelector('[data-testid="timbre-slider-brightness"]') as HTMLInputElement;
      dispatched.length = 0;
      brightInput.value = "80";
      brightInput.dispatchEvent(new Event("input"));
      expect(dispatched[0]).toEqual({ type: "UpdatePartTimbreShape", patch: { brightnessPct: 80 } });

      dispatched.length = 0;
      resetBtn.click();
      expect(dispatched[0]).toEqual({ type: "ResetPartTimbre" });

      const nameInput = view.root.querySelector('[data-testid="timbre-save-custom-name"]') as HTMLInputElement;
      nameInput.value = "Lower Blend";
      dispatched.length = 0;
      (view.root.querySelector('[data-testid="timbre-save-custom-btn"]') as HTMLButtonElement).click();
      expect(dispatched[0]).toEqual({ type: "SaveCustomTimbre", partId: "p_t", name: "Lower Blend" });

      // Active playback: multi-part edit emits zero StopPlayback or CoalescedRenderScore effects
      const playingSession = makeBootedSession(satb);
      playingSession.applyAction({ type: "PlayToggle" });
      playingSession.applyAction({ type: "SelectTimbreGroup", group: "lower" });
      const res = playingSession.applyAction({ type: "SetPartTimbrePreset", presetId: "choir-ooh" });
      expect(res.effects.some((e) => e.type === "StopPlayback")).toBe(false);
      expect(res.effects.some((e) => e.type === "CoalescedRenderScore")).toBe(false);
    } finally { cleanup(); }

    // Read-only #s= link keeps chips, groups, part-select, and mixed badge enabled for inspection
    const mixedReadOnly = withPartTimbre(satb, "p_t", "choir-ooh");
    const ro = mountPanel(mixedReadOnly, true);
    try {
      ro.session.applyAction({ type: "SelectTimbreGroup", group: "all" });
      ro.view.render(ro.session.snapshot());
      expect((ro.view.root.querySelector('[data-testid="timbre-group-all"]') as HTMLButtonElement).disabled).toBe(false);
      expect((ro.view.root.querySelector('[data-testid="timbre-part-select"]') as HTMLSelectElement).disabled).toBe(false);
      const roChips = Array.from(ro.view.root.querySelectorAll('[data-testid="timbre-part-chip"]')) as HTMLButtonElement[];
      expect(roChips.every((c) => !c.disabled)).toBe(true);
      expect((ro.view.root.querySelector('[data-testid="timbre-mixed-badge"]') as HTMLElement).hidden).toBe(false);
      expect((ro.view.root.querySelector('[data-testid="timbre-preset-select"]') as HTMLSelectElement).disabled).toBe(true);
      expect((ro.view.root.querySelector('[data-testid="timbre-reset-btn"]') as HTMLButtonElement).disabled).toBe(true);
      expect((ro.view.root.querySelector('[data-testid="timbre-save-custom-name"]') as HTMLInputElement).disabled).toBe(true);
      expect((ro.view.root.querySelector('[data-testid="timbre-save-custom-btn"]') as HTMLButtonElement).disabled).toBe(true);
      expect((ro.view.root.querySelector('[data-testid="timbre-delete-custom-btn"]') as HTMLButtonElement).disabled).toBe(true);
      for (const slider of Array.from(ro.view.root.querySelectorAll('input[type="range"]')) as HTMLInputElement[]) {
        expect(slider.disabled).toBe(true);
      }
    } finally { ro.cleanup(); }
  });
});
