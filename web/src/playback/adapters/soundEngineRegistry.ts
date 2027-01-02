import type { TimedEvent } from "../../contracts/playback";
import {
  SoundEngineActivationMachine,
  type SoundEngineEffect,
} from "../core/soundEngineMachine";
import type {
  LocalSoundFontMetadata,
  LocalSoundFontStorePort,
  SoundbankLoaderPort,
  SoundEngineActivateOptions,
  SoundEngineActivationResult,
  SoundEngineFallbackReason,
  SoundEngineId,
  SoundEngineLoader,
  SoundEnginePlugin,
  SoundEnginePluginActivateOptions,
  SoundEnginePluginActivateResult,
  SoundEngineRegistrar,
  SoundEngineRegistry,
  SoundEngineStatus,
  StudioSampleLoaderPort,
  VoiceRendererPort,
} from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export interface LazySoundEngineRegistryOptions {
  readonly forceSynth?: boolean;
  readonly initialEngineId?: SoundEngineId;
  readonly releaseFadeSec?: number;
  readonly studioVoice?: VoiceRendererPort;
}

export interface LazyStudioEngineLoaderDeps {
  readonly audioSession: WebAudioSessionAdapter;
  readonly studioSampleLoader: StudioSampleLoaderPort;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly releaseFadeSec: number;
  readonly studioDecodeTimeoutMs: number;
  readonly isEnabled?: () => boolean;
}

interface PendingActivation {
  readonly generation: number;
  readonly resolve: (result: SoundEngineActivationResult) => void;
}

/**
 * Lazy dynamic import() loader for the built-in studio-samples engine.
 * Keeps StudioSampleVoiceAdapter out of the cold-boot entry graph.
 */
export function createLazyStudioEngineLoader(deps: LazyStudioEngineLoaderDeps): SoundEngineLoader {
  return async (): Promise<SoundEnginePlugin> => {
    const { StudioSampleVoiceAdapter } = await import("./studioSampleVoice");
    const voice = new StudioSampleVoiceAdapter(
      deps.audioSession,
      deps.studioSampleLoader,
      deps.mixBus,
      deps.fallbackVoice,
      {
        releaseFadeSec: deps.releaseFadeSec,
        isEnabled: deps.isEnabled,
      }
    );

    return {
      id: "studio-samples",
      async activate(
        options: SoundEnginePluginActivateOptions
      ): Promise<SoundEnginePluginActivateResult> {
        if (options.signal.aborted) {
          return { ok: false, reason: "cancelled", detail: "Studio sample activation cancelled" };
        }
        const events = options.events ?? [];
        if (events.length === 0) return { ok: true };
        await deps.studioSampleLoader.prefetchForEvents(
          events,
          deps.studioDecodeTimeoutMs
        );
        if (options.signal.aborted) {
          return { ok: false, reason: "cancelled", detail: "Studio sample activation cancelled" };
        }
        return { ok: true };
      },
      getVoiceRenderer(): VoiceRendererPort {
        return voice;
      },
      deactivate(releaseFadeSec: number): void {
        voice.stopAll(releaseFadeSec);
      },
      dispose(): void {
        voice.stopAll(deps.releaseFadeSec);
      },
    };
  };
}

export interface LazyCc0AcousticEngineLoaderDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
}

/** Lazy dynamic import() loader isolating Cc0AcousticEngine in its own chunk. */
export function createLazyCc0AcousticEngineLoader(
  deps: LazyCc0AcousticEngineLoaderDeps
): SoundEngineLoader {
  return async (): Promise<SoundEnginePlugin> => {
    const { Cc0AcousticEngine } = await import("./cc0AcousticEngine");
    return new Cc0AcousticEngine(deps);
  };
}

export interface LazySoundfontEngineLoaderDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly getLocalStore: () => Promise<LocalSoundFontStorePort>;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
  readonly onLocalMetadataLoaded?: (meta: LocalSoundFontMetadata | null) => void;
}

/** Lazy dynamic import() loader isolating SoundfontEngine in its own chunk. */
export function createLazySoundfontEngineLoader(deps: LazySoundfontEngineLoaderDeps): SoundEngineLoader {
  return async (): Promise<SoundEnginePlugin> => {
    const { SoundfontEngine } = await import("./soundfontEngine");
    return new SoundfontEngine(deps);
  };
}

/**
 * Thin effect interpreter over SoundEngineActivationMachine supporting lazy registration,
 * monotonic generation fencing, outgoing teardown, and zero cold-boot I/O.
 */
export class LazySoundEngineRegistry implements SoundEngineRegistry, SoundEngineRegistrar {
  private readonly machine: SoundEngineActivationMachine;
  private readonly releaseFadeSec: number;
  private readonly injectedStudioVoice?: VoiceRendererPort;
  private readonly loaders = new Map<SoundEngineId, SoundEngineLoader>();
  private readonly plugins = new Map<SoundEngineId, SoundEnginePlugin>();
  private readonly statusListeners = new Set<(status: SoundEngineStatus) => void>();
  private readonly pending = new Map<number, PendingActivation>();

  private activePlugin: SoundEnginePlugin | null = null;
  private pendingController: AbortController | null = null;

  constructor(options?: LazySoundEngineRegistryOptions) {
    this.machine = new SoundEngineActivationMachine({
      forceSynth: options?.forceSynth ?? false,
      initialEngineId: options?.initialEngineId,
    });
    this.releaseFadeSec = options?.releaseFadeSec ?? 0.015;
    this.injectedStudioVoice = options?.studioVoice;
    if (this.injectedStudioVoice) {
      const studioVoice = this.injectedStudioVoice;
      const fadeSec = this.releaseFadeSec;
      const wrapper: SoundEnginePlugin = {
        id: "studio-samples",
        activate: async () => ({ ok: true }),
        getVoiceRenderer: () => studioVoice,
        deactivate: (releaseFadeSec: number) => studioVoice.stopAll(releaseFadeSec),
        dispose: () => studioVoice.stopAll(fadeSec),
      };
      this.plugins.set("studio-samples", wrapper);
      if (this.machine.activeEngineId() === "studio-samples") {
        this.activePlugin = wrapper;
      }
    }
  }

  register(id: SoundEngineId, loader: SoundEngineLoader): void {
    if (this.machine.isDisposed() || id === "fast-offline") return;
    this.loaders.set(id, loader);
  }

  getStatus(): SoundEngineStatus {
    return this.machine.status();
  }

  getActiveVoiceRenderer(): VoiceRendererPort | null {
    if (this.machine.isDisposed()) return null;
    if (this.activePlugin) return this.activePlugin.getVoiceRenderer();
    if (this.machine.activeEngineId() === "studio-samples" && this.injectedStudioVoice) {
      return this.injectedStudioVoice;
    }
    return null;
  }

  onStatusChange(cb: (status: SoundEngineStatus) => void): () => void {
    if (this.machine.isDisposed()) return () => {};
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  activate(id: SoundEngineId, events?: readonly TimedEvent[], options?: SoundEngineActivateOptions): Promise<SoundEngineActivationResult> {
    if (this.machine.isDisposed()) {
      const status = this.machine.status();
      return Promise.resolve({ ok: false, activeEngineId: status.activeEngineId, reason: "disposed", detail: status.detail ?? "Sound engine registry disposed", status });
    }
    const isRegistered = id === "fast-offline" || this.loaders.has(id) || this.plugins.has(id);
    const effects = this.machine.dispatch({ type: "RequestActivation", engineId: id, isRegistered, forceReload: options?.forceReload });
    const statusAfter = this.machine.status();
    if (effects.length === 0) return Promise.resolve({ ok: true, activeEngineId: statusAfter.activeEngineId, status: statusAfter });
    if (!effects.some((fx) => fx.type === "InvokeLoader")) {
      this.interpretEffects(effects, events);
      const finalStatus = this.machine.status();
      if (finalStatus.phase === "ready") return Promise.resolve({ ok: true, activeEngineId: finalStatus.activeEngineId, status: finalStatus });
      return Promise.resolve({ ok: false, activeEngineId: finalStatus.activeEngineId, reason: finalStatus.fallbackReason ?? "load-failed", detail: finalStatus.detail ?? "Sound engine activation fell back", status: finalStatus });
    }
    return new Promise<SoundEngineActivationResult>((resolve) => {
      this.pending.set(statusAfter.generation, { generation: statusAfter.generation, resolve });
      this.interpretEffects(effects, events);
    });
  }

  dispose(): void {
    const effects = this.machine.dispatch({ type: "Dispose" });
    this.interpretEffects(effects);
    this.loaders.clear();
  }

  private interpretEffects(
    effects: readonly SoundEngineEffect[],
    events?: readonly TimedEvent[],
    candidatePlugin?: SoundEnginePlugin
  ): void {
    let abortPending = false;
    let notifyStatus: SoundEngineStatus | null = null;
    let invokeTarget: { engineId: SoundEngineId; generation: number } | null = null;

    for (const fx of effects) {
      switch (fx.type) {
        case "AbortPending":
          abortPending = true;
          break;
        case "DeactivateOutgoing":
          this.deactivateOutgoing(fx.engineId);
          break;
        case "InvokeLoader":
          invokeTarget = { engineId: fx.engineId, generation: fx.generation };
          break;
        case "ActivatePlugin":
          break;
        case "DisposeStalePlugin":
          this.disposeIfOrphan(fx.engineId, candidatePlugin);
          break;
        case "DisposeAllPlugins":
          this.disposeAllPlugins();
          break;
        case "NotifyStatus":
          notifyStatus = fx.status;
          break;
        case "ClearListeners":
          this.statusListeners.clear();
          break;
      }
    }

    if (abortPending) {
      this.pendingController?.abort();
      this.pendingController = null;
      const keepGen = invokeTarget?.generation ?? null;
      this.resolveSupersededWaiters(keepGen);
    }

    if (notifyStatus !== null) {
      this.emitStatus(notifyStatus);
    }

    if (invokeTarget !== null) {
      const controller = new AbortController();
      this.pendingController = controller;
      void this.runLoadAndActivate(invokeTarget.engineId, invokeTarget.generation, controller.signal, events);
    }
  }

  private async runLoadAndActivate(
    engineId: SoundEngineId,
    generation: number,
    signal: AbortSignal,
    events?: readonly TimedEvent[]
  ): Promise<void> {
    let plugin = this.plugins.get(engineId);
    const cachedAlready = plugin !== undefined;

    if (!plugin) {
      const loader = this.loaders.get(engineId);
      if (!loader) {
        this.failAndResolve(generation, engineId, "load-failed", `Missing loader for '${engineId}'`);
        return;
      }
      try {
        plugin = await loader();
      } catch (err) {
        const detail = err instanceof Error ? err.message : "Sound engine loader rejected";
        this.failAndResolve(generation, engineId, "load-failed", detail);
        return;
      }
    }

    const loadEffects = this.machine.dispatch({ type: "PluginLoaded", generation, engineId });
    const shouldActivate = loadEffects.some(
      (fx) => fx.type === "ActivatePlugin" && fx.generation === generation
    );
    if (!shouldActivate) {
      if (!cachedAlready) this.disposePluginSafely(plugin);
      this.resolvePendingForGeneration(generation, {
        ok: false,
        activeEngineId: this.machine.activeEngineId(),
        reason: this.machine.isDisposed() ? "disposed" : "cancelled",
        detail: "Activation superseded before plugin.activate",
        status: this.machine.status(),
      });
      return;
    }

    let activateRes: SoundEnginePluginActivateResult;
    try {
      activateRes = await plugin.activate({
        signal,
        events,
        onProgress: (event) => {
          const progressFx = this.machine.dispatch({
            type: "ProgressReported",
            generation,
            progress: event.engineId ? event : { ...event, engineId },
          });
          this.interpretEffects(progressFx);
        },
      });
    } catch (err) {
      const detail = err instanceof Error ? err.message : "Sound engine plugin activation threw";
      if (!cachedAlready) this.disposePluginSafely(plugin);
      this.failAndResolve(generation, engineId, "activation-failed", detail);
      return;
    }

    if (!activateRes.ok) {
      if (!cachedAlready) this.disposePluginSafely(plugin);
      this.failAndResolve(generation, engineId, activateRes.reason, activateRes.detail);
      return;
    }

    const actEffects = this.machine.dispatch({ type: "PluginActivated", generation, engineId });
    const isStale = actEffects.some((fx) => fx.type === "DisposeStalePlugin");
    if (isStale) {
      if (!cachedAlready) this.disposePluginSafely(plugin);
      this.resolvePendingForGeneration(generation, {
        ok: false,
        activeEngineId: this.machine.activeEngineId(),
        reason: this.machine.isDisposed() ? "disposed" : "cancelled",
        detail: "Activation superseded before completion",
        status: this.machine.status(),
      });
      return;
    }

    this.plugins.set(engineId, plugin);
    this.activePlugin = plugin;
    this.pendingController = null;
    this.interpretEffects(actEffects, events, plugin);
    const status = this.machine.status();
    this.resolvePendingForGeneration(generation, {
      ok: true,
      activeEngineId: status.activeEngineId,
      status,
    });
  }

  private failAndResolve(
    generation: number,
    engineId: SoundEngineId,
    reason: Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">,
    detail: string
  ): void {
    const effects = this.machine.dispatch({
      type: "ActivationFailed",
      generation,
      engineId,
      reason,
      detail,
    });
    if (this.pendingController && effects.length > 0) {
      this.pendingController = null;
    }
    this.interpretEffects(effects);
    const status = this.machine.status();
    const isCurrentFallback = status.generation === generation && status.phase === "fallback";
    this.resolvePendingForGeneration(generation, {
      ok: false,
      activeEngineId: status.activeEngineId,
      reason: isCurrentFallback ? reason : this.machine.isDisposed() ? "disposed" : "cancelled",
      detail,
      status,
    });
  }

  private deactivateOutgoing(engineId: SoundEngineId): void {
    const plugin = this.plugins.get(engineId);
    if (this.activePlugin === plugin) this.activePlugin = null;
    if (!plugin) return;
    try {
      plugin.deactivate(this.releaseFadeSec);
    } catch {
      // Isolate plugin teardown exceptions.
    }
  }

  private disposeIfOrphan(engineId: SoundEngineId, candidate?: SoundEnginePlugin): void {
    if (!candidate) return;
    if (this.plugins.get(engineId) === candidate) return;
    this.disposePluginSafely(candidate);
  }

  private disposePluginSafely(plugin: SoundEnginePlugin): void {
    try {
      plugin.dispose();
    } catch {
      // Isolate plugin dispose exceptions.
    }
  }

  private disposeAllPlugins(): void {
    for (const plugin of this.plugins.values()) {
      this.disposePluginSafely(plugin);
    }
    this.plugins.clear();
    this.activePlugin = null;
    this.resolveSupersededWaiters(null);
  }

  private resolveSupersededWaiters(keepGeneration: number | null): void {
    const status = this.machine.status();
    const reason = this.machine.isDisposed() ? "disposed" : "cancelled";
    const detail = this.machine.isDisposed()
      ? "Sound engine registry disposed"
      : "Superseded by newer activation";
    for (const [gen, entry] of Array.from(this.pending.entries())) {
      if (keepGeneration !== null && gen === keepGeneration) continue;
      this.pending.delete(gen);
      entry.resolve({
        ok: false,
        activeEngineId: status.activeEngineId,
        reason,
        detail,
        status,
      });
    }
  }

  private resolvePendingForGeneration(
    generation: number,
    result: SoundEngineActivationResult
  ): void {
    const entry = this.pending.get(generation);
    if (!entry) return;
    this.pending.delete(generation);
    entry.resolve(result);
  }

  private emitStatus(status: SoundEngineStatus): void {
    for (const cb of Array.from(this.statusListeners)) {
      try {
        cb(status);
      } catch {
        // Isolate throwing status listeners.
      }
    }
  }
}
