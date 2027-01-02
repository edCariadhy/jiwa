import type {
  SoundbankLoadFailureReason,
  SoundbankProgressEvent,
  SoundEngineFallbackReason,
  SoundEngineId,
  SoundEnginePhase,
  SoundEngineStatus,
} from "../ports";

export interface SoundEngineMachineConfig {
  readonly initialEngineId?: SoundEngineId;
  readonly forceSynth: boolean;
}

export type SoundEngineCommand =
  | { readonly type: "RequestActivation"; readonly engineId: SoundEngineId; readonly isRegistered: boolean; readonly forceReload?: boolean }
  | { readonly type: "ProgressReported"; readonly generation: number; readonly progress: SoundbankProgressEvent }
  | { readonly type: "PluginLoaded"; readonly generation: number; readonly engineId: SoundEngineId }
  | { readonly type: "PluginActivated"; readonly generation: number; readonly engineId: SoundEngineId }
  | {
      readonly type: "ActivationFailed";
      readonly generation: number;
      readonly engineId: SoundEngineId;
      readonly reason: Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">;
      readonly detail: string;
    }
  | { readonly type: "Dispose" };

export type SoundEngineEffect =
  | { readonly type: "AbortPending" }
  | { readonly type: "DeactivateOutgoing"; readonly engineId: SoundEngineId }
  | { readonly type: "InvokeLoader"; readonly engineId: SoundEngineId; readonly generation: number }
  | { readonly type: "ActivatePlugin"; readonly engineId: SoundEngineId; readonly generation: number }
  | { readonly type: "DisposeStalePlugin"; readonly engineId: SoundEngineId }
  | { readonly type: "DisposeAllPlugins" }
  | { readonly type: "NotifyStatus"; readonly status: SoundEngineStatus }
  | { readonly type: "ClearListeners" };

export interface SoundEngineMachineSnapshot {
  readonly status: SoundEngineStatus;
  readonly forceSynth: boolean;
  readonly disposed: boolean;
}

const LOADER_REASON_MAP: Record<SoundbankLoadFailureReason, SoundEngineFallbackReason> = {
  aborted: "cancelled",
  offline: "offline",
  "http-error": "http-error",
  timeout: "timeout",
  "invalid-manifest": "invalid-manifest",
  "invalid-url": "invalid-manifest",
  "size-limit-exceeded": "load-failed",
  disposed: "disposed",
};

export function mapLoaderFailureToFallbackReason(
  reason: SoundbankLoadFailureReason
): SoundEngineFallbackReason {
  return LOADER_REASON_MAP[reason];
}

/**
 * Pure reducer Aggregate Root encoding SD-1: monotonic generation fencing,
 * forceSynth lock dominance, idempotent reactivation, and terminal disposal.
 */
export class SoundEngineActivationMachine {
  private readonly forceSynth: boolean;
  private currentActiveId: SoundEngineId;
  private requestedId: SoundEngineId;
  private phase: SoundEnginePhase = "idle";
  private progress: SoundbankProgressEvent | null = null;
  private fallbackReason: SoundEngineFallbackReason | undefined;
  private detail: string | undefined;
  private generation = 0;
  private disposed = false;

  constructor(config: SoundEngineMachineConfig) {
    this.forceSynth = config.forceSynth;
    const initial = config.forceSynth ? "fast-offline" : (config.initialEngineId ?? "fast-offline");
    this.currentActiveId = initial;
    this.requestedId = initial;
  }

  activeEngineId(): SoundEngineId {
    return this.currentActiveId;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  status(): SoundEngineStatus {
    return Object.freeze({
      activeEngineId: this.currentActiveId,
      requestedEngineId: this.requestedId,
      phase: this.phase,
      progress: this.progress,
      ...(this.fallbackReason !== undefined ? { fallbackReason: this.fallbackReason } : {}),
      ...(this.detail !== undefined ? { detail: this.detail } : {}),
      generation: this.generation,
    });
  }

  snapshot(): SoundEngineMachineSnapshot {
    return Object.freeze({ status: this.status(), forceSynth: this.forceSynth, disposed: this.disposed });
  }

  dispatch(cmd: SoundEngineCommand): readonly SoundEngineEffect[] {
    if (this.disposed) return [];
    switch (cmd.type) {
      case "Dispose":
        this.disposed = true;
        this.setFields("fast-offline", "fast-offline", "fallback", "disposed", "Sound engine registry disposed");
        this.generation += 1;
        return [{ type: "AbortPending" }, { type: "DisposeAllPlugins" }, { type: "ClearListeners" }];
      case "RequestActivation":
        return this.handleRequest(cmd.engineId, cmd.isRegistered, cmd.forceReload ?? false);
      case "ProgressReported":
        if (cmd.generation !== this.generation || this.phase !== "loading") return [];
        this.progress = cmd.progress;
        return [{ type: "NotifyStatus", status: this.status() }];
      case "PluginLoaded":
        return cmd.generation === this.generation && this.phase === "loading"
          ? [{ type: "ActivatePlugin", engineId: cmd.engineId, generation: cmd.generation }]
          : [{ type: "DisposeStalePlugin", engineId: cmd.engineId }];
      case "PluginActivated":
        return this.handleActivated(cmd.generation, cmd.engineId);
      case "ActivationFailed":
        return this.handleFailed(cmd.generation, cmd.engineId, cmd.reason, cmd.detail);
    }
  }

  private setFields(
    active: SoundEngineId,
    requested: SoundEngineId,
    phase: SoundEnginePhase,
    reason?: SoundEngineFallbackReason,
    detail?: string
  ): void {
    this.currentActiveId = active;
    this.requestedId = requested;
    this.phase = phase;
    this.progress = null;
    this.fallbackReason = reason;
    this.detail = detail;
  }

  private enterFallback(
    prior: SoundEngineId,
    requested: SoundEngineId,
    reason: SoundEngineFallbackReason,
    detail: string,
    abortPending: boolean
  ): readonly SoundEngineEffect[] {
    if (abortPending) this.generation += 1;
    this.setFields("fast-offline", requested, "fallback", reason, detail);
    const fx: SoundEngineEffect[] = abortPending ? [{ type: "AbortPending" }] : [];
    if (prior !== "fast-offline") fx.push({ type: "DeactivateOutgoing", engineId: prior });
    fx.push({ type: "NotifyStatus", status: this.status() });
    return fx;
  }

  private handleRequest(engineId: SoundEngineId, isRegistered: boolean, forceReload = false): readonly SoundEngineEffect[] {
    const prior = this.currentActiveId;
    if (this.forceSynth && engineId !== "fast-offline") {
      return this.enterFallback(prior, engineId, "force-synth-locked", "Locked to offline synth by configuration", true);
    }
    if (!forceReload && this.phase === "ready" && engineId === prior) return [];
    if (engineId === "fast-offline") {
      if (prior !== "fast-offline" || this.phase === "loading" || this.phase === "fallback") {
        this.generation += 1;
      }
      this.setFields("fast-offline", "fast-offline", "ready");
      const fx: SoundEngineEffect[] = [{ type: "AbortPending" }];
      if (prior !== "fast-offline") fx.push({ type: "DeactivateOutgoing", engineId: prior });
      fx.push({ type: "NotifyStatus", status: this.status() });
      return fx;
    }
    if (!isRegistered) {
      return this.enterFallback(prior, engineId, "not-registered", `Sound engine '${engineId}' is not registered`, true);
    }
    this.generation += 1;
    this.setFields(prior, engineId, "loading");
    return [
      { type: "AbortPending" },
      { type: "NotifyStatus", status: this.status() },
      { type: "InvokeLoader", engineId, generation: this.generation },
    ];
  }

  private handleActivated(generation: number, engineId: SoundEngineId): readonly SoundEngineEffect[] {
    if (generation !== this.generation || this.phase !== "loading") {
      return [{ type: "DisposeStalePlugin", engineId }];
    }
    const prior = this.currentActiveId;
    this.setFields(engineId, engineId, "ready");
    const fx: SoundEngineEffect[] = [];
    if (prior !== "fast-offline" && prior !== engineId) fx.push({ type: "DeactivateOutgoing", engineId: prior });
    fx.push({ type: "NotifyStatus", status: this.status() });
    return fx;
  }

  private handleFailed(
    generation: number,
    engineId: SoundEngineId,
    reason: Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">,
    detail: string
  ): readonly SoundEngineEffect[] {
    if (generation !== this.generation || this.phase !== "loading") return [];
    return this.enterFallback(this.currentActiveId, engineId, reason, detail, false);
  }
}
