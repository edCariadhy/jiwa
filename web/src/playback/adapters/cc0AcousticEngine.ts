import { Cc0AcousticCatalog, Cc0LoopBounds, Cc0NoteExpression } from "../core/cc0AcousticCatalog";
import { PlaybackDomainError } from "../core/errors";
import type { SoundbankManifestAsset } from "../core/soundbankManifest";
import { mapLoaderFailureToFallbackReason } from "../core/soundEngineMachine";
import type {
  ScheduledNoteCommand,
  SoundbankLoadFailureReason,
  SoundbankLoaderPort,
  SoundbankProgressEvent,
  SoundEngineFallbackReason,
  SoundEnginePlugin,
  SoundEnginePluginActivateOptions,
  SoundEnginePluginActivateResult,
  VoiceRendererPort,
} from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export const DEFAULT_CC0_MANIFEST_PATH = "cc0/manifest.json";
const DEFAULT_RELEASE_FADE_SEC = 0.015;
const DEFAULT_MAX_CONCURRENT_LOADS = 4;
const STAGE1_PROGRESS_SHARE = 0.05;
const GAIN_FLOOR = 0.0001;
type PluginFailureReason = Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">;
type ZoneDecodeResult = { readonly ok: true; readonly buffer: AudioBuffer } | { readonly ok: false; readonly reason: PluginFailureReason; readonly detail: string };
export interface Cc0AcousticEngineDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
  readonly maxConcurrentLoads?: number;
  readonly decodeAudioData?: (ctx: AudioContext, buffer: ArrayBuffer) => Promise<AudioBuffer>;
}
interface ActiveVoiceEntry {
  readonly audioStartSec: number;
  readonly source: AudioBufferSourceNode;
  readonly filter: BiquadFilterNode;
  readonly lfo: OscillatorNode | null;
  readonly lfoGain: GainNode | null;
  readonly gain: GainNode;
  stopped: boolean;
}
interface ZoneWaiter {
  readonly resolve: (result: ZoneDecodeResult) => void;
  readonly onProgress?: (event: SoundbankProgressEvent) => void;
  readonly cleanup: () => void;
}
interface InFlightZoneDecode {
  readonly controller: AbortController;
  readonly waiters: Set<ZoneWaiter>;
}

const clampUnit = (v: number): number => (!Number.isFinite(v) ? 0 : Math.max(0, Math.min(1, v)));
const fail = (reason: PluginFailureReason, detail: string) => ({ ok: false as const, reason, detail });

function toPluginFailureReason(reason: SoundbankLoadFailureReason): PluginFailureReason {
  const mapped = mapLoaderFailureToFallbackReason(reason);
  return mapped === "force-synth-locked" || mapped === "not-registered" ? "load-failed" : mapped;
}

function decodeAudioBuffer(
  ctx: AudioContext,
  rawBuffer: ArrayBuffer,
  customDecode?: (ctx: AudioContext, buffer: ArrayBuffer) => Promise<AudioBuffer>
): Promise<AudioBuffer> {
  const cloned = rawBuffer.slice(0);
  if (customDecode) return customDecode(ctx, cloned);
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const ok = (decoded: AudioBuffer) => { if (!settled) { settled = true; resolve(decoded); } };
    const err = (cause: unknown) => { if (!settled) { settled = true; reject(cause); } };
    try {
      const p = ctx.decodeAudioData(cloned, ok, err);
      if (p && typeof p.then === "function") p.then(ok, err);
    } catch (cause) { err(cause); }
  });
}

function disconnectVoice(entry: ActiveVoiceEntry): void {
  for (const node of [entry.source, entry.filter, entry.gain, entry.lfo, entry.lfoGain]) {
    if (!node) continue;
    try { node.disconnect(); } catch { /* ignore teardown errors */ }
  }
}

function terminateVoice(entry: ActiveVoiceEntry, nowSec: number, fadeSec: number, disconnect: boolean): void {
  if (!entry.stopped) {
    entry.stopped = true;
    const silenceOnly = entry.audioStartSec > nowSec + 1e-6;
    const atSec = silenceOnly ? Math.max(nowSec, entry.audioStartSec) : nowSec;
    const stopAt = silenceOnly ? atSec : atSec + Math.max(0.001, fadeSec) + 0.005;
    try {
      entry.gain.gain.cancelScheduledValues(atSec);
      if (silenceOnly) {
        entry.gain.gain.setValueAtTime(GAIN_FLOOR, atSec);
      } else {
        entry.gain.gain.setValueAtTime(Math.max(GAIN_FLOOR, entry.gain.gain.value), atSec);
        entry.gain.gain.linearRampToValueAtTime(GAIN_FLOOR, atSec + Math.max(0.001, fadeSec));
      }
    } catch { /* ignore closed AudioParam */ }
    try { entry.source.stop(stopAt); } catch { /* ignore already-stopped source */ }
    if (entry.lfo) { try { entry.lfo.stop(stopAt); } catch { /* ignore already-stopped LFO */ } }
  }
  if (disconnect) disconnectVoice(entry);
}

function createProgressTracker(onProgress?: (event: SoundbankProgressEvent) => void) {
  let highWater = 0;
  return {
    getHighWater: () => highWater,
    emit(event: SoundbankProgressEvent): void {
      highWater = event.fraction === null ? highWater : Math.max(highWater, clampUnit(event.fraction));
      if (!onProgress) return;
      try { onProgress({ ...event, engineId: "cc0-acoustic", fraction: highWater }); } catch { /* isolate callback */ }
    },
  };
}

function buildVoiceGraph(
  ctx: AudioContext,
  audioBuffer: AudioBuffer,
  asset: SoundbankManifestAsset,
  family: Parameters<typeof Cc0NoteExpression.forNote>[0],
  playbackRate: number,
  cmd: ScheduledNoteCommand,
  dest: AudioNode
): ActiveVoiceEntry {
  const startSec = cmd.audioStartSec;
  const noteEndSec = startSec + cmd.durationSec;
  const expr = Cc0NoteExpression.forNote(family, cmd.midiPitch, cmd.velocity, cmd.endVelocity, cmd.durationSec, cmd.timbre);
  const loop = Cc0LoopBounds.fromAsset(asset, audioBuffer.sampleRate, audioBuffer.duration);
  const releaseEndSec = expr.releaseEndSec(startSec, cmd.durationSec);
  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  source.playbackRate.setValueAtTime(playbackRate, startSec);
  if (loop.enabled) { source.loop = true; source.loopStart = loop.startSec; source.loopEnd = loop.endSec; }
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.setValueAtTime(expr.lpfQ, startSec);
  filter.frequency.setValueAtTime(expr.startCutoffHz, startSec);
  if (expr.shouldRampFilter()) filter.frequency.linearRampToValueAtTime(expr.endCutoffHz, noteEndSec);
  let lfo: OscillatorNode | null = null;
  let lfoGain: GainNode | null = null;
  if (expr.vibrato?.enabled && "detune" in source && source.detune != null) {
    lfo = ctx.createOscillator(); lfo.type = "sine"; lfo.frequency.setValueAtTime(expr.vibrato.rateHz, startSec);
    lfoGain = ctx.createGain();
    const onsetEnd = startSec + Math.min(0.25, Math.max(0.01, cmd.durationSec * 0.4));
    lfoGain.gain.setValueAtTime(0, startSec);
    lfoGain.gain.linearRampToValueAtTime(expr.vibrato.depthCents, onsetEnd);
    lfo.connect(lfoGain); lfoGain.connect(source.detune);
  }
  // Envelope GainNode allocated last to preserve createdGains.at(-1) invariant.
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(expr.gainFloor, startSec);
  const attackEnd = startSec + expr.attackSec;
  if (noteEndSec <= attackEnd) gain.gain.linearRampToValueAtTime(expr.startGain, noteEndSec);
  else { gain.gain.linearRampToValueAtTime(expr.startGain, attackEnd); gain.gain.linearRampToValueAtTime(expr.endGain, noteEndSec); }
  gain.gain.linearRampToValueAtTime(GAIN_FLOOR, releaseEndSec);
  source.connect(filter); filter.connect(gain); gain.connect(dest);
  source.start(startSec); source.stop(releaseEndSec + 0.005);
  if (lfo) { lfo.start(startSec); lfo.stop(releaseEndSec + 0.005); }
  return { audioStartSec: startSec, source, filter, lfo, lfoGain, gain, stopped: false };
}

/** Lazy SoundEnginePlugin + VoiceRendererPort for remote multi-velocity CC0 packs. */
export class Cc0AcousticEngine implements SoundEnginePlugin, VoiceRendererPort {
  readonly id = "cc0-acoustic" as const;
  private readonly manifestPath: string;
  private readonly releaseFadeSec: number;
  private readonly maxConcurrentLoads: number;
  private readonly decodedBuffers = new Map<string, AudioBuffer>();
  private readonly inFlightDecodes = new Map<string, InFlightZoneDecode>();
  private readonly failedZones = new Set<string>();
  private readonly activeVoices = new Map<string, ActiveVoiceEntry>();
  private catalog: Cc0AcousticCatalog | null = null;
  private activeAbortController: AbortController | null = null;
  private active = false;
  private disposed = false;

  constructor(private readonly deps: Cc0AcousticEngineDeps) {
    this.manifestPath = deps.manifestPath ?? DEFAULT_CC0_MANIFEST_PATH;
    this.releaseFadeSec = deps.releaseFadeSec ?? DEFAULT_RELEASE_FADE_SEC;
    this.maxConcurrentLoads = Math.max(1, Math.floor(deps.maxConcurrentLoads ?? DEFAULT_MAX_CONCURRENT_LOADS));
  }

  activeVoiceCount(): number { return this.activeVoices.size; }
  getVoiceRenderer(): VoiceRendererPort { return this; }

  private guardState(signal: AbortSignal): SoundEnginePluginActivateResult | null {
    if (this.disposed) return fail("disposed", "CC0 acoustic engine disposed");
    if (signal.aborted) return fail("cancelled", "CC0 activation cancelled");
    return null;
  }

  private nowSec(): number { return this.deps.audioSession.getAudioContext()?.currentTime ?? 0; }

  async activate(options: SoundEnginePluginActivateOptions): Promise<SoundEnginePluginActivateResult> {
    const preGuard = this.guardState(options.signal);
    if (preGuard) return preGuard;
    this.failedZones.clear();
    const events = options.events ?? [];
    const progress = createProgressTracker(options.onProgress);

    const manifestErr = await this.ensureCatalog(options.signal, events.length > 0, progress.emit);
    if (manifestErr) return manifestErr;
    const midGuard = this.guardState(options.signal);
    if (midGuard) return midGuard;

    const required = this.catalog!.requiredAssetsFor(events);
    const missing = required.filter((a) => !this.decodedBuffers.has(a.id));
    if (missing.length === 0) {
      if (progress.getHighWater() < 1) {
        progress.emit({ phase: "manifest", assetPath: this.manifestPath, loadedBytes: 1, totalBytes: 1, fraction: 1, fromCache: true });
      }
      this.markActive();
      return { ok: true };
    }

    const ctx = this.deps.audioSession.getAudioContext();
    if (!ctx || ctx.state === "closed") return fail("activation-failed", "AudioContext unavailable or closed");

    const pool = await this.fetchMissingZones(missing, ctx, options.signal, progress.getHighWater(), progress.emit);
    const postGuard = this.guardState(options.signal);
    if (postGuard) return postGuard;

    if (required.some((a) => this.decodedBuffers.has(a.id))) {
      if (missing.every((a) => this.decodedBuffers.has(a.id)) && progress.getHighWater() < 1) {
        progress.emit({ phase: "asset", assetPath: missing[missing.length - 1]!.path, loadedBytes: pool.totalBytes, totalBytes: pool.totalBytes, fraction: 1, fromCache: false });
      }
      this.markActive();
      return { ok: true };
    }
    return fail(pool.firstReason ?? "activation-failed", pool.firstDetail ?? "No CC0 zones decoded");
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    if (this.disposed || !this.active || !this.catalog) { this.deps.fallbackVoice.scheduleNote(cmd); return; }
    const instrument = cmd.timbre?.instrument ?? cmd.instrument;
    const match = this.catalog.resolve(instrument, cmd.midiPitch, cmd.velocity);
    if (!match) { this.deps.fallbackVoice.scheduleNote(cmd); return; }
    const audioBuffer = this.decodedBuffers.get(match.asset.id);
    if (!audioBuffer) {
      this.deps.fallbackVoice.scheduleNote(cmd);
      if (!this.failedZones.has(match.asset.id)) this.startBackgroundWarmup(match.asset);
      return;
    }
    const ctx = this.deps.audioSession.getAudioContext();
    if (!ctx || ctx.state === "closed") return;
    const inputs = this.deps.mixBus.getPartInputs(cmd.partId);
    const dest = inputs ? (instrument === "vocal" ? inputs.vocalInput : inputs.pianoInput) : this.deps.mixBus.getMasterNode();
    if (!dest) return;

    const existing = this.activeVoices.get(cmd.voiceId);
    if (existing) { terminateVoice(existing, ctx.currentTime, 0.002, true); this.activeVoices.delete(cmd.voiceId); }
    const entry = buildVoiceGraph(ctx, audioBuffer, match.asset, match.family, match.playbackRate, cmd, dest);
    this.activeVoices.set(cmd.voiceId, entry);
    entry.source.onended = () => {
      if (this.activeVoices.get(cmd.voiceId) === entry) this.activeVoices.delete(cmd.voiceId);
      entry.stopped = true;
      disconnectVoice(entry);
    };
  }

  cancelVoicesFrom(audioStartSec: number): void {
    this.deps.fallbackVoice.cancelVoicesFrom(audioStartSec);
    const now = this.nowSec();
    for (const [voiceId, entry] of Array.from(this.activeVoices.entries())) {
      if (entry.audioStartSec < audioStartSec - 1e-6) continue;
      terminateVoice(entry, now, 0.002, true);
      this.activeVoices.delete(voiceId);
    }
  }

  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void {
    this.deps.fallbackVoice.fadeOutVoice(voiceId, atAudioSec, fadeSec);
    const entry = this.activeVoices.get(voiceId);
    if (!entry) return;
    terminateVoice(entry, Math.max(this.nowSec(), atAudioSec), fadeSec, false);
    this.activeVoices.delete(voiceId);
  }

  stopAll(fadeOutSec: number): void {
    this.deps.fallbackVoice.stopAll(fadeOutSec);
    const now = this.nowSec();
    for (const entry of this.activeVoices.values()) terminateVoice(entry, now, fadeOutSec, false);
    this.activeVoices.clear();
  }

  deactivate(releaseFadeSec: number): void {
    this.active = false;
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    this.stopAll(releaseFadeSec);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active = false;
    this.activeAbortController?.abort();
    this.activeAbortController = null;
    for (const entry of this.inFlightDecodes.values()) {
      entry.controller.abort();
      for (const w of Array.from(entry.waiters)) { w.cleanup(); w.resolve(fail("disposed", "CC0 acoustic engine disposed")); }
      entry.waiters.clear();
    }
    this.inFlightDecodes.clear();
    const now = this.nowSec();
    for (const entry of this.activeVoices.values()) terminateVoice(entry, now, this.releaseFadeSec, true);
    this.activeVoices.clear();
    this.deps.fallbackVoice.stopAll(this.releaseFadeSec);
    this.decodedBuffers.clear();
    this.failedZones.clear();
    this.catalog = null;
  }

  private markActive(): void {
    this.activeAbortController?.abort();
    this.activeAbortController = new AbortController();
    this.active = true;
  }

  private async ensureCatalog(
    signal: AbortSignal,
    hasEvents: boolean,
    emitProgress: (event: SoundbankProgressEvent) => void
  ): Promise<SoundEnginePluginActivateResult | null> {
    if (this.catalog !== null) return null;
    const scale = hasEvents ? STAGE1_PROGRESS_SHARE : 1;
    const res = await this.deps.soundbankLoader.loadManifest(this.manifestPath, {
      signal,
      engineId: "cc0-acoustic",
      bypassCache: true,
      onProgress: (ev) => emitProgress({ ...ev, fraction: ev.fraction === null ? null : ev.fraction * scale }),
    });
    if (!res.ok) return fail(toPluginFailureReason(res.reason), res.detail);
    try { this.catalog = Cc0AcousticCatalog.fromManifest(res.manifest); return null; }
    catch (err) { return fail("invalid-manifest", err instanceof PlaybackDomainError ? err.message : "Invalid CC0 manifest"); }
  }

  private async fetchMissingZones(
    missing: readonly SoundbankManifestAsset[],
    ctx: AudioContext,
    signal: AbortSignal,
    stage2Base: number,
    emitProgress: (event: SoundbankProgressEvent) => void
  ): Promise<{ totalBytes: number; firstReason?: PluginFailureReason; firstDetail?: string }> {
    const totalBytes = missing.reduce((sum, a) => sum + Math.max(1, a.bytes), 0);
    const loadedById = new Map<string, number>();
    let cursor = 0;
    let firstReason: PluginFailureReason | undefined;
    let firstDetail: string | undefined;
    const worker = async (): Promise<void> => {
      while (cursor < missing.length && !this.disposed && !signal.aborted) {
        const asset = missing[cursor++]!;
        const reportBytes = (ev: SoundbankProgressEvent) => {
          let sum = 0;
          for (const v of loadedById.values()) sum += v;
          emitProgress({ ...ev, loadedBytes: sum, totalBytes, fraction: stage2Base + (1 - stage2Base) * clampUnit(sum / totalBytes) });
        };
        const result = await this.loadAndDecodeZone(asset, ctx, signal, (ev) => {
          const prev = loadedById.get(asset.id) ?? 0;
          loadedById.set(asset.id, ev.fraction === null ? prev : Math.max(prev, asset.bytes * clampUnit(ev.fraction)));
          reportBytes(ev);
        });
        if (result.ok) {
          loadedById.set(asset.id, asset.bytes);
          reportBytes({ phase: "asset", assetPath: asset.path, loadedBytes: asset.bytes, totalBytes, fraction: null, fromCache: false });
        } else if (firstReason === undefined) {
          firstReason = result.reason;
          firstDetail = result.detail;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.maxConcurrentLoads, missing.length) }, worker));
    return { totalBytes, firstReason, firstDetail };
  }

  private loadAndDecodeZone(
    asset: SoundbankManifestAsset,
    ctx: AudioContext,
    signal: AbortSignal,
    onProgress?: (event: SoundbankProgressEvent) => void
  ): Promise<ZoneDecodeResult> {
    const guard = this.guardState(signal);
    if (guard && !guard.ok) return Promise.resolve(guard);
    const cached = this.decodedBuffers.get(asset.id);
    if (cached) return Promise.resolve({ ok: true, buffer: cached });
    let entry = this.inFlightDecodes.get(asset.id);
    if (!entry) {
      entry = { controller: new AbortController(), waiters: new Set() };
      this.inFlightDecodes.set(asset.id, entry);
      this.startZoneTransfer(asset, ctx, entry);
    }
    const activeEntry = entry;
    return new Promise<ZoneDecodeResult>((resolve) => {
      const onAbort = () => {
        waiter.cleanup();
        activeEntry.waiters.delete(waiter);
        resolve(fail("cancelled", "Zone load cancelled"));
        if (activeEntry.waiters.size === 0) activeEntry.controller.abort();
      };
      const waiter: ZoneWaiter = { resolve, onProgress, cleanup: () => signal.removeEventListener("abort", onAbort) };
      signal.addEventListener("abort", onAbort, { once: true });
      activeEntry.waiters.add(waiter);
    });
  }

  private startZoneTransfer(asset: SoundbankManifestAsset, ctx: AudioContext, entry: InFlightZoneDecode): void {
    const settleAll = (result: ZoneDecodeResult) => {
      if (this.inFlightDecodes.get(asset.id) === entry) this.inFlightDecodes.delete(asset.id);
      for (const w of Array.from(entry.waiters)) { w.cleanup(); w.resolve(result); }
      entry.waiters.clear();
    };
    const p = this.deps.soundbankLoader.loadAsset(asset.path, {
      signal: entry.controller.signal,
      engineId: "cc0-acoustic",
      expectedBytes: asset.bytes,
      onProgress: (ev) => { for (const w of Array.from(entry.waiters)) w.onProgress?.(ev); },
    });
    void p.then(async (res): Promise<ZoneDecodeResult> => {
      const guard = this.guardState(entry.controller.signal);
      if (guard && !guard.ok) return guard;
      if (!res.ok) {
        const reason = toPluginFailureReason(res.reason);
        if (reason !== "cancelled" && reason !== "disposed") this.failedZones.add(asset.id);
        return fail(reason, res.detail);
      }
      try {
        const decoded = await decodeAudioBuffer(ctx, res.buffer, this.deps.decodeAudioData);
        if (this.disposed) return fail("disposed", "CC0 engine disposed");
        this.decodedBuffers.set(asset.id, decoded);
        this.failedZones.delete(asset.id);
        return { ok: true, buffer: decoded };
      } catch (err) {
        if (!this.disposed && !entry.controller.signal.aborted) this.failedZones.add(asset.id);
        return fail("load-failed", err instanceof Error ? err.message : "Audio decode failed");
      }
    }).then(settleAll, (err) => {
      if (!this.disposed && !entry.controller.signal.aborted) this.failedZones.add(asset.id);
      settleAll(fail("load-failed", err instanceof Error ? err.message : "Zone transfer failed"));
    });
  }

  private startBackgroundWarmup(asset: SoundbankManifestAsset): void {
    const controller = this.activeAbortController;
    if (!controller || controller.signal.aborted || this.disposed) return;
    const ctx = this.deps.audioSession.getAudioContext();
    if (!ctx || ctx.state === "closed") return;
    void this.loadAndDecodeZone(asset, ctx, controller.signal).catch(() => { /* contained */ });
  }
}
