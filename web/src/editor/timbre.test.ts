import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { CustomTimbrePreset, HistoryMeta, ScoreDTO } from "../contracts";
import { BUILTIN_TIMBRE_PRESETS } from "../playback/core/timbrePresets";
import { FakePlayback, FakeTimbreStorage } from "./__tests__/fakes";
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
