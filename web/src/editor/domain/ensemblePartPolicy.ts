import type {
  Command,
  KeySignature,
  PartDTO,
  PartRole,
  PartTranspositionDTO,
  ScoreDTO,
} from "../../contracts";
import { CursorPosition } from "./cursor";
import type { Selection2D } from "./selection2d";

export const CANONICAL_PART_ROLES: readonly PartRole[] = [
  "soprano",
  "alto",
  "tenor",
  "bass",
  "piano",
  "melody",
  "violin",
  "viola",
  "cello",
  "clarinet",
  "horn",
  "organ",
];

export const PART_ROLE_LABELS: Record<PartRole, string> = {
  soprano: "Soprano",
  alto: "Alto",
  tenor: "Tenor",
  bass: "Bass",
  piano: "Piano",
  melody: "Melody",
  violin: "Violin",
  viola: "Viola",
  cello: "Cello",
  clarinet: "Clarinet",
  horn: "Horn",
  organ: "Organ",
};

export interface TranspositionPresetOption {
  readonly id: "concert" | "bb" | "f" | "eb" | "a" | "octave-down";
  readonly label: string;
  readonly badgeLabel: string;
  readonly transpose: PartTranspositionDTO | null;
}

export const TRANSPOSITION_PRESETS: readonly TranspositionPresetOption[] = [
  { id: "concert", label: "Concert C (0)", badgeLabel: "", transpose: null },
  {
    id: "bb",
    label: "Bb (-2)",
    badgeLabel: "in Bb (-2)",
    transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 },
  },
  {
    id: "f",
    label: "F (-7)",
    badgeLabel: "in F (-7)",
    transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 },
  },
  {
    id: "eb",
    label: "Eb (-9)",
    badgeLabel: "in Eb (-9)",
    transpose: { diatonic: -5, chromatic: -9, octaveChange: 0 },
  },
  {
    id: "a",
    label: "A (-3)",
    badgeLabel: "in A (-3)",
    transpose: { diatonic: -2, chromatic: -3, octaveChange: 0 },
  },
  {
    id: "octave-down",
    label: "Octave Down (-12)",
    badgeLabel: "8vb (-12)",
    transpose: { diatonic: 0, chromatic: 0, octaveChange: -1 },
  },
];

export type EnsemblePartAction =
  | {
      readonly type: "SetPartInstrument";
      readonly partId?: string;
      readonly role: PartRole;
      readonly name?: string;
      readonly shortName?: string;
    }
  | {
      readonly type: "SetPartTransposition";
      readonly partId?: string;
      readonly transpose: PartTranspositionDTO | null;
    };

const CANONICAL_CHROMATIC_FIFTHS: readonly number[] = [
  0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5,
];

function isZeroTransposition(tr?: PartTranspositionDTO | null): boolean {
  if (!tr) return true;
  return (tr.diatonic ?? 0) === 0 && (tr.chromatic ?? 0) === 0 && (tr.octaveChange ?? 0) === 0;
}

function sameTransposition(a: PartTranspositionDTO, b: PartTranspositionDTO): boolean {
  return (
    (a.diatonic ?? 0) === (b.diatonic ?? 0) &&
    (a.chromatic ?? 0) === (b.chromatic ?? 0) &&
    (a.octaveChange ?? 0) === (b.octaveChange ?? 0)
  );
}

function semitonesOf(tr?: PartTranspositionDTO | null): number {
  return (tr?.chromatic ?? 0) + 12 * (tr?.octaveChange ?? 0);
}

function fifthsDeltaOf(tr?: PartTranspositionDTO | null): number {
  if (isZeroTransposition(tr) || !tr) return 0;
  const d = tr.diatonic ?? 0;
  const c = tr.chromatic ?? 0;
  if (d === 0 && c === 0) return 0;
  if (d !== 0) return 7 * c - 12 * d;
  const pc = ((c % 12) + 12) % 12;
  return CANONICAL_CHROMATIC_FIFTHS[pc] ?? 0;
}

function wrapFifths(fifths: number): number {
  let f = fifths;
  while (f > 7) f -= 12;
  while (f < -7) f += 12;
  return f;
}

function clampMidi(midi: number): number {
  return Math.max(21, Math.min(108, midi));
}

function matchPreset(tr: PartTranspositionDTO): TranspositionPresetOption | null {
  for (const preset of TRANSPOSITION_PRESETS) {
    if (preset.transpose && sameTransposition(preset.transpose, tr)) {
      return preset;
    }
  }
  return null;
}

/**
 * Immutable Value Object for Micro-HUD transposition badges.
 * Returns empty tokens for Concert C parts to keep Concert C HUD text byte-identical.
 */
export class EnsemblePartBadgeSpec {
  private readonly badge: string | null;

  private constructor(badge: string | null) {
    this.badge = badge;
  }

  public static fromPart(part: PartDTO | null | undefined): EnsemblePartBadgeSpec {
    if (!part || isZeroTransposition(part.transpose) || !part.transpose) {
      return new EnsemblePartBadgeSpec(null);
    }
    const preset = matchPreset(part.transpose);
    if (preset) {
      return new EnsemblePartBadgeSpec(preset.badgeLabel);
    }
    const semi = semitonesOf(part.transpose);
    return new EnsemblePartBadgeSpec(`in Custom (${semi > 0 ? "+" : ""}${semi})`);
  }

  public isEmpty(): boolean {
    return this.badge === null;
  }

  public tokens(): readonly string[] {
    return this.badge === null ? [] : [this.badge];
  }

  public format(): string {
    return this.badge ?? "";
  }
}

/**
 * Immutable Value Object mapping PartTranspositionDTO to canonical <select> options
 * plus a dynamic non-destructive "Custom (...)" option for non-preset .mxl scores.
 */
export class TranspositionSelectModel {
  public readonly selectedValue: string;
  private readonly custom: { readonly value: string; readonly label: string } | null;

  private constructor(
    selectedValue: string,
    custom: { readonly value: string; readonly label: string } | null,
  ) {
    this.selectedValue = selectedValue;
    this.custom = custom;
  }

  public static fromPart(part: PartDTO | null | undefined): TranspositionSelectModel {
    if (!part || isZeroTransposition(part.transpose) || !part.transpose) {
      return new TranspositionSelectModel("concert", null);
    }
    const preset = matchPreset(part.transpose);
    if (preset) {
      return new TranspositionSelectModel(preset.id, null);
    }
    const d = part.transpose.diatonic ?? 0;
    const c = part.transpose.chromatic ?? 0;
    const o = part.transpose.octaveChange ?? 0;
    const semi = semitonesOf(part.transpose);
    const value = `custom:${d}:${c}:${o}`;
    const label = `Custom (${semi > 0 ? "+" : ""}${semi})`;
    return new TranspositionSelectModel(value, { value, label });
  }

  public customOption(): { readonly value: string; readonly label: string } | null {
    return this.custom;
  }

  public static parseOptionValue(
    value: string,
  ):
    | { readonly ok: true; readonly transpose: PartTranspositionDTO | null }
    | { readonly ok: false } {
    if (value === "concert") {
      return { ok: true, transpose: null };
    }
    const preset = TRANSPOSITION_PRESETS.find((p) => p.id === value);
    if (preset) {
      return { ok: true, transpose: preset.transpose };
    }
    const m = /^custom:(-?\d+):(-?\d+):(-?\d+)$/.exec(value);
    if (!m) return { ok: false };
    const diatonic = Number(m[1]);
    const chromatic = Number(m[2]);
    const octaveChange = Number(m[3]);
    if (!Number.isInteger(diatonic) || !Number.isInteger(chromatic) || !Number.isInteger(octaveChange)) {
      return { ok: false };
    }
    if (diatonic === 0 && chromatic === 0 && octaveChange === 0) {
      return { ok: true, transpose: null };
    }
    return { ok: true, transpose: { diatonic, chromatic, octaveChange } };
  }
}

/**
 * Pure Strategy for resolving active ensemble parts, constructing instrument/transposition
 * commands, computing exact integer written key signatures, and shifting audition MIDI pitches.
 */
export class EnsemblePartPolicy {
  public static resolveActivePart(
    score: ScoreDTO | null,
    cursor: CursorPosition,
    selection: Selection2D | null,
  ): PartDTO | null {
    if (!score || score.parts.length === 0) return null;
    if (selection?.primaryEventId) {
      const loc = CursorPosition.findEventById(score, selection.primaryEventId);
      if (loc) {
        return score.parts.find((p) => p.partId === loc.partId) ?? null;
      }
    }
    if (cursor.partId) {
      const byPart = score.parts.find((p) => p.partId === cursor.partId);
      if (byPart) return byPart;
    }
    if (cursor.staffId) {
      const byStaff = score.parts.find((p) => p.staves.some((s) => s.staffId === cursor.staffId));
      if (byStaff) return byStaff;
    }
    return score.parts[0] ?? null;
  }

  public static buildCommand(
    action: EnsemblePartAction,
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
  ): Command | null {
    const part = action.partId
      ? score.parts.find((p) => p.partId === action.partId) ?? null
      : EnsemblePartPolicy.resolveActivePart(score, cursor, selection);
    if (!part) return null;
    if (action.type === "SetPartInstrument") {
      return {
        type: "SetPartInstrument",
        partId: part.partId,
        role: action.role,
        ...(action.name !== undefined ? { name: action.name } : {}),
        ...(action.shortName !== undefined ? { shortName: action.shortName } : {}),
      };
    }
    const normalized = isZeroTransposition(action.transpose) ? null : action.transpose;
    return {
      type: "SetPartTransposition",
      partId: part.partId,
      transpose: normalized,
    };
  }

  public static resolveWrittenKeySignature(
    score: ScoreDTO,
    partId: string | undefined | null,
    measureIndex = 0,
  ): KeySignature {
    let concert: KeySignature = { fifths: 0, mode: "major" };
    const maxIdx = Math.min(Math.max(0, measureIndex), score.measureMap.length - 1);
    for (let i = 0; i <= maxIdx; i++) {
      const ks = score.measureMap[i]?.keySignature;
      if (ks) concert = ks;
    }
    const part = partId ? score.parts.find((p) => p.partId === partId) : null;
    const delta = fifthsDeltaOf(part?.transpose);
    if (delta === 0) return concert;
    return { fifths: wrapFifths(concert.fifths - delta), mode: concert.mode };
  }

  public static toSoundingMidiPitches(
    score: ScoreDTO,
    partId: string | undefined | null,
    writtenMidis: readonly number[],
  ): readonly number[] {
    const part = partId ? score.parts.find((p) => p.partId === partId) : null;
    const shift = semitonesOf(part?.transpose);
    if (shift === 0) return writtenMidis;
    return writtenMidis.map((m) => clampMidi(m + shift));
  }

  public static rejectionMessage(_action: EnsemblePartAction): string {
    return "Select a part to change its instrument or transposition.";
  }
}
