#!/usr/bin/env node
/**
 * Deterministic offline 13-sample piano asset generator & verifier for jiwa.
 *
 * Modes:
 *   node scripts/build-piano-samples.mjs
 *       Synthesizes 13 deterministic acoustic-piano-modeled 44.1 kHz WAV masters
 *       in pure Node.js (CC0-1.0 authored in-repo, 0 network calls) and transcodes
 *       to 96 kbps CBR mono MP3s via local ffmpeg, writing manifest.json & LICENSE.txt.
 *
 *   node scripts/build-piano-samples.mjs --source-dir <wav-dir>
 *       Transcodes locally supplied CC0/CC-BY acoustic piano WAVs (matching
 *       piano-<midi>-<note>.wav, <midi>.wav, or <note>.wav) through the same
 *       ffmpeg normalization, fade, and 96 kbps CBR mono pipeline.
 *
 *   node scripts/build-piano-samples.mjs --verify
 *       Verifies all 13 MP3 files exist, validates manifest.json SHA-256 checksums,
 *       verifies total MP3 byte size <= 409,600 bytes (400 KB), and checks LICENSE.txt.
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

const SAMPLE_RATE = 44100;
const DURATION_SEC = 1.8;
const BITRATE_KBPS = 96;
const MAX_BUDGET_BYTES = 409600; // 400 KB hard ceiling

const ZONES = [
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

function zoneFilename(zone) {
  return `piano-${zone.zoneId}-${zone.slug}.mp3`;
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Deterministic PRNG (Mulberry32) for hammer-strike felt transient noise.
 */
function createRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Synthesizes an acoustic-piano-modeled mono PCM signal (44.1 kHz, 1.8s):
 * - Stiff-string inharmonic partials: f_n = n * f_0 * sqrt(1 + B * n^2)
 * - Hammer-strike velocity-shaped attack transient + band-limited felt thump
 * - Dual-stage exponential string decay (prompt attack bloom + warm tail)
 * - One-pole soundboard low-pass resonance filter
 */
function synthesizePianoSamples(midi) {
  const numSamples = Math.floor(SAMPLE_RATE * DURATION_SEC);
  const pcm = new Float64Array(numSamples);
  const f0 = midiToFreq(midi);

  // Piano string inharmonicity coefficient B scales up gently with register
  const registerRatio = (midi - 48) / (84 - 48); // 0..1
  const B = 0.00012 + 0.00055 * Math.pow(registerRatio, 1.6);

  // Fewer audible partials in higher octaves (strictly below Nyquist)
  const maxPartials = Math.min(18, Math.floor((SAMPLE_RATE * 0.44) / f0));

  // Precompute partial parameters
  const partials = [];
  for (let n = 1; n <= maxPartials; n++) {
    const fn = n * f0 * Math.sqrt(1 + B * n * n);
    if (fn >= SAMPLE_RATE * 0.45) break;

    // Hammer strike spectral roll-off (~1/n^1.35) + slight octave-dependent brightness
    const spectralTilt = 1.25 - 0.25 * registerRatio;
    const amp = Math.pow(n, -spectralTilt) * (n === 1 ? 1.0 : 0.88);
    // Higher partials decay faster; higher strings decay faster overall
    const registerDecay = 1.0 + 1.35 * registerRatio;
    const fastDecay = (4.8 + 1.4 * n) * registerDecay;
    const slowDecay = (1.15 + 0.35 * Math.sqrt(n)) * registerDecay;

    partials.push({
      omega: 2 * Math.PI * fn,
      amp,
      fastDecay,
      slowDecay,
      // Subtle detuned unison string pair (2-3 strings per key) for warmth
      detuneOmega: 2 * Math.PI * fn * (1 + (n % 2 === 0 ? 0.00045 : -0.00038)),
    });
  }

  // Deterministic hammer felt transient noise
  const rng = createRng(0x4a495741 ^ (midi * 2654435761));
  let feltLp = 0;
  const feltCutoff = Math.min(0.45, (f0 * 4.5) / SAMPLE_RATE);

  // Soundboard one-pole low-pass filter state
  let boardLp = 0;
  const boardCutoffHz = Math.min(9500, Math.max(2400, f0 * 8.5));
  const boardAlpha = Math.min(0.92, (2 * Math.PI * boardCutoffHz) / (SAMPLE_RATE + 2 * Math.PI * boardCutoffHz));

  const attackSec = 0.0035; // 3.5ms crisp hammer contact
  const tailFadeSec = 0.06; // 60ms smooth end fade-out

  for (let i = 0; i < numSamples; i++) {
    const t = i / SAMPLE_RATE;

    // Smooth attack ramp
    const attackEnv = t < attackSec ? t / attackSec : 1.0;
    // End-of-sample fade-out
    const remaining = DURATION_SEC - t;
    const tailEnv = remaining < tailFadeSec ? Math.max(0, remaining / tailFadeSec) : 1.0;

    // String partials
    let stringSum = 0;
    for (let p = 0; p < partials.length; p++) {
      const part = partials[p];
      const env = 0.42 * Math.exp(-part.fastDecay * t) + 0.58 * Math.exp(-part.slowDecay * t);
      const wave =
        0.65 * Math.sin(part.omega * t) +
        0.35 * Math.sin(part.detuneOmega * t + 0.35);
      stringSum += part.amp * env * wave;
    }

    // Hammer felt thump (decays within ~18ms)
    const white = rng() * 2 - 1;
    feltLp += feltCutoff * (white - feltLp);
    const hammerEnv = Math.exp(-t / 0.0045);
    const hammerBurst = feltLp * hammerEnv * 0.22;

    const raw = (stringSum * 0.38 + hammerBurst) * attackEnv * tailEnv;
    boardLp += boardAlpha * (raw - boardLp);
    pcm[i] = boardLp;
  }

  // Peak-normalize cleanly to -1.5 dBFS (~0.841)
  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 0 ? 0.841 / peak : 1;
  const int16 = new Int16Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, pcm[i] * scale));
    int16[i] = Math.round(clamped * 32767);
  }
  return int16;
}

/**
 * Writes a canonical 16-bit mono PCM RIFF/WAVE buffer.
 */
function encodeWav16(int16Samples, sampleRate) {
  const dataBytes = int16Samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20);  // PCM format
  buf.writeUInt16LE(1, 22);  // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // Byte rate
  buf.writeUInt16LE(2, 32);  // Block align
  buf.writeUInt16LE(16, 34); // Bits per sample
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < int16Samples.length; i++) {
    buf.writeInt16LE(int16Samples[i], 44 + i * 2);
  }
  return buf;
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
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Missing source WAV for zone ${zone.zoneId} (${zone.note}) in ${sourceDir}. Expected one of: ${candidates.join(", ")}`
  );
}

function transcodeWavToMp3(wavPath, mp3Path, applyDurationLimit) {
  const afFilter = applyDurationLimit
    ? `atrim=0:${DURATION_SEC},afade=t=out:st=${(DURATION_SEC - 0.06).toFixed(3)}:d=0.06`
    : `afade=t=out:st=${(DURATION_SEC - 0.06).toFixed(3)}:d=0.06`;

  execFileSync(
    "ffmpeg",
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
      String(SAMPLE_RATE),
      "-af",
      afFilter,
      "-c:a",
      "libmp3lame",
      "-b:a",
      `${BITRATE_KBPS}k`,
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

function writeLicense(isExternalSource) {
  const content = isExternalSource
    ? [
        "jiwa Local Piano Sample Pack License",
        "====================================",
        "Generated via scripts/build-piano-samples.mjs --source-dir.",
        "Ensure supplied source WAVs carry CC0-1.0 or compatible permissive CC-BY licensing.",
        "Zero external runtime CDN requests; bundled offline under web/public/audio/.",
        "",
      ].join("\n")
    : [
        "jiwa Local Piano Sample Pack License",
        "====================================",
        "License: CC0-1.0 (Public Domain Dedication)",
        "Origin: Deterministically synthesized in-repo via scripts/build-piano-samples.mjs",
        "        using stiff-string physical/additive piano modeling (zero third-party samples,",
        "        zero external network fetches).",
        "Format: 13 minor-third zones (C3..C6), mono 44.1 kHz, 96 kbps CBR MP3.",
        "",
      ].join("\n");
  fs.writeFileSync(LICENSE_PATH, content, "utf8");
}

function buildSamples(sourceDir) {
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "jiwa-piano-build-"));

  try {
    const manifestZones = [];
    let totalBytes = 0;

    for (const zone of ZONES) {
      const filename = zoneFilename(zone);
      const outMp3 = path.join(AUDIO_DIR, filename);

      if (sourceDir) {
        const externalWav = findExternalWav(sourceDir, zone);
        transcodeWavToMp3(externalWav, outMp3, true);
      } else {
        const int16 = synthesizePianoSamples(zone.zoneId);
        const wavPath = path.join(tmpDir, `piano-${zone.zoneId}-${zone.slug}.wav`);
        fs.writeFileSync(wavPath, encodeWav16(int16, SAMPLE_RATE));
        transcodeWavToMp3(wavPath, outMp3, false);
      }

      const { bytes, sha256 } = sha256File(outMp3);
      totalBytes += bytes;
      manifestZones.push({
        zoneId: zone.zoneId,
        note: zone.note,
        file: filename,
        bytes,
        sha256,
      });
    }

    writeLicense(Boolean(sourceDir));

    const manifest = {
      schemaVersion: "1.0",
      license: "CC0-1.0",
      encoding: {
        format: "mp3",
        channels: 1,
        sampleRate: SAMPLE_RATE,
        bitrateKbps: BITRATE_KBPS,
      },
      totalBytes,
      maxBudgetBytes: MAX_BUDGET_BYTES,
      zones: manifestZones,
    };

    fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + "\n", "utf8");

    if (totalBytes > MAX_BUDGET_BYTES) {
      throw new Error(
        `Total audio pack size ${totalBytes} bytes exceeds max budget ${MAX_BUDGET_BYTES} bytes.`
      );
    }

    console.log(
      `Built 13 piano MP3 zones in ${path.relative(REPO_ROOT, AUDIO_DIR)} (${totalBytes} bytes / ${MAX_BUDGET_BYTES} byte budget).`
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function verifySamples() {
  if (!fs.existsSync(LICENSE_PATH)) {
    throw new Error(`Missing LICENSE.txt at ${LICENSE_PATH}`);
  }
  const licenseText = fs.readFileSync(LICENSE_PATH, "utf8");
  if (!licenseText.includes("CC0")) {
    throw new Error(`LICENSE.txt must document CC0/permissive attribution.`);
  }

  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Missing manifest.json at ${MANIFEST_PATH}`);
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));

  if (manifest.schemaVersion !== "1.0") {
    throw new Error(`Unexpected manifest schemaVersion: ${manifest.schemaVersion}`);
  }
  if (!Array.isArray(manifest.zones) || manifest.zones.length !== ZONES.length) {
    throw new Error(`Expected ${ZONES.length} zones in manifest.json, got ${manifest.zones?.length}`);
  }

  let totalBytes = 0;
  for (const expected of ZONES) {
    const expectedFile = zoneFilename(expected);
    const entry = manifest.zones.find((z) => z.zoneId === expected.zoneId);
    if (!entry) {
      throw new Error(`Missing zoneId ${expected.zoneId} (${expected.note}) in manifest.json`);
    }
    if (entry.file !== expectedFile) {
      throw new Error(`Zone ${expected.zoneId} file mismatch: expected ${expectedFile}, got ${entry.file}`);
    }
    const mp3Path = path.join(AUDIO_DIR, entry.file);
    if (!fs.existsSync(mp3Path)) {
      throw new Error(`Missing MP3 asset: ${mp3Path}`);
    }
    const actual = sha256File(mp3Path);
    if (actual.bytes !== entry.bytes) {
      throw new Error(`Byte size mismatch for ${entry.file}: manifest=${entry.bytes}, actual=${actual.bytes}`);
    }
    if (actual.sha256 !== entry.sha256) {
      throw new Error(`SHA-256 mismatch for ${entry.file}: manifest=${entry.sha256}, actual=${actual.sha256}`);
    }
    if (actual.bytes <= 0) {
      throw new Error(`Empty MP3 asset: ${entry.file}`);
    }
    totalBytes += actual.bytes;
  }

  if (totalBytes !== manifest.totalBytes) {
    throw new Error(`Manifest totalBytes=${manifest.totalBytes} does not match actual sum ${totalBytes}`);
  }
  if (totalBytes > MAX_BUDGET_BYTES) {
    throw new Error(`Total audio size ${totalBytes} bytes exceeds ${MAX_BUDGET_BYTES} bytes (400 KB)`);
  }

  console.log(
    `Verified 13 piano MP3 zones, SHA-256 manifest, LICENSE.txt: ${totalBytes} bytes (<= ${MAX_BUDGET_BYTES} bytes).`
  );
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--verify")) {
    verifySamples();
    return;
  }

  let sourceDir = null;
  const sourceIdx = args.indexOf("--source-dir");
  if (sourceIdx !== -1) {
    sourceDir = args[sourceIdx + 1];
    if (!sourceDir) {
      throw new Error("--source-dir requires a directory path argument");
    }
    sourceDir = path.resolve(sourceDir);
  }

  buildSamples(sourceDir);
}

main();
