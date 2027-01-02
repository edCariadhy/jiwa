import type {
  AudioBackendMode,
  LoopBracket,
  MixState,
  PartTimbrePlan,
  PlaybackPlan,
  PlaybackPort,
  PlayheadFrame,
  StagePosition,
  TempoTrainerConfig,
  TimedEvent,
  TransportState,
} from "../contracts/playback";
import type { PartRole } from "../contracts/score";
import { LazySoundEngineRegistry } from "./adapters/soundEngineRegistry";
import type { PlaybackConfig } from "./config";
import type { PlaybackEffect } from "./core/effects";
import { PlaybackDomainError } from "./core/errors";
import { DEFAULT_BACKEND_SELECTION_POLICY } from "./core/policies";
import { PlaybackSession } from "./core/session";
import {
  StudioExpressionProfile,
  type StudioQualityEffect,
  StudioQualityMachine,
} from "./core/studioExpression";
import type {
  AudioSessionPort,
  AudioSpectrumFrame,
  AudioSpectrumTapPort,
  AuditionVoicePort,
  ClearLocalSoundFontResult,
  ClockKind,
  ClockPort,
  FrameSchedulerPort,
  HallReverbBusPort,
  LoadLocalSoundFontOptions,
  LoadLocalSoundFontResult,
  LocalSoundFontMetadata,
  LocalSoundFontStorePort,
  PartMixBusPort,
  PianoZoneId,
  PlaybackQualityMode,
  PlaybackQualityPort,
  SampleDecodeResult,
  SampleLoaderPort,
  ScheduledNoteCommand,
  SoundEngineActivationResult,
  SoundEngineControlPort,
  SoundEngineId,
  SoundEngineRegistry,
  SoundEngineStatus,
  StudioSampleLoaderPort,
  TimbreFormantBusPort,
  VocalZoneId,
  VoiceRendererPort,
} from "./ports";

function isExternalSoundEngine(id: SoundEngineId): boolean {
  return id === "cc0-acoustic" || id === "soundfont";
}

export interface WebAudioPlayerDeps {
  readonly config: PlaybackConfig;
  readonly audioSession: AudioSessionPort;
  readonly audioContextClock: ClockPort;
  readonly performanceClock: ClockPort;
  readonly sampleLoader: SampleLoaderPort;
  readonly studioSampleLoader?: StudioSampleLoaderPort;
  readonly soundEngineRegistry?: SoundEngineRegistry;
  readonly loadLocalSoundFontStore?: () => Promise<LocalSoundFontStorePort>;
  readonly mixBus: PartMixBusPort &
    Partial<TimbreFormantBusPort> &
    Partial<HallReverbBusPort> &
    Partial<AudioSpectrumTapPort>;
  readonly studioVoice?: VoiceRendererPort;
  readonly hybridVoice: VoiceRendererPort;
  readonly synthVoice: VoiceRendererPort;
  readonly auditionVoice: AuditionVoicePort;
  readonly scheduler: FrameSchedulerPort;
}

/**
 * Thin effect-interpreter facade implementing PlaybackPort, PlaybackQualityPort,
 * and SoundEngineControlPort. All state transitions live in pure core reducers.
 */
export class WebAudioPlayer
  implements PlaybackPort, PlaybackQualityPort, SoundEngineControlPort
{
  private readonly config: PlaybackConfig;
  private readonly audioSession: AudioSessionPort;
  private readonly audioContextClock: ClockPort;
  private readonly performanceClock: ClockPort;
  private readonly sampleLoader: SampleLoaderPort;
  private readonly studioSampleLoader?: StudioSampleLoaderPort;
  private readonly loadLocalSoundFontStore?: () => Promise<LocalSoundFontStorePort>;
  private readonly mixBus: PartMixBusPort &
    Partial<TimbreFormantBusPort> &
    Partial<HallReverbBusPort> &
    Partial<AudioSpectrumTapPort>;
  private readonly studioVoice?: VoiceRendererPort;
  private readonly hybridVoice: VoiceRendererPort;
  private readonly synthVoice: VoiceRendererPort;
  private readonly auditionVoice: AuditionVoicePort;
  private readonly scheduler: FrameSchedulerPort;
  private readonly session: PlaybackSession;
  private readonly qualityMachine: StudioQualityMachine;
  private readonly soundEngineRegistry: SoundEngineRegistry;
  private readonly unsubRegistryStatus: () => void;

  private readonly playheadListeners = new Set<(frame: PlayheadFrame) => void>();
  private readonly rateChangeListeners = new Set<(rateBps: number) => void>();
  private readonly endedListeners = new Set<() => void>();
  private readonly backendListeners = new Set<(mode: AudioBackendMode) => void>();
  private readonly qualityModeListeners = new Set<(mode: PlaybackQualityMode) => void>();
  private readonly soundEngineStatusListeners = new Set<(status: SoundEngineStatus) => void>();

  private activeClockKind: ClockKind = "performance";
  private stalledAudioTimeSec: number | null = null;
  private lastLoadedPlan: PlaybackPlan | null = null;
  private idlePrefetchTimer: ReturnType<typeof setTimeout> | null = null;
  private localSoundFontMeta: LocalSoundFontMetadata | null = null;
  private defaultLocalStorePromise: Promise<LocalSoundFontStorePort> | null = null;

  constructor(deps: WebAudioPlayerDeps) {
    this.config = deps.config;
    this.audioSession = deps.audioSession;
    this.audioContextClock = deps.audioContextClock;
    this.performanceClock = deps.performanceClock;
    this.sampleLoader = deps.sampleLoader;
    this.studioSampleLoader = deps.studioSampleLoader;
    this.loadLocalSoundFontStore = deps.loadLocalSoundFontStore;
    this.mixBus = deps.mixBus;
    this.studioVoice = deps.studioVoice;
    this.hybridVoice = deps.hybridVoice;
    this.synthVoice = deps.synthVoice;
    this.auditionVoice = deps.auditionVoice;
    this.scheduler = deps.scheduler;

    this.session = new PlaybackSession({
      forceSynth: deps.config.forceSynth,
      lookaheadIntervalMs: deps.config.lookaheadIntervalMs,
      lookaheadWindowSec: deps.config.lookaheadWindowSec,
      minSwapLeadSec: deps.config.minSwapLeadSec,
      releaseFadeSec: deps.config.releaseFadeSec,
    });
    this.qualityMachine = new StudioQualityMachine(
      deps.config.qualityMode,
      deps.config.forceSynth,
      deps.config.reverbWetGain
    );
    this.soundEngineRegistry =
      deps.soundEngineRegistry ??
      new LazySoundEngineRegistry({
        forceSynth: deps.config.forceSynth,
        initialEngineId: deps.config.qualityMode,
        releaseFadeSec: deps.config.releaseFadeSec,
        studioVoice: deps.studioVoice,
      });
    this.unsubRegistryStatus = this.soundEngineRegistry.onStatusChange((status) => {
      this.emitSoundEngineStatus(status);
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
      this.lastLoadedPlan = plan;
      this.interpretQualityEffects(this.qualityMachine.dispatch({ type: "PlanChanged", hasPlan: true }));
      this.maybeActivateLazyStudioEngine();
    } catch (err) {
      if (err instanceof PlaybackDomainError && err.code === "ErrInvalidPlaybackPlan") {
        this.logEvent("warn", "playback.plan_rejected", { message: err.message });
      }
      throw err;
    }
  }

  hotSwapPlan(plan: PlaybackPlan): void {
    try {
      const res = this.session.dispatch({
        type: "HotSwapPlan",
        plan,
        clockNowSec: this.getActiveClock().nowSec(),
      });
      this.interpretEffects(res.effects);
      this.lastLoadedPlan = plan;
      this.interpretQualityEffects(this.qualityMachine.dispatch({ type: "PlanChanged", hasPlan: true }));
      this.maybeActivateLazyStudioEngine();
      this.logEvent("info", "playback.hot_swap_committed", {
        revision: plan.scoreRevision,
      });
    } catch (err) {
      if (err instanceof PlaybackDomainError && err.code === "ErrInvalidPlaybackPlan") {
        this.logEvent("warn", "playback.plan_rejected", { message: err.message });
      }
      throw err;
    }
  }

  async play(fromSec?: number): Promise<void> {
    if (this.isWarmPlayable()) {
      this.audioSession.unlockSync();
      this.maybePromoteAudioContextClock(fromSec);
    }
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
    } else {
      this.interpretQualityEffects(
        this.qualityMachine.dispatch({ type: "PlayRequested", hasPlan: this.lastLoadedPlan !== null })
      );
      this.maybeActivateLazyStudioEngine();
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

  setMixState(mix: MixState): void {
    const res = this.session.dispatch({ type: "SetMixState", mix });
    this.interpretEffects(res.effects);
  }

  setStagePosition(partId: string, pos: StagePosition): void {
    const res = this.session.dispatch({ type: "SetStagePosition", partId, position: pos });
    this.interpretEffects(res.effects);
  }

  setLoopBracket(loop: LoopBracket | null): void {
    const res = this.session.dispatch({ type: "SetLoopBracket", loop });
    this.interpretEffects(res.effects);
  }

  setTempoTrainer(config: TempoTrainerConfig): void {
    const res = this.session.dispatch({
      type: "SetTempoTrainer",
      config,
      clockNowSec: this.getActiveClock().nowSec(),
    });
    this.interpretEffects(res.effects);
  }

  auditionChord(pitches: readonly number[], partRole?: PartRole, timbre?: PartTimbrePlan): void {
    const res = this.session.dispatch({ type: "AuditionChord", pitches, partRole, timbre });
    this.interpretEffects(res.effects);
  }

  getBackendMode(): AudioBackendMode {
    return this.session.backendMode;
  }

  getTransportState(): TransportState {
    return this.session.transportState;
  }

  sampleAudioFrame(freqOut?: Uint8Array, waveOut?: Uint8Array): AudioSpectrumFrame | null {
    if (this.session.internalTransportState === "disposed") return null;
    return this.mixBus.sampleSpectrum?.(freqOut, waveOut) ?? null;
  }

  getQualityMode(): PlaybackQualityMode {
    return this.qualityMachine.mode();
  }

  setQualityMode(mode: PlaybackQualityMode): void {
    const effects = this.applyQualityModeInternal(mode);
    if (effects.length > 0) {
      this.logEvent("info", "playback.quality_mode_changed", { mode: this.qualityMachine.mode() });
    }
    const target = this.qualityMachine.mode();
    const status = this.soundEngineRegistry.getStatus();
    if (
      status.activeEngineId !== target ||
      status.requestedEngineId !== target ||
      status.phase === "loading"
    ) {
      if (isExternalSoundEngine(status.activeEngineId)) {
        this.getDistinctPluginVoice()?.stopAll(this.config.releaseFadeSec);
      }
      void this.soundEngineRegistry.activate(target, this.getEffectivePlanEvents()).catch(() => {});
    }
  }

  getSoundEngine(): SoundEngineId {
    return this.soundEngineRegistry.getStatus().activeEngineId;
  }

  getSoundEngineStatus(): SoundEngineStatus {
    return this.soundEngineRegistry.getStatus();
  }

  async setSoundEngine(id: SoundEngineId): Promise<SoundEngineActivationResult> {
    if (this.session.internalTransportState === "disposed") {
      const status = this.soundEngineRegistry.getStatus();
      return {
        ok: false,
        activeEngineId: status.activeEngineId,
        reason: "disposed",
        detail: "Playback player disposed",
        status,
      };
    }
    const prevActive = this.soundEngineRegistry.getStatus().activeEngineId;
    const res = await this.soundEngineRegistry.activate(id, this.getEffectivePlanEvents());
    if (this.isPlayerDisposed()) return res;
    if (!res.ok && res.reason === "cancelled") return res;

    const targetQuality: PlaybackQualityMode =
      res.activeEngineId === "studio-samples" ? "studio-samples" : "fast-offline";
    this.applyQualityModeInternal(targetQuality);

    if (
      prevActive !== res.activeEngineId &&
      (isExternalSoundEngine(prevActive) || isExternalSoundEngine(res.activeEngineId))
    ) {
      const fade = this.config.releaseFadeSec;
      this.studioVoice?.stopAll(fade);
      this.hybridVoice.stopAll(fade);
      this.synthVoice.stopAll(fade);
    }

    if (res.ok) {
      this.logEvent("info", "playback.sound_engine_changed", { engineId: res.activeEngineId });
    } else {
      this.logEvent("warn", "playback.sound_engine_fallback", {
        requested: id,
        active: res.activeEngineId,
        reason: res.reason,
      });
    }
    return res;
  }

  onSoundEngineStatus(cb: (status: SoundEngineStatus) => void): () => void {
    if (this.session.internalTransportState === "disposed") return () => {};
    this.soundEngineStatusListeners.add(cb);
    return () => {
      this.soundEngineStatusListeners.delete(cb);
    };
  }

  getLocalSoundFont(): LocalSoundFontMetadata | null {
    return this.isPlayerDisposed() ? null : this.localSoundFontMeta;
  }

  syncLocalSoundFontMetadata(meta: LocalSoundFontMetadata | null): void {
    if (!this.isPlayerDisposed()) this.localSoundFontMeta = meta;
  }

  async loadLocalSoundFont(
    buffer: ArrayBuffer,
    name: string,
    options?: LoadLocalSoundFontOptions
  ): Promise<LoadLocalSoundFontResult> {
    if (this.isPlayerDisposed()) {
      return { ok: false, reason: "disposed", detail: "Playback player disposed" };
    }
    if (this.config.forceSynth) {
      return { ok: false, reason: "force-synth-locked", detail: "Locked to offline synth by configuration" };
    }
    let store: LocalSoundFontStorePort;
    try {
      store = await this.getLocalStore();
    } catch (err) {
      return { ok: false, reason: "storage-error", detail: err instanceof Error ? err.message : "Failed to load local store" };
    }
    if (this.isPlayerDisposed()) {
      return { ok: false, reason: "disposed", detail: "Playback player disposed" };
    }
    const saved = await store.save(buffer, name);
    if (!saved.ok) return saved;
    if (this.isPlayerDisposed()) {
      return { ok: false, reason: "disposed", detail: "Playback player disposed" };
    }
    this.localSoundFontMeta = saved.metadata;
    const status = this.soundEngineRegistry.getStatus();
    const isSoundfontTarget =
      status.activeEngineId === "soundfont" ||
      (status.phase === "loading" && status.requestedEngineId === "soundfont");
    if (isSoundfontTarget) {
      const activation = await this.soundEngineRegistry.activate(
        "soundfont",
        this.getEffectivePlanEvents(),
        { forceReload: true }
      );
      if (!this.isPlayerDisposed() && activation.activeEngineId !== "studio-samples") {
        this.applyQualityModeInternal("fast-offline");
      }
      return { ok: true, metadata: saved.metadata, activation };
    }
    if (options?.activate === false) {
      return { ok: true, metadata: saved.metadata };
    }
    const activation = await this.setSoundEngine("soundfont");
    return { ok: true, metadata: saved.metadata, activation };
  }

  async clearLocalSoundFont(): Promise<ClearLocalSoundFontResult> {
    if (this.isPlayerDisposed()) {
      return { ok: false, reason: "disposed", detail: "Playback player disposed" };
    }
    let store: LocalSoundFontStorePort;
    try {
      store = await this.getLocalStore();
    } catch (err) {
      return { ok: false, reason: "storage-error", detail: err instanceof Error ? err.message : "Failed to load local store" };
    }
    if (this.isPlayerDisposed()) {
      return { ok: false, reason: "disposed", detail: "Playback player disposed" };
    }
    const cleared = await store.clear();
    if (!cleared.ok) return cleared;
    this.localSoundFontMeta = null;
    if (this.config.forceSynth) {
      return { ok: true, cleared: cleared.cleared };
    }
    const status = this.soundEngineRegistry.getStatus();
    const isSoundfontTarget =
      status.activeEngineId === "soundfont" ||
      (status.phase === "loading" && status.requestedEngineId === "soundfont");
    if (isSoundfontTarget) {
      const activation = await this.soundEngineRegistry.activate(
        "soundfont",
        this.getEffectivePlanEvents(),
        { forceReload: true }
      );
      if (!this.isPlayerDisposed() && activation.activeEngineId !== "studio-samples") {
        this.applyQualityModeInternal("fast-offline");
      }
      return { ok: true, cleared: cleared.cleared, activation };
    }
    return { ok: true, cleared: cleared.cleared };
  }

  onQualityModeChange(cb: (mode: PlaybackQualityMode) => void): () => void {
    if (this.session.internalTransportState === "disposed" || this.qualityMachine.isDisposed()) {
      return () => {};
    }
    this.qualityModeListeners.add(cb);
    return () => {
      this.qualityModeListeners.delete(cb);
    };
  }

  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void {
    if (this.session.internalTransportState === "disposed") return () => {};
    this.playheadListeners.add(cb);
    return () => {
      this.playheadListeners.delete(cb);
    };
  }

  onRateChange(cb: (rateBps: number) => void): () => void {
    if (this.session.internalTransportState === "disposed") return () => {};
    this.rateChangeListeners.add(cb);
    return () => {
      this.rateChangeListeners.delete(cb);
    };
  }

  onEnded(cb: () => void): () => void {
    if (this.session.internalTransportState === "disposed") return () => {};
    this.endedListeners.add(cb);
    return () => {
      this.endedListeners.delete(cb);
    };
  }

  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void {
    if (this.session.internalTransportState === "disposed") return () => {};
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
    this.lastLoadedPlan = null;
    this.stalledAudioTimeSec = null;
    this.localSoundFontMeta = null;
    this.defaultLocalStorePromise = null;
    this.unsubRegistryStatus();
    this.soundEngineStatusListeners.clear();
    this.soundEngineRegistry.dispose();
    this.interpretQualityEffects(this.qualityMachine.dispatch({ type: "Dispose" }));
    const res = this.session.dispatch({ type: "Dispose" });
    this.interpretEffects(res.effects);
  }

  subscriberCount(): number {
    return (
      this.playheadListeners.size +
      this.rateChangeListeners.size +
      this.endedListeners.size +
      this.backendListeners.size +
      this.qualityModeListeners.size +
      this.soundEngineStatusListeners.size
    );
  }

  private async prepareBackendAndClock(
    effect: Extract<PlaybackEffect, { type: "PrepareBackendAndClock" }>
  ): Promise<void> {
    const unlockStatus = this.audioSession.unlockSync();
    // Fire studio prefetch without awaiting so play() resolves with zero network blocking.
    this.interpretQualityEffects(
      this.qualityMachine.dispatch({ type: "PlayRequested", hasPlan: this.lastLoadedPlan !== null })
    );
    this.maybeActivateLazyStudioEngine();
    const bypassFetch = DEFAULT_BACKEND_SELECTION_POLICY.shouldBypassSampleFetch(
      effect.forceSynth,
      unlockStatus
    );

    const skippedRes: SampleDecodeResult = {
      ok: false,
      reason: unlockStatus === "unavailable" ? "no-context" : "fetch-error",
      detail: "Bypassed sample decode",
    };

    const pianoPromise: Promise<SampleDecodeResult> = bypassFetch
      ? Promise.resolve(skippedRes)
      : this.sampleLoader.ensurePianoZonesDecoded(effect.pianoZones, this.config.decodeTimeoutMs);

    const vocalPromise: Promise<SampleDecodeResult> = bypassFetch
      ? Promise.resolve(skippedRes)
      : this.sampleLoader.ensureVocalZonesDecoded(effect.vocalZones, this.config.decodeTimeoutMs);

    const clockProbePromise: Promise<boolean> =
      unlockStatus === "unavailable"
        ? Promise.resolve(false)
        : this.audioSession.probeClockAdvance(this.config.clockProbeMs);

    const [pianoRes, vocalRes, clockAdvances] = await Promise.all([
      pianoPromise,
      vocalPromise,
      clockProbePromise,
    ]);

    if (this.session.internalTransportState === "disposed") {
      return;
    }

    const backend = bypassFetch
      ? "synth-fallback"
      : DEFAULT_BACKEND_SELECTION_POLICY.resolveBackendAfterDecode(pianoRes, vocalRes);

    const clockKind = DEFAULT_BACKEND_SELECTION_POLICY.resolveClockAfterProbe(clockAdvances);
    this.activeClockKind = clockKind;
    this.stalledAudioTimeSec =
      clockKind === "performance" ? this.audioSession.getCurrentTimeSec() : null;

    if (backend === "synth-fallback") {
      this.logEvent("info", "playback.fallback_engaged", {
        forceSynth: effect.forceSynth,
        pianoOk: pianoRes.ok,
        vocalOk: vocalRes.ok,
      });
    } else {
      this.logEvent("info", "playback.cold_boot", {
        pianoZones: effect.pianoZones.length,
        vocalZones: effect.vocalZones.length,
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
      decodedPianoZones: backend === "hybrid-samples" ? effect.pianoZones : [],
      decodedVocalZones: backend === "hybrid-samples" ? effect.vocalZones : [],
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
      case "PrefetchMissingZones":
        this.prefetchZones(effect.pianoZones, effect.vocalZones);
        break;
      case "EnsurePartBuses":
        for (const p of effect.profiles) {
          this.mixBus.ensurePartBus(p.partId, p.role);
        }
        break;
      case "ApplyMix":
        this.mixBus.applyMixTargets(effect.targets, effect.rampSec);
        break;
      case "ApplyStageAll":
        for (const pos of effect.positions) {
          this.mixBus.applyStageParams(pos.partId, pos.params, effect.rampSec);
        }
        break;
      case "ApplyStagePosition":
        this.mixBus.applyStageParams(effect.partId, effect.params, effect.rampSec);
        break;
      case "ApplyTimbreFormants":
        for (const u of effect.updates) {
          this.mixBus.applyTimbreFormants?.(u.partId, u.timbre, effect.rampSec);
        }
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
      case "ScheduleVoice": {
        const cmd =
          this.activeClockKind === "performance"
            ? { ...effect.command, audioStartSec: this.toAudioTimeSec(effect.command.audioStartSec) }
            : effect.command;
        this.selectVoiceForCommand(cmd).scheduleNote(cmd);
        break;
      }
      case "CancelVoicesFrom": {
        const cancelFromSec = this.toAudioTimeSec(effect.audioStartSec);
        this.getDistinctPluginVoice()?.cancelVoicesFrom(cancelFromSec);
        this.studioVoice?.cancelVoicesFrom(cancelFromSec);
        this.hybridVoice.cancelVoicesFrom(cancelFromSec);
        this.synthVoice.cancelVoicesFrom(cancelFromSec);
        break;
      }
      case "FadeOutVoice": {
        const atAudioSec = this.toAudioTimeSec(effect.atAudioSec);
        this.getDistinctPluginVoice()?.fadeOutVoice(effect.voiceId, atAudioSec, effect.fadeSec);
        this.studioVoice?.fadeOutVoice(effect.voiceId, atAudioSec, effect.fadeSec);
        this.hybridVoice.fadeOutVoice(effect.voiceId, atAudioSec, effect.fadeSec);
        this.synthVoice.fadeOutVoice(effect.voiceId, atAudioSec, effect.fadeSec);
        break;
      }
      case "SilenceVoices":
        this.getDistinctPluginVoice()?.stopAll(effect.fadeOutSec);
        this.studioVoice?.stopAll(effect.fadeOutSec);
        this.hybridVoice.stopAll(effect.fadeOutSec);
        this.synthVoice.stopAll(effect.fadeOutSec);
        break;
      case "PlayAuditionChord":
        this.audioSession.unlockSync();
        this.auditionVoice.playChord(effect.commands);
        break;
      case "StopAudition":
        this.auditionVoice.stopAll(effect.fadeOutSec);
        break;
      case "EmitPlayheadFrame":
        for (const cb of Array.from(this.playheadListeners)) cb(effect.frame);
        break;
      case "EmitRateChange":
        for (const cb of Array.from(this.rateChangeListeners)) cb(effect.rateBps);
        break;
      case "EmitEnded":
        for (const cb of Array.from(this.endedListeners)) cb();
        break;
      case "EmitBackendChange":
        for (const cb of Array.from(this.backendListeners)) cb(effect.mode);
        break;
      case "IdlePrefetchZones":
        this.scheduleIdlePrefetch(effect.pianoZones, effect.vocalZones);
        break;
      case "ClearSubscribers":
        this.playheadListeners.clear();
        this.rateChangeListeners.clear();
        this.endedListeners.clear();
        this.backendListeners.clear();
        this.qualityModeListeners.clear();
        this.soundEngineStatusListeners.clear();
        break;
      case "DisposePartBuses":
        this.mixBus.dispose();
        break;
      case "DisposeSampleCache":
        this.sampleLoader.dispose();
        break;
      case "CloseAudioSession":
        void this.audioSession.close();
        break;
    }
  }

  private prefetchZones(
    pianoZones: readonly PianoZoneId[],
    vocalZones: readonly VocalZoneId[]
  ): void {
    if (pianoZones.length > 0) {
      void this.sampleLoader.ensurePianoZonesDecoded(pianoZones, 2000).catch(() => {});
    }
    if (vocalZones.length > 0) {
      void this.sampleLoader.ensureVocalZonesDecoded(vocalZones, 2000).catch(() => {});
    }
  }

  private scheduleIdlePrefetch(
    pianoZones: readonly PianoZoneId[],
    vocalZones: readonly VocalZoneId[]
  ): void {
    if (this.idlePrefetchTimer !== null || (pianoZones.length === 0 && vocalZones.length === 0)) {
      return;
    }
    this.idlePrefetchTimer = setTimeout(() => {
      this.idlePrefetchTimer = null;
      if (this.session.internalTransportState === "disposed") return;
      this.prefetchZones(pianoZones, vocalZones);
    }, 0);
  }

  private getActiveClock(): ClockPort {
    return this.activeClockKind === "audio-context"
      ? this.audioContextClock
      : this.performanceClock;
  }

  private isWarmPlayable(): boolean {
    return (
      this.session.internalTransportState !== "disposed" &&
      this.session.backendMode !== "idle" &&
      this.session.clockKind !== "unprobed"
    );
  }

  private maybePromoteAudioContextClock(fromSec?: number): void {
    if (this.activeClockKind !== "performance" || this.stalledAudioTimeSec === null) {
      return;
    }
    const state = this.session.internalTransportState;
    const canAnchorFreshCursor =
      state !== "starting" && (state !== "playing" || fromSec !== undefined);
    if (!canAnchorFreshCursor) {
      return;
    }
    if (this.audioSession.getCurrentTimeSec() <= this.stalledAudioTimeSec + 0.005) {
      return;
    }
    this.activeClockKind = "audio-context";
    this.stalledAudioTimeSec = null;
    this.logEvent("info", "playback.clock_selected", { clock: "audio-context" });
  }

  private toAudioTimeSec(clockSec: number): number {
    if (this.activeClockKind !== "performance") {
      return clockSec;
    }
    const audioNow = this.audioSession.getCurrentTimeSec();
    return Math.max(audioNow, audioNow + (clockSec - this.performanceClock.nowSec()));
  }

  private getActiveVoice(): VoiceRendererPort {
    return this.session.backendMode === "hybrid-samples" ? this.hybridVoice : this.synthVoice;
  }

  private selectVoiceForCommand(cmd: ScheduledNoteCommand): VoiceRendererPort {
    if (!this.config.forceSynth) {
      const activeId = this.soundEngineRegistry.getStatus().activeEngineId;
      const pluginVoice = this.soundEngineRegistry.getActiveVoiceRenderer();
      if (isExternalSoundEngine(activeId) && pluginVoice) return pluginVoice;
      if (this.qualityMachine.isStudioActive()) {
        const studio = this.studioVoice ?? (activeId === "studio-samples" ? pluginVoice : null);
        if (studio) {
          if (this.session.backendMode === "hybrid-samples") return studio;
          const effectiveInstrument = cmd.timbre?.instrument ?? cmd.instrument;
          if (this.studioSampleLoader?.resolveZoneAsset(effectiveInstrument, cmd.midiPitch)) {
            return studio;
          }
        }
      }
    }
    return this.getActiveVoice();
  }

  private isPlayerDisposed(): boolean {
    return this.session.internalTransportState === "disposed";
  }

  private getLocalStore(): Promise<LocalSoundFontStorePort> {
    if (this.loadLocalSoundFontStore) return this.loadLocalSoundFontStore();
    if (!this.defaultLocalStorePromise) {
      const p = import("./adapters/soundfontLocalStore").then((m) => new m.SoundfontLocalStore());
      p.catch(() => {
        if (this.defaultLocalStorePromise === p) this.defaultLocalStorePromise = null;
      });
      this.defaultLocalStorePromise = p;
    }
    return this.defaultLocalStorePromise;
  }

  private getDistinctPluginVoice(): VoiceRendererPort | null {
    const pluginVoice = this.soundEngineRegistry.getActiveVoiceRenderer();
    if (
      !pluginVoice ||
      pluginVoice === this.studioVoice ||
      pluginVoice === this.hybridVoice ||
      pluginVoice === this.synthVoice
    ) {
      return null;
    }
    return pluginVoice;
  }

  private applyQualityModeInternal(mode: PlaybackQualityMode): readonly StudioQualityEffect[] {
    const effects = this.qualityMachine.dispatch({
      type: "SetQualityMode",
      mode,
      hasPlan: this.lastLoadedPlan !== null,
    });
    this.interpretQualityEffects(effects);
    return effects;
  }

  private maybeActivateLazyStudioEngine(): void {
    if (this.config.forceSynth || !this.qualityMachine.isStudioActive() || this.studioVoice) return;
    const status = this.soundEngineRegistry.getStatus();
    if (status.phase === "idle" && status.activeEngineId === "studio-samples") {
      void this.soundEngineRegistry
        .activate("studio-samples", this.getEffectivePlanEvents())
        .catch(() => {});
    }
  }

  private emitSoundEngineStatus(status: SoundEngineStatus): void {
    for (const cb of Array.from(this.soundEngineStatusListeners)) {
      try {
        cb(status);
      } catch {
        // Isolate throwing status listeners.
      }
    }
  }

  private interpretQualityEffects(effects: readonly StudioQualityEffect[]): void {
    for (const effect of effects) {
      switch (effect.type) {
        case "NotifyQualityMode":
          for (const cb of Array.from(this.qualityModeListeners)) cb(effect.mode);
          break;
        case "SetReverbWetGain":
          this.mixBus.setReverbWetGain?.(effect.wetGain, effect.rampSec);
          break;
        case "SyncPartReverbSends":
          this.syncPartReverbSends(effect.rampSec);
          break;
        case "PrefetchStudioBank":
          this.triggerStudioPrefetch(effect.generation);
          break;
        case "ApplyDecodedImpulseResponse":
          this.mixBus.setReverbImpulseResponse?.(
            this.studioSampleLoader?.getImpulseResponse() ?? null
          );
          break;
        case "ClearQualityListeners":
          this.qualityModeListeners.clear();
          break;
        case "DisposeStudioLoader":
          this.studioSampleLoader?.dispose();
          break;
      }
    }
  }

  private triggerStudioPrefetch(generation: number): void {
    if (!this.studioSampleLoader) return;
    const events = this.getEffectivePlanEvents();
    void this.studioSampleLoader
      .prefetchForEvents(events, this.config.studioDecodeTimeoutMs)
      .then((result) => {
        if (!result.ok) {
          this.logEvent("warn", "playback.studio_prefetch_degraded", {
            reason: result.reason,
            generation,
          });
        }
        const hasIr = this.studioSampleLoader?.getImpulseResponse() !== null;
        this.interpretQualityEffects(
          this.qualityMachine.dispatch({
            type: "PrefetchCompleted",
            generation,
            hasImpulseResponse: hasIr,
          })
        );
      })
      .catch(() => {});
  }

  private getEffectivePlanEvents(): readonly TimedEvent[] {
    const plan = this.lastLoadedPlan;
    if (!plan) return [];
    const timbres = plan.partTimbres;
    if (!timbres || timbres.length === 0) return plan.events;
    const timbreByPart = new Map(timbres.map((t) => [t.partId, t.instrument]));
    return plan.events.map((ev) => {
      const override = timbreByPart.get(ev.partId);
      return override && override !== ev.instrument ? { ...ev, instrument: override } : ev;
    });
  }

  private syncPartReverbSends(rampSec: number): void {
    const plan = this.lastLoadedPlan;
    if (!plan || !this.mixBus.setPartReverbSend) return;
    const timbreByPart = new Map((plan.partTimbres ?? []).map((t) => [t.partId, t.instrument]));
    const seen = new Set<string>();
    for (const ev of plan.events) {
      if (seen.has(ev.partId)) continue;
      seen.add(ev.partId);
      const effectiveInstrument = timbreByPart.get(ev.partId) ?? ev.instrument;
      const sendGain = StudioExpressionProfile.forInstrument(effectiveInstrument).reverbSendGain;
      this.mixBus.setPartReverbSend(ev.partId, sendGain, rampSec);
    }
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
