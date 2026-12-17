import type { AudioBackendMode, TransportState } from "../../contracts/playback";
import type { ClockKind } from "../ports/clock";
import type { PitchZoneId } from "../ports/sampleLoader";
import type { PlaybackCommand } from "./commands";
import type { PlaybackEffect } from "./effects";
import { PlaybackDomainError } from "./errors";
import { DEFAULT_PITCH_ZONE_CATALOG, type PitchZoneCatalog } from "./pitchZones";
import {
  BackendSelectionPolicy,
  DEFAULT_BACKEND_SELECTION_POLICY,
  DEFAULT_LOOKAHEAD_WINDOW_POLICY,
  LookaheadWindowPolicy,
  PlayheadCursor,
} from "./policies";
import { ValidatedPlaybackPlan } from "./validatedPlan";

export type InternalTransportState = "stopped" | "starting" | "playing" | "paused" | "disposed";

export interface PlaybackSessionOptions {
  readonly forceSynth: boolean;
  readonly lookaheadIntervalMs: number;
  readonly lookaheadWindowSec: number;
  readonly releaseFadeSec: number;
  readonly catalog?: PitchZoneCatalog;
  readonly backendPolicy?: BackendSelectionPolicy;
  readonly lookaheadPolicy?: LookaheadWindowPolicy;
}

export interface PlaybackStateSnapshot {
  readonly internalTransport: InternalTransportState;
  readonly transport: TransportState;
  readonly backend: AudioBackendMode;
  readonly clock: "unprobed" | ClockKind;
  readonly playGeneration: number;
  readonly pausedSec: number;
  readonly loadedRevision: number | null;
}

export interface SessionTransitionResult {
  readonly state: PlaybackStateSnapshot;
  readonly effects: readonly PlaybackEffect[];
}

/**
 * Aggregate Root governing the pure deterministic reducer state machine
 * of the playback bounded domain (INV-1 through INV-9).
 */
export class PlaybackSession {
  private transport: InternalTransportState = "stopped";
  private backend: AudioBackendMode = "idle";
  private clock: "unprobed" | ClockKind = "unprobed";
  private plan: ValidatedPlaybackPlan | null = null;
  private cursor: PlayheadCursor = PlayheadCursor.initial();
  private playGeneration = 0;

  private readonly forceSynth: boolean;
  private readonly lookaheadIntervalMs: number;
  private readonly lookaheadWindowSec: number;
  private readonly releaseFadeSec: number;
  private readonly catalog: PitchZoneCatalog;
  private readonly backendPolicy: BackendSelectionPolicy;
  private readonly lookaheadPolicy: LookaheadWindowPolicy;

  constructor(options: PlaybackSessionOptions) {
    this.forceSynth = options.forceSynth;
    this.lookaheadIntervalMs = options.lookaheadIntervalMs;
    this.lookaheadWindowSec = options.lookaheadWindowSec;
    this.releaseFadeSec = options.releaseFadeSec;
    this.catalog = options.catalog ?? DEFAULT_PITCH_ZONE_CATALOG;
    this.backendPolicy = options.backendPolicy ?? DEFAULT_BACKEND_SELECTION_POLICY;
    this.lookaheadPolicy = options.lookaheadPolicy ?? DEFAULT_LOOKAHEAD_WINDOW_POLICY;
  }

  get transportState(): TransportState {
    if (this.transport === "playing") return "playing";
    if (this.transport === "paused") return "paused";
    return "stopped";
  }

  get internalTransportState(): InternalTransportState {
    return this.transport;
  }

  get backendMode(): AudioBackendMode {
    return this.backend;
  }

  get clockKind(): "unprobed" | ClockKind {
    return this.clock;
  }

  get pausedSec(): number {
    return this.cursor.pausedSec;
  }

  get loadedRevision(): number | null {
    return this.plan ? this.plan.scoreRevision : null;
  }

  get generation(): number {
    return this.playGeneration;
  }

  snapshot(): PlaybackStateSnapshot {
    return {
      internalTransport: this.transport,
      transport: this.transportState,
      backend: this.backend,
      clock: this.clock,
      playGeneration: this.playGeneration,
      pausedSec: this.cursor.pausedSec,
      loadedRevision: this.loadedRevision,
    };
  }

  dispatch(cmd: PlaybackCommand): SessionTransitionResult {
    if (this.transport === "disposed") {
      if (cmd.type === "Dispose") {
        return { state: this.snapshot(), effects: [] };
      }
      throw new PlaybackDomainError(
        "ErrPlaybackDisposed",
        `Cannot dispatch ${cmd.type} after PlaybackSession has been disposed.`
      );
    }

    const effects = this.applyCommand(cmd);
    return { state: this.snapshot(), effects };
  }

  private applyCommand(cmd: PlaybackCommand): PlaybackEffect[] {
    switch (cmd.type) {
      case "UnlockSync":
        return [{ type: "UnlockAudioContextSync" }];

      case "LoadPlan":
        return this.handleLoadPlan(cmd.plan);

      case "RequestPlay":
        return this.handleRequestPlay(cmd.fromSec, cmd.clockNowSec);

      case "BackendAndClockReady":
        return this.handleBackendAndClockReady(
          cmd.generation,
          cmd.backend,
          cmd.clock,
          cmd.clockNowSec,
          cmd.decodedZones
        );

      case "LookaheadTick":
        return this.handleLookaheadTick(cmd.clockNowSec);

      case "PlayheadTick":
        return this.handlePlayheadTick(cmd.clockNowSec);

      case "Pause":
        return this.handlePause(cmd.clockNowSec);

      case "Stop":
        return this.handleStop();

      case "Dispose":
        return this.handleDispose();
    }
  }

  private handleLoadPlan(rawPlan: Parameters<typeof ValidatedPlaybackPlan.fromDTO>[0]): PlaybackEffect[] {
    // Validate first; throws ErrInvalidPlaybackPlan with zero state mutation on failure.
    const valid = ValidatedPlaybackPlan.fromDTO(rawPlan);
    const effects: PlaybackEffect[] = [];

    if (this.transport !== "stopped") {
      effects.push({ type: "StopLoops" });
      effects.push({ type: "SilenceVoices", fadeOutSec: this.releaseFadeSec });
    }

    this.transport = "stopped";
    this.plan = valid;
    this.cursor = this.cursor.reset();
    this.playGeneration++;

    return effects;
  }

  private handleRequestPlay(fromSec?: number, clockNowSec?: number): PlaybackEffect[] {
    if (fromSec !== undefined && !Number.isFinite(fromSec)) {
      throw new PlaybackDomainError(
        "ErrInvalidSeekTime",
        `Play start offset must be finite, got ${String(fromSec)}`
      );
    }

    if (!this.plan || this.plan.isEmpty()) {
      this.transport = "stopped";
      this.cursor = this.cursor.reset();
      return [{ type: "EmitEnded" }];
    }

    if (this.transport === "playing" && fromSec === undefined) {
      return [];
    }

    if (this.transport === "starting" && fromSec === undefined) {
      return [];
    }

    const startSec =
      fromSec !== undefined
        ? this.plan.clampTime(fromSec)
        : this.transport === "paused"
          ? this.cursor.pausedSec
          : 0;

    if (startSec >= this.plan.totalDurationSec - 1e-9) {
      const effects: PlaybackEffect[] = [];
      if (this.transport === "playing") {
        effects.push({ type: "StopLoops" });
        effects.push({ type: "SilenceVoices", fadeOutSec: this.releaseFadeSec });
      }
      this.transport = "stopped";
      this.cursor = this.cursor.reset();
      this.playGeneration++;
      effects.push({ type: "EmitEnded" });
      return effects;
    }

    const effects: PlaybackEffect[] = [];
    if (this.transport === "playing") {
      effects.push({ type: "StopLoops" });
      effects.push({ type: "SilenceVoices", fadeOutSec: this.releaseFadeSec });
    }

    // Cold boot: backend idle or clock unprobed
    if (this.backend === "idle" || this.clock === "unprobed") {
      this.playGeneration++;
      const nextBackend = this.backendPolicy.resolveInitialBackend(this.forceSynth);
      const backendChanged = nextBackend !== this.backend;
      this.backend = nextBackend;
      this.transport = "starting";
      this.cursor = this.cursor.withPendingStart(startSec);

      if (backendChanged) {
        effects.push({ type: "EmitBackendChange", mode: nextBackend });
      }
      effects.push({
        type: "PrepareBackendAndClock",
        generation: this.playGeneration,
        requiredZones: this.plan.requiredZoneIds(this.catalog),
        forceSynth: this.forceSynth,
      });
      return effects;
    }

    // Warm fast path (< 50ms)
    const now = clockNowSec ?? 0;
    effects.push(...this.enterPlaying(startSec, now));
    return effects;
  }

  private handleBackendAndClockReady(
    generation: number,
    backend: "piano" | "synth-fallback",
    clock: ClockKind,
    clockNowSec: number,
    decodedZones?: readonly PitchZoneId[]
  ): PlaybackEffect[] {
    if (this.transport !== "starting" || generation !== this.playGeneration || !this.plan) {
      return [];
    }

    const effects: PlaybackEffect[] = [];
    if (backend !== this.backend) {
      effects.push({ type: "EmitBackendChange", mode: backend });
    }
    this.backend = backend;
    this.clock = clock;

    effects.push(...this.enterPlaying(this.cursor.pendingStartSec, clockNowSec));

    if (backend === "piano") {
      const alreadyDecoded = decodedZones ?? this.plan.requiredZoneIds(this.catalog);
      const remaining = this.catalog.remainingZones(alreadyDecoded);
      if (remaining.length > 0) {
        effects.push({ type: "IdlePrefetchZones", zones: remaining });
      }
    }

    return effects;
  }

  private enterPlaying(startSec: number, clockNowSec: number): PlaybackEffect[] {
    const plan = this.plan!;
    const startIndex = plan.findScheduleStartIndex(startSec);
    const resolved = plan.resolveFrameAt(startSec, 0);

    this.transport = "playing";
    this.cursor = this.cursor.anchorAt(startSec, clockNowSec, startIndex, resolved.eventIndex);

    const due = this.lookaheadPolicy.collectDueNotes(
      plan,
      this.cursor,
      clockNowSec,
      this.lookaheadWindowSec,
      this.catalog
    );
    this.cursor = this.cursor.advanceScheduleIndex(due.nextIndex);

    const effects: PlaybackEffect[] = [
      { type: "StartLookahead", intervalMs: this.lookaheadIntervalMs },
      { type: "StartPlayheadLoop" },
    ];
    for (const command of due.commands) {
      effects.push({ type: "ScheduleVoice", command });
    }
    effects.push({ type: "EmitPlayheadFrame", frame: resolved.frame });
    return effects;
  }

  private handleLookaheadTick(clockNowSec: number): PlaybackEffect[] {
    if (this.transport !== "playing" || !this.plan) {
      return [];
    }

    const due = this.lookaheadPolicy.collectDueNotes(
      this.plan,
      this.cursor,
      clockNowSec,
      this.lookaheadWindowSec,
      this.catalog
    );
    this.cursor = this.cursor.advanceScheduleIndex(due.nextIndex);

    return due.commands.map((command) => ({
      type: "ScheduleVoice",
      command,
    }));
  }

  private handlePlayheadTick(clockNowSec: number): PlaybackEffect[] {
    if (this.transport !== "playing" || !this.plan) {
      return [];
    }

    const songTime = this.cursor.songTimeAt(clockNowSec);
    if (songTime >= this.plan.totalDurationSec) {
      this.transport = "stopped";
      this.cursor = this.cursor.reset();
      this.playGeneration++;
      return [{ type: "StopLoops" }, { type: "EmitEnded" }];
    }

    const resolved = this.plan.resolveFrameAt(songTime, this.cursor.lastPlayheadIndex);
    this.cursor = this.cursor.advancePlayheadIndex(resolved.eventIndex);
    return [{ type: "EmitPlayheadFrame", frame: resolved.frame }];
  }

  private handlePause(clockNowSec?: number): PlaybackEffect[] {
    if (this.transport === "starting") {
      this.transport = "paused";
      this.cursor = this.cursor.freezeAt(this.cursor.pendingStartSec);
      this.playGeneration++;
      return [{ type: "StopLoops" }];
    }

    if (this.transport === "playing") {
      const now = clockNowSec ?? this.cursor.anchorClockSec;
      const frozen = this.plan ? this.plan.clampTime(this.cursor.songTimeAt(now)) : 0;
      this.transport = "paused";
      this.cursor = this.cursor.freezeAt(frozen);
      this.playGeneration++;
      return [
        { type: "StopLoops" },
        { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec },
      ];
    }

    return [];
  }

  private handleStop(): PlaybackEffect[] {
    if (this.transport === "stopped") {
      this.cursor = this.cursor.reset();
      return [];
    }

    const wasPlaying = this.transport === "playing";
    this.transport = "stopped";
    this.cursor = this.cursor.reset();
    this.playGeneration++;

    return wasPlaying
      ? [{ type: "StopLoops" }, { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec }]
      : [{ type: "StopLoops" }];
  }

  private handleDispose(): PlaybackEffect[] {
    this.transport = "disposed";
    this.plan = null;
    this.cursor = this.cursor.reset();
    this.playGeneration++;

    return [
      { type: "StopLoops" },
      { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec },
      { type: "ClearSubscribers" },
      { type: "DisposeSampleCache" },
      { type: "CloseAudioSession" },
    ];
  }
}
