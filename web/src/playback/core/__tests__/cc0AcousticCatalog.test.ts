import { describe, expect, it } from "vitest";
import type { InstrumentKind, PartTimbrePlan, TimedEvent } from "../../../contracts/playback";
import {
  CC0_MAX_PLAYBACK_RATE,
  CC0_MIN_PLAYBACK_RATE,
  Cc0AcousticCatalog,
  Cc0LoopBounds,
  Cc0NoteExpression,
  buildCc0AcousticCatalog,
  normalizeCc0Family,
} from "../cc0AcousticCatalog";
import { PlaybackDomainError } from "../errors";
import { parseSoundbankManifest } from "../soundbankManifest";
import { velocityToBrightnessScale, velocityToMusicalGain } from "../studioExpression";

const FX_MANIFEST_CC0_MULTIZONE = {
  schemaVersion: "1.0" as const,
  engineId: "cc0-acoustic" as const,
  packId: "jiwa-cc0-chamber-v1",
  license: "CC0-1.0",
  totalBytes: 1200000,
  assets: [
    {
      id: "piano-c4-pp",
      path: "piano/c4-pp.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "1111111111111111111111111111111111111111111111111111111111111111",
      family: "piano",
      rootMidi: 60,
      minMidi: 21,
      maxMidi: 108,
      minVelocity: 0,
      maxVelocity: 50,
      sampleRate: 48000,
      loop: false,
    },
    {
      id: "piano-c4-mf",
      path: "piano/c4-mf.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "2222222222222222222222222222222222222222222222222222222222222222",
      family: "piano",
      rootMidi: 60,
      minMidi: 21,
      maxMidi: 108,
      minVelocity: 51,
      maxVelocity: 90,
      sampleRate: 48000,
      loop: false,
    },
    {
      id: "piano-c4-ff",
      path: "piano/c4-ff.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "3333333333333333333333333333333333333333333333333333333333333333",
      family: "piano",
      rootMidi: 60,
      minMidi: 21,
      maxMidi: 108,
      minVelocity: 91,
      maxVelocity: 127,
      sampleRate: 48000,
      loop: false,
    },
    {
      id: "choir-a4-loop",
      path: "choir/a4-ah.ogg",
      bytes: 180000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "4444444444444444444444444444444444444444444444444444444444444444",
      family: "vocals",
      rootMidi: 69,
      minMidi: 55,
      maxMidi: 84,
      minVelocity: 0,
      maxVelocity: 127,
      sampleRate: 48000,
      loop: true,
      loopStartSample: 12000,
      loopEndSample: 108000,
    },
    {
      id: "strings-c4",
      path: "strings/c4.ogg",
      bytes: 180000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "5555555555555555555555555555555555555555555555555555555555555555",
      family: "strings",
      rootMidi: 60,
      sampleRate: 44100,
      loop: false,
    },
    {
      id: "organ-c3",
      path: "organ/c3.ogg",
      bytes: 190000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "6666666666666666666666666666666666666666666666666666666666666666",
      family: "organ",
      rootMidi: 48,
      sampleRate: 48000,
      loop: true,
      loopStartSample: 4800,
      loopEndSample: 96000,
    },
    {
      id: "pack-license-note",
      path: "meta/readme.txt",
      bytes: 50000,
      format: "ogg" as const,
      mime: "audio/ogg",
      sha256: "7777777777777777777777777777777777777777777777777777777777777777",
      family: "metadata-readme",
    },
  ],
};

const FX_MANIFEST_SPARSE_LEGACY = {
  schemaVersion: "1.0" as const,
  engineId: "cc0-acoustic" as const,
  packId: "sparse-legacy-v1",
  license: "CC0-1.0",
  totalBytes: 200000,
  assets: [
    {
      id: "strings-legacy",
      path: "strings/legacy.ogg",
      bytes: 200000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "strings",
      rootMidi: 60,
    },
  ],
};

const FX_MANIFEST_PARTIAL_BOUNDS = {
  schemaVersion: "1.0" as const,
  engineId: "cc0-acoustic" as const,
  packId: "partial-bounds-v1",
  license: "CC0-1.0",
  totalBytes: 200000,
  assets: [
    {
      id: "piano-ff-only",
      path: "piano/ff.ogg",
      bytes: 100000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "piano",
      rootMidi: 60,
      minVelocity: 96,
    },
    {
      id: "piano-low-only",
      path: "piano/low.ogg",
      bytes: 100000,
      format: "ogg" as const,
      mime: "audio/ogg",
      family: "piano",
      rootMidi: 48,
      maxMidi: 59,
    },
  ],
};

const FX_MANIFEST_WRONG_ENGINE = {
  schemaVersion: "1.0" as const,
  engineId: "soundfont" as const,
  packId: "sf2-wrong-for-cc0",
  license: "MIT",
  totalBytes: 1024,
  assets: [
    {
      id: "choir-sf2",
      path: "sf2/choir.sf2",
      bytes: 1024,
      format: "sf2" as const,
      mime: "application/octet-stream",
    },
  ],
};

function makeEvent(
  eventId: string,
  instrument: InstrumentKind,
  midiPitch: number,
  velocity: number,
  endVelocity = velocity,
  durationSec = 0.5
): TimedEvent {
  return {
    eventId,
    measureId: "m-1",
    partId: `${instrument}-1`,
    staffId: `${instrument}-staff`,
    voiceSlot: 1,
    instrument,
    midiPitch,
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 1 },
    startSec: 0,
    durationSec,
    timingOffsetUs: 0,
    velocity,
    endVelocity,
  };
}

function makeManifestWithAssets(assets: readonly Record<string, unknown>[]) {
  let totalBytes = 0;
  const normalized = assets.map((a, idx) => {
    const bytes = (a.bytes as number | undefined) ?? 1000;
    totalBytes += bytes;
    return {
      id: `z-${idx}`,
      path: `piano/z-${idx}.ogg`,
      bytes,
      format: "ogg",
      mime: "audio/ogg",
      family: "piano",
      ...a,
    };
  });
  return parseSoundbankManifest({
    schemaVersion: "1.0",
    engineId: "cc0-acoustic",
    packId: "tiebreak-v1",
    license: "CC0-1.0",
    totalBytes,
    assets: normalized,
  });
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

describe("AC-1: optional manifest zone bounds validation", () => {
  it("T1.1 parses and freezes valid full zone bounds", () => {
    const manifest = parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE);
    const pp = manifest.assets[0]!;
    expect(Object.isFrozen(pp)).toBe(true);
    expect(pp.minMidi).toBe(21);
    expect(pp.maxMidi).toBe(108);
    expect(pp.minVelocity).toBe(0);
    expect(pp.maxVelocity).toBe(50);
  });

  it("T1.2 keeps omitted bound fields absent on legacy sparse manifests", () => {
    const manifest = parseSoundbankManifest(FX_MANIFEST_SPARSE_LEGACY);
    const asset = manifest.assets[0]!;
    expect("minVelocity" in asset).toBe(false);
    expect("maxVelocity" in asset).toBe(false);
    expect("minMidi" in asset).toBe(false);
    expect("maxMidi" in asset).toBe(false);
  });

  it("T1.3 preserves single-sided partial bounds without synthesizing peers", () => {
    const manifest = parseSoundbankManifest(FX_MANIFEST_PARTIAL_BOUNDS);
    const ffOnly = manifest.assets[0]!;
    const lowOnly = manifest.assets[1]!;
    expect(ffOnly.minVelocity).toBe(96);
    expect("maxVelocity" in ffOnly).toBe(false);
    expect(lowOnly.maxMidi).toBe(59);
    expect("minMidi" in lowOnly).toBe(false);
  });

  it("T1.4 allows independent rootMidi outside [minMidi, maxMidi] and assets without rootMidi", () => {
    const manifest = makeManifestWithAssets([
      { id: "extrapolated", path: "p/ext.ogg", rootMidi: 36, minMidi: 48, maxMidi: 72 },
      { id: "meta", path: "meta/info.json", family: "metadata-readme" },
    ]);
    expect(manifest.assets[0]?.rootMidi).toBe(36);
    expect(manifest.assets[0]?.minMidi).toBe(48);
    expect(manifest.assets[0]?.maxMidi).toBe(72);
    expect("rootMidi" in manifest.assets[1]!).toBe(false);
  });

  it("T1.5 accepts boundary values 0, 127, and single-point ranges", () => {
    const manifest = makeManifestWithAssets([
      { id: "full", path: "p/full.ogg", rootMidi: 60, minVelocity: 0, maxVelocity: 127, minMidi: 0, maxMidi: 127 },
      { id: "point", path: "p/point.ogg", rootMidi: 60, minVelocity: 64, maxVelocity: 64, minMidi: 60, maxMidi: 60 },
    ]);
    expect(manifest.assets[0]?.minVelocity).toBe(0);
    expect(manifest.assets[0]?.maxVelocity).toBe(127);
    expect(manifest.assets[1]?.minMidi).toBe(60);
    expect(manifest.assets[1]?.maxMidi).toBe(60);
  });

  it("M1.1-M1.4 rejects float, out-of-range, non-number/NaN/Infinity, and inverted bounds", () => {
    const badAssets: Record<string, unknown>[] = [
      { minVelocity: 50.5 },
      { maxMidi: 60.1 },
      { minVelocity: -1 },
      { maxVelocity: 128 },
      { minMidi: -1 },
      { maxMidi: 128 },
      { minVelocity: "64" },
      { maxMidi: Number.NaN },
      { minMidi: Number.POSITIVE_INFINITY },
      { minVelocity: 90, maxVelocity: 40 },
      { minMidi: 72, maxMidi: 48 },
    ];
    for (const bad of badAssets) {
      expectInvalidPlan(() => makeManifestWithAssets([bad]));
    }
  });
});

describe("AC-2: pure multi-zone catalog, 6-key tie-break & playback rate clamp", () => {
  it("T2.1 normalizes canonical families case-insensitively and ignores metadata labels", () => {
    expect(normalizeCc0Family("choir")).toBe("choir");
    expect(normalizeCc0Family("VOCALS")).toBe("choir");
    expect(normalizeCc0Family("  Vocal ")).toBe("choir");
    expect(normalizeCc0Family("voice")).toBe("choir");
    expect(normalizeCc0Family("Voices")).toBe("choir");
    expect(normalizeCc0Family("string")).toBe("strings");
    expect(normalizeCc0Family("strings")).toBe("strings");
    expect(normalizeCc0Family("brass")).toBe("brass");
    expect(normalizeCc0Family("woodwind")).toBe("woodwinds");
    expect(normalizeCc0Family("woodwinds")).toBe("woodwinds");
    expect(normalizeCc0Family("piano")).toBe("piano");
    expect(normalizeCc0Family("organ")).toBe("organ");
    expect(normalizeCc0Family("percussion")).toBe("percussion");
    expect(normalizeCc0Family("metadata-readme")).toBeUndefined();

    const catalog = buildCc0AcousticCatalog(parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE));
    expect(catalog.license).toBe("CC0-1.0");
    expect(catalog.families()).toEqual(["choir", "strings", "piano", "organ"]);
    expect(catalog.hasFamily("choir")).toBe(true);
    expect(catalog.hasFamily("brass")).toBe(false);
    expect(catalog.zonesForFamily("piano")).toHaveLength(3);
    expect(catalog.zonesForFamily("brass")).toEqual([]);
  });

  it("T2.2 performs exact family matching with zero cross-family substitution", () => {
    const catalog = Cc0AcousticCatalog.fromManifest(parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE));
    expect(catalog.resolve("brass", 60, 80)).toBeUndefined();
    expect(catalog.resolve("woodwind", 60, 80)).toBeUndefined();
  });

  it("T2.3 selects matching velocity layer and clamps velocity into [0, 127]", () => {
    const catalog = Cc0AcousticCatalog.fromManifest(parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE));
    expect(catalog.resolve("piano", 60, 34)?.asset.id).toBe("piano-c4-pp");
    expect(catalog.resolve("piano", 60, 70)?.asset.id).toBe("piano-c4-mf");
    expect(catalog.resolve("piano", 60, 114)?.asset.id).toBe("piano-c4-ff");
    expect(catalog.resolve("piano", 60, -25)?.asset.id).toBe("piano-c4-pp");
    expect(catalog.resolve("piano", 60, 200)?.asset.id).toBe("piano-c4-ff");
    expect(catalog.resolve("piano", 60, Number.NaN)?.asset.id).toBe("piano-c4-pp");
  });

  it("T2.4 & M2.4 clamps playback rate strictly to [0.25, 4.0] (two octaves each way)", () => {
    expect(CC0_MIN_PLAYBACK_RATE).toBe(0.25);
    expect(CC0_MAX_PLAYBACK_RATE).toBe(4.0);
    const catalog = Cc0AcousticCatalog.fromManifest(parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE));
    expect(catalog.resolve("piano", 21, 70)?.playbackRate).toBe(0.25);
    expect(catalog.resolve("piano", 36, 70)?.playbackRate).toBe(0.25);
    expect(catalog.resolve("piano", 72, 40)?.playbackRate).toBe(2.0);
    expect(catalog.resolve("piano", 84, 70)?.playbackRate).toBe(4.0);
    expect(catalog.resolve("piano", 108, 105)?.playbackRate).toBe(4.0);
  });

  it("T2.5 enforces all 6 lexicographic tie-break tiers deterministically", () => {
    // Tier 1: pitch-range distance wins over velocity-range distance.
    const t1 = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "out-of-range-vel-match", path: "p/a.ogg", rootMidi: 80, minMidi: 73, maxMidi: 96, minVelocity: 60, maxVelocity: 90 },
        { id: "in-range-vel-miss", path: "p/b.ogg", rootMidi: 60, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 40 },
      ])
    );
    expect(t1.resolve("piano", 60, 75)?.asset.id).toBe("in-range-vel-miss");

    // Tier 2: velocity-range distance wins over closer rootMidi.
    const t2 = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "wrong-vel-close-root", path: "p/a.ogg", rootMidi: 60, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 50 },
        { id: "right-vel-far-root", path: "p/b.ogg", rootMidi: 67, minMidi: 48, maxMidi: 72, minVelocity: 91, maxVelocity: 127 },
      ])
    );
    expect(t2.resolve("piano", 60, 100)?.asset.id).toBe("right-vel-far-root");

    // Tier 3: root pitch distance wins inside matching pitch+velocity layers.
    const t3 = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "far-root", path: "p/a.ogg", rootMidi: 54, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 127 },
        { id: "near-root", path: "p/b.ogg", rootMidi: 62, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 127 },
      ])
    );
    expect(t3.resolve("piano", 60, 70)?.asset.id).toBe("near-root");

    // Tier 4: velocity midpoint distance breaks overlapping/gapped ties (vel 64 -> midpoint 65 beats 40).
    const t4 = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "mid-40", path: "p/a.ogg", rootMidi: 60, minMidi: 48, maxMidi: 72, minVelocity: 20, maxVelocity: 60 },
        { id: "mid-65", path: "p/b.ogg", rootMidi: 60, minMidi: 48, maxMidi: 72, minVelocity: 50, maxVelocity: 80 },
      ])
    );
    expect(t4.resolve("piano", 60, 64)?.asset.id).toBe("mid-65");

    // Tier 5: narrower span wins over wildcard [0, 127] on identical distances.
    const t5 = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "wildcard", path: "p/a.ogg", rootMidi: 60, minMidi: 0, maxMidi: 127, minVelocity: 0, maxVelocity: 127 },
        { id: "narrow", path: "p/b.ogg", rootMidi: 60, minMidi: 55, maxMidi: 65, minVelocity: 54, maxVelocity: 74 },
      ])
    );
    expect(t5.resolve("piano", 60, 64)?.asset.id).toBe("narrow");

    // Tier 6: lower rootMidi, then earlier manifestIndex.
    const t6a = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "high-root", path: "p/a.ogg", rootMidi: 62, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 127 },
        { id: "low-root", path: "p/b.ogg", rootMidi: 58, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 127 },
      ])
    );
    expect(t6a.resolve("piano", 60, 64)?.asset.id).toBe("low-root");

    const t6b = Cc0AcousticCatalog.fromManifest(
      makeManifestWithAssets([
        { id: "first", path: "p/a.ogg", rootMidi: 60, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 127 },
        { id: "second", path: "p/b.ogg", rootMidi: 60, minMidi: 48, maxMidi: 72, minVelocity: 0, maxVelocity: 127 },
      ])
    );
    expect(t6b.resolve("piano", 60, 64)?.asset.id).toBe("first");
  });

  it("M2.1-M2.3 rejects wrong engineId, empty playable zones, and invalid pitch inputs", () => {
    expectInvalidPlan(() => Cc0AcousticCatalog.fromManifest(parseSoundbankManifest(FX_MANIFEST_WRONG_ENGINE)));
    expectInvalidPlan(() =>
      Cc0AcousticCatalog.fromManifest(
        makeManifestWithAssets([
          { id: "meta-only", path: "meta/readme.txt", family: "metadata-readme" },
          { id: "missing-root", path: "piano/no-root.ogg", family: "piano" },
        ])
      )
    );
    const catalog = Cc0AcousticCatalog.fromManifest(parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE));
    expect(catalog.resolve("piano", Number.NaN, 64)).toBeUndefined();
    expect(catalog.resolve("piano", Number.POSITIVE_INFINITY, 64)).toBeUndefined();
    expect(catalog.resolve("piano", -1, 64)).toBeUndefined();
    expect(catalog.resolve("piano", 128, 64)).toBeUndefined();
  });
});

describe("AC-3: requiredAssetsFor planning", () => {
  it("T3.1-T3.4 uses attack velocity, deduplicates, sorts by manifest order, and skips unresolved events", () => {
    const catalog = Cc0AcousticCatalog.fromManifest(parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE));
    expect(catalog.requiredAssetsFor([])).toEqual([]);

    const attackCheck = catalog.requiredAssetsFor([makeEvent("ev-hairpin", "piano", 60, 34, 114)]);
    expect(attackCheck.map((a) => a.id)).toEqual(["piano-c4-pp"]);

    const planned = catalog.requiredAssetsFor([
      makeEvent("ev-organ", "organ", 48, 72),
      makeEvent("ev-piano-1", "piano", 108, 105),
      makeEvent("ev-brass", "brass", 60, 80),
      makeEvent("ev-bad-pitch", "piano", 130, 80),
      makeEvent("ev-strings", "strings", 60, 70),
      makeEvent("ev-piano-2", "piano", 96, 110),
    ]);
    expect(planned.map((a) => a.id)).toEqual(["piano-c4-ff", "strings-c4", "organ-c3"]);
  });
});

describe("Pure DSP value objects: Cc0LoopBounds & Cc0NoteExpression", () => {
  it("computes sample-rate-aware clamped loop bounds safely", () => {
    const manifest = parseSoundbankManifest(FX_MANIFEST_CC0_MULTIZONE);
    const choir = manifest.assets.find((a) => a.id === "choir-a4-loop")!;
    expect(Cc0LoopBounds.fromAsset(choir, 44100, 3.0)).toEqual({ enabled: true, startSec: 0.25, endSec: 2.25 });
    expect(Cc0LoopBounds.fromAsset(choir, 44100, 2.0)).toEqual({ enabled: true, startSec: 0.25, endSec: 2.0 });

    const noSr = { ...choir, sampleRate: undefined };
    expect(Cc0LoopBounds.fromAsset(noSr, 48000, 3.0)).toEqual({ enabled: true, startSec: 0.25, endSec: 2.25 });

    const noLoop = manifest.assets.find((a) => a.id === "piano-c4-pp")!;
    expect(Cc0LoopBounds.fromAsset(noLoop, 48000, 3.0)).toEqual({ enabled: false, startSec: 0, endSec: 0 });
    expect(Cc0LoopBounds.fromAsset(choir, 48000, 0.2)).toEqual({ enabled: false, startSec: 0, endSec: 0 });
    expect(Cc0LoopBounds.fromAsset(noSr, 0, 3.0)).toEqual({ enabled: false, startSec: 0, endSec: 0 });
  });

  it("computes calibrated musical gain, brightness hairpins, and timbre overrides", () => {
    const hairpin = Cc0NoteExpression.forNote("choir", 69, 34, 114, 2.0);
    expect(hairpin.startGain).toBeCloseTo(velocityToMusicalGain(34, 0.9), 8);
    expect(hairpin.endGain).toBeCloseTo(velocityToMusicalGain(114, 0.9), 8);
    expect(hairpin.endGain).toBeGreaterThan(hairpin.startGain);
    expect(hairpin.endCutoffHz).toBeGreaterThan(hairpin.startCutoffHz);
    expect(hairpin.startCutoffHz).toBeGreaterThanOrEqual(200);
    expect(hairpin.endCutoffHz).toBeLessThanOrEqual(18000);
    expect(hairpin.shouldRampFilter()).toBe(true);
    expect(hairpin.releaseEndSec(1.0, 2.0)).toBeCloseTo(3.0 + hairpin.releaseSec, 8);
    expect(hairpin.vibrato).toBeNull();

    const flat = Cc0NoteExpression.forNote("choir", 69, 34, 34, 1.0);
    expect(flat.shouldRampFilter()).toBe(false);

    const timbre: PartTimbrePlan = {
      partId: "sop",
      presetId: "choir-aah",
      basePresetId: "choir-aah",
      instrument: "vocal",
      midiProgram: 53,
      brightnessPct: 60,
      attackMs: 40,
      releaseMs: 250,
      vibratoDepthCents: 12,
      vibratoRateTenthsHz: 52,
      warmthPct: 50,
      vowelMorphPct: 67,
    };
    const withTimbre = Cc0NoteExpression.forNote("choir", 69, 34, 114, 1.5, timbre);
    expect(withTimbre.vibrato).toBeNull();
    expect(withTimbre.attackSec).toBeCloseTo(0.04, 6);
    expect(withTimbre.releaseSec).toBeCloseTo(0.25, 6);
    expect(withTimbre.endCutoffHz / withTimbre.startCutoffHz).toBeCloseTo(
      velocityToBrightnessScale(114) / velocityToBrightnessScale(34),
      2
    );
  });

  it("preserves Bass/Tenor vocal formants, scales brightness monotonically, and suppresses default preset vibrato", () => {
    const makeTimbre = (overrides: Partial<PartTimbrePlan> = {}): PartTimbrePlan => ({
      partId: "bass",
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
    });

    const bassC3 = Cc0NoteExpression.forNote("choir", 48, 80, 80, 1.0, makeTimbre());
    const bassE2 = Cc0NoteExpression.forNote("choir", 40, 80, 80, 1.0, makeTimbre());
    expect(bassC3.startCutoffHz).toBeGreaterThanOrEqual(2400);
    expect(bassE2.startCutoffHz).toBeGreaterThanOrEqual(2400);
    expect(bassC3.vibrato).toBeNull();

    const cutoffs = [10, 35, 58, 80, 100].map(
      (brightnessPct) => Cc0NoteExpression.forNote("choir", 48, 80, 80, 1.0, makeTimbre({ brightnessPct })).startCutoffHz
    );
    for (let i = 1; i < cutoffs.length; i += 1) {
      expect(cutoffs[i]!).toBeGreaterThan(cutoffs[i - 1]!);
    }

    const hairpin = Cc0NoteExpression.forNote("choir", 48, 34, 114, 1.5, makeTimbre());
    expect(hairpin.endCutoffHz / hairpin.startCutoffHz).toBeCloseTo(
      velocityToBrightnessScale(114) / velocityToBrightnessScale(34),
      2
    );

    const defaults: readonly { family: "choir" | "strings" | "woodwinds" | "brass"; preset: PartTimbrePlan["basePresetId"]; instrument: InstrumentKind; depth: number; rate: number }[] = [
      { family: "choir", preset: "choir-aah", instrument: "vocal", depth: 12, rate: 52 },
      { family: "choir", preset: "choir-ooh", instrument: "vocal", depth: 10, rate: 48 },
      { family: "choir", preset: "choir-eeh", instrument: "vocal", depth: 14, rate: 55 },
      { family: "choir", preset: "choir-hum", instrument: "vocal", depth: 6, rate: 45 },
      { family: "strings", preset: "bowed-strings", instrument: "strings", depth: 14, rate: 54 },
      { family: "woodwinds", preset: "flute", instrument: "woodwind", depth: 12, rate: 52 },
      { family: "woodwinds", preset: "oboe", instrument: "woodwind", depth: 10, rate: 56 },
      { family: "woodwinds", preset: "clarinet", instrument: "woodwind", depth: 5, rate: 48 },
      { family: "brass", preset: "french-horn", instrument: "brass", depth: 4, rate: 46 },
    ];
    for (const d of defaults) {
      const expr = Cc0NoteExpression.forNote(
        d.family,
        60,
        80,
        80,
        1.0,
        makeTimbre({ presetId: d.preset, basePresetId: d.preset, instrument: d.instrument, vibratoDepthCents: d.depth, vibratoRateTenthsHz: d.rate })
      );
      expect(expr.vibrato, `expected null vibrato for ${d.preset}`).toBeNull();
    }

    const boostedChoir = Cc0NoteExpression.forNote("choir", 60, 80, 80, 1.0, makeTimbre({ vibratoDepthCents: 28, vibratoRateTenthsHz: 52 }));
    expect(boostedChoir.vibrato).toEqual({ enabled: true, depthCents: 16, rateHz: 5.2 });

    const boostedPiano = Cc0NoteExpression.forNote(
      "piano",
      60,
      80,
      80,
      1.0,
      makeTimbre({ presetId: "grand-piano", basePresetId: "grand-piano", instrument: "piano", midiProgram: 1, vibratoDepthCents: 15, vibratoRateTenthsHz: 50 })
    );
    expect(boostedPiano.vibrato).toEqual({ enabled: true, depthCents: 15, rateHz: 5.0 });
  });
});
