import type { TimedEvent } from "../../contracts/playback";
import type { PitchZoneId } from "../ports/sampleLoader";
import { PlaybackDomainError } from "./errors";

export const PITCH_ZONES: readonly PitchZoneId[] = [
  48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84,
];

interface ZoneMeta {
  readonly zoneId: PitchZoneId;
  readonly noteName: string;
  readonly slug: string;
}

const ZONE_META_LIST: readonly ZoneMeta[] = [
  { zoneId: 48, noteName: "C3", slug: "c3" },
  { zoneId: 51, noteName: "Eb3", slug: "eb3" },
  { zoneId: 54, noteName: "Gb3", slug: "gb3" },
  { zoneId: 57, noteName: "A3", slug: "a3" },
  { zoneId: 60, noteName: "C4", slug: "c4" },
  { zoneId: 63, noteName: "Eb4", slug: "eb4" },
  { zoneId: 66, noteName: "Gb4", slug: "gb4" },
  { zoneId: 69, noteName: "A4", slug: "a4" },
  { zoneId: 72, noteName: "C5", slug: "c5" },
  { zoneId: 75, noteName: "Eb5", slug: "eb5" },
  { zoneId: 78, noteName: "Gb5", slug: "gb5" },
  { zoneId: 81, noteName: "A5", slug: "a5" },
  { zoneId: 84, noteName: "C6", slug: "c6" },
];

export interface PitchZoneMapping {
  readonly zoneId: PitchZoneId;
  readonly rootMidi: PitchZoneId;
  readonly playbackRate: number;
}

/**
 * Value Object representing a single canonical minor-third piano sample zone.
 */
export class PitchZone {
  readonly zoneId: PitchZoneId;
  readonly noteName: string;
  readonly slug: string;

  constructor(meta: ZoneMeta) {
    this.zoneId = meta.zoneId;
    this.noteName = meta.noteName;
    this.slug = meta.slug;
  }

  filename(): string {
    return `piano-${this.zoneId}-${this.slug}.mp3`;
  }

  assetPath(baseUrl: string): string {
    const trimmed = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
    return `${trimmed}/${this.filename()}`;
  }
}

/**
 * Value Object encapsulating the 13 canonical minor-third piano zones (C3..C6)
 * and equal-temperament pitch mapping.
 */
export class PitchZoneCatalog {
  private readonly zones: readonly PitchZone[];
  private readonly byId: ReadonlyMap<PitchZoneId, PitchZone>;

  private constructor(zones: readonly PitchZone[]) {
    this.zones = zones;
    const map = new Map<PitchZoneId, PitchZone>();
    for (const z of zones) {
      map.set(z.zoneId, z);
    }
    this.byId = map;
  }

  static createDefault(): PitchZoneCatalog {
    return new PitchZoneCatalog(ZONE_META_LIST.map((m) => new PitchZone(m)));
  }

  allZones(): readonly PitchZone[] {
    return this.zones;
  }

  getZone(zoneId: PitchZoneId): PitchZone {
    const found = this.byId.get(zoneId);
    if (!found) {
      throw new PlaybackDomainError("ErrInvalidPitchZone", `Unknown pitch zone: ${zoneId}`, {
        zoneId,
      });
    }
    return found;
  }

  /**
   * Maps any MIDI pitch (0..127) to the nearest canonical zone in PITCH_ZONES,
   * tie-breaking downward to the lower rootMidi, with exact 12-TET rate.
   */
  mapMidi(midi: number): PitchZoneMapping {
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
      throw new PlaybackDomainError(
        "ErrInvalidPitchZone",
        `MIDI pitch must be an integer in [0..127], got ${String(midi)}`,
        { midi }
      );
    }

    let bestZone = this.zones[0]!;
    let bestDist = Math.abs(midi - bestZone.zoneId);

    for (let i = 1; i < this.zones.length; i++) {
      const candidate = this.zones[i]!;
      const dist = Math.abs(midi - candidate.zoneId);
      // Strict '<' preserves the lower rootMidi on exact distance ties.
      if (dist < bestDist) {
        bestDist = dist;
        bestZone = candidate;
      }
    }

    return {
      zoneId: bestZone.zoneId,
      rootMidi: bestZone.zoneId,
      playbackRate: Math.pow(2, (midi - bestZone.zoneId) / 12),
    };
  }

  /**
   * Computes the deduplicated, ascending list of canonical zones needed
   * by all non-rest events in a PlaybackPlan.
   */
  requiredZonesFor(events: readonly TimedEvent[]): readonly PitchZoneId[] {
    const seen = new Set<PitchZoneId>();
    for (const ev of events) {
      if (!ev.isRest) {
        seen.add(this.mapMidi(ev.midiPitch).zoneId);
      }
    }
    return PITCH_ZONES.filter((id) => seen.has(id));
  }

  /**
   * Computes the zones not yet decoded, ordered deterministically.
   */
  remainingZones(decoded: ReadonlySet<PitchZoneId> | readonly PitchZoneId[]): readonly PitchZoneId[] {
    const decodedSet = decoded instanceof Set ? decoded : new Set(decoded);
    return PITCH_ZONES.filter((id) => !decodedSet.has(id));
  }
}

export const DEFAULT_PITCH_ZONE_CATALOG = PitchZoneCatalog.createDefault();
