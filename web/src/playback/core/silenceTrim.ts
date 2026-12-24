export interface SilenceTrimConfig {
  readonly thresholdDb?: number;
  readonly maxTrimMs?: number;
  readonly rampInMs?: number;
}

export interface LoopContinuityResult {
  readonly ok: boolean;
  readonly delta: number;
  readonly startSample: number;
  readonly endSample: number;
}

const DEFAULT_THRESHOLD_DB = -54;
const DEFAULT_MAX_TRIM_MS = 45;
const DEFAULT_RAMP_IN_MS = 2;
const DEFAULT_MAX_LOOP_DISCONTINUITY = 0.005;

/**
 * Value Object representing a validated leading-silence trim & ramp-in window.
 */
export class TrimWindow {
  readonly trimSamples: number;
  readonly rampSamples: number;
  readonly sampleRate: number;
  readonly totalSourceSamples: number;

  constructor(
    trimSamples: number,
    rampSamples: number,
    sampleRate: number,
    totalSourceSamples: number
  ) {
    this.trimSamples = Math.max(0, Math.min(totalSourceSamples, Math.floor(trimSamples)));
    this.rampSamples = this.trimSamples > 0 ? Math.max(0, Math.floor(rampSamples)) : 0;
    this.sampleRate = sampleRate;
    this.totalSourceSamples = totalSourceSamples;
  }

  trimmedSampleCount(): number {
    return Math.max(0, this.totalSourceSamples - this.trimSamples);
  }

  trimmedDurationSec(): number {
    if (this.sampleRate <= 0) return 0;
    return this.trimmedSampleCount() / this.sampleRate;
  }

  /**
   * Produces a tightly aligned channel buffer with a linear fade-in ramp
   * when leading samples were trimmed, preventing zero-crossing clicks.
   */
  applyToChannel(source: Float32Array): Float32Array {
    const start = Math.min(this.trimSamples, source.length);
    const outLength = Math.max(0, source.length - start);
    const out = new Float32Array(outLength);
    if (outLength === 0) return out;

    out.set(source.subarray(start));

    if (start > 0 && this.rampSamples > 0) {
      const rampLen = Math.min(this.rampSamples, outLength);
      for (let i = 0; i < rampLen; i++) {
        out[i] = out[i]! * (i / rampLen);
      }
    }

    return out;
  }
}

/**
 * Pure PCM scan locating the first sample at or above thresholdDb (default -54 dBFS),
 * capped at maxTrimMs (default 45 ms), and computing a 2 ms ramp-in when trimmed.
 */
export function computeLeadingSilenceTrim(
  samples: Float32Array,
  sampleRate: number,
  cfg?: SilenceTrimConfig
): TrimWindow {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0 || samples.length === 0) {
    return new TrimWindow(0, 0, sampleRate > 0 ? sampleRate : 44100, samples.length);
  }

  const thresholdDb = cfg?.thresholdDb ?? DEFAULT_THRESHOLD_DB;
  const maxTrimMs = cfg?.maxTrimMs ?? DEFAULT_MAX_TRIM_MS;
  const rampInMs = cfg?.rampInMs ?? DEFAULT_RAMP_IN_MS;

  const thresholdLinear = Math.pow(10, thresholdDb / 20);
  const maxTrimSamples = Math.min(
    samples.length,
    Math.max(0, Math.floor((sampleRate * maxTrimMs) / 1000))
  );

  let firstActive = maxTrimSamples;
  for (let i = 0; i < maxTrimSamples; i++) {
    if (Math.abs(samples[i]!) >= thresholdLinear) {
      firstActive = i;
      break;
    }
  }

  const rampSamples =
    firstActive > 0 ? Math.max(1, Math.round((sampleRate * rampInMs) / 1000)) : 0;
  return new TrimWindow(firstActive, rampSamples, sampleRate, samples.length);
}

export function applyTrimAndRamp(source: Float32Array, trimWindow: TrimWindow): Float32Array {
  return trimWindow.applyToChannel(source);
}

/**
 * Pure DSP verification guard checking that a looped Vocal WAV exhibits
 * seamless zero-crossing continuity at its loop seam (|s[start] - s[end]| < maxDelta).
 */
export function verifyLoopContinuity(
  pcm: Float32Array,
  loopStart: number,
  loopEnd: number,
  maxDelta = DEFAULT_MAX_LOOP_DISCONTINUITY
): LoopContinuityResult {
  if (pcm.length < 2 || !Number.isInteger(loopStart) || !Number.isInteger(loopEnd)) {
    return { ok: false, delta: Number.POSITIVE_INFINITY, startSample: loopStart, endSample: loopEnd };
  }

  const startIdx = loopStart;
  const endIdx = loopEnd === pcm.length ? pcm.length - 1 : loopEnd;
  if (startIdx < 0 || endIdx <= startIdx || endIdx >= pcm.length) {
    return { ok: false, delta: Number.POSITIVE_INFINITY, startSample: startIdx, endSample: endIdx };
  }

  const a = pcm[startIdx]!;
  const b = pcm[endIdx]!;
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    return { ok: false, delta: Number.POSITIVE_INFINITY, startSample: startIdx, endSample: endIdx };
  }

  const delta = Math.abs(a - b);
  return {
    ok: delta < maxDelta,
    delta,
    startSample: startIdx,
    endSample: endIdx,
  };
}
