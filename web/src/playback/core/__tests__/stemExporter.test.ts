import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type {
  MeasureSpan,
  MixState,
  PartTimbrePlan,
  PlaybackPlan,
  PlayheadSpan,
  TimedEvent,
} from "../../../contracts/playback";
import {
  createPureStemExporter as barrelCreatePureStemExporter,
  encodeWav16 as barrelEncodeWav16,
  renderStemWav as barrelRenderStemWav,
} from "../../index";
import { PlaybackDomainError } from "../errors";
import {
  DEFAULT_STEM_SAMPLE_RATE,
  MAX_STEM_RELEASE_TAIL_SEC,
  MIN_EMPTY_STEM_FRAMES,
  createPureStemExporter,
  encodeWav16,
  renderStemWav,
} from "../stemExporter";

interface ParsedWav16 {
  readonly chunkId: string;
  readonly chunkSize: number;
  readonly format: string;
  readonly subchunk1Id: string;
  readonly subchunk1Size: number;
  readonly audioFormat: number;
  readonly channels: number;
  readonly sampleRate: number;
  readonly byteRate: number;
  readonly blockAlign: number;
  readonly bitsPerSample: number;
  readonly subchunk2Id: string;
  readonly dataBytes: number;
  readonly frameCount: number;
  readonly durationSec: number;
  readonly int16Samples: Int16Array;
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly rms: number;
  readonly leftRms: number;
  readonly rightRms: number;
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i] ?? 0);
  }
  return out;
}

function parseWav16(bytes: Uint8Array): ParsedWav16 {
  expect(bytes.byteLength).toBeGreaterThanOrEqual(44);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkId = asciiAt(bytes, 0, 4);
  const chunkSize = view.getUint32(4, true);
  const format = asciiAt(bytes, 8, 4);
  const subchunk1Id = asciiAt(bytes, 12, 4);
  const subchunk1Size = view.getUint32(16, true);
  const audioFormat = view.getUint16(20, true);
  const channels = view.getUint16(22, true);
  const sampleRate = view.getUint32(24, true);
  const byteRate = view.getUint32(28, true);
  const blockAlign = view.getUint16(32, true);
  const bitsPerSample = view.getUint16(34, true);
  const subchunk2Id = asciiAt(bytes, 36, 4);
  const dataBytes = view.getUint32(40, true);

  const sampleCount = dataBytes / 2;
  const frameCount = dataBytes / (channels * 2);
  const int16Samples = new Int16Array(sampleCount);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);

  let sumSq = 0;
  let leftSq = 0;
  let rightSq = 0;
  for (let i = 0; i < frameCount; i++) {
    const lRaw = view.getInt16(44 + i * 4, true);
    const rRaw = view.getInt16(44 + i * 4 + 2, true);
    int16Samples[i * 2] = lRaw;
    int16Samples[i * 2 + 1] = rRaw;
    const l = lRaw / 32768;
    const r = rRaw / 32768;
    left[i] = l;
    right[i] = r;
    leftSq += l * l;
    rightSq += r * r;
    sumSq += l * l + r * r;
  }

  return {
    chunkId,
    chunkSize,
    format,
    subchunk1Id,
    subchunk1Size,
    audioFormat,
    channels,
    sampleRate,
    byteRate,
    blockAlign,
    bitsPerSample,
    subchunk2Id,
    dataBytes,
    frameCount,
    durationSec: sampleRate > 0 ? frameCount / sampleRate : 0,
    int16Samples,
    left,
    right,
    rms: sampleCount > 0 ? Math.sqrt(sumSq / sampleCount) : 0,
    leftRms: frameCount > 0 ? Math.sqrt(leftSq / frameCount) : 0,
    rightRms: frameCount > 0 ? Math.sqrt(rightSq / frameCount) : 0,
  };
}

function diffRms(a: ParsedWav16, b: ParsedWav16): number {
  const frames = Math.min(a.frameCount, b.frameCount);
  if (frames === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < frames; i++) {
    const dl = a.left[i]! - b.left[i]!;
    const dr = a.right[i]! - b.right[i]!;
    sumSq += dl * dl + dr * dr;
  }
  return Math.sqrt(sumSq / (frames * 2));
}

function buildMeasureSpans(barCount: number, barDurationSec = 2.5): MeasureSpan[] {
  const spans: MeasureSpan[] = [];
  for (let i = 0; i < barCount; i++) {
    spans.push({
      measureId: `m${i + 1}`,
      measureIndex: i,
      measureNumber: i + 1,
      startBeat: { num: i * 4, den: 1 },
      durationBeat: { num: 4, den: 1 },
      startSec: i * barDurationSec,
      durationSec: barDurationSec,
      beatDurationSec: barDurationSec / 4,
    });
  }
  return spans;
}

function makeVocalTimbre(
  partId: string,
  overrides: Partial<PartTimbrePlan> = {}
): PartTimbrePlan {
  return {
    partId,
    presetId: "choir-aah",
    basePresetId: "choir-aah",
    instrument: "vocal",
    midiProgram: 53,
    brightnessPct: 58,
    attackMs: 45,
    releaseMs: 260,
    vibratoDepthCents: 12,
    vibratoRateTenthsHz: 52,
    warmthPct: 62,
    vowelMorphPct: 67,
    ...overrides,
  };
}

function makeEvent(
  eventId: string,
  partId: string,
  midiPitch: number,
  startSec: number,
  durationSec: number,
  timingOffsetUs = 0,
  measureId = "m1"
): TimedEvent {
  return {
    eventId,
    partId,
    staffId: `st_${partId}`,
    voiceSlot: 0,
    measureId,
    instrument: "vocal",
    startBeat: { num: Math.round(startSec * 4), den: 1 },
    durationBeat: { num: Math.max(1, Math.round(durationSec * 4)), den: 1 },
    startSec,
    durationSec,
    timingOffsetUs,
    midiPitch,
    velocity: 92,
    endVelocity: 84,
  };
}

function buildSatbPlan(options?: {
  barCount?: number;
  includeTimbres?: boolean;
  timbreOverrides?: Partial<PartTimbrePlan>;
}): PlaybackPlan {
  const barCount = options?.barCount ?? 2;
  const barDurationSec = 2.5; // 96 BPM in 4/4
  const totalDurationSec = barCount * barDurationSec;
  const measureSpans = buildMeasureSpans(barCount, barDurationSec);
  const parts: readonly { partId: string; pitch: number }[] = [
    { partId: "p_soprano", pitch: 72 }, // C5
    { partId: "p_alto", pitch: 67 },    // G4
    { partId: "p_tenor", pitch: 64 },   // E4
    { partId: "p_bass", pitch: 48 },    // C3
  ];

  const events: TimedEvent[] = [];
  const playheadSpans: PlayheadSpan[] = [];
  for (let m = 0; m < barCount; m++) {
    const startSec = m * barDurationSec;
    for (const part of parts) {
      const eventId = `ev_${part.partId}_m${m + 1}`;
      const pitchShift = m % 2 === 1 ? 2 : 0;
      events.push(
        makeEvent(eventId, part.partId, part.pitch + pitchShift, startSec, barDurationSec, 0, `m${m + 1}`)
      );
      playheadSpans.push({
        eventId,
        partId: part.partId,
        staffId: `st_${part.partId}`,
        measureId: `m${m + 1}`,
        startBeat: { num: m * 4, den: 1 },
        durationBeat: { num: 4, den: 1 },
        startSec,
        durationSec: barDurationSec,
      });
    }
  }
  events.sort((a, b) => a.startSec - b.startSec);

  const plan: PlaybackPlan = {
    scoreRevision: 1,
    tempoBpm: 96,
    totalDurationBeat: { num: barCount * 4, den: 1 },
    totalDurationSec,
    events,
    playheadSpans,
    measureSpans,
  };

  if (options?.includeTimbres !== false) {
    return {
      ...plan,
      partTimbres: parts.map((p) => makeVocalTimbre(p.partId, options?.timbreOverrides)),
    };
  }
  return plan;
}

function buildSsaattbbPlan(): PlaybackPlan {
  const barDurationSec = 2.5;
  const parts: readonly { partId: string; pitch: number }[] = [
    { partId: "p_s1", pitch: 76 }, // E5
    { partId: "p_s2", pitch: 71 }, // B4
    { partId: "p_a1", pitch: 67 }, // G4
    { partId: "p_a2", pitch: 64 }, // E4
    { partId: "p_t1", pitch: 62 }, // D4
    { partId: "p_t2", pitch: 57 }, // A3
    { partId: "p_b1", pitch: 52 }, // E3
    { partId: "p_b2", pitch: 45 }, // A2
  ];
  const events: TimedEvent[] = parts.map((p) =>
    makeEvent(`ev_${p.partId}`, p.partId, p.pitch, 0, barDurationSec)
  );
  const playheadSpans: PlayheadSpan[] = parts.map((p) => ({
    eventId: `ev_${p.partId}`,
    partId: p.partId,
    staffId: `st_${p.partId}`,
    measureId: "m1",
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 4, den: 1 },
    startSec: 0,
    durationSec: barDurationSec,
  }));
  return {
    scoreRevision: 1,
    tempoBpm: 96,
    totalDurationBeat: { num: 4, den: 1 },
    totalDurationSec: barDurationSec,
    partTimbres: parts.map((p) => makeVocalTimbre(p.partId)),
    events,
    playheadSpans,
    measureSpans: buildMeasureSpans(1, barDurationSec),
  };
}

function expectInvalidStemExport(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(PlaybackDomainError);
  expect((caught as PlaybackDomainError).code).toBe("ErrInvalidStemExport");
}

function assertValidHeader(wav: ParsedWav16, expectedRate = DEFAULT_STEM_SAMPLE_RATE): void {
  expect(wav.chunkId).toBe("RIFF");
  expect(wav.format).toBe("WAVE");
  expect(wav.subchunk1Id).toBe("fmt ");
  expect(wav.subchunk1Size).toBe(16);
  expect(wav.audioFormat).toBe(1);
  expect(wav.channels).toBe(2);
  expect(wav.sampleRate).toBe(expectedRate);
  expect(wav.byteRate).toBe(expectedRate * 4);
  expect(wav.blockAlign).toBe(4);
  expect(wav.bitsPerSample).toBe(16);
  expect(wav.subchunk2Id).toBe("data");
  expect(wav.chunkSize).toBe(36 + wav.dataBytes);
}

function assertSameBytes(actual: Uint8Array, expected: Uint8Array): void {
  expect(actual.byteLength).toBe(expected.byteLength);
  for (let i = 0; i < expected.byteLength; i += 1) {
    if (actual[i] !== expected[i]) {
      throw new Error(`Byte mismatch at index ${i}: expected ${expected[i]}, got ${actual[i]}`);
    }
  }
}

describe("AC-1: pure RIFF/WAVE PCM16 encoder & contract purity (FX-01a..c)", () => {
  it("FX-01a: encodes canonical 44-byte little-endian stereo PCM16 RIFF/WAVE header and exact samples", () => {
    const left = new Float32Array([0, 0.5, -0.5, 1]);
    const right = new Float32Array([0, -0.5, 0.5, -1]);
    const bytes = encodeWav16(left, right, 22050);

    expect(bytes.byteLength).toBe(60);
    const wav = parseWav16(bytes);
    assertValidHeader(wav, 22050);
    expect(wav.chunkSize).toBe(52);
    expect(wav.dataBytes).toBe(16);
    expect(wav.frameCount).toBe(4);
    expect(Array.from(wav.int16Samples)).toEqual([
      0, 0, 16384, -16384, -16384, 16384, 32767, -32768,
    ]);

    expectInvalidStemExport(() =>
      encodeWav16(new Float32Array([0, 0.2]), new Float32Array([0]), 22050)
    );
  });

  it("FX-01b: clamps non-finite samples to 0 and overflows to int16 bounds without wraparound", () => {
    const left = new Float32Array([Number.NaN, Number.POSITIVE_INFINITY, 2.5]);
    const right = new Float32Array([Number.NEGATIVE_INFINITY, -2.5, 0]);
    const bytes = encodeWav16(left, right, 22050);

    const wav = parseWav16(bytes);
    assertValidHeader(wav, 22050);
    expect(wav.frameCount).toBe(3);
    expect(Array.from(wav.int16Samples)).toEqual([0, 0, 0, -32768, 32767, 0]);
  });

  it("FX-01c: exposes StemExportPort factory, barrel exports, and oracle contract tokens under 500 LOC", () => {
    const plan = buildSatbPlan();
    const request = {
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] } as MixState,
      sampleRate: 22050,
    };

    const direct = renderStemWav(request);
    const viaPort = createPureStemExporter().renderStem(request);
    const viaBarrel = barrelCreatePureStemExporter().renderStem(request);

    expect(barrelEncodeWav16).toBe(encodeWav16);
    expect(barrelRenderStemWav).toBe(renderStemWav);
    assertSameBytes(viaPort.wavBytes, direct.wavBytes);
    assertSameBytes(viaBarrel.wavBytes, direct.wavBytes);

    const sourcePath = path.resolve(__dirname, "../stemExporter.ts");
    const source = fs.readFileSync(sourcePath, "utf8");
    const lineCount = source.split("\n").length;
    expect(lineCount).toBeLessThanOrEqual(500);
    for (const token of [
      "RIFF",
      "WAVE",
      "full",
      "spotlight",
      "hard-solo",
      "missing-one",
      "encodeWav16",
      "renderStemWav",
    ]) {
      expect(source).toContain(token);
    }
  });
});

describe("AC-2: multi-mode stem synthesis & isolation (FX-02a..g)", () => {
  it("FX-02a: renders audible full SATB stereo WAV with headroom <= 0.95", () => {
    const result = renderStemWav({
      plan: buildSatbPlan(),
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      sampleRate: 22050,
    });
    const wav = parseWav16(result.wavBytes);
    assertValidHeader(wav, 22050);
    expect(result.channels).toBe(2);
    expect(result.sampleRate).toBe(22050);
    expect(result.peakLinear).toBeLessThanOrEqual(0.95);
    expect(result.peakLinear).toBeGreaterThan(0.5);
    expect(wav.rms).toBeGreaterThan(0.003);
  });

  it("FX-02b: isolates Soprano and Bass in hard-solo mode (diffRms > 0.005)", () => {
    const plan = buildSatbPlan();
    const soprano = renderStemWav({
      plan,
      mix: { mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] },
    });
    const bass = renderStemWav({
      plan,
      mix: { mode: "hard-solo", focusedPartId: "p_bass", mutedPartIds: [] },
    });
    const sWav = parseWav16(soprano.wavBytes);
    const bWav = parseWav16(bass.wavBytes);
    expect(sWav.rms).toBeGreaterThan(0.003);
    expect(bWav.rms).toBeGreaterThan(0.003);
    expect(diffRms(sWav, bWav)).toBeGreaterThan(0.005);
  });

  it("FX-02c: renders spotlight mode measurably distinct from full and hard-solo", () => {
    const plan = buildSatbPlan();
    const full = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      }).wavBytes
    );
    const solo = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] },
      }).wavBytes
    );
    const spotlight = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "spotlight", focusedPartId: "p_soprano", mutedPartIds: [] },
      }).wavBytes
    );
    assertValidHeader(spotlight, 22050);
    expect(spotlight.rms).toBeGreaterThan(0.003);
    expect(diffRms(spotlight, full)).toBeGreaterThan(0.003);
    expect(diffRms(spotlight, solo)).toBeGreaterThan(0.003);
  });

  it("FX-02d: renders missing-one mode measurably distinct from full and hard-solo", () => {
    const plan = buildSatbPlan();
    const full = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      }).wavBytes
    );
    const solo = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] },
      }).wavBytes
    );
    const missing = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "missing-one", focusedPartId: "p_soprano", mutedPartIds: [] },
      }).wavBytes
    );
    assertValidHeader(missing, 22050);
    expect(missing.rms).toBeGreaterThan(0.003);
    expect(diffRms(missing, full)).toBeGreaterThan(0.003);
    expect(diffRms(missing, solo)).toBeGreaterThan(0.003);
  });

  it("FX-02e: falls back cleanly to built-in family timbre presets when partTimbres is omitted", () => {
    const result = renderStemWav({
      plan: buildSatbPlan({ includeTimbres: false }),
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
    });
    const wav = parseWav16(result.wavBytes);
    assertValidHeader(wav, 22050);
    expect(wav.rms).toBeGreaterThan(0.003);
    expect(result.peakLinear).toBeLessThanOrEqual(0.95);
  });

  it("FX-02f: honors asymmetric stagePositions via constant-power stereo panning", () => {
    const plan = buildSatbPlan();
    const leftRes = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] },
        stagePositions: { p_soprano: { x: 0.05, y: 0.1 } },
      }).wavBytes
    );
    const rightRes = parseWav16(
      renderStemWav({
        plan,
        mix: { mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] },
        stagePositions: { p_soprano: { x: 0.95, y: 0.1 } },
      }).wavBytes
    );
    expect(leftRes.leftRms).toBeGreaterThan(leftRes.rightRms * 2);
    expect(rightRes.rightRms).toBeGreaterThan(rightRes.leftRms * 2);
  });

  it("FX-02g: produces byte-for-byte identical wavBytes on repeated calls and rejects invalid mix", () => {
    const plan = buildSatbPlan();
    const request = {
      plan,
      mix: { mode: "spotlight", focusedPartId: "p_alto", mutedPartIds: ["p_bass"] } as MixState,
      sampleRate: 22050,
    };
    const first = renderStemWav(request);
    const second = renderStemWav(request);
    assertSameBytes(second.wavBytes, first.wavBytes);

    expectInvalidStemExport(() =>
      renderStemWav({
        plan,
        mix: { mode: "bogus" as MixState["mode"], focusedPartId: null, mutedPartIds: [] },
      })
    );
    expectInvalidStemExport(() =>
      renderStemWav({
        plan,
        mix: { mode: "full", focusedPartId: null, mutedPartIds: "not-an-array" as unknown as string[] },
      })
    );
  });
});

describe("AC-3: loop slicing, tempo scaling, divisi isolation & safety (FX-03a..g)", () => {
  it("FX-03a: slices 4-bar score to loop bars 1-2 with release tail capped at 0.45s", () => {
    const result = renderStemWav({
      plan: buildSatbPlan({ barCount: 4 }),
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      loopBracket: { startMeasureIndex: 0, endMeasureIndex: 1 },
      sampleRate: 22050,
    });
    const wav = parseWav16(result.wavBytes);
    assertValidHeader(wav, 22050);
    expect(result.durationSec).toBeGreaterThanOrEqual(5.0);
    expect(result.durationSec).toBeLessThanOrEqual(5.0 + MAX_STEM_RELEASE_TAIL_SEC + 0.001);
    expect(wav.durationSec).toBeLessThanOrEqual(5.0 + MAX_STEM_RELEASE_TAIL_SEC + 0.001);
  });

  it("FX-03b: clamps negative beat-0 humanization to >= 0 and clips straddling notes cleanly", () => {
    const measureSpans = buildMeasureSpans(4, 2.5);
    const plan: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 96,
      totalDurationBeat: { num: 16, den: 1 },
      totalDurationSec: 10.0,
      partTimbres: [makeVocalTimbre("p_soprano")],
      events: [
        makeEvent("ev_neg", "p_soprano", 72, 0, 1.5, -5000, "m1"),
        makeEvent("ev_straddle_start", "p_soprano", 74, 2.0, 1.5, 0, "m1"),
        makeEvent("ev_straddle_end", "p_soprano", 76, 6.5, 2.0, 0, "m3"),
      ],
      playheadSpans: [
        {
          eventId: "sp_all",
          partId: "p_soprano",
          staffId: "st_p_soprano",
          measureId: "m1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 16, den: 1 },
          startSec: 0,
          durationSec: 10.0,
        },
      ],
      measureSpans,
    };

    const fullSlice = renderStemWav({
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      loopBracket: { startMeasureIndex: 1, endMeasureIndex: 2 }, // [2.5s .. 7.5s]
    });
    const beatZero = renderStemWav({
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      loopBracket: { startMeasureIndex: 0, endMeasureIndex: 0 }, // [0s .. 2.5s]
    });

    const sWav = parseWav16(fullSlice.wavBytes);
    const zWav = parseWav16(beatZero.wavBytes);
    assertValidHeader(sWav, 22050);
    assertValidHeader(zWav, 22050);
    expect(sWav.rms).toBeGreaterThan(0.003);
    expect(zWav.rms).toBeGreaterThan(0.003);
    expect(fullSlice.durationSec).toBeLessThanOrEqual(5.0 + MAX_STEM_RELEASE_TAIL_SEC + 0.001);
  });

  it("FX-03c: scales loop duration inversely with tempo trainer rate (75% > 1.20x 100%)", () => {
    const plan = buildSatbPlan({ barCount: 4 });
    const at100 = renderStemWav({
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      loopBracket: { startMeasureIndex: 0, endMeasureIndex: 1 },
      tempo: { rateBps: 10000, rampStepBps: 0 },
    });
    const at75 = renderStemWav({
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      loopBracket: { startMeasureIndex: 0, endMeasureIndex: 1 },
      tempo: { rateBps: 7500, rampStepBps: 0 },
    });
    expect(at75.durationSec).toBeGreaterThan(at100.durationSec * 1.2);
    expect(parseWav16(at100.wavBytes).rms).toBeGreaterThan(0.003);
    expect(parseWav16(at75.wavBytes).rms).toBeGreaterThan(0.003);
  });

  it("FX-03d: isolates SSAATTBB divisi parts strictly by partId without role collision", () => {
    const plan = buildSsaattbbPlan();
    const s1 = parseWav16(
      renderStemWav({ plan, mix: { mode: "hard-solo", focusedPartId: "p_s1", mutedPartIds: [] } }).wavBytes
    );
    const s2 = parseWav16(
      renderStemWav({ plan, mix: { mode: "hard-solo", focusedPartId: "p_s2", mutedPartIds: [] } }).wavBytes
    );
    const t1 = parseWav16(
      renderStemWav({ plan, mix: { mode: "hard-solo", focusedPartId: "p_t1", mutedPartIds: [] } }).wavBytes
    );
    const t2 = parseWav16(
      renderStemWav({ plan, mix: { mode: "hard-solo", focusedPartId: "p_t2", mutedPartIds: [] } }).wavBytes
    );
    expect(s1.rms).toBeGreaterThan(0.003);
    expect(s2.rms).toBeGreaterThan(0.003);
    expect(t1.rms).toBeGreaterThan(0.003);
    expect(t2.rms).toBeGreaterThan(0.003);
    expect(diffRms(s1, s2)).toBeGreaterThan(0.005);
    expect(diffRms(t1, t2)).toBeGreaterThan(0.005);
  });

  it("FX-03e: emits >= 64 zero-filled stereo frames with peakLinear 0 for empty and rest-only slices", () => {
    const emptyPlan: PlaybackPlan = {
      scoreRevision: 0,
      tempoBpm: 96,
      totalDurationBeat: { num: 0, den: 1 },
      totalDurationSec: 0,
      events: [],
      playheadSpans: [],
      measureSpans: [],
    };
    const emptyRes = renderStemWav({
      plan: emptyPlan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
    });
    const emptyWav = parseWav16(emptyRes.wavBytes);
    assertValidHeader(emptyWav, 22050);
    expect(emptyRes.frameCount).toBeGreaterThanOrEqual(MIN_EMPTY_STEM_FRAMES);
    expect(emptyWav.dataBytes).toBeGreaterThanOrEqual(256);
    expect(emptyRes.peakLinear).toBe(0);
    expect(emptyWav.rms).toBe(0);

    const restOnlyPlan: PlaybackPlan = {
      scoreRevision: 1,
      tempoBpm: 96,
      totalDurationBeat: { num: 8, den: 1 },
      totalDurationSec: 5.0,
      events: [],
      playheadSpans: [
        {
          eventId: "rest_1",
          partId: "p_soprano",
          staffId: "st_s",
          measureId: "m1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 8, den: 1 },
          startSec: 0,
          durationSec: 5.0,
        },
      ],
      measureSpans: buildMeasureSpans(2, 2.5),
    };
    const restRes = renderStemWav({
      plan: restOnlyPlan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
    });
    const restWav = parseWav16(restRes.wavBytes);
    assertValidHeader(restWav, 22050);
    expect(restRes.frameCount).toBeGreaterThanOrEqual(MIN_EMPTY_STEM_FRAMES);
    expect(restRes.peakLinear).toBe(0);
    expect(restWav.rms).toBe(0);
  });

  it("FX-03f: clamps brightness and vocal formant filters safely below Nyquist at 8000 Hz", () => {
    const brightPlan = buildSatbPlan({
      barCount: 1,
      timbreOverrides: { vowelMorphPct: 100, brightnessPct: 100, presetId: "choir-eeh", basePresetId: "choir-eeh" },
    });
    const result = renderStemWav({
      plan: brightPlan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      sampleRate: 8000,
    });
    const wav = parseWav16(result.wavBytes);
    assertValidHeader(wav, 8000);
    expect(Number.isFinite(wav.rms)).toBe(true);
    expect(wav.rms).toBeGreaterThan(0.003);
    expect(result.peakLinear).toBeLessThanOrEqual(0.95);
    for (let i = 0; i < wav.left.length; i++) {
      expect(Number.isFinite(wav.left[i])).toBe(true);
      expect(Number.isFinite(wav.right[i])).toBe(true);
    }
  });

  it("FX-03g: rejects invalid sampleRate values with ErrInvalidStemExport", () => {
    const plan = buildSatbPlan({ barCount: 1 });
    for (const badRate of [4000, 192000, 22050.5, Number.NaN]) {
      expectInvalidStemExport(() =>
        renderStemWav({
          plan,
          mix: { mode: "full", focusedPartId: null, mutedPartIds: [] },
          sampleRate: badRate,
        })
      );
      expectInvalidStemExport(() =>
        encodeWav16(new Float32Array([0]), new Float32Array([0]), badRate)
      );
    }
  });
});
