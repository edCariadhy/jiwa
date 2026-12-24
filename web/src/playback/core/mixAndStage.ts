import type { MixState, PlayheadSpan, StagePosition, TimedEvent } from "../../contracts/playback";
import type { PartMixTarget, PlaybackPartRole, StageAcousticParams } from "../ports";
import { PlaybackDomainError } from "./errors";

export const SPOTLIGHT_NON_FOCUSED_GAIN = 0.2818; // -11 dB
export const LEAD_VOCAL_SEND_GAIN = 0.794;        // -2 dB
export const LEAD_PIANO_SEND_GAIN = 0.562;        // -5 dB

export interface PartProfile {
  readonly partId: string;
  readonly role: PlaybackPartRole;
  readonly instrument: "vocal" | "piano";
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
};

const FORMANT_SPECS: Record<PlaybackPartRole, FormantBankSpec> = {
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
  piano: {
    role: "piano",
    bands: [
      { frequencyHz: 600, q: 3.0, gainLinear: 0.5 },
      { frequencyHz: 1200, q: 3.5, gainLinear: 0.3 },
      { frequencyHz: 2400, q: 4.0, gainLinear: 0.15 },
    ],
  },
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
  return FORMANT_SPECS[role];
}

/**
 * Pure Policy resolving PartProfile (partId, role, instrument) from PlaybackPlan events.
 */
export class PartProfileResolver {
  resolveFromPlan(
    playheadSpans: readonly PlayheadSpan[],
    events: readonly TimedEvent[]
  ): readonly PartProfile[] {
    const partMap = new Map<string, { instrument: "vocal" | "piano" }>();

    // Canonical score part order comes from playheadSpans (covers all parts at t=0, including rests).
    for (const span of playheadSpans) {
      if (!partMap.has(span.partId)) {
        partMap.set(span.partId, { instrument: "vocal" });
      }
    }

    for (const ev of events) {
      const existing = partMap.get(ev.partId);
      if (!existing) {
        partMap.set(ev.partId, { instrument: ev.instrument });
      } else if (ev.instrument === "piano") {
        partMap.set(ev.partId, { instrument: "piano" });
      }
    }

    return this.assignRoles(partMap);
  }

  resolveFromEvents(events: readonly TimedEvent[]): readonly PartProfile[] {
    const partMap = new Map<string, { instrument: "vocal" | "piano" }>();
    for (const ev of events) {
      const existing = partMap.get(ev.partId);
      if (!existing) {
        partMap.set(ev.partId, { instrument: ev.instrument });
      } else if (ev.instrument === "piano") {
        partMap.set(ev.partId, { instrument: "piano" });
      }
    }
    return this.assignRoles(partMap);
  }

  private assignRoles(
    partMap: ReadonlyMap<string, { readonly instrument: "vocal" | "piano" }>
  ): readonly PartProfile[] {
    const entries = Array.from(partMap.entries());
    const vocalEntries = entries.filter(([, meta]) => meta.instrument === "vocal");
    const satbOrder: readonly PlaybackPartRole[] = ["soprano", "alto", "tenor", "bass"];
    let vocalIdx = 0;

    return entries.map(([partId, meta]) => {
      if (meta.instrument === "piano") {
        return { partId, role: "piano", instrument: "piano" };
      }

      const inferred = this.inferRoleFromId(partId);
      if (inferred) {
        return { partId, role: inferred, instrument: "vocal" };
      }

      if (vocalEntries.length === 1) {
        return { partId, role: "melody", instrument: "vocal" };
      }

      const assigned = satbOrder[vocalIdx % satbOrder.length]!;
      vocalIdx++;
      return { partId, role: assigned, instrument: "vocal" };
    });
  }

  private inferRoleFromId(partId: string): PlaybackPartRole | null {
    const lower = partId.toLowerCase();
    if (lower.includes("piano") || lower === "pno" || lower === "p_pno") return "piano";
    if (lower.includes("soprano") || /^p?_?s\b/.test(lower) || lower === "s") return "soprano";
    if (lower.includes("alto") || /^p?_?a\b/.test(lower) || lower === "a") return "alto";
    if (lower.includes("tenor") || /^p?_?t\b/.test(lower) || lower === "t") return "tenor";
    if (lower.includes("bass") || /^p?_?b\b/.test(lower) || lower === "b") return "bass";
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

    return profiles.map((profile) => {
      const isMuted = mutedSet.has(profile.partId);
      const isFocused = hasFocused && profile.partId === mix.focusedPartId;

      if (isMuted) {
        return {
          partId: profile.partId,
          partMixGain: 0.0,
          vocalSendGain: profile.instrument === "vocal" ? 1.0 : 0.0,
          pianoSendGain: profile.instrument === "piano" ? 1.0 : 0.0,
        };
      }

      if (mix.mode === "full" || !hasFocused) {
        return {
          partId: profile.partId,
          partMixGain: 1.0,
          vocalSendGain: profile.instrument === "vocal" ? 1.0 : 0.0,
          pianoSendGain: profile.instrument === "piano" ? 1.0 : 0.0,
        };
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
          return {
            partId: profile.partId,
            partMixGain: 1.0,
            vocalSendGain: 0.0,
            pianoSendGain: 1.0,
          };
        }
        return {
          partId: profile.partId,
          partMixGain: SPOTLIGHT_NON_FOCUSED_GAIN,
          vocalSendGain: profile.instrument === "vocal" ? 1.0 : 0.0,
          pianoSendGain: profile.instrument === "piano" ? 1.0 : 0.0,
        };
      }

      if (mix.mode === "hard-solo") {
        return {
          partId: profile.partId,
          partMixGain: isFocused ? 1.0 : 0.0,
          vocalSendGain: profile.instrument === "vocal" ? 1.0 : 0.0,
          pianoSendGain: profile.instrument === "piano" ? 1.0 : 0.0,
        };
      }

      // missing-one
      return {
        partId: profile.partId,
        partMixGain: isFocused ? 0.0 : 1.0,
        vocalSendGain: profile.instrument === "vocal" ? 1.0 : 0.0,
        pianoSendGain: profile.instrument === "piano" ? 1.0 : 0.0,
      };
    });
  }
}

export const DEFAULT_PART_PROFILE_RESOLVER = new PartProfileResolver();
export const DEFAULT_PART_MIX_POLICY = new PartMixPolicy();
