import type {
  LoopBracket,
  MeasureSpan,
  PartTimbrePlan,
  PlaybackPlan,
  PlayheadFrame,
  PlayheadSpan,
  TimedEvent,
} from "../../contracts/playback";
import {
  AudioZoneCatalog,
  DEFAULT_AUDIO_ZONE_CATALOG,
  type RequiredAudioZones,
} from "./audioCatalog";
import { PlaybackDomainError } from "./errors";
import {
  DEFAULT_PART_PROFILE_RESOLVER,
  type PartProfile,
  PartProfileResolver,
} from "./mixAndStage";
import { validatePlaybackPlanDTO } from "./planValidation";
import { LoopWindow } from "./tempoAndLoop";
import { BUILTIN_TIMBRE_PRESETS, TimbreProfileVO } from "./timbrePresets";

export type EventTimbreLookup = Pick<TimedEvent, "partId" | "timbrePresetId">;

export interface ResolvedFrameResult {
  readonly frame: PlayheadFrame;
  readonly measureIndex: number;
  readonly spanIndicesByStaff: Readonly<Record<string, number>>;
}

/**
 * Self-validating Value Object guaranteeing INV-1 and O(1) amortized / O(log N) lookup.
 */
export class ValidatedPlaybackPlan {
  readonly scoreRevision: number;
  readonly tempoBpm: number;
  readonly totalDurationSec: number;
  readonly events: readonly TimedEvent[];
  readonly playheadSpans: readonly PlayheadSpan[];
  readonly measureSpans: readonly MeasureSpan[];

  private readonly staffIds: readonly string[];
  private readonly spansByStaff: ReadonlyMap<string, readonly PlayheadSpan[]>;
  private readonly primaryStaffByPart: ReadonlyMap<string, string>;
  private readonly timbresByPart: ReadonlyMap<string, TimbreProfileVO>;
  private readonly cachedPartTimbres: readonly PartTimbrePlan[];
  private readonly eventTimbreCache = new Map<string, TimbreProfileVO>();

  private constructor(
    scoreRevision: number,
    tempoBpm: number,
    totalDurationSec: number,
    events: readonly TimedEvent[],
    playheadSpans: readonly PlayheadSpan[],
    measureSpans: readonly MeasureSpan[],
    spansByStaff: ReadonlyMap<string, readonly PlayheadSpan[]>,
    primaryStaffByPart: ReadonlyMap<string, string>,
    timbresByPart: ReadonlyMap<string, TimbreProfileVO>
  ) {
    this.scoreRevision = scoreRevision;
    this.tempoBpm = tempoBpm;
    this.totalDurationSec = totalDurationSec;
    this.events = events;
    this.playheadSpans = playheadSpans;
    this.measureSpans = measureSpans;
    this.staffIds = Array.from(spansByStaff.keys());
    this.spansByStaff = spansByStaff;
    this.primaryStaffByPart = primaryStaffByPart;
    this.timbresByPart = timbresByPart;
    this.cachedPartTimbres = Array.from(timbresByPart.values(), (vo) => vo.toDTO());
  }

  static fromDTO(plan: PlaybackPlan): ValidatedPlaybackPlan {
    const { spansByStaff, primaryStaffByPart, timbresByPart } = validatePlaybackPlanDTO(plan);
    return new ValidatedPlaybackPlan(
      plan.scoreRevision,
      plan.tempoBpm,
      plan.totalDurationSec,
      plan.events.slice(),
      plan.playheadSpans.slice(),
      plan.measureSpans.slice(),
      spansByStaff,
      primaryStaffByPart,
      timbresByPart
    );
  }

  timbreForPart(partId: string): PartTimbrePlan | undefined {
    return this.timbresByPart.get(partId)?.toDTO();
  }

  timbreProfileForPart(partId: string): TimbreProfileVO | undefined {
    return this.timbresByPart.get(partId);
  }

  timbreProfileForEvent(ev: EventTimbreLookup): TimbreProfileVO | undefined {
    const partBase = this.timbresByPart.get(ev.partId);
    const overrideId = ev.timbrePresetId;
    if (!overrideId || overrideId === partBase?.dto.presetId) {
      return partBase;
    }
    const cacheKey = `${ev.partId}\0${overrideId}`;
    const cached = this.eventTimbreCache.get(cacheKey);
    if (cached) return cached;
    if (!Object.prototype.hasOwnProperty.call(BUILTIN_TIMBRE_PRESETS, overrideId)) {
      return partBase;
    }
    const spec = BUILTIN_TIMBRE_PRESETS[overrideId as keyof typeof BUILTIN_TIMBRE_PRESETS];
    const vo = TimbreProfileVO.fromDTO({
      partId: ev.partId,
      presetId: spec.id,
      basePresetId: spec.id,
      instrument: spec.instrument,
      midiProgram: spec.midiProgram,
      brightnessPct: spec.brightnessPct,
      attackMs: spec.attackMs,
      releaseMs: spec.releaseMs,
      vibratoDepthCents: spec.vibratoDepthCents,
      vibratoRateTenthsHz: spec.vibratoRateTenthsHz,
      warmthPct: spec.warmthPct,
      vowelMorphPct: spec.vowelMorphPct,
    });
    this.eventTimbreCache.set(cacheKey, vo);
    return vo;
  }

  timbreForEvent(ev: EventTimbreLookup): PartTimbrePlan | undefined {
    return this.timbreProfileForEvent(ev)?.toDTO();
  }

  partTimbreEntries(): readonly PartTimbrePlan[] {
    return this.cachedPartTimbres;
  }

  isEmpty(): boolean {
    return this.measureSpans.length === 0 || this.totalDurationSec <= 0;
  }

  clampTime(sec: number): number {
    if (!Number.isFinite(sec)) {
      throw new PlaybackDomainError("ErrInvalidSeekTime", `Seek time must be finite, got ${String(sec)}`);
    }
    if (sec <= 0) return 0;
    if (sec >= this.totalDurationSec) return this.totalDurationSec;
    return sec;
  }

  requiredAudioZones(catalog: AudioZoneCatalog = DEFAULT_AUDIO_ZONE_CATALOG): RequiredAudioZones {
    return catalog.requiredZonesFor(this.events);
  }

  partProfiles(resolver: PartProfileResolver = DEFAULT_PART_PROFILE_RESOLVER): readonly PartProfile[] {
    return resolver.resolveFromPlan(this.playheadSpans, this.events, this.cachedPartTimbres);
  }

  resolveLoopWindow(bracket: LoopBracket): LoopWindow {
    return LoopWindow.fromBracket(bracket, this.measureSpans);
  }

  findScheduleStartIndex(fromSec: number): number {
    const t = this.clampTime(fromSec);
    if (this.events.length === 0 || t >= this.totalDurationSec - 1e-9) {
      return this.events.length;
    }
    let lo = 0;
    let hi = this.events.length;
    const threshold = t - 1e-9;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.events[mid]!.startSec < threshold) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  findNextBeatBoundary(afterSongSec: number): number {
    if (this.isEmpty() || afterSongSec >= this.totalDurationSec - 1e-9) {
      return this.totalDurationSec;
    }
    const t = Math.max(0, afterSongSec);
    const mIdx = this.findSpanIndex(this.measureSpans, t, 0);
    const m = this.measureSpans[mIdx]!;
    const mEnd = m.startSec + m.durationSec;
    const beatIndex = Math.ceil((Math.max(0, t - m.startSec) - 1e-9) / m.beatDurationSec);
    const candidate = m.startSec + beatIndex * m.beatDurationSec;
    if (candidate >= mEnd - 1e-6) return Math.min(this.totalDurationSec, mEnd);
    return Math.min(this.totalDurationSec, candidate);
  }

  resolveFrameAt(
    songTimeSec: number,
    rateBps: number,
    measureHint = 0,
    spanHints: Readonly<Record<string, number>> = {},
    focusedPartId: string | null = null
  ): ResolvedFrameResult {
    if (this.isEmpty()) {
      return {
        frame: {
          timeSec: 0,
          effectiveRateBps: rateBps,
          activeMeasureId: null,
          activeEventIdsByStaff: {},
          progressInMeasure: 0,
          activeEventId: null,
          progressInEvent: 0,
        },
        measureIndex: 0,
        spanIndicesByStaff: {},
      };
    }

    const t = Math.max(0, Math.min(this.totalDurationSec, songTimeSec));
    const measureIndex = this.findSpanIndex(this.measureSpans, t, measureHint);
    const m = this.measureSpans[measureIndex]!;
    const progressInMeasure = Math.max(0, Math.min(1, (t - m.startSec) / m.durationSec));

    const activeEventIdsByStaff: Record<string, string> = {};
    const spanIndicesByStaff: Record<string, number> = {};
    const primaryStaff =
      (focusedPartId ? this.primaryStaffByPart.get(focusedPartId) : undefined) ?? this.staffIds[0];

    let activeEventId: string | null = null;
    let progressInEvent = 0;

    for (const staffId of this.staffIds) {
      const spans = this.spansByStaff.get(staffId)!;
      const idx = this.findSpanIndex(spans, t, spanHints[staffId] ?? 0);
      const span = spans[idx]!;
      activeEventIdsByStaff[staffId] = span.eventId;
      spanIndicesByStaff[staffId] = idx;

      if (staffId === primaryStaff) {
        activeEventId = span.eventId;
        progressInEvent = Math.max(0, Math.min(1, (t - span.startSec) / span.durationSec));
      }
    }

    return {
      frame: {
        timeSec: t,
        effectiveRateBps: rateBps,
        activeMeasureId: m.measureId,
        activeEventIdsByStaff,
        progressInMeasure,
        activeEventId,
        progressInEvent,
      },
      measureIndex,
      spanIndicesByStaff,
    };
  }

  private spansToSyntheticEvents(spans: readonly PlayheadSpan[]): TimedEvent[] {
    return spans.map((s) => ({
      eventId: s.eventId,
      partId: s.partId,
      staffId: s.staffId,
      voiceSlot: 0,
      measureId: s.measureId,
      instrument: "vocal",
      startBeat: s.startBeat,
      durationBeat: s.durationBeat,
      startSec: s.startSec,
      durationSec: s.durationSec,
      timingOffsetUs: 0,
      midiPitch: 60,
      velocity: 80,
      endVelocity: 80,
    }));
  }

  private findSpanIndex<T extends { readonly startSec: number; readonly durationSec: number }>(
    list: readonly T[],
    t: number,
    hint: number
  ): number {
    const lastIdx = list.length - 1;
    const clampedHint = Math.max(0, Math.min(lastIdx, hint));
    if (this.matchesSpanAt(list, clampedHint, t)) return clampedHint;
    if (clampedHint + 1 < list.length && this.matchesSpanAt(list, clampedHint + 1, t)) {
      return clampedHint + 1;
    }

    let lo = 0;
    let hi = lastIdx;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const item = list[mid]!;
      const end = item.startSec + item.durationSec;
      if (t < item.startSec - 1e-9) hi = mid - 1;
      else if (t >= end - 1e-9 && mid < lastIdx) lo = mid + 1;
      else return mid;
    }
    return lastIdx;
  }

  private matchesSpanAt<T extends { readonly startSec: number; readonly durationSec: number }>(
    list: readonly T[],
    idx: number,
    t: number
  ): boolean {
    const item = list[idx]!;
    if (t < item.startSec - 1e-9) return false;
    if (idx === list.length - 1) return true;
    return t < item.startSec + item.durationSec - 1e-9;
  }
}
