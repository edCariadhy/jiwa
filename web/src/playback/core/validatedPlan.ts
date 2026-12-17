import type { PlaybackPlan, PlayheadFrame, TimedEvent } from "../../contracts/playback";
import type { PitchZoneId } from "../ports/sampleLoader";
import { PlaybackDomainError } from "./errors";
import { DEFAULT_PITCH_ZONE_CATALOG, type PitchZoneCatalog } from "./pitchZones";

const EPSILON_SEC = 1e-6;
const MIN_TEMPO_BPM = 40;
const MAX_TEMPO_BPM = 240;

export interface ResolvedFrameResult {
  readonly frame: PlayheadFrame;
  readonly eventIndex: number;
}

/**
 * Self-validating Value Object guaranteeing INV-1 (gapless, monotonic, valid PlaybackPlan)
 * and providing O(1) amortized / O(log N) binary-search frame resolution.
 */
export class ValidatedPlaybackPlan {
  readonly scoreRevision: number;
  readonly tempoBpm: number;
  readonly totalDurationSec: number;
  readonly events: readonly TimedEvent[];

  private constructor(
    scoreRevision: number,
    tempoBpm: number,
    totalDurationSec: number,
    events: readonly TimedEvent[]
  ) {
    this.scoreRevision = scoreRevision;
    this.tempoBpm = tempoBpm;
    this.totalDurationSec = totalDurationSec;
    this.events = events;
  }

  static fromDTO(plan: PlaybackPlan): ValidatedPlaybackPlan {
    if (!plan || typeof plan !== "object" || !Array.isArray(plan.events)) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        "PlaybackPlan must be an object with an events array."
      );
    }

    if (!Number.isInteger(plan.scoreRevision) || plan.scoreRevision < 0) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Invalid scoreRevision: ${String(plan.scoreRevision)}`,
        { scoreRevision: plan.scoreRevision }
      );
    }

    if (
      !Number.isFinite(plan.tempoBpm) ||
      plan.tempoBpm < MIN_TEMPO_BPM ||
      plan.tempoBpm > MAX_TEMPO_BPM
    ) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `tempoBpm must be finite in [${MIN_TEMPO_BPM}..${MAX_TEMPO_BPM}], got ${String(plan.tempoBpm)}`,
        { tempoBpm: plan.tempoBpm }
      );
    }

    if (!Number.isFinite(plan.totalDurationSec) || plan.totalDurationSec < 0) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `totalDurationSec must be finite and >= 0, got ${String(plan.totalDurationSec)}`,
        { totalDurationSec: plan.totalDurationSec }
      );
    }

    const events = plan.events;
    if (events.length === 0) {
      if (Math.abs(plan.totalDurationSec) > EPSILON_SEC) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Empty plan must have totalDurationSec === 0, got ${plan.totalDurationSec}`
        );
      }
      return new ValidatedPlaybackPlan(plan.scoreRevision, plan.tempoBpm, 0, []);
    }

    for (let i = 0; i < events.length; i++) {
      const ev = events[i]!;
      ValidatedPlaybackPlan.validateEvent(ev, i, i > 0 ? events[i - 1]! : undefined);
    }

    const last = events[events.length - 1]!;
    const computedTotal = last.startSec + last.durationSec;
    if (Math.abs(computedTotal - plan.totalDurationSec) > EPSILON_SEC) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `totalDurationSec (${plan.totalDurationSec}) diverges from final event end (${computedTotal})`,
        { totalDurationSec: plan.totalDurationSec, computedTotal }
      );
    }

    // Defensive shallow copy of event sequence
    return new ValidatedPlaybackPlan(
      plan.scoreRevision,
      plan.tempoBpm,
      plan.totalDurationSec,
      events.slice()
    );
  }

  private static validateEvent(
    ev: TimedEvent,
    index: number,
    prev: TimedEvent | undefined
  ): void {
    if (!ev.eventId || typeof ev.eventId !== "string") {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Event[${index}] missing valid eventId`
      );
    }
    if (!ev.measureId || typeof ev.measureId !== "string") {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Event[${index}] (${ev.eventId}) missing valid measureId`
      );
    }
    if (!Number.isFinite(ev.startSec) || ev.startSec < 0) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Event[${index}] (${ev.eventId}) has invalid startSec: ${String(ev.startSec)}`
      );
    }
    if (!Number.isFinite(ev.durationSec) || ev.durationSec <= 0) {
      throw new PlaybackDomainError(
        "ErrInvalidPlaybackPlan",
        `Event[${index}] (${ev.eventId}) must have durationSec > 0, got ${String(ev.durationSec)}`
      );
    }

    if (!prev) {
      if (Math.abs(ev.startSec) > EPSILON_SEC) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `First event (${ev.eventId}) must start at 0s, got ${ev.startSec}`
        );
      }
    } else {
      if (ev.startSec < prev.startSec) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Non-monotonic startSec at index ${index} (${ev.eventId}): ${ev.startSec} < ${prev.startSec}`
        );
      }
      const prevEnd = prev.startSec + prev.durationSec;
      if (Math.abs(prevEnd - ev.startSec) > EPSILON_SEC) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Gap or overlap between ${prev.eventId} (end=${prevEnd}) and ${ev.eventId} (start=${ev.startSec})`
        );
      }
    }

    if (ev.isRest) {
      if (ev.midiPitch !== -1 || ev.velocity !== 0) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Rest event (${ev.eventId}) must have midiPitch=-1 and velocity=0`,
          { midiPitch: ev.midiPitch, velocity: ev.velocity }
        );
      }
    } else {
      if (
        !Number.isInteger(ev.midiPitch) ||
        ev.midiPitch < 0 ||
        ev.midiPitch > 127 ||
        !Number.isFinite(ev.velocity) ||
        ev.velocity < 1 ||
        ev.velocity > 127
      ) {
        throw new PlaybackDomainError(
          "ErrInvalidPlaybackPlan",
          `Note event (${ev.eventId}) has invalid midiPitch=${ev.midiPitch} or velocity=${ev.velocity}`,
          { midiPitch: ev.midiPitch, velocity: ev.velocity }
        );
      }
    }
  }

  isEmpty(): boolean {
    return this.events.length === 0 || this.totalDurationSec <= 0;
  }

  clampTime(sec: number): number {
    if (!Number.isFinite(sec)) {
      throw new PlaybackDomainError(
        "ErrInvalidSeekTime",
        `Seek time must be finite, got ${String(sec)}`
      );
    }
    if (sec <= 0) return 0;
    if (sec >= this.totalDurationSec) return this.totalDurationSec;
    return sec;
  }

  requiredZoneIds(catalog: PitchZoneCatalog = DEFAULT_PITCH_ZONE_CATALOG): readonly PitchZoneId[] {
    return catalog.requiredZonesFor(this.events);
  }

  /**
   * Returns the first event index whose startSec >= fromSec - epsilon.
   * Used when starting or resuming playback so already-passed notes are not re-triggered.
   */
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
      if (this.events[mid]!.startSec < threshold) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  /**
   * Resolves the active PlayheadFrame at songTimeSec using O(1) hint check first,
   * falling back to O(log N) binary search for seeks or multi-hundred-bar jumps.
   */
  resolveFrameAt(songTimeSec: number, hintIndex = 0): ResolvedFrameResult {
    if (this.events.length === 0) {
      return {
        frame: {
          timeSec: 0,
          activeEventId: null,
          activeMeasureId: null,
          progressInEvent: 0,
        },
        eventIndex: 0,
      };
    }

    const t = Math.max(0, Math.min(this.totalDurationSec, songTimeSec));

    // O(1) amortized fast path: check hintIndex and hintIndex + 1
    const clampedHint = Math.max(0, Math.min(this.events.length - 1, hintIndex));
    if (this.matchesEventAt(clampedHint, t)) {
      return this.buildResult(clampedHint, t);
    }
    if (clampedHint + 1 < this.events.length && this.matchesEventAt(clampedHint + 1, t)) {
      return this.buildResult(clampedHint + 1, t);
    }

    // O(log N) binary search fallback
    let lo = 0;
    let hi = this.events.length - 1;
    let found = this.events.length - 1;

    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      const ev = this.events[mid]!;
      const evEnd = ev.startSec + ev.durationSec;

      if (t < ev.startSec - 1e-9) {
        hi = mid - 1;
      } else if (t >= evEnd - 1e-9 && mid < this.events.length - 1) {
        lo = mid + 1;
      } else {
        found = mid;
        break;
      }
    }

    return this.buildResult(found, t);
  }

  private matchesEventAt(index: number, t: number): boolean {
    const ev = this.events[index]!;
    if (t < ev.startSec - 1e-9) return false;
    if (index === this.events.length - 1) return true;
    return t < ev.startSec + ev.durationSec - 1e-9;
  }

  private buildResult(index: number, t: number): ResolvedFrameResult {
    const ev = this.events[index]!;
    const rawProgress = (t - ev.startSec) / ev.durationSec;
    const progressInEvent = Math.max(0, Math.min(1, rawProgress));
    return {
      frame: {
        timeSec: t,
        activeEventId: ev.eventId,
        activeMeasureId: ev.measureId,
        progressInEvent,
      },
      eventIndex: index,
    };
  }
}
