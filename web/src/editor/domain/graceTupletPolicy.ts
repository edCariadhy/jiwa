import type {
  Command,
  EventDTO,
  GraceKind,
  Pitch,
  ScoreDTO,
} from "../../contracts";
import { ChordPitchStack } from "./chordVoicePolicy";
import { CursorPosition, getActiveKeySignature, type LocatedEvent } from "./cursor";
import { Selection2D } from "./selection2d";

export type GraceTupletAction =
  | { readonly type: "InsertGraceNote"; readonly kind: GraceKind }
  | { readonly type: "ToggleGraceSlash" }
  | { readonly type: "ApplyTuplet"; readonly actualNotes: number; readonly normalNotes: number }
  | { readonly type: "RemoveTuplet" };

export interface GraceTupletReconcileResult {
  readonly cursor: CursorPosition;
  readonly selection: Selection2D | null;
  readonly lastEnteredEventId: string | null;
}

function isGraceEvent(ev: EventDTO): boolean {
  return ev.kind !== "rest" && ev.grace !== undefined;
}

function sameFraction(a: { num: number; den: number }, b: { num: number; den: number }): boolean {
  return a.num * b.den === b.num * a.den;
}

/**
 * Immutable Value Object formatting canonical grace-note and tuplet Micro-HUD badges.
 */
export class GraceTupletBadgeSpec {
  private readonly items: readonly string[];

  private constructor(items: readonly string[]) {
    this.items = items;
  }

  public static fromEvent(ev: EventDTO | null): GraceTupletBadgeSpec {
    if (!ev) return new GraceTupletBadgeSpec([]);
    const out: string[] = [];
    if (ev.kind !== "rest" && ev.grace !== undefined) {
      out.push(ev.grace.kind === "acciaccatura" ? "grace:acc" : "grace:unacc");
    }
    if (ev.tuplet !== undefined) {
      out.push(`tuplet ${ev.tuplet.actualNotes}:${ev.tuplet.normalNotes}`);
    }
    return new GraceTupletBadgeSpec(out);
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public tokens(): readonly string[] {
    return this.items;
  }

  public format(): string {
    return this.items.join(", ");
  }
}

/**
 * Pure Strategy governing grace-note and tuplet command synthesis,
 * target validation, polite rejection copy, and post-dispatch cursor reconciliation.
 */
export class GraceTupletPolicy {
  public static resolveActiveTarget(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): LocatedEvent | null {
    if (selection?.primaryEventId) {
      const selLoc = CursorPosition.findEventById(score, selection.primaryEventId);
      if (selLoc) return selLoc;
    }
    if (cursor.eventId !== null) {
      const exact = CursorPosition.findEventById(score, cursor.eventId);
      if (exact) return exact;
    }
    if (lastEnteredEventId !== null) {
      const lastLoc = CursorPosition.findEventById(score, lastEnteredEventId);
      const matchesCursor =
        lastLoc !== null &&
        (cursor.isGhostEnd() ||
          (lastLoc.staffId === cursor.staffId && lastLoc.voiceSlot === cursor.voiceSlot));
      if (lastLoc && matchesCursor) return lastLoc;
    }
    const atCursor = cursor.resolveEventAt(score);
    if (atCursor) return atCursor;
    return CursorPosition.previousEventBeforeSlot(
      score,
      cursor.staffId,
      cursor.voiceSlot,
      cursor.measureId,
      cursor.offset,
    );
  }

  public static resolveDefaultGracePitch(target: LocatedEvent, score: ScoreDTO): Pitch | null {
    if (target.event.kind === "rest") return null;
    const key = getActiveKeySignature(score);
    const stack = ChordPitchStack.fromEvent(target.event);
    return stack.resolveDiatonicIntervalAbove(2, key) ?? stack.top();
  }

  public static buildCommand(
    action: GraceTupletAction,
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): Command | null {
    switch (action.type) {
      case "InsertGraceNote": {
        const target = GraceTupletPolicy.resolveActiveTarget(score, cursor, selection, lastEnteredEventId);
        if (!target) return null;
        const pitch = GraceTupletPolicy.resolveDefaultGracePitch(target, score);
        return {
          type: "InsertGraceNote",
          partId: target.partId,
          staffId: target.staffId,
          measureId: target.measureId,
          voiceId: target.voiceId,
          targetEventId: target.event.eventId,
          kind: action.kind,
          displayDuration: { num: 1, den: 8 },
          ...(pitch ? { pitch } : { pitchInput: { step: "C" as const } }),
        };
      }
      case "ToggleGraceSlash": {
        const target = GraceTupletPolicy.resolveActiveTarget(score, cursor, selection, lastEnteredEventId);
        if (!target || !isGraceEvent(target.event)) return null;
        return {
          type: "ToggleGraceSlash",
          measureId: target.measureId,
          voiceId: target.voiceId,
          eventId: target.event.eventId,
        };
      }
      case "ApplyTuplet": {
        if (action.actualNotes < 2 || action.normalNotes < 1) return null;
        if (selection !== null) {
          const selected = selection.resolveLocatedEvents(score);
          const first = selected[0];
          const canGroup =
            first !== undefined &&
            selected.length === action.actualNotes &&
            selected.every(
              (loc) =>
                !isGraceEvent(loc.event) &&
                loc.event.tuplet === undefined &&
                loc.measureId === first.measureId &&
                loc.voiceId === first.voiceId &&
                sameFraction(loc.event.duration, first.event.duration),
            );
          if (canGroup) {
            return {
              type: "ApplyTuplet",
              measureId: first.measureId,
              voiceId: first.voiceId,
              eventIds: selected.map((loc) => loc.event.eventId),
              actualNotes: action.actualNotes,
              normalNotes: action.normalNotes,
            };
          }
        }
        const target = GraceTupletPolicy.resolveActiveTarget(score, cursor, selection, lastEnteredEventId);
        if (!target || isGraceEvent(target.event) || target.event.tuplet !== undefined) return null;
        return {
          type: "ApplyTuplet",
          measureId: target.measureId,
          voiceId: target.voiceId,
          eventId: target.event.eventId,
          actualNotes: action.actualNotes,
          normalNotes: action.normalNotes,
        };
      }
      case "RemoveTuplet": {
        let target = GraceTupletPolicy.resolveActiveTarget(score, cursor, selection, lastEnteredEventId);
        if ((!target || !target.event.tuplet) && selection !== null) {
          target = selection.resolveLocatedEvents(score).find((loc) => loc.event.tuplet !== undefined) ?? null;
        }
        if (!target || !target.event.tuplet) return null;
        return {
          type: "RemoveTuplet",
          measureId: target.measureId,
          voiceId: target.voiceId,
          groupId: target.event.tuplet.groupId,
        };
      }
    }
  }

  public static rejectionMessage(action: GraceTupletAction): string {
    switch (action.type) {
      case "InsertGraceNote":
        return "Select a note, chord, or rest to insert a grace note.";
      case "ToggleGraceSlash":
        return "Select a grace note to toggle its slash.";
      case "ApplyTuplet":
        return "Select a metric note, chord, or rest (not a grace note or existing tuplet).";
      case "RemoveTuplet":
        return "Select an event inside a tuplet to remove it.";
    }
  }

  public static slotForEvent(loc: LocatedEvent): CursorPosition {
    return CursorPosition.slot(
      loc.partId,
      loc.staffId,
      loc.voiceSlot,
      loc.voiceId,
      loc.measureId,
      loc.offset,
      isGraceEvent(loc.event) ? loc.event.eventId : null,
    );
  }

  public static reconcileAfterDispatch(
    nextScore: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    createdEventId: string | undefined,
    lastEnteredEventId: string | null,
  ): GraceTupletReconcileResult {
    if (createdEventId) {
      const created = CursorPosition.findEventById(nextScore, createdEventId);
      if (created) {
        return {
          cursor: GraceTupletPolicy.slotForEvent(created),
          selection: selection !== null ? Selection2D.single(nextScore, created.event.eventId) : null,
          lastEnteredEventId: created.event.eventId,
        };
      }
    }

    const candidateId = selection?.primaryEventId ?? cursor.eventId ?? lastEnteredEventId;
    const relocated = candidateId ? CursorPosition.findEventById(nextScore, candidateId) : null;
    const fallback = relocated ?? cursor.resolveEventAt(nextScore);
    if (!fallback) {
      return {
        cursor,
        selection: null,
        lastEnteredEventId: null,
      };
    }

    return {
      cursor: GraceTupletPolicy.slotForEvent(fallback),
      selection: selection !== null ? Selection2D.single(nextScore, fallback.event.eventId) : null,
      lastEnteredEventId: fallback.event.eventId,
    };
  }
}
