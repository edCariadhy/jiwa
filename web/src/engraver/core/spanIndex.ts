import type { EventDTO, Pitch, PitchStep, ScoreDTO, SpanDTO, TieSpanDTO, VoiceSlot } from "../../contracts/score";
import { EngraverError } from "./errors";

export interface EventLocation {
  readonly measureId: string;
  readonly staffId: string;
  readonly voiceId: string;
  readonly voiceSlot: VoiceSlot;
  readonly event?: EventDTO;
}

interface ResolvedTieEndpoints {
  readonly tieMidi: number | null;
  readonly startXmlId: string;
  readonly endXmlId: string;
}

const VALID_STEPS: ReadonlySet<PitchStep> = new Set(["C", "D", "E", "F", "G", "A", "B"]);
const STEP_SEMITONE: Readonly<Record<PitchStep, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};
const MIN_MIDI_PITCH = 21; // A0
const MAX_MIDI_PITCH = 108; // C8
const EMPTY_SPANS: readonly SpanDTO[] = [];

/** Computes exact sounding MIDI pitch number from a spelled Pitch DTO. */
export function computeMidiPitch(pitch: Pitch): number {
  return (pitch.octave + 1) * 12 + STEP_SEMITONE[pitch.step] + pitch.alter;
}

/** Deterministic MEI child-note xml:id for the pitchIndex-th tone inside a <chord>. */
export function chordNoteXmlId(eventId: string, pitchIndex: number): string {
  return `${eventId}__p${pitchIndex}`;
}

/** Validates step, integer octave, integer alter in [-2..2], and sounding MIDI in A0..C8 (21..108). */
export function isValidPitchInRange(pitch: Pitch | null | undefined): pitch is Pitch {
  if (!pitch || !VALID_STEPS.has(pitch.step)) return false;
  if (!Number.isInteger(pitch.octave)) return false;
  if (!Number.isInteger(pitch.alter) || pitch.alter < -2 || pitch.alter > 2) return false;
  const midi = computeMidiPitch(pitch);
  return midi >= MIN_MIDI_PITCH && midi <= MAX_MIDI_PITCH;
}

function isValidVoiceSlot(slot: unknown): slot is VoiceSlot {
  return slot === 0 || slot === 1 || slot === 2 || slot === 3;
}

function findPitchIndex(ev: EventDTO, targetMidi: number): number {
  if (ev.kind === "note") {
    return computeMidiPitch(ev.pitch) === targetMidi ? 0 : -1;
  }
  if (ev.kind === "chord") {
    return ev.pitches.findIndex((p) => computeMidiPitch(p) === targetMidi);
  }
  return -1;
}

function resolveTieMidiPair(
  span: TieSpanDTO,
  startEv: EventDTO,
  endEv: EventDTO
): { readonly tieMidi: number; readonly startIdx: number; readonly endIdx: number } {
  if (span.tiePitch !== undefined) {
    if (!isValidPitchInRange(span.tiePitch)) {
      throw new EngraverError("ErrInvalidScoreInput", `Invalid tiePitch on span ${span.spanId}`, { span });
    }
    const tieMidi = computeMidiPitch(span.tiePitch);
    const startIdx = findPitchIndex(startEv, tieMidi);
    const endIdx = findPitchIndex(endEv, tieMidi);
    if (startIdx < 0 || endIdx < 0) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Tie ${span.spanId} tiePitch MIDI ${tieMidi} missing from endpoint(s)`,
        { span }
      );
    }
    return { tieMidi, startIdx, endIdx };
  }

  if (startEv.kind === "note" && endEv.kind === "note") {
    const startMidi = computeMidiPitch(startEv.pitch);
    const endMidi = computeMidiPitch(endEv.pitch);
    if (startMidi !== endMidi) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Tie ${span.spanId} pitch mismatch: ${startMidi} !== ${endMidi}`,
        { span }
      );
    }
    return { tieMidi: startMidi, startIdx: 0, endIdx: 0 };
  }

  if (startEv.kind === "note" && endEv.kind === "chord") {
    const tieMidi = computeMidiPitch(startEv.pitch);
    const endIdx = findPitchIndex(endEv, tieMidi);
    if (endIdx < 0) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Tie ${span.spanId} note pitch MIDI ${tieMidi} not found in target chord`,
        { span }
      );
    }
    return { tieMidi, startIdx: 0, endIdx };
  }

  if (startEv.kind === "chord" && endEv.kind === "note") {
    const tieMidi = computeMidiPitch(endEv.pitch);
    const startIdx = findPitchIndex(startEv, tieMidi);
    if (startIdx < 0) {
      throw new EngraverError(
        "ErrInvalidScoreInput",
        `Tie ${span.spanId} note pitch MIDI ${tieMidi} not found in source chord`,
        { span }
      );
    }
    return { tieMidi, startIdx, endIdx: 0 };
  }

  throw new EngraverError(
    "ErrInvalidScoreInput",
    `Chord-to-chord tie ${span.spanId} requires tiePitch`,
    { span }
  );
}

function resolveTieTarget(
  span: TieSpanDTO,
  startEv: EventDTO | undefined,
  endEv: EventDTO | undefined
): ResolvedTieEndpoints {
  // Support lightweight synthetic EventLocation stubs where event DTOs are omitted.
  if (!startEv && !endEv) {
    if (span.tiePitch !== undefined && !isValidPitchInRange(span.tiePitch)) {
      throw new EngraverError("ErrInvalidScoreInput", `Invalid tiePitch on span ${span.spanId}`, { span });
    }
    return {
      tieMidi: span.tiePitch !== undefined ? computeMidiPitch(span.tiePitch) : null,
      startXmlId: span.startEventId,
      endXmlId: span.endEventId,
    };
  }

  if (!startEv || !endEv) {
    throw new EngraverError(
      "ErrInvalidScoreInput",
      `Tie ${span.spanId} requires both endpoint event DTOs when one is provided`,
      { span }
    );
  }
  if (startEv.kind === "rest" || endEv.kind === "rest") {
    throw new EngraverError("ErrInvalidScoreInput", `Tie ${span.spanId} cannot target a rest event`, {
      span,
    });
  }
  if (startEv.grace !== undefined || endEv.grace !== undefined) {
    throw new EngraverError("ErrInvalidScoreInput", `Tie ${span.spanId} cannot target a grace event`, {
      span,
    });
  }

  const { tieMidi, startIdx, endIdx } = resolveTieMidiPair(span, startEv, endEv);
  const startXmlId =
    startEv.kind === "chord" ? chordNoteXmlId(startEv.eventId, startIdx) : startEv.eventId;
  const endXmlId =
    endEv.kind === "chord" ? chordNoteXmlId(endEv.eventId, endIdx) : endEv.eventId;
  return { tieMidi, startXmlId, endXmlId };
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Immutable value object indexing score spans, resolving child-note chord tie anchors, and guarding lyrics. */
export class SpanIndex {
  private readonly spansByOriginMeasureId: ReadonlyMap<string, readonly SpanDTO[]>;
  private readonly tieEndpointsBySpanId: ReadonlyMap<string, ResolvedTieEndpoints>;
  private readonly tiedContinuationIds: ReadonlySet<string>;
  readonly count: number;

  private constructor(
    spansByOriginMeasureId: ReadonlyMap<string, readonly SpanDTO[]>,
    tieEndpointsBySpanId: ReadonlyMap<string, ResolvedTieEndpoints>,
    tiedContinuationIds: ReadonlySet<string>,
    count: number
  ) {
    this.spansByOriginMeasureId = spansByOriginMeasureId;
    this.tieEndpointsBySpanId = tieEndpointsBySpanId;
    this.tiedContinuationIds = tiedContinuationIds;
    this.count = count;
  }

  static fromScore(
    score: ScoreDTO,
    eventLocationById: ReadonlyMap<string, EventLocation>,
    staffNByStaffId: ReadonlyMap<string, number>
  ): SpanIndex {
    const byMeasure = new Map<string, SpanDTO[]>();
    const tieEndpoints = new Map<string, ResolvedTieEndpoints>();
    const incomingTiedMidis = new Map<string, Set<number | null>>();
    const tieOut = new Set<string>();
    const tieIn = new Set<string>();
    const seenSpanIds = new Set<string>();
    const spans = score.spans ?? [];

    for (const span of spans) {
      if (!span.spanId || seenSpanIds.has(span.spanId)) {
        throw new EngraverError("ErrInvalidScoreInput", `Duplicate or empty spanId: ${span.spanId}`, {
          span,
        });
      }
      seenSpanIds.add(span.spanId);

      if (span.kind !== "tie" && (span as { tiePitch?: unknown }).tiePitch !== undefined) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          `Non-tie span ${span.spanId} (${span.kind}) must not carry tiePitch`,
          { span }
        );
      }

      if (!staffNByStaffId.has(span.staffId)) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          `Span ${span.spanId} references unknown staffId: ${span.staffId}`,
          { span }
        );
      }

      if ((span.kind === "tie" || span.kind === "slur") && !isValidVoiceSlot(span.voiceSlot)) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          `Span ${span.spanId} has invalid voiceSlot: ${String(span.voiceSlot)}`,
          { span }
        );
      }

      const startLoc = eventLocationById.get(span.startEventId);
      if (!startLoc || startLoc.staffId !== span.staffId) {
        throw new EngraverError(
          "ErrInvalidScoreInput",
          `Span ${span.spanId} startEventId ${span.startEventId} invalid for staff ${span.staffId}`,
          { span }
        );
      }

      if (span.kind === "tie" || span.kind === "slur" || span.kind === "hairpin") {
        const endLoc = eventLocationById.get(span.endEventId);
        if (!endLoc || endLoc.staffId !== span.staffId) {
          throw new EngraverError(
            "ErrInvalidScoreInput",
            `Span ${span.spanId} endEventId ${span.endEventId} invalid for staff ${span.staffId}`,
            { span }
          );
        }

        if (span.kind === "slur") {
          if (startLoc.event?.kind === "rest" || endLoc.event?.kind === "rest") {
            throw new EngraverError(
              "ErrInvalidScoreInput",
              `Slur ${span.spanId} cannot target a rest event`,
              { span }
            );
          }
        } else if (span.kind === "tie") {
          const resolved = resolveTieTarget(span, startLoc.event, endLoc.event);
          const keySuffix = resolved.tieMidi ?? "any";
          const outKey = `${span.startEventId}:${keySuffix}`;
          const inKey = `${span.endEventId}:${keySuffix}`;
          if (tieOut.has(outKey)) {
            throw new EngraverError(
              "ErrInvalidScoreInput",
              `Duplicate outgoing tie on (${span.startEventId}, midi=${String(keySuffix)})`,
              { span }
            );
          }
          if (tieIn.has(inKey)) {
            throw new EngraverError(
              "ErrInvalidScoreInput",
              `Duplicate incoming tie on (${span.endEventId}, midi=${String(keySuffix)})`,
              { span }
            );
          }
          tieOut.add(outKey);
          tieIn.add(inKey);
          tieEndpoints.set(span.spanId, resolved);

          let midis = incomingTiedMidis.get(span.endEventId);
          if (!midis) {
            midis = new Set<number | null>();
            incomingTiedMidis.set(span.endEventId, midis);
          }
          midis.add(resolved.tieMidi);
        }
      }

      const bucket = byMeasure.get(startLoc.measureId);
      if (bucket) {
        bucket.push(span);
      } else {
        byMeasure.set(startLoc.measureId, [span]);
      }
    }

    // Pass 2: chords suppress lyrics only when EVERY pitch carries an incoming tie.
    const tiedContinuations = new Set<string>();
    for (const [eventId, midis] of incomingTiedMidis.entries()) {
      const ev = eventLocationById.get(eventId)?.event;
      if (!ev || ev.kind === "note") {
        tiedContinuations.add(eventId);
        continue;
      }
      if (ev.kind === "chord" && ev.pitches.every((p) => midis.has(computeMidiPitch(p)))) {
        tiedContinuations.add(eventId);
      }
    }

    return new SpanIndex(byMeasure, tieEndpoints, tiedContinuations, spans.length);
  }

  isTiedContinuation(eventId: string): boolean {
    return this.tiedContinuationIds.has(eventId);
  }

  spansStartingInMeasure(measureId: string): readonly SpanDTO[] {
    return this.spansByOriginMeasureId.get(measureId) ?? EMPTY_SPANS;
  }

  serializeMeasureSpansXml(
    measureId: string,
    staffNByStaffId: ReadonlyMap<string, number>,
    indent: string
  ): readonly string[] {
    const spans = this.spansStartingInMeasure(measureId);
    if (spans.length === 0) {
      return [];
    }

    const lines: string[] = [];
    for (const span of spans) {
      const staffN = staffNByStaffId.get(span.staffId);
      if (staffN === undefined) {
        throw new EngraverError("ErrInvalidScoreInput", `Missing staffN for span ${span.spanId}`);
      }
      const id = escapeXmlAttr(span.spanId);
      const start = escapeXmlAttr(span.startEventId);

      switch (span.kind) {
        case "tie": {
          const endpoints = this.tieEndpointsBySpanId.get(span.spanId);
          const startXml = escapeXmlAttr(endpoints?.startXmlId ?? span.startEventId);
          const endXml = escapeXmlAttr(endpoints?.endXmlId ?? span.endEventId);
          lines.push(
            `${indent}<tie xml:id="${id}" staff="${staffN}" startid="#${startXml}" endid="#${endXml}"/>`
          );
          break;
        }
        case "slur":
          lines.push(
            `${indent}<slur xml:id="${id}" staff="${staffN}" startid="#${start}" endid="#${escapeXmlAttr(span.endEventId)}"/>`
          );
          break;
        case "dynamic":
          lines.push(
            `${indent}<dynam xml:id="${id}" staff="${staffN}" startid="#${start}">${escapeXmlAttr(span.level)}</dynam>`
          );
          break;
        case "hairpin": {
          const form = span.direction === "cresc" ? "cres" : "dim";
          lines.push(
            `${indent}<hairpin xml:id="${id}" staff="${staffN}" form="${form}" startid="#${start}" endid="#${escapeXmlAttr(span.endEventId)}"/>`
          );
          break;
        }
      }
    }

    return lines;
  }
}
