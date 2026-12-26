import type { EventDTO, ScoreDTO, TimeSignature } from "../../contracts";
import { Rational } from "../../contracts";
import { CursorPosition } from "./cursor";
import type { DurationSelection } from "./durationSelection";

function isMetricPitchedEvent(ev: EventDTO): boolean {
  return (ev.kind === "note" || ev.kind === "chord") && ev.grace === undefined && ev.duration.num > 0;
}

export interface ShadowStemSpec {
  readonly partId: string;
  readonly staffId: string;
  readonly measureId: string;
  readonly offset: Rational;
  readonly duration: Rational;
  readonly opacity: 0.55 | 0.30;
}

const SHADOW_TARGET_ROLES = new Set(["alto", "tenor", "bass"]);

/**
 * Pure Strategy computing Homophonic Shadow Rhythm adoption, override, and auto-resume.
 */
export class ShadowRhythmPolicy {
  public static isEligible(
    score: ScoreDTO,
    posture: "arrange" | "rehearse",
    arrangeMode: string,
    cursor: CursorPosition,
  ): boolean {
    if (posture !== "arrange" || arrangeMode !== "NoteEntry") return false;
    if (cursor.kind !== "slot" || cursor.voiceSlot !== 0 || !cursor.measureId || !cursor.offset) {
      return false;
    }
    const targetPart = score.parts.find((p) => p.partId === cursor.partId);
    if (!targetPart || !SHADOW_TARGET_ROLES.has(targetPart.role)) return false;

    const targetEv = cursor.resolveEventAt(score);
    if (!targetEv || targetEv.event.kind !== "rest") return false;

    return ShadowRhythmPolicy.findSopranoNoteAt(score, cursor.measureId, cursor.offset) !== null;
  }

  public static findSopranoNoteAt(
    score: ScoreDTO,
    measureId: string,
    offset: Rational,
  ): { readonly duration: Rational } | null {
    const soprano = score.parts.find((p) => p.role === "soprano");
    const staff = soprano?.staves[0];
    if (!staff) return null;
    const events = CursorPosition.flattenEvents(score, staff.staffId, 0);
    const match = events.find(
      (e) =>
        e.measureId === measureId &&
        isMetricPitchedEvent(e.event) &&
        e.offset.equals(offset),
    );
    if (!match) return null;
    return { duration: Rational.fromFraction(match.event.duration) };
  }

  public static projectBarStems(
    score: ScoreDTO,
    cursor: CursorPosition,
    manualOverrideOffset: Rational | null,
  ): readonly ShadowStemSpec[] {
    if (
      cursor.kind !== "slot" ||
      cursor.voiceSlot !== 0 ||
      !cursor.partId ||
      !cursor.staffId ||
      !cursor.measureId ||
      !cursor.offset
    ) {
      return [];
    }
    const targetPart = score.parts.find((p) => p.partId === cursor.partId);
    if (!targetPart || !SHADOW_TARGET_ROLES.has(targetPart.role)) return [];
    const targetEv = cursor.resolveEventAt(score);
    if (!targetEv || targetEv.event.kind !== "rest") return [];

    const soprano = score.parts.find((p) => p.role === "soprano");
    const sopStaff = soprano?.staves[0];
    if (!sopStaff) return [];

    const sopNotes = CursorPosition.flattenEvents(score, sopStaff.staffId, 0).filter(
      (e) =>
        e.measureId === cursor.measureId &&
        isMetricPitchedEvent(e.event) &&
        e.offset.gte(cursor.offset!),
    );
    if (sopNotes.length === 0) return [];
    if (!sopNotes.some((n) => n.offset.equals(cursor.offset!))) return [];
    if (manualOverrideOffset !== null && manualOverrideOffset.equals(cursor.offset)) return [];

    return sopNotes.map((n) => ({
      partId: cursor.partId!,
      staffId: cursor.staffId!,
      measureId: cursor.measureId!,
      offset: n.offset,
      duration: Rational.fromFraction(n.event.duration),
      opacity: n.offset.equals(cursor.offset!) ? 0.55 : 0.30,
    }));
  }

  public static resolveEntryDuration(
    score: ScoreDTO,
    posture: "arrange" | "rehearse",
    arrangeMode: string,
    cursor: CursorPosition,
    stickyDuration: DurationSelection,
    activeTimeSig: TimeSignature,
    manualOverrideOffset: Rational | null,
  ): {
    readonly duration: Rational;
    readonly adopted: boolean;
    readonly clearOverride: boolean;
  } {
    const fallback = stickyDuration.resolveFraction(activeTimeSig);
    if (!ShadowRhythmPolicy.isEligible(score, posture, arrangeMode, cursor)) {
      return { duration: fallback, adopted: false, clearOverride: false };
    }
    if (manualOverrideOffset !== null && cursor.offset && manualOverrideOffset.equals(cursor.offset)) {
      return { duration: fallback, adopted: false, clearOverride: false };
    }
    const sopNote = ShadowRhythmPolicy.findSopranoNoteAt(score, cursor.measureId!, cursor.offset!);
    if (!sopNote) {
      return { duration: fallback, adopted: false, clearOverride: false };
    }
    return {
      duration: sopNote.duration,
      adopted: true,
      clearOverride: manualOverrideOffset !== null,
    };
  }
}
