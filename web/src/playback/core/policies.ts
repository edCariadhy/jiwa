import type { AudioBackendMode } from "../../contracts/playback";
import type { AudioUnlockStatus, ClockKind, SampleDecodeResult, ScheduledNoteCommand } from "../ports";
import { AudioZoneCatalog, DEFAULT_AUDIO_ZONE_CATALOG } from "./audioCatalog";
import type { ScheduledVoiceRecord } from "./hotSwap";
import { DEFAULT_RATE_BPS } from "./tempoAndLoop";
import { computeTimbreSignature } from "./timbrePresets";
import type { ValidatedPlaybackPlan } from "./validatedPlan";

/**
 * Immutable Value Object tracking rate-aware playhead & lookahead cursor state.
 */
export class PlayheadCursor {
  readonly pausedSec: number;
  readonly pendingStartSec: number;
  readonly anchorSongSec: number;
  readonly anchorClockSec: number;
  readonly rateBps: number;
  readonly nextScheduleIndex: number;
  readonly lastMeasureIndex: number;
  readonly lastSpanIndexByStaff: Readonly<Record<string, number>>;

  private constructor(
    pausedSec: number,
    pendingStartSec: number,
    anchorSongSec: number,
    anchorClockSec: number,
    rateBps: number,
    nextScheduleIndex: number,
    lastMeasureIndex: number,
    lastSpanIndexByStaff: Readonly<Record<string, number>>
  ) {
    this.pausedSec = pausedSec;
    this.pendingStartSec = pendingStartSec;
    this.anchorSongSec = anchorSongSec;
    this.anchorClockSec = anchorClockSec;
    this.rateBps = rateBps;
    this.nextScheduleIndex = nextScheduleIndex;
    this.lastMeasureIndex = lastMeasureIndex;
    this.lastSpanIndexByStaff = lastSpanIndexByStaff;
  }

  static initial(rateBps = DEFAULT_RATE_BPS): PlayheadCursor {
    return new PlayheadCursor(0, 0, 0, 0, rateBps, 0, 0, {});
  }

  rateMultiplier(): number {
    return this.rateBps / DEFAULT_RATE_BPS;
  }

  songTimeAt(clockNowSec: number): number {
    return (
      this.anchorSongSec +
      Math.max(0, clockNowSec - this.anchorClockSec) * this.rateMultiplier()
    );
  }

  clockTimeForSongSec(targetSongSec: number): number {
    return this.anchorClockSec + (targetSongSec - this.anchorSongSec) / this.rateMultiplier();
  }

  anchorAt(
    songTimeSec: number,
    clockNowSec: number,
    rateBps: number,
    startIndex: number,
    measureIndex = 0,
    spanIndicesByStaff: Readonly<Record<string, number>> = {}
  ): PlayheadCursor {
    return new PlayheadCursor(
      0,
      songTimeSec,
      songTimeSec,
      clockNowSec,
      rateBps,
      startIndex,
      measureIndex,
      spanIndicesByStaff
    );
  }

  reanchorRate(clockNowSec: number, nextRateBps: number): PlayheadCursor {
    const curSongSec = this.songTimeAt(clockNowSec);
    return new PlayheadCursor(
      this.pausedSec,
      this.pendingStartSec,
      curSongSec,
      clockNowSec,
      nextRateBps,
      this.nextScheduleIndex,
      this.lastMeasureIndex,
      this.lastSpanIndexByStaff
    );
  }

  advanceScheduleIndex(nextIndex: number): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      this.pendingStartSec,
      this.anchorSongSec,
      this.anchorClockSec,
      this.rateBps,
      nextIndex,
      this.lastMeasureIndex,
      this.lastSpanIndexByStaff
    );
  }

  advancePlayheadHints(
    measureIndex: number,
    spanIndicesByStaff: Readonly<Record<string, number>>
  ): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      this.pendingStartSec,
      this.anchorSongSec,
      this.anchorClockSec,
      this.rateBps,
      this.nextScheduleIndex,
      measureIndex,
      spanIndicesByStaff
    );
  }

  freezeAt(sec: number): PlayheadCursor {
    return new PlayheadCursor(
      sec,
      sec,
      this.anchorSongSec,
      this.anchorClockSec,
      this.rateBps,
      this.nextScheduleIndex,
      this.lastMeasureIndex,
      this.lastSpanIndexByStaff
    );
  }

  withPendingStart(sec: number, rateBps = this.rateBps): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      sec,
      this.anchorSongSec,
      this.anchorClockSec,
      rateBps,
      this.nextScheduleIndex,
      this.lastMeasureIndex,
      this.lastSpanIndexByStaff
    );
  }

  withRate(rateBps: number): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      this.pendingStartSec,
      this.anchorSongSec,
      this.anchorClockSec,
      rateBps,
      this.nextScheduleIndex,
      this.lastMeasureIndex,
      this.lastSpanIndexByStaff
    );
  }

  reset(rateBps = DEFAULT_RATE_BPS): PlayheadCursor {
    return PlayheadCursor.initial(rateBps);
  }
}

/**
 * Pure Policy / Specification governing backend & clock fallback selection (INV-10).
 */
export class BackendSelectionPolicy {
  shouldBypassSampleFetch(forceSynth: boolean, audioStatus: AudioUnlockStatus): boolean {
    return forceSynth || audioStatus === "unavailable";
  }

  resolveInitialBackend(forceSynth: boolean): AudioBackendMode {
    return forceSynth ? "synth-fallback" : "loading";
  }

  resolveBackendAfterDecode(
    pianoResult: SampleDecodeResult,
    vocalResult: SampleDecodeResult
  ): "hybrid-samples" | "synth-fallback" {
    return pianoResult.ok && vocalResult.ok ? "hybrid-samples" : "synth-fallback";
  }

  resolveClockAfterProbe(clockAdvances: boolean): ClockKind {
    return clockAdvances ? "audio-context" : "performance";
  }
}

export interface LookaheadCollection {
  readonly commands: readonly ScheduledNoteCommand[];
  readonly ledgerEntries: readonly ScheduledVoiceRecord[];
  readonly nextIndex: number;
  readonly rawHorizonSongSec: number;
}

/**
 * Pure Policy / Specification collecting pitched notes monotonically inside
 * [cursor, min(rawHorizon, horizonCapSongSec)), applying deterministic humanization,
 * Tempo Trainer rate scaling, and hairpin velocity envelopes (INV-4).
 */
export class LookaheadWindowPolicy {
  collectDueNotes(
    plan: ValidatedPlaybackPlan,
    cursor: PlayheadCursor,
    clockNowSec: number,
    lookaheadWindowSec: number,
    horizonCapSongSec: number | null = null,
    catalog: AudioZoneCatalog = DEFAULT_AUDIO_ZONE_CATALOG
  ): LookaheadCollection {
    const songTimeSec = cursor.songTimeAt(clockNowSec);
    const rateMult = cursor.rateMultiplier();
    const rawHorizonSongSec = songTimeSec + lookaheadWindowSec * rateMult;
    const effectiveHorizonSongSec =
      horizonCapSongSec !== null
        ? Math.min(rawHorizonSongSec, horizonCapSongSec)
        : rawHorizonSongSec;

    const commands: ScheduledNoteCommand[] = [];
    const ledgerEntries: ScheduledVoiceRecord[] = [];

    let idx = cursor.nextScheduleIndex;
    while (idx < plan.events.length) {
      const ev = plan.events[idx]!;
      if (ev.startSec >= effectiveHorizonSongSec - 1e-9) {
        break;
      }

      const pianoMapping = catalog.mapPianoMidi(ev.midiPitch);
      const vocalMapping = catalog.mapVocalMidi(ev.midiPitch);

      const humanizedSongStartSec = Math.max(0, ev.startSec + ev.timingOffsetUs / 1_000_000);
      const targetAudioStartSec = cursor.clockTimeForSongSec(humanizedSongStartSec);
      const audioStartSec = Math.max(clockNowSec, targetAudioStartSec);

      let canonicalDurationSec = ev.durationSec;
      if (horizonCapSongSec !== null && ev.startSec + canonicalDurationSec > horizonCapSongSec) {
        canonicalDurationSec = Math.max(0.01, horizonCapSongSec - ev.startSec);
      }
      const scaledDurationSec = canonicalDurationSec / rateMult;
      const voiceId = `v_r${plan.scoreRevision}_${ev.eventId}_${idx}_${Math.round(audioStartSec * 10000)}`;
      const timbre = plan.timbreForPart(ev.partId);
      const timbreSignature = computeTimbreSignature(timbre);

      commands.push({
        voiceId,
        eventId: ev.eventId,
        partId: ev.partId,
        staffId: ev.staffId,
        voiceSlot: ev.voiceSlot,
        instrument: ev.instrument,
        midiPitch: ev.midiPitch,
        pianoRootMidi: pianoMapping.rootMidi,
        pianoPlaybackRate: pianoMapping.playbackRate,
        vocalRootMidi: vocalMapping.rootMidi,
        vocalPlaybackRate: vocalMapping.playbackRate,
        velocity: ev.velocity,
        endVelocity: ev.endVelocity,
        audioStartSec,
        durationSec: scaledDurationSec,
        timbre,
      });

      ledgerEntries.push({
        voiceId,
        eventId: ev.eventId,
        partId: ev.partId,
        staffId: ev.staffId,
        voiceSlot: ev.voiceSlot,
        instrument: ev.instrument,
        midiPitch: ev.midiPitch,
        startSongSec: ev.startSec,
        endSongSec: ev.startSec + canonicalDurationSec,
        audioStartSec,
        audioEndSec: audioStartSec + scaledDurationSec,
        timbreSignature,
      });

      idx++;
    }

    return {
      commands,
      ledgerEntries,
      nextIndex: idx,
      rawHorizonSongSec,
    };
  }
}

export const DEFAULT_BACKEND_SELECTION_POLICY = new BackendSelectionPolicy();
export const DEFAULT_LOOKAHEAD_WINDOW_POLICY = new LookaheadWindowPolicy();
