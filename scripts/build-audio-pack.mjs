#!/usr/bin/env node
/**
 * Deterministic offline 18-asset SATB + Piano audio pack generator & verifier for jiwa.
 *
 * Modes:
 *   node scripts/build-audio-pack.mjs [--rebuild-piano] [--source-dir <wav-dir>]
 *       Builds 14 Piano mono 44.1 kHz 96 kbps CBR MP3s (Gb2 + C3..C6) and 4 Vocal
 *       16-bit 22.05 kHz mono PCM WAV excitation zones (E2, C3, C4, C5) with exact
 *       zero-crossing loop continuity, writing manifest.json (v2.0) & LICENSE.txt.
 *
 *   node scripts/build-audio-pack.mjs --verify
 *       Verifies all 18 audio files exist, validates manifest.json SHA-256 checksums,
 *       enforces totalBytes <= 460,800 (450 KB) and vocalBytes <= 131,072 (128 KB),
 *       checks LICENSE.txt, and asserts |s[loopStart] - s[loopEnd]| < 0.005 on all 4 WAVs.
 */

import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const AUDIO_DIR = path.join(REPO_ROOT, "web", "public", "audio");
const MANIFEST_PATH = path.join(AUDIO_DIR, "manifest.json");
const LICENSE_PATH = path.join(AUDIO_DIR, "LICENSE.txt");
const STUDIO_DIR = path.join(AUDIO_DIR, "studio");
const STUDIO_MANIFEST_PATH = path.join(AUDIO_DIR, "studio-bank.json");

const PIANO_SAMPLE_RATE = 44100;
const PIANO_DURATION_SEC = 1.8;
const PIANO_BITRATE_KBPS = 96;

const VOCAL_SAMPLE_RATE = 22050;
const VOCAL_DURATION_SEC = 0.6;
const MAX_LOOP_DISCONTINUITY = 0.005;

const MAX_BUDGET_BYTES = 460800; // 450 KB total pack ceiling
const MAX_VOCAL_BUDGET_BYTES = 131072; // 128 KB vocal WAV ceiling

const STUDIO_SAMPLE_RATE = 22050;
const STUDIO_LOOP_DURATION_SEC = 0.55;
const STUDIO_ONESHOT_DURATION_SEC = 0.7;
const STUDIO_IR_DURATION_SEC = 1.1;
const STUDIO_MAX_BUDGET_BYTES = 1572864; // 1.5 MB lazy studio bank ceiling

const STUDIO_FAMILY_SPECS = {
  choir: {
    loop: true,
    zones: [
      { zoneId: 40, note: "E2", slug: "e2" },
      { zoneId: 48, note: "C3", slug: "c3" },
      { zoneId: 60, note: "C4", slug: "c4" },
      { zoneId: 72, note: "C5", slug: "c5" },
    ],
  },
  strings: {
    loop: true,
    zones: [
      { zoneId: 36, note: "C2", slug: "c2" },
      { zoneId: 55, note: "G3", slug: "g3" },
      { zoneId: 62, note: "D4", slug: "d4" },
      { zoneId: 81, note: "A5", slug: "a5" },
    ],
  },
  brass: {
    loop: true,
    zones: [
      { zoneId: 41, note: "F2", slug: "f2" },
      { zoneId: 48, note: "C3", slug: "c3" },
      { zoneId: 67, note: "G4", slug: "g4" },
      { zoneId: 72, note: "C5", slug: "c5" },
    ],
  },
  woodwinds: {
    loop: true,
    zones: [
      { zoneId: 48, note: "C3", slug: "c3" },
      { zoneId: 67, note: "G4", slug: "g4" },
      { zoneId: 72, note: "C5", slug: "c5" },
      { zoneId: 79, note: "G5", slug: "g5" },
    ],
  },
  piano: {
    loop: false,
    zones: [
      { zoneId: 36, note: "C2", slug: "c2" },
      { zoneId: 48, note: "C3", slug: "c3" },
      { zoneId: 60, note: "C4", slug: "c4" },
      { zoneId: 72, note: "C5", slug: "c5" },
    ],
  },
  organ: {
    loop: true,
    zones: [
      { zoneId: 36, note: "C2", slug: "c2" },
      { zoneId: 60, note: "C4", slug: "c4" },
      { zoneId: 84, note: "C6", slug: "c6" },
    ],
  },
  percussion: {
    loop: false,
    zones: [
      { zoneId: 36, note: "C2", slug: "c2" },
      { zoneId: 43, note: "G2", slug: "g2" },
      { zoneId: 60, note: "C4", slug: "c4" },
    ],
  },
};

const STUDIO_REQUIRED_FAMILIES = ["choir", "strings", "brass", "woodwinds", "piano"];
const STUDIO_ALL_FAMILIES = Object.keys(STUDIO_FAMILY_SPECS);
const STUDIO_IR_FILE = "studio/ir-concert-hall.wav";
const STUDIO_IR_ID = "concert-hall";

const PIANO_ZONES = [
  { zoneId: 42, note: "Gb2", slug: "gb2" },
  { zoneId: 48, note: "C3", slug: "c3" },
  { zoneId: 51, note: "Eb3", slug: "eb3" },
  { zoneId: 54, note: "Gb3", slug: "gb3" },
  { zoneId: 57, note: "A3", slug: "a3" },
  { zoneId: 60, note: "C4", slug: "c4" },
  { zoneId: 63, note: "Eb4", slug: "eb4" },
  { zoneId: 66, note: "Gb4", slug: "gb4" },
  { zoneId: 69, note: "A4", slug: "a4" },
  { zoneId: 72, note: "C5", slug: "c5" },
  { zoneId: 75, note: "Eb5", slug: "eb5" },
  { zoneId: 78, note: "Gb5", slug: "gb5" },
  { zoneId: 81, note: "A5", slug: "a5" },
  { zoneId: 84, note: "C6", slug: "c6" },
];

const VOCAL_ZONES = [
  { zoneId: 40, note: "E2", slug: "e2" },
  { zoneId: 48, note: "C3", slug: "c3" },
  { zoneId: 60, note: "C4", slug: "c4" },
  { zoneId: 72, note: "C5", slug: "c5" },
];

function pianoFilename(zone) {
  return `piano-${zone.zoneId}-${zone.slug}.mp3`;
}

function vocalFilename(zone) {
  return `vocal-${zone.zoneId}-${zone.slug}.wav`;
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function synthesizePianoSamples(midi) {
  const numSamples = Math.floor(PIANO_SAMPLE_RATE * PIANO_DURATION_SEC);
  const pcm = new Float64Array(numSamples);
  const f0 = midiToFreq(midi);

  const registerRatio = Math.max(0, Math.min(1, (midi - 42) / (84 - 42)));
  const B = 0.0001 + 0.00055 * Math.pow(registerRatio, 1.6);
  const maxPartials = Math.min(18, Math.floor((PIANO_SAMPLE_RATE * 0.44) / f0));

  const partials = [];
  for (let n = 1; n <= maxPartials; n++) {
    const fn = n * f0 * Math.sqrt(1 + B * n * n);
    if (fn >= PIANO_SAMPLE_RATE * 0.45) break;

    const spectralTilt = 1.25 - 0.25 * registerRatio;
    const amp = Math.pow(n, -spectralTilt) * (n === 1 ? 1.0 : 0.88);
    const registerDecay = 1.0 + 1.35 * registerRatio;
    const fastDecay = (4.8 + 1.4 * n) * registerDecay;
    const slowDecay = (1.15 + 0.35 * Math.sqrt(n)) * registerDecay;

    partials.push({
      omega: 2 * Math.PI * fn,
      amp,
      fastDecay,
      slowDecay,
      detuneOmega: 2 * Math.PI * fn * (1 + (n % 2 === 0 ? 0.00045 : -0.00038)),
    });
  }

  const rng = createRng(0x4a495741 ^ (midi * 2654435761));
  let feltLp = 0;
  const feltCutoff = Math.min(0.45, (f0 * 4.5) / PIANO_SAMPLE_RATE);

  let boardLp = 0;
  const boardCutoffHz = Math.min(9500, Math.max(2400, f0 * 8.5));
  const boardAlpha = Math.min(
    0.92,
    (2 * Math.PI * boardCutoffHz) / (PIANO_SAMPLE_RATE + 2 * Math.PI * boardCutoffHz)
  );

  const attackSec = 0.0035;
  const tailFadeSec = 0.06;

  for (let i = 0; i < numSamples; i++) {
    const t = i / PIANO_SAMPLE_RATE;
    const attackEnv = t < attackSec ? t / attackSec : 1.0;
    const remaining = PIANO_DURATION_SEC - t;
    const tailEnv = remaining < tailFadeSec ? Math.max(0, remaining / tailFadeSec) : 1.0;

    let stringSum = 0;
    for (let p = 0; p < partials.length; p++) {
      const part = partials[p];
      const env = 0.42 * Math.exp(-part.fastDecay * t) + 0.58 * Math.exp(-part.slowDecay * t);
      const wave =
        0.65 * Math.sin(part.omega * t) +
        0.35 * Math.sin(part.detuneOmega * t + 0.35);
      stringSum += part.amp * env * wave;
    }

    const white = rng() * 2 - 1;
    feltLp += feltCutoff * (white - feltLp);
    const hammerBurst = feltLp * Math.exp(-t / 0.0045) * 0.22;

    const raw = (stringSum * 0.38 + hammerBurst) * attackEnv * tailEnv;
    boardLp += boardAlpha * (raw - boardLp);
    pcm[i] = boardLp;
  }

  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 0 ? 0.841 / peak : 1;
  const int16 = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    int16[i] = Math.round(Math.max(-1, Math.min(1, pcm[i] * scale)) * 32767);
  }
  return int16;
}

/**
 * Synthesizes a warm band-limited glottal harmonic pulse train at 22.05 kHz
 * using half-sample symmetric cosine harmonics over an exact integer cycle count.
 * Because cos(2*pi*h*k0*(i+0.5)/N) satisfies s[0] === s[N-1] and zero DC offset,
 * looping [0..N) in Web Audio produces seamless zero-click continuity.
 */
function synthesizeVocalExcitationSamples(midi) {
  const numSamples = Math.round(VOCAL_SAMPLE_RATE * VOCAL_DURATION_SEC);
  const f0 = midiToFreq(midi);
  const k0 = Math.max(1, Math.round((f0 * numSamples) / VOCAL_SAMPLE_RATE));
  const maxHarmonic = Math.min(24, Math.floor((numSamples * 0.42) / k0));

  const pcm = new Float64Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    const phaseBase = (2 * Math.PI * k0 * (i + 0.5)) / numSamples;
    let sum = 0;
    for (let h = 1; h <= maxHarmonic; h++) {
      // Soft glottal spectral roll-off (~1/h^1.45) with gentle odd-harmonic warmth
      const tilt = Math.pow(h, -1.45);
      const rolloff = 0.5 * (1 + Math.cos((Math.PI * h) / (maxHarmonic + 1)));
      sum += tilt * rolloff * Math.cos(h * phaseBase);
    }
    pcm[i] = sum;
  }

  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 0 ? 0.75 / peak : 1;
  const int16 = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    int16[i] = Math.round(Math.max(-1, Math.min(1, pcm[i] * scale)) * 32767);
  }
  return int16;
}

function encodeWav16(int16Samples, sampleRate) {
  const dataBytes = int16Samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < int16Samples.length; i++) {
    buf.writeInt16LE(int16Samples[i], 44 + i * 2);
  }
  return buf;
}

function encodeWav16Stereo(leftInt16, rightInt16, sampleRate) {
  if (leftInt16.length !== rightInt16.length) {
    throw new Error("Stereo WAV channels must have identical frame counts");
  }
  const frames = leftInt16.length;
  const dataBytes = frames * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < frames; i++) {
    const offset = 44 + i * 4;
    buf.writeInt16LE(leftInt16[i], offset);
    buf.writeInt16LE(rightInt16[i], offset + 2);
  }
  return buf;
}

function parseWav16(buf) {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid WAV header");
  }
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataStart = -1;
  let dataSize = 0;
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    if (chunkId === "fmt " && chunkSize >= 16) {
      channels = buf.readUInt16LE(offset + 10);
      sampleRate = buf.readUInt32LE(offset + 12);
      bitsPerSample = buf.readUInt16LE(offset + 22);
    } else if (chunkId === "data") {
      dataStart = offset + 8;
      dataSize = chunkSize;
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if ((channels !== 1 && channels !== 2) || bitsPerSample !== 16) {
    throw new Error(`Expected 16-bit mono/stereo WAV, got ${channels}ch ${bitsPerSample}-bit`);
  }
  if (dataStart < 0 || dataStart + dataSize > buf.length) {
    throw new Error("Missing or truncated WAV data chunk");
  }
  const frameCount = Math.floor(dataSize / (2 * channels));
  const left = new Float32Array(frameCount);
  const right = channels === 2 ? new Float32Array(frameCount) : null;
  for (let i = 0; i < frameCount; i++) {
    const frameOffset = dataStart + i * 2 * channels;
    left[i] = buf.readInt16LE(frameOffset) / 32768;
    if (right) right[i] = buf.readInt16LE(frameOffset + 2) / 32768;
  }
  return { channels, sampleRate, bitsPerSample, frameCount, left, right };
}

function parseWav16Mono(buf) {
  const parsed = parseWav16(buf);
  if (parsed.channels !== 1) {
    throw new Error(`Expected 16-bit mono WAV, got ${parsed.channels}ch ${parsed.bitsPerSample}-bit`);
  }
  return { sampleRate: parsed.sampleRate, samples: parsed.left };
}

function resolveFfmpegBin() {
  const candidates = [];
  if (process.env.FFMPEG_BIN) candidates.push(process.env.FFMPEG_BIN);
  candidates.push("ffmpeg");
  for (const bin of candidates) {
    try {
      execFileSync(bin, ["-version"], { stdio: "ignore" });
      return bin;
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function findExternalWav(sourceDir, zone) {
  const candidates = [
    `piano-${zone.zoneId}-${zone.slug}.wav`,
    `${zone.zoneId}.wav`,
    `${zone.note}.wav`,
    `${zone.slug}.wav`,
  ];
  for (const name of candidates) {
    const candidate = path.join(sourceDir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Missing source WAV for zone ${zone.zoneId} (${zone.note}) in ${sourceDir}`);
}

function transcodeWavToMp3(ffmpegBin, wavPath, mp3Path, applyDurationLimit) {
  const afFilter = applyDurationLimit
    ? `atrim=0:${PIANO_DURATION_SEC},afade=t=out:st=${(PIANO_DURATION_SEC - 0.06).toFixed(3)}:d=0.06`
    : `afade=t=out:st=${(PIANO_DURATION_SEC - 0.06).toFixed(3)}:d=0.06`;

  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      wavPath,
      "-vn",
      "-map_metadata",
      "-1",
      "-ac",
      "1",
      "-ar",
      String(PIANO_SAMPLE_RATE),
      "-af",
      afFilter,
      "-c:a",
      "libmp3lame",
      "-b:a",
      `${PIANO_BITRATE_KBPS}k`,
      "-write_xing",
      "0",
      "-id3v2_version",
      "0",
      "-bitexact",
      mp3Path,
    ],
    { stdio: "inherit" }
  );
}

function sha256File(filePath) {
  const data = fs.readFileSync(filePath);
  return {
    bytes: data.byteLength,
    sha256: crypto.createHash("sha256").update(data).digest("hex"),
  };
}

function writeLicense() {
  const content = [
    "jiwa Local SATB + Piano Audio Pack License",
    "========================================",
    "License: CC0-1.0 (Public Domain Dedication)",
    "Origin: Deterministically synthesized in-repo via scripts/build-audio-pack.mjs",
    "        (zero third-party runtime CDN requests; 100% offline local static assets).",
    "Fast-Boot Pack (manifest.json v2.0):",
    "  - 14 Piano zones (Gb2, C3..C6): mono 44.1 kHz, 96 kbps CBR MP3",
    "  - 4 Vocal excitation zones (E2, C3, C4, C5): 16-bit mono 22.05 kHz PCM WAV",
    "",
    "Studio Sample Bank & Concert-Hall Impulse Response (studio-bank.json v1.0):",
    "  - License: CC0-1.0 (Public Domain Dedication)",
    "  - 26 Instrument zones across choir, strings, brass, woodwinds, piano, organ,",
    "    and percussion under web/public/audio/studio/*.wav (16-bit mono 22.05 kHz PCM WAV)",
    "  - 1 Stereo Concert-Hall IR: web/public/audio/studio/ir-concert-hall.wav",
    "    (16-bit stereo 22.05 kHz PCM WAV, 1.1s deterministic early reflections + tail)",
    "",
  ].join("\n");
  fs.writeFileSync(LICENSE_PATH, content, "utf8");
}

function normalizeToInt16(pcm, targetPeak) {
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    const abs = Math.abs(pcm[i]);
    if (abs > peak) peak = abs;
  }
  const scale = peak > 0 ? targetPeak / peak : 1;
  const out = new Int16Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) {
    out[i] = Math.round(Math.max(-1, Math.min(1, pcm[i] * scale)) * 32767);
  }
  return out;
}

function gaussian(x, center, width) {
  const d = (x - center) / width;
  return Math.exp(-0.5 * d * d);
}

function studioHarmonicWeight(family, h, f0, maxHarmonic) {
  const freq = h * f0;
  const rolloff = 0.5 * (1 + Math.cos((Math.PI * h) / (maxHarmonic + 1)));
  if (family === "choir") {
    const f1 = 1.0 * gaussian(freq, 560, 180);
    const f2 = 0.72 * gaussian(freq, 1180, 320);
    const f3 = 0.35 * gaussian(freq, 2550, 550);
    return (0.18 + f1 + f2 + f3) * Math.pow(h, -1.05) * rolloff;
  }
  if (family === "strings") {
    const body = 1.0 + 0.55 * gaussian(freq, 260, 110) + 0.4 * gaussian(freq, 540, 190);
    return body * Math.pow(h, -0.95) * rolloff;
  }
  if (family === "brass") {
    const bloom = 0.45 + 0.95 * gaussian(h, 3.6, 2.2);
    const hfRolloff = freq > 2600 ? Math.exp(-(freq - 2600) / 1400) : 1.0;
    return bloom * Math.pow(h, -0.85) * hfRolloff * rolloff;
  }
  if (family === "woodwinds") {
    return (h % 2 === 1 ? Math.pow(h, -1.12) : 0.26 * Math.pow(h, -1.55)) * rolloff;
  }
  // organ drawbars: 8', 4', 2-2/3', 2', 1-1/3', 1'
  const drawbars = { 1: 1.0, 2: 0.72, 3: 0.5, 4: 0.46, 6: 0.25, 8: 0.22 };
  return (drawbars[h] || 0) * rolloff;
}

function synthesizeSustainedStudioZone(family, midi) {
  const numSamples = Math.round(STUDIO_SAMPLE_RATE * STUDIO_LOOP_DURATION_SEC);
  const f0 = midiToFreq(midi);
  const k0 = Math.max(1, Math.round((f0 * numSamples) / STUDIO_SAMPLE_RATE));
  const maxHarmonic = Math.min(28, Math.floor((numSamples * 0.42) / k0));
  const pcm = new Float64Array(numSamples);

  const weights = new Float64Array(maxHarmonic + 1);
  for (let h = 1; h <= maxHarmonic; h++) {
    weights[h] = studioHarmonicWeight(family, h, f0, maxHarmonic);
  }

  for (let i = 0; i < numSamples; i++) {
    const phaseBase = (2 * Math.PI * k0 * (i + 0.5)) / numSamples;
    let sum = 0;
    for (let h = 1; h <= maxHarmonic; h++) {
      if (weights[h] > 0) sum += weights[h] * Math.cos(h * phaseBase);
    }
    pcm[i] = sum;
  }
  return normalizeToInt16(pcm, 0.78);
}

function synthesizeStudioPianoZone(midi) {
  const numSamples = Math.round(STUDIO_SAMPLE_RATE * STUDIO_ONESHOT_DURATION_SEC);
  const f0 = midiToFreq(midi);
  const reg = Math.max(0, Math.min(1, (midi - 36) / 36));
  const B = 0.00012 + 0.00045 * Math.pow(reg, 1.5);
  const maxPartials = Math.min(16, Math.floor((STUDIO_SAMPLE_RATE * 0.43) / f0));
  const rng = createRng(0x5049414e ^ (midi * 2654435761));
  const pcm = new Float64Array(numSamples);
  let lp = 0;
  let feltLp = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / STUDIO_SAMPLE_RATE;
    const attack = t < 0.003 ? t / 0.003 : 1.0;
    const rem = STUDIO_ONESHOT_DURATION_SEC - t;
    const tail = rem < 0.06 ? Math.max(0, rem / 0.06) : 1.0;
    let sum = 0;
    for (let n = 1; n <= maxPartials; n++) {
      const fn = n * f0 * Math.sqrt(1 + B * n * n);
      if (fn >= STUDIO_SAMPLE_RATE * 0.45) break;
      const amp = Math.pow(n, -1.18 + 0.18 * reg);
      const env = 0.45 * Math.exp(-(6.2 + 1.8 * n) * t) + 0.55 * Math.exp(-(1.9 + 0.5 * n) * t);
      sum += amp * env * (0.66 * Math.sin(2 * Math.PI * fn * t) + 0.34 * Math.sin(2 * Math.PI * fn * 1.0004 * t + 0.3));
    }
    feltLp += 0.35 * ((rng() * 2 - 1) - feltLp);
    const raw = (sum * 0.42 + feltLp * Math.exp(-t / 0.004) * 0.24) * attack * tail;
    lp += 0.72 * (raw - lp);
    pcm[i] = lp;
  }
  return normalizeToInt16(pcm, 0.84);
}

function synthesizeStudioPercussionZone(midi) {
  const numSamples = Math.round(STUDIO_SAMPLE_RATE * STUDIO_ONESHOT_DURATION_SEC);
  const f0 = midiToFreq(midi);
  const modes = [
    { ratio: 1.0, amp: 1.0, decay: 3.4 },
    { ratio: 1.5, amp: 0.62, decay: 5.8 },
    { ratio: 1.98, amp: 0.36, decay: 8.5 },
    { ratio: 2.44, amp: 0.2, decay: 12.0 },
  ];
  const rng = createRng(0x50455243 ^ (midi * 2654435761));
  const pcm = new Float64Array(numSamples);
  let strikeLp = 0;

  for (let i = 0; i < numSamples; i++) {
    const t = i / STUDIO_SAMPLE_RATE;
    const attack = t < 0.0018 ? t / 0.0018 : 1.0;
    const rem = STUDIO_ONESHOT_DURATION_SEC - t;
    const tail = rem < 0.06 ? Math.max(0, rem / 0.06) : 1.0;
    let modal = 0;
    for (const m of modes) {
      const fm = f0 * m.ratio;
      if (fm >= STUDIO_SAMPLE_RATE * 0.45) continue;
      modal += m.amp * Math.exp(-m.decay * t) * Math.sin(2 * Math.PI * fm * t);
    }
    strikeLp += 0.28 * ((rng() * 2 - 1) - strikeLp);
    const strike = strikeLp * Math.exp(-t / 0.008) * 0.55;
    pcm[i] = (modal * 0.72 + strike) * attack * tail;
  }
  return normalizeToInt16(pcm, 0.84);
}

function synthesizeConcertHallIrStereo() {
  const frames = Math.round(STUDIO_SAMPLE_RATE * STUDIO_IR_DURATION_SEC);
  const left = new Float64Array(frames);
  const right = new Float64Array(frames);
  const rng = createRng(0x4a495749);
  const earlyTapsMs = [12, 19, 27, 34, 43, 52, 61, 71, 82];

  for (let idx = 0; idx < earlyTapsMs.length; idx++) {
    const lIdx = Math.min(frames - 1, Math.round((earlyTapsMs[idx] / 1000) * STUDIO_SAMPLE_RATE));
    const rOffsetMs = earlyTapsMs[idx] + (idx % 2 === 0 ? 3.5 : -2.5);
    const rIdx = Math.min(frames - 1, Math.round((rOffsetMs / 1000) * STUDIO_SAMPLE_RATE));
    const gain = 0.65 * Math.pow(0.79, idx);
    left[lIdx] += gain * (idx % 2 === 0 ? 1 : -0.88);
    right[rIdx] += gain * (idx % 2 === 0 ? -0.84 : 1);
  }

  let lpL = 0;
  let lpR = 0;
  const rt60Decay = 6.9078 / STUDIO_IR_DURATION_SEC;
  const fadeFrames = Math.round(0.06 * STUDIO_SAMPLE_RATE);

  for (let i = 0; i < frames; i++) {
    const t = i / STUDIO_SAMPLE_RATE;
    const progress = t / STUDIO_IR_DURATION_SEC;
    const env = Math.exp(-rt60Decay * t) * Math.min(1, t / 0.02);
    const alpha = Math.max(0.08, 0.42 * (1 - 0.72 * progress));
    lpL += alpha * ((rng() * 2 - 1) - lpL);
    lpR += alpha * ((rng() * 2 - 1) - lpR);
    const fade = i >= frames - fadeFrames ? Math.max(0, (frames - 1 - i) / fadeFrames) : 1.0;
    left[i] = (left[i] + lpL * env * 0.55) * fade;
    right[i] = (right[i] + lpR * env * 0.55) * fade;
  }

  let peak = 0;
  for (let i = 0; i < frames; i++) {
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  const scale = peak > 0 ? 0.82 / peak : 1;
  const leftInt16 = new Int16Array(frames);
  const rightInt16 = new Int16Array(frames);
  for (let i = 0; i < frames; i++) {
    leftInt16[i] = Math.round(Math.max(-1, Math.min(1, left[i] * scale)) * 32767);
    rightInt16[i] = Math.round(Math.max(-1, Math.min(1, right[i] * scale)) * 32767);
  }
  return { leftInt16, rightInt16 };
}

function isSafeRelativeAssetPath(relPath) {
  if (typeof relPath !== "string" || relPath.length === 0) return false;
  if (relPath.startsWith("/") || relPath.startsWith("//")) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(relPath)) return false;
  if (relPath.includes("\\") || relPath.includes("?") || relPath.includes("#")) return false;
  return !relPath.split("/").includes("..");
}

function assertValidStudioUrl(entry, label) {
  if (!isSafeRelativeAssetPath(entry.file)) {
    throw new Error(`${label} has unsafe file path: ${String(entry.file)}`);
  }
  if (typeof entry.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(entry.sha256)) {
    throw new Error(`${label} has invalid sha256 digest`);
  }
  const expectedUrl = `${entry.file}?v=${entry.sha256}`;
  if (entry.url !== expectedUrl) {
    throw new Error(`${label} url mismatch: expected ${expectedUrl}, got ${String(entry.url)}`);
  }
}

function synthesizeStudioZoneEntry(family, spec, zone) {
  const relFile = `studio/${family}-${zone.zoneId}-${zone.slug}.wav`;
  const outPath = path.join(AUDIO_DIR, relFile);
  let int16;
  if (spec.loop) {
    int16 = synthesizeSustainedStudioZone(family, zone.zoneId);
  } else if (family === "piano") {
    int16 = synthesizeStudioPianoZone(zone.zoneId);
  } else {
    int16 = synthesizeStudioPercussionZone(zone.zoneId);
  }

  const wavBuf = encodeWav16(int16, STUDIO_SAMPLE_RATE);
  fs.writeFileSync(outPath, wavBuf);
  const { bytes, sha256 } = sha256File(outPath);
  const entry = {
    zoneId: zone.zoneId,
    note: zone.note,
    file: relFile,
    url: `${relFile}?v=${sha256}`,
    bytes,
    sha256,
    sampleRate: STUDIO_SAMPLE_RATE,
    loop: spec.loop,
  };
  if (!spec.loop) return entry;

  const { samples } = parseWav16Mono(wavBuf);
  const loopDelta = Math.abs(samples[0] - samples[samples.length - 1]);
  if (loopDelta >= MAX_LOOP_DISCONTINUITY) {
    throw new Error(`Studio WAV ${relFile} loop discontinuity ${loopDelta} >= ${MAX_LOOP_DISCONTINUITY}`);
  }
  return {
    ...entry,
    loopStartSample: 0,
    loopEndSample: samples.length,
    loopDelta: Number(loopDelta.toFixed(6)),
  };
}

function buildStudioBank() {
  fs.mkdirSync(STUDIO_DIR, { recursive: true });
  const families = {};
  let totalBytes = 0;
  let zoneCount = 0;

  for (const family of STUDIO_ALL_FAMILIES) {
    const spec = STUDIO_FAMILY_SPECS[family];
    const entries = spec.zones.map((zone) => synthesizeStudioZoneEntry(family, spec, zone));
    entries.sort((a, b) => a.zoneId - b.zoneId);
    for (const entry of entries) totalBytes += entry.bytes;
    zoneCount += entries.length;
    families[family] = entries;
  }

  const irOutPath = path.join(AUDIO_DIR, STUDIO_IR_FILE);
  const { leftInt16, rightInt16 } = synthesizeConcertHallIrStereo();
  fs.writeFileSync(irOutPath, encodeWav16Stereo(leftInt16, rightInt16, STUDIO_SAMPLE_RATE));
  const irStats = sha256File(irOutPath);
  totalBytes += irStats.bytes;

  const manifest = {
    schemaVersion: "1.0",
    license: "CC0-1.0",
    totalBytes,
    maxBudgetBytes: STUDIO_MAX_BUDGET_BYTES,
    encoding: {
      format: "wav",
      sampleRate: STUDIO_SAMPLE_RATE,
      bitDepth: 16,
      maxLoopDiscontinuity: MAX_LOOP_DISCONTINUITY,
    },
    impulseResponse: {
      id: STUDIO_IR_ID,
      file: STUDIO_IR_FILE,
      url: `${STUDIO_IR_FILE}?v=${irStats.sha256}`,
      channels: 2,
      sampleRate: STUDIO_SAMPLE_RATE,
      bitDepth: 16,
      durationSec: STUDIO_IR_DURATION_SEC,
      bytes: irStats.bytes,
      sha256: irStats.sha256,
    },
    families,
  };

  if (totalBytes > STUDIO_MAX_BUDGET_BYTES) {
    throw new Error(`Studio bank ${totalBytes} B exceeds ${STUDIO_MAX_BUDGET_BYTES} B`);
  }
  fs.writeFileSync(STUDIO_MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(
    `Built studio sample bank (${zoneCount} mono zone WAVs + 1 stereo IR) in ${path.relative(REPO_ROOT, STUDIO_DIR)}: total=${totalBytes} B (<= ${STUDIO_MAX_BUDGET_BYTES} B).`
  );
}

function signalStats(samples) {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
    sumSq += v * v;
  }
  return { peak, rms: samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0 };
}

function verifyStudioImpulseResponse(ir) {
  if (!ir || ir.id !== STUDIO_IR_ID || ir.channels !== 2 || ir.sampleRate !== STUDIO_SAMPLE_RATE) {
    throw new Error("Invalid impulseResponse metadata in studio-bank.json");
  }
  assertValidStudioUrl(ir, "impulseResponse");
  const irPath = path.join(AUDIO_DIR, ir.file);
  if (!fs.existsSync(irPath)) throw new Error(`Missing stereo IR asset: ${irPath}`);
  const actual = sha256File(irPath);
  if (actual.bytes !== ir.bytes || actual.sha256 !== ir.sha256) {
    throw new Error("Checksum/size mismatch for studio impulseResponse");
  }
  const parsed = parseWav16(fs.readFileSync(irPath));
  if (parsed.channels !== 2 || parsed.sampleRate !== STUDIO_SAMPLE_RATE || parsed.frameCount < 2) {
    throw new Error("Invalid stereo IR WAV encoding");
  }
  const leftStats = signalStats(parsed.left);
  const rightStats = signalStats(parsed.right);
  if (leftStats.rms <= 0 || rightStats.rms <= 0 || Math.max(leftStats.peak, rightStats.peak) > 0.9) {
    throw new Error("Stereo IR failed RMS or peak headroom invariant");
  }
  return actual.bytes;
}

function verifyStudioZone(family, spec, expected, entry) {
  const expectedFile = `studio/${family}-${expected.zoneId}-${expected.slug}.wav`;
  if (!entry || entry.file !== expectedFile || entry.note !== expected.note || entry.loop !== spec.loop) {
    throw new Error(`Missing or mismatched studio zone ${family}/${expected.zoneId}`);
  }
  assertValidStudioUrl(entry, `studio zone ${family}/${expected.zoneId}`);
  const filePath = path.join(AUDIO_DIR, entry.file);
  if (!fs.existsSync(filePath)) throw new Error(`Missing studio WAV asset: ${filePath}`);
  const actual = sha256File(filePath);
  if (actual.bytes <= 0 || actual.bytes !== entry.bytes || actual.sha256 !== entry.sha256) {
    throw new Error(`Checksum/size mismatch for ${entry.file}`);
  }
  const { sampleRate, samples } = parseWav16Mono(fs.readFileSync(filePath));
  if (sampleRate !== STUDIO_SAMPLE_RATE || samples.length < 2) {
    throw new Error(`Invalid WAV format in ${entry.file}`);
  }
  if (signalStats(samples).peak <= 0.05) {
    throw new Error(`Studio WAV ${entry.file} appears silent`);
  }
  if (!spec.loop) return actual.bytes;
  const loopStart = entry.loopStartSample ?? 0;
  const loopEnd = entry.loopEndSample ?? samples.length;
  const endIdx = loopEnd === samples.length ? samples.length - 1 : loopEnd;
  const delta = Math.abs(samples[loopStart] - samples[endIdx]);
  if (delta >= MAX_LOOP_DISCONTINUITY) {
    throw new Error(`Studio WAV ${entry.file} failed loop continuity: ${delta} >= ${MAX_LOOP_DISCONTINUITY}`);
  }
  return actual.bytes;
}

function verifyStudioBank(licenseText) {
  if (!licenseText.includes("Studio Sample Bank")) {
    throw new Error("LICENSE.txt must document Studio Sample Bank CC0-1.0 licensing.");
  }
  if (!fs.existsSync(STUDIO_MANIFEST_PATH)) {
    throw new Error(`Missing studio-bank.json at ${STUDIO_MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(fs.readFileSync(STUDIO_MANIFEST_PATH, "utf8"));
  if (manifest.schemaVersion !== "1.0" || manifest.license !== "CC0-1.0") {
    throw new Error("studio-bank.json must declare schemaVersion 1.0 and license CC0-1.0");
  }
  if (!manifest.families || typeof manifest.families !== "object") {
    throw new Error("studio-bank.json missing families object");
  }
  for (const req of STUDIO_REQUIRED_FAMILIES) {
    if (!Array.isArray(manifest.families[req]) || manifest.families[req].length === 0) {
      throw new Error(`studio-bank.json missing required family: ${req}`);
    }
  }

  let totalBytes = verifyStudioImpulseResponse(manifest.impulseResponse);
  let zoneCount = 0;
  for (const family of STUDIO_ALL_FAMILIES) {
    const spec = STUDIO_FAMILY_SPECS[family];
    const entries = manifest.families[family];
    if (!Array.isArray(entries) || entries.length !== spec.zones.length) {
      throw new Error(`studio-bank.json family ${family} expected ${spec.zones.length} zones`);
    }
    for (let i = 1; i < entries.length; i++) {
      if (entries[i].zoneId <= entries[i - 1].zoneId) {
        throw new Error(`studio-bank.json family ${family} zones must be strictly ascending`);
      }
    }
    for (const expected of spec.zones) {
      const entry = entries.find((z) => z.zoneId === expected.zoneId);
      totalBytes += verifyStudioZone(family, spec, expected, entry);
      zoneCount += 1;
    }
  }

  if (totalBytes !== manifest.totalBytes) {
    throw new Error(`studio-bank.json totalBytes mismatch (actual=${totalBytes}, manifest=${manifest.totalBytes})`);
  }
  if (totalBytes > STUDIO_MAX_BUDGET_BYTES) {
    throw new Error(`Studio bank ${totalBytes} B exceeds ${STUDIO_MAX_BUDGET_BYTES} B`);
  }
  console.log(
    `Verified studio-bank.json v1.0 (${zoneCount} mono zone WAVs + 1 stereo IR), CC0-1.0, ?v=<sha256> URLs: total=${totalBytes} B (<= ${STUDIO_MAX_BUDGET_BYTES} B).`
  );
}

function buildAudioPack(opts) {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jiwa-audio-pack-"));
  const ffmpegBin = resolveFfmpegBin();

  try {
    const pianoZones = [];
    let pianoBytes = 0;

    for (const zone of PIANO_ZONES) {
      const filename = pianoFilename(zone);
      const outMp3 = path.join(AUDIO_DIR, filename);
      const mustBuild = opts.rebuildPiano || Boolean(opts.sourceDir) || !fs.existsSync(outMp3);

      if (mustBuild) {
        if (!ffmpegBin) {
          throw new Error(
            `ffmpeg with libmp3lame is required to build ${filename}. Set FFMPEG_BIN or install ffmpeg.`
          );
        }
        if (opts.sourceDir) {
          const externalWav = findExternalWav(opts.sourceDir, zone);
          transcodeWavToMp3(ffmpegBin, externalWav, outMp3, true);
        } else {
          const int16 = synthesizePianoSamples(zone.zoneId);
          const wavPath = path.join(tmpDir, `piano-${zone.zoneId}-${zone.slug}.wav`);
          fs.writeFileSync(wavPath, encodeWav16(int16, PIANO_SAMPLE_RATE));
          transcodeWavToMp3(ffmpegBin, wavPath, outMp3, false);
        }
      }

      const { bytes, sha256 } = sha256File(outMp3);
      pianoBytes += bytes;
      pianoZones.push({
        zoneId: zone.zoneId,
        note: zone.note,
        file: filename,
        bytes,
        sha256,
      });
    }

    const vocalZones = [];
    let vocalBytes = 0;

    for (const zone of VOCAL_ZONES) {
      const filename = vocalFilename(zone);
      const outWav = path.join(AUDIO_DIR, filename);
      const int16 = synthesizeVocalExcitationSamples(zone.zoneId);
      const wavBuf = encodeWav16(int16, VOCAL_SAMPLE_RATE);
      fs.writeFileSync(outWav, wavBuf);

      const { samples } = parseWav16Mono(wavBuf);
      const loopStartSample = 0;
      const loopEndSample = samples.length;
      const loopDelta = Math.abs(samples[loopStartSample] - samples[samples.length - 1]);
      if (loopDelta >= MAX_LOOP_DISCONTINUITY) {
        throw new Error(
          `Vocal WAV ${filename} loop discontinuity ${loopDelta} >= ${MAX_LOOP_DISCONTINUITY}`
        );
      }

      const { bytes, sha256 } = sha256File(outWav);
      vocalBytes += bytes;
      vocalZones.push({
        zoneId: zone.zoneId,
        note: zone.note,
        file: filename,
        bytes,
        loopStartSample,
        loopEndSample,
        loopDelta: Number(loopDelta.toFixed(6)),
        sha256,
      });
    }

    writeLicense();

    const totalBytes = pianoBytes + vocalBytes;
    const manifest = {
      schemaVersion: "2.0",
      license: "CC0-1.0",
      totalBytes,
      maxBudgetBytes: MAX_BUDGET_BYTES,
      vocalBytes,
      maxVocalBudgetBytes: MAX_VOCAL_BUDGET_BYTES,
      pianoEncoding: {
        format: "mp3",
        channels: 1,
        sampleRate: PIANO_SAMPLE_RATE,
        bitrateKbps: PIANO_BITRATE_KBPS,
      },
      vocalEncoding: {
        format: "wav",
        channels: 1,
        sampleRate: VOCAL_SAMPLE_RATE,
        bitDepth: 16,
        maxLoopDiscontinuity: MAX_LOOP_DISCONTINUITY,
      },
      pianoZones,
      vocalZones,
    };

    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");

    if (vocalBytes > MAX_VOCAL_BUDGET_BYTES) {
      throw new Error(`Vocal WAV subtotal ${vocalBytes} B exceeds ${MAX_VOCAL_BUDGET_BYTES} B.`);
    }
    if (totalBytes > MAX_BUDGET_BYTES) {
      throw new Error(`Total audio pack ${totalBytes} B exceeds ${MAX_BUDGET_BYTES} B.`);
    }

    console.log(
      `Built 18 audio assets (14 Piano MP3 + 4 Vocal WAV) in ${path.relative(REPO_ROOT, AUDIO_DIR)}: total=${totalBytes} B (<= ${MAX_BUDGET_BYTES} B), vocal=${vocalBytes} B (<= ${MAX_VOCAL_BUDGET_BYTES} B).`
    );
    buildStudioBank();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function verifyAudioPack() {
  if (!fs.existsSync(LICENSE_PATH)) {
    throw new Error(`Missing LICENSE.txt at ${LICENSE_PATH}`);
  }
  const licenseText = fs.readFileSync(LICENSE_PATH, "utf8");
  if (!licenseText.includes("CC0")) {
    throw new Error("LICENSE.txt must document CC0-1.0 licensing.");
  }

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Missing manifest.json at ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  if (manifest.schemaVersion !== "2.0") {
    throw new Error(`Expected manifest schemaVersion 2.0, got ${manifest.schemaVersion}`);
  }
  if (!Array.isArray(manifest.pianoZones) || manifest.pianoZones.length !== PIANO_ZONES.length) {
    throw new Error(`Expected ${PIANO_ZONES.length} pianoZones in manifest.json`);
  }
  if (!Array.isArray(manifest.vocalZones) || manifest.vocalZones.length !== VOCAL_ZONES.length) {
    throw new Error(`Expected ${VOCAL_ZONES.length} vocalZones in manifest.json`);
  }

  let pianoBytes = 0;
  for (const expected of PIANO_ZONES) {
    const expectedFile = pianoFilename(expected);
    const entry = manifest.pianoZones.find((z) => z.zoneId === expected.zoneId);
    if (!entry || entry.file !== expectedFile) {
      throw new Error(`Missing or mismatched piano zone ${expected.zoneId}`);
    }
    const filePath = path.join(AUDIO_DIR, entry.file);
    if (!fs.existsSync(filePath)) throw new Error(`Missing MP3 asset: ${filePath}`);
    const actual = sha256File(filePath);
    if (actual.bytes <= 0 || actual.bytes !== entry.bytes || actual.sha256 !== entry.sha256) {
      throw new Error(`Checksum/size mismatch for ${entry.file}`);
    }
    pianoBytes += actual.bytes;
  }

  let vocalBytes = 0;
  for (const expected of VOCAL_ZONES) {
    const expectedFile = vocalFilename(expected);
    const entry = manifest.vocalZones.find((z) => z.zoneId === expected.zoneId);
    if (!entry || entry.file !== expectedFile) {
      throw new Error(`Missing or mismatched vocal zone ${expected.zoneId}`);
    }
    const filePath = path.join(AUDIO_DIR, entry.file);
    if (!fs.existsSync(filePath)) throw new Error(`Missing WAV asset: ${filePath}`);
    const raw = fs.readFileSync(filePath);
    const actual = sha256File(filePath);
    if (actual.bytes <= 0 || actual.bytes !== entry.bytes || actual.sha256 !== entry.sha256) {
      throw new Error(`Checksum/size mismatch for ${entry.file}`);
    }
    const { sampleRate, samples } = parseWav16Mono(raw);
    if (sampleRate !== VOCAL_SAMPLE_RATE || samples.length < 2) {
      throw new Error(`Invalid WAV format in ${entry.file}`);
    }
    const loopStart = entry.loopStartSample ?? 0;
    const loopEnd = entry.loopEndSample ?? samples.length;
    const endIdx = loopEnd === samples.length ? samples.length - 1 : loopEnd;
    const delta = Math.abs(samples[loopStart] - samples[endIdx]);
    if (delta >= MAX_LOOP_DISCONTINUITY) {
      throw new Error(
        `Vocal WAV ${entry.file} failed loop continuity: |s[${loopStart}] - s[${endIdx}]| = ${delta} >= ${MAX_LOOP_DISCONTINUITY}`
      );
    }
    vocalBytes += actual.bytes;
  }

  const totalBytes = pianoBytes + vocalBytes;
  if (vocalBytes !== manifest.vocalBytes || totalBytes !== manifest.totalBytes) {
    throw new Error(`Manifest byte totals mismatch (actual total=${totalBytes}, vocal=${vocalBytes})`);
  }
  if (vocalBytes > MAX_VOCAL_BUDGET_BYTES) {
    throw new Error(`Vocal WAV subtotal ${vocalBytes} B exceeds ${MAX_VOCAL_BUDGET_BYTES} B`);
  }
  if (totalBytes > MAX_BUDGET_BYTES) {
    throw new Error(`Total audio pack ${totalBytes} B exceeds ${MAX_BUDGET_BYTES} B`);
  }

  console.log(
    `Verified 18 audio assets (14 Piano MP3 + 4 Vocal WAV), SHA-256 manifest v2.0, LICENSE.txt, and < ${MAX_LOOP_DISCONTINUITY} loop continuity: total=${totalBytes} B (<= ${MAX_BUDGET_BYTES} B), vocal=${vocalBytes} B (<= ${MAX_VOCAL_BUDGET_BYTES} B).`
  );
  verifyStudioBank(licenseText);
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--verify")) {
    verifyAudioPack();
    return;
  }
  const rebuildPiano = args.includes("--rebuild-piano");
  let sourceDir = null;
  const sourceIdx = args.indexOf("--source-dir");
  if (sourceIdx !== -1) {
    sourceDir = args[sourceIdx + 1];
    if (!sourceDir) throw new Error("--source-dir requires a directory path argument");
    sourceDir = path.resolve(sourceDir);
  }
  buildAudioPack({ rebuildPiano, sourceDir });
}

main();
