import { Rational } from "../../contracts/rational";
import type { EventDTO, Fraction, GraceKind, TupletMetaDTO } from "../../contracts/score";
import type { PitchedEventDTO, VoiceBeamItem } from "./beaming";
import { DurationSpec, type MeiDur } from "./duration";
import { EngraverError } from "./errors";

const GRACE_ALLOWED_DURS: ReadonlySet<MeiDur> = new Set(["4", "8", "16", "32", "64"]);
const VALID_GRACE_KINDS: ReadonlySet<string> = new Set(["acciaccatura", "appoggiatura"]);
const VALID_SHOW_NUMBERS: ReadonlySet<string> = new Set(["actual", "both", "none"]);

export type VoiceLayerItem =
  | VoiceBeamItem
  | { readonly kind: "tuplet"; readonly group: TupletGroupSpec };

function flushInnerBeamRun(run: PitchedEventDTO[], out: VoiceBeamItem[]): void {
  if (run.length >= 2) out.push({ kind: "beam", events: [...run] });
  else if (run.length === 1) out.push({ kind: "single", event: run[0]! });
  run.length = 0;
}

function validateGraceMeta(ev: EventDTO, rawGrace: unknown, duration: Rational, reasons: string[]): void {
  if (ev.kind === "rest") {
    reasons.push(`Rest event ${ev.eventId} must not carry grace metadata`);
    return;
  }
  if (!duration.isZero()) {
    reasons.push(`Grace event ${ev.eventId} must have zero metric duration`);
  }
  if (!rawGrace || typeof rawGrace !== "object") {
    reasons.push(`Invalid grace metadata on ${ev.eventId}`);
  } else {
    const g = rawGrace as { kind?: unknown; displayDuration?: unknown };
    if (typeof g.kind !== "string" || !VALID_GRACE_KINDS.has(g.kind)) {
      reasons.push(`Invalid grace kind on ${ev.eventId}: ${String(g.kind)}`);
    }
    try {
      const disp = Rational.fromFraction(g.displayDuration as Fraction);
      const spec = DurationSpec.fromRational(disp);
      if (spec.tuplet !== null || spec.dots > 1 || !GRACE_ALLOWED_DURS.has(spec.dur)) {
        reasons.push(`Invalid grace displayDuration on ${ev.eventId}: ${disp.num}/${disp.den}`);
      }
    } catch {
      reasons.push(`Invalid grace displayDuration on ${ev.eventId}`);
    }
  }
  if (Array.isArray(ev.lyrics) && ev.lyrics.length > 0) {
    reasons.push(`Grace event ${ev.eventId} must not carry lyrics`);
  }
  if (ev.fermata !== undefined) {
    reasons.push(`Grace event ${ev.eventId} must not carry fermata`);
  }
  if (ev.tuplet !== undefined) {
    reasons.push(`Grace event ${ev.eventId} must not carry tuplet metadata`);
  }
}

function validateTupletMeta(ev: EventDTO, rawTuplet: unknown, duration: Rational, reasons: string[]): void {
  if (!rawTuplet || typeof rawTuplet !== "object") {
    reasons.push(`Invalid tuplet metadata on ${ev.eventId}`);
    return;
  }
  const t = rawTuplet as {
    groupId?: unknown; actualNotes?: unknown; normalNotes?: unknown;
    writtenDuration?: unknown; bracket?: unknown; showNumber?: unknown;
  };
  if (typeof t.groupId !== "string" || t.groupId.trim().length === 0) {
    reasons.push(`Invalid tuplet groupId on ${ev.eventId}`);
  }
  const validActual = typeof t.actualNotes === "number" && Number.isInteger(t.actualNotes) && t.actualNotes >= 2;
  const validNormal = typeof t.normalNotes === "number" && Number.isInteger(t.normalNotes) && t.normalNotes >= 1;
  if (!validActual) reasons.push(`Invalid tuplet actualNotes on ${ev.eventId}: ${String(t.actualNotes)}`);
  if (!validNormal) reasons.push(`Invalid tuplet normalNotes on ${ev.eventId}: ${String(t.normalNotes)}`);

  let written: Rational | null = null;
  try {
    const candidate = Rational.fromFraction(t.writtenDuration as Fraction);
    const spec = DurationSpec.fromRational(candidate);
    if (!candidate.isPositive() || spec.tuplet !== null) {
      reasons.push(`Invalid tuplet writtenDuration on ${ev.eventId}: ${candidate.num}/${candidate.den}`);
    } else {
      written = candidate;
    }
  } catch {
    reasons.push(`Invalid tuplet writtenDuration on ${ev.eventId}`);
  }

  if (written !== null && validActual && validNormal) {
    const expected = written.mul(Rational.of(t.normalNotes as number, t.actualNotes as number));
    if (!duration.equals(expected)) {
      reasons.push(`Tuplet duration mismatch on ${ev.eventId}: ${duration.num}/${duration.den} !== ${expected.num}/${expected.den}`);
    }
  }
  if (t.bracket !== undefined && typeof t.bracket !== "boolean") {
    reasons.push(`Invalid tuplet bracket flag on ${ev.eventId}: ${String(t.bracket)}`);
  }
  if (t.showNumber !== undefined && (typeof t.showNumber !== "string" || !VALID_SHOW_NUMBERS.has(t.showNumber))) {
    reasons.push(`Invalid tuplet showNumber on ${ev.eventId}: ${String(t.showNumber)}`);
  }
}

/** Value object owning Go-core parity validation and duration resolution for grace and tuplet events. */
export class GraceTupletSpec {
  private readonly event: EventDTO;
  private constructor(event: EventDTO) { this.event = event; }
  static isGraceEvent(ev: EventDTO): boolean { return ev.kind !== "rest" && ev.grace !== undefined; }

  static validateEvent(ev: EventDTO, duration: Rational, reasons: string[]): void {
    const rawGrace = (ev as { grace?: unknown }).grace;
    if (rawGrace !== undefined) {
      validateGraceMeta(ev, rawGrace, duration, reasons);
      return;
    }
    if (!duration.isPositive()) {
      reasons.push(`Non-positive duration on event ${ev.eventId}`);
    }
    const rawTuplet = (ev as { tuplet?: unknown }).tuplet;
    if (rawTuplet !== undefined) validateTupletMeta(ev, rawTuplet, duration, reasons);
  }

  static validateVoiceTupletGroups(voiceId: string, events: readonly EventDTO[], reasons: string[]): void {
    const closedGroups = new Set<string>();
    let activeGroupId: string | null = null;
    let activeRatio: { readonly actual: number; readonly normal: number } | null = null;

    for (const ev of events) {
      const t = (ev as { tuplet?: TupletMetaDTO }).tuplet;
      if (!t || typeof t !== "object" || typeof t.groupId !== "string" || t.groupId.trim().length === 0) {
        if (activeGroupId !== null) {
          closedGroups.add(activeGroupId);
          activeGroupId = null;
          activeRatio = null;
        }
        continue;
      }
      if (t.groupId === activeGroupId) {
        if (activeRatio !== null && (t.actualNotes !== activeRatio.actual || t.normalNotes !== activeRatio.normal)) {
          reasons.push(
            `Tuplet group ${t.groupId} in voice ${voiceId} has mismatched ratio on ${ev.eventId}: ${t.actualNotes}:${t.normalNotes} !== ${activeRatio.actual}:${activeRatio.normal}`
          );
        }
        continue;
      }
      if (activeGroupId !== null) closedGroups.add(activeGroupId);
      if (closedGroups.has(t.groupId)) {
        reasons.push(`Non-contiguous tuplet groupId ${t.groupId} in voice ${voiceId} on ${ev.eventId}`);
      }
      activeGroupId = t.groupId;
      activeRatio = { actual: t.actualNotes, normal: t.normalNotes };
    }
  }

  static fromEvent(ev: EventDTO): GraceTupletSpec {
    return new GraceTupletSpec(ev);
  }

  isGrace(): boolean {
    return GraceTupletSpec.isGraceEvent(this.event);
  }

  isTuplet(): boolean {
    return !this.isGrace() && this.event.tuplet !== undefined;
  }

  graceKind(): GraceKind | null {
    return this.event.kind !== "rest" && this.event.grace !== undefined ? this.event.grace.kind : null;
  }

  resolveDurationSpec(): DurationSpec {
    if (this.event.kind !== "rest" && this.event.grace !== undefined) {
      return DurationSpec.fromRational(Rational.fromFraction(this.event.grace.displayDuration));
    }
    if (this.event.tuplet !== undefined) {
      return DurationSpec.fromRational(Rational.fromFraction(this.event.tuplet.writtenDuration));
    }
    return DurationSpec.fromRational(Rational.fromFraction(this.event.duration));
  }

  shouldWrapLegacyTuplet(): boolean {
    return !this.isGrace() && !this.isTuplet();
  }
}

/** Immutable value object grouping contiguous tuplet members and deriving MEI <tuplet> layout attrs. */
export class TupletGroupSpec {
  readonly groupId: string;
  readonly num: number;
  readonly numbase: number;
  readonly bracketVisible: boolean;
  readonly numVisible: boolean;
  readonly numFormat: "ratio" | null;
  readonly innerItems: readonly VoiceBeamItem[];

  private constructor(
    groupId: string, num: number, numbase: number,
    bracketVisible: boolean, numVisible: boolean,
    numFormat: "ratio" | null, innerItems: readonly VoiceBeamItem[]
  ) {
    this.groupId = groupId;
    this.num = num;
    this.numbase = numbase;
    this.bracketVisible = bracketVisible;
    this.numVisible = numVisible;
    this.numFormat = numFormat;
    this.innerItems = innerItems;
  }

  static fromEvents(events: readonly EventDTO[]): TupletGroupSpec {
    const first = events[0];
    if (!first || first.tuplet === undefined) {
      throw new EngraverError("ErrInvalidScoreInput", "TupletGroupSpec requires at least one tuplet event");
    }
    const innerItems: VoiceBeamItem[] = [];
    const activeRun: PitchedEventDTO[] = [];
    for (const ev of events) {
      if (ev.tuplet === undefined) {
        throw new EngraverError("ErrInvalidScoreInput", `Missing tuplet metadata on ${ev.eventId}`);
      }
      const writtenSpec = DurationSpec.fromRational(Rational.fromFraction(ev.tuplet.writtenDuration));
      if ((ev.kind === "note" || ev.kind === "chord") && writtenSpec.isFlagged()) {
        activeRun.push(ev);
      } else {
        flushInnerBeamRun(activeRun, innerItems);
        innerItems.push({ kind: "single", event: ev });
      }
    }
    flushInnerBeamRun(activeRun, innerItems);

    const meta = first.tuplet;
    const isSingleContinuousBeam = innerItems.length === 1 && innerItems[0]!.kind === "beam";
    return new TupletGroupSpec(
      meta.groupId,
      meta.actualNotes,
      meta.normalNotes,
      meta.bracket !== undefined ? meta.bracket : !isSingleContinuousBeam,
      meta.showNumber !== "none",
      meta.showNumber === "both" ? "ratio" : null,
      innerItems
    );
  }

  toMeiOpenAttrs(): string {
    const formatAttr = this.numFormat ? ` num.format="${this.numFormat}"` : "";
    return `num="${this.num}" numbase="${this.numbase}" bracket.visible="${this.bracketVisible}" num.visible="${this.numVisible}"${formatAttr}`;
  }
}

/** Folds contiguous single tuplet events sharing a groupId into grouped TupletGroupSpec layer items. */
export function groupLayerItems(beamItems: readonly VoiceBeamItem[]): readonly VoiceLayerItem[] {
  const output: VoiceLayerItem[] = [];
  let activeGroupId: string | null = null;
  let activeEvents: EventDTO[] = [];

  const flushTuplet = (): void => {
    if (activeEvents.length > 0) {
      output.push({ kind: "tuplet", group: TupletGroupSpec.fromEvents(activeEvents) });
      activeEvents = [];
    }
    activeGroupId = null;
  };

  for (const item of beamItems) {
    if (item.kind !== "single" || item.event.tuplet === undefined) {
      flushTuplet();
      output.push(item);
      continue;
    }
    if (item.event.tuplet.groupId !== activeGroupId) {
      flushTuplet();
      activeGroupId = item.event.tuplet.groupId;
    }
    activeEvents.push(item.event);
  }
  flushTuplet();
  return output;
}
