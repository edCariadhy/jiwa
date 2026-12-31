import type {
  InstrumentKind, StemExportPort, StemExportRequest, StemExportResult,
} from "../../contracts/playback";
import type {
  OfflineStereoIrPcm, OfflineStudioAssetResolverPort, OfflineStudioZonePcm,
  OfflineStudioZoneResolution, PlaybackQualityMode,
} from "../ports";
import { PlaybackDomainError } from "./errors";
import {
  MAX_STEM_RELEASE_TAIL_SEC, MAX_STEM_SAMPLE_RATE, MIN_STEM_SAMPLE_RATE, PureStemExporter,
  STEM_PEAK_TARGET, type SlicedRenderNote, StemRenderSpec, StereoPcmBuffer, synthesizeNoteIntoBuffer,
} from "./stemExporter";
import { type StudioBankCatalog, type StudioBankFamily, instrumentToStudioFamily } from "./studioBankCatalog";
import {
  DEFAULT_HALL_REVERB_WET_GAIN, STUDIO_FAMILY_REVERB_SENDS, StudioExpressionProfile,
  synthesizeFallbackHallIrSamples,
} from "./studioExpression";

export const DEFAULT_MAX_REVERB_TAIL_SEC = 1.25;

const TWO_PI = Math.PI * 2;
const MIN_FILTER_HZ = 30;
const NYQUIST_RATIO = 0.45;
const MIN_RELEASE_SEC = 0.01;
const IR_ENERGY_EPSILON = 1e-12;
const PIANO_FALLBACK_DECAY = 14;
const PIANO_FALLBACK_GAIN = 0.45;

export interface DecodedWav16Pcm {
  readonly sampleRate: number;
  readonly channels: 1 | 2;
  readonly frameCount: number;
  readonly left: Float32Array;
  readonly right: Float32Array;
}

export interface NaturalStemExporterOptions {
  readonly resolver?: OfflineStudioAssetResolverPort | null;
  readonly qualityMode?: PlaybackQualityMode;
  readonly reverbWetGain?: number;
  readonly maxReverbTailSec?: number;
}

interface ParsedWavChunks {
  readonly audioFormat: number;
  readonly channels: number;
  readonly sampleRate: number;
  readonly bitsPerSample: number;
  readonly dataOffset: number;
  readonly dataSize: number;
}

interface PreparedStereoIr {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly length: number;
}

type WavBytesMap = ReadonlyMap<string, Uint8Array> | Readonly<Record<string, Uint8Array>>;

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const clampInt = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, Math.trunc(v)));

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += String.fromCharCode(bytes[offset + i] ?? 0);
  return out;
}

function invalidStem(message: string): never {
  throw new PlaybackDomainError("ErrInvalidStemExport", message);
}

function toStudioFamily(target: InstrumentKind | StudioBankFamily): StudioBankFamily {
  if (target === "choir" || target === "woodwinds" || target === "percussion") return target;
  return instrumentToStudioFamily(target);
}

function parseWavChunks(bytes: Uint8Array): ParsedWavChunks {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 44) {
    invalidStem("WAV payload must be a Uint8Array of at least 44 bytes.");
  }
  if (asciiAt(bytes, 0, 4) !== "RIFF" || asciiAt(bytes, 8, 4) !== "WAVE") {
    invalidStem("WAV payload missing RIFF/WAVE header.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let audioFormat = 0, channels = 0, sampleRate = 0, bitsPerSample = 0;
  let hasFmt = false, dataOffset = -1, dataSize = 0;

  for (let offset = 12; offset + 8 <= bytes.byteLength; ) {
    const chunkId = asciiAt(bytes, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyOffset = offset + 8;
    if (bodyOffset + chunkSize > bytes.byteLength) {
      invalidStem(`WAV sub-chunk "${chunkId}" exceeds payload length.`);
    }
    if (chunkId === "fmt ") {
      if (chunkSize < 16) invalidStem("WAV fmt sub-chunk must be at least 16 bytes.");
      audioFormat = view.getUint16(bodyOffset, true);
      channels = view.getUint16(bodyOffset + 2, true);
      sampleRate = view.getUint32(bodyOffset + 4, true);
      bitsPerSample = view.getUint16(bodyOffset + 14, true);
      hasFmt = true;
    } else if (chunkId === "data") {
      dataOffset = bodyOffset;
      dataSize = chunkSize;
    }
    offset = bodyOffset + chunkSize + (chunkSize & 1);
  }
  if (!hasFmt || dataOffset < 0) invalidStem("WAV payload missing required fmt or data chunk.");
  return { audioFormat, channels, sampleRate, bitsPerSample, dataOffset, dataSize };
}

/** Decodes a mono or stereo little-endian PCM16 RIFF/WAVE payload into Float32 channels. */
export function decodeWav16Pcm(bytes: Uint8Array): DecodedWav16Pcm {
  const c = parseWavChunks(bytes);
  if (c.audioFormat !== 1) invalidStem(`Unsupported WAV format code: ${c.audioFormat}`);
  if (c.channels !== 1 && c.channels !== 2) invalidStem(`Unsupported WAV channel count: ${c.channels}`);
  if (c.bitsPerSample !== 16) invalidStem(`Unsupported WAV bit depth: ${c.bitsPerSample}`);
  if (!Number.isInteger(c.sampleRate) || c.sampleRate < MIN_STEM_SAMPLE_RATE || c.sampleRate > MAX_STEM_SAMPLE_RATE) {
    invalidStem(`WAV sampleRate out of [${MIN_STEM_SAMPLE_RATE}..${MAX_STEM_SAMPLE_RATE}]: ${c.sampleRate}`);
  }
  const blockAlign = c.channels * 2;
  if (c.dataSize <= 0 || c.dataSize % blockAlign !== 0) {
    invalidStem(`Invalid WAV data chunk size: ${c.dataSize}`);
  }
  const frameCount = c.dataSize / blockAlign;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  for (let i = 0, pos = c.dataOffset; i < frameCount; i++, pos += blockAlign) {
    const l = view.getInt16(pos, true) / 32768;
    left[i] = l;
    right[i] = c.channels === 2 ? view.getInt16(pos + 2, true) / 32768 : l;
  }
  return { sampleRate: c.sampleRate, channels: c.channels, frameCount, left, right };
}

/** Decodes a stereo PCM16 RIFF/WAVE impulse response payload. */
export function decodeStereoIrWav16(bytes: Uint8Array): OfflineStereoIrPcm {
  const decoded = decodeWav16Pcm(bytes);
  if (decoded.channels !== 2) {
    invalidStem(`Impulse response WAV must be stereo (2 channels), got ${decoded.channels}.`);
  }
  return { sampleRate: decoded.sampleRate, left: decoded.left, right: decoded.right };
}

function lookupWavBytes(source: WavBytesMap, file: string): Uint8Array | undefined {
  if (source instanceof Map) return source.get(file);
  return Object.prototype.hasOwnProperty.call(source, file)
    ? (source as Readonly<Record<string, Uint8Array>>)[file]
    : undefined;
}

/** Pure catalog-backed in-memory PCM16 zone and stereo IR resolver. */
export class InMemoryStudioPcmResolver implements OfflineStudioAssetResolverPort {
  private readonly zoneCache = new Map<string, OfflineStudioZonePcm | null>();
  private irDecoded = false;
  private irCache: OfflineStereoIrPcm | null = null;
  constructor(
    private readonly catalog: StudioBankCatalog,
    private readonly zoneWavBytesByFile: WavBytesMap,
    private readonly irWavBytes?: Uint8Array | null
  ) {}
  resolveZonePcm(instrument: InstrumentKind | StudioBankFamily, midiPitch: number): OfflineStudioZoneResolution | undefined {
    const family = toStudioFamily(instrument);
    if (!this.catalog.hasFamily(family)) return undefined;
    const mapping = this.catalog.mapFamilyMidi(family, midiPitch);
    const cacheKey = `${family}:${mapping.zone.file}`;
    let zone = this.zoneCache.get(cacheKey);
    if (zone === undefined) {
      const raw = lookupWavBytes(this.zoneWavBytesByFile, mapping.zone.file);
      if (!raw) { this.zoneCache.set(cacheKey, null); return undefined; }
      const decoded = decodeWav16Pcm(raw);
      const maxStart = Math.max(0, decoded.frameCount - 1);
      const loopStart = mapping.zone.loop && mapping.zone.loopStartSample !== null ? clampInt(mapping.zone.loopStartSample, 0, maxStart) : 0;
      const loopEnd = mapping.zone.loop && mapping.zone.loopEndSample !== null ? clampInt(mapping.zone.loopEndSample, loopStart + 1, decoded.frameCount) : decoded.frameCount;
      zone = {
        family, zoneId: mapping.zoneId, sampleRate: decoded.sampleRate, samples: decoded.left,
        loop: mapping.zone.loop && loopEnd > loopStart, loopStartSample: loopStart, loopEndSample: loopEnd,
      };
      this.zoneCache.set(cacheKey, zone);
    }
    return zone ? { zone, playbackRate: mapping.playbackRate } : undefined;
  }
  getImpulseResponsePcm(): OfflineStereoIrPcm | null {
    if (!this.irDecoded) { this.irCache = this.irWavBytes ? decodeStereoIrWav16(this.irWavBytes) : null; this.irDecoded = true; }
    return this.irCache;
  }
}

export function createInMemoryStudioPcmResolver(
  catalog: StudioBankCatalog,
  zoneWavBytesByFile: WavBytesMap,
  irWavBytes?: Uint8Array | null
): OfflineStudioAssetResolverPort {
  return new InMemoryStudioPcmResolver(catalog, zoneWavBytesByFile, irWavBytes);
}

function sampleZoneLinear(zone: OfflineStudioZonePcm, rawPos: number): number {
  const len = zone.samples.length;
  if (len === 0 || rawPos < 0) return 0;
  if (zone.loop && zone.loopEndSample > zone.loopStartSample) {
    const loopLen = zone.loopEndSample - zone.loopStartSample;
    const pos = rawPos >= zone.loopEndSample
      ? zone.loopStartSample + ((rawPos - zone.loopStartSample) % loopLen)
      : rawPos;
    const idx0 = Math.floor(pos);
    const frac = pos - idx0;
    const idx1 = idx0 + 1 >= zone.loopEndSample ? zone.loopStartSample : idx0 + 1;
    return zone.samples[idx0]! * (1 - frac) + zone.samples[idx1]! * frac;
  }
  if (rawPos >= len) return 0;
  const idx0 = Math.floor(rawPos);
  const frac = rawPos - idx0;
  const s1 = idx0 + 1 < len ? zone.samples[idx0 + 1]! : 0;
  return zone.samples[idx0]! * (1 - frac) + s1 * frac;
}

function computeStudioEnvelopeGain(
  t: number, durSec: number, attackSec: number, releaseSec: number, startGain: number, sustainEnd: number
): number {
  if (t <= attackSec) return attackSec > 0 ? startGain * (t / attackSec) : startGain;
  if (t <= durSec) return startGain + (sustainEnd - startGain) * ((t - attackSec) / Math.max(1e-6, durSec - attackSec));
  const rel = (t - durSec) / releaseSec;
  return rel >= 1 ? 0 : sustainEnd * (1 - rel);
}

function renderStudioNoteIntoBuffers(
  dryBuffer: StereoPcmBuffer,
  wetSendBuffer: StereoPcmBuffer | null,
  note: SlicedRenderNote,
  resolution: OfflineStudioZoneResolution,
  pianoResolution: OfflineStudioZoneResolution | undefined
): void {
  const sr = dryBuffer.sampleRate;
  const profile = StudioExpressionProfile.forInstrument(note.instrument);
  const releaseSec = Math.min(MAX_STEM_RELEASE_TAIL_SEC, Math.max(MIN_RELEASE_SEC, profile.computeReleaseSec()));
  const attackSec = profile.computeAttackSec(note.durSec);
  const startGain = profile.computeLinearGain(note.velocity);
  const sustainEnd = Math.max(0.0001, profile.computeLinearGain(note.endVelocity) * profile.sustainRatio);
  const cutoffHz = clamp(Math.min(profile.computeVelocityLpfHz(note.velocity, note.midiPitch), note.stage.lpfHz), MIN_FILTER_HZ, NYQUIST_RATIO * sr);
  const lpAlpha = 1 - Math.exp((-TWO_PI * cutoffHz) / sr);
  const reverbSend = STUDIO_FAMILY_REVERB_SENDS[instrumentToStudioFamily(note.instrument)];
  const panAngle = ((note.stage.pan + 1) * Math.PI) / 4;
  const leftPan = Math.cos(panAngle), rightPan = Math.sin(panAngle);
  const baseGain = note.mixTarget.partMixGain * note.stage.depthGainLinear;
  const baseStep = resolution.playbackRate * (resolution.zone.sampleRate / sr);
  const usePianoLead = note.instrument === "vocal" && note.mixTarget.pianoSendGain > 0;
  const pianoStep = pianoResolution ? pianoResolution.playbackRate * (pianoResolution.zone.sampleRate / sr) : 0;
  const pianoFreqHz = 440 * Math.pow(2, (note.midiPitch - 69) / 12);
  const startFrame = Math.floor(note.onsetSec * sr);
  const sampleCount = Math.ceil((note.durSec + releaseSec) * sr);

  let zonePos = 0, pianoPos = 0, pianoPhase = 0, lpState = 0;
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sr;
    const vibRatio = note.vibrato.enabled
      ? Math.pow(2, (note.vibrato.depthCents * Math.sin(TWO_PI * note.vibrato.rateHz * t)) / 1200)
      : 1;
    lpState += lpAlpha * (sampleZoneLinear(resolution.zone, zonePos) - lpState);
    let outSample = lpState;
    if (usePianoLead) {
      const cue = pianoResolution
        ? sampleZoneLinear(pianoResolution.zone, pianoPos)
        : Math.exp(-t * PIANO_FALLBACK_DECAY) * PIANO_FALLBACK_GAIN * (4 * Math.abs(pianoPhase - 0.5) - 1);
      outSample = lpState * note.mixTarget.vocalSendGain + cue * note.mixTarget.pianoSendGain;
      pianoPos += pianoStep;
      pianoPhase = (pianoPhase + pianoFreqHz / sr) % 1;
    }
    const gain = baseGain * computeStudioEnvelopeGain(t, note.durSec, attackSec, releaseSec, startGain, sustainEnd);
    const dl = outSample * gain * leftPan, dr = outSample * gain * rightPan;
    dryBuffer.mixAt(startFrame + i, dl, dr);
    if (wetSendBuffer && reverbSend > 0) wetSendBuffer.mixAt(startFrame + i, dl * reverbSend, dr * reverbSend);
    zonePos += baseStep * vibRatio;
  }
}

function renderFallbackNoteIntoBuffers(
  dryBuffer: StereoPcmBuffer,
  wetSendBuffer: StereoPcmBuffer | null,
  note: SlicedRenderNote
): void {
  const reverbSend = STUDIO_FAMILY_REVERB_SENDS[instrumentToStudioFamily(note.instrument)];
  if (!wetSendBuffer || reverbSend <= 0) {
    synthesizeNoteIntoBuffer(dryBuffer, note);
    return;
  }
  const sr = dryBuffer.sampleRate;
  const startFrame = Math.floor(note.onsetSec * sr);
  const noteFrames = Math.max(1, Math.ceil((note.durSec + note.releaseSec) * sr));
  const scratch = StereoPcmBuffer.allocate(noteFrames, sr);
  synthesizeNoteIntoBuffer(scratch, { ...note, onsetSec: 0 });
  for (let i = 0; i < noteFrames; i++) {
    const l = scratch.left[i]!, r = scratch.right[i]!;
    dryBuffer.mixAt(startFrame + i, l, r);
    wetSendBuffer.mixAt(startFrame + i, l * reverbSend, r * reverbSend);
  }
}

function resampleMonoLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate || input.length === 0) return input;
  const outLen = Math.max(1, Math.round(input.length * (toRate / fromRate)));
  const out = new Float32Array(outLen);
  const step = fromRate / toRate;
  for (let i = 0; i < outLen; i++) {
    const pos = i * step;
    const idx0 = Math.floor(pos), frac = pos - idx0;
    const s0 = input[idx0] ?? 0;
    const s1 = idx0 + 1 < input.length ? input[idx0 + 1]! : s0;
    out[i] = s0 * (1 - frac) + s1 * frac;
  }
  return out;
}

function prepareNormalizedStereoIr(
  resolver: OfflineStudioAssetResolverPort | null | undefined,
  sampleRate: number
): PreparedStereoIr {
  const raw = resolver?.getImpulseResponsePcm() ?? null;
  const srcL = raw ? resampleMonoLinear(raw.left, raw.sampleRate, sampleRate) : synthesizeFallbackHallIrSamples(sampleRate).left;
  const srcR = raw ? resampleMonoLinear(raw.right, raw.sampleRate, sampleRate) : synthesizeFallbackHallIrSamples(sampleRate).right;
  const length = Math.min(srcL.length, srcR.length);
  const left = new Float32Array(length), right = new Float32Array(length);
  let sumL2 = 0, sumR2 = 0;
  for (let i = 0; i < length; i++) {
    const l = Number.isFinite(srcL[i]!) ? srcL[i]! : 0;
    const r = Number.isFinite(srcR[i]!) ? srcR[i]! : 0;
    sumL2 += l * l;
    sumR2 += r * r;
  }
  const energy = 0.5 * (sumL2 + sumR2);
  if (!Number.isFinite(energy) || energy <= IR_ENERGY_EPSILON * IR_ENERGY_EPSILON) {
    return { left, right, length: 0 };
  }
  const normScale = 1 / Math.sqrt(energy);
  for (let i = 0; i < length; i++) {
    left[i] = (Number.isFinite(srcL[i]!) ? srcL[i]! : 0) * normScale;
    right[i] = (Number.isFinite(srcR[i]!) ? srcR[i]! : 0) * normScale;
  }
  return { left, right, length };
}

function nextPow2(value: number): number {
  let size = 1;
  while (size < value) size <<= 1;
  return size;
}

function fftInPlace(re: Float64Array, im: Float64Array, inverse: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!; re[i] = re[j]!; re[j] = tr;
      const ti = im[i]!; im[i] = im[j]!; im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, ang = (sign * TWO_PI) / len;
    const wLenR = Math.cos(ang), wLenI = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wR = 1, wI = 0;
      for (let j = 0; j < half; j++) {
        const a = i + j, b = a + half;
        const vr = re[b]! * wR - im[b]! * wI, vi = re[b]! * wI + im[b]! * wR;
        re[b] = re[a]! - vr; im[b] = im[a]! - vi;
        re[a] = re[a]! + vr; im[a] = im[a]! + vi;
        const nwr = wR * wLenR - wI * wLenI;
        wI = wR * wLenI + wI * wLenR; wR = nwr;
      }
    }
  }
  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) { re[i] = re[i]! * invN; im[i] = im[i]! * invN; }
  }
}

function convolveOverlapAdd(input: Float32Array, ir: Float32Array, irLen: number, outLen: number): Float32Array {
  const output = new Float32Array(outLen);
  if (irLen <= 0 || input.length === 0) return output;
  const fftSize = nextPow2(Math.max(2, irLen * 2));
  const blockSize = fftSize - irLen + 1;
  const irRe = new Float64Array(fftSize), irIm = new Float64Array(fftSize);
  for (let i = 0; i < irLen; i++) irRe[i] = ir[i]!;
  fftInPlace(irRe, irIm, false);

  const xRe = new Float64Array(fftSize), xIm = new Float64Array(fftSize);
  for (let pos = 0; pos < input.length; pos += blockSize) {
    xRe.fill(0); xIm.fill(0);
    const copyLen = Math.min(blockSize, input.length - pos);
    for (let i = 0; i < copyLen; i++) xRe[i] = input[pos + i]!;
    fftInPlace(xRe, xIm, false);
    for (let i = 0; i < fftSize; i++) {
      const xr = xRe[i]!, xi = xIm[i]!, hr = irRe[i]!, hi = irIm[i]!;
      xRe[i] = xr * hr - xi * hi; xIm[i] = xr * hi + xi * hr;
    }
    fftInPlace(xRe, xIm, true);
    const writeLen = Math.min(fftSize, outLen - pos);
    for (let i = 0; i < writeLen; i++) output[pos + i] = output[pos + i]! + xRe[i]!;
  }
  return output;
}

/**
 * Pure offline natural studio WAV stem exporter implementing StemExportPort.
 * Delegates directly to PureStemExporter when qualityMode is "fast-offline".
 */
export class NaturalStudioStemExporter implements StemExportPort {
  private readonly resolver: OfflineStudioAssetResolverPort | null;
  private readonly qualityMode: PlaybackQualityMode;
  private readonly reverbWetGain: number;
  private readonly maxReverbTailSec: number;
  private readonly fastExporter = new PureStemExporter();

  constructor(options: NaturalStemExporterOptions = {}) {
    this.resolver = options.resolver ?? null;
    this.qualityMode = options.qualityMode ?? "studio-samples";
    const wet = options.reverbWetGain ?? DEFAULT_HALL_REVERB_WET_GAIN;
    this.reverbWetGain = Number.isFinite(wet) ? clamp(wet, 0, 1) : DEFAULT_HALL_REVERB_WET_GAIN;
    const tail = options.maxReverbTailSec ?? DEFAULT_MAX_REVERB_TAIL_SEC;
    this.maxReverbTailSec = Number.isFinite(tail) && tail >= 0 ? tail : DEFAULT_MAX_REVERB_TAIL_SEC;
  }

  renderStem(request: StemExportRequest): StemExportResult {
    if (this.qualityMode === "fast-offline") return this.fastExporter.renderStem(request);
    const spec = StemRenderSpec.fromRequest(request);
    const notes = spec.collectRenderableNotes();
    const dryFrames = spec.computeFrameCount(notes);
    const useReverb = this.reverbWetGain > 0 && notes.length > 0;
    const ir = useReverb ? prepareNormalizedStereoIr(this.resolver, spec.sampleRate) : null;
    const reverbTailSec = ir && ir.length > 0 ? Math.min(this.maxReverbTailSec, ir.length / spec.sampleRate) : 0;
    const totalFrames = reverbTailSec > 0 ? dryFrames + Math.ceil(reverbTailSec * spec.sampleRate) : dryFrames;
    const dryBuffer = StereoPcmBuffer.allocate(totalFrames, spec.sampleRate);
    const wetSendBuffer = ir && ir.length > 0 ? StereoPcmBuffer.allocate(dryFrames, spec.sampleRate) : null;

    for (const note of notes) {
      const zoneRes = this.resolver?.resolveZonePcm(note.instrument, note.midiPitch);
      if (!zoneRes) {
        renderFallbackNoteIntoBuffers(dryBuffer, wetSendBuffer, note);
        continue;
      }
      const pianoRes = note.instrument === "vocal" && note.mixTarget.pianoSendGain > 0
        ? this.resolver?.resolveZonePcm("piano", note.midiPitch)
        : undefined;
      renderStudioNoteIntoBuffers(dryBuffer, wetSendBuffer, note, zoneRes, pianoRes);
    }

    if (!ir || !wetSendBuffer || ir.length === 0) {
      const peakLinear = dryBuffer.normalizePeak(STEM_PEAK_TARGET);
      return { wavBytes: dryBuffer.toWav16Bytes(), sampleRate: spec.sampleRate, channels: 2, frameCount: totalFrames, durationSec: totalFrames / spec.sampleRate, peakLinear };
    }
    const wetL = convolveOverlapAdd(wetSendBuffer.left, ir.left, ir.length, totalFrames);
    const wetR = convolveOverlapAdd(wetSendBuffer.right, ir.right, ir.length, totalFrames);
    for (let i = 0; i < totalFrames; i++) dryBuffer.mixAt(i, wetL[i]! * this.reverbWetGain, wetR[i]! * this.reverbWetGain);
    const peakLinear = dryBuffer.normalizePeak(STEM_PEAK_TARGET);
    return { wavBytes: dryBuffer.toWav16Bytes(), sampleRate: spec.sampleRate, channels: 2, frameCount: totalFrames, durationSec: totalFrames / spec.sampleRate, peakLinear };
  }
}

export const createNaturalStemExporter = (options?: NaturalStemExporterOptions): StemExportPort =>
  new NaturalStudioStemExporter(options);
export const renderNaturalStemWav = (request: StemExportRequest, options?: NaturalStemExporterOptions): StemExportResult =>
  new NaturalStudioStemExporter(options).renderStem(request);
