import type {
  InstrumentKind,
  MixState,
  PartTimbrePlan,
  PlayheadSpan,
  StagePosition,
  TimedEvent,
} from "../../contracts/playback";
import type { PartMixTarget, PlaybackPartRole, StageAcousticParams } from "../ports";
import { PlaybackDomainError } from "./errors";

export const SPOTLIGHT_NON_FOCUSED_GAIN = 0.2818; // -11 dB
export const LEAD_VOCAL_SEND_GAIN = 0.794;        // -2 dB
export const LEAD_PIANO_SEND_GAIN = 0.562;        // -5 dB

export interface PartProfile {
  readonly partId: string;
  readonly role: PlaybackPartRole;
  readonly instrument: InstrumentKind;
}

export function isVocalRole(role: PlaybackPartRole): boolean {
  return (
    role === "soprano" ||
    role === "alto" ||
    role === "tenor" ||
    role === "bass" ||
    role === "melody"
  );
}

export interface FormantBandSpec {
  readonly frequencyHz: number;
  readonly q: number;
  readonly gainLinear: number;
}

export interface FormantBankSpec {
  readonly role: PlaybackPartRole;
  readonly bands: readonly [FormantBandSpec, FormantBandSpec, FormantBandSpec];
}

const DEFAULT_STAGE_COORDS: Record<PlaybackPartRole, StagePosition> = {
  soprano: { x: 0.22, y: 0.2 },
  alto: { x: 0.78, y: 0.2 },
  tenor: { x: 0.35, y: 0.65 },
  bass: { x: 0.65, y: 0.65 },
  piano: { x: 0.5, y: 0.85 },
  melody: { x: 0.5, y: 0.2 },
  violin: { x: 0.2, y: 0.25 },
  viola: { x: 0.65, y: 0.35 },
  cello: { x: 0.8, y: 0.45 },
  clarinet: { x: 0.38, y: 0.45 },
  horn: { x: 0.72, y: 0.65 },
  organ: { x: 0.5, y: 0.85 },
};

const FORMANT_SPECS: Partial<Record<PlaybackPartRole, FormantBankSpec>> = {
  soprano: {
    role: "soprano",
    bands: [
      { frequencyHz: 680, q: 4.5, gainLinear: 0.65 },
      { frequencyHz: 1220, q: 5.5, gainLinear: 0.38 },
      { frequencyHz: 2750, q: 6.5, gainLinear: 0.16 },
    ],
  },
  alto: {
    role: "alto",
    bands: [
      { frequencyHz: 590, q: 4.5, gainLinear: 0.68 },
      { frequencyHz: 1080, q: 5.5, gainLinear: 0.36 },
      { frequencyHz: 2450, q: 6.5, gainLinear: 0.14 },
    ],
  },
  tenor: {
    role: "tenor",
    bands: [
      { frequencyHz: 520, q: 4.5, gainLinear: 0.7 },
      { frequencyHz: 980, q: 5.5, gainLinear: 0.36 },
      { frequencyHz: 2300, q: 6.5, gainLinear: 0.15 },
    ],
  },
  bass: {
    role: "bass",
    bands: [
      { frequencyHz: 440, q: 4.2, gainLinear: 0.72 },
      { frequencyHz: 860, q: 5.2, gainLinear: 0.34 },
      { frequencyHz: 2100, q: 6.0, gainLinear: 0.12 },
    ],
  },
  melody: {
    role: "melody",
    bands: [
      { frequencyHz: 620, q: 4.5, gainLinear: 0.68 },
      { frequencyHz: 1150, q: 5.5, gainLinear: 0.36 },
      { frequencyHz: 2550, q: 6.2, gainLinear: 0.15 },
    ],
  },
};

const NEUTRAL_FORMANT_SPEC: FormantBankSpec = {
  role: "piano",
  bands: [
    { frequencyHz: 600, q: 3.0, gainLinear: 0.5 },
    { frequencyHz: 1200, q: 3.5, gainLinear: 0.3 },
    { frequencyHz: 2400, q: 4.0, gainLinear: 0.15 },
  ],
};

function clamp01(v: number): number {
  if (v < 0) return 0;
  if (v > 1) return 1;
  return v;
}

/**
 * Value Object modeling a 2D Acoustic Choir Stage coordinate (x, y) in [0..1]^2
 * with exact pan, depth attenuation, and air-absorption LPF projection.
 */
export class StagePositionVO {
  readonly x: number;
  readonly y: number;

  private constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  static fromDTO(pos: StagePosition): StagePositionVO {
    if (!pos || typeof pos !== "object" || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) {
      throw new PlaybackDomainError(
        "ErrInvalidStagePosition",
        "StagePosition coordinates x and y must be finite numbers."
      );
    }
    return new StagePositionVO(clamp01(pos.x), clamp01(pos.y));
  }

  static defaultForRole(role: PlaybackPartRole): StagePositionVO {
    const coords = DEFAULT_STAGE_COORDS[role];
    return new StagePositionVO(coords.x, coords.y);
  }

  toAcousticParams(): StageAcousticParams {
    const pan = (2 * this.x - 1) * 0.85;
    const depthGainDb = -6.0 * this.y;
    const depthGainLinear = Math.pow(10, depthGainDb / 20);
    const lpfHz = 4200 - 1400 * this.y;
    return { pan, depthGainLinear, lpfHz };
  }

  toDTO(): StagePosition {
    return { x: this.x, y: this.y };
  }
}

export function getFormantBankSpec(role: PlaybackPartRole): FormantBankSpec {
  return FORMANT_SPECS[role] ?? NEUTRAL_FORMANT_SPEC;
}

/**
 * Pure Policy resolving PartProfile (partId, role, instrument) from PlaybackPlan events.
 */
export class PartProfileResolver {
  resolveFromPlan(
    playheadSpans: readonly PlayheadSpan[],
    events: readonly TimedEvent[],
    partTimbres?: readonly PartTimbrePlan[]
  ): readonly PartProfile[] {
    const partMap = new Map<string, { instrument: InstrumentKind }>();
    const timbreInstrumentByPart = new Map<string, InstrumentKind>();
    if (partTimbres) {
      for (const pt of partTimbres) {
        timbreInstrumentByPart.set(pt.partId, pt.instrument);
      }
    }

    // Canonical score part order comes from playheadSpans (covers all parts at t=0, including rests).
    for (const span of playheadSpans) {
      if (!partMap.has(span.partId)) {
        partMap.set(span.partId, {
          instrument: timbreInstrumentByPart.get(span.partId) ?? "vocal",
        });
      }
    }

    for (const ev of events) {
      const timbreInst = timbreInstrumentByPart.get(ev.partId);
      const existing = partMap.get(ev.partId);
      if (!existing) {
        partMap.set(ev.partId, { instrument: timbreInst ?? ev.instrument });
      } else if (timbreInst) {
        existing.instrument = timbreInst;
      } else if (existing.instrument === "vocal" && ev.instrument !== "vocal") {
        partMap.set(ev.partId, { instrument: ev.instrument });
      }
    }

    for (const [partId, inst] of timbreInstrumentByPart.entries()) {
      if (!partMap.has(partId)) {
        partMap.set(partId, { instrument: inst });
      }
    }

    return this.assignRoles(partMap);
  }

  resolveFromEvents(events: readonly TimedEvent[]): readonly PartProfile[] {
    const partMap = new Map<string, { instrument: InstrumentKind }>();
    for (const ev of events) {
      const existing = partMap.get(ev.partId);
      if (!existing) {
        partMap.set(ev.partId, { instrument: ev.instrument });
      } else if (existing.instrument === "vocal" && ev.instrument !== "vocal") {
        partMap.set(ev.partId, { instrument: ev.instrument });
      }
    }
    return this.assignRoles(partMap);
  }

  private assignRoles(
    partMap: ReadonlyMap<string, { readonly instrument: InstrumentKind }>
  ): readonly PartProfile[] {
    const entries = Array.from(partMap.entries());
    const vocalEntries = entries.filter(([, meta]) => meta.instrument === "vocal");
    const satbOrder: readonly PlaybackPartRole[] = ["soprano", "alto", "tenor", "bass"];
    let vocalIdx = 0;

    return entries.map(([partId, meta]) => {
      if (meta.instrument === "piano") return { partId, role: "piano", instrument: "piano" };
      if (meta.instrument === "organ") return { partId, role: "organ", instrument: "organ" };

      const inferred = this.inferRoleFromId(partId);
      if (meta.instrument === "woodwind") {
        return { partId, role: inferred === "clarinet" ? inferred : "clarinet", instrument: "woodwind" };
      }
      if (meta.instrument === "brass") {
        return { partId, role: inferred === "horn" ? inferred : "horn", instrument: "brass" };
      }
      if (meta.instrument === "strings") {
        const stringRole =
          inferred === "violin" || inferred === "viola" || inferred === "cello" ? inferred : "violin";
        return { partId, role: stringRole, instrument: "strings" };
      }

      if (inferred && isVocalRole(inferred)) {
        return { partId, role: inferred, instrument: "vocal" };
      }
      if (vocalEntries.length === 1) {
        return { partId, role: "melody", instrument: "vocal" };
      }
      const slotIdx = vocalEntries.length === 8 ? Math.floor(vocalIdx / 2) : vocalIdx;
      const assigned = satbOrder[slotIdx % satbOrder.length]!;
      vocalIdx++;
      return { partId, role: assigned, instrument: "vocal" };
    });
  }

  private inferRoleFromId(partId: string): PlaybackPartRole | null {
    const lower = partId.toLowerCase();
    // Check organ before strings and cello before violin for compound/substring safety.
    if (lower.includes("organ") || /\borg\b/.test(lower)) return "organ";
    if (lower.includes("piano") || lower === "pno" || lower === "p_pno") return "piano";
    if (lower.includes("violoncello") || lower.includes("cello") || /^p?_?vc\b/.test(lower)) return "cello";
    if (lower.includes("viola") || /^p?_?vla\b/.test(lower)) return "viola";
    if (lower.includes("violin") || /^p?_?vln\b/.test(lower) || /^p?_?vn\d*/.test(lower)) return "violin";
    if (lower.includes("clarinet") || /^p?_?cl\b/.test(lower)) return "clarinet";
    if (lower.includes("horn") || /^p?_?hn\b/.test(lower)) return "horn";
    if (lower.includes("soprano") || /^p?_?s[12]?\b/.test(lower) || lower === "s") return "soprano";
    if (lower.includes("alto") || /^p?_?a[12]?\b/.test(lower) || lower === "a") return "alto";
    if (lower.includes("tenor") || /^p?_?t[12]?\b/.test(lower) || lower === "t") return "tenor";
    if (lower.includes("bass") || /^p?_?b[12]?\b/.test(lower) || lower === "b") return "bass";
    if (lower.includes("melody")) return "melody";
    return null;
  }
}

/**
 * Pure Policy computing per-part mix gains for Full, Spotlight, Hard Solo,
 * Missing-One, and Arrange mute overrides without mutating the AST.
 */
export class PartMixPolicy {
  computeTargets(
    profiles: readonly PartProfile[],
    mix: MixState
  ): readonly PartMixTarget[] {
    const mutedSet = new Set(mix.mutedPartIds);
    const hasFocused =
      mix.focusedPartId !== null && profiles.some((p) => p.partId === mix.focusedPartId);

    const directSends = (profile: PartProfile) => ({
      vocalSendGain: profile.instrument === "vocal" ? 1.0 : 0.0,
      pianoSendGain: profile.instrument === "vocal" ? 0.0 : 1.0,
    });

    return profiles.map((profile) => {
      const isMuted = mutedSet.has(profile.partId);
      const isFocused = hasFocused && profile.partId === mix.focusedPartId;

      if (isMuted) {
        return { partId: profile.partId, partMixGain: 0.0, ...directSends(profile) };
      }
      if (mix.mode === "full" || !hasFocused) {
        return { partId: profile.partId, partMixGain: 1.0, ...directSends(profile) };
      }
      if (mix.mode === "spotlight") {
        if (isFocused) {
          if (profile.instrument === "vocal") {
            return {
              partId: profile.partId,
              partMixGain: 1.0,
              vocalSendGain: LEAD_VOCAL_SEND_GAIN,
              pianoSendGain: LEAD_PIANO_SEND_GAIN,
            };
          }
          return { partId: profile.partId, partMixGain: 1.0, vocalSendGain: 0.0, pianoSendGain: 1.0 };
        }
        return { partId: profile.partId, partMixGain: SPOTLIGHT_NON_FOCUSED_GAIN, ...directSends(profile) };
      }
      if (mix.mode === "hard-solo") {
        return { partId: profile.partId, partMixGain: isFocused ? 1.0 : 0.0, ...directSends(profile) };
      }
      // missing-one
      return { partId: profile.partId, partMixGain: isFocused ? 0.0 : 1.0, ...directSends(profile) };
    });
  }
}

export const DEFAULT_PART_PROFILE_RESOLVER = new PartProfileResolver();
export const DEFAULT_PART_MIX_POLICY = new PartMixPolicy();
