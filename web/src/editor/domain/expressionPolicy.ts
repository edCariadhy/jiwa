import type {
  ArticulationKind,
  Command,
  EventDTO,
  FermataKind,
  OrnamentKind,
  ScoreDTO,
} from "../../contracts";
import { CursorPosition, type LocatedEvent } from "./cursor";
import type { Selection2D } from "./selection2d";
import { CanApplyPitchedExpressionSpec } from "./specifications";

export type ExpressionAction =
  | { readonly type: "ToggleArticulation"; readonly articulation: ArticulationKind }
  | { readonly type: "ToggleFermata"; readonly fermata?: FermataKind }
  | { readonly type: "ToggleOrnament"; readonly ornament: OrnamentKind };

const ARTICULATION_BADGE: Record<ArticulationKind, string> = {
  staccato: "stacc",
  accent: "acc",
  marcato: "marc",
  tenuto: "ten",
};

const FERMATA_BADGE: Record<FermataKind, string> = {
  normal: "fermata",
  angled: "fermata (angled)",
  square: "fermata (square)",
};

const ORNAMENT_BADGE: Record<OrnamentKind, string> = {
  trill: "trill",
  turn: "turn",
  mordent: "mordent",
};

const pitchedSpec = new CanApplyPitchedExpressionSpec();

/**
 * Immutable Value Object wrapping resolved expression target events.
 */
export class ExpressionTargetSet {
  private readonly items: readonly LocatedEvent[];

  private constructor(items: readonly LocatedEvent[]) {
    this.items = items;
  }

  public static empty(): ExpressionTargetSet {
    return new ExpressionTargetSet([]);
  }

  public static of(events: readonly LocatedEvent[]): ExpressionTargetSet {
    return new ExpressionTargetSet(events);
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public count(): number {
    return this.items.length;
  }

  public events(): readonly LocatedEvent[] {
    return this.items;
  }

  public primary(): LocatedEvent | null {
    return this.items[0] ?? null;
  }

  public allHaveArticulation(kind: ArticulationKind): boolean {
    if (this.items.length === 0) return false;
    return this.items.every(
      (loc) => loc.event.kind !== "rest" && (loc.event.articulations?.includes(kind) ?? false),
    );
  }

  public allHaveFermata(): boolean {
    if (this.items.length === 0) return false;
    return this.items.every((loc) => loc.event.fermata !== undefined);
  }

  public allHaveOrnament(kind: OrnamentKind): boolean {
    if (this.items.length === 0) return false;
    return this.items.every(
      (loc) => loc.event.kind !== "rest" && (loc.event.ornaments?.includes(kind) ?? false),
    );
  }
}

/**
 * Immutable Value Object formatting canonical expression HUD badges.
 */
export class ExpressionBadgeSpec {
  private readonly items: readonly string[];

  private constructor(items: readonly string[]) {
    this.items = items;
  }

  public static fromEvent(ev: EventDTO | null): ExpressionBadgeSpec {
    if (!ev) return new ExpressionBadgeSpec([]);
    const out: string[] = [];
    if (ev.kind !== "rest" && ev.articulations) {
      for (const art of ev.articulations) {
        out.push(ARTICULATION_BADGE[art]);
      }
    }
    if (ev.fermata) {
      out.push(FERMATA_BADGE[ev.fermata]);
    }
    if (ev.kind !== "rest" && ev.ornaments) {
      for (const orn of ev.ornaments) {
        out.push(ORNAMENT_BADGE[orn]);
      }
    }
    return new ExpressionBadgeSpec(out);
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

function acceptsEvent(ev: EventDTO, allowRest: boolean): boolean {
  return allowRest || pitchedSpec.isSatisfiedBy(ev);
}

function acceptsFermata(ev: EventDTO): boolean {
  return ev.kind === "rest" || ev.grace === undefined;
}

/**
 * Pure Deep Module Strategy governing expression target resolution,
 * single-vs-batch command synthesis, HUD event selection, and polite rejections.
 */
export class ExpressionPolicy {
  public static resolveTargets(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
    allowRest: boolean,
  ): ExpressionTargetSet {
    if (selection !== null) {
      const matched = selection
        .resolveLocatedEvents(score)
        .filter((loc) => acceptsEvent(loc.event, allowRest));
      return ExpressionTargetSet.of(matched);
    }

    if (cursor.eventId !== null) {
      const exact = CursorPosition.findEventById(score, cursor.eventId);
      if (exact && acceptsEvent(exact.event, allowRest)) {
        return ExpressionTargetSet.of([exact]);
      }
    }

    if (lastEnteredEventId !== null) {
      const lastLoc = CursorPosition.findEventById(score, lastEnteredEventId);
      const matchesCursor =
        lastLoc !== null &&
        (cursor.isGhostEnd() ||
          (lastLoc.staffId === cursor.staffId && lastLoc.voiceSlot === cursor.voiceSlot));
      if (lastLoc && matchesCursor && acceptsEvent(lastLoc.event, allowRest)) {
        return ExpressionTargetSet.of([lastLoc]);
      }
    }

    const atCursor = cursor.resolveEventAt(score);
    if (atCursor && acceptsEvent(atCursor.event, allowRest)) {
      return ExpressionTargetSet.of([atCursor]);
    }

    const prev = CursorPosition.previousEventBeforeSlot(
      score,
      cursor.staffId,
      cursor.voiceSlot,
      cursor.measureId,
      cursor.offset,
    );
    if (prev && acceptsEvent(prev.event, allowRest)) {
      return ExpressionTargetSet.of([prev]);
    }

    return ExpressionTargetSet.empty();
  }

  public static resolveHudEvent(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): EventDTO | null {
    return (
      ExpressionPolicy.resolveTargets(score, cursor, selection, lastEnteredEventId, true).primary()
        ?.event ?? null
    );
  }

  public static buildCommand(
    action: ExpressionAction,
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): Command | null {
    if (action.type === "ToggleFermata") {
      return ExpressionPolicy.buildFermataCommand(
        action.fermata,
        score,
        cursor,
        selection,
        lastEnteredEventId,
      );
    }
    const targets = ExpressionPolicy.resolveTargets(
      score,
      cursor,
      selection,
      lastEnteredEventId,
      false,
    );
    if (targets.isEmpty()) return null;

    if (action.type === "ToggleArticulation") {
      const allHave = targets.allHaveArticulation(action.articulation);
      const selected = allHave
        ? targets.events()
        : targets.events().filter(
            (loc) =>
              loc.event.kind !== "rest" &&
              !(loc.event.articulations?.includes(action.articulation) ?? false),
          );
      const commands: Command[] = selected.map((loc) => ({
        type: "ToggleArticulation",
        measureId: loc.measureId,
        voiceId: loc.voiceId,
        eventId: loc.event.eventId,
        articulation: action.articulation,
      }));
      return commands.length === 1
        ? commands[0]!
        : { type: "BatchCommand", label: `Toggle ${action.articulation}`, commands };
    }

    const allHave = targets.allHaveOrnament(action.ornament);
    const selected = allHave
      ? targets.events()
      : targets.events().filter(
          (loc) =>
            loc.event.kind !== "rest" &&
            !(loc.event.ornaments?.includes(action.ornament) ?? false),
        );
    const commands: Command[] = selected.map((loc) => ({
      type: "ToggleOrnament",
      measureId: loc.measureId,
      voiceId: loc.voiceId,
      eventId: loc.event.eventId,
      ornament: action.ornament,
    }));
    return commands.length === 1
      ? commands[0]!
      : { type: "BatchCommand", label: `Toggle ${action.ornament}`, commands };
  }

  public static rejectionMessage(action: ExpressionAction): string {
    if (action.type === "ToggleArticulation") {
      return "Articulations require a note or chord.";
    }
    if (action.type === "ToggleOrnament") {
      return "Ornaments require a note or chord.";
    }
    return "No event selected for fermata.";
  }

  private static buildFermataCommand(
    fermata: FermataKind | undefined,
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
    lastEnteredEventId: string | null,
  ): Command | null {
    const rawTargets = ExpressionPolicy.resolveTargets(
      score,
      cursor,
      selection,
      lastEnteredEventId,
      true,
    );
    const targets = ExpressionTargetSet.of(
      rawTargets.events().filter((loc) => acceptsFermata(loc.event)),
    );
    if (targets.isEmpty()) return null;

    const nextFermata: FermataKind | null = targets.allHaveFermata()
      ? null
      : (fermata ?? "normal");
    const commands: Command[] = targets.events().map((loc) => ({
      type: "SetFermata",
      measureId: loc.measureId,
      voiceId: loc.voiceId,
      eventId: loc.event.eventId,
      fermata: nextFermata,
    }));
    return commands.length === 1
      ? commands[0]!
      : {
          type: "BatchCommand",
          label: nextFermata ? "Set fermata" : "Clear fermata",
          commands,
        };
  }
}
