import { PlaybackDomainError } from "./errors";

export const MAX_SOUNDFONT_BYTES = 128 * 1024 * 1024;
export const MAX_RIFF_DEPTH = 4;
export const MAX_RIFF_CHUNKS = 256;
export const MAX_SF_PRESETS = 2048;
export const MAX_SF_INSTRUMENTS = 4096;
export const MAX_SF_BAGS = 65_536;
export const MAX_SF_GENERATORS = 262_144;
export const MAX_SF_SAMPLES = 16_384;

const PHDR_STRIDE = 38;
const BAG_STRIDE = 4;
const GEN_STRIDE = 4;
const INST_STRIDE = 22;
const SHDR_STRIDE = 46;
const COARSE_OFFSET_SCALE = 32_768;
const SAMPLE_TYPE_COMPRESSED = 0x10;
const SAMPLE_TYPE_ROM = 0x8000;

export type SoundFontFormat = "sf2" | "sf3";

export interface SoundFontSampleHeader {
  readonly index: number;
  readonly name: string;
  readonly start: number;
  readonly end: number;
  readonly startLoop: number;
  readonly endLoop: number;
  readonly sampleRate: number;
  readonly originalPitch: number;
  readonly pitchCorrection: number;
  readonly sampleLink: number;
  readonly sampleType: number;
  readonly isCompressed: boolean;
  readonly isRom: boolean;
}

export interface SoundFontZone {
  readonly zoneIndex: number;
  readonly sampleIndex: number;
  readonly minKey: number;
  readonly maxKey: number;
  readonly minVelocity: number;
  readonly maxVelocity: number;
  readonly coarseTune: number;
  readonly fineTune: number;
  readonly sampleModes: number;
  readonly rootKey: number;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly startLoopOffset: number;
  readonly endLoopOffset: number;
}

export interface SoundFontPreset {
  readonly name: string;
  readonly preset: number;
  readonly bank: number;
  readonly zones: readonly SoundFontZone[];
}

export interface ParsedSoundFont {
  readonly format: SoundFontFormat;
  readonly name: string;
  readonly versionMajor: number;
  readonly versionMinor: number;
  readonly smplBytes: Uint8Array;
  readonly samples: readonly SoundFontSampleHeader[];
  readonly presets: readonly SoundFontPreset[];
}

export interface ParseSoundFontOptions {
  readonly maxBytes?: number;
}

interface RawGenBag {
  minKey: number; maxKey: number; minVel: number; maxVel: number;
  coarseTune: number; fineTune: number; sampleModes: number; rootKey: number;
  startFine: number; endFine: number; startLoopFine: number; endLoopFine: number;
  startCoarse: number; endCoarse: number; startLoopCoarse: number; endLoopCoarse: number;
  instrument?: number; sampleId?: number;
}

interface PdtaTables {
  phdr?: Uint8Array; pbag?: Uint8Array; pgen?: Uint8Array;
  inst?: Uint8Array; ibag?: Uint8Array; igen?: Uint8Array; shdr?: Uint8Array;
}

interface WalkState {
  chunks: number; versionMajor: number; versionMinor: number;
  hasIfil: boolean; name: string; smplBytes?: Uint8Array;
  seenLists: Set<string>; pdta: PdtaTables;
}

const PDTA_KEYS = new Set(["phdr", "pbag", "pgen", "inst", "ibag", "igen", "shdr"]);

function invalid(message: string): never {
  throw new PlaybackDomainError("ErrInvalidPlaybackPlan", message);
}

const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);
const readFourCC = (b: Uint8Array, o: number): string =>
  String.fromCharCode(b[o]!, b[o + 1]!, b[o + 2]!, b[o + 3]!);

function readAsciiZ(bytes: Uint8Array, offset: number, maxLen: number): string {
  const limit = Math.min(bytes.byteLength, offset + maxLen);
  let end = offset;
  while (end < limit && bytes[end] !== 0) end += 1;
  let out = "";
  for (let i = offset; i < end; i += 1) out += String.fromCharCode(bytes[i]!);
  return out.trim();
}

function makeDefaultGenBag(): RawGenBag {
  return {
    minKey: 0, maxKey: 127, minVel: 0, maxVel: 127,
    coarseTune: 0, fineTune: 0, sampleModes: 0, rootKey: -1,
    startFine: 0, endFine: 0, startLoopFine: 0, endLoopFine: 0,
    startCoarse: 0, endCoarse: 0, startLoopCoarse: 0, endLoopCoarse: 0,
  };
}

function applyGen(bag: RawGenBag, oper: number, u16: number, i16: number): void {
  switch (oper) {
    case 0: bag.startFine = i16; break;
    case 1: bag.endFine = i16; break;
    case 2: bag.startLoopFine = i16; break;
    case 3: bag.endLoopFine = i16; break;
    case 4: bag.startCoarse = i16; break;
    case 12: bag.endCoarse = i16; break;
    case 41: bag.instrument = u16; break;
    case 43: bag.minKey = u16 & 0xff; bag.maxKey = (u16 >>> 8) & 0xff; break;
    case 44: bag.minVel = u16 & 0xff; bag.maxVel = (u16 >>> 8) & 0xff; break;
    case 45: bag.startLoopCoarse = i16; break;
    case 50: bag.endLoopCoarse = i16; break;
    case 51: bag.coarseTune = i16; break;
    case 52: bag.fineTune = i16; break;
    case 53: bag.sampleId = u16; break;
    case 54: bag.sampleModes = u16; break;
    case 58: if (i16 >= 0 && i16 <= 127) bag.rootKey = i16; break;
    default: break;
  }
}

function readBagSlice(dv: DataView, start: number, end: number, base?: RawGenBag): RawGenBag {
  const bag: RawGenBag = base ? { ...base, instrument: undefined, sampleId: undefined } : makeDefaultGenBag();
  for (let g = start; g < end; g += 1) {
    const o = g * GEN_STRIDE;
    applyGen(bag, dv.getUint16(o, true), dv.getUint16(o + 2, true), dv.getInt16(o + 2, true));
  }
  return bag;
}

function resolveZoneBags(
  bagStart: number,
  bagEnd: number,
  bagNdxs: Uint16Array,
  genView: DataView,
  termKey: "instrument" | "sampleId"
): RawGenBag[] {
  if (bagEnd <= bagStart) return [];
  const first = readBagSlice(genView, bagNdxs[bagStart]!, bagNdxs[bagStart + 1]!);
  const globalBag = first[termKey] === undefined ? first : undefined;
  const out: RawGenBag[] = globalBag ? [] : [first];
  for (let b = bagStart + 1; b < bagEnd; b += 1) {
    const bag = readBagSlice(genView, bagNdxs[b]!, bagNdxs[b + 1]!, globalBag);
    if (bag[termKey] !== undefined) out.push(bag);
  }
  return out;
}

function assertMonotonicIndices(
  table: Uint8Array,
  stride: number,
  indexOffset: number,
  maxExclusive: number,
  label: string
): Uint16Array {
  const count = table.byteLength / stride;
  const dv = viewOf(table);
  const out = new Uint16Array(count);
  let prev = 0;
  for (let i = 0; i < count; i += 1) {
    const val = dv.getUint16(i * stride + indexOffset, true);
    if (val < prev || val > maxExclusive) invalid(`SoundFont ${label} index out of order or bounds`);
    out[i] = val;
    prev = val;
  }
  return out;
}

function validateTable(
  bytes: Uint8Array | undefined,
  stride: number,
  minRecords: number,
  maxNonSentinel: number,
  label: string
): Uint8Array {
  if (!bytes) invalid(`SoundFont missing required '${label}' table`);
  if (bytes.byteLength % stride !== 0) invalid(`SoundFont '${label}' has invalid record stride`);
  const records = bytes.byteLength / stride;
  if (records < minRecords) invalid(`SoundFont '${label}' has too few records`);
  if (records - (minRecords >= 2 ? 1 : 0) > maxNonSentinel) {
    invalid(`SoundFont '${label}' exceeds max record count`);
  }
  return bytes;
}

const hasOggMagic = (smpl: Uint8Array, s: number): boolean =>
  smpl[s] === 0x4f && smpl[s + 1] === 0x67 && smpl[s + 2] === 0x67 && smpl[s + 3] === 0x53;

function parseSampleHeaders(shdr: Uint8Array, smpl: Uint8Array): SoundFontSampleHeader[] {
  const dv = viewOf(shdr);
  const count = shdr.byteLength / SHDR_STRIDE - 1;
  const pcmFrames = Math.floor(smpl.byteLength / 2);
  const out: SoundFontSampleHeader[] = [];

  for (let i = 0; i < count; i += 1) {
    const o = i * SHDR_STRIDE;
    const start = dv.getUint32(o + 20, true);
    const end = dv.getUint32(o + 24, true);
    const sampleType = dv.getUint16(o + 44, true);
    const isRom = (sampleType & SAMPLE_TYPE_ROM) !== 0;
    const isCompressed = (sampleType & SAMPLE_TYPE_COMPRESSED) !== 0;

    if (!isRom) {
      if (isCompressed) {
        if (start >= end || end > smpl.byteLength || end - start < 4 || !hasOggMagic(smpl, start)) {
          invalid(`SoundFont SF3 sample ${i} has invalid range or missing OggS magic`);
        }
      } else if (start >= end || end > pcmFrames) {
        invalid(`SoundFont SF2 sample ${i} exceeds smpl frame bounds`);
      }
    }

    out.push(Object.freeze({
      index: i,
      name: readAsciiZ(shdr, o, 20),
      start,
      end,
      startLoop: dv.getUint32(o + 28, true),
      endLoop: dv.getUint32(o + 32, true),
      sampleRate: dv.getUint32(o + 36, true),
      originalPitch: shdr[o + 40]!,
      pitchCorrection: dv.getInt8(o + 41),
      sampleLink: dv.getUint16(o + 42, true),
      sampleType,
      isCompressed,
      isRom,
    }));
  }
  return out;
}

function handleSubchunk(state: WalkState, listType: string, fourcc: string, data: Uint8Array): void {
  if (listType === "INFO") {
    if (fourcc === "ifil") {
      if (state.hasIfil || data.byteLength !== 4) invalid("SoundFont invalid or duplicate ifil");
      const dv = viewOf(data);
      state.versionMajor = dv.getUint16(0, true);
      state.versionMinor = dv.getUint16(2, true);
      state.hasIfil = true;
    } else if (fourcc === "INAM") {
      state.name = readAsciiZ(data, 0, data.byteLength);
    }
    return;
  }
  if (listType === "sdta" && fourcc === "smpl") {
    if (state.smplBytes) invalid("SoundFont duplicate smpl chunk");
    state.smplBytes = data;
    return;
  }
  if (listType === "pdta" && PDTA_KEYS.has(fourcc)) {
    const key = fourcc as keyof PdtaTables;
    if (state.pdta[key]) invalid(`SoundFont duplicate '${key}' chunk`);
    state.pdta[key] = data;
  }
}

function walkList(
  bytes: Uint8Array,
  view: DataView,
  start: number,
  end: number,
  listType: string,
  depth: number,
  state: WalkState
): void {
  if (depth > MAX_RIFF_DEPTH) invalid("SoundFont exceeds maximum RIFF nesting depth");
  let offset = start;
  while (offset < end) {
    if (offset + 8 > end) invalid("SoundFont truncated subchunk header");
    state.chunks += 1;
    if (state.chunks > MAX_RIFF_CHUNKS) invalid("SoundFont exceeds maximum RIFF chunk count");

    const fourcc = readFourCC(bytes, offset);
    const size = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    const nextOffset = dataStart + size + (size & 1);
    if (dataEnd > end || nextOffset <= offset || nextOffset > end + 1) {
      invalid("SoundFont subchunk size exceeds container bounds");
    }

    if (fourcc === "LIST") {
      if (size < 4) invalid("SoundFont truncated LIST chunk");
      const childType = readFourCC(bytes, dataStart);
      if (depth === 1 && (childType === "INFO" || childType === "sdta" || childType === "pdta")) {
        if (state.seenLists.has(childType)) invalid(`SoundFont duplicate LIST '${childType}'`);
        state.seenLists.add(childType);
      }
      walkList(bytes, view, dataStart + 4, dataEnd, childType, depth + 1, state);
    } else {
      handleSubchunk(state, listType, fourcc, bytes.subarray(dataStart, dataEnd));
    }
    offset = nextOffset;
  }
}

function combineZone(
  pBag: RawGenBag,
  iBag: RawGenBag,
  sample: SoundFontSampleHeader,
  pcmFrames: number,
  zoneIndex: number
): SoundFontZone | null {
  const minKey = Math.max(pBag.minKey, iBag.minKey);
  const maxKey = Math.min(pBag.maxKey, iBag.maxKey);
  const minVelocity = Math.max(pBag.minVel, iBag.minVel);
  const maxVelocity = Math.min(pBag.maxVel, iBag.maxVel);
  if (minKey > maxKey || minVelocity > maxVelocity) return null;

  const startOffset = iBag.startFine + iBag.startCoarse * COARSE_OFFSET_SCALE;
  const endOffset = iBag.endFine + iBag.endCoarse * COARSE_OFFSET_SCALE;
  const startLoopOffset = iBag.startLoopFine + iBag.startLoopCoarse * COARSE_OFFSET_SCALE;
  const endLoopOffset = iBag.endLoopFine + iBag.endLoopCoarse * COARSE_OFFSET_SCALE;

  if (!sample.isCompressed) {
    const effStart = sample.start + startOffset;
    const effEnd = sample.end + endOffset;
    if (effStart < 0 || effStart >= effEnd || effEnd > pcmFrames) {
      invalid("SoundFont SF2 zone offset exceeds smpl frame bounds");
    }
  }

  return Object.freeze({
    zoneIndex, sampleIndex: sample.index, minKey, maxKey, minVelocity, maxVelocity,
    coarseTune: pBag.coarseTune + iBag.coarseTune, fineTune: pBag.fineTune + iBag.fineTune,
    sampleModes: iBag.sampleModes, rootKey: iBag.rootKey,
    startOffset, endOffset, startLoopOffset, endLoopOffset,
  });
}

function assemblePresets(
  pdta: Required<PdtaTables>,
  samples: readonly SoundFontSampleHeader[],
  pcmFrames: number
): readonly SoundFontPreset[] {
  const instCount = pdta.inst.byteLength / INST_STRIDE - 1;
  const presetCount = pdta.phdr.byteLength / PHDR_STRIDE - 1;
  const phdrBagNdxs = assertMonotonicIndices(pdta.phdr, PHDR_STRIDE, 24, pdta.pbag.byteLength / BAG_STRIDE - 1, "phdr");
  const pbagGenNdxs = assertMonotonicIndices(pdta.pbag, BAG_STRIDE, 0, pdta.pgen.byteLength / GEN_STRIDE, "pbag");
  const instBagNdxs = assertMonotonicIndices(pdta.inst, INST_STRIDE, 20, pdta.ibag.byteLength / BAG_STRIDE - 1, "inst");
  const ibagGenNdxs = assertMonotonicIndices(pdta.ibag, BAG_STRIDE, 0, pdta.igen.byteLength / GEN_STRIDE, "ibag");

  const pgenView = viewOf(pdta.pgen);
  const igenView = viewOf(pdta.igen);
  const instZones = Array.from({ length: instCount }, (_, i) =>
    resolveZoneBags(instBagNdxs[i]!, instBagNdxs[i + 1]!, ibagGenNdxs, igenView, "sampleId")
  );
  const phdrView = viewOf(pdta.phdr);
  const presets: SoundFontPreset[] = [];
  let playable = 0;

  for (let p = 0; p < presetCount; p += 1) {
    const o = p * PHDR_STRIDE;
    const pBags = resolveZoneBags(phdrBagNdxs[p]!, phdrBagNdxs[p + 1]!, pbagGenNdxs, pgenView, "instrument");
    const zones: SoundFontZone[] = [];
    for (const pBag of pBags) {
      const instIdx = pBag.instrument!;
      if (instIdx >= instCount) invalid(`SoundFont preset references invalid instrument ${instIdx}`);
      for (const iBag of instZones[instIdx]!) {
        const sampleIdx = iBag.sampleId!;
        if (sampleIdx >= samples.length) invalid(`SoundFont instrument references invalid sample ${sampleIdx}`);
        const sample = samples[sampleIdx]!;
        if (sample.isRom) continue;
        const zone = combineZone(pBag, iBag, sample, pcmFrames, zones.length);
        if (zone) zones.push(zone);
      }
    }
    if (zones.length > 0) playable += 1;
    presets.push(Object.freeze({
      name: readAsciiZ(pdta.phdr, o, 20),
      preset: phdrView.getUint16(o + 20, true),
      bank: phdrView.getUint16(o + 22, true),
      zones: Object.freeze(zones),
    }));
  }

  if (playable === 0) invalid("SoundFont contains zero playable presets");
  return Object.freeze(presets);
}

/** Specification encapsulating RIFF/sfbk validation, DoS ceilings, and SF2/SF3 assembly. */
export class SoundFontBinarySpecification {
  private readonly maxBytes: number;

  constructor(options?: ParseSoundFontOptions) {
    const raw = options?.maxBytes ?? MAX_SOUNDFONT_BYTES;
    this.maxBytes = Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : MAX_SOUNDFONT_BYTES;
  }

  parse(input: ArrayBuffer | Uint8Array): ParsedSoundFont {
    const bytes = input instanceof Uint8Array
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);
    if (bytes.byteLength < 12) invalid("SoundFont binary is empty or truncated");
    if (bytes.byteLength > this.maxBytes) invalid(`SoundFont binary exceeds ${this.maxBytes} bytes`);

    const view = viewOf(bytes);
    if (readFourCC(bytes, 0) !== "RIFF" || readFourCC(bytes, 8) !== "sfbk") {
      invalid("SoundFont missing RIFF/sfbk header");
    }
    const riffSize = view.getUint32(4, true);
    if (riffSize < 4 || 8 + riffSize > bytes.byteLength) {
      invalid("SoundFont RIFF declared size exceeds buffer bounds");
    }

    const state: WalkState = {
      chunks: 1, versionMajor: 2, versionMinor: 1, hasIfil: false,
      name: "SoundFont", seenLists: new Set<string>(), pdta: {},
    };
    walkList(bytes, view, 12, 8 + riffSize, "sfbk", 1, state);
    if (!state.smplBytes) invalid("SoundFont missing required 'smpl' chunk");

    const pdta: Required<PdtaTables> = {
      phdr: validateTable(state.pdta.phdr, PHDR_STRIDE, 2, MAX_SF_PRESETS, "phdr"),
      pbag: validateTable(state.pdta.pbag, BAG_STRIDE, 1, MAX_SF_BAGS, "pbag"),
      pgen: validateTable(state.pdta.pgen, GEN_STRIDE, 0, MAX_SF_GENERATORS, "pgen"),
      inst: validateTable(state.pdta.inst, INST_STRIDE, 2, MAX_SF_INSTRUMENTS, "inst"),
      ibag: validateTable(state.pdta.ibag, BAG_STRIDE, 1, MAX_SF_BAGS, "ibag"),
      igen: validateTable(state.pdta.igen, GEN_STRIDE, 0, MAX_SF_GENERATORS, "igen"),
      shdr: validateTable(state.pdta.shdr, SHDR_STRIDE, 2, MAX_SF_SAMPLES, "shdr"),
    };

    const samples = Object.freeze(parseSampleHeaders(pdta.shdr, state.smplBytes));
    const presets = assemblePresets(pdta, samples, Math.floor(state.smplBytes.byteLength / 2));
    const hasCompressed = samples.some((s) => !s.isRom && s.isCompressed);

    return Object.freeze({
      format: (state.versionMajor >= 3 || hasCompressed ? "sf3" : "sf2") as SoundFontFormat,
      name: state.name || "SoundFont",
      versionMajor: state.versionMajor,
      versionMinor: state.versionMinor,
      smplBytes: state.smplBytes,
      samples,
      presets,
    });
  }
}

const DEFAULT_SPEC = new SoundFontBinarySpecification();

export function parseSoundFont(
  input: ArrayBuffer | Uint8Array,
  options?: ParseSoundFontOptions
): ParsedSoundFont {
  return options ? new SoundFontBinarySpecification(options).parse(input) : DEFAULT_SPEC.parse(input);
}
