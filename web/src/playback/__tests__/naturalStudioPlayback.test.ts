import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  InstrumentKind,
  MeasureSpan,
  MixState,
  PartTimbrePlan,
  PlaybackPlan,
  PlayheadSpan,
  TimedEvent,
} from "../../contracts/playback";
import {
  DEFAULT_MAX_REVERB_TAIL_SEC,
  InMemoryStudioPcmResolver,
  NaturalStudioStemExporter,
  PlaybackDomainError,
  QualityAwareStemExporter,
  StudioBankCatalog,
  createInMemoryStudioPcmResolver,
  createNaturalStemExporter,
  createPureStemExporter,
  createQualityAwareStemExporter,
  createStudioLoaderOfflineResolver,
  createWebAudioPlaybackRuntime,
  createWebAudioPlayer,
  decodeStereoIrWav16,
  decodeWav16Pcm,
  encodeWav16,
  renderNaturalStemWav,
  renderStemWav,
  type OfflineStudioAssetResolverPort,
  type PlaybackQualityMode,
  type StudioSampleLoaderPort,
} from "../index";

const AUDIO_DIR = path.resolve(__dirname, "../../../public/audio");
const MANIFEST_PATH = path.join(AUDIO_DIR, "studio-bank.json");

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
  readonly left: Float32Array;
  readonly right: Float32Array;
  readonly rms: number;
  readonly peak: number;
}

function loadStudioAssets(): {
  catalog: StudioBankCatalog;
  zoneBytes: Map<string, Uint8Array>;
  irBytes: Uint8Array;
  resolver: OfflineStudioAssetResolverPort;
} {
  const rawJson = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as unknown;
  const catalog = StudioBankCatalog.parse(rawJson);
  const zoneBytes = new Map<string, Uint8Array>();
  for (const family of catalog.families()) {
    for (const zone of catalog.zonesForFamily(family)) {
      const fullPath = path.join(AUDIO_DIR, zone.file);
      zoneBytes.set(zone.file, new Uint8Array(fs.readFileSync(fullPath)));
    }
  }
  const irBytes = new Uint8Array(fs.readFileSync(path.join(AUDIO_DIR, catalog.impulseResponse.file)));
  const resolver = createInMemoryStudioPcmResolver(catalog, zoneBytes, irBytes);
  return { catalog, zoneBytes, irBytes, resolver };
}

const STUDIO = loadStudioAssets();

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += String.fromCharCode(bytes[offset + i] ?? 0);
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

  const frameCount = dataBytes / (channels * 2);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);
  let sumSq = 0;
  let peak = 0;
  let allFinite = true;
  for (let i = 0; i < frameCount; i++) {
    const l = view.getInt16(44 + i * 4, true) / 32768;
    const r = view.getInt16(44 + i * 4 + 2, true) / 32768;
    if (!Number.isFinite(l) || !Number.isFinite(r)) allFinite = false;
    left[i] = l;
    right[i] = r;
    sumSq += l * l + r * r;
    const absMax = Math.max(Math.abs(l), Math.abs(r));
    if (absMax > peak) peak = absMax;
  }
  expect(allFinite).toBe(true);
  return {
    chunkId, chunkSize, format, subchunk1Id, subchunk1Size, audioFormat, channels,
    sampleRate, byteRate, blockAlign, bitsPerSample, subchunk2Id, dataBytes,
    frameCount, durationSec: frameCount / sampleRate, left, right,
    rms: frameCount > 0 ? Math.sqrt(sumSq / (frameCount * 2)) : 0,
    peak,
  };
}

function assertValidStereoHeader(wav: ParsedWav16, expectedRate = 22050): void {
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

function windowRms(wav: ParsedWav16, startFrame: number, endFrame: number): number {
  const from = Math.max(0, startFrame);
  const to = Math.min(wav.frameCount, endFrame);
  const count = to - from;
  if (count <= 0) return 0;
  let sumSq = 0;
  for (let i = from; i < to; i++) {
    const l = wav.left[i]!;
    const r = wav.right[i]!;
    sumSq += l * l + r * r;
  }
  return Math.sqrt(sumSq / (count * 2));
}

function stereoDiffRms(wav: ParsedWav16, startFrame = 0, endFrame = wav.frameCount): number {
  const from = Math.max(0, startFrame);
  const to = Math.min(wav.frameCount, endFrame);
  const count = to - from;
  if (count <= 0) return 0;
  let sumSq = 0;
  for (let i = from; i < to; i++) {
    const d = wav.left[i]! - wav.right[i]!;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / count);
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

function buildMeasureSpans(barCount: number, barDurationSec: number): MeasureSpan[] {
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

function makeEvent(
  eventId: string,
  partId: string,
  instrument: InstrumentKind,
  midiPitch: number,
  startSec: number,
  durationSec: number,
  measureId = "m1"
): TimedEvent {
  return {
    eventId,
    partId,
    staffId: `st_${partId}`,
    voiceSlot: 0,
    measureId,
    instrument,
    startBeat: { num: Math.round(startSec * 4), den: 1 },
    durationBeat: { num: Math.max(1, Math.round(durationSec * 4)), den: 1 },
    startSec,
    durationSec,
    timingOffsetUs: 0,
    midiPitch,
    velocity: 96,
    endVelocity: 84,
  };
}

function buildSatbPlan(barCount = 2, barDurationSec = 1.6): PlaybackPlan {
  const parts: readonly { partId: string; pitch: number }[] = [
    { partId: "p_soprano", pitch: 72 },
    { partId: "p_alto", pitch: 67 },
    { partId: "p_tenor", pitch: 64 },
    { partId: "p_bass", pitch: 48 },
  ];
  const events: TimedEvent[] = [];
  const playheadSpans: PlayheadSpan[] = [];
  for (let m = 0; m < barCount; m++) {
    const startSec = m * barDurationSec;
    for (const part of parts) {
      const eventId = `ev_${part.partId}_m${m + 1}`;
      events.push(makeEvent(eventId, part.partId, "vocal", part.pitch + (m % 2 === 1 ? 2 : 0), startSec, barDurationSec, `m${m + 1}`));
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
  const partTimbres: PartTimbrePlan[] = parts.map((p) => ({
    partId: p.partId,
    presetId: "choir-aah",
    basePresetId: "choir-aah",
    instrument: "vocal",
    midiProgram: 53,
    brightnessPct: 58,
    attackMs: 45,
    releaseMs: 240,
    vibratoDepthCents: 12,
    vibratoRateTenthsHz: 52,
    warmthPct: 62,
    vowelMorphPct: 67,
  }));
  return {
    scoreRevision: 1,
    tempoBpm: 96,
    totalDurationBeat: { num: barCount * 4, den: 1 },
    totalDurationSec: barCount * barDurationSec,
    partTimbres,
    events,
    playheadSpans,
    measureSpans: buildMeasureSpans(barCount, barDurationSec),
  };
}

function buildOrchestralPlan(families?: readonly InstrumentKind[]): PlaybackPlan {
  const specs: readonly { partId: string; instrument: InstrumentKind; pitch: number }[] = [
    { partId: "p_strings", instrument: "strings", pitch: 62 },
    { partId: "p_brass", instrument: "brass", pitch: 67 },
    { partId: "p_woodwind", instrument: "woodwind", pitch: 72 },
    { partId: "p_piano", instrument: "piano", pitch: 60 },
    { partId: "p_organ", instrument: "organ", pitch: 48 },
  ];
  const selected = families ? specs.filter((s) => families.includes(s.instrument)) : specs;
  const dur = 1.2;
  const events = selected.map((s) => makeEvent(`ev_${s.partId}`, s.partId, s.instrument, s.pitch, 0, dur));
  const playheadSpans: PlayheadSpan[] = selected.map((s) => ({
    eventId: `ev_${s.partId}`,
    partId: s.partId,
    staffId: `st_${s.partId}`,
    measureId: "m1",
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 4, den: 1 },
    startSec: 0,
    durationSec: dur,
  }));
  return {
    scoreRevision: 1,
    tempoBpm: 96,
    totalDurationBeat: { num: 4, den: 1 },
    totalDurationSec: dur,
    events,
    playheadSpans,
    measureSpans: buildMeasureSpans(1, dur),
  };
}

function buildShortNotePlan(): PlaybackPlan {
  const ev = makeEvent("ev_short", "p_soprano", "vocal", 60, 0, 0.25);
  return {
    scoreRevision: 1,
    tempoBpm: 120,
    totalDurationBeat: { num: 2, den: 1 },
    totalDurationSec: 0.25,
    events: [ev],
    playheadSpans: [{
      eventId: ev.eventId,
      partId: ev.partId,
      staffId: ev.staffId,
      measureId: "m1",
      startBeat: { num: 0, den: 1 },
      durationBeat: { num: 1, den: 1 },
      startSec: 0,
      durationSec: 0.25,
    }],
    measureSpans: buildMeasureSpans(1, 0.25),
  };
}

function injectJunkChunk(wav: Uint8Array, junkPayload = "JUNKDATA!"): Uint8Array {
  const payloadBytes = new TextEncoder().encode(junkPayload);
  const pad = payloadBytes.byteLength & 1;
  const junkChunkLen = 8 + payloadBytes.byteLength + pad;
  const out = new Uint8Array(wav.byteLength + junkChunkLen);
  // Copy RIFF header + WAVE marker (12 bytes)
  out.set(wav.subarray(0, 12), 0);
  // Write JUNK chunk before fmt/data
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  for (let i = 0; i < 4; i++) out[12 + i] = "JUNK".charCodeAt(i);
  view.setUint32(16, payloadBytes.byteLength, true);
  out.set(payloadBytes, 20);
  // Copy remainder (fmt + data)
  out.set(wav.subarray(12), 12 + junkChunkLen);
  // Update RIFF chunkSize
  view.setUint32(4, out.byteLength - 8, true);
  return out;
}

describe("natural offline WAV stem rendering (real Studio Sample Bank)", () => {
  it("T-WAV-01: decodes real mono studio zone and stereo concert-hall IR, handles JUNK chunk, and rejects invalid WAVs", () => {
    const choirBytes = STUDIO.zoneBytes.get("studio/choir-60-c4.wav")!;
    const choir = decodeWav16Pcm(choirBytes);
    expect(choir.channels).toBe(1);
    expect(choir.sampleRate).toBe(22050);
    expect(choir.frameCount).toBeGreaterThan(1000);
    let choirSq = 0;
    let choirValid = true;
    for (let i = 0; i < choir.left.length; i++) {
      const s = choir.left[i]!;
      if (!Number.isFinite(s) || Math.abs(s) > 1) choirValid = false;
      choirSq += s * s;
    }
    expect(choirValid).toBe(true);
    expect(Math.sqrt(choirSq / choir.left.length)).toBeGreaterThan(0.01);

    const ir = decodeStereoIrWav16(STUDIO.irBytes);
    expect(ir.sampleRate).toBe(22050);
    expect(ir.left.length).toBe(ir.right.length);
    expect(ir.left.length).toBeGreaterThan(10000);
    let irDiffSq = 0;
    for (let i = 0; i < ir.left.length; i++) {
      const d = ir.left[i]! - ir.right[i]!;
      irDiffSq += d * d;
    }
    expect(Math.sqrt(irDiffSq / ir.left.length)).toBeGreaterThan(0.001);

    // Extra odd-length JUNK chunk must still decode cleanly (word-aligned skip)
    const withJunk = decodeWav16Pcm(injectJunkChunk(choirBytes));
    expect(withJunk.frameCount).toBe(choir.frameCount);
    expect(withJunk.sampleRate).toBe(choir.sampleRate);
    expect(withJunk.left).toEqual(choir.left);

    // Invalid payloads rejected with ErrInvalidStemExport
    expectInvalidStemExport(() => decodeWav16Pcm(new Uint8Array(12)));
    const badMagic = choirBytes.slice();
    badMagic[0] = "X".charCodeAt(0);
    expectInvalidStemExport(() => decodeWav16Pcm(badMagic));
    const badFormat = choirBytes.slice();
    new DataView(badFormat.buffer).setUint16(20, 3, true); // IEEE float unsupported
    expectInvalidStemExport(() => decodeWav16Pcm(badFormat));
    expectInvalidStemExport(() => decodeStereoIrWav16(choirBytes)); // mono rejected as stereo IR
  });

  it("T-WAV-02: renders deterministic SATB choir WAV distinct from fast-offline synth", () => {
    const plan = buildSatbPlan();
    const request = {
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] } as MixState,
      sampleRate: 22050,
    };
    const naturalA = renderNaturalStemWav(request, { resolver: STUDIO.resolver });
    const naturalB = createNaturalStemExporter({ resolver: STUDIO.resolver }).renderStem(request);
    const fast = renderStemWav(request);

    const wavA = parseWav16(naturalA.wavBytes);
    const wavFast = parseWav16(fast.wavBytes);
    assertValidStereoHeader(wavA, 22050);
    expect(wavA.rms).toBeGreaterThan(0.005);
    expect(naturalA.peakLinear).toBeLessThanOrEqual(0.95);
    expect(wavA.peak).toBeLessThanOrEqual(0.95);
    expect(naturalB.wavBytes).toEqual(naturalA.wavBytes);
    expect(diffRms(wavA, wavFast)).toBeGreaterThan(0.01);
  });

  it("T-WAV-03: renders combined orchestral ensemble and every family in isolation", () => {
    const mix: MixState = { mode: "full", focusedPartId: null, mutedPartIds: [] };
    const ensemble = renderNaturalStemWav({ plan: buildOrchestralPlan(), mix, sampleRate: 22050 }, { resolver: STUDIO.resolver });
    const ensWav = parseWav16(ensemble.wavBytes);
    assertValidStereoHeader(ensWav, 22050);
    expect(ensWav.rms).toBeGreaterThan(0.005);
    expect(ensemble.peakLinear).toBeLessThanOrEqual(0.95);

    const families: readonly InstrumentKind[] = ["strings", "brass", "woodwind", "piano", "organ"];
    for (const family of families) {
      const res = renderNaturalStemWav(
        { plan: buildOrchestralPlan([family]), mix, sampleRate: 22050 },
        { resolver: STUDIO.resolver }
      );
      const wav = parseWav16(res.wavBytes);
      assertValidStereoHeader(wav, 22050);
      expect(wav.rms, `${family} RMS`).toBeGreaterThan(0.005);
      expect(res.peakLinear, `${family} peak`).toBeLessThanOrEqual(0.95);
    }
  });

  it("T-WAV-04: renders all four mix modes distinctly and isolates hard-solo parts", () => {
    const plan = buildSatbPlan();
    const render = (mix: MixState) =>
      parseWav16(renderNaturalStemWav({ plan, mix, sampleRate: 22050 }, { resolver: STUDIO.resolver }).wavBytes);

    const full = render({ mode: "full", focusedPartId: null, mutedPartIds: [] });
    const spotlight = render({ mode: "spotlight", focusedPartId: "p_soprano", mutedPartIds: [] });
    const soloS = render({ mode: "hard-solo", focusedPartId: "p_soprano", mutedPartIds: [] });
    const soloB = render({ mode: "hard-solo", focusedPartId: "p_bass", mutedPartIds: [] });
    const missing = render({ mode: "missing-one", focusedPartId: "p_soprano", mutedPartIds: [] });

    for (const wav of [full, spotlight, soloS, soloB, missing]) {
      assertValidStereoHeader(wav, 22050);
      expect(wav.rms).toBeGreaterThan(0.005);
      expect(wav.peak).toBeLessThanOrEqual(0.95);
    }
    expect(diffRms(full, spotlight)).toBeGreaterThan(0.003);
    expect(diffRms(full, soloS)).toBeGreaterThan(0.003);
    expect(diffRms(full, missing)).toBeGreaterThan(0.003);
    expect(diffRms(spotlight, soloS)).toBeGreaterThan(0.003);
    expect(diffRms(spotlight, missing)).toBeGreaterThan(0.003);
    expect(diffRms(soloS, missing)).toBeGreaterThan(0.003);
    expect(diffRms(soloS, soloB)).toBeGreaterThan(0.005);
  });

  it("T-WAV-05: produces measurable stereo hall reverb tail vs dry and falls back when IR is null", () => {
    const request = {
      plan: buildShortNotePlan(),
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] } as MixState,
      sampleRate: 22050,
    };
    const dryRes = renderNaturalStemWav(request, { resolver: STUDIO.resolver, reverbWetGain: 0 });
    const wetRes = renderNaturalStemWav(request, { resolver: STUDIO.resolver, reverbWetGain: 0.3 });
    const dryWav = parseWav16(dryRes.wavBytes);
    const wetWav = parseWav16(wetRes.wavBytes);

    expect(wetRes.frameCount).toBeGreaterThan(dryRes.frameCount);
    expect(wetRes.durationSec - dryRes.durationSec).toBeLessThanOrEqual(DEFAULT_MAX_REVERB_TAIL_SEC + 0.01);
    const tailStart = dryRes.frameCount;
    const tailEnd = tailStart + Math.floor(0.45 * 22050);
    expect(windowRms(dryWav, tailStart, tailEnd)).toBeLessThan(1e-5);
    expect(windowRms(wetWav, tailStart, tailEnd)).toBeGreaterThan(0.001);
    expect(stereoDiffRms(wetWav, tailStart, tailEnd)).toBeGreaterThan(0.0005);

    const noIrResolver = createInMemoryStudioPcmResolver(STUDIO.catalog, STUDIO.zoneBytes, null);
    const fallbackRes = renderNaturalStemWav(request, { resolver: noIrResolver, reverbWetGain: 0.3 });
    const fallbackWav = parseWav16(fallbackRes.wavBytes);
    expect(fallbackRes.frameCount).toBeGreaterThan(dryRes.frameCount);
    expect(windowRms(fallbackWav, tailStart, tailEnd)).toBeGreaterThan(0.001);
    expect(stereoDiffRms(fallbackWav, tailStart, tailEnd)).toBeGreaterThan(0.0005);
  });

  it("T-WAV-06: resamples 22050 Hz studio bank cleanly to 44100 Hz and 8000 Hz preserving duration", () => {
    const plan = buildSatbPlan(1, 1.0);
    const mix: MixState = { mode: "full", focusedPartId: null, mutedPartIds: [] };
    const at22 = renderNaturalStemWav({ plan, mix, sampleRate: 22050 }, { resolver: STUDIO.resolver });
    for (const targetRate of [44100, 8000]) {
      const res = renderNaturalStemWav({ plan, mix, sampleRate: targetRate }, { resolver: STUDIO.resolver });
      const wav = parseWav16(res.wavBytes);
      assertValidStereoHeader(wav, targetRate);
      expect(Math.abs(res.durationSec - at22.durationSec)).toBeLessThan(0.05);
      expect(wav.rms).toBeGreaterThan(0.005);
      expect(res.peakLinear).toBeLessThanOrEqual(0.95);
    }
  });

  it("T-WAV-07: falls back gracefully when zones are absent, preserves fast-offline parity, and bridges StudioSampleLoaderPort", () => {
    const plan = buildSatbPlan(1, 1.0);
    const request = {
      plan,
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] } as MixState,
      sampleRate: 22050,
    };

    const noResolver = renderNaturalStemWav(request, { resolver: null });
    const noResWav = parseWav16(noResolver.wavBytes);
    assertValidStereoHeader(noResWav, 22050);
    expect(noResWav.rms).toBeGreaterThan(0.005);
    expect(noResolver.peakLinear).toBeLessThanOrEqual(0.95);

    const partialBytes = new Map<string, Uint8Array>();
    partialBytes.set("studio/choir-60-c4.wav", STUDIO.zoneBytes.get("studio/choir-60-c4.wav")!);
    const partialResolver = new InMemoryStudioPcmResolver(STUDIO.catalog, partialBytes, null);
    const partialRes = renderNaturalStemWav(request, { resolver: partialResolver });
    const partialWav = parseWav16(partialRes.wavBytes);
    assertValidStereoHeader(partialWav, 22050);
    expect(partialWav.rms).toBeGreaterThan(0.005);
    expect(partialRes.peakLinear).toBeLessThanOrEqual(0.95);

    const fastExpected = renderStemWav(request);
    const fastActual = new NaturalStudioStemExporter({
      resolver: STUDIO.resolver,
      qualityMode: "fast-offline",
    }).renderStem(request);
    expect(fastActual.wavBytes).toEqual(fastExpected.wavBytes);

    // Bridge test: StudioSampleLoaderPort -> OfflineStudioAssetResolverPort
    const sampleData = new Float32Array([0, 0.25, 0.5, -0.25, -0.5, 0]);
    const irLeft = new Float32Array([0.5, 0.1, 0]);
    const irRight = new Float32Array([0.4, -0.1, 0]);
    const makeFakeBuffer = (channels: readonly Float32Array[], sampleRate: number) =>
      ({
        sampleRate,
        numberOfChannels: channels.length,
        getChannelData: (ch: number) => channels[ch]!,
      }) as unknown as AudioBuffer;

    let useMonoIr = false;
    const fakeLoader: StudioSampleLoaderPort = {
      prefetchForEvents: async () => ({ ok: true, decodedZones: 1, hasImpulseResponse: true, elapsedMs: 1 }),
      resolveZoneAsset: (inst, midi) =>
        inst === "vocal" && midi === 60
          ? {
              asset: {
                family: "choir",
                zoneId: 60,
                sampleRate: 22050,
                durationSec: sampleData.length / 22050,
                loop: true,
                loopStartSec: 1 / 22050,
                loopEndSec: 5 / 22050,
                audioBuffer: makeFakeBuffer([sampleData], 22050),
              },
              playbackRate: 1,
              catalog: STUDIO.catalog,
            }
          : undefined,
      getImpulseResponse: () => makeFakeBuffer(useMonoIr ? [irLeft] : [irLeft, irRight], 22050),
      dispose: () => undefined,
    };

    const bridged = createStudioLoaderOfflineResolver(fakeLoader);
    expect(Object.keys(bridged).length).toBeLessThanOrEqual(4);
    const resolved = bridged.resolveZonePcm("vocal", 60);
    expect(resolved?.zone.family).toBe("choir");
    expect(resolved?.zone.loop).toBe(true);
    expect(resolved?.zone.loopStartSample).toBe(1);
    expect(resolved?.zone.loopEndSample).toBe(5);
    expect(bridged.resolveZonePcm("brass", 60)).toBeUndefined();

    const stereoIr = bridged.getImpulseResponsePcm();
    expect(stereoIr?.left).toBe(irLeft);
    expect(stereoIr?.right).toBe(irRight);
    useMonoIr = true;
    const monoIr = bridged.getImpulseResponsePcm();
    expect(monoIr?.left).toBe(irLeft);
    expect(monoIr?.right).toBe(irLeft);

    // Ensure encodeWav16 import smoke check stays valid
    const tiny = encodeWav16(new Float32Array([0, 0.1]), new Float32Array([0, -0.1]), 22050);
    expect(decodeWav16Pcm(tiny).frameCount).toBe(2);
  });
});

describe("NPU-01: QualityAwareStemExporter & shared-loader playback runtime", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("delegates dynamically between fastExporter and naturalExporter on every renderStem call", () => {
    let mode: PlaybackQualityMode = "fast-offline";
    const request = {
      plan: buildShortNotePlan(),
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] } as MixState,
      sampleRate: 22050,
    };
    const fastExporter = createPureStemExporter();
    const naturalExporter = createNaturalStemExporter({
      resolver: STUDIO.resolver,
      qualityMode: "studio-samples",
      reverbWetGain: 0.3,
    });
    const exporter = createQualityAwareStemExporter({
      getQualityMode: () => mode,
      fastExporter,
      naturalExporter,
    });
    expect(exporter).toBeInstanceOf(QualityAwareStemExporter);

    const fastExpected = renderStemWav(request);
    const fastActual = exporter.renderStem(request);
    expect(fastActual.wavBytes).toEqual(fastExpected.wavBytes);
    expect(fastActual.frameCount).toBe(fastExpected.frameCount);

    mode = "studio-samples";
    const naturalActual = exporter.renderStem(request);
    expect(naturalActual.frameCount).toBeGreaterThan(fastActual.frameCount);
    expect(naturalActual.wavBytes).not.toEqual(fastActual.wavBytes);

    mode = "fast-offline";
    const reverted = exporter.renderStem(request);
    expect(reverted.wavBytes).toEqual(fastExpected.wavBytes);
  });

  it("constructs shared-loader runtime with zero cold-boot fetches, honors forceSynth lock & studio mode, and keeps createWebAudioPlayer compatible", () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("unexpected cold-boot fetch")));
    vi.stubGlobal("fetch", fetchSpy);

    const request = {
      plan: buildShortNotePlan(),
      mix: { mode: "full", focusedPartId: null, mutedPartIds: [] } as MixState,
      sampleRate: 22050,
    };
    const fastExpected = renderStemWav(request);

    // forceSynth locks qualityMode to fast-offline even if setQualityMode("studio-samples") is called
    const synthRuntime = createWebAudioPlaybackRuntime({ forceSynth: true });
    expect(synthRuntime.player.getQualityMode()).toBe("fast-offline");
    synthRuntime.player.setQualityMode("studio-samples");
    expect(synthRuntime.player.getQualityMode()).toBe("fast-offline");
    expect(synthRuntime.stemExporter.renderStem(request).wavBytes).toEqual(fastExpected.wavBytes);
    expect(fetchSpy).not.toHaveBeenCalled();
    (synthRuntime.player as { dispose?: () => void }).dispose?.();

    // studio-samples mode produces natural hall-reverb tail even before live prefetch
    const studioRuntime = createWebAudioPlaybackRuntime({ qualityMode: "studio-samples" });
    expect(studioRuntime.player.getQualityMode()).toBe("studio-samples");
    const studioRender = studioRuntime.stemExporter.renderStem(request);
    expect(studioRender.frameCount).toBeGreaterThan(fastExpected.frameCount);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Toggling player quality flips stemExporter dynamically back to fast-offline parity
    studioRuntime.player.setQualityMode("fast-offline");
    expect(studioRuntime.stemExporter.renderStem(request).wavBytes).toEqual(fastExpected.wavBytes);
    (studioRuntime.player as { dispose?: () => void }).dispose?.();

    // createWebAudioPlayer stays 100% backwards-compatible
    const player = createWebAudioPlayer({ forceSynth: true });
    expect(player.getQualityMode()).toBe("fast-offline");
    expect(player.getTransportState()).toBe("stopped");
    expect(fetchSpy).not.toHaveBeenCalled();
    (player as { dispose?: () => void }).dispose?.();
  });
});
