import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { InstrumentKind, TimedEvent } from "../../../contracts/playback";
import { PlaybackDomainError } from "../errors";
import {
  ALL_STUDIO_FAMILIES,
  CORE_STUDIO_FAMILIES,
  StudioBankCatalog,
  instrumentToStudioFamily,
  isValidRelativeCacheBustedUrl,
  parseStudioBankManifest,
  type StudioBankFamily,
  type StudioBankManifestRaw,
} from "../studioBankCatalog";

const AUDIO_DIR = path.resolve(__dirname, "../../../../public/audio");
const MANIFEST_PATH = path.join(AUDIO_DIR, "studio-bank.json");

function loadDiskManifestRaw(): StudioBankManifestRaw {
  return JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8")) as StudioBankManifestRaw;
}

function makeTimedEvent(overrides: Partial<TimedEvent> & { eventId: string }): TimedEvent {
  return {
    partId: "p_1",
    staffId: "s_1",
    voiceSlot: 0,
    measureId: "m_1",
    instrument: "vocal",
    startBeat: { num: 0, den: 1 },
    durationBeat: { num: 1, den: 4 },
    startSec: 0,
    durationSec: 0.5,
    timingOffsetUs: 0,
    midiPitch: 60,
    velocity: 84,
    endVelocity: 84,
    ...overrides,
  };
}

function expectPlaybackErrorCode(fn: () => unknown, expectedCode: string): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(PlaybackDomainError);
    expect((err as PlaybackDomainError).code).toBe(expectedCode);
    return;
  }
  throw new Error(`Expected PlaybackDomainError(${expectedCode}) to be thrown`);
}

describe("StudioBankCatalog", () => {
  it("parses the real disk web/public/audio/studio-bank.json manifest and verifies all local files", () => {
    const raw = loadDiskManifestRaw();
    const catalog = parseStudioBankManifest(raw);

    expect(catalog.schemaVersion).toBe("1.0");
    expect(catalog.license).toBe("CC0-1.0");
    expect(catalog.totalBytes).toBeGreaterThan(0);
    expect(catalog.families()).toEqual(ALL_STUDIO_FAMILIES);

    for (const family of CORE_STUDIO_FAMILIES) {
      expect(catalog.hasFamily(family)).toBe(true);
    }
    expect(catalog.hasFamily("organ")).toBe(true);
    expect(catalog.hasFamily("percussion")).toBe(true);

    const ir = catalog.impulseResponse;
    expect(ir.channels).toBe(2);
    expect(ir.sampleRate).toBe(22050);
    expect(ir.durationSec).toBeCloseTo(1.1, 6);
    expect(isValidRelativeCacheBustedUrl(ir.url)).toBe(true);
    expect(fs.existsSync(path.join(AUDIO_DIR, ir.file))).toBe(true);
    expect(catalog.impulseResponseAssetPath("./audio")).toBe(`./audio/${ir.url}`);
    expect(ir.assetPath("/audio/")).toBe(`/audio/${ir.url}`);

    for (const family of ALL_STUDIO_FAMILIES) {
      const zones = catalog.zonesForFamily(family);
      expect(zones.length).toBeGreaterThan(0);
      for (let i = 0; i < zones.length; i++) {
        const zone = zones[i]!;
        if (i > 0) {
          expect(zone.zoneId).toBeGreaterThan(zones[i - 1]!.zoneId);
        }
        expect(isValidRelativeCacheBustedUrl(zone.url)).toBe(true);
        expect(fs.existsSync(path.join(AUDIO_DIR, zone.file))).toBe(true);
        expect(zone.assetPath("./audio")).toBe(`./audio/${zone.url}`);
        expect(zone.assetPath("/audio/")).toBe(`/audio/${zone.url}`);
        if (zone.loop) {
          expect(zone.loopStartSec()).toBe(0);
          expect(zone.loopEndSec()).toBeGreaterThan(0);
          expect(zone.loopDelta).toBeLessThan(0.005);
        } else {
          expect(zone.loopStartSec()).toBeNull();
          expect(zone.loopEndSec()).toBeNull();
        }
      }
    }
  });

  it("sweeps MIDI 21..108 across all 7 families with nearest-zone downward tie-breaks", () => {
    const catalog = StudioBankCatalog.parse(loadDiskManifestRaw());

    for (const family of ALL_STUDIO_FAMILIES) {
      const zones = catalog.zonesForFamily(family);
      const ids = zones.map((z) => z.zoneId);

      for (let midi = 21; midi <= 108; midi++) {
        const mapped = catalog.mapFamilyMidi(family, midi);
        expect(mapped.family).toBe(family);
        expect(ids).toContain(mapped.zoneId);
        expect(mapped.rootMidi).toBe(mapped.zoneId);
        expect(mapped.zone.zoneId).toBe(mapped.zoneId);
        expect(mapped.playbackRate).toBeCloseTo(
          Math.pow(2, (midi - mapped.rootMidi) / 12),
          12
        );

        const bestDist = Math.abs(midi - mapped.rootMidi);
        for (const zId of ids) {
          const dist = Math.abs(midi - zId);
          expect(bestDist).toBeLessThanOrEqual(dist);
          if (dist === bestDist && zId !== mapped.rootMidi) {
            expect(mapped.rootMidi).toBeLessThan(zId);
          }
        }
      }
    }

    // Exact midpoint downward tie-breaks: choir 54 -> 48 (dist 6 to 48 & 60), organ 48 -> 36 (dist 12 to 36 & 60)
    expect(catalog.mapFamilyMidi("choir", 54).zoneId).toBe(48);
    expect(catalog.mapFamilyMidi("organ", 48).zoneId).toBe(36);
  });

  it("bridges InstrumentKind exhaustively and deduplicates requiredZonesFor in canonical order", () => {
    const catalog = StudioBankCatalog.parse(loadDiskManifestRaw());

    const expectedMap: Record<InstrumentKind, StudioBankFamily> = {
      vocal: "choir",
      woodwind: "woodwinds",
      piano: "piano",
      strings: "strings",
      brass: "brass",
      organ: "organ",
    };
    for (const [instrument, family] of Object.entries(expectedMap)) {
      expect(instrumentToStudioFamily(instrument as InstrumentKind)).toBe(family);
      expect(catalog.mapInstrumentMidi(instrument as InstrumentKind, 60).family).toBe(family);
    }

    const events: TimedEvent[] = [
      makeTimedEvent({ eventId: "e1", instrument: "organ", midiPitch: 60 }),
      makeTimedEvent({ eventId: "e2", instrument: "vocal", midiPitch: 71 }),
      makeTimedEvent({ eventId: "e3", instrument: "vocal", midiPitch: 42 }),
      makeTimedEvent({ eventId: "e4", instrument: "vocal", midiPitch: 72 }),
      makeTimedEvent({ eventId: "e5", instrument: "strings", midiPitch: 63 }),
      makeTimedEvent({ eventId: "e6", instrument: "woodwind", midiPitch: 78 }),
      makeTimedEvent({ eventId: "e7", instrument: "brass", midiPitch: 49 }),
      makeTimedEvent({ eventId: "e8", instrument: "piano", midiPitch: 47 }),
    ];

    const required = catalog.requiredZonesFor(events);
    expect(Array.from(required.keys())).toEqual([
      "choir",
      "strings",
      "brass",
      "woodwinds",
      "piano",
      "organ",
    ]);
    expect(required.get("choir")?.map((z) => z.zoneId)).toEqual([40, 72]);
    expect(required.get("strings")?.map((z) => z.zoneId)).toEqual([62]);
    expect(required.get("brass")?.map((z) => z.zoneId)).toEqual([48]);
    expect(required.get("woodwinds")?.map((z) => z.zoneId)).toEqual([79]);
    expect(required.get("piano")?.map((z) => z.zoneId)).toEqual([48]);
    expect(required.get("organ")?.map((z) => z.zoneId)).toEqual([60]);
  });

  it("rejects unsafe/external/unversioned URLs and non-permissive or missing licenses", () => {
    const badUrls = [
      "",
      "https://cdn.example.com/a.wav?v=01234567",
      "http://cdn.example.com/a.wav?v=01234567",
      "//cdn.example.com/a.wav?v=01234567",
      "/audio/studio/a.wav?v=01234567",
      "../studio/a.wav?v=01234567",
      "studio/../a.wav?v=01234567",
      "data:audio/wav;base64,AAAA?v=01234567",
      "blob:https://example.com/uuid?v=01234567",
      "studio/a.wav",
      "studio/a.wav?v=nothex!!",
      "studio/a.wav?v=1234",
    ];
    for (const url of badUrls) {
      expect(isValidRelativeCacheBustedUrl(url), `expected invalid URL: ${url}`).toBe(false);
    }

    const base = loadDiskManifestRaw();
    expectPlaybackErrorCode(
      () => parseStudioBankManifest({ ...base, license: "" }),
      "ErrInvalidPlaybackPlan"
    );
    expectPlaybackErrorCode(
      () => parseStudioBankManifest({ ...base, license: "GPL-3.0-only" }),
      "ErrInvalidPlaybackPlan"
    );
    expectPlaybackErrorCode(
      () => parseStudioBankManifest({ ...base, schemaVersion: "2.0" }),
      "ErrInvalidPlaybackPlan"
    );
  });

  it("rejects missing core families, empty arrays, bad zone URLs, bad IR, bad loops, and invalid MIDI/family queries", () => {
    for (const reqFamily of CORE_STUDIO_FAMILIES) {
      const missing = loadDiskManifestRaw();
      const families = { ...missing.families };
      delete families[reqFamily];
      expectPlaybackErrorCode(
        () => parseStudioBankManifest({ ...missing, families }),
        "ErrInvalidPlaybackPlan"
      );

      const emptied = loadDiskManifestRaw();
      expectPlaybackErrorCode(
        () =>
          parseStudioBankManifest({
            ...emptied,
            families: { ...emptied.families, [reqFamily]: [] },
          }),
        "ErrInvalidPlaybackPlan"
      );
    }

    const badZoneUrlManifest = loadDiskManifestRaw();
    const firstChoir = badZoneUrlManifest.families.choir![0]!;
    for (const url of [
      `https://cdn.example.com/${firstChoir.file}?v=${firstChoir.sha256}`,
      `http://cdn.example.com/${firstChoir.file}?v=${firstChoir.sha256}`,
      `//cdn.example.com/${firstChoir.file}?v=${firstChoir.sha256}`,
      `/audio/${firstChoir.file}?v=${firstChoir.sha256}`,
      `../${firstChoir.file}?v=${firstChoir.sha256}`,
      firstChoir.file,
      `${firstChoir.file}?v=${"f".repeat(64)}`,
    ]) {
      expectPlaybackErrorCode(
        () =>
          parseStudioBankManifest({
            ...badZoneUrlManifest,
            families: {
              ...badZoneUrlManifest.families,
              choir: [{ ...firstChoir, url }, ...badZoneUrlManifest.families.choir!.slice(1)],
            },
          }),
        "ErrInvalidPlaybackPlan"
      );
    }

    const badIr = loadDiskManifestRaw();
    expectPlaybackErrorCode(
      () =>
        parseStudioBankManifest({
          ...badIr,
          impulseResponse: { ...badIr.impulseResponse, channels: 1 },
        }),
      "ErrInvalidPlaybackPlan"
    );
    expectPlaybackErrorCode(
      () =>
        parseStudioBankManifest({
          ...badIr,
          impulseResponse: { ...badIr.impulseResponse, url: badIr.impulseResponse.file },
        }),
      "ErrInvalidPlaybackPlan"
    );
    expectPlaybackErrorCode(
      () =>
        parseStudioBankManifest({
          ...badIr,
          impulseResponse: {
            ...badIr.impulseResponse,
            url: `https://cdn.example.com/ir.wav?v=${badIr.impulseResponse.sha256}`,
          },
        }),
      "ErrInvalidPlaybackPlan"
    );

    const badLoop = loadDiskManifestRaw();
    expectPlaybackErrorCode(
      () =>
        parseStudioBankManifest({
          ...badLoop,
          families: {
            ...badLoop.families,
            choir: [{ ...firstChoir, loopDelta: 0.005 }, ...badLoop.families.choir!.slice(1)],
          },
        }),
      "ErrInvalidPlaybackPlan"
    );

    const catalog = StudioBankCatalog.parse(loadDiskManifestRaw());
    for (const badMidi of [-1, 128, 60.5, Number.NaN]) {
      expectPlaybackErrorCode(() => catalog.mapFamilyMidi("choir", badMidi), "ErrInvalidPitchZone");
    }

    const coreOnly = loadDiskManifestRaw();
    const coreFamilies = { ...coreOnly.families };
    delete coreFamilies.organ;
    const coreCatalog = StudioBankCatalog.parse({ ...coreOnly, families: coreFamilies });
    expect(coreCatalog.hasFamily("organ")).toBe(false);
    expectPlaybackErrorCode(() => coreCatalog.zonesForFamily("organ"), "ErrInvalidPitchZone");
    expectPlaybackErrorCode(() => coreCatalog.mapFamilyMidi("organ", 60), "ErrInvalidPitchZone");
    expectPlaybackErrorCode(
      () => coreCatalog.zonesForFamily("bogus" as StudioBankFamily),
      "ErrInvalidPitchZone"
    );
  });
});
