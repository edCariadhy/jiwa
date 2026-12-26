import type { ArticulationKind, EventDTO, FermataKind, OrnamentKind } from "../../contracts/score";

export type MeiArticToken = "stacc" | "acc" | "marc" | "ten";
export type MeiFermataShape = "angular" | "square";

export interface FermataControlDescriptor {
  readonly xmlId: string;
  readonly staffN: number;
  readonly targetEventId: string;
  readonly form: "norm";
  readonly shape: MeiFermataShape | null;
  readonly place: "above";
}

export interface OrnamentControlDescriptor {
  readonly kind: OrnamentKind;
  readonly xmlId: string;
  readonly staffN: number;
  readonly targetEventId: string;
  readonly form: "upper" | "lower" | null;
  readonly place: "above";
}

const ARTICULATION_RANK: Readonly<Record<ArticulationKind, number>> = {
  staccato: 0, accent: 1, marcato: 2, tenuto: 3,
};
const ARTICULATION_TO_MEI: Readonly<Record<ArticulationKind, MeiArticToken>> = {
  staccato: "stacc", accent: "acc", marcato: "marc", tenuto: "ten",
};
const ORNAMENT_RANK: Readonly<Record<OrnamentKind, number>> = {
  trill: 0, turn: 1, mordent: 2,
};
const FERMATA_SHAPE: Readonly<Record<FermataKind, MeiFermataShape | null>> = {
  normal: null, angled: "angular", square: "square",
};
const ORNAMENT_META: Readonly<Record<OrnamentKind, { readonly prefix: string; readonly form: "upper" | "lower" | null }>> = {
  trill: { prefix: "tr_", form: null },
  turn: { prefix: "tu_", form: "upper" },
  mordent: { prefix: "mo_", form: "lower" },
};

const hasOwn = (obj: object, key: PropertyKey): boolean => Object.prototype.hasOwnProperty.call(obj, key);

function validateFermata(eventId: string, fermata: unknown, reasons: string[]): void {
  if (fermata === undefined) return;
  if (typeof fermata !== "string" || !hasOwn(FERMATA_SHAPE, fermata)) {
    reasons.push(`Invalid fermata on ${eventId}: ${String(fermata)}`);
  }
}

function validateRankedList(
  eventId: string,
  label: "articulation" | "ornament",
  list: unknown,
  ranks: Readonly<Record<string, number>>,
  reasons: string[]
): void {
  if (!Array.isArray(list)) {
    reasons.push(`Invalid ${label} list on ${eventId}`);
    return;
  }
  const seen = new Set<string>();
  let prevRank = -1;
  for (const item of list) {
    if (typeof item !== "string" || !hasOwn(ranks, item)) {
      reasons.push(`Invalid ${label} on ${eventId}: ${String(item)}`);
      continue;
    }
    const rank = ranks[item]!;
    if (seen.has(item)) {
      reasons.push(`Duplicate ${label} ${item} on ${eventId}`);
      continue;
    }
    if (rank < prevRank) {
      reasons.push(`Unsorted ${label} order on ${eventId}: ${item}`);
    } else {
      prevRank = rank;
    }
    seen.add(item);
  }
}

function validateRestForbiddenList(
  eventId: string,
  label: "articulations" | "ornaments",
  value: unknown,
  reasons: string[]
): void {
  if (value !== undefined && (!Array.isArray(value) || value.length > 0)) {
    reasons.push(`Rest event ${eventId} must not carry ${label}`);
  }
}

/** Immutable value object enforcing Go-core expression parity and MEI 5.0 control descriptors. */
export class EventExpressionSpec {
  private readonly articulations: readonly ArticulationKind[];
  private readonly fermata: FermataKind | null;
  private readonly ornaments: readonly OrnamentKind[];

  private constructor(
    articulations: readonly ArticulationKind[],
    fermata: FermataKind | null,
    ornaments: readonly OrnamentKind[]
  ) {
    this.articulations = articulations;
    this.fermata = fermata;
    this.ornaments = ornaments;
  }

  static fromEvent(ev: EventDTO): EventExpressionSpec {
    const fermata = ev.fermata ?? null;
    if (ev.kind === "rest") return new EventExpressionSpec([], fermata, []);
    return new EventExpressionSpec(
      ev.articulations ? [...ev.articulations] : [],
      fermata,
      ev.ornaments ? [...ev.ornaments] : []
    );
  }

  static validateEvent(ev: EventDTO, reasons: string[]): void {
    if (ev.kind === "rest") {
      const raw = ev as { articulations?: unknown; ornaments?: unknown };
      validateRestForbiddenList(ev.eventId, "articulations", raw.articulations, reasons);
      validateRestForbiddenList(ev.eventId, "ornaments", raw.ornaments, reasons);
      validateFermata(ev.eventId, ev.fermata, reasons);
      return;
    }
    if (ev.articulations !== undefined) {
      validateRankedList(ev.eventId, "articulation", ev.articulations, ARTICULATION_RANK, reasons);
    }
    validateFermata(ev.eventId, ev.fermata, reasons);
    if (ev.ornaments !== undefined) {
      validateRankedList(ev.eventId, "ornament", ev.ornaments, ORNAMENT_RANK, reasons);
    }
  }

  static collectControlIds(ev: EventDTO): readonly string[] {
    const ids: string[] = [];
    if (typeof ev.fermata === "string" && hasOwn(FERMATA_SHAPE, ev.fermata)) {
      ids.push(`fm_${ev.eventId}`);
    }
    if (ev.kind !== "rest" && Array.isArray(ev.ornaments)) {
      for (const orn of ev.ornaments) {
        if (typeof orn === "string" && hasOwn(ORNAMENT_META, orn)) {
          ids.push(`${ORNAMENT_META[orn as OrnamentKind].prefix}${ev.eventId}`);
        }
      }
    }
    return ids;
  }

  hasArticulations(): boolean {
    return this.articulations.length > 0;
  }

  articulationMeiTokens(): readonly MeiArticToken[] {
    return this.articulations.map((kind) => ARTICULATION_TO_MEI[kind]);
  }

  fermataControl(eventId: string, staffN: number): FermataControlDescriptor | null {
    if (this.fermata === null) return null;
    return {
      xmlId: `fm_${eventId}`, staffN, targetEventId: eventId,
      form: "norm", shape: FERMATA_SHAPE[this.fermata], place: "above",
    };
  }

  ornamentControls(eventId: string, staffN: number): readonly OrnamentControlDescriptor[] {
    return this.ornaments.map((kind) => {
      const meta = ORNAMENT_META[kind];
      return {
        kind, xmlId: `${meta.prefix}${eventId}`, staffN,
        targetEventId: eventId, form: meta.form, place: "above",
      };
    });
  }
}
