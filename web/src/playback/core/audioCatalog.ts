import type { TimedEvent } from "../../contracts/playback";
import type { PianoZoneId, VocalZoneId } from "../ports";
import { PlaybackDomainError } from "./errors";

export const PIANO_ZONES: readonly PianoZoneId[] = [
  42, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84,
];

export const VOCAL_ZONES: readonly VocalZoneId[] = [40, 48, 60, 72];

interface ZoneMeta<T extends number> {
  readonly kind: "piano" | "vocal";
  readonly zoneId: T;
  readonly noteName: string;
  readonly slug: string;
}

const PIANO_ZONE_META: readonly ZoneMeta<PianoZoneId>[] = [
  { kind: "piano", zoneId: 42, noteName: "Gb2", slug: "gb2" },
  { kind: "piano", zoneId: 48, noteName: "C3", slug: "c3" },
  { kind: "piano", zoneId: 51, noteName: "Eb3", slug: "eb3" },
  { kind: "piano", zoneId: 54, noteName: "Gb3", slug: "gb3" },
  { kind: "piano", zoneId: 57, noteName: "A3", slug: "a3" },
  { kind: "piano", zoneId: 60, noteName: "C4", slug: "c4" },
  { kind: "piano", zoneId: 63, noteName: "Eb4", slug: "eb4" },
  { kind: "piano", zoneId: 66, noteName: "Gb4", slug: "gb4" },
  { kind: "piano", zoneId: 69, noteName: "A4", slug: "a4" },
  { kind: "piano", zoneId: 72, noteName: "C5", slug: "c5" },
  { kind: "piano", zoneId: 75, noteName: "Eb5", slug: "eb5" },
  { kind: "piano", zoneId: 78, noteName: "Gb5", slug: "gb5" },
  { kind: "piano", zoneId: 81, noteName: "A5", slug: "a5" },
  { kind: "piano", zoneId: 84, noteName: "C6", slug: "c6" },
];

const VOCAL_ZONE_META: readonly ZoneMeta<VocalZoneId>[] = [
  { kind: "vocal", zoneId: 40, noteName: "E2", slug: "e2" },
  { kind: "vocal", zoneId: 48, noteName: "C3", slug: "c3" },
  { kind: "vocal", zoneId: 60, noteName: "C4", slug: "c4" },
  { kind: "vocal", zoneId: 72, noteName: "C5", slug: "c5" },
];

export interface AudioZoneMapping<T extends number> {
  readonly zoneId: T;
  readonly rootMidi: T;
  readonly playbackRate: number;
}

export interface RequiredAudioZones {
  readonly pianoZones: readonly PianoZoneId[];
  readonly vocalZones: readonly VocalZoneId[];
}

/**
 * Value Object representing a single canonical Piano MP3 or Vocal WAV zone.
 */
export class AudioZone<T extends number = number> {
  readonly kind: "piano" | "vocal";
  readonly zoneId: T;
  readonly noteName: string;
  readonly slug: string;

  constructor(meta: ZoneMeta<T>) {
    this.kind = meta.kind;
    this.zoneId = meta.zoneId;
    this.noteName = meta.noteName;
    this.slug = meta.slug;
  }

  filename(): string {
    const ext = this.kind === "piano" ? "mp3" : "wav";
    return `${this.kind}-${this.zoneId}-${this.slug}.${ext}`;
  }

  assetPath(baseUrl: string): string {
    const trimmed = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
    return `${trimmed}/${this.filename()}`;
  }
}

/**
 * Value Object encapsulating the 14 canonical Piano zones (Gb2, C3..C6)
 * and 4 Vocal excitation zones (E2, C3, C4, C5) with equal-temperament mapping.
 */
export class AudioZoneCatalog {
  private readonly pianoZones: readonly AudioZone<PianoZoneId>[];
  private readonly vocalZones: readonly AudioZone<VocalZoneId>[];
  private readonly pianoById: ReadonlyMap<PianoZoneId, AudioZone<PianoZoneId>>;
  private readonly vocalById: ReadonlyMap<VocalZoneId, AudioZone<VocalZoneId>>;

  private constructor(
    pianoZones: readonly AudioZone<PianoZoneId>[],
    vocalZones: readonly AudioZone<VocalZoneId>[]
  ) {
    this.pianoZones = pianoZones;
    this.vocalZones = vocalZones;
    const pMap = new Map<PianoZoneId, AudioZone<PianoZoneId>>();
    for (const z of pianoZones) pMap.set(z.zoneId, z);
    const vMap = new Map<VocalZoneId, AudioZone<VocalZoneId>>();
    for (const z of vocalZones) vMap.set(z.zoneId, z);
    this.pianoById = pMap;
    this.vocalById = vMap;
  }

  static createDefault(): AudioZoneCatalog {
    return new AudioZoneCatalog(
      PIANO_ZONE_META.map((m) => new AudioZone(m)),
      VOCAL_ZONE_META.map((m) => new AudioZone(m))
    );
  }

  allPianoZones(): readonly AudioZone<PianoZoneId>[] {
    return this.pianoZones;
  }

  allVocalZones(): readonly AudioZone<VocalZoneId>[] {
    return this.vocalZones;
  }

  getPianoZone(zoneId: PianoZoneId): AudioZone<PianoZoneId> {
    const found = this.pianoById.get(zoneId);
    if (!found) {
      throw new PlaybackDomainError("ErrInvalidPitchZone", `Unknown piano zone: ${zoneId}`, {
        zoneId,
      });
    }
    return found;
  }

  getVocalZone(zoneId: VocalZoneId): AudioZone<VocalZoneId> {
    const found = this.vocalById.get(zoneId);
    if (!found) {
      throw new PlaybackDomainError("ErrInvalidPitchZone", `Unknown vocal zone: ${zoneId}`, {
        zoneId,
      });
    }
    return found;
  }

  mapPianoMidi(midi: number): AudioZoneMapping<PianoZoneId> {
    return this.mapMidiAgainst(midi, this.pianoZones);
  }

  mapVocalMidi(midi: number): AudioZoneMapping<VocalZoneId> {
    return this.mapMidiAgainst(midi, this.vocalZones);
  }

  /**
   * Computes deduplicated ascending Piano + Vocal zones required for a PlaybackPlan.
   * Vocal events also register their nearest Piano zone so Spotlight Lead Blend
   * has crisp attack layers available immediately without re-decoding.
   */
  requiredZonesFor(events: readonly TimedEvent[]): RequiredAudioZones {
    const seenPiano = new Set<PianoZoneId>();
    const seenVocal = new Set<VocalZoneId>();

    for (const ev of events) {
      if (ev.instrument === "piano") {
        seenPiano.add(this.mapPianoMidi(ev.midiPitch).zoneId);
      } else if (ev.instrument === "vocal") {
        seenPiano.add(this.mapPianoMidi(ev.midiPitch).zoneId);
        seenVocal.add(this.mapVocalMidi(ev.midiPitch).zoneId);
      }
      // strings, woodwind, brass, organ -> 0 sample zones (pure Web Audio synth)
    }

    return {
      pianoZones: PIANO_ZONES.filter((id) => seenPiano.has(id)),
      vocalZones: VOCAL_ZONES.filter((id) => seenVocal.has(id)),
    };
  }

  remainingPianoZones(
    decoded: ReadonlySet<PianoZoneId> | readonly PianoZoneId[]
  ): readonly PianoZoneId[] {
    const set = decoded instanceof Set ? decoded : new Set(decoded);
    return PIANO_ZONES.filter((id) => !set.has(id));
  }

  remainingVocalZones(
    decoded: ReadonlySet<VocalZoneId> | readonly VocalZoneId[]
  ): readonly VocalZoneId[] {
    const set = decoded instanceof Set ? decoded : new Set(decoded);
    return VOCAL_ZONES.filter((id) => !set.has(id));
  }

  private mapMidiAgainst<T extends number>(
    midi: number,
    zones: readonly AudioZone<T>[]
  ): AudioZoneMapping<T> {
    if (!Number.isInteger(midi) || midi < 0 || midi > 127) {
      throw new PlaybackDomainError(
        "ErrInvalidPitchZone",
        `MIDI pitch must be an integer in [0..127], got ${String(midi)}`,
        { midi }
      );
    }

    let bestZone = zones[0]!;
    let bestDist = Math.abs(midi - bestZone.zoneId);

    for (let i = 1; i < zones.length; i++) {
      const candidate = zones[i]!;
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
}

export const DEFAULT_AUDIO_ZONE_CATALOG = AudioZoneCatalog.createDefault();
