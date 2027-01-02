import type {
  BuiltinTimbrePresetID, Command, CustomTimbrePreset, InstrumentKind,
  PartDTO, PartRole, PartTimbre, PartTimbrePlan, ScoreDTO, TimbrePresetID, TimbreShape,
} from "../../contracts";
import type { EditorAction, EditorSnapshot } from "./actions";
import type { CursorPosition } from "./cursor";
import type { EditorEffect } from "./effects";
import { BaseSpec } from "./specifications";
import { TimbreMultiPartPolicy, TimbreTargetSetVO, type MultiPartTimbreSummary } from "./timbreMultiPartPolicy";

export type TimbreShapeKey = keyof TimbreShape;
export type TimbreAction = Extract<EditorAction, {
  type: "HydrateStoredCustomTimbres" | "ToggleTimbrePanel" | "CloseTimbrePanel" | "SelectTimbrePart"
    | "ToggleTimbrePart" | "SelectTimbreGroup" | "SetPartTimbrePreset" | "UpdatePartTimbreShape" | "ResetPartTimbre" | "SaveCustomTimbre" | "DeleteCustomTimbre";
}>;

export interface EditorBuiltinTimbreSpec {
  readonly id: BuiltinTimbrePresetID; readonly displayName: string; readonly instrument: InstrumentKind; readonly midiProgram: number;
  readonly brightnessPct: number; readonly attackMs: number; readonly releaseMs: number;
  readonly vibratoDepthCents: number; readonly vibratoRateTenthsHz: number; readonly warmthPct: number; readonly vowelMorphPct: number;
}

export type ResolvedShapeValues = { readonly [K in TimbreShapeKey]: number };

export const TIMBRE_SHAPE_KEYS: readonly TimbreShapeKey[] = [
  "brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents", "vibratoRateTenthsHz", "warmthPct", "vowelMorphPct",
];

export const TIMBRE_SHAPE_BOUNDS: Readonly<Record<TimbreShapeKey, readonly [number, number]>> = {
  brightnessPct: [0, 100], attackMs: [1, 500], releaseMs: [10, 2000],
  vibratoDepthCents: [0, 50], vibratoRateTenthsHz: [0, 100], warmthPct: [0, 100], vowelMorphPct: [0, 100],
};

function spec(
  id: BuiltinTimbrePresetID, displayName: string, instrument: InstrumentKind, midiProgram: number,
  brightnessPct: number, attackMs: number, releaseMs: number, vibratoDepthCents: number,
  vibratoRateTenthsHz: number, warmthPct: number, vowelMorphPct: number,
): EditorBuiltinTimbreSpec {
  return { id, displayName, instrument, midiProgram, brightnessPct, attackMs, releaseMs, vibratoDepthCents, vibratoRateTenthsHz, warmthPct, vowelMorphPct };
}

export const EDITOR_BUILTIN_TIMBRE_PRESETS: readonly EditorBuiltinTimbreSpec[] = [
  spec("choir-aah", "Choir Aah", "vocal", 53, 58, 45, 260, 12, 52, 62, 67),
  spec("choir-ooh", "Choir Ooh", "vocal", 54, 38, 65, 320, 10, 48, 78, 33),
  spec("choir-eeh", "Choir Eeh", "vocal", 53, 76, 35, 220, 14, 55, 42, 100),
  spec("choir-hum", "Choir Hum", "vocal", 53, 24, 85, 340, 6, 45, 86, 0),
  spec("grand-piano", "Grand Piano", "piano", 1, 68, 4, 380, 0, 50, 48, 0),
  spec("felt-piano", "Felt Piano", "piano", 1, 32, 18, 520, 0, 50, 82, 0),
  spec("electric-piano", "Electric Piano", "piano", 5, 55, 6, 420, 0, 48, 66, 0),
  spec("bowed-strings", "Bowed Strings", "strings", 49, 56, 75, 360, 14, 54, 72, 0),
  spec("pizzicato-strings", "Pizzicato Strings", "strings", 46, 64, 3, 140, 0, 50, 50, 0),
  spec("clarinet", "Clarinet", "woodwind", 72, 48, 22, 130, 5, 48, 68, 0),
  spec("flute", "Flute", "woodwind", 74, 74, 28, 160, 12, 52, 38, 0),
  spec("oboe", "Oboe", "woodwind", 69, 78, 18, 120, 10, 56, 36, 0),
  spec("french-horn", "French Horn", "brass", 61, 46, 42, 240, 4, 46, 76, 0),
  spec("pipe-organ", "Pipe Organ", "organ", 20, 72, 12, 280, 0, 50, 58, 0),
];

const BUILTIN_INDEX = new Map<string, EditorBuiltinTimbreSpec>(EDITOR_BUILTIN_TIMBRE_PRESETS.map((p) => [p.id, p]));
const CUSTOM_SLUG_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

function clampInt(key: TimbreShapeKey, raw: unknown): number | undefined {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return undefined;
  const [min, max] = TIMBRE_SHAPE_BOUNDS[key];
  return Math.max(min, Math.min(max, Math.round(raw)));
}

function shapeOfSpec(s: EditorBuiltinTimbreSpec): ResolvedShapeValues {
  return {
    brightnessPct: s.brightnessPct, attackMs: s.attackMs, releaseMs: s.releaseMs,
    vibratoDepthCents: s.vibratoDepthCents, vibratoRateTenthsHz: s.vibratoRateTenthsHz,
    warmthPct: s.warmthPct, vowelMorphPct: s.vowelMorphPct,
  };
}

function mergeResolved(base: ResolvedShapeValues, shape?: TimbreShape): ResolvedShapeValues {
  if (!shape) return base;
  const out: Record<TimbreShapeKey, number> = { ...base };
  for (const key of TIMBRE_SHAPE_KEYS) {
    const val = clampInt(key, shape[key]);
    if (val !== undefined) out[key] = val;
  }
  return out;
}

function sameCustomPreset(a: CustomTimbrePreset, b: CustomTimbrePreset): boolean {
  if (a.id !== b.id || a.name !== b.name || a.basePresetId !== b.basePresetId) return false;
  return TimbreShapeDraftVO.fromShape(a.shape).equals(TimbreShapeDraftVO.fromShape(b.shape));
}

function equalPartTimbre(a: PartTimbre | undefined, b: PartTimbre): boolean {
  if (!a || a.presetId !== b.presetId) return false;
  return TimbreShapeDraftVO.fromShape(a.shape).equals(TimbreShapeDraftVO.fromShape(b.shape));
}

/** Immutable Value Object validating custom timbre display names and normalized ASCII slugs. */
export class CustomTimbreNameVO {
  private constructor(private readonly cleanName: string, private readonly cleanSlug: string) {}

  public static parse(raw: string): { readonly ok: true; readonly value: CustomTimbreNameVO } | { readonly ok: false; readonly error: string } {
    const trimmed = raw.trim();
    if (trimmed.length === 0) return { ok: false, error: "Preset name is required." };
    if (Array.from(trimmed).length > 80) return { ok: false, error: "Preset name must be 80 characters or fewer." };
    const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
    if (!CUSTOM_SLUG_RE.test(slug)) return { ok: false, error: "Preset name must contain at least one letter or digit." };
    return { ok: true, value: new CustomTimbreNameVO(trimmed, slug) };
  }

  public displayName(): string { return this.cleanName; }
  public slug(): string { return this.cleanSlug; }
  public presetRef(): TimbrePresetID { return `custom:${this.cleanSlug}`; }
}

/** Immutable Value Object for sparse integer timbre shape overrides preserving explicit 0s. */
export class TimbreShapeDraftVO {
  private readonly values: Partial<Record<TimbreShapeKey, number>>;
  private constructor(values: Partial<Record<TimbreShapeKey, number>>) {
    this.values = Object.freeze({ ...values });
  }

  public static fromShape(shape?: TimbreShape): TimbreShapeDraftVO {
    const out: Partial<Record<TimbreShapeKey, number>> = {};
    if (!shape) return new TimbreShapeDraftVO(out);
    for (const key of TIMBRE_SHAPE_KEYS) {
      const v = clampInt(key, shape[key]);
      if (v !== undefined) out[key] = v;
    }
    return new TimbreShapeDraftVO(out);
  }

  public withPatch(patch: TimbreShape): TimbreShapeDraftVO {
    const next: Partial<Record<TimbreShapeKey, number>> = { ...this.values };
    for (const key of TIMBRE_SHAPE_KEYS) {
      const v = clampInt(key, patch[key]);
      if (v !== undefined) next[key] = v;
    }
    return new TimbreShapeDraftVO(next);
  }

  public pruneAgainst(base: ResolvedShapeValues): TimbreShapeDraftVO {
    const pruned: Partial<Record<TimbreShapeKey, number>> = {};
    for (const key of TIMBRE_SHAPE_KEYS) {
      const v = this.values[key];
      if (v !== undefined && v !== base[key]) pruned[key] = v;
    }
    return new TimbreShapeDraftVO(pruned);
  }

  public equals(other: TimbreShapeDraftVO): boolean {
    return TIMBRE_SHAPE_KEYS.every((k) => this.values[k] === other.values[k]);
  }

  public toDTO(): TimbreShape | undefined {
    const keys = TIMBRE_SHAPE_KEYS.filter((k) => this.values[k] !== undefined);
    if (keys.length === 0) return undefined;
    const dto: Record<string, number> = {};
    for (const k of keys) dto[k] = this.values[k]!;
    return Object.freeze(dto) as TimbreShape;
  }
}

export class CanMutateTimbreSpec extends BaseSpec<{ readonly score: ScoreDTO | null; readonly readOnlyHashLock: boolean }> {
  public isSatisfiedBy(ctx: { readonly score: ScoreDTO | null; readonly readOnlyHashLock: boolean }): boolean {
    return ctx.score !== null && !ctx.readOnlyHashLock;
  }
}

const CAN_MUTATE_TIMBRE_SPEC = new CanMutateTimbreSpec();

function resolveBuiltinForCustom(
  customId: string, presets: readonly CustomTimbrePreset[], seen = new Set<string>(),
): { readonly baseSpec: EditorBuiltinTimbreSpec; readonly shape?: TimbreShape } | null {
  if (seen.has(customId)) return null;
  seen.add(customId);
  const found = presets.find((p) => p.id === customId);
  if (!found) return null;
  const direct = TimbrePolicy.lookupBuiltin(found.basePresetId);
  if (direct) return { baseSpec: direct, shape: found.shape };
  const nestedId = TimbrePolicy.extractCustomId(found.basePresetId);
  if (!nestedId) return null;
  const parent = resolveBuiltinForCustom(nestedId, presets, seen);
  if (!parent) return null;
  return { baseSpec: parent.baseSpec, shape: TimbreShapeDraftVO.fromShape(parent.shape).withPatch(found.shape ?? {}).toDTO() };
}

function parseStrictShape(rawShape: unknown): { readonly ok: true; readonly shape?: TimbreShape } | { readonly ok: false } {
  if (rawShape === undefined) return { ok: true };
  if (typeof rawShape !== "object" || rawShape === null || Array.isArray(rawShape)) return { ok: false };
  const rec = rawShape as Record<string, unknown>;
  const out: Record<string, number> = {};
  let hasAny = false;
  for (const key of TIMBRE_SHAPE_KEYS) {
    const val = rec[key];
    if (val === undefined) continue;
    const [min, max] = TIMBRE_SHAPE_BOUNDS[key];
    if (typeof val !== "number" || !Number.isInteger(val) || val < min || val > max) return { ok: false };
    out[key] = val;
    hasAny = true;
  }
  return { ok: true, ...(hasAny ? { shape: Object.freeze(out) as TimbreShape } : {}) };
}

function sanitizeSinglePreset(item: unknown): CustomTimbrePreset | null {
  if (typeof item !== "object" || item === null || Array.isArray(item)) return null;
  const rec = item as Record<string, unknown>;
  if (typeof rec.id !== "string" || !CUSTOM_SLUG_RE.test(rec.id)) return null;
  if (typeof rec.name !== "string") return null;
  const parsedName = CustomTimbreNameVO.parse(rec.name);
  if (!parsedName.ok) return null;
  if (typeof rec.basePresetId !== "string" || !TimbrePolicy.isBuiltinPresetId(rec.basePresetId)) return null;
  const parsedShape = parseStrictShape(rec.shape);
  if (!parsedShape.ok) return null;
  return Object.freeze({ id: rec.id, name: parsedName.value.displayName(), basePresetId: rec.basePresetId, ...(parsedShape.shape ? { shape: parsedShape.shape } : {}) });
}

function resolveBaseLayer(
  part: PartDTO, customPresets: readonly CustomTimbrePreset[],
): { readonly presetId: TimbrePresetID; readonly baseSpec: EditorBuiltinTimbreSpec; readonly baseShape: ResolvedShapeValues } | null {
  const effectivePresetId = part.timbre?.presetId ?? TimbrePolicy.defaultPresetForRole(part.role);
  const customId = TimbrePolicy.extractCustomId(effectivePresetId);
  if (customId) {
    const resolved = resolveBuiltinForCustom(customId, customPresets);
    if (!resolved) return null;
    return { presetId: effectivePresetId, baseSpec: resolved.baseSpec, baseShape: mergeResolved(shapeOfSpec(resolved.baseSpec), resolved.shape) };
  }
  const specEntry = TimbrePolicy.lookupBuiltin(effectivePresetId);
  if (!specEntry) return null;
  return { presetId: specEntry.id, baseSpec: specEntry, baseShape: shapeOfSpec(specEntry) };
}

function upsertStoredPresets(
  existing: readonly CustomTimbrePreset[], incoming: readonly CustomTimbrePreset[],
): { readonly next: readonly CustomTimbrePreset[]; readonly changed: boolean } {
  const next = [...existing];
  let changed = false;
  for (const preset of incoming) {
    const idx = next.findIndex((p) => p.id === preset.id);
    if (idx === -1) { next.push(preset); changed = true; }
    else if (!sameCustomPreset(next[idx]!, preset)) { next[idx] = preset; changed = true; }
  }
  return { next: changed ? next : existing, changed };
}

function handleDeletePreset(
  id: string, snap: EditorSnapshot,
): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] } {
  const score = snap.score!;
  const inScore = (score.customTimbres ?? []).some((p) => p.id === id);
  const nextStored = snap.storedCustomTimbres.filter((p) => p.id !== id);
  const storedChanged = nextStored.length !== snap.storedCustomTimbres.length;
  const nextHydrated = snap.hydratedCustomTimbreIds.filter((hid) => hid !== id);
  const hydratedChanged = nextHydrated.length !== snap.hydratedCustomTimbreIds.length;
  const effects: EditorEffect[] = [];
  if (storedChanged) effects.push({ type: "PersistCustomTimbres", presets: nextStored });
  if (inScore) effects.push({ type: "DispatchTimbreCommand", command: { type: "DeleteCustomTimbre", id } });
  const state = storedChanged || hydratedChanged ? { ...snap, storedCustomTimbres: nextStored, hydratedCustomTimbreIds: nextHydrated } : snap;
  return { state, effects };
}

function collapseCommands(commands: readonly Command[], label: string): Command | null {
  return commands.length === 0 ? null : commands.length === 1 ? commands[0]! : { type: "BatchCommand", commands, label };
}

function handleMutatingTimbreAction(
  action: Exclude<TimbreAction, { type: "HydrateStoredCustomTimbres" | "ToggleTimbrePanel" | "CloseTimbrePanel" | "SelectTimbrePart" | "ToggleTimbrePart" | "SelectTimbreGroup" }>,
  snap: EditorSnapshot,
): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] } {
  if (!CAN_MUTATE_TIMBRE_SPEC.isSatisfiedBy({ score: snap.score, readOnlyHashLock: snap.rehearsal.readOnlyHashLock })) {
    const effects: EditorEffect[] = snap.score ? [{ type: "AnnouncePolite", message: "Timbre editing is unavailable on a read-only rehearsal link." }] : [];
    return { state: snap, effects };
  }
  const score = snap.score!;
  if (action.type === "DeleteCustomTimbre") return handleDeletePreset(action.id, snap);
  const targetPartIds = action.partId
    ? TimbreMultiPartPolicy.resolveTargetPartIds(score, [action.partId], action.partId, snap.cursor)
    : TimbreMultiPartPolicy.resolveTargetPartIds(score, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor);
  if (targetPartIds.length === 0) return { state: snap, effects: [] };
  if (action.type === "SaveCustomTimbre") {
    const res = TimbrePolicy.buildSaveCustomPreset(score, targetPartIds[0]!, action.name, snap.storedCustomTimbres);
    return { state: snap, effects: [res.ok ? { type: "DispatchTimbreCommand", command: { type: "SaveCustomTimbre", preset: res.preset } } : { type: "AnnouncePolite", message: res.error }] };
  }
  const cmd = action.type === "SetPartTimbrePreset"
    ? TimbrePolicy.buildSetPresetCommandForParts(score, targetPartIds, action.presetId, snap.storedCustomTimbres)
    : action.type === "UpdatePartTimbreShape"
      ? TimbrePolicy.buildUpdateShapeCommandForParts(score, targetPartIds, action.patch, snap.storedCustomTimbres)
      : TimbrePolicy.buildResetCommandForParts(score, targetPartIds);
  return { state: snap, effects: cmd ? [{ type: "DispatchTimbreCommand", command: cmd }] : [] };
}

/** Pure domain Policy consolidating the 14-preset catalog, validation, slugging, dedup, rehydration, and audition projection. */
export class TimbrePolicy {
  public static initialSnapshotFields() { return { timbrePanelOpen: false, timbreTargetPartId: null as string | null, timbreTargetPartIds: [] as readonly string[], storedCustomTimbres: [] as readonly CustomTimbrePreset[], hydratedCustomTimbreIds: [] as readonly string[] }; }
  public static targetsForScore(score: ScoreDTO) { const first = score.parts[0]?.partId ?? null; return { timbreTargetPartId: first, timbreTargetPartIds: first ? [first] : [] as readonly string[] }; }
  public static lookupBuiltin(id: string): EditorBuiltinTimbreSpec | undefined { return BUILTIN_INDEX.get(id); }
  public static isBuiltinPresetId(id: string): id is BuiltinTimbrePresetID { return BUILTIN_INDEX.has(id); }
  public static extractCustomId(presetId: string): string | null { return presetId.startsWith("custom:") && presetId.length > 7 ? presetId.slice(7) : null; }

  public static defaultPresetForRole(role: PartRole): BuiltinTimbrePresetID {
    if (role === "piano") return "grand-piano";
    if (role === "violin" || role === "viola" || role === "cello") return "bowed-strings";
    if (role === "clarinet") return "clarinet";
    if (role === "horn") return "french-horn";
    return role === "organ" ? "pipe-organ" : "choir-aah";
  }

  public static resolveTargetPartId(score: ScoreDTO | null, explicitPartId: string | null | undefined, cursor?: CursorPosition): string | null {
    if (!score || score.parts.length === 0) return null;
    if (explicitPartId && score.parts.some((p) => p.partId === explicitPartId)) return explicitPartId;
    if (cursor?.partId && score.parts.some((p) => p.partId === cursor.partId)) return cursor.partId;
    return score.parts[0]!.partId;
  }

  public static resolveEffectiveTimbre(
    part: PartDTO, customPresets: readonly CustomTimbrePreset[] = [],
  ): { readonly presetId: TimbrePresetID; readonly baseSpec: EditorBuiltinTimbreSpec; readonly values: ResolvedShapeValues } | null {
    const base = resolveBaseLayer(part, customPresets);
    if (!base) return null;
    return { presetId: base.presetId, baseSpec: base.baseSpec, values: mergeResolved(base.baseShape, part.timbre?.shape) };
  }

  public static resolvePartTimbrePlan(
    score: ScoreDTO | null, partId: string | undefined | null, storedCustomTimbres: readonly CustomTimbrePreset[] = [],
  ): PartTimbrePlan | undefined {
    if (!score || !partId) return undefined;
    const part = score.parts.find((p) => p.partId === partId);
    if (!part) return undefined;
    const eff = TimbrePolicy.resolveEffectiveTimbre(part, TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], storedCustomTimbres));
    if (!eff) return undefined;
    return { partId: part.partId, presetId: eff.presetId, basePresetId: eff.baseSpec.id, instrument: eff.baseSpec.instrument, midiProgram: eff.baseSpec.midiProgram, ...eff.values };
  }

  public static sanitizeCustomPresets(raw: unknown): readonly CustomTimbrePreset[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set<string>();
    const out: CustomTimbrePreset[] = [];
    for (const item of raw) {
      const clean = sanitizeSinglePreset(item);
      if (!clean || seen.has(clean.id)) continue;
      seen.add(clean.id);
      out.push(clean);
    }
    return out;
  }

  public static mergeCustomPresets(scorePresets: readonly CustomTimbrePreset[], storedPresets: readonly CustomTimbrePreset[]): readonly CustomTimbrePreset[] {
    const seen = new Set<string>();
    const out: CustomTimbrePreset[] = [];
    for (const preset of [...scorePresets, ...storedPresets]) {
      if (seen.has(preset.id)) continue;
      seen.add(preset.id);
      out.push(preset);
    }
    return out;
  }

  public static summarizeMultiPartTimbre(score: ScoreDTO | null, targetPartIds: readonly string[], storedCustomTimbres: readonly CustomTimbrePreset[] = []): MultiPartTimbreSummary {
    const merged = score ? TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], storedCustomTimbres) : [];
    return TimbreMultiPartPolicy.summarizeMultiPartTimbre(score, targetPartIds, (part) => {
      const eff = TimbrePolicy.resolveEffectiveTimbre(part, merged);
      return eff ? { presetId: eff.presetId, values: eff.values } : null;
    });
  }

  public static buildSetPresetCommandForParts(score: ScoreDTO, partIds: readonly string[], presetId: TimbrePresetID, storedCustomTimbres: readonly CustomTimbrePreset[] = []): Command | null {
    const ids = TimbreTargetSetVO.fromIds(score, partIds).partIds();
    if (ids.length === 0) return null;
    const parts = ids.map((id) => score.parts.find((p) => p.partId === id)!);
    const customId = TimbrePolicy.extractCustomId(presetId);
    const candidate: PartTimbre = { presetId };
    if (customId) {
      const inScore = (score.customTimbres ?? []).find((p) => p.id === customId);
      const found = inScore ?? storedCustomTimbres.find((p) => p.id === customId);
      if (!found) return null;
      const setCmds: Command[] = parts.filter((p) => !inScore || !equalPartTimbre(p.timbre, candidate)).map((p) => ({ type: "SetPartTimbre", partId: p.partId, timbre: candidate }));
      if (setCmds.length === 0) return null;
      return inScore ? collapseCommands(setCmds, "multi-part-timbre") : collapseCommands([{ type: "SaveCustomTimbre", preset: found }, ...setCmds], parts.length === 1 ? "rehydrate-timbre" : "multi-part-timbre");
    }
    if (!TimbrePolicy.isBuiltinPresetId(presetId)) return null;
    return collapseCommands(parts.filter((p) => !equalPartTimbre(p.timbre, candidate)).map((p) => ({ type: "SetPartTimbre", partId: p.partId, timbre: candidate })), "multi-part-timbre");
  }

  public static buildSetPresetCommand(score: ScoreDTO, partId: string, presetId: TimbrePresetID, storedCustomTimbres: readonly CustomTimbrePreset[] = []): Command | null { return TimbrePolicy.buildSetPresetCommandForParts(score, [partId], presetId, storedCustomTimbres); }

  public static buildUpdateShapeCommandForParts(score: ScoreDTO, partIds: readonly string[], patch: TimbreShape, storedCustomTimbres: readonly CustomTimbrePreset[] = []): Command | null {
    const ids = TimbreTargetSetVO.fromIds(score, partIds).partIds();
    if (ids.length === 0) return null;
    const merged = TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], storedCustomTimbres);
    const cmds: Command[] = [];
    for (const partId of ids) {
      const part = score.parts.find((p) => p.partId === partId)!;
      const base = resolveBaseLayer(part, merged);
      if (!base) continue;
      const nextShape = TimbreShapeDraftVO.fromShape(part.timbre?.shape).withPatch(patch).pruneAgainst(base.baseShape).toDTO();
      const candidate: PartTimbre = nextShape ? { presetId: base.presetId, shape: nextShape } : { presetId: base.presetId };
      if (!equalPartTimbre(part.timbre, candidate)) cmds.push({ type: "SetPartTimbre", partId, timbre: candidate });
    }
    return collapseCommands(cmds, "multi-part-timbre-shape");
  }

  public static buildUpdateShapeCommand(score: ScoreDTO, partId: string, patch: TimbreShape, storedCustomTimbres: readonly CustomTimbrePreset[] = []): Command | null { return TimbrePolicy.buildUpdateShapeCommandForParts(score, [partId], patch, storedCustomTimbres); }

  public static buildSaveCustomPreset(
    score: ScoreDTO, partId: string, rawName: string, storedCustomTimbres: readonly CustomTimbrePreset[] = [],
  ): { readonly ok: true; readonly preset: CustomTimbrePreset } | { readonly ok: false; readonly error: string } {
    const parsed = CustomTimbreNameVO.parse(rawName);
    if (!parsed.ok) return parsed;
    const part = score.parts.find((p) => p.partId === partId);
    if (!part) return { ok: false, error: "Select a part to save a custom preset." };
    const eff = TimbrePolicy.resolveEffectiveTimbre(part, TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], storedCustomTimbres));
    if (!eff) return { ok: false, error: "Current part timbre could not be resolved." };
    const shape = TimbreShapeDraftVO.fromShape(eff.values).pruneAgainst(shapeOfSpec(eff.baseSpec)).toDTO();
    return { ok: true, preset: Object.freeze({ id: parsed.value.slug(), name: parsed.value.displayName(), basePresetId: eff.baseSpec.id, ...(shape ? { shape } : {}) }) };
  }

  public static buildResetCommandForParts(score: ScoreDTO, partIds: readonly string[]): Command | null {
    return collapseCommands(TimbreTargetSetVO.fromIds(score, partIds).partIds().filter((id) => score.parts.find((p) => p.partId === id)?.timbre !== undefined).map((partId) => ({ type: "SetPartTimbre", partId, timbre: null })), "multi-part-timbre-reset");
  }
  public static buildResetCommand(score: ScoreDTO, partId: string): Command | null { return TimbrePolicy.buildResetCommandForParts(score, [partId]); }

  public static applyAction(action: TimbreAction, snap: EditorSnapshot): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] } {
    if (action.type === "HydrateStoredCustomTimbres") {
      const clean = TimbrePolicy.sanitizeCustomPresets(action.presets);
      return { state: { ...snap, storedCustomTimbres: clean, hydratedCustomTimbreIds: clean.map((p) => p.id) }, effects: [] };
    }
    if (action.type === "ToggleTimbrePanel") {
      if (!snap.score) return { state: snap, effects: [] };
      const open = action.open ?? !snap.timbrePanelOpen;
      if (!open) return { state: { ...snap, timbrePanelOpen: false }, effects: [{ type: "FocusCanvas" }] };
      const ids = TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(snap.score, action.partId, snap.selection, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor);
      return { state: { ...snap, timbrePanelOpen: true, timbreTargetPartIds: ids, timbreTargetPartId: ids[0] ?? null }, effects: [] };
    }
    if (action.type === "CloseTimbrePanel") return snap.timbrePanelOpen ? { state: { ...snap, timbrePanelOpen: false }, effects: [{ type: "FocusCanvas" }] } : { state: snap, effects: [] };
    if (action.type === "SelectTimbrePart") return snap.score?.parts.some((p) => p.partId === action.partId) ? { state: { ...snap, timbreTargetPartId: action.partId, timbreTargetPartIds: [action.partId] }, effects: [] } : { state: snap, effects: [] };
    if (action.type === "ToggleTimbrePart") {
      if (!snap.score) return { state: snap, effects: [] };
      const seed = snap.timbreTargetPartIds.length > 0 ? snap.timbreTargetPartIds : (snap.timbreTargetPartId ? [snap.timbreTargetPartId] : []);
      const res = TimbreMultiPartPolicy.togglePartId(snap.score, seed, action.partId);
      if (!res.ok) return { state: snap, effects: [{ type: "AnnouncePolite", message: res.reason }] };
      return { state: { ...snap, timbreTargetPartIds: res.targetPartIds, timbreTargetPartId: res.targetPartIds[0] ?? null }, effects: [] };
    }
    if (action.type === "SelectTimbreGroup") {
      if (!snap.score) return { state: snap, effects: [] };
      const ids = TimbreMultiPartPolicy.resolveGroupPartIds(snap.score, action.group);
      return ids.length === 0 ? { state: snap, effects: [] } : { state: { ...snap, timbreTargetPartIds: ids, timbreTargetPartId: ids[0]! }, effects: [] };
    }
    return handleMutatingTimbreAction(action, snap);
  }

  public static reconcileAfterDispatch(
    origin: Extract<EditorAction, { type: "DispatchSucceeded" }>["origin"], prevSnap: EditorSnapshot, nextScore: ScoreDTO,
  ): { readonly timbreTargetPartId: string | null; readonly timbreTargetPartIds: readonly string[]; readonly storedCustomTimbres: readonly CustomTimbrePreset[]; readonly hydratedCustomTimbreIds: readonly string[]; readonly effects: readonly EditorEffect[] } {
    const timbreTargetPartIds = TimbreMultiPartPolicy.reconcileTargetPartIds(origin, prevSnap.timbreTargetPartIds, prevSnap.timbreTargetPartId, nextScore);
    const timbreTargetPartId = timbreTargetPartIds[0] ?? null;
    if (origin !== "timbre" && origin !== "edit") {
      return { timbreTargetPartId, timbreTargetPartIds, storedCustomTimbres: prevSnap.storedCustomTimbres, hydratedCustomTimbreIds: prevSnap.hydratedCustomTimbreIds, effects: [] };
    }
    const nextPresets = nextScore.customTimbres ?? [];
    const upserted = upsertStoredPresets(prevSnap.storedCustomTimbres, nextPresets);
    let nextStored = upserted.next, changed = upserted.changed;
    if (origin === "edit") {
      const hydrated = new Set(prevSnap.hydratedCustomTimbreIds);
      const nextIds = new Set(nextPresets.map((p) => p.id));
      const removedIds = new Set((prevSnap.score?.customTimbres ?? []).map((p) => p.id).filter((id) => !nextIds.has(id) && !hydrated.has(id)));
      if (removedIds.size > 0) {
        const filtered = nextStored.filter((p) => !removedIds.has(p.id));
        if (filtered.length !== nextStored.length) { nextStored = filtered; changed = true; }
      }
    }
    return {
      timbreTargetPartId, timbreTargetPartIds, storedCustomTimbres: nextStored, hydratedCustomTimbreIds: prevSnap.hydratedCustomTimbreIds,
      effects: changed ? [{ type: "PersistCustomTimbres", presets: nextStored }] : [],
    };
  }
}
