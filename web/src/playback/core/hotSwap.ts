import type { InstrumentKind } from "../../contracts/playback";
import type { VoiceSlot } from "../../contracts/score";
import { computeTimbreSignature } from "./timbrePresets";
import type { ValidatedPlaybackPlan } from "./validatedPlan";

export interface ScheduledVoiceRecord {
  readonly voiceId: string;
  readonly eventId: string;
  readonly partId: string;
  readonly staffId: string;
  readonly voiceSlot: VoiceSlot;
  readonly instrument: InstrumentKind;
  readonly midiPitch: number;
  readonly startSongSec: number;
  readonly endSongSec: number;
  readonly audioStartSec: number;
  readonly audioEndSec: number;
  readonly timbreSignature?: string;
}

/**
 * Pure deterministic ledger tracking sustaining voices scheduled on the audio graph
 * so beat-boundary Hot-Swaps can diff active voices without querying Web Audio nodes.
 */
export class SustainingVoiceLedger {
  private readonly records: readonly ScheduledVoiceRecord[];

  private constructor(records: readonly ScheduledVoiceRecord[]) {
    this.records = records;
  }

  static empty(): SustainingVoiceLedger {
    return new SustainingVoiceLedger([]);
  }

  size(): number {
    return this.records.length;
  }

  all(): readonly ScheduledVoiceRecord[] {
    return this.records;
  }

  record(entries: readonly ScheduledVoiceRecord[]): SustainingVoiceLedger {
    if (entries.length === 0) return this;
    return new SustainingVoiceLedger([...this.records, ...entries]);
  }

  pruneCompleted(songSec: number): SustainingVoiceLedger {
    const kept = this.records.filter((r) => r.endSongSec > songSec - 1e-6);
    if (kept.length === this.records.length) return this;
    return new SustainingVoiceLedger(kept);
  }

  filterByIds(keepIds: ReadonlySet<string>): SustainingVoiceLedger {
    const kept = this.records.filter((r) => keepIds.has(r.voiceId));
    return new SustainingVoiceLedger(kept);
  }

  activeAt(songSec: number): readonly ScheduledVoiceRecord[] {
    return this.records.filter(
      (r) => r.startSongSec < songSec + 1e-6 && r.endSongSec > songSec + 1e-6
    );
  }
}

/**
 * Value Object modeling an in-flight two-phase beat-boundary Hot-Swap.
 */
export class HotSwapPending {
  readonly nextPlan: ValidatedPlaybackPlan;
  readonly swapSongSec: number;
  readonly nextSwapSongSec: number;
  readonly swapClockSec: number;
  readonly audioCommitted: boolean;
  readonly endAtSwap: boolean;
  readonly wrapToLoopStart: boolean;
  readonly committedNextScheduleIndex: number;

  constructor(params: {
    readonly nextPlan: ValidatedPlaybackPlan;
    readonly swapSongSec: number;
    readonly nextSwapSongSec?: number;
    readonly swapClockSec: number;
    readonly audioCommitted: boolean;
    readonly endAtSwap: boolean;
    readonly wrapToLoopStart: boolean;
    readonly committedNextScheduleIndex?: number;
  }) {
    this.nextPlan = params.nextPlan;
    this.swapSongSec = params.swapSongSec;
    this.nextSwapSongSec = params.nextSwapSongSec ?? params.swapSongSec;
    this.swapClockSec = params.swapClockSec;
    this.audioCommitted = params.audioCommitted;
    this.endAtSwap = params.endAtSwap;
    this.wrapToLoopStart = params.wrapToLoopStart;
    this.committedNextScheduleIndex = params.committedNextScheduleIndex ?? 0;
  }

  coalesceNextPlan(
    nextPlan: ValidatedPlaybackPlan,
    swapSongSec: number,
    nextSwapSongSec: number,
    swapClockSec: number,
    endAtSwap: boolean,
    wrapToLoopStart: boolean
  ): HotSwapPending {
    return new HotSwapPending({
      nextPlan,
      swapSongSec,
      nextSwapSongSec,
      swapClockSec,
      audioCommitted: false,
      endAtSwap,
      wrapToLoopStart,
      committedNextScheduleIndex: 0,
    });
  }

  markAudioCommitted(committedNextScheduleIndex = 0): HotSwapPending {
    return new HotSwapPending({
      nextPlan: this.nextPlan,
      swapSongSec: this.swapSongSec,
      nextSwapSongSec: this.nextSwapSongSec,
      swapClockSec: this.swapClockSec,
      audioCommitted: true,
      endAtSwap: this.endAtSwap,
      wrapToLoopStart: this.wrapToLoopStart,
      committedNextScheduleIndex,
    });
  }

  advanceCommittedScheduleIndex(nextIndex: number): HotSwapPending {
    return new HotSwapPending({
      nextPlan: this.nextPlan,
      swapSongSec: this.swapSongSec,
      nextSwapSongSec: this.nextSwapSongSec,
      swapClockSec: this.swapClockSec,
      audioCommitted: this.audioCommitted,
      endAtSwap: this.endAtSwap,
      wrapToLoopStart: this.wrapToLoopStart,
      committedNextScheduleIndex: nextIndex,
    });
  }

  isReadyForAudioCommit(clockNowSec: number, lookaheadWindowSec: number): boolean {
    return !this.audioCommitted && clockNowSec + lookaheadWindowSec >= this.swapClockSec - 1e-9;
  }

  isReadyForVisualCommit(clockNowSec: number): boolean {
    return clockNowSec >= this.swapClockSec - 1e-9;
  }
}

export interface HotSwapReconciliationResult {
  readonly keepIds: ReadonlySet<string>;
  readonly fadeOutIds: readonly string[];
  readonly cancelFromAudioSec: number;
  readonly nextPlanStartSongSec: number;
}

/**
 * Pure Policy comparing active sustaining voices at swapSongSec against nextPlan
 * at nextSwapSongSec so unchanged sustaining notes ring continuously while
 * removed, pitch-changed, or tempo/duration-changed notes fade in 15ms.
 */
export class HotSwapReconciler {
  reconcile(
    ledger: SustainingVoiceLedger,
    nextPlan: ValidatedPlaybackPlan,
    swapSongSec: number,
    nextSwapSongSec: number,
    swapClockSec: number,
    endAtSwap: boolean
  ): HotSwapReconciliationResult {
    const sustaining = ledger.activeAt(swapSongSec);
    const keepIds = new Set<string>();
    const fadeOutIds: string[] = [];

    if (endAtSwap || nextPlan.isEmpty()) {
      for (const voice of sustaining) {
        fadeOutIds.push(voice.voiceId);
      }
      return {
        keepIds,
        fadeOutIds,
        cancelFromAudioSec: swapClockSec,
        nextPlanStartSongSec: nextPlan.totalDurationSec,
      };
    }

    const activeInNext = nextPlan.events.filter(
      (ev) =>
        ev.startSec < nextSwapSongSec + 1e-6 &&
        ev.startSec + ev.durationSec > nextSwapSongSec + 1e-6
    );

    for (const voice of sustaining) {
      const remainingActive = voice.endSongSec - swapSongSec;
      const nextSig = computeTimbreSignature(nextPlan.timbreForPart(voice.partId));
      const sameTimbre = voice.timbreSignature === nextSig;
      const stillMatches =
        sameTimbre &&
        activeInNext.some((ev) => {
          const remainingNext = ev.startSec + ev.durationSec - nextSwapSongSec;
          return (
            ev.partId === voice.partId &&
            ev.staffId === voice.staffId &&
            ev.voiceSlot === voice.voiceSlot &&
            ev.instrument === voice.instrument &&
            ev.midiPitch === voice.midiPitch &&
            Math.abs(remainingNext - remainingActive) <= 0.005
          );
        });
      if (stillMatches) {
        keepIds.add(voice.voiceId);
      } else {
        fadeOutIds.push(voice.voiceId);
      }
    }

    return {
      keepIds,
      fadeOutIds,
      cancelFromAudioSec: swapClockSec,
      nextPlanStartSongSec: nextSwapSongSec,
    };
  }
}

export const DEFAULT_HOT_SWAP_RECONCILER = new HotSwapReconciler();
