import type { PartDTO, ScoreDTO, TimbrePresetID } from "../../contracts";
import type { EditorAction } from "./actions";
import { CursorPosition } from "./cursor";
import type { Selection2D } from "./selection2d";
import { BaseSpec } from "./specifications";
import type { ResolvedShapeValues, TimbreShapeKey } from "./timbrePolicy";

export type TimbreSectionGroup = "all" | "upper" | "lower";

export interface MultiPartTimbreSummary {
  readonly targetPartIds: readonly string[];
  readonly primaryPartId: string | null;
  readonly presetMixed: boolean;
  readonly mixedFields: ReadonlySet<TimbreShapeKey>;
  readonly hasMixedValues: boolean;
}

export type EffectiveTimbreResolver = (
  part: PartDTO,
) => { readonly presetId: TimbrePresetID; readonly values: ResolvedShapeValues } | null;

export type TogglePartResult =
  | { readonly ok: true; readonly targetPartIds: readonly string[] }
  | { readonly ok: false; readonly reason: string };

export const SOLE_TARGET_GUARD_MESSAGE = "At least one part must remain selected.";

export const UI_MIXED_SHAPE_KEYS: readonly TimbreShapeKey[] = Object.freeze([
  "brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents", "warmthPct", "vowelMorphPct",
]);

/** Reusable Specification matching vocal section subsets in score order. */
export class RoleSectionGroupSpec extends BaseSpec<PartDTO> {
  public constructor(private readonly group: TimbreSectionGroup) { super(); }

  public isSatisfiedBy(part: PartDTO): boolean {
    if (this.group === "all") return true;
    if (this.group === "upper") return part.role === "soprano" || part.role === "alto";
    return part.role === "tenor" || part.role === "bass";
  }
}

/** Immutable Value Object encapsulating a deduplicated, score-ordered set of live part IDs. */
export class TimbreTargetSetVO {
  private readonly ids: readonly string[];
  private constructor(ids: readonly string[]) { this.ids = Object.freeze([...ids]); }

  public static fromIds(score: ScoreDTO | null, rawIds: readonly string[]): TimbreTargetSetVO {
    if (!score || score.parts.length === 0 || rawIds.length === 0) return new TimbreTargetSetVO([]);
    const wanted = new Set(rawIds);
    return new TimbreTargetSetVO(score.parts.filter((p) => wanted.has(p.partId)).map((p) => p.partId));
  }

  public static fromSelection(score: ScoreDTO | null, selection: Selection2D | null): TimbreTargetSetVO {
    if (!score || !selection || score.parts.length === 0) return new TimbreTargetSetVO([]);
    const staves = CursorPosition.listStaves(score);
    if (staves.length === 0) return new TimbreTargetSetVO([]);
    const minS = Math.max(0, Math.min(selection.anchorStaffIdx, selection.extentStaffIdx));
    const maxS = Math.min(staves.length - 1, Math.max(selection.anchorStaffIdx, selection.extentStaffIdx));
    const collected: string[] = [];
    for (let s = minS; s <= maxS; s++) {
      const partId = staves[s]?.partId;
      if (partId) collected.push(partId);
    }
    return TimbreTargetSetVO.fromIds(score, collected);
  }

  public static fromGroup(score: ScoreDTO | null, group: TimbreSectionGroup): TimbreTargetSetVO {
    if (!score || score.parts.length === 0) return new TimbreTargetSetVO([]);
    const spec = new RoleSectionGroupSpec(group);
    return new TimbreTargetSetVO(score.parts.filter((p) => spec.isSatisfiedBy(p)).map((p) => p.partId));
  }

  public static withFallback(
    score: ScoreDTO | null, rawIds: readonly string[], fallbackPartId: string | null | undefined, cursor?: CursorPosition,
  ): TimbreTargetSetVO {
    if (!score || score.parts.length === 0) return new TimbreTargetSetVO([]);
    const direct = TimbreTargetSetVO.fromIds(score, rawIds);
    if (!direct.isEmpty()) return direct;
    if (fallbackPartId && score.parts.some((p) => p.partId === fallbackPartId)) return new TimbreTargetSetVO([fallbackPartId]);
    if (cursor?.partId && score.parts.some((p) => p.partId === cursor.partId)) return new TimbreTargetSetVO([cursor.partId]);
    return new TimbreTargetSetVO([score.parts[0]!.partId]);
  }

  public partIds(): readonly string[] { return this.ids; }
  public primaryPartId(): string | null { return this.ids[0] ?? null; }
  public size(): number { return this.ids.length; }
  public isEmpty(): boolean { return this.ids.length === 0; }
  public contains(partId: string): boolean { return this.ids.includes(partId); }
  public isSoleSelected(partId: string): boolean { return this.ids.length === 1 && this.ids[0] === partId; }
  public equals(other: TimbreTargetSetVO): boolean {
    return this.ids.length === other.ids.length && this.ids.every((id, idx) => id === other.ids[idx]);
  }

  public toggle(
    score: ScoreDTO, partId: string,
  ): { readonly ok: true; readonly value: TimbreTargetSetVO } | { readonly ok: false; readonly reason: string } {
    if (!score.parts.some((p) => p.partId === partId)) return { ok: true, value: this };
    if (this.contains(partId)) {
      if (this.ids.length <= 1) return { ok: false, reason: SOLE_TARGET_GUARD_MESSAGE };
      return { ok: true, value: TimbreTargetSetVO.fromIds(score, this.ids.filter((id) => id !== partId)) };
    }
    return { ok: true, value: TimbreTargetSetVO.fromIds(score, [...this.ids, partId]) };
  }
}

/** Pure domain Policy for multi-part timbre targeting, section groups, reconciliation, and mixed-state summary. */
export class TimbreMultiPartPolicy {
  public static resolveSelectionPartIds(score: ScoreDTO | null, selection: Selection2D | null): readonly string[] {
    return TimbreTargetSetVO.fromSelection(score, selection).partIds();
  }

  public static resolveTargetPartIds(
    score: ScoreDTO | null, targetPartIds: readonly string[], fallbackPartId: string | null | undefined, cursor?: CursorPosition,
  ): readonly string[] {
    return TimbreTargetSetVO.withFallback(score, targetPartIds, fallbackPartId, cursor).partIds();
  }

  public static resolvePanelOpenTargetPartIds(
    score: ScoreDTO | null, explicitPartId: string | undefined, selection: Selection2D | null,
    existingTargetIds: readonly string[], fallbackPartId: string | null | undefined, cursor?: CursorPosition,
  ): readonly string[] {
    if (!score || score.parts.length === 0) return [];
    if (explicitPartId === undefined) {
      const fromSel = TimbreTargetSetVO.fromSelection(score, selection);
      if (fromSel.size() >= 2) return fromSel.partIds();
    } else if (score.parts.some((p) => p.partId === explicitPartId)) {
      return [explicitPartId];
    }
    const existing = TimbreTargetSetVO.fromIds(score, existingTargetIds);
    return existing.isEmpty() ? TimbreTargetSetVO.withFallback(score, [], fallbackPartId, cursor).partIds() : existing.partIds();
  }

  public static togglePartId(score: ScoreDTO, currentTargetIds: readonly string[], partId: string): TogglePartResult {
    const res = TimbreTargetSetVO.fromIds(score, currentTargetIds).toggle(score, partId);
    return res.ok ? { ok: true, targetPartIds: res.value.partIds() } : res;
  }

  public static resolveGroupPartIds(score: ScoreDTO | null, group: TimbreSectionGroup): readonly string[] {
    return TimbreTargetSetVO.fromGroup(score, group).partIds();
  }

  public static hasDistinctGroup(score: ScoreDTO | null, group: Exclude<TimbreSectionGroup, "all">): boolean {
    if (!score || score.parts.length === 0) return false;
    const count = TimbreTargetSetVO.fromGroup(score, group).size();
    return count > 0 && count < score.parts.length;
  }

  public static resolveActiveGroup(score: ScoreDTO | null, targetPartIds: readonly string[]): TimbreSectionGroup | null {
    if (!score || score.parts.length < 2) return null;
    const targets = TimbreTargetSetVO.fromIds(score, targetPartIds);
    if (targets.equals(TimbreTargetSetVO.fromGroup(score, "all"))) return "all";
    if (TimbreMultiPartPolicy.hasDistinctGroup(score, "upper") && targets.equals(TimbreTargetSetVO.fromGroup(score, "upper"))) return "upper";
    if (TimbreMultiPartPolicy.hasDistinctGroup(score, "lower") && targets.equals(TimbreTargetSetVO.fromGroup(score, "lower"))) return "lower";
    return null;
  }

  public static reconcileTargetPartIds(
    origin: Extract<EditorAction, { type: "DispatchSucceeded" }>["origin"],
    prevTargetIds: readonly string[], prevFallbackId: string | null | undefined, nextScore: ScoreDTO,
  ): readonly string[] {
    if (nextScore.parts.length === 0) return [];
    if (origin === "load" || origin === "preset") return [nextScore.parts[0]!.partId];
    const seed = prevTargetIds.length > 0 ? prevTargetIds : (prevFallbackId ? [prevFallbackId] : []);
    const pruned = TimbreTargetSetVO.fromIds(nextScore, seed);
    return pruned.isEmpty() ? [nextScore.parts[0]!.partId] : pruned.partIds();
  }

  public static summarizeMultiPartTimbre(
    score: ScoreDTO | null, targetPartIds: readonly string[], resolveEffective: EffectiveTimbreResolver,
  ): MultiPartTimbreSummary {
    const targets = TimbreTargetSetVO.fromIds(score, targetPartIds);
    const ids = targets.partIds();
    const emptyMixed: ReadonlySet<TimbreShapeKey> = new Set();
    if (!score || targets.size() <= 1) {
      return { targetPartIds: ids, primaryPartId: targets.primaryPartId(), presetMixed: false, mixedFields: emptyMixed, hasMixedValues: false };
    }
    const resolved = ids.map((id) => resolveEffective(score.parts.find((p) => p.partId === id)!));
    const first = resolved[0] ?? null;
    let presetMixed = false;
    const mixedFields = new Set<TimbreShapeKey>();
    for (let i = 1; i < resolved.length; i++) {
      const current = resolved[i] ?? null;
      if (!first || !current) {
        if (first !== current) presetMixed = true;
        continue;
      }
      if (current.presetId !== first.presetId) presetMixed = true;
      for (const key of UI_MIXED_SHAPE_KEYS) {
        if (current.values[key] !== first.values[key]) mixedFields.add(key);
      }
    }
    return { targetPartIds: ids, primaryPartId: targets.primaryPartId(), presetMixed, mixedFields, hasMixedValues: presetMixed || mixedFields.size > 0 };
  }
}
