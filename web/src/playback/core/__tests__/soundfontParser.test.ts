import { describe, expect, it } from "vitest";
import type { PartTimbrePlan, TimedEvent } from "../../../contracts/playback";
import { PlaybackDomainError } from "../errors";
import {
  SOUNDFONT_MAX_PLAYBACK_RATE,
  SOUNDFONT_MIN_PLAYBACK_RATE,
  SoundFontLoopBounds,
  SoundFontNoteExpression,
  SoundfontCatalog,
  computeSoundFontNoteExpression,
} from "../soundfontCatalog";
import {
  MAX_SF_PRESETS,
  MAX_SF_SAMPLES,
  MAX_SOUNDFONT_BYTES,
  SoundFontBinarySpecification,
  parseSoundFont,
} from "../soundfontParser";
import { velocityToBrightnessScale, velocityToMusicalGain } from "../studioExpression";

const enc = new TextEncoder();

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.byteLength;
  }
  return out;
}

function writeAscii(dst: Uint8Array, offset: number, text: string): void {
  const bytes = enc.encode(text);
  dst.set(bytes.subarray(0, Math.min(bytes.length, dst.length - offset)), offset);
}

function chunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.byteLength & 1;
  const out = new Uint8Array(8 + data.byteLength + pad);
  writeAscii(out, 0, fourcc);
  new DataView(out.buffer).setUint32(4, data.byteLength, true);
  out.set(data, 8);
  return out;
}

function listChunk(listType: string, children: readonly Uint8Array[]): Uint8Array {
  const typeBytes = enc.encode(listType);
  return chunk("LIST", concatBytes([typeBytes, ...children]));
}

function riffSfbk(children: readonly Uint8Array[]): Uint8Array {
  const form = enc.encode("sfbk");
  const body = concatBytes([form, ...children]);
  const out = new Uint8Array(8 + body.byteLength);
  writeAscii(out, 0, "RIFF");
  new DataView(out.buffer).setUint32(4, body.byteLength, true);
  out.set(body, 8);
  return out;
}

function makeIfil(major: number, minor: number): Uint8Array {
  const b = new Uint8Array(4);
  const dv = new DataView(b.buffer);
  dv.setUint16(0, major, true);
  dv.setUint16(2, minor, true);
  return chunk("ifil", b);
}

function makeInam(name: string): Uint8Array {
  return chunk("INAM", enc.encode(`${name}\0`));
}

interface PhdrSpec {
  name: string;
  preset: number;
  bank: number;
  bagNdx: number;
}
function makePhdr(records: readonly PhdrSpec[]): Uint8Array {
  const b = new Uint8Array(records.length * 38);
  const dv = new DataView(b.buffer);
  records.forEach((r, i) => {
    const o = i * 38;
    writeAscii(b, o, r.name.slice(0, 20));
    dv.setUint16(o + 20, r.preset, true);
    dv.setUint16(o + 22, r.bank, true);
    dv.setUint16(o + 24, r.bagNdx, true);
  });
  return b;
}

function makeBags(genNdxs: readonly number[]): Uint8Array {
  const b = new Uint8Array(genNdxs.length * 4);
  const dv = new DataView(b.buffer);
  genNdxs.forEach((g, i) => {
    dv.setUint16(i * 4, g, true);
    dv.setUint16(i * 4 + 2, 0, true);
  });
  return b;
}

type GenSpec = { oper: number; u16?: number; i16?: number; lo?: number; hi?: number };
function makeGens(gens: readonly GenSpec[]): Uint8Array {
  const b = new Uint8Array(gens.length * 4);
  const dv = new DataView(b.buffer);
  gens.forEach((g, i) => {
    const o = i * 4;
    dv.setUint16(o, g.oper, true);
    if (g.lo !== undefined && g.hi !== undefined) {
      b[o + 2] = g.lo & 0xff;
      b[o + 3] = g.hi & 0xff;
    } else if (g.i16 !== undefined) {
      dv.setInt16(o + 2, g.i16, true);
    } else {
      dv.setUint16(o + 2, g.u16 ?? 0, true);
    }
  });
  return b;
}

function makeInst(records: readonly { name: string; bagNdx: number }[]): Uint8Array {
  const b = new Uint8Array(records.length * 22);
  const dv = new DataView(b.buffer);
  records.forEach((r, i) => {
    const o = i * 22;
    writeAscii(b, o, r.name.slice(0, 20));
    dv.setUint16(o + 20, r.bagNdx, true);
  });
  return b;
}

interface ShdrSpec {
  name: string;
  start: number;
  end: number;
  startLoop: number;
  endLoop: number;
  sampleRate?: number;
  originalPitch?: number;
  pitchCorrection?: number;
  sampleLink?: number;
  sampleType?: number;
}
function makeShdr(records: readonly ShdrSpec[]): Uint8Array {
  const b = new Uint8Array(records.length * 46);
  const dv = new DataView(b.buffer);
  records.forEach((r, i) => {
    const o = i * 46;
    writeAscii(b, o, r.name.slice(0, 20));
    dv.setUint32(o + 20, r.start, true);
    dv.setUint32(o + 24, r.end, true);
    dv.setUint32(o + 28, r.startLoop, true);
    dv.setUint32(o + 32, r.endLoop, true);
    dv.setUint32(o + 36, r.sampleRate ?? 44100, true);
    b[o + 40] = r.originalPitch ?? 60;
    dv.setInt8(o + 41, r.pitchCorrection ?? 0);
    dv.setUint16(o + 42, r.sampleLink ?? 0, true);
    dv.setUint16(o + 44, r.sampleType ?? 1, true);
  });
  return b;
}

function makePcmFrames(frameCount: number): Uint8Array {
  const b = new Uint8Array(frameCount * 2);
  const dv = new DataView(b.buffer);
  for (let i = 0; i < frameCount; i += 1) {
    dv.setInt16(i * 2, Math.round(Math.sin(i * 0.1) * 16000), true);
  }
  return b;
}

function makeOggSlice(length: number, fillByte = 0x22): Uint8Array {
  const b = new Uint8Array(length).fill(fillByte);
  writeAscii(b, 0, "OggS");
  return b;
}

function buildMinimalSf2(opts?: {
  withSm24?: boolean;
  ifilMajor?: number;
  ifilMinor?: number;
  inam?: string;
}): Uint8Array {
  const smpl = makePcmFrames(256);
  const sdtaChildren = [chunk("smpl", smpl)];
  if (opts?.withSm24) sdtaChildren.push(chunk("sm24", new Uint8Array(256)));
  return riffSfbk([
    listChunk("INFO", [
      makeIfil(opts?.ifilMajor ?? 2, opts?.ifilMinor ?? 1),
      makeInam(opts?.inam ?? "Jiwa Test SF2"),
    ]),
    listChunk("sdta", sdtaChildren),
    listChunk("pdta", [
      chunk(
        "phdr",
        makePhdr([
          { name: "Grand Piano", preset: 0, bank: 0, bagNdx: 0 },
          { name: "Choir Aah", preset: 52, bank: 0, bagNdx: 1 },
          { name: "Standard Kit", preset: 0, bank: 128, bagNdx: 2 },
          { name: "EOP", preset: 0, bank: 0, bagNdx: 3 },
        ])
      ),
      chunk("pbag", makeBags([0, 2, 4, 5])),
      chunk(
        "pgen",
        makeGens([
          { oper: 43, lo: 0, hi: 127 },
          { oper: 41, u16: 0 },
          { oper: 51, i16: 0 },
          { oper: 41, u16: 1 },
          { oper: 41, u16: 0 },
        ])
      ),
      chunk(
        "inst",
        makeInst([
          { name: "PianoInst", bagNdx: 0 },
          { name: "ChoirInst", bagNdx: 1 },
          { name: "EOI", bagNdx: 2 },
        ])
      ),
      chunk("ibag", makeBags([0, 3, 6])),
      chunk(
        "igen",
        makeGens([
          { oper: 43, lo: 0, hi: 127 },
          { oper: 54, u16: 1 },
          { oper: 53, u16: 0 },
          { oper: 43, lo: 0, hi: 127 },
          { oper: 54, u16: 1 },
          { oper: 53, u16: 1 },
        ])
      ),
      chunk(
        "shdr",
        makeShdr([
          { name: "PianoC4", start: 0, end: 128, startLoop: 16, endLoop: 112, originalPitch: 60 },
          { name: "ChoirA4", start: 128, end: 256, startLoop: 144, endLoop: 240, originalPitch: 69, pitchCorrection: -10 },
          { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0, sampleRate: 0, sampleType: 0 },
        ])
      ),
    ]),
  ]);
}

function buildMinimalSf3(): Uint8Array {
  const smpl = concatBytes([makeOggSlice(64, 0x11), makeOggSlice(76, 0x33)]);
  return riffSfbk([
    listChunk("INFO", [makeIfil(3, 0), makeInam("Jiwa Test SF3")]),
    listChunk("sdta", [chunk("smpl", smpl)]),
    listChunk("pdta", [
      chunk(
        "phdr",
        makePhdr([
          { name: "Piano SF3", preset: 0, bank: 0, bagNdx: 0 },
          { name: "Choir SF3", preset: 52, bank: 0, bagNdx: 1 },
          { name: "EOP", preset: 0, bank: 0, bagNdx: 2 },
        ])
      ),
      chunk("pbag", makeBags([0, 1, 2])),
      chunk("pgen", makeGens([{ oper: 41, u16: 0 }, { oper: 41, u16: 1 }])),
      chunk(
        "inst",
        makeInst([
          { name: "PInst", bagNdx: 0 },
          { name: "CInst", bagNdx: 1 },
          { name: "EOI", bagNdx: 2 },
        ])
      ),
      chunk("ibag", makeBags([0, 2, 4])),
      chunk(
        "igen",
        makeGens([
          { oper: 54, u16: 1 },
          { oper: 53, u16: 0 },
          { oper: 54, u16: 1 },
          { oper: 53, u16: 1 },
        ])
      ),
      chunk(
        "shdr",
        makeShdr([
          { name: "PianoOgg", start: 0, end: 64, startLoop: 100, endLoop: 900, sampleRate: 48000, originalPitch: 60, sampleType: 0x0011 },
          { name: "ChoirOgg", start: 64, end: 140, startLoop: 50, endLoop: 800, sampleRate: 48000, originalPitch: 69, sampleType: 0x0011 },
          { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0, sampleRate: 0, sampleType: 0 },
        ])
      ),
    ]),
  ]);
}

function expectInvalidPlan(fn: () => unknown): void {
  let caught: unknown;
  try {
    fn();
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(PlaybackDomainError);
  expect((caught as PlaybackDomainError).code).toBe("ErrInvalidPlaybackPlan");
}

function makeTimbre(instrument: PartTimbrePlan["instrument"], midiProgram: number): PartTimbrePlan {
  return {
    partId: "p1",
    presetId: "choir-aah",
    basePresetId: "choir-aah",
    instrument,
    midiProgram,
    brightnessPct: 60,
    attackMs: 30,
    releaseMs: 200,
    vibratoDepthCents: 10,
    vibratoRateTenthsHz: 50,
    warmthPct: 50,
    vowelMorphPct: 60,
  };
}

describe("AC-1: pure SF2 & SF3 RIFF binary parser", () => {
  it("T1.1 & T1.2: parses FIX-SF2-MIN and optional sm24 with zero-copy smpl view", () => {
    const raw = buildMinimalSf2();
    const parsed = parseSoundFont(raw);
    expect(parsed.format).toBe("sf2");
    expect(parsed.name).toBe("Jiwa Test SF2");
    expect(parsed.versionMajor).toBe(2);
    expect(parsed.versionMinor).toBe(1);
    expect(parsed.presets).toHaveLength(3);
    expect(parsed.presets.map((p) => `${p.bank}:${p.preset}`)).toEqual(["0:0", "0:52", "128:0"]);
    expect(parsed.smplBytes.buffer).toBe(raw.buffer);
    expect(Object.isFrozen(parsed)).toBe(true);
    expect(Object.isFrozen(parsed.presets)).toBe(true);

    const catalog = SoundfontCatalog.fromParsed(parsed);
    const match = catalog.resolve("vocal", 69, 90, 53);
    expect(match).toBeDefined();
    expect(match!.loopStartFrame).toBe(144 - 128);
    expect(match!.loopEndFrame).toBe(240 - 128);

    const withSm24 = parseSoundFont(buildMinimalSf2({ withSm24: true }));
    expect(withSm24.format).toBe("sf2");
    expect(withSm24.presets).toHaveLength(3);
  });

  it("T1.3 & T1.4: parses FIX-SF3-MIN (preserving relative loops), hybrid banks, and ifil=3.0", () => {
    const sf3 = parseSoundFont(buildMinimalSf3());
    expect(sf3.format).toBe("sf3");
    expect(sf3.samples[0]?.start).toBe(0);
    expect(sf3.samples[0]?.end).toBe(64);
    expect(sf3.samples[1]?.start).toBe(64);
    expect(sf3.samples[1]?.end).toBe(140);

    const sf3Cat = SoundfontCatalog.fromParsed(sf3);
    const choir = sf3Cat.resolve("vocal", 69, 90, 53)!;
    // SF3 loops MUST stay relative frames and NOT subtract byte offset start (64).
    expect(choir.loopStartFrame).toBe(50);
    expect(choir.loopEndFrame).toBe(800);

    // Hybrid SF2 + SF3 bank with ifil 2.1 classifies as "sf3".
    const hybridSmpl = concatBytes([makePcmFrames(128), makeOggSlice(64)]);
    const hybrid = parseSoundFont(
      riffSfbk([
        listChunk("INFO", [makeIfil(2, 1)]),
        listChunk("sdta", [chunk("smpl", hybridSmpl)]),
        listChunk("pdta", [
          chunk("phdr", makePhdr([{ name: "Hybrid", preset: 0, bank: 0, bagNdx: 0 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 1 }])),
          chunk("pbag", makeBags([0, 1])),
          chunk("pgen", makeGens([{ oper: 41, u16: 0 }])),
          chunk("inst", makeInst([{ name: "HInst", bagNdx: 0 }, { name: "EOI", bagNdx: 1 }])),
          chunk("ibag", makeBags([0, 1, 2])),
          chunk("igen", makeGens([{ oper: 53, u16: 0 }, { oper: 53, u16: 1 }])),
          chunk(
            "shdr",
            makeShdr([
              { name: "Pcm", start: 0, end: 128, startLoop: 10, endLoop: 100, sampleType: 0x0001 },
              { name: "Ogg", start: 256, end: 320, startLoop: 5, endLoop: 50, sampleType: 0x0011 },
              { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0, sampleRate: 0, sampleType: 0 },
            ])
          ),
        ]),
      ])
    );
    expect(hybrid.format).toBe("sf3");
    expect(hybrid.samples[0]?.isCompressed).toBe(false);
    expect(hybrid.samples[1]?.isCompressed).toBe(true);

    // Mutant killer: ifil.major >= 3 without 0x10 flag still classifies as "sf3".
    const ifil3 = parseSoundFont(buildMinimalSf2({ ifilMajor: 3, ifilMinor: 0 }));
    expect(ifil3.format).toBe("sf3");
  });

  it("T1.5, T1.6, T1.7 & T1.8: supports bag 0 global inheritance, layer intersection, coarse offsets, ROM skip, and odd INFO alignment", () => {
    const smpl = makePcmFrames(70_000);
    const bank = riffSfbk([
      listChunk("INFO", [makeIfil(2, 1), chunk("INAM", enc.encode("Odd12"))]),
      listChunk("sdta", [chunk("smpl", smpl)]),
      listChunk("pdta", [
        chunk("phdr", makePhdr([{ name: "GlobalP", preset: 0, bank: 0, bagNdx: 0 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 2 }])),
        chunk("pbag", makeBags([0, 2, 5])),
        chunk(
          "pgen",
          makeGens([
            // Preset global bag 0 (no oper 41)
            { oper: 43, lo: 48, hi: 72 },
            { oper: 51, i16: 1 },
            // Preset child bag 1
            { oper: 44, lo: 40, hi: 100 },
            { oper: 51, i16: 1 },
            { oper: 41, u16: 0 },
          ])
        ),
        chunk("inst", makeInst([{ name: "GInst", bagNdx: 0 }, { name: "EOI", bagNdx: 3 }])),
        chunk("ibag", makeBags([0, 2, 12, 13])),
        chunk(
          "igen",
          makeGens([
            // Instrument global bag 0 (no oper 53)
            { oper: 43, lo: 36, hi: 84 },
            { oper: 51, i16: -2 },
            // Instrument child bag 1: overrides keyRange/coarseTune, sets coarse+fine offsets
            { oper: 43, lo: 52, hi: 84 },
            { oper: 44, lo: 60, hi: 127 },
            { oper: 51, i16: 2 },
            { oper: 52, i16: -5 },
            { oper: 58, i16: 64 },
            { oper: 54, u16: 1 },
            { oper: 0, i16: 10 },
            { oper: 4, i16: 1 }, // +32768 -> total startOffset = 32778
            { oper: 1, i16: -20 },
            { oper: 53, u16: 0 },
            // Instrument child bag 2: ROM sample must be skipped
            { oper: 53, u16: 1 },
          ])
        ),
        chunk(
          "shdr",
          makeShdr([
            { name: "Main", start: 0, end: 40_000, startLoop: 33_000, endLoop: 39_000, originalPitch: 60, sampleType: 0x0001 },
            { name: "RomS", start: 0, end: 100, startLoop: 0, endLoop: 50, sampleType: 0x8001 },
            { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0, sampleRate: 0, sampleType: 0 },
          ])
        ),
      ]),
    ]);

    const parsed = parseSoundFont(bank);
    expect(parsed.name).toBe("Odd12");
    expect(parsed.presets[0]!.zones).toHaveLength(1);
    const z = parsed.presets[0]!.zones[0]!;
    expect(z.minKey).toBe(52);
    expect(z.maxKey).toBe(72);
    expect(z.minVelocity).toBe(60);
    expect(z.maxVelocity).toBe(100);
    expect(z.coarseTune).toBe(3); // preset +1 + inst +2
    expect(z.fineTune).toBe(-5);
    expect(z.rootKey).toBe(64);
    expect(z.sampleModes).toBe(1);
    expect(z.startOffset).toBe(32778);
    expect(z.endOffset).toBe(-20);
  });
});

describe("AC-2: hostile & malformed binary rejection", () => {
  it("T2.1–T2.6: rejects empty, truncated, non-RIFF, non-sfbk, bad riffSize, and enforces exact maxBytes boundary", () => {
    expectInvalidPlan(() => parseSoundFont(new Uint8Array(0)));
    expectInvalidPlan(() => parseSoundFont(new Uint8Array(11)));

    const badRiff = buildMinimalSf2();
    writeAscii(badRiff, 0, "RIFX");
    expectInvalidPlan(() => parseSoundFont(badRiff));

    const badForm = buildMinimalSf2();
    writeAscii(badForm, 8, "WAVE");
    expectInvalidPlan(() => parseSoundFont(badForm));

    const badSize = buildMinimalSf2();
    new DataView(badSize.buffer).setUint32(4, badSize.byteLength + 100, true);
    expectInvalidPlan(() => parseSoundFont(badSize));

    const valid = buildMinimalSf2();
    // Exact maxBytes MUST pass (not >=).
    expect(parseSoundFont(valid, { maxBytes: valid.byteLength }).format).toBe("sf2");
    expectInvalidPlan(() => parseSoundFont(valid, { maxBytes: valid.byteLength - 1 }));
    expect(MAX_SOUNDFONT_BYTES).toBe(134_217_728);
  });

  it("T2.7–T2.14: rejects bad strides, non-monotonic indices, OOB shdr, missing OggS, wraparound, duplicates, depth/chunk & DoS caps", () => {
    const mk = (pdta: Uint8Array[], smpl: Uint8Array = makePcmFrames(128)) =>
      riffSfbk([listChunk("INFO", [makeIfil(2, 1)]), listChunk("sdta", [chunk("smpl", smpl)]), listChunk("pdta", pdta)]);

    // Bad stride on phdr / pbag / inst / shdr
    expectInvalidPlan(() =>
      parseSoundFont(
        mk([
          chunk("phdr", new Uint8Array(39)),
          chunk("pbag", makeBags([0])),
          chunk("pgen", new Uint8Array(0)),
          chunk("inst", makeInst([{ name: "A", bagNdx: 0 }, { name: "EOI", bagNdx: 0 }])),
          chunk("ibag", makeBags([0])),
          chunk("igen", new Uint8Array(0)),
          chunk("shdr", makeShdr([{ name: "S", start: 0, end: 10, startLoop: 0, endLoop: 5 }, { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 }])),
        ])
      )
    );
    expectInvalidPlan(() =>
      parseSoundFont(
        mk([
          chunk("phdr", makePhdr([{ name: "P", preset: 0, bank: 0, bagNdx: 0 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 0 }])),
          chunk("pbag", new Uint8Array(5)),
          chunk("pgen", new Uint8Array(0)),
          chunk("inst", makeInst([{ name: "A", bagNdx: 0 }, { name: "EOI", bagNdx: 0 }])),
          chunk("ibag", makeBags([0])),
          chunk("igen", new Uint8Array(0)),
          chunk("shdr", makeShdr([{ name: "S", start: 0, end: 10, startLoop: 0, endLoop: 5 }, { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 }])),
        ])
      )
    );

    // Non-monotonic bagNdx
    expectInvalidPlan(() =>
      parseSoundFont(
        mk([
          chunk(
            "phdr",
            makePhdr([
              { name: "P0", preset: 0, bank: 0, bagNdx: 0 },
              { name: "P1", preset: 1, bank: 0, bagNdx: 2 },
              { name: "EOP", preset: 0, bank: 0, bagNdx: 1 },
            ])
          ),
          chunk("pbag", makeBags([0, 1, 2])),
          chunk("pgen", makeGens([{ oper: 41, u16: 0 }, { oper: 41, u16: 0 }])),
          chunk("inst", makeInst([{ name: "A", bagNdx: 0 }, { name: "EOI", bagNdx: 1 }])),
          chunk("ibag", makeBags([0, 1])),
          chunk("igen", makeGens([{ oper: 53, u16: 0 }])),
          chunk("shdr", makeShdr([{ name: "S", start: 0, end: 10, startLoop: 0, endLoop: 5 }, { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 }])),
        ])
      )
    );

    // Out-of-bounds shdr (SF2 frames)
    expectInvalidPlan(() =>
      parseSoundFont(
        mk([
          chunk("phdr", makePhdr([{ name: "P", preset: 0, bank: 0, bagNdx: 0 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 1 }])),
          chunk("pbag", makeBags([0, 1])),
          chunk("pgen", makeGens([{ oper: 41, u16: 0 }])),
          chunk("inst", makeInst([{ name: "A", bagNdx: 0 }, { name: "EOI", bagNdx: 1 }])),
          chunk("ibag", makeBags([0, 1])),
          chunk("igen", makeGens([{ oper: 53, u16: 0 }])),
          chunk("shdr", makeShdr([{ name: "S", start: 0, end: 500, startLoop: 0, endLoop: 5 }, { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 }])),
        ])
      )
    );

    // SF3 missing OggS magic
    const badOgg = buildMinimalSf3();
    const smplOffset = badOgg.findIndex((_, i, arr) => arr[i] === 0x4f && arr[i + 1] === 0x67 && arr[i + 2] === 0x67 && arr[i + 3] === 0x53);
    expect(smplOffset).toBeGreaterThan(0);
    badOgg[smplOffset] = 0x58; // 'X'
    expectInvalidPlan(() => parseSoundFont(badOgg));

    // Zero-advance / 0xFFFFFFFF wraparound chunk size
    const wrap = buildMinimalSf2();
    const dv = new DataView(wrap.buffer);
    dv.setUint32(16, 0xffffffff, true);
    expectInvalidPlan(() => parseSoundFont(wrap));

    // Duplicate sdta LIST chunk
    const dupSdta = riffSfbk([
      listChunk("INFO", [makeIfil(2, 1)]),
      listChunk("sdta", [chunk("smpl", makePcmFrames(16))]),
      listChunk("sdta", [chunk("smpl", makePcmFrames(16))]),
    ]);
    expectInvalidPlan(() => parseSoundFont(dupSdta));

    // Excessive nesting depth (> 4)
    const deep = riffSfbk([listChunk("INFO", [listChunk("AA01", [listChunk("AA02", [listChunk("AA03", [listChunk("AA04", [makeInam("x")])])])])])]);
    expectInvalidPlan(() => parseSoundFont(deep));

    // Excessive chunk count (> 256)
    const manyInfo = Array.from({ length: 260 }, () => chunk("ICMT", enc.encode("a")));
    const tooManyChunks = riffSfbk([listChunk("INFO", manyInfo), listChunk("sdta", [chunk("smpl", makePcmFrames(16))])]);
    expectInvalidPlan(() => parseSoundFont(tooManyChunks));

    // DoS preset cap (> 2048)
    const spec = new SoundFontBinarySpecification();
    const tooManyPhdr = new Uint8Array((MAX_SF_PRESETS + 2) * 38);
    expectInvalidPlan(() =>
      spec.parse(
        mk([
          chunk("phdr", tooManyPhdr),
          chunk("pbag", makeBags([0])),
          chunk("pgen", new Uint8Array(0)),
          chunk("inst", makeInst([{ name: "A", bagNdx: 0 }, { name: "EOI", bagNdx: 0 }])),
          chunk("ibag", makeBags([0])),
          chunk("igen", new Uint8Array(0)),
          chunk("shdr", makeShdr([{ name: "S", start: 0, end: 10, startLoop: 0, endLoop: 5 }, { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 }])),
        ])
      )
    );

    // DoS sample cap (> 16384)
    const tooManyShdr = new Uint8Array((MAX_SF_SAMPLES + 2) * 46);
    expectInvalidPlan(() =>
      spec.parse(
        mk([
          chunk("phdr", makePhdr([{ name: "P", preset: 0, bank: 0, bagNdx: 0 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 0 }])),
          chunk("pbag", makeBags([0])),
          chunk("pgen", new Uint8Array(0)),
          chunk("inst", makeInst([{ name: "A", bagNdx: 0 }, { name: "EOI", bagNdx: 0 }])),
          chunk("ibag", makeBags([0])),
          chunk("igen", new Uint8Array(0)),
          chunk("shdr", tooManyShdr),
        ])
      )
    );
  });
});

describe("AC-3: one-based GM mapping, melodic cascade, zone ranking & DSP VOs", () => {
  function buildCascadeBank(presets: readonly { bank: number; preset: number }[]): SoundfontCatalog {
    const phdrRecs: PhdrSpec[] = presets.map((p, i) => ({
      name: `P${p.bank}_${p.preset}`,
      bank: p.bank,
      preset: p.preset,
      bagNdx: i,
    }));
    phdrRecs.push({ name: "EOP", bank: 0, preset: 0, bagNdx: presets.length });
    const pbagNdxs = Array.from({ length: presets.length + 1 }, (_, i) => i);
    const pgens: GenSpec[] = presets.map(() => ({ oper: 41, u16: 0 }));
    const parsed = parseSoundFont(
      riffSfbk([
        listChunk("INFO", [makeIfil(2, 1)]),
        listChunk("sdta", [chunk("smpl", makePcmFrames(128))]),
        listChunk("pdta", [
          chunk("phdr", makePhdr(phdrRecs)),
          chunk("pbag", makeBags(pbagNdxs)),
          chunk("pgen", makeGens(pgens)),
          chunk("inst", makeInst([{ name: "I0", bagNdx: 0 }, { name: "EOI", bagNdx: 1 }])),
          chunk("ibag", makeBags([0, 1])),
          chunk("igen", makeGens([{ oper: 53, u16: 0 }])),
          chunk("shdr", makeShdr([{ name: "S0", start: 0, end: 128, startLoop: 16, endLoop: 100, originalPitch: 60 }, { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 }])),
        ]),
      ])
    );
    return SoundfontCatalog.fromParsed(parsed);
  }

  it("T3.1–T3.9 & T3.13: converts 1-based GM programs, clamps out-of-range, applies 4-step cascade, excludes bank 128", () => {
    const exact = buildCascadeBank([
      { bank: 0, preset: 0 },
      { bank: 0, preset: 19 },
      { bank: 0, preset: 52 },
      { bank: 1, preset: 52 },
      { bank: 0, preset: 60 },
      { bank: 0, preset: 127 },
      { bank: 128, preset: 0 },
    ]);
    expect(exact.selectPreset("piano", 1)?.preset).toBe(0);
    expect(exact.selectPreset("organ", 20)?.preset).toBe(19);
    expect(exact.selectPreset("vocal", 53)?.bank).toBe(0);
    expect(exact.selectPreset("vocal", 53)?.preset).toBe(52);
    expect(exact.selectPreset("brass", 61)?.preset).toBe(60);
    // Missing midiProgram uses canonical InstrumentKind default.
    expect(exact.selectPreset("vocal")?.preset).toBe(52);
    // Clamping out-of-range midiProgram 0 -> 0 and 129 -> 127.
    expect(exact.selectPreset("piano", 0)?.preset).toBe(0);
    expect(exact.selectPreset("piano", 129)?.preset).toBe(127);

    // Step 1 lowest non-zero melodic bank when bank 0 absent.
    const banks = buildCascadeBank([{ bank: 2, preset: 52 }, { bank: 1, preset: 52 }]);
    expect(banks.selectPreset("vocal", 53)?.bank).toBe(1);

    // Step 2 canonical default when exact program missing.
    const step2 = buildCascadeBank([{ bank: 0, preset: 0 }, { bank: 0, preset: 52 }]);
    expect(step2.selectPreset("vocal", 54)?.preset).toBe(52);

    // Step 3 nearest inside GM family range (vocal 52..55).
    const step3 = buildCascadeBank([{ bank: 0, preset: 0 }, { bank: 0, preset: 54 }]);
    expect(step3.selectPreset("vocal", 54)?.preset).toBe(54);
    expect(step3.selectPreset("vocal", 56)?.preset).toBe(54);

    // Step 4 excludes percussion bank 128 and selects first melodic preset.
    const step4 = buildCascadeBank([{ bank: 128, preset: 0 }, { bank: 0, preset: 7 }]);
    expect(step4.selectPreset("vocal", 53)?.bank).toBe(0);
    expect(step4.selectPreset("vocal", 53)?.preset).toBe(7);
  });

  it("T3.10–T3.12: ranks zones by 6-key tuple, resolves rootKey 255->60, clamps rate, and computes loop/expression VOs", () => {
    const parsed = parseSoundFont(
      riffSfbk([
        listChunk("INFO", [makeIfil(2, 1)]),
        listChunk("sdta", [chunk("smpl", makePcmFrames(256))]),
        listChunk("pdta", [
          chunk("phdr", makePhdr([{ name: "Test", preset: 0, bank: 0, bagNdx: 0 }, { name: "EOP", preset: 0, bank: 0, bagNdx: 1 }])),
          chunk("pbag", makeBags([0, 1])),
          chunk("pgen", makeGens([{ oper: 41, u16: 0 }])),
          chunk("inst", makeInst([{ name: "I", bagNdx: 0 }, { name: "EOI", bagNdx: 2 }])),
          chunk("ibag", makeBags([0, 3, 7])),
          chunk(
            "igen",
            makeGens([
              // Zone 0: wider key range [48..72], vel [0..127], originalPitch 255 -> rootKey 60
              { oper: 43, lo: 48, hi: 72 },
              { oper: 54, u16: 1 },
              { oper: 53, u16: 0 },
              // Zone 1: tighter key range [58..64], overridingRootKey 62, sampleModes 2 (no loop)
              { oper: 43, lo: 58, hi: 64 },
              { oper: 58, i16: 62 },
              { oper: 54, u16: 2 },
              { oper: 53, u16: 0 },
            ])
          ),
          chunk(
            "shdr",
            makeShdr([
              { name: "Root255", start: 0, end: 128, startLoop: 16, endLoop: 100, originalPitch: 255, sampleRate: 44100 },
              { name: "EOS", start: 0, end: 0, startLoop: 0, endLoop: 0 },
            ])
          ),
        ]),
      ])
    );
    const cat = SoundfontCatalog.fromParsed(parsed);
    const zMatch = cat.resolve("piano", 62, 80, 1)!;
    expect(zMatch.zone.zoneIndex).toBe(1); // exact rootKey 62 + tighter range wins
    expect(zMatch.rootKey).toBe(62); // overridingRootKey wins over originalPitch 255
    expect(zMatch.loopEnabled).toBe(false); // sampleModes === 2 disables loop

    // When only zone 0 matches (pitch 50 outside zone 1), originalPitch === 255 -> rootKey 60 and loop on.
    const z0Match = cat.resolve("piano", 50, 80, 1)!;
    expect(z0Match.zone.zoneIndex).toBe(0);
    expect(z0Match.rootKey).toBe(60);
    expect(z0Match.loopEnabled).toBe(true);

    // At midiPitch 60, zone 0 wins on rootDist (0 vs 2) even though zone 1 has tighter range.
    expect(cat.resolve("piano", 60, 80, 1)!.zone.zoneIndex).toBe(0);

    // Rate clamping at extreme pitch shifts.
    const high = cat.resolve("piano", 127, 80, 1)!;
    const low = cat.resolve("piano", 0, 80, 1)!;
    expect(high.playbackRate).toBe(SOUNDFONT_MAX_PLAYBACK_RATE);
    expect(low.playbackRate).toBe(SOUNDFONT_MIN_PLAYBACK_RATE);

    // Loop bounds VO.
    const loopOn = SoundFontLoopBounds.resolveForBuffer(z0Match, 44100, 128, 128 / 44100);
    expect(loopOn.enabled).toBe(true);
    expect(loopOn.endSec).toBeGreaterThan(loopOn.startSec);

    expect(SoundFontLoopBounds.resolveForBuffer(zMatch, 44100, 128, 128 / 44100).enabled).toBe(false);

    // Expression VO: dynamic gain & hairpin brightness ramp.
    const cresc = computeSoundFontNoteExpression("vocal", 64, 34, 114, 1.5, makeTimbre("vocal", 53));
    expect(cresc.startGain).toBeCloseTo(velocityToMusicalGain(34, 0.9), 6);
    expect(cresc.endGain).toBeCloseTo(velocityToMusicalGain(114, 0.9), 6);
    expect(cresc.endGain).toBeGreaterThan(cresc.startGain);
    expect(velocityToBrightnessScale(114)).toBeGreaterThan(velocityToBrightnessScale(34));
    expect(cresc.endCutoffHz).toBeGreaterThan(cresc.startCutoffHz);
    expect(cresc.shouldRampFilter()).toBe(true);
    expect(SoundFontNoteExpression.forNote("piano", 60, 80, 80, 1.0).shouldRampFilter()).toBe(false);

    // requiredSampleIndicesFor returns sorted unique indices.
    const events: TimedEvent[] = [
      {
        eventId: "e1",
        partId: "p1",
        staffId: "s1",
        voiceSlot: 1,
        measureId: "m1",
        instrument: "piano",
        startBeat: { num: 0, den: 1 },
        durationBeat: { num: 1, den: 1 },
        startSec: 0,
        durationSec: 0.5,
        timingOffsetUs: 0,
        midiPitch: 60,
        velocity: 80,
        endVelocity: 80,
      },
    ];
    expect(cat.requiredSampleIndicesFor(events, [makeTimbre("piano", 1)])).toEqual([0]);
  });

  it("preserves Bass vocal formants, scales brightness monotonically, and suppresses default acoustic vibrato", () => {
    const bassTimbre = (overrides: Partial<PartTimbrePlan> = {}): PartTimbrePlan => ({
      ...makeTimbre("vocal", 53),
      brightnessPct: 58,
      vibratoDepthCents: 12,
      vibratoRateTenthsHz: 52,
      ...overrides,
    });

    const bassC3 = SoundFontNoteExpression.forNote("vocal", 48, 80, 80, 1.0, bassTimbre());
    expect(bassC3.startCutoffHz).toBeGreaterThanOrEqual(2400);
    expect(bassC3.vibrato).toBeUndefined();

    const cutoffs = [10, 35, 58, 80, 100].map(
      (brightnessPct) => SoundFontNoteExpression.forNote("vocal", 48, 80, 80, 1.0, bassTimbre({ brightnessPct })).startCutoffHz
    );
    for (let i = 1; i < cutoffs.length; i += 1) {
      expect(cutoffs[i]!).toBeGreaterThan(cutoffs[i - 1]!);
    }

    const hairpin = SoundFontNoteExpression.forNote("vocal", 48, 34, 114, 1.5, bassTimbre());
    expect(hairpin.endCutoffHz / hairpin.startCutoffHz).toBeCloseTo(
      velocityToBrightnessScale(114) / velocityToBrightnessScale(34),
      2
    );

    const boosted = SoundFontNoteExpression.forNote("vocal", 60, 80, 80, 1.0, bassTimbre({ vibratoDepthCents: 28, vibratoRateTenthsHz: 52 }));
    expect(boosted.vibrato).toEqual({ enabled: true, depthCents: 16, rateHz: 5.2 });
  });
});
