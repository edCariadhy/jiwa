import type {
  InstrumentKind,
  MeasureSpan,
  PlaybackPlan,
  PlayheadSpan,
  TimedEvent,
} from "../../contracts/playback";
import { PlaybackDomainError } from "./errors";
import { type TimbreProfileVO, validatePartTimbres } from "./timbrePresets";

const VALID_INSTRUMENTS: ReadonlySet<InstrumentKind> = new Set([
  "vocal",
  "piano",
  "strings",
  "woodwind",
  "brass",
  "organ",
]);

const EPSILON_SEC = 1e-6;
const MIN_TEMPO_BPM = 40;
const MAX_TEMPO_BPM = 240;
const MIN_MIDI = 21;
const MAX_MIDI = 108;
const MAX_HUMANIZE_US = 6000;

export interface ValidatedSpanIndex {
  readonly spansByStaff: ReadonlyMap<string, readonly PlayheadSpan[]>;
  readonly primaryStaffByPart: ReadonlyMap<string, string>;
  readonly timbresByPart: ReadonlyMap<string, TimbreProfileVO>;
}

/**
 * Pure structural & semantic validation for v2.0 PlaybackPlan DTOs (INV-1).
 */
export function validatePlaybackPlanDTO(plan: PlaybackPlan): ValidatedSpanIndex {
  if (
    !plan ||
    typeof plan !== "object" ||
    !Array.isArray(plan.events) ||
    !Array.isArray(plan.playheadSpans) ||
    !Array.isArray(plan.measureSpans)
  ) {
    throw new PlaybackDomainError(
      "ErrInvalidPlaybackPlan",
      "PlaybackPlan must contain events, playheadSpans, and measureSpans arrays."
    );
  }
  if (!Number.isInteger(plan.scoreRevision) || plan.scoreRevision < 0) {
    throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `Invalid scoreRevision: ${String(plan.scoreRevision)}`);
  }
  if (!Number.isFinite(plan.tempoBpm) || plan.tempoBpm < MIN_TEMPO_BPM || plan.tempoBpm > MAX_TEMPO_BPM) {
    throw new PlaybackDomainError(
      "ErrInvalidPlaybackPlan",
      `tempoBpm must be finite in [${MIN_TEMPO_BPM}..${MAX_TEMPO_BPM}], got ${String(plan.tempoBpm)}`
    );
  }
  if (!Number.isFinite(plan.totalDurationSec) || plan.totalDurationSec < 0) {
    throw new PlaybackDomainError(
      "ErrInvalidPlaybackPlan",
      `totalDurationSec must be finite >= 0, got ${String(plan.totalDurationSec)}`
    );
  }

  validateMeasureSpans(plan.measureSpans, plan.totalDurationSec);
  const spanIndex = validatePlayheadSpans(plan.playheadSpans, plan.totalDurationSec);
  validateEvents(plan.events, plan.totalDurationSec);
  const timbresByPart = validatePartTimbres(plan.partTimbres);
  return { ...spanIndex, timbresByPart };
}

function validateMeasureSpans(measureSpans: readonly MeasureSpan[], totalDurationSec: number): void {
  if (measureSpans.length === 0) {
    if (Math.abs(totalDurationSec) > EPSILON_SEC) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Empty measureSpans requires totalDurationSec === 0, got ${totalDurationSec}`
      );
    }
    return;
  }

  for (let i = 0; i < measureSpans.length; i++) {
    const m = measureSpans[i]!;
    if (!m.measureId || typeof m.measureId !== "string") {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `MeasureSpan[${i}] missing measureId`);
    }
    if (m.measureIndex !== i) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `MeasureSpan[${i}] has non-sequential measureIndex ${m.measureIndex}`
      );
    }
    if (!Number.isFinite(m.startSec) || !Number.isFinite(m.durationSec) || m.durationSec <= 0) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `MeasureSpan[${i}] (${m.measureId}) has invalid timing`);
    }
    if (!Number.isFinite(m.beatDurationSec) || m.beatDurationSec <= 0) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `MeasureSpan[${i}] (${m.measureId}) must have beatDurationSec > 0`);
    }
    if (i === 0) {
      if (Math.abs(m.startSec) > EPSILON_SEC) {
        throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `First MeasureSpan must start at 0s, got ${m.startSec}`);
      }
    } else {
      const prev = measureSpans[i - 1]!;
      if (Math.abs(prev.startSec + prev.durationSec - m.startSec) > EPSILON_SEC) {
        throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `MeasureSpan gap/overlap between index ${i - 1} and ${i}`);
      }
    }
  }

  const last = measureSpans[measureSpans.length - 1]!;
  if (Math.abs(last.startSec + last.durationSec - totalDurationSec) > EPSILON_SEC) {
    throw new PlaybackDomainError(
      "ErrInvalidPlaybackPlan",
      `MeasureSpans end (${last.startSec + last.durationSec}) diverges from totalDurationSec (${totalDurationSec})`
    );
  }
}

function validatePlayheadSpans(
  spans: readonly PlayheadSpan[],
  totalDurationSec: number
): Omit<ValidatedSpanIndex, "timbresByPart"> {
  const spansByStaff = new Map<string, PlayheadSpan[]>();
  const primaryStaffByPart = new Map<string, string>();

  if (spans.length === 0) {
    if (Math.abs(totalDurationSec) > EPSILON_SEC) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Empty playheadSpans requires totalDurationSec === 0, got ${totalDurationSec}`
      );
    }
    return { spansByStaff, primaryStaffByPart };
  }

  for (let i = 0; i < spans.length; i++) {
    const s = spans[i]!;
    if (!s.eventId || !s.partId || !s.staffId || !s.measureId) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `PlayheadSpan[${i}] missing required structural ID`);
    }
    if (!Number.isFinite(s.startSec) || s.startSec < 0 || !Number.isFinite(s.durationSec) || s.durationSec <= 0) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `PlayheadSpan[${i}] (${s.eventId}) has invalid timing`);
    }
    if (!primaryStaffByPart.has(s.partId)) {
      primaryStaffByPart.set(s.partId, s.staffId);
    }
    let list = spansByStaff.get(s.staffId);
    if (!list) {
      list = [];
      spansByStaff.set(s.staffId, list);
    }
    list.push(s);
  }

  for (const [staffId, rawSpans] of spansByStaff.entries()) {
    const indexed = rawSpans.map((span, order) => ({ span, order }));
    indexed.sort((a, b) =>
      Math.abs(a.span.startSec - b.span.startSec) > EPSILON_SEC
        ? a.span.startSec - b.span.startSec
        : a.order - b.order
    );

    const primarySpans: PlayheadSpan[] = [];
    let cursorSec = 0;

    for (const { span } of indexed) {
      const endSec = span.startSec + span.durationSec;
      if (endSec > totalDurationSec + EPSILON_SEC) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Staff ${staffId} PlayheadSpan ${span.eventId} exceeds totalDurationSec (${totalDurationSec})`
        );
      }

      if (Math.abs(span.startSec - cursorSec) <= EPSILON_SEC) {
        primarySpans.push(span);
        cursorSec = endSec;
      } else if (span.startSec < cursorSec - EPSILON_SEC) {
        // Overlapping secondary voice span (e.g., Voice 2 in 2-voice Piano/Choir staff)
        continue;
      } else {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Staff ${staffId} PlayheadSpan gap before ${span.eventId} (cursor=${cursorSec}, start=${span.startSec})`
        );
      }
    }

    if (Math.abs(cursorSec - totalDurationSec) > EPSILON_SEC) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Staff ${staffId} PlayheadSpans end (${cursorSec}) diverges from totalDurationSec (${totalDurationSec})`
      );
    }

    spansByStaff.set(staffId, primarySpans);
  }

  return { spansByStaff, primaryStaffByPart };
}

function validateEvents(events: readonly TimedEvent[], totalDurationSec: number): void {
  for (let i = 0; i < events.length; i++) {
    const ev = events[i]!;
    if (!ev.eventId || !ev.partId || !ev.staffId || !ev.measureId) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] missing structural ID`);
    }
    if (!VALID_INSTRUMENTS.has(ev.instrument)) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] invalid instrument ${String(ev.instrument)}`);
    }
    if (!Number.isInteger(ev.voiceSlot) || ev.voiceSlot < 0 || ev.voiceSlot > 3) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] invalid voiceSlot ${String(ev.voiceSlot)}`);
    }
    if (!Number.isFinite(ev.startSec) || ev.startSec < 0 || !Number.isFinite(ev.durationSec) || ev.durationSec <= 0) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] (${ev.eventId}) invalid startSec/durationSec`);
    }
    if (ev.startSec + ev.durationSec > totalDurationSec + EPSILON_SEC) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] (${ev.eventId}) exceeds totalDurationSec`);
    }
    if (i > 0 && ev.startSec < events[i - 1]!.startSec - 1e-9) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] (${ev.eventId}) is not sorted by startSec`);
    }
    if (!Number.isInteger(ev.midiPitch) || ev.midiPitch < MIN_MIDI || ev.midiPitch > MAX_MIDI) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] (${ev.eventId}) midiPitch out of [21..108]`);
    }
    if (
      !Number.isFinite(ev.velocity) ||
      ev.velocity < 1 ||
      ev.velocity > 127 ||
      !Number.isFinite(ev.endVelocity) ||
      ev.endVelocity < 1 ||
      ev.endVelocity > 127
    ) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] (${ev.eventId}) invalid velocity/endVelocity`);
    }
    if (!Number.isFinite(ev.timingOffsetUs) || ev.timingOffsetUs < -MAX_HUMANIZE_US || ev.timingOffsetUs > MAX_HUMANIZE_US) {
      throw new PlaybackDomainError("ErrInvalidPlaybackPlan", `TimedEvent[${i}] (${ev.eventId}) timingOffsetUs out of [-6000..6000]`);
    }
    if (
      ev.timbrePresetId !== undefined &&
      (typeof ev.timbrePresetId !== "string" || ev.timbrePresetId.trim().length === 0)
    ) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `TimedEvent[${i}] (${ev.eventId}) timbrePresetId must be a non-empty string when present`
      );
    }
  }
}
