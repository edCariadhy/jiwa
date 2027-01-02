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
