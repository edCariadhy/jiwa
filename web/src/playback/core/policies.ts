import type { AudioBackendMode } from "../../contracts/playback";
import type { AudioUnlockStatus } from "../ports/audioSession";
import type { ClockKind } from "../ports/clock";
import type { SampleDecodeResult } from "../ports/sampleLoader";
import type { ScheduledNoteCommand } from "../ports/voiceRenderer";
import { DEFAULT_PITCH_ZONE_CATALOG, type PitchZoneCatalog } from "./pitchZones";
import type { ValidatedPlaybackPlan } from "./validatedPlan";

/**
 * Immutable Value Object tracking active playhead & lookahead cursor state.
 */
export class PlayheadCursor {
  readonly pausedSec: number;
  readonly pendingStartSec: number;
  readonly anchorSongSec: number;
  readonly anchorClockSec: number;
  readonly nextScheduleIndex: number;
  readonly lastPlayheadIndex: number;

  private constructor(
    pausedSec: number,
    pendingStartSec: number,
    anchorSongSec: number,
    anchorClockSec: number,
    nextScheduleIndex: number,
    lastPlayheadIndex: number
  ) {
    this.pausedSec = pausedSec;
    this.pendingStartSec = pendingStartSec;
    this.anchorSongSec = anchorSongSec;
    this.anchorClockSec = anchorClockSec;
    this.nextScheduleIndex = nextScheduleIndex;
    this.lastPlayheadIndex = lastPlayheadIndex;
  }

  static initial(): PlayheadCursor {
    return new PlayheadCursor(0, 0, 0, 0, 0, 0);
  }

  anchorAt(
    songTimeSec: number,
    clockNowSec: number,
    startIndex: number,
    playheadIndex = 0
  ): PlayheadCursor {
    return new PlayheadCursor(
      0,
      songTimeSec,
      songTimeSec,
      clockNowSec,
      startIndex,
      playheadIndex
    );
  }

  songTimeAt(clockNowSec: number): number {
    return this.anchorSongSec + Math.max(0, clockNowSec - this.anchorClockSec);
  }

  advanceScheduleIndex(nextIndex: number): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      this.pendingStartSec,
      this.anchorSongSec,
      this.anchorClockSec,
      nextIndex,
      this.lastPlayheadIndex
    );
  }

  advancePlayheadIndex(nextIndex: number): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      this.pendingStartSec,
      this.anchorSongSec,
      this.anchorClockSec,
      this.nextScheduleIndex,
      nextIndex
    );
  }

  freezeAt(sec: number): PlayheadCursor {
    return new PlayheadCursor(
      sec,
      sec,
      this.anchorSongSec,
      this.anchorClockSec,
      this.nextScheduleIndex,
      this.lastPlayheadIndex
    );
  }

  withPendingStart(sec: number): PlayheadCursor {
    return new PlayheadCursor(
      this.pausedSec,
      sec,
      this.anchorSongSec,
      this.anchorClockSec,
      this.nextScheduleIndex,
      this.lastPlayheadIndex
    );
  }

  reset(): PlayheadCursor {
    return PlayheadCursor.initial();
  }
}

/**
 * Pure Policy / Specification governing backend & clock fallback selection (INV-7).
 */
export class BackendSelectionPolicy {
  shouldBypassSampleFetch(forceSynth: boolean, audioStatus: AudioUnlockStatus): boolean {
    return forceSynth || audioStatus === "unavailable";
  }

  resolveInitialBackend(forceSynth: boolean): AudioBackendMode {
    return forceSynth ? "synth-fallback" : "loading";
  }

  resolveBackendAfterDecode(decodeResult: SampleDecodeResult): "piano" | "synth-fallback" {
    return decodeResult.ok ? "piano" : "synth-fallback";
  }

  resolveClockAfterProbe(clockAdvances: boolean): ClockKind {
    return clockAdvances ? "audio-context" : "performance";
  }
}

export interface LookaheadCollection {
  readonly commands: readonly ScheduledNoteCommand[];
  readonly nextIndex: number;
}

/**
 * Pure Policy / Specification collecting non-rest notes inside [cursor, songTime + lookaheadSec)
 * monotonically so every event fires at most once (INV-3).
 */
export class LookaheadWindowPolicy {
  collectDueNotes(
    plan: ValidatedPlaybackPlan,
    cursor: PlayheadCursor,
    clockNowSec: number,
    lookaheadWindowSec: number,
    catalog: PitchZoneCatalog = DEFAULT_PITCH_ZONE_CATALOG
  ): LookaheadCollection {
    const songTimeSec = cursor.songTimeAt(clockNowSec);
    const horizonSongSec = songTimeSec + lookaheadWindowSec;
    const commands: ScheduledNoteCommand[] = [];

    let idx = cursor.nextScheduleIndex;
    while (idx < plan.events.length) {
      const ev = plan.events[idx]!;
      if (ev.startSec >= horizonSongSec - 1e-9) {
        break;
      }

      if (!ev.isRest) {
        const mapping = catalog.mapMidi(ev.midiPitch);
        const targetAudioStartSec =
          cursor.anchorClockSec + (ev.startSec - cursor.anchorSongSec);
        const audioStartSec = Math.max(clockNowSec, targetAudioStartSec);

        commands.push({
          eventId: ev.eventId,
          midiPitch: ev.midiPitch,
          rootMidi: mapping.rootMidi,
          playbackRate: mapping.playbackRate,
          velocity: ev.velocity,
          audioStartSec,
          durationSec: ev.durationSec,
        });
      }

      idx++;
    }

    return { commands, nextIndex: idx };
  }
}

export const DEFAULT_BACKEND_SELECTION_POLICY = new BackendSelectionPolicy();
export const DEFAULT_LOOKAHEAD_WINDOW_POLICY = new LookaheadWindowPolicy();
