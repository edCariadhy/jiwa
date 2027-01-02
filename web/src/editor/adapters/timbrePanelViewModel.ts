import type { CustomTimbrePreset, PartDTO, PartTimbrePlan } from "../../contracts";
import type { EditorSnapshot } from "../domain/actions";
import { TimbreMultiPartPolicy, type MultiPartTimbreSummary, type TimbreSectionGroup } from "../domain/timbreMultiPartPolicy";
import { TimbrePolicy, type TimbreShapeKey } from "../domain/timbrePolicy";

const EMPTY_MIXED_FIELDS: ReadonlySet<TimbreShapeKey> = new Set<TimbreShapeKey>();
const EMPTY_SUMMARY: MultiPartTimbreSummary = Object.freeze({
  targetPartIds: Object.freeze([]),
  primaryPartId: null,
  presetMixed: false,
  mixedFields: EMPTY_MIXED_FIELDS,
  hasMixedValues: false,
});

interface TimbrePanelViewModelParams {
  readonly visible: boolean;
  readonly parts: readonly PartDTO[];
  readonly targetPartIds: readonly string[];
  readonly activePartId: string | null;
  readonly summary: MultiPartTimbreSummary;
  readonly plan: PartTimbrePlan | null;
  readonly customPresets: readonly CustomTimbrePreset[];
  readonly readOnly: boolean;
  readonly canShowGroups: boolean;
  readonly hasUpperGroup: boolean;
  readonly hasLowerGroup: boolean;
  readonly activeGroup: TimbreSectionGroup | null;
}

/**
 * Pure presentation Value Object projecting EditorSnapshot into renderable
 * multi-part timbre drawer state. Zero DOM dependencies.
 */
export class TimbrePanelViewModel {
  public readonly visible: boolean;
  public readonly parts: readonly PartDTO[];
  public readonly targetPartIds: readonly string[];
  public readonly activePartId: string | null;
  public readonly summary: MultiPartTimbreSummary;
  public readonly plan: PartTimbrePlan | null;
  public readonly customPresets: readonly CustomTimbrePreset[];
  public readonly readOnly: boolean;
  public readonly isCustomSelected: boolean;
  public readonly canShowGroups: boolean;
  public readonly hasUpperGroup: boolean;
  public readonly hasLowerGroup: boolean;
  public readonly activeGroup: TimbreSectionGroup | null;

  private constructor(p: TimbrePanelViewModelParams) {
    this.visible = p.visible;
    this.parts = Object.freeze([...p.parts]);
    this.targetPartIds = Object.freeze([...p.targetPartIds]);
    this.activePartId = p.activePartId;
    this.summary = p.summary;
    this.plan = p.plan;
    this.customPresets = Object.freeze([...p.customPresets]);
    this.readOnly = p.readOnly;
    this.isCustomSelected = p.plan !== null && p.plan.presetId.startsWith("custom:");
    this.canShowGroups = p.canShowGroups;
    this.hasUpperGroup = p.hasUpperGroup;
    this.hasLowerGroup = p.hasLowerGroup;
    this.activeGroup = p.activeGroup;
    Object.freeze(this);
  }

  public get canMutate(): boolean { return this.plan !== null && !this.readOnly; }
  public get canDeleteCustom(): boolean { return !this.summary.presetMixed && this.isCustomSelected && !this.readOnly; }
  public get hasMixedValues(): boolean { return this.summary.hasMixedValues; }
  public get presetMixed(): boolean { return this.summary.presetMixed; }

  public isPartTargeted(partId: string): boolean { return this.targetPartIds.includes(partId); }
  public isSoleSelected(partId: string): boolean { return this.targetPartIds.length === 1 && this.targetPartIds[0] === partId; }
  public isFieldMixed(field: TimbreShapeKey): boolean { return this.summary.mixedFields.has(field); }

  public mixedBadgeText(): string {
    if (!this.summary.hasMixedValues) return "";
    return `Mixed values across ${this.targetPartIds.length} parts — editing unifies all selected.`;
  }

  public partOptionsSignature(): string {
    return this.parts.map((p) => `${p.partId}:${p.name}:${p.role}`).join("|");
  }

  public presetOptionsSignature(): string {
    return this.customPresets.map((p) => `${p.id}:${p.name}`).join("|");
  }

  public static fromSnapshot(snap: EditorSnapshot): TimbrePanelViewModel {
    const score = snap.score;
    if (!score) {
      return new TimbrePanelViewModel({
        visible: false,
        parts: [],
        targetPartIds: [],
        activePartId: null,
        summary: EMPTY_SUMMARY,
        plan: null,
        customPresets: snap.storedCustomTimbres,
        readOnly: snap.rehearsal.readOnlyHashLock,
        canShowGroups: false,
        hasUpperGroup: false,
        hasLowerGroup: false,
        activeGroup: null,
      });
    }

    const targetPartIds = TimbreMultiPartPolicy.resolveTargetPartIds(
      score, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor,
    );
    const activePartId = targetPartIds[0] ?? null;
    const customPresets = TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], snap.storedCustomTimbres);
    const plan = TimbrePolicy.resolvePartTimbrePlan(score, activePartId, snap.storedCustomTimbres) ?? null;
    const summary = TimbrePolicy.summarizeMultiPartTimbre(score, targetPartIds, snap.storedCustomTimbres);

    return new TimbrePanelViewModel({
      visible: snap.timbrePanelOpen,
      parts: score.parts,
      targetPartIds,
      activePartId,
      summary,
      plan,
      customPresets,
      readOnly: snap.rehearsal.readOnlyHashLock,
      canShowGroups: score.parts.length >= 2,
      hasUpperGroup: TimbreMultiPartPolicy.hasDistinctGroup(score, "upper"),
      hasLowerGroup: TimbreMultiPartPolicy.hasDistinctGroup(score, "lower"),
      activeGroup: TimbreMultiPartPolicy.resolveActiveGroup(score, targetPartIds),
    });
  }

  public static formatVowelMorph(pct: number): string {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    if (clamped < 17) return `Hum (${clamped}%)`;
    if (clamped < 50) return `Ooh (${clamped}%)`;
    if (clamped < 84) return `Aah (${clamped}%)`;
    return `Eeh (${clamped}%)`;
  }
}
