import type {
  AudioBackendMode,
  PlaybackPlan,
  PlaybackPort,
  PlayheadFrame,
  TransportState,
} from "../contracts/playback";
import type { PlaybackConfig } from "./config";
import type { PlaybackEffect } from "./core/effects";
import { PlaybackDomainError } from "./core/errors";
import { DEFAULT_BACKEND_SELECTION_POLICY } from "./core/policies";
import { PlaybackSession } from "./core/session";
import type { AudioSessionPort } from "./ports/audioSession";
import type { ClockKind, ClockPort } from "./ports/clock";
import type { FrameSchedulerPort } from "./ports/frameScheduler";
import type { PitchZoneId, SampleDecodeResult, SampleLoaderPort } from "./ports/sampleLoader";
import type { VoiceRendererPort } from "./ports/voiceRenderer";

export interface WebAudioPlayerDeps {
  readonly config: PlaybackConfig;
  readonly audioSession: AudioSessionPort;
  readonly audioContextClock: ClockPort;
  readonly performanceClock: ClockPort;
  readonly sampleLoader: SampleLoaderPort;
  readonly pianoVoice: VoiceRendererPort;
  readonly synthVoice: VoiceRendererPort;
  readonly scheduler: FrameSchedulerPort;
}

/**
 * Thin effect-interpreter facade implementing the frozen PlaybackPort contract.
 * All state transitions and invariants live inside PlaybackSession.
 */
export class WebAudioPlayer implements PlaybackPort {
  private readonly config: PlaybackConfig;
  private readonly audioSession: AudioSessionPort;
  private readonly audioContextClock: ClockPort;
  private readonly performanceClock: ClockPort;
  private readonly sampleLoader: SampleLoaderPort;
  private readonly pianoVoice: VoiceRendererPort;
  private readonly synthVoice: VoiceRendererPort;
  private readonly scheduler: FrameSchedulerPort;
  private readonly session: PlaybackSession;

  private readonly playheadListeners = new Set<(frame: PlayheadFrame) => void>();
  private readonly endedListeners = new Set<() => void>();
  private readonly backendListeners = new Set<(mode: AudioBackendMode) => void>();

  private activeClockKind: ClockKind = "performance";
  private idlePrefetchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(deps: WebAudioPlayerDeps) {
    this.config = deps.config;
    this.audioSession = deps.audioSession;
    this.audioContextClock = deps.audioContextClock;
    this.performanceClock = deps.performanceClock;
    this.sampleLoader = deps.sampleLoader;
    this.pianoVoice = deps.pianoVoice;
    this.synthVoice = deps.synthVoice;
    this.scheduler = deps.scheduler;

    this.session = new PlaybackSession({
      forceSynth: deps.config.forceSynth,
      lookaheadIntervalMs: deps.config.lookaheadIntervalMs,
      lookaheadWindowSec: deps.config.lookaheadWindowSec,
      releaseFadeSec: deps.config.releaseFadeSec,
    });
  }

  unlock(): void {
    const res = this.session.dispatch({ type: "UnlockSync" });
    this.interpretEffects(res.effects);
  }

  loadPlan(plan: PlaybackPlan): void {
    try {
      const res = this.session.dispatch({ type: "LoadPlan", plan });
      this.interpretEffects(res.effects);
    } catch (err) {
      if (err instanceof PlaybackDomainError && err.code === "ErrInvalidPlaybackPlan") {
        this.logEvent("warn", "playback.plan_rejected", { message: err.message });
      }
      throw err;
    }
  }

  async play(fromSec?: number): Promise<void> {
    const clockNowSec = this.getActiveClock().nowSec();
    const res = this.session.dispatch({ type: "RequestPlay", fromSec, clockNowSec });

    let prepareEffect: Extract<PlaybackEffect, { type: "PrepareBackendAndClock" }> | null = null;
    for (const effect of res.effects) {
      if (effect.type === "PrepareBackendAndClock") {
        prepareEffect = effect;
      } else {
        this.interpretSingleEffect(effect);
      }
    }

    if (prepareEffect) {
      await this.prepareBackendAndClock(prepareEffect);
    }
  }

  pause(): number {
    const res = this.session.dispatch({
      type: "Pause",
      clockNowSec: this.getActiveClock().nowSec(),
    });
    this.interpretEffects(res.effects);
    return this.session.pausedSec;
  }

  stop(): void {
    const res = this.session.dispatch({ type: "Stop" });
    this.interpretEffects(res.effects);
  }

  getBackendMode(): AudioBackendMode {
    return this.session.backendMode;
  }

  getTransportState(): TransportState {
    return this.session.transportState;
  }

  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void {
    if (this.session.internalTransportState === "disposed") {
      return () => {};
    }
    this.playheadListeners.add(cb);
    return () => {
      this.playheadListeners.delete(cb);
    };
  }

  onEnded(cb: () => void): () => void {
    if (this.session.internalTransportState === "disposed") {
      return () => {};
    }
    this.endedListeners.add(cb);
    return () => {
      this.endedListeners.delete(cb);
    };
  }

  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void {
    if (this.session.internalTransportState === "disposed") {
      return () => {};
    }
    this.backendListeners.add(cb);
    return () => {
      this.backendListeners.delete(cb);
    };
  }

  dispose(): void {
    if (this.idlePrefetchTimer !== null) {
      clearTimeout(this.idlePrefetchTimer);
      this.idlePrefetchTimer = null;
    }
    const res = this.session.dispatch({ type: "Dispose" });
    this.interpretEffects(res.effects);
  }

  subscriberCount(): number {
    return (
      this.playheadListeners.size +
      this.endedListeners.size +
      this.backendListeners.size
    );
  }

  private async prepareBackendAndClock(
    effect: Extract<PlaybackEffect, { type: "PrepareBackendAndClock" }>
  ): Promise<void> {
    const unlockStatus = this.audioSession.unlockSync();
    const bypassFetch = DEFAULT_BACKEND_SELECTION_POLICY.shouldBypassSampleFetch(
      effect.forceSynth,
      unlockStatus
    );

    const decodePromise: Promise<SampleDecodeResult> = bypassFetch
      ? Promise.resolve({
          ok: false,
          reason: unlockStatus === "unavailable" ? "no-context" : "fetch-error",
          detail: "Bypassed sample decode",
        })
      : this.sampleLoader.ensureZonesDecoded(effect.requiredZones, this.config.decodeTimeoutMs);

    const clockProbePromise: Promise<boolean> =
      unlockStatus === "unavailable"
        ? Promise.resolve(false)
        : this.audioSession.probeClockAdvance(this.config.clockProbeMs);

    const [decodeResult, clockAdvances] = await Promise.all([decodePromise, clockProbePromise]);

    if (this.session.internalTransportState === "disposed") {
      return;
    }

    const backend = bypassFetch
      ? "synth-fallback"
      : DEFAULT_BACKEND_SELECTION_POLICY.resolveBackendAfterDecode(decodeResult);

    const clockKind = DEFAULT_BACKEND_SELECTION_POLICY.resolveClockAfterProbe(clockAdvances);
    this.activeClockKind = clockKind;

    if (backend === "synth-fallback") {
      this.logEvent("info", "playback.fallback_engaged", {
        forceSynth: effect.forceSynth,
        reason: decodeResult.ok ? "bypass" : decodeResult.reason,
      });
    } else {
      this.logEvent("info", "playback.cold_boot", {
        zones: effect.requiredZones.length,
        elapsedMs: decodeResult.ok ? decodeResult.elapsedMs : 0,
      });
    }
    this.logEvent("info", "playback.clock_selected", { clock: clockKind });

    const clockNowSec = this.getActiveClock().nowSec();
    const readyRes = this.session.dispatch({
      type: "BackendAndClockReady",
      generation: effect.generation,
      backend,
      clock: clockKind,
      clockNowSec,
      decodedZones: backend === "piano" ? effect.requiredZones : [],
    });
    this.interpretEffects(readyRes.effects);
  }

  private interpretEffects(effects: readonly PlaybackEffect[]): void {
    for (const effect of effects) {
      this.interpretSingleEffect(effect);
    }
  }

  private interpretSingleEffect(effect: PlaybackEffect): void {
    switch (effect.type) {
      case "UnlockAudioContextSync":
        this.audioSession.unlockSync();
        break;

      case "PrepareBackendAndClock":
        void this.prepareBackendAndClock(effect);
        break;

      case "StartLookahead":
        this.scheduler.startLookahead(effect.intervalMs, () => {
          if (this.session.internalTransportState !== "playing") return;
          const res = this.session.dispatch({
            type: "LookaheadTick",
            clockNowSec: this.getActiveClock().nowSec(),
          });
          this.interpretEffects(res.effects);
        });
        break;

      case "StartPlayheadLoop":
        this.scheduler.startPlayheadLoop(() => {
          if (this.session.internalTransportState !== "playing") return;
          const res = this.session.dispatch({
            type: "PlayheadTick",
            clockNowSec: this.getActiveClock().nowSec(),
          });
          this.interpretEffects(res.effects);
        });
        break;

      case "StopLoops":
        this.scheduler.stopLookahead();
        this.scheduler.stopPlayheadLoop();
        break;

      case "ScheduleVoice":
        this.getActiveVoice().scheduleNote(effect.command);
        break;

      case "SilenceVoices":
        this.pianoVoice.stopAll(effect.fadeOutSec);
        this.synthVoice.stopAll(effect.fadeOutSec);
        break;

      case "EmitPlayheadFrame":
        for (const cb of Array.from(this.playheadListeners)) {
          cb(effect.frame);
        }
        break;

      case "EmitEnded":
        for (const cb of Array.from(this.endedListeners)) {
          cb();
        }
        break;

      case "EmitBackendChange":
        for (const cb of Array.from(this.backendListeners)) {
          cb(effect.mode);
        }
        break;

      case "IdlePrefetchZones":
        this.scheduleIdlePrefetch(effect.zones);
        break;

      case "ClearSubscribers":
        this.playheadListeners.clear();
        this.endedListeners.clear();
        this.backendListeners.clear();
        break;

      case "DisposeSampleCache":
        this.sampleLoader.dispose();
        break;

      case "CloseAudioSession":
        void this.audioSession.close();
        break;
    }
  }

  private scheduleIdlePrefetch(zones: readonly PitchZoneId[]): void {
    if (this.idlePrefetchTimer !== null || zones.length === 0) return;
    this.idlePrefetchTimer = setTimeout(() => {
      this.idlePrefetchTimer = null;
      if (this.session.internalTransportState === "disposed") return;
      void this.sampleLoader.ensureZonesDecoded(zones, 2000).catch(() => {});
    }, 0);
  }

  private getActiveClock(): ClockPort {
    return this.activeClockKind === "audio-context"
      ? this.audioContextClock
      : this.performanceClock;
  }

  private getActiveVoice(): VoiceRendererPort {
    return this.session.backendMode === "piano" ? this.pianoVoice : this.synthVoice;
  }

  private logEvent(
    level: "info" | "warn" | "error",
    event: string,
    fields?: Readonly<Record<string, string | number | boolean>>
  ): void {
    if (this.config.logger?.isEnabled()) {
      this.config.logger.log({ level, event, fields });
    }
  }
}
