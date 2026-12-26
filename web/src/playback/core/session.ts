import type {
  AudioBackendMode,
  LoopBracket,
  MixState,
  PartTimbrePlan,
  StagePosition,
  TempoTrainerConfig,
  TransportState,
} from "../../contracts/playback";
import type { ClockKind, PlaybackPartRole } from "../ports";
import { AudioZoneCatalog, DEFAULT_AUDIO_ZONE_CATALOG } from "./audioCatalog";
import type { PlaybackCommand } from "./commands";
import type { PlaybackEffect } from "./effects";
import { PlaybackDomainError } from "./errors";
import {
  DEFAULT_HOT_SWAP_RECONCILER,
  HotSwapPending,
  HotSwapReconciler,
  SustainingVoiceLedger,
} from "./hotSwap";
import { DEFAULT_PART_MIX_POLICY, PartMixPolicy, StagePositionVO } from "./mixAndStage";
import {
  BackendSelectionPolicy,
  DEFAULT_BACKEND_SELECTION_POLICY,
  DEFAULT_LOOKAHEAD_WINDOW_POLICY,
  LookaheadWindowPolicy,
  PlayheadCursor,
} from "./policies";
import {
  type PendingLoopWrap,
  buildAuditionCommands,
  buildBusAndMixEffects,
  createOrCoalescePendingSwap,
} from "./sessionHelpers";
import {
  type SessionLoopContext,
  type SessionLoopServices,
  commitHotSwapVisualPhase,
  stepLookaheadTick,
  stepPlayheadTick,
} from "./sessionLoop";
import { LoopWindow, TempoTrainerState } from "./tempoAndLoop";
import { ValidatedPlaybackPlan } from "./validatedPlan";

export type InternalTransportState = "stopped" | "starting" | "playing" | "paused" | "disposed";

export interface PlaybackSessionOptions {
  readonly forceSynth: boolean;
  readonly lookaheadIntervalMs: number;
  readonly lookaheadWindowSec: number;
  readonly minSwapLeadSec?: number;
  readonly releaseFadeSec: number;
  readonly catalog?: AudioZoneCatalog;
  readonly backendPolicy?: BackendSelectionPolicy;
  readonly lookaheadPolicy?: LookaheadWindowPolicy;
  readonly mixPolicy?: PartMixPolicy;
  readonly hotSwapReconciler?: HotSwapReconciler;
}

export interface PlaybackStateSnapshot {
  readonly internalTransport: InternalTransportState;
  readonly transport: TransportState;
  readonly backend: AudioBackendMode;
  readonly clock: "unprobed" | ClockKind;
  readonly playGeneration: number;
  readonly pausedSec: number;
  readonly loadedRevision: number | null;
  readonly effectiveRateBps: number;
  readonly hasPendingHotSwap: boolean;
}

export interface SessionTransitionResult {
  readonly state: PlaybackStateSnapshot;
  readonly effects: readonly PlaybackEffect[];
}

/**
 * Aggregate Root governing the pure deterministic reducer state machine (INV-1..INV-12).
 */
export class PlaybackSession {
  private transport: InternalTransportState = "stopped";
  private backend: AudioBackendMode = "idle";
  private clock: "unprobed" | ClockKind = "unprobed";
  private plan: ValidatedPlaybackPlan | null = null;
  private pendingHotSwap: HotSwapPending | null = null;
  private loopBracket: LoopBracket | null = null;
  private loopWindow: LoopWindow | null = null;
  private pendingLoopWrap: PendingLoopWrap | null = null;
  private tempoTrainer: TempoTrainerState = TempoTrainerState.default();
  private mixState: MixState = { mode: "full", focusedPartId: null, mutedPartIds: [] };
  private readonly stagePositions = new Map<string, StagePositionVO>();
  private voiceLedger: SustainingVoiceLedger = SustainingVoiceLedger.empty();
  private cursor: PlayheadCursor = PlayheadCursor.initial();
  private playGeneration = 0;

  private readonly forceSynth: boolean;
  private readonly lookaheadIntervalMs: number;
  private readonly lookaheadWindowSec: number;
  private readonly minSwapLeadSec: number;
  private readonly releaseFadeSec: number;
  private readonly catalog: AudioZoneCatalog;
  private readonly backendPolicy: BackendSelectionPolicy;
  private readonly lookaheadPolicy: LookaheadWindowPolicy;
  private readonly mixPolicy: PartMixPolicy;
  private readonly hotSwapReconciler: HotSwapReconciler;

  constructor(options: PlaybackSessionOptions) {
    this.forceSynth = options.forceSynth;
    this.lookaheadIntervalMs = options.lookaheadIntervalMs;
    this.lookaheadWindowSec = options.lookaheadWindowSec;
    this.minSwapLeadSec = options.minSwapLeadSec ?? 0.025;
    this.releaseFadeSec = options.releaseFadeSec;
    this.catalog = options.catalog ?? DEFAULT_AUDIO_ZONE_CATALOG;
    this.backendPolicy = options.backendPolicy ?? DEFAULT_BACKEND_SELECTION_POLICY;
    this.lookaheadPolicy = options.lookaheadPolicy ?? DEFAULT_LOOKAHEAD_WINDOW_POLICY;
    this.mixPolicy = options.mixPolicy ?? DEFAULT_PART_MIX_POLICY;
    this.hotSwapReconciler = options.hotSwapReconciler ?? DEFAULT_HOT_SWAP_RECONCILER;
  }

  get transportState(): TransportState {
    if (this.transport === "playing") return "playing";
    if (this.transport === "paused") return "paused";
    return "stopped";
  }
  get internalTransportState(): InternalTransportState { return this.transport; }
  get backendMode(): AudioBackendMode { return this.backend; }
  get clockKind(): "unprobed" | ClockKind { return this.clock; }
  get pausedSec(): number { return this.cursor.pausedSec; }
  get loadedRevision(): number | null { return this.plan ? this.plan.scoreRevision : null; }
  get generation(): number { return this.playGeneration; }
  get effectiveRateBps(): number { return this.tempoTrainer.rateBps; }

  snapshot(): PlaybackStateSnapshot {
    return {
      internalTransport: this.transport,
      transport: this.transportState,
      backend: this.backend,
      clock: this.clock,
      playGeneration: this.playGeneration,
      pausedSec: this.cursor.pausedSec,
      loadedRevision: this.loadedRevision,
      effectiveRateBps: this.tempoTrainer.rateBps,
      hasPendingHotSwap: this.pendingHotSwap !== null,
    };
  }

  dispatch(cmd: PlaybackCommand): SessionTransitionResult {
    if (this.transport === "disposed") {
      if (cmd.type === "Dispose") return { state: this.snapshot(), effects: [] };
      throw new PlaybackDomainError("ErrPlaybackDisposed", `Cannot dispatch ${cmd.type} after dispose.`);
    }
    const effects = this.applyCommand(cmd);
    return { state: this.snapshot(), effects };
  }

  private applyCommand(cmd: PlaybackCommand): PlaybackEffect[] {
    switch (cmd.type) {
      case "UnlockSync": return [{ type: "UnlockAudioContextSync" }];
      case "LoadPlan": return this.handleLoadPlan(cmd.plan);
      case "HotSwapPlan": return this.handleHotSwapPlan(cmd.plan, cmd.clockNowSec);
      case "RequestPlay": return this.handleRequestPlay(cmd.fromSec, cmd.clockNowSec);
      case "BackendAndClockReady": return this.handleBackendAndClockReady(cmd);
      case "LookaheadTick": return this.handleLookaheadTick(cmd.clockNowSec);
      case "PlayheadTick": return this.handlePlayheadTick(cmd.clockNowSec);
      case "Pause": return this.handlePause(cmd.clockNowSec);
      case "Stop": return this.handleStop();
      case "SetMixState": return this.handleSetMixState(cmd.mix);
      case "SetStagePosition": return this.handleSetStagePosition(cmd.partId, cmd.position);
      case "SetLoopBracket": return this.handleSetLoopBracket(cmd.loop);
      case "SetTempoTrainer": return this.handleSetTempoTrainer(cmd.config, cmd.clockNowSec);
      case "AuditionChord": return this.handleAuditionChord(cmd.pitches, cmd.partRole, cmd.timbre);
      case "Dispose": return this.handleDispose();
    }
  }

  private handleLoadPlan(rawPlan: Parameters<typeof ValidatedPlaybackPlan.fromDTO>[0]): PlaybackEffect[] {
    const valid = ValidatedPlaybackPlan.fromDTO(rawPlan);
    const effects: PlaybackEffect[] = [];
    if (this.transport !== "stopped") {
      effects.push({ type: "StopLoops" }, { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec });
    }
    this.plan = valid;
    this.resetToStopped();
    this.loopWindow = this.reclampLoopWindow(valid);
    effects.push(...this.busEffects(valid));
    return effects;
  }

  private handleHotSwapPlan(rawPlan: Parameters<typeof ValidatedPlaybackPlan.fromDTO>[0], clockNowSec: number): PlaybackEffect[] {
    const valid = ValidatedPlaybackPlan.fromDTO(rawPlan);
    if (this.transport === "stopped" || this.transport === "paused" || !this.plan) {
      return this.handleLoadPlan(rawPlan);
    }
    if (this.transport === "starting") {
      this.plan = valid;
      this.pendingHotSwap = null;
      this.loopWindow = this.reclampLoopWindow(valid);
      this.cursor = this.cursor.withPendingStart(valid.clampTime(this.cursor.pendingStartSec), this.tempoTrainer.rateBps);
      const effects = this.busEffects(valid);
      if (this.backend !== "synth-fallback") {
        effects.push({ type: "PrefetchMissingZones", ...valid.requiredAudioZones(this.catalog) });
      }
      return effects;
    }

    const effects: PlaybackEffect[] = [];
    if (this.pendingHotSwap?.audioCommitted) {
      const ctx = this.buildLoopContext();
      const visual = commitHotSwapVisualPhase(ctx, this.loopServices(), clockNowSec, (p) => this.reclampLoopWindow(p));
      this.applyLoopContext(ctx, visual.ended);
      effects.push(...visual.effects);
      if (this.transport !== "playing" || !this.plan) return effects;
    }

    this.pendingHotSwap = createOrCoalescePendingSwap({
      activePlan: this.plan,
      nextPlan: valid,
      existing: this.pendingHotSwap,
      cursor: this.cursor,
      loopWindow: this.loopWindow,
      clockNowSec,
      minSwapLeadSec: this.minSwapLeadSec,
    });
    effects.push(...this.busEffects(valid));
    if (this.backend === "hybrid-samples") {
      effects.push({ type: "PrefetchMissingZones", ...valid.requiredAudioZones(this.catalog) });
    }
    return effects;
  }

  private handleRequestPlay(fromSec?: number, clockNowSec?: number): PlaybackEffect[] {
    if (fromSec !== undefined && !Number.isFinite(fromSec)) {
      throw new PlaybackDomainError("ErrInvalidSeekTime", `Play start offset must be finite, got ${String(fromSec)}`);
    }
    if (!this.plan || this.plan.isEmpty()) {
      this.transport = "stopped";
      this.cursor = this.cursor.reset(this.tempoTrainer.rateBps);
      return [{ type: "EmitEnded" }];
    }
    if ((this.transport === "playing" || this.transport === "starting") && fromSec === undefined) return [];

    const defaultStart = this.transport === "paused" ? this.cursor.pausedSec : this.loopWindow ? this.loopWindow.startSec : 0;
    const startSec = fromSec !== undefined ? this.plan.clampTime(fromSec) : defaultStart;
    if (startSec >= this.plan.totalDurationSec - 1e-9) {
      const effects: PlaybackEffect[] = [];
      if (this.transport === "playing") {
        effects.push({ type: "StopLoops" }, { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec });
      }
      this.resetToStopped();
      effects.push({ type: "EmitEnded" });
      return effects;
    }

    const effects: PlaybackEffect[] = [];
    if (this.transport === "playing") {
      effects.push({ type: "StopLoops" }, { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec });
      this.voiceLedger = SustainingVoiceLedger.empty();
    }

    if (this.backend === "idle" || this.clock === "unprobed") {
      this.playGeneration++;
      const nextBackend = this.backendPolicy.resolveInitialBackend(this.forceSynth);
      if (nextBackend !== this.backend) effects.push({ type: "EmitBackendChange", mode: nextBackend });
      this.backend = nextBackend;
      this.transport = "starting";
      this.cursor = this.cursor.withPendingStart(startSec, this.tempoTrainer.rateBps);
      effects.push({
        type: "PrepareBackendAndClock",
        generation: this.playGeneration,
        ...this.plan.requiredAudioZones(this.catalog),
        forceSynth: this.forceSynth,
      });
      return effects;
    }

    effects.push(...this.enterPlaying(startSec, clockNowSec ?? 0));
    return effects;
  }

  private handleBackendAndClockReady(cmd: Extract<PlaybackCommand, { type: "BackendAndClockReady" }>): PlaybackEffect[] {
    if (this.transport !== "starting" || cmd.generation !== this.playGeneration || !this.plan) return [];
    const effects: PlaybackEffect[] = [];
    if (cmd.backend !== this.backend) effects.push({ type: "EmitBackendChange", mode: cmd.backend });
    this.backend = cmd.backend;
    this.clock = cmd.clock;
    effects.push(...this.enterPlaying(this.cursor.pendingStartSec, cmd.clockNowSec));

    if (cmd.backend === "hybrid-samples") {
      const req = this.plan.requiredAudioZones(this.catalog);
      const pianoZones = this.catalog.remainingPianoZones(cmd.decodedPianoZones ?? req.pianoZones);
      const vocalZones = this.catalog.remainingVocalZones(cmd.decodedVocalZones ?? req.vocalZones);
      if (pianoZones.length > 0 || vocalZones.length > 0) {
        effects.push({ type: "IdlePrefetchZones", pianoZones, vocalZones });
      }
    }
    return effects;
  }

  private enterPlaying(startSec: number, clockNowSec: number): PlaybackEffect[] {
    const plan = this.plan!;
    const resolved = plan.resolveFrameAt(startSec, this.tempoTrainer.rateBps, 0, {}, this.mixState.focusedPartId);
    this.transport = "playing";
    this.pendingHotSwap = null;
    this.pendingLoopWrap = null;
    this.voiceLedger = SustainingVoiceLedger.empty();
    this.cursor = this.cursor.anchorAt(
      startSec,
      clockNowSec,
      this.tempoTrainer.rateBps,
      plan.findScheduleStartIndex(startSec),
      resolved.measureIndex,
      resolved.spanIndicesByStaff
    );

    const cap = this.loopWindow && startSec < this.loopWindow.endSec ? this.loopWindow.endSec : null;
    const due = this.lookaheadPolicy.collectDueNotes(plan, this.cursor, clockNowSec, this.lookaheadWindowSec, cap, this.catalog);
    this.cursor = this.cursor.advanceScheduleIndex(due.nextIndex);
    this.voiceLedger = this.voiceLedger.record(due.ledgerEntries);

    return [
      ...this.busEffects(plan),
      { type: "StartLookahead", intervalMs: this.lookaheadIntervalMs },
      { type: "StartPlayheadLoop" },
      ...due.commands.map((command): PlaybackEffect => ({ type: "ScheduleVoice", command })),
      { type: "EmitPlayheadFrame", frame: resolved.frame },
    ];
  }

  private handleLookaheadTick(clockNowSec: number): PlaybackEffect[] {
    if (this.transport !== "playing" || !this.plan) return [];
    const ctx = this.buildLoopContext();
    const effects = stepLookaheadTick(ctx, this.loopServices(), clockNowSec);
    this.applyLoopContext(ctx, false);
    return effects;
  }

  private handlePlayheadTick(clockNowSec: number): PlaybackEffect[] {
    if (this.transport !== "playing" || !this.plan) return [];
    const ctx = this.buildLoopContext();
    const res = stepPlayheadTick(ctx, this.loopServices(), clockNowSec, (p) => this.reclampLoopWindow(p));
    this.applyLoopContext(ctx, res.ended);
    return res.effects;
  }

  private handlePause(clockNowSec?: number): PlaybackEffect[] {
    if (this.transport !== "starting" && this.transport !== "playing") return [];
    const frozen =
      this.transport === "starting"
        ? this.cursor.pendingStartSec
        : this.plan
          ? this.plan.clampTime(this.cursor.songTimeAt(clockNowSec ?? this.cursor.anchorClockSec))
          : 0;
    const wasPlaying = this.transport === "playing";
    this.transport = "paused";
    this.pendingHotSwap = null;
    this.pendingLoopWrap = null;
    this.voiceLedger = SustainingVoiceLedger.empty();
    this.cursor = this.cursor.freezeAt(frozen);
    this.playGeneration++;
    return wasPlaying
      ? [{ type: "StopLoops" }, { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec }]
      : [{ type: "StopLoops" }];
  }

  private handleStop(): PlaybackEffect[] {
    if (this.transport === "stopped") {
      this.cursor = this.cursor.reset(this.tempoTrainer.rateBps);
      return [];
    }
    const wasPlaying = this.transport === "playing";
    this.resetToStopped();
    return wasPlaying
      ? [{ type: "StopLoops" }, { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec }]
      : [{ type: "StopLoops" }];
  }

  private handleSetMixState(mix: MixState): PlaybackEffect[] {
    this.mixState = { mode: mix.mode, focusedPartId: mix.focusedPartId, mutedPartIds: mix.mutedPartIds.slice() };
    if (!this.plan) return [];
    return [{ type: "ApplyMix", targets: this.mixPolicy.computeTargets(this.plan.partProfiles(), this.mixState), rampSec: this.releaseFadeSec }];
  }

  private handleSetStagePosition(partId: string, pos: StagePosition): PlaybackEffect[] {
    if (!partId || typeof partId !== "string") {
      throw new PlaybackDomainError("ErrInvalidStagePosition", "partId must be non-empty.");
    }
    const vo = StagePositionVO.fromDTO(pos);
    this.stagePositions.set(partId, vo);
    return [{ type: "ApplyStagePosition", partId, params: vo.toAcousticParams(), rampSec: this.releaseFadeSec }];
  }

  private handleSetLoopBracket(loop: LoopBracket | null): PlaybackEffect[] {
    if (loop === null) {
      this.loopBracket = null;
      this.loopWindow = null;
      this.pendingLoopWrap = null;
      return [];
    }
    const loopWin = LoopWindow.fromBracket(loop, this.plan?.measureSpans ?? []);
    this.loopBracket = loopWin.toBracket();
    this.loopWindow = this.plan ? loopWin : null;
    this.pendingLoopWrap = null;
    return [];
  }

  private handleSetTempoTrainer(cfg: TempoTrainerConfig, clockNowSec: number): PlaybackEffect[] {
    const next = TempoTrainerState.fromDTO(cfg);
    const rateChanged = next.rateBps !== this.tempoTrainer.rateBps;
    this.tempoTrainer = next;
    if (this.transport !== "playing" || !this.plan) {
      this.cursor = this.cursor.withRate(next.rateBps);
      return rateChanged ? [{ type: "EmitRateChange", rateBps: next.rateBps }] : [];
    }

    this.pendingLoopWrap = null;
    const reanchored = this.cursor.reanchorRate(clockNowSec, next.rateBps);
    this.cursor = reanchored.advanceScheduleIndex(this.plan.findScheduleStartIndex(reanchored.anchorSongSec));
    const cap = this.pendingHotSwap ? this.pendingHotSwap.swapSongSec : this.loopWindow ? this.loopWindow.endSec : null;
    const due = this.lookaheadPolicy.collectDueNotes(this.plan, this.cursor, clockNowSec, this.lookaheadWindowSec, cap, this.catalog);
    this.cursor = this.cursor.advanceScheduleIndex(due.nextIndex);
    this.voiceLedger = this.voiceLedger.record(due.ledgerEntries);

    const effects: PlaybackEffect[] = [
      { type: "CancelVoicesFrom", audioStartSec: clockNowSec + 0.005 },
      ...due.commands.map((command): PlaybackEffect => ({ type: "ScheduleVoice", command })),
    ];
    if (rateChanged) effects.push({ type: "EmitRateChange", rateBps: next.rateBps });
    return effects;
  }

  private handleAuditionChord(pitches: readonly number[], partRole: PlaybackPartRole = "piano", timbre?: PartTimbrePlan): PlaybackEffect[] {
    return buildAuditionCommands(pitches, partRole, this.catalog, timbre);
  }

  private handleDispose(): PlaybackEffect[] {
    this.plan = null;
    this.resetToStopped();
    this.transport = "disposed";
    return [
      { type: "StopLoops" },
      { type: "SilenceVoices", fadeOutSec: this.releaseFadeSec },
      { type: "StopAudition", fadeOutSec: this.releaseFadeSec },
      { type: "ClearSubscribers" },
      { type: "DisposePartBuses" },
      { type: "DisposeSampleCache" },
      { type: "CloseAudioSession" },
    ];
  }

  private buildLoopContext(): SessionLoopContext {
    return {
      plan: this.plan!, cursor: this.cursor, voiceLedger: this.voiceLedger,
      pendingHotSwap: this.pendingHotSwap, pendingLoopWrap: this.pendingLoopWrap,
      loopWindow: this.loopWindow, tempoTrainer: this.tempoTrainer, mixState: this.mixState,
    };
  }

  private applyLoopContext(ctx: SessionLoopContext, ended: boolean): void {
    this.plan = ctx.plan; this.cursor = ctx.cursor; this.voiceLedger = ctx.voiceLedger;
    this.pendingHotSwap = ctx.pendingHotSwap; this.pendingLoopWrap = ctx.pendingLoopWrap;
    this.loopWindow = ctx.loopWindow; this.tempoTrainer = ctx.tempoTrainer;
    if (ended) this.resetToStopped();
  }

  private loopServices(): SessionLoopServices {
    return {
      lookaheadPolicy: this.lookaheadPolicy, hotSwapReconciler: this.hotSwapReconciler,
      catalog: this.catalog, lookaheadWindowSec: this.lookaheadWindowSec, releaseFadeSec: this.releaseFadeSec,
    };
  }

  private resetToStopped(): void {
    this.transport = "stopped";
    this.pendingHotSwap = null;
    this.pendingLoopWrap = null;
    this.voiceLedger = SustainingVoiceLedger.empty();
    this.cursor = this.cursor.reset(this.tempoTrainer.rateBps);
    this.playGeneration++;
  }

  private reclampLoopWindow(plan: ValidatedPlaybackPlan): LoopWindow | null {
    if (!this.loopBracket || plan.measureSpans.length === 0) return null;
    const maxIdx = plan.measureSpans.length - 1;
    const startIdx = Math.min(this.loopBracket.startMeasureIndex, maxIdx);
    const endIdx = Math.max(startIdx, Math.min(this.loopBracket.endMeasureIndex, maxIdx));
    this.loopBracket = { startMeasureIndex: startIdx, endMeasureIndex: endIdx };
    return LoopWindow.fromBracket(this.loopBracket, plan.measureSpans);
  }

  private busEffects(plan: ValidatedPlaybackPlan): PlaybackEffect[] {
    return buildBusAndMixEffects(plan, this.mixPolicy, this.mixState, this.stagePositions, this.releaseFadeSec);
  }
}
