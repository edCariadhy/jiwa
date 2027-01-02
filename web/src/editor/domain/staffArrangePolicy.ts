import type {
  ClefKind,
  Command,
  DynamicLevel,
  PartDTO,
  PartRole,
  PartTranspositionDTO,
  ScoreDTO,
} from "../../contracts";
import { Rational } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "./actions";
import { CursorPosition, type LocatedEvent } from "./cursor";
import type { EditorEffect } from "./effects";
import type { Selection2D } from "./selection2d";
import { BaseSpec } from "./specifications";

export type StaffCatalogCategoryId = "choir" | "keyboard" | "strings-winds";

export interface StaffCatalogTemplate {
  readonly id: string;
  readonly label: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly clefs: readonly ClefKind[];
  readonly transpose?: PartTranspositionDTO;
}

export interface StaffCatalogGroup {
  readonly id: StaffCatalogCategoryId;
  readonly label: string;
  readonly items: readonly StaffCatalogTemplate[];
}

export const SOLE_PART_REMOVAL_MESSAGE = "Cannot remove the only remaining part.";

const VOCAL_DIVISI_ROLES: ReadonlySet<PartRole> = new Set<PartRole>([
  "soprano",
  "alto",
  "tenor",
  "bass",
]);

const NAME_ORDINAL_RE = /^(.*?)(?:\s+(?:\d+|[IVX]+))$/i;
const SHORT_ORDINAL_RE = /^(.*?)(?:\s*\d+|\s+[IVX]+)$/i;
const PART_ID_RE = /^p_/;

export const STAFF_ADD_CATALOG: readonly StaffCatalogGroup[] = Object.freeze([
  Object.freeze({
    id: "choir" as const,
    label: "Choir",
    items: Object.freeze<StaffCatalogTemplate[]>([
      { id: "soprano", label: "Soprano", shortName: "S", role: "soprano", clefs: ["treble"] },
      { id: "alto", label: "Alto", shortName: "A", role: "alto", clefs: ["treble"] },
      { id: "tenor", label: "Tenor", shortName: "T", role: "tenor", clefs: ["treble-8vb"] },
      { id: "bass", label: "Bass", shortName: "B", role: "bass", clefs: ["bass"] },
      { id: "melody", label: "Melody", shortName: "Mel", role: "melody", clefs: ["treble"] },
    ]),
  }),
  Object.freeze({
    id: "keyboard" as const,
    label: "Keyboard",
    items: Object.freeze<StaffCatalogTemplate[]>([
      { id: "piano", label: "Piano", shortName: "Pno", role: "piano", clefs: ["treble", "bass"] },
      { id: "organ", label: "Organ", shortName: "Org", role: "organ", clefs: ["treble", "bass"] },
    ]),
  }),
  Object.freeze({
    id: "strings-winds" as const,
    label: "Strings & Winds",
    items: Object.freeze<StaffCatalogTemplate[]>([
      { id: "violin", label: "Violin", shortName: "Vln", role: "violin", clefs: ["treble"] },
      { id: "viola", label: "Viola", shortName: "Vla", role: "viola", clefs: ["alto"] },
      { id: "cello", label: "Cello", shortName: "Vc", role: "cello", clefs: ["bass"] },
      {
        id: "clarinet",
        label: "Bb Clarinet",
        shortName: "Cl",
        role: "clarinet",
        clefs: ["treble"],
        transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
      },
      {
        id: "horn",
        label: "F Horn",
        shortName: "Hn",
        role: "horn",
        clefs: ["treble"],
        transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 },
      },
    ]),
  }),
]);

export class IsVocalDivisiEligibleSpec extends BaseSpec<PartRole> {
  public isSatisfiedBy(role: PartRole): boolean {
    return VOCAL_DIVISI_ROLES.has(role);
  }
}

export class CanRemovePartSpec extends BaseSpec<ScoreDTO | null> {
  public isSatisfiedBy(score: ScoreDTO | null): boolean {
    return score !== null && score.parts.length > 1;
  }
}

const IS_VOCAL_DIVISI_SPEC = new IsVocalDivisiEligibleSpec();
const CAN_REMOVE_PART_SPEC = new CanRemovePartSpec();

function stripByPattern(raw: string, pattern: RegExp): string {
  const trimmed = raw.trim();
  const match = trimmed.match(pattern);
  const base = match?.[1]?.trim();
  return base && base.length > 0 ? base : trimmed;
}

function collectUsedLabels(score: ScoreDTO): {
  readonly names: Set<string>;
  readonly shorts: Set<string>;
} {
  const names = new Set<string>();
  const shorts = new Set<string>();
  for (const part of score.parts) {
    names.add(part.name.trim().toLowerCase());
    shorts.add(part.shortName.trim().toLowerCase());
  }
  return { names, shorts };
}

function probeAvailableOrdinal(
  baseName: string,
  shortPrefix: string,
  used: { readonly names: Set<string>; readonly shorts: Set<string> },
  spacedShort: boolean,
): { readonly name: string; readonly shortName: string } {
  const sep = spacedShort && shortPrefix.length > 1 ? " " : "";
  let n = 2;
  let candidateName = `${baseName} ${n}`;
  let candidateShort = `${shortPrefix}${sep}${n}`;
  while (
    used.names.has(candidateName.toLowerCase()) ||
    used.shorts.has(candidateShort.toLowerCase())
  ) {
    n += 1;
    candidateName = `${baseName} ${n}`;
    candidateShort = `${shortPrefix}${sep}${n}`;
  }
  return { name: candidateName, shortName: candidateShort };
}

function defaultClefsForRole(role: PartRole): readonly ClefKind[] {
  if (role === "bass") return ["bass"];
  if (role === "tenor") return ["treble-8vb"];
  return ["treble"];
}

function findCatalogTemplate(templateId: string): StaffCatalogTemplate | undefined {
  for (const group of STAFF_ADD_CATALOG) {
    const found = group.items.find((item) => item.id === templateId);
    if (found) return found;
  }
  return undefined;
}

function cursorAtPartMeasure(part: PartDTO, preferredMeasureId: string | null): CursorPosition {
  const firstStaff = part.staves[0];
  if (!firstStaff) return CursorPosition.ghostEnd(part.partId, null, 0);
  const measure =
    (preferredMeasureId ? firstStaff.measures.find((m) => m.measureId === preferredMeasureId) : undefined) ??
    firstStaff.measures[0];
  const voice = measure?.voices[0];
  if (!measure || !voice) return CursorPosition.ghostEnd(part.partId, firstStaff.staffId, 0);
  return CursorPosition.slot(part.partId, firstStaff.staffId, 0, voice.voiceId, measure.measureId, Rational.ZERO);
}

/**
 * Immutable Value Object resolving collision-free divisi and catalog part names.
 */
export class DivisiPartNameVO {
  private constructor(
    private readonly resolvedName: string,
    private readonly resolvedShortName: string,
  ) {}

  public static nextDivisiSibling(score: ScoreDTO, sourcePart: PartDTO): DivisiPartNameVO {
    const baseName = stripByPattern(sourcePart.name, NAME_ORDINAL_RE);
    const shortPrefix = stripByPattern(sourcePart.shortName, SHORT_ORDINAL_RE);
    const used = collectUsedLabels(score);
    const next = probeAvailableOrdinal(baseName, shortPrefix, used, false);
    return new DivisiPartNameVO(next.name, next.shortName);
  }

  public static forCatalogTemplate(score: ScoreDTO, template: StaffCatalogTemplate): DivisiPartNameVO {
    const used = collectUsedLabels(score);
    const freeName = !used.names.has(template.label.trim().toLowerCase());
    const freeShort = !used.shorts.has(template.shortName.trim().toLowerCase());
    if (freeName && freeShort) {
      return new DivisiPartNameVO(template.label, template.shortName);
    }
    const baseName = stripByPattern(template.label, NAME_ORDINAL_RE);
    const shortPrefix = stripByPattern(template.shortName, SHORT_ORDINAL_RE);
    const next = probeAvailableOrdinal(baseName, shortPrefix, used, true);
    return new DivisiPartNameVO(next.name, next.shortName);
  }

  public name(): string {
    return this.resolvedName;
  }

  public shortName(): string {
    return this.resolvedShortName;
  }
}

export interface PartEditReconcileParams {
  readonly prevScore: ScoreDTO | null;
  readonly nextScore: ScoreDTO;
  readonly prevCursor: CursorPosition;
  readonly nextCursor: CursorPosition;
  readonly prevSelection: Selection2D | null;
  readonly prevLastEnteredEventId: string | null;
  readonly createdEventId?: string;
}

export interface PartEditReconcileResult {
  readonly cursor: CursorPosition;
  readonly selection: Selection2D | null;
  readonly lastEnteredEventId: string | null;
}

/**
 * Pure domain policy owning vocal-only Split Divisi, catalog additions,
 * part focus recovery, and NoteEntry dynamic fallback resolution.
 */
export class StaffArrangePolicy {
  public static isVocalDivisiEligible(role: PartRole): boolean {
    return IS_VOCAL_DIVISI_SPEC.isSatisfiedBy(role);
  }

  public static canRemovePart(score: ScoreDTO | null): boolean {
    return CAN_REMOVE_PART_SPEC.isSatisfiedBy(score);
  }

  public static buildSplitDivisiAction(
    score: ScoreDTO,
    sourcePartId: string,
  ): Extract<EditorAction, { type: "AddPart" }> | null {
    const source = score.parts.find((p) => p.partId === sourcePartId);
    if (!source) return null;
    if (!IS_VOCAL_DIVISI_SPEC.isSatisfiedBy(source.role)) return null;
    const sibling = DivisiPartNameVO.nextDivisiSibling(score, source);
    const inheritedClefs = source.staves.map((s) => s.clef).slice(0, 2);
    const clefs = inheritedClefs.length > 0 ? inheritedClefs : defaultClefsForRole(source.role);
    return {
      type: "AddPart",
      role: source.role,
      name: sibling.name(),
      shortName: sibling.shortName(),
      clefs,
      ...(source.transpose ? { transpose: source.transpose } : {}),
      ...(source.timbre ? { timbre: source.timbre } : {}),
      insertAfterPartId: source.partId,
    };
  }

  public static buildCatalogAddPartAction(
    score: ScoreDTO,
    templateId: string,
  ): Extract<EditorAction, { type: "AddPart" }> | null {
    const template = findCatalogTemplate(templateId);
    if (!template) return null;
    const resolved = DivisiPartNameVO.forCatalogTemplate(score, template);
    return {
      type: "AddPart",
      role: template.role,
      name: resolved.name(),
      shortName: resolved.shortName(),
      clefs: [...template.clefs],
      ...(template.transpose ? { transpose: template.transpose } : {}),
    };
  }

  public static applyFocusPart(
    partId: string,
    snap: EditorSnapshot,
  ): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] } {
    if (!snap.score) return { state: snap, effects: [] };
    const targetPart = snap.score.parts.find((p) => p.partId === partId);
    if (!targetPart) return { state: snap, effects: [] };
    const cursor = cursorAtPartMeasure(targetPart, snap.cursor.measureId);
    const timbreTargetPartId = snap.timbrePanelOpen ? targetPart.partId : snap.timbreTargetPartId;
    const timbreTargetPartIds = snap.timbrePanelOpen ? [targetPart.partId] : snap.timbreTargetPartIds;
    return {
      state: { ...snap, cursor, selection: null, timbreTargetPartId, timbreTargetPartIds },
      effects: [{ type: "RenderOverlay" }],
    };
  }

  public static reconcileAfterPartEdit(params: PartEditReconcileParams): PartEditReconcileResult {
    const {
      prevScore,
      nextScore,
      prevCursor,
      nextCursor,
      prevSelection,
      prevLastEnteredEventId,
      createdEventId,
    } = params;

    if (createdEventId && PART_ID_RE.test(createdEventId)) {
      const newPart = nextScore.parts.find((p) => p.partId === createdEventId);
      return {
        cursor: newPart ? cursorAtPartMeasure(newPart, prevCursor.measureId) : nextCursor,
        selection: null,
        lastEnteredEventId: prevLastEnteredEventId,
      };
    }

    if (prevScore && nextScore.parts.length < prevScore.parts.length) {
      const hasPrevTarget = prevCursor.partId !== null || prevCursor.staffId !== null;
      const activeSurvived = !hasPrevTarget || nextScore.parts.some(
        (p) =>
          (prevCursor.partId !== null && p.partId === prevCursor.partId) ||
          (prevCursor.staffId !== null && p.staves.some((s) => s.staffId === prevCursor.staffId)),
      );
      const safeLast =
        prevLastEnteredEventId && CursorPosition.findEventById(nextScore, prevLastEnteredEventId)
          ? prevLastEnteredEventId
          : null;

      if (!activeSurvived && nextScore.parts.length > 0) {
        const removedIdx = prevScore.parts.findIndex(
          (p) =>
            (prevCursor.partId !== null && p.partId === prevCursor.partId) ||
            (prevCursor.staffId !== null && p.staves.some((s) => s.staffId === prevCursor.staffId)),
        );
        const surviving = nextScore.parts[Math.min(Math.max(0, removedIdx), nextScore.parts.length - 1)]!;
        return {
          cursor: cursorAtPartMeasure(surviving, prevCursor.measureId),
          selection: null,
          lastEnteredEventId: safeLast,
        };
      }

      const survivingSel =
        prevSelection !== null && prevSelection.resolveEventIds(nextScore).length > 0
          ? prevSelection
          : null;
      return { cursor: nextCursor, selection: survivingSel, lastEnteredEventId: safeLast };
    }

    const verifiedCreatedEventId =
      createdEventId && CursorPosition.findEventById(nextScore, createdEventId)
        ? createdEventId
        : undefined;
    return {
      cursor: nextCursor,
      selection: prevSelection,
      lastEnteredEventId: verifiedCreatedEventId ?? prevLastEnteredEventId,
    };
  }

  public static resolveDynamicFallbackEvent(
    score: ScoreDTO,
    cursor: CursorPosition,
    lastEnteredEventId: string | null,
  ): LocatedEvent | null {
    const atCursor = cursor.resolveEventAt(score);
    if (atCursor) return atCursor;
    const lastLoc = lastEnteredEventId ? CursorPosition.findEventById(score, lastEnteredEventId) : null;
    if (lastLoc && (cursor.staffId === null || lastLoc.staffId === cursor.staffId)) {
      return lastLoc;
    }
    const prev = CursorPosition.previousEventBeforeSlot(
      score,
      cursor.staffId,
      cursor.voiceSlot,
      cursor.measureId,
      cursor.offset,
    );
    if (prev) return prev;
    const firstOnStaff = cursor.staffId ? CursorPosition.flattenEvents(score, cursor.staffId)[0] : undefined;
    return firstOnStaff ?? CursorPosition.flattenEvents(score)[0] ?? lastLoc ?? null;
  }

  public static buildFallbackDynamicCommand(
    score: ScoreDTO,
    cursor: CursorPosition,
    lastEnteredEventId: string | null,
    level: DynamicLevel | null,
  ): Command | null {
    const loc = StaffArrangePolicy.resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId);
    if (!loc) return null;
    return {
      type: "SetDynamic",
      staffId: loc.staffId,
      startEventId: loc.event.eventId,
      level,
    };
  }
}
