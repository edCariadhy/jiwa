import type { PartTimbrePlan, TimedEvent } from "../../contracts/playback";
import { PlaybackDomainError } from "../core/errors";
import type { SoundbankManifestAsset } from "../core/soundbankManifest";
import { mapLoaderFailureToFallbackReason } from "../core/soundEngineMachine";
import { SoundFontLoopBounds, SoundFontNoteExpression, SoundfontCatalog, type SoundFontZoneMatch } from "../core/soundfontCatalog";
import { type ParsedSoundFont, type SoundFontSampleHeader, parseSoundFont } from "../core/soundfontParser";
import type {
  LocalSoundFontMetadata, LocalSoundFontStorePort, ScheduledNoteCommand, SoundbankLoadFailureReason,
  SoundbankLoaderPort, SoundbankProgressEvent, SoundEngineFallbackReason, SoundEnginePlugin,
  SoundEnginePluginActivateOptions, SoundEnginePluginActivateResult, VoiceRendererPort,
} from "../ports";
import type { WebAudioPartMixBusAdapter } from "./partMixBus";
import type { WebAudioSessionAdapter } from "./webAudioSession";

export const DEFAULT_SOUNDFONT_MANIFEST_PATH = "soundfont/manifest.json";
const DEFAULT_RELEASE_FADE_SEC = 0.015;
const DEFAULT_MAX_CONCURRENT_DECODES = 4;
const GAIN_FLOOR = 0.0001;
const STAGE1_SHARE = 0.05;

type PluginFailureReason = Exclude<SoundEngineFallbackReason, "force-synth-locked" | "not-registered">;
type DecodeResult = { readonly ok: true; readonly buffer: AudioBuffer } | { readonly ok: false; readonly reason: PluginFailureReason; readonly detail: string };

export interface SoundfontEngineDeps {
  readonly soundbankLoader: SoundbankLoaderPort;
  readonly getLocalStore: () => Promise<LocalSoundFontStorePort>;
  readonly audioSession: WebAudioSessionAdapter;
  readonly mixBus: WebAudioPartMixBusAdapter;
  readonly fallbackVoice: VoiceRendererPort;
  readonly manifestPath?: string;
  readonly releaseFadeSec?: number;
  readonly maxConcurrentLoads?: number;
  readonly decodeAudioData?: (ctx: AudioContext, buffer: ArrayBuffer) => Promise<AudioBuffer>;
  readonly onLocalMetadataLoaded?: (meta: LocalSoundFontMetadata | null) => void;
}
interface ActiveVoice {
  readonly audioStartSec: number;
  readonly source: AudioBufferSourceNode;
  readonly filter: BiquadFilterNode;
  readonly lfo: OscillatorNode | null;
  readonly lfoGain: GainNode | null;
  readonly gain: GainNode;
  stopped: boolean;
}
interface DecodeWaiter { readonly resolve: (r: DecodeResult) => void; readonly cleanup: () => void; }
interface InFlightDecode { readonly controller: AbortController; readonly waiters: Set<DecodeWaiter>; }

const clampUnit = (v: number): number => (!Number.isFinite(v) ? 0 : Math.max(0, Math.min(1, v)));
const fail = (reason: PluginFailureReason, detail: string) => ({ ok: false as const, reason, detail });
const toFailureReason = (reason: SoundbankLoadFailureReason): PluginFailureReason => {
  const m = mapLoaderFailureToFallbackReason(reason);
  return m === "force-synth-locked" || m === "not-registered" ? "load-failed" : m;
};
const pickAsset = (assets: readonly SoundbankManifestAsset[]): SoundbankManifestAsset | undefined =>
  assets.find((a) => a.format === "sf3" || a.path.toLowerCase().endsWith(".sf3")) ??
  assets.find((a) => a.format === "sf2" || a.path.toLowerCase().endsWith(".sf2"));
const cacheKeyFor = (sourceKey: string, match: SoundFontZoneMatch): string =>
  match.sample.isCompressed ? `${sourceKey}:${match.sample.index}` : `${sourceKey}:${match.sample.index}:${match.effectiveStart}:${match.effectiveEnd}`;

function decodeSf2Pcm(ctx: AudioContext, smpl: Uint8Array, match: SoundFontZoneMatch): AudioBuffer {
  const frames = match.effectiveEnd - match.effectiveStart;
  const buf = ctx.createBuffer(1, frames, match.bufferSampleRate);
  const ch = buf.getChannelData(0);
  const dv = new DataView(smpl.buffer, smpl.byteOffset, smpl.byteLength);
  for (let i = 0; i < frames; i += 1) ch[i] = dv.getInt16((match.effectiveStart + i) * 2, true) / 32_768;
  return buf;
}

function decodeVorbis(
  ctx: AudioContext,
  isolated: ArrayBuffer,
  custom?: (ctx: AudioContext, buffer: ArrayBuffer) => Promise<AudioBuffer>
): Promise<AudioBuffer> {
  if (custom) return custom(ctx, isolated);
  return new Promise<AudioBuffer>((resolve, reject) => {
    let settled = false;
    const ok = (b: AudioBuffer) => { if (!settled) { settled = true; resolve(b); } };
    const err = (c: unknown) => { if (!settled) { settled = true; reject(c); } };
    try {
      const p = ctx.decodeAudioData(isolated, ok, err);
      if (p && typeof p.then === "function") p.then(ok, err);
    } catch (c) { err(c); }
  });
}

function createProgress(onProgress?: (event: SoundbankProgressEvent) => void) {
  let highWater = 0;
  return {
    hwm: () => highWater,
    emit(ev: SoundbankProgressEvent): void {
      if (ev.fraction !== null) highWater = Math.max(highWater, clampUnit(ev.fraction));
      if (!onProgress) return;
      try { onProgress({ ...ev, engineId: "soundfont", fraction: highWater }); } catch { /* isolate */ }
    },
  };
}

function disconnectVoice(e: ActiveVoice): void {
  for (const n of [e.source, e.filter, e.gain, e.lfo, e.lfoGain]) { if (n) { try { n.disconnect(); } catch { /* ignore */ } } }
}
function terminateVoice(e: ActiveVoice, nowSec: number, fadeSec: number, disconnect: boolean): void {
  if (!e.stopped) {
    e.stopped = true;
    const silence = e.audioStartSec > nowSec + 1e-6;
    const at = silence ? Math.max(nowSec, e.audioStartSec) : nowSec;
    const stopAt = silence ? at : at + Math.max(0.001, fadeSec) + 0.005;
    try {
      e.gain.gain.cancelScheduledValues(at);
      if (silence) e.gain.gain.setValueAtTime(GAIN_FLOOR, at);
      else { e.gain.gain.setValueAtTime(Math.max(GAIN_FLOOR, e.gain.gain.value), at); e.gain.gain.linearRampToValueAtTime(GAIN_FLOOR, at + Math.max(0.001, fadeSec)); }
    } catch { /* ignore closed AudioParam */ }
    try { e.source.stop(stopAt); } catch { /* ignore */ }
    if (e.lfo) { try { e.lfo.stop(stopAt); } catch { /* ignore */ } }
  }
  if (disconnect) disconnectVoice(e);
}

function buildVoiceGraph(ctx: AudioContext, buf: AudioBuffer, match: SoundFontZoneMatch, cmd: ScheduledNoteCommand, dest: AudioNode): ActiveVoice {
  const startSec = cmd.audioStartSec;
  const noteEnd = startSec + cmd.durationSec;
  const expr = SoundFontNoteExpression.forNote(cmd.timbre?.instrument ?? cmd.instrument, cmd.midiPitch, cmd.velocity, cmd.endVelocity, cmd.durationSec, cmd.timbre);
  const loop = SoundFontLoopBounds.resolveForBuffer(match, buf.sampleRate, buf.length, buf.duration);
  const relEnd = expr.releaseEndSec(startSec, cmd.durationSec);
  const source = ctx.createBufferSource();
  source.buffer = buf;
  source.playbackRate.setValueAtTime(match.playbackRate, startSec);
  if (loop.enabled) { source.loop = true; source.loopStart = loop.startSec; source.loopEnd = loop.endSec; }
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.setValueAtTime(expr.lpfQ, startSec);
  filter.frequency.setValueAtTime(expr.startCutoffHz, startSec);
  if (expr.shouldRampFilter()) filter.frequency.linearRampToValueAtTime(expr.endCutoffHz, noteEnd);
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
  if (noteEnd <= attackEnd) gain.gain.linearRampToValueAtTime(expr.startGain, noteEnd);
  else { gain.gain.linearRampToValueAtTime(expr.startGain, attackEnd); gain.gain.linearRampToValueAtTime(expr.endGain, noteEnd); }
  gain.gain.linearRampToValueAtTime(GAIN_FLOOR, relEnd);
  source.connect(filter); filter.connect(gain); gain.connect(dest);
  source.start(startSec); source.stop(relEnd + 0.005);
  if (lfo) { lfo.start(startSec); lfo.stop(relEnd + 0.005); }
  return { audioStartSec: startSec, source, filter, lfo, lfoGain, gain, stopped: false };
}

/** Lazy SoundEnginePlugin + VoiceRendererPort for local & hosted SF2/SF3 banks. */
export class SoundfontEngine implements SoundEnginePlugin, VoiceRendererPort {
  readonly id = "soundfont" as const;
  private readonly manifestPath: string;
  private readonly releaseFadeSec: number;
  private readonly maxConcurrentLoads: number;
  private readonly decodedSamples = new Map<string, AudioBuffer>();
  private readonly inFlightDecodes = new Map<string, InFlightDecode>();
  private readonly failedSamples = new Set<string>();
  private readonly activeVoices = new Map<string, ActiveVoice>();
  private sourceKey: string | null = null;
  private parsed: ParsedSoundFont | null = null;
  private catalog: SoundfontCatalog | null = null;
  private activeAbortController: AbortController | null = null;
  private active = false;
  private disposed = false;

  constructor(private readonly deps: SoundfontEngineDeps) {
    this.manifestPath = deps.manifestPath ?? DEFAULT_SOUNDFONT_MANIFEST_PATH;
    this.releaseFadeSec = deps.releaseFadeSec ?? DEFAULT_RELEASE_FADE_SEC;
    this.maxConcurrentLoads = Math.max(1, Math.floor(deps.maxConcurrentLoads ?? DEFAULT_MAX_CONCURRENT_DECODES));
  }

  activeVoiceCount(): number { return this.activeVoices.size; }
  getVoiceRenderer(): VoiceRendererPort { return this; }
  private nowSec(): number { return this.deps.audioSession.getAudioContext()?.currentTime ?? 0; }
  private guard(signal: AbortSignal): SoundEnginePluginActivateResult | null {
    return this.disposed ? fail("disposed", "SoundFont engine disposed") : signal.aborted ? fail("cancelled", "SoundFont activation cancelled") : null;
  }
  private notifyLocalMeta(meta: LocalSoundFontMetadata | null): void {
    try { this.deps.onLocalMetadataLoaded?.(meta); } catch { /* isolate */ }
  }

  async activate(options: SoundEnginePluginActivateOptions): Promise<SoundEnginePluginActivateResult> {
    const g0 = this.guard(options.signal);
    if (g0) return g0;
    this.failedSamples.clear();
    const progress = createProgress(options.onProgress);

    const bankErr = await this.resolveAndSwapBank(options.signal, progress.emit);
    if (bankErr) return bankErr;
    const g1 = this.guard(options.signal);
    if (g1) return g1;

    const ctx = this.deps.audioSession.getAudioContext();
    if (ctx && ctx.state === "closed") return fail("activation-failed", "AudioContext closed");
    const required = ctx ? this.collectRequired(options.events ?? [], options.partTimbres) : [];
    if (!ctx || required.length === 0) {
      if (progress.hwm() < 1) progress.emit({ phase: "asset", assetPath: this.sourceKey ?? this.manifestPath, loadedBytes: 1, totalBytes: 1, fraction: 1, fromCache: true });
      this.markActive();
      return { ok: true };
    }

    const pool = await this.prefetchMatches(required, ctx, options.signal, progress.hwm(), progress.emit);
    const g2 = this.guard(options.signal);
    if (g2) return g2;

    if (required.some((r) => this.decodedSamples.has(r.key))) {
      if (progress.hwm() < 1) progress.emit({ phase: "asset", assetPath: this.sourceKey ?? this.manifestPath, loadedBytes: required.length, totalBytes: required.length, fraction: 1, fromCache: false });
      this.markActive();
      return { ok: true };
    }
    return fail(pool.firstReason ?? "activation-failed", pool.firstDetail ?? "No SoundFont samples decoded");
  }

  scheduleNote(cmd: ScheduledNoteCommand): void {
    if (this.disposed || !this.active || !this.catalog || !this.parsed || !this.sourceKey) { this.deps.fallbackVoice.scheduleNote(cmd); return; }
    const instrument = cmd.timbre?.instrument ?? cmd.instrument;
    const match = this.catalog.resolve(instrument, cmd.midiPitch, cmd.velocity, cmd.timbre?.midiProgram);
    if (!match) { this.deps.fallbackVoice.scheduleNote(cmd); return; }
    const ctx = this.deps.audioSession.getAudioContext();
    if (!ctx || ctx.state === "closed") return;

    const key = cacheKeyFor(this.sourceKey, match);
    let buf = this.decodedSamples.get(key);
    if (!buf) {
      if (match.sample.isCompressed) {
        this.deps.fallbackVoice.scheduleNote(cmd);
        if (!this.failedSamples.has(key)) this.startBackgroundSf3(key, match.sample);
        return;
      }
      try { buf = decodeSf2Pcm(ctx, this.parsed.smplBytes, match); this.decodedSamples.set(key, buf); }
      catch { this.failedSamples.add(key); this.deps.fallbackVoice.scheduleNote(cmd); return; }
    }

    const inputs = this.deps.mixBus.getPartInputs(cmd.partId);
    const dest = inputs ? (instrument === "vocal" ? inputs.vocalInput : inputs.pianoInput) : this.deps.mixBus.getMasterNode();
    if (!dest) return;
    const prev = this.activeVoices.get(cmd.voiceId);
    if (prev) { terminateVoice(prev, ctx.currentTime, 0.002, true); this.activeVoices.delete(cmd.voiceId); }
    const entry = buildVoiceGraph(ctx, buf, match, cmd, dest);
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
    for (const [id, e] of Array.from(this.activeVoices.entries())) {
      if (e.audioStartSec < audioStartSec - 1e-6) continue;
      terminateVoice(e, now, 0.002, true); this.activeVoices.delete(id);
    }
  }
  fadeOutVoice(voiceId: string, atAudioSec: number, fadeSec: number): void {
    this.deps.fallbackVoice.fadeOutVoice(voiceId, atAudioSec, fadeSec);
    const e = this.activeVoices.get(voiceId); if (!e) return;
    terminateVoice(e, Math.max(this.nowSec(), atAudioSec), fadeSec, false); this.activeVoices.delete(voiceId);
  }
  stopAll(fadeOutSec: number): void {
    this.deps.fallbackVoice.stopAll(fadeOutSec);
    const now = this.nowSec();
    for (const e of this.activeVoices.values()) terminateVoice(e, now, fadeOutSec, false);
    this.activeVoices.clear();
  }
  deactivate(releaseFadeSec: number): void {
    this.active = false; this.activeAbortController?.abort(); this.activeAbortController = null; this.stopAll(releaseFadeSec);
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.active = false;
    this.activeAbortController?.abort(); this.activeAbortController = null;
    this.abortInFlight("disposed", "SoundFont engine disposed");
    const now = this.nowSec();
    for (const e of this.activeVoices.values()) terminateVoice(e, now, this.releaseFadeSec, true);
    this.activeVoices.clear(); this.decodedSamples.clear(); this.failedSamples.clear();
    this.sourceKey = null; this.parsed = null; this.catalog = null;
  }
  private markActive(): void { this.activeAbortController?.abort(); this.activeAbortController = new AbortController(); this.active = true; }

  private abortInFlight(reason: PluginFailureReason, detail: string): void {
    for (const e of this.inFlightDecodes.values()) {
      e.controller.abort();
      for (const w of Array.from(e.waiters)) { w.cleanup(); w.resolve(fail(reason, detail)); }
      e.waiters.clear();
    }
    this.inFlightDecodes.clear();
  }

  private async resolveAndSwapBank(
    signal: AbortSignal,
    emitProgress: (ev: SoundbankProgressEvent) => void
  ): Promise<SoundEnginePluginActivateResult | null> {
    const store = await this.deps.getLocalStore();
    const local = await store.load();
    const g = this.guard(signal);
    if (g) return g;

    let candidateKey: string;
    let rawBuffer: ArrayBuffer;
    if (local) {
      const m = local.metadata;
      candidateKey = `local:${m.name}:${m.bytes}:${m.updatedAt}`;
      this.notifyLocalMeta(m);
      if (candidateKey === this.sourceKey && this.catalog !== null) return null;
      rawBuffer = local.buffer;
    } else {
      this.notifyLocalMeta(null);
      const mr = await this.deps.soundbankLoader.loadManifest(this.manifestPath, {
        signal, engineId: "soundfont", bypassCache: true,
        onProgress: (ev) => emitProgress({ ...ev, fraction: ev.fraction === null ? null : ev.fraction * STAGE1_SHARE }),
      });
      if (!mr.ok) return fail(toFailureReason(mr.reason), mr.detail);
      if (mr.manifest.engineId !== "soundfont") return fail("invalid-manifest", "Manifest engineId is not 'soundfont'");
      const asset = pickAsset(mr.manifest.assets);
      if (!asset) return fail("invalid-manifest", "Manifest contains no .sf2 or .sf3 asset");
      candidateKey = `remote:${mr.manifest.packId}:${asset.id}:${asset.bytes}`;
      if (candidateKey === this.sourceKey && this.catalog !== null) return null;
      const ar = await this.deps.soundbankLoader.loadAsset(asset.path, {
        signal, engineId: "soundfont", expectedBytes: asset.bytes,
        onProgress: (ev) => emitProgress({ ...ev, fraction: ev.fraction === null ? null : STAGE1_SHARE + ev.fraction * (0.9 - STAGE1_SHARE) }),
      });
      if (!ar.ok) return fail(toFailureReason(ar.reason), ar.detail);
      rawBuffer = ar.buffer;
    }

    try {
      const nextParsed = parseSoundFont(rawBuffer);
      const nextCatalog = SoundfontCatalog.fromParsed(nextParsed);
      this.stopAll(this.releaseFadeSec);
      this.abortInFlight("cancelled", "SoundFont bank replaced");
      this.decodedSamples.clear();
      this.failedSamples.clear();
      this.sourceKey = candidateKey;
      this.parsed = nextParsed;
      this.catalog = nextCatalog;
      return null;
    } catch (err) {
      return fail("load-failed", err instanceof PlaybackDomainError ? err.message : "Failed to parse SoundFont");
    }
  }

  private collectRequired(events: readonly TimedEvent[], partTimbres?: readonly PartTimbrePlan[]) {
    if (!this.catalog || !this.sourceKey) return [];
    const byPart = new Map((partTimbres ?? []).map((t) => [t.partId, t]));
    const out = new Map<string, SoundFontZoneMatch>();
    for (const ev of events) {
      const t = byPart.get(ev.partId);
      const m = this.catalog.resolve(t?.instrument ?? ev.instrument, ev.midiPitch, ev.velocity, t?.midiProgram);
      if (m) { const k = cacheKeyFor(this.sourceKey, m); if (!out.has(k)) out.set(k, m); }
    }
    return Array.from(out.entries()).map(([key, match]) => ({ key, match }));
  }

  private async prefetchMatches(
    required: readonly { key: string; match: SoundFontZoneMatch }[],
    ctx: AudioContext,
    signal: AbortSignal,
    base: number,
    emitProgress: (ev: SoundbankProgressEvent) => void
  ): Promise<{ firstReason?: PluginFailureReason; firstDetail?: string }> {
    const smpl = this.parsed!.smplBytes;
    const sf3: { key: string; sample: SoundFontSampleHeader }[] = [];
    let firstReason: PluginFailureReason | undefined;
    let firstDetail: string | undefined;
    for (const item of required) {
      if (this.decodedSamples.has(item.key)) continue;
      if (item.match.sample.isCompressed) { sf3.push({ key: item.key, sample: item.match.sample }); continue; }
      try { this.decodedSamples.set(item.key, decodeSf2Pcm(ctx, smpl, item.match)); }
      catch (err) {
        this.failedSamples.add(item.key);
        firstReason ??= "activation-failed";
        firstDetail ??= err instanceof Error ? err.message : "SF2 PCM decode failed";
      }
    }
    if (sf3.length === 0) return { firstReason, firstDetail };

    let cursor = 0;
    let done = 0;
    const worker = async (): Promise<void> => {
      while (cursor < sf3.length && !this.disposed && !signal.aborted) {
        const target = sf3[cursor++]!;
        const res = await this.decodeSf3SingleFlight(target.key, target.sample, ctx, signal);
        done += 1;
        emitProgress({ phase: "asset", assetPath: target.sample.name || target.key, loadedBytes: done, totalBytes: sf3.length, fraction: base + (1 - base) * (done / sf3.length), fromCache: false });
        if (!res.ok && firstReason === undefined) { firstReason = res.reason; firstDetail = res.detail; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.maxConcurrentLoads, sf3.length) }, worker));
    return { firstReason, firstDetail };
  }

  private decodeSf3SingleFlight(key: string, sample: SoundFontSampleHeader, ctx: AudioContext, signal: AbortSignal): Promise<DecodeResult> {
    const g = this.guard(signal);
    if (g && !g.ok) return Promise.resolve(g);
    const cached = this.decodedSamples.get(key);
    if (cached) return Promise.resolve({ ok: true, buffer: cached });
    if (!this.parsed) return Promise.resolve(fail("load-failed", "SoundFont bank unloaded"));

    let entry = this.inFlightDecodes.get(key);
    if (!entry) {
      entry = { controller: new AbortController(), waiters: new Set() };
      this.inFlightDecodes.set(key, entry);
      const ae = entry;
      const expectedKey = this.sourceKey;
      // Copy isolated slice so shared parsed.smplBytes.buffer is never detached.
      const isolated = this.parsed.smplBytes.slice(sample.start, sample.end).buffer;
      const settle = (res: DecodeResult) => {
        if (this.inFlightDecodes.get(key) === ae) this.inFlightDecodes.delete(key);
        for (const w of Array.from(ae.waiters)) { w.cleanup(); w.resolve(res); }
        ae.waiters.clear();
      };
      void decodeVorbis(ctx, isolated, this.deps.decodeAudioData).then(
        (b) => {
          if (this.disposed || ae.controller.signal.aborted || this.sourceKey !== expectedKey) return fail("cancelled", "SF3 decode superseded");
          this.decodedSamples.set(key, b); this.failedSamples.delete(key);
          return { ok: true as const, buffer: b };
        },
        (err) => {
          if (!this.disposed && !ae.controller.signal.aborted && this.sourceKey === expectedKey) this.failedSamples.add(key);
          return fail("load-failed", err instanceof Error ? err.message : "SF3 decode failed");
        }
      ).then(settle);
    }

    const ae = entry;
    return new Promise<DecodeResult>((resolve) => {
      const onAbort = () => {
        w.cleanup(); ae.waiters.delete(w); resolve(fail("cancelled", "SF3 decode cancelled"));
        if (ae.waiters.size === 0) ae.controller.abort();
      };
      const w: DecodeWaiter = { resolve, cleanup: () => signal.removeEventListener("abort", onAbort) };
      signal.addEventListener("abort", onAbort, { once: true });
      ae.waiters.add(w);
    });
  }

  private startBackgroundSf3(key: string, sample: SoundFontSampleHeader): void {
    const c = this.activeAbortController;
    if (!c || c.signal.aborted || this.disposed) return;
    const ctx = this.deps.audioSession.getAudioContext();
    if (!ctx || ctx.state === "closed") return;
    void this.decodeSf3SingleFlight(key, sample, ctx, c.signal).catch(() => { /* contained */ });
  }
}
