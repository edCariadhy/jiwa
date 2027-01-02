import type {
  InstrumentKind, MixMode, MixState, StemExportPort, StemExportRequest, StemExportResult,
} from "../../contracts/playback";
import type { PartMixTarget, PlaybackPartRole, StageAcousticParams } from "../ports";
import { PlaybackDomainError } from "./errors";
import {
  DEFAULT_PART_MIX_POLICY, type FormantBandSpec, type PartProfile,
  StagePositionVO, getFormantBankSpec,
} from "./mixAndStage";
import { LoopWindow, TempoTrainerState } from "./tempoAndLoop";
import { velocityToBrightnessScale, velocityToMusicalGain } from "./studioExpression";
import {
  type AdsrTimingParams, BUILTIN_TIMBRE_PRESETS, type BrightnessFilterParams,
  type BuiltinTimbrePresetSpec, type OscWaveform, type SynthTimbreRecipe, type VibratoParams,
  type VowelFormantBand, type WarmthDetuneParams, computeAdsrTimings, computeBrightnessFilter,
  computeVibratoParams, computeWarmthDetune, resolveSynthTimbreRecipe,
} from "./timbrePresets";
import { ValidatedPlaybackPlan } from "./validatedPlan";

export type { StemExportPort, StemExportRequest, StemExportResult } from "../../contracts/playback";

export const DEFAULT_STEM_SAMPLE_RATE = 22050;
export const MIN_STEM_SAMPLE_RATE = 8000;
export const MAX_STEM_SAMPLE_RATE = 96000;
export const MAX_STEM_RELEASE_TAIL_SEC = 0.45;
export const MIN_EMPTY_STEM_FRAMES = 64;
export const STEM_PEAK_TARGET = 0.92;

const TWO_PI = Math.PI * 2;
const MIN_FILTER_HZ = 30;
const NYQUIST_RATIO = 0.45;
const SILENCE_EPSILON = 1e-6;
const MIN_RELEASE_SEC = 0.01;
const MIN_CLIPPED_NOTE_SEC = 1e-6;
const VALID_MIX_MODES: ReadonlySet<MixMode> = new Set(["full", "spotlight", "hard-solo", "missing-one"]);
const FAMILY_DEFAULT_PRESET: Readonly<Record<InstrumentKind, keyof typeof BUILTIN_TIMBRE_PRESETS>> = {
  vocal: "choir-aah", piano: "grand-piano", strings: "bowed-strings",
  woodwind: "clarinet", brass: "french-horn", organ: "pipe-organ",
};

interface SliceBounds { readonly startSec: number; readonly endSec: number; readonly scaledDurationSec: number; }
interface BandpassBiquad {
  readonly b0: number; readonly b2: number; readonly a1: number; readonly a2: number;
  readonly gain: number; z1: number; z2: number;
}

export interface SlicedRenderNote {
  readonly partId: string;
  readonly instrument: InstrumentKind;
  readonly midiPitch: number;
  readonly onsetSec: number;
  readonly durSec: number;
  readonly releaseSec: number;
  readonly velocity: number;
  readonly endVelocity: number;
  readonly mixTarget: PartMixTarget;
  readonly stage: StageAcousticParams;
  readonly recipe: SynthTimbreRecipe;
  readonly brightness: BrightnessFilterParams;
  readonly adsr: AdsrTimingParams;
  readonly warmth: WarmthDetuneParams;
  readonly vibrato: VibratoParams;
  readonly formants: readonly (VowelFormantBand | FormantBandSpec)[] | null;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function floatToInt16(sample: number): number {
  if (!Number.isFinite(sample)) return 0;
  const clamped = clamp(sample, -1, 1);
  return clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
}

function validateSampleRate(sampleRate: number): number {
  if (!Number.isInteger(sampleRate) || sampleRate < MIN_STEM_SAMPLE_RATE || sampleRate > MAX_STEM_SAMPLE_RATE) {
    throw new PlaybackDomainError(
      "ErrInvalidStemExport",
      `sampleRate must be an integer in [${MIN_STEM_SAMPLE_RATE}..${MAX_STEM_SAMPLE_RATE}], got ${String(sampleRate)}`
    );
  }
  return sampleRate;
}

function validateMixState(mix: MixState): MixState {
  if (!mix || typeof mix !== "object") {
    throw new PlaybackDomainError("ErrInvalidStemExport", "mix must be an object.");
  }
  if (!VALID_MIX_MODES.has(mix.mode)) {
    throw new PlaybackDomainError("ErrInvalidStemExport", `Invalid mix mode: ${String(mix.mode)}`);
  }
  if (!Array.isArray(mix.mutedPartIds)) {
    throw new PlaybackDomainError("ErrInvalidStemExport", "mix.mutedPartIds must be an array.");
  }
  if (mix.focusedPartId !== null && typeof mix.focusedPartId !== "string") {
    throw new PlaybackDomainError("ErrInvalidStemExport", "mix.focusedPartId must be a string or null.");
  }
  return mix;
}

function sampleWave(wave: OscWaveform, phase: number): number {
  if (wave === "sine") return Math.sin(TWO_PI * phase);
  if (wave === "triangle") return 4 * Math.abs(phase - 0.5) - 1;
  if (wave === "sawtooth") return 2 * phase - 1;
  return phase < 0.5 ? 1 : -1;
}

function createFormantBank(
  bands: readonly (VowelFormantBand | FormantBandSpec)[],
  sampleRate: number
): BandpassBiquad[] {
  const nyquistCap = NYQUIST_RATIO * sampleRate;
  return bands.map((band) => {
    const f = clamp(band.frequencyHz, MIN_FILTER_HZ, nyquistCap);
    const w0 = (TWO_PI * f) / sampleRate;
    const bAlpha = Math.sin(w0) / (2 * Math.max(0.5, band.q));
    const a0 = 1 + bAlpha;
    return {
      b0: bAlpha / a0, b2: -bAlpha / a0, a1: (-2 * Math.cos(w0)) / a0,
      a2: (1 - bAlpha) / a0, gain: band.gainLinear, z1: 0, z2: 0,
    };
  });
}

function stepFormantBank(bank: BandpassBiquad[], input: number): number {
  let sum = 0;
  for (let i = 0; i < bank.length; i++) {
    const f = bank[i]!;
    const out = f.b0 * input + f.z1;
    f.z1 = -f.a1 * out + f.z2;
    f.z2 = f.b2 * input - f.a2 * out;
    sum += out * f.gain;
  }
  return sum;
}

function resolveOfflineCutoffHz(note: SlicedRenderNote, velocity: number, sampleRate: number): number {
  const scaled = note.brightness.cutoffHz * velocityToBrightnessScale(velocity);
  return clamp(Math.min(scaled, note.stage.lpfHz), MIN_FILTER_HZ, NYQUIST_RATIO * sampleRate);
}

function computeAdsrGain(t: number, note: SlicedRenderNote): number {
  const startPeak = velocityToMusicalGain(note.velocity, 0.85);
  const endPeak = velocityToMusicalGain(note.endVelocity, 0.85);
  const sustainEnd = Math.max(0.0001, endPeak * note.recipe.sustainRatio);
  const attackSec = note.adsr.attackSec;
  if (t <= attackSec) return attackSec > 0 ? startPeak * (t / attackSec) : startPeak;
  if (t <= note.durSec) {
    return startPeak + (sustainEnd - startPeak) * ((t - attackSec) / Math.max(1e-6, note.durSec - attackSec));
  }
  const relProgress = (t - note.durSec) / note.releaseSec;
  return relProgress >= 1 ? 0 : sustainEnd * (1 - relProgress);
}

/**
 * Encodes equal-length stereo Float32 channels into a canonical 44-byte
 * little-endian 16-bit PCM RIFF/WAVE payload.
 */
export function encodeWav16(left: Float32Array, right: Float32Array, sampleRate: number): Uint8Array {
  const rate = validateSampleRate(sampleRate);
  if (left.length !== right.length) {
    throw new PlaybackDomainError(
      "ErrInvalidStemExport",
      `Stereo channel length mismatch: left=${left.length}, right=${right.length}`
    );
  }
  const frameCount = left.length;
  const dataBytes = frameCount * 4;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  for (let i = 0, offset = 44; i < frameCount; i++, offset += 4) {
    view.setInt16(offset, floatToInt16(left[i]!), true);
    view.setInt16(offset + 2, floatToInt16(right[i]!), true);
  }
  return new Uint8Array(buffer);
}

/**
 * Value Object encapsulating equal-length stereo Float32 accumulation,
 * NaN-safe peak normalization, and RIFF/WAVE serialization.
 */
export class StereoPcmBuffer {
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly frameCount: number;
  readonly sampleRate: number;

  private constructor(frameCount: number, sampleRate: number) {
    this.frameCount = frameCount;
    this.sampleRate = sampleRate;
    this.left = new Float32Array(frameCount);
    this.right = new Float32Array(frameCount);
  }

  static allocate(frameCount: number, sampleRate: number): StereoPcmBuffer {
    const rate = validateSampleRate(sampleRate);
    if (!Number.isInteger(frameCount) || frameCount < 0) {
      throw new PlaybackDomainError("ErrInvalidStemExport", `Invalid frameCount: ${String(frameCount)}`);
    }
    return new StereoPcmBuffer(frameCount, rate);
  }

  mixAt(frameIdx: number, leftVal: number, rightVal: number): void {
    if (frameIdx < 0 || frameIdx >= this.frameCount) return;
    this.left[frameIdx] = this.left[frameIdx]! + leftVal;
    this.right[frameIdx] = this.right[frameIdx]! + rightVal;
  }

  normalizePeak(targetPeak = STEM_PEAK_TARGET): number {
    let maxAbs = 0;
    for (let i = 0; i < this.frameCount; i++) {
      if (!Number.isFinite(this.left[i]!)) this.left[i] = 0;
      if (!Number.isFinite(this.right[i]!)) this.right[i] = 0;
      const lv = Math.abs(this.left[i]!);
      const rv = Math.abs(this.right[i]!);
      if (lv > maxAbs) maxAbs = lv;
      if (rv > maxAbs) maxAbs = rv;
    }
    if (maxAbs <= SILENCE_EPSILON) return 0;
    const scale = targetPeak / maxAbs;
    for (let i = 0; i < this.frameCount; i++) {
      this.left[i] = this.left[i]! * scale;
      this.right[i] = this.right[i]! * scale;
    }
    return targetPeak;
  }

  toWav16Bytes(): Uint8Array {
    return encodeWav16(this.left, this.right, this.sampleRate);
  }
}

/**
 * Self-validating Value Object parsing a StemExportRequest into immutable,
 * partId-keyed DSP rendering specifications.
 */
export class StemRenderSpec {
  readonly plan: ValidatedPlaybackPlan;
  readonly tempo: TempoTrainerState;
  readonly loopWin: LoopWindow | null;
  readonly sampleRate: number;
  private readonly profileByPart: ReadonlyMap<string, PartProfile>;
  private readonly mixByPart: ReadonlyMap<string, PartMixTarget>;
  private readonly stageByPart: ReadonlyMap<string, StageAcousticParams>;

  private constructor(
    plan: ValidatedPlaybackPlan,
    tempo: TempoTrainerState,
    loopWin: LoopWindow | null,
    sampleRate: number,
    profileByPart: ReadonlyMap<string, PartProfile>,
    mixByPart: ReadonlyMap<string, PartMixTarget>,
    stageByPart: ReadonlyMap<string, StageAcousticParams>
  ) {
    this.plan = plan;
    this.tempo = tempo;
    this.loopWin = loopWin;
    this.sampleRate = sampleRate;
    this.profileByPart = profileByPart;
    this.mixByPart = mixByPart;
    this.stageByPart = stageByPart;
  }

  static fromRequest(request: StemExportRequest): StemRenderSpec {
    if (!request || typeof request !== "object") {
      throw new PlaybackDomainError("ErrInvalidStemExport", "StemExportRequest must be an object.");
    }
    const sampleRate = validateSampleRate(request.sampleRate ?? DEFAULT_STEM_SAMPLE_RATE);
    const mix = validateMixState(request.mix);
    const plan = ValidatedPlaybackPlan.fromDTO(request.plan);
    const tempo = request.tempo !== undefined ? TempoTrainerState.fromDTO(request.tempo) : TempoTrainerState.default();
    const loopWin = request.loopBracket != null ? plan.resolveLoopWindow(request.loopBracket) : null;

    const profiles = plan.partProfiles();
    const profileByPart = new Map<string, PartProfile>();
    const stageByPart = new Map<string, StageAcousticParams>();
    const overrides = request.stagePositions;
    for (const profile of profiles) {
      profileByPart.set(profile.partId, profile);
      const hasOverride = overrides != null && Object.prototype.hasOwnProperty.call(overrides, profile.partId);
      const stageVo = hasOverride
        ? StagePositionVO.fromDTO(overrides[profile.partId]!)
        : StagePositionVO.defaultForRole(profile.role);
      stageByPart.set(profile.partId, stageVo.toAcousticParams());
    }

    const mixByPart = new Map<string, PartMixTarget>();
    for (const target of DEFAULT_PART_MIX_POLICY.computeTargets(profiles, mix)) {
      mixByPart.set(target.partId, target);
    }
    return new StemRenderSpec(plan, tempo, loopWin, sampleRate, profileByPart, mixByPart, stageByPart);
  }

  sliceBounds(): SliceBounds {
    const startSec = this.loopWin ? this.loopWin.startSec : 0;
    const endSec = this.loopWin ? this.loopWin.endSec : this.plan.totalDurationSec;
    return { startSec, endSec, scaledDurationSec: this.tempo.scaleDurationSec(Math.max(0, endSec - startSec)) };
  }

  resolveMixTarget(partId: string): PartMixTarget | undefined {
    return this.mixByPart.get(partId);
  }

  resolveStageParams(partId: string): StageAcousticParams {
    return this.stageByPart.get(partId) ?? StagePositionVO.defaultForRole("melody").toAcousticParams();
  }

  collectRenderableNotes(): readonly SlicedRenderNote[] {
    const bounds = this.sliceBounds();
    const notes: SlicedRenderNote[] = [];
    for (const ev of this.plan.events) {
      const mixTarget = this.resolveMixTarget(ev.partId);
      if (!mixTarget || mixTarget.partMixGain <= 0) continue;

      const rawStart = Math.max(0, ev.startSec + ev.timingOffsetUs / 1_000_000);
      const clippedStart = Math.max(rawStart, bounds.startSec);
      const clippedEnd = Math.min(Math.max(rawStart, rawStart + ev.durationSec), bounds.endSec);
      if (clippedEnd <= clippedStart + MIN_CLIPPED_NOTE_SEC) continue;

      const onsetSec = this.tempo.scaleDurationSec(clippedStart - bounds.startSec);
      const durSec = this.tempo.scaleDurationSec(clippedEnd - clippedStart);
      const freqHz = 440 * Math.pow(2, (ev.midiPitch - 69) / 12);
      const voice = this.resolveVoiceParams(ev.partId, ev.instrument, freqHz, durSec);
      const releaseSec = Math.min(MAX_STEM_RELEASE_TAIL_SEC, Math.max(MIN_RELEASE_SEC, voice.adsr.releaseSec));
      notes.push({
        partId: ev.partId, instrument: ev.instrument, midiPitch: ev.midiPitch, onsetSec, durSec,
        releaseSec, velocity: ev.velocity, endVelocity: ev.endVelocity, mixTarget,
        stage: this.resolveStageParams(ev.partId), ...voice,
      });
    }
    return notes;
  }

  computeFrameCount(notes: readonly SlicedRenderNote[]): number {
    const bounds = this.sliceBounds();
    let maxEndSec = bounds.scaledDurationSec;
    for (const note of notes) {
      const endSec = note.onsetSec + note.durSec + note.releaseSec;
      if (endSec > maxEndSec) maxEndSec = endSec;
    }
    const totalSec = notes.length > 0
      ? Math.min(bounds.scaledDurationSec + MAX_STEM_RELEASE_TAIL_SEC, maxEndSec)
      : bounds.scaledDurationSec;
    return Math.max(MIN_EMPTY_STEM_FRAMES, Math.ceil(totalSec * this.sampleRate));
  }

  private resolveVoiceParams(partId: string, instrument: InstrumentKind, freqHz: number, durSec: number) {
    const vo = this.plan.timbreProfileForPart(partId);
    if (vo) {
      return {
        recipe: vo.recipe(), brightness: vo.computeBrightnessFilter(freqHz),
        adsr: vo.computeAdsr(durSec), warmth: vo.computeWarmth(), vibrato: vo.computeVibrato(),
        formants: vo.dto.instrument === "vocal" ? vo.computeVowelFormants() : null,
      };
    }
    const preset: BuiltinTimbrePresetSpec = BUILTIN_TIMBRE_PRESETS[FAMILY_DEFAULT_PRESET[instrument]];
    const recipe = resolveSynthTimbreRecipe(preset.id, instrument);
    const role: PlaybackPartRole = this.profileByPart.get(partId)?.role ?? "melody";
    return {
      recipe, brightness: computeBrightnessFilter(freqHz, recipe, preset.brightnessPct),
      adsr: computeAdsrTimings(preset.attackMs, preset.releaseMs, durSec),
      warmth: computeWarmthDetune(recipe, preset.warmthPct),
      vibrato: computeVibratoParams(preset.vibratoDepthCents, preset.vibratoRateTenthsHz),
      formants: instrument === "vocal" ? getFormantBankSpec(role).bands : null,
    };
  }
}

export function synthesizeNoteIntoBuffer(buffer: StereoPcmBuffer, note: SlicedRenderNote): void {
  const sr = buffer.sampleRate;
  const startFrame = Math.floor(note.onsetSec * sr);
  const sampleCount = Math.ceil((note.durSec + note.releaseSec) * sr);
  const baseFreqHz = 440 * Math.pow(2, (note.midiPitch - 69) / 12);
  const osc2Ratio = Math.pow(2, note.warmth.detuneCents / 1200);
  const oscNorm = 1 + note.warmth.osc2Gain;
  const startCutoffHz = resolveOfflineCutoffHz(note, note.velocity, sr);
  const endCutoffHz = resolveOfflineCutoffHz(note, note.endVelocity, sr);
  const hasCutoffRamp = Math.abs(endCutoffHz - startCutoffHz) > 1 && note.durSec > 0;
  let lpAlpha = 1 - Math.exp((-TWO_PI * startCutoffHz) / sr);
  const formants = note.formants ? createFormantBank(note.formants, sr) : null;
  const panAngle = ((note.stage.pan + 1) * Math.PI) / 4;
  const leftPan = Math.cos(panAngle);
  const rightPan = Math.sin(panAngle);
  const baseGain = note.mixTarget.partMixGain * note.stage.depthGainLinear;
  const usePianoLead = note.instrument === "vocal" && note.mixTarget.pianoSendGain > 0;

  let p1 = 0, p2 = 0, lpState = 0;
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sr;
    if (hasCutoffRamp && (i & 31) === 0) {
      const progress = Math.min(1, t / note.durSec);
      const cutoffHz = startCutoffHz + (endCutoffHz - startCutoffHz) * progress;
      lpAlpha = 1 - Math.exp((-TWO_PI * cutoffHz) / sr);
    }
    const vibCents = note.vibrato.enabled ? note.vibrato.depthCents * Math.sin(TWO_PI * note.vibrato.rateHz * t) : 0;
    const instFreq = vibCents !== 0 ? baseFreqHz * Math.pow(2, vibCents / 1200) : baseFreqHz;
    const raw = (sampleWave(note.recipe.osc1, p1) + note.warmth.osc2Gain * sampleWave(note.recipe.osc2, p2)) / oscNorm;
    lpState += lpAlpha * (raw - lpState);
    const shaped = formants ? 0.35 * lpState + 0.65 * stepFormantBank(formants, raw) : lpState;
    const outSample = usePianoLead
      ? shaped * note.mixTarget.vocalSendGain + Math.exp(-t * 14) * note.mixTarget.pianoSendGain * 0.45 * sampleWave("triangle", p1)
      : shaped;
    const gain = baseGain * computeAdsrGain(t, note);
    buffer.mixAt(startFrame + i, outSample * gain * leftPan, outSample * gain * rightPan);
    p1 = (p1 + instFreq / sr) % 1;
    p2 = (p2 + (instFreq * osc2Ratio) / sr) % 1;
  }
}

export class PureStemExporter implements StemExportPort {
  renderStem(request: StemExportRequest): StemExportResult {
    const spec = StemRenderSpec.fromRequest(request);
    const notes = spec.collectRenderableNotes();
    const frameCount = spec.computeFrameCount(notes);
    const buffer = StereoPcmBuffer.allocate(frameCount, spec.sampleRate);
    for (const note of notes) synthesizeNoteIntoBuffer(buffer, note);
    const peakLinear = buffer.normalizePeak(STEM_PEAK_TARGET);
    return {
      wavBytes: buffer.toWav16Bytes(),
      sampleRate: spec.sampleRate,
      channels: 2,
      frameCount,
      durationSec: frameCount / spec.sampleRate,
      peakLinear,
    };
  }
}

export function renderStemWav(request: StemExportRequest): StemExportResult {
  return new PureStemExporter().renderStem(request);
}

export function createPureStemExporter(): StemExportPort {
  return new PureStemExporter();
}
