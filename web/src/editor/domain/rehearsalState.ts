import type {
  DivisiFocusToken,
  LoopBracket,
  MixState,
  PartRole,
  RehearsalFocus,
  RehearsalLinkParams,
  ScoreDTO,
  StagePosition,
  TempoTrainerConfig,
} from "../../contracts";
import type { StudioMood } from "./studioMood";

export interface PartShareSlugEntry {
  readonly partId: string;
  readonly slug: string;
  readonly label: string;
}

export const CHORAL_ARC_DEFAULTS: Record<PartRole, StagePosition> = {
  soprano: { x: 0.22, y: 0.20 },
  alto: { x: 0.78, y: 0.20 },
  tenor: { x: 0.35, y: 0.65 },
  bass: { x: 0.65, y: 0.65 },
  piano: { x: 0.50, y: 0.85 },
  melody: { x: 0.50, y: 0.30 },
  violin: { x: 0.20, y: 0.25 },
  viola: { x: 0.65, y: 0.35 },
  cello: { x: 0.80, y: 0.45 },
  clarinet: { x: 0.38, y: 0.45 },
  horn: { x: 0.72, y: 0.65 },
  organ: { x: 0.50, y: 0.85 },
};

export const DIVISI_ARC_DEFAULTS: Readonly<Record<DivisiFocusToken, StagePosition>> = {
  s1: { x: 0.14, y: 0.18 },
  s2: { x: 0.32, y: 0.22 },
  a1: { x: 0.68, y: 0.22 },
  a2: { x: 0.86, y: 0.18 },
  t1: { x: 0.20, y: 0.62 },
  t2: { x: 0.38, y: 0.68 },
  b1: { x: 0.62, y: 0.68 },
  b2: { x: 0.80, y: 0.62 },
};

const DIVISI_FOCUS_TOKENS: ReadonlySet<string> = new Set<string>(
  Object.keys(DIVISI_ARC_DEFAULTS),
);

const PART_ID_PATTERN = /^p_[1-9]\d*$/;

const ROLE_TO_FOCUS: Record<PartRole, RehearsalFocus> = {
  soprano: "s",
  alto: "a",
  tenor: "t",
  bass: "b",
  piano: "pno",
  melody: "s",
  violin: "violin",
  viola: "viola",
  cello: "cello",
  clarinet: "clarinet",
  horn: "horn",
  organ: "organ",
};

const FOCUS_ALIAS_TO_ROLE: Record<string, PartRole | "all"> = {
  s: "soprano",
  soprano: "soprano",
  a: "alto",
  alto: "alto",
  t: "tenor",
  tenor: "tenor",
  b: "bass",
  bass: "bass",
  pno: "piano",
  piano: "piano",
  melody: "melody",
  violin: "violin",
  viola: "viola",
  cello: "cello",
  clarinet: "clarinet",
  horn: "horn",
  organ: "organ",
  all: "all",
};

function clampUnit(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function clampRateBps(bps: number): number {
  return Math.max(5000, Math.min(12500, Math.round(bps)));
}

function normalizeShortName(shortName: string): string {
  return shortName.trim().toLowerCase();
}

function sanitizeShareSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function claimUniqueSlug(base: string, used: Set<string>): string {
  const root = base.length > 0 ? base : "part";
  if (!used.has(root)) {
    used.add(root);
    return root;
  }
  let suffix = 2;
  while (used.has(`${root}-${suffix}`)) {
    suffix += 1;
  }
  const unique = `${root}-${suffix}`;
  used.add(unique);
  return unique;
}

export function resolvePartShareSlugs(score: ScoreDTO): readonly PartShareSlugEntry[] {
  const roleCounts = new Map<PartRole, number>();
  const shortSlugCounts = new Map<string, number>();
  for (const part of score.parts) {
    roleCounts.set(part.role, (roleCounts.get(part.role) ?? 0) + 1);
    const shortSlug = sanitizeShareSlug(part.shortName);
    if (shortSlug.length > 0) {
      shortSlugCounts.set(shortSlug, (shortSlugCounts.get(shortSlug) ?? 0) + 1);
    }
  }

  const used = new Set<string>();
  const entries: PartShareSlugEntry[] = [];
  for (const part of score.parts) {
    const shortSlug = sanitizeShareSlug(part.shortName);
    const roleSlug = sanitizeShareSlug(part.role);
    let base: string;
    if ((roleCounts.get(part.role) ?? 0) === 1) {
      base = roleSlug;
    } else if (shortSlug.length > 0 && (shortSlugCounts.get(shortSlug) ?? 0) === 1) {
      base = shortSlug;
    } else {
      base = sanitizeShareSlug(part.partId) || shortSlug || roleSlug || "part";
    }
    const slug = claimUniqueSlug(base, used);
    const label = part.name.trim() || part.shortName.trim() || part.role;
    entries.push(Object.freeze({ partId: part.partId, slug, label }));
  }
  return Object.freeze(entries);
}

export function resolvePartShareSlug(score: ScoreDTO, partId: string): string {
  const match = resolvePartShareSlugs(score).find((entry) => entry.partId === partId);
  if (match) return match.slug;
  return sanitizeShareSlug(partId) || "part";
}

export function buildRehearsalShareUrl(
  baseOriginPath: string,
  hash: string,
  mood: StudioMood,
): string {
  const withoutHash = baseOriginPath.split("#")[0] ?? "";
  const withoutQuery = (withoutHash.split("?")[0] ?? "").trim();
  const cleanBase =
    withoutQuery === "" || withoutQuery === "null" || withoutQuery.startsWith("null/")
      ? ""
      : withoutQuery;

  const trimmedHash = hash.trim();
  let normalizedHash: string;
  if (trimmedHash.startsWith("#s=")) {
    normalizedHash = trimmedHash;
  } else if (trimmedHash.startsWith("s=")) {
    normalizedHash = `#${trimmedHash}`;
  } else if (trimmedHash.startsWith("#")) {
    const rest = trimmedHash.slice(1);
    normalizedHash = rest.startsWith("s=") ? `#${rest}` : `#s=${rest}`;
  } else {
    normalizedHash = `#s=${trimmedHash}`;
  }

  return `${cleanBase}?theme=${mood}${normalizedHash}`;
}

function countRolesAndShortNames(score: ScoreDTO): {
  roleCounts: Map<PartRole, number>;
  shortCounts: Map<string, number>;
} {
  const roleCounts = new Map<PartRole, number>();
  const shortCounts = new Map<string, number>();
  for (const part of score.parts) {
    roleCounts.set(part.role, (roleCounts.get(part.role) ?? 0) + 1);
    const shortLower = normalizeShortName(part.shortName);
    if (shortLower.length > 0) {
      shortCounts.set(shortLower, (shortCounts.get(shortLower) ?? 0) + 1);
    }
  }
  return { roleCounts, shortCounts };
}

function computeDefaultStagePosition(
  part: ScoreDTO["parts"][number],
  roleIdx: number,
  roleCount: number,
  shortCount: number,
): StagePosition {
  const base = CHORAL_ARC_DEFAULTS[part.role] ?? { x: 0.5, y: 0.5 };
  if (roleCount <= 1) return base;

  const shortLower = normalizeShortName(part.shortName);
  if (DIVISI_FOCUS_TOKENS.has(shortLower) && shortCount === 1) {
    return DIVISI_ARC_DEFAULTS[shortLower as DivisiFocusToken];
  }

  const span = Math.min(0.84, (roleCount - 1) * 0.18);
  const startX = Math.max(0.08, Math.min(0.92 - span, base.x - span / 2));
  const x = startX + (span * roleIdx) / (roleCount - 1);
  const y = clampUnit(base.y + (roleIdx % 2 === 0 ? -0.02 : 0.02));
  return { x, y };
}

function resolveFocusedPartId(score: ScoreDTO, focus: string): string | null {
  const raw = focus.trim();
  if (raw.length === 0) return null;

  const lower = raw.toLowerCase();
  if (lower === "all") return null;

  if (raw.startsWith("part:")) {
    const targetId = raw.slice(5);
    return score.parts.find((p) => p.partId === targetId)?.partId ?? null;
  }

  const shortMatch = score.parts.find((p) => normalizeShortName(p.shortName) === lower);
  if (shortMatch) return shortMatch.partId;

  const role = FOCUS_ALIAS_TO_ROLE[lower];
  if (!role || role === "all") return null;
  return score.parts.find((p) => p.role === role)?.partId ?? null;
}

function encodeFocusedPart(score: ScoreDTO, focusedPartId: string | null): RehearsalFocus {
  if (!focusedPartId) return "all";
  const focusedPart = score.parts.find((p) => p.partId === focusedPartId);
  if (!focusedPart) return "all";

  const { roleCounts, shortCounts } = countRolesAndShortNames(score);
  if ((roleCounts.get(focusedPart.role) ?? 0) <= 1) {
    return ROLE_TO_FOCUS[focusedPart.role] ?? "all";
  }

  const shortLower = normalizeShortName(focusedPart.shortName);
  if (DIVISI_FOCUS_TOKENS.has(shortLower) && (shortCounts.get(shortLower) ?? 0) === 1) {
    return shortLower as DivisiFocusToken;
  }
  if (PART_ID_PATTERN.test(focusedPart.partId)) {
    return `part:${focusedPart.partId}`;
  }
  return ROLE_TO_FOCUS[focusedPart.role] ?? "all";
}

/**
 * Immutable Value Object encapsulating zero-AST-mutation Rehearsal state.
 */
export class RehearsalState {
  public readonly mixState: MixState;
  public readonly stagePositions: ReadonlyMap<string, StagePosition>;
  public readonly loopBracket: LoopBracket | null;
  public readonly tempoTrainer: TempoTrainerConfig;
  public readonly readOnlyHashLock: boolean;

  private constructor(params: {
    mixState: MixState;
    stagePositions: ReadonlyMap<string, StagePosition>;
    loopBracket: LoopBracket | null;
    tempoTrainer: TempoTrainerConfig;
    readOnlyHashLock: boolean;
  }) {
    this.mixState = params.mixState;
    this.stagePositions = params.stagePositions;
    this.loopBracket = params.loopBracket;
    this.tempoTrainer = params.tempoTrainer;
    this.readOnlyHashLock = params.readOnlyHashLock;
  }

  public static createDefault(score: ScoreDTO, readOnlyHashLock = false): RehearsalState {
    const { roleCounts, shortCounts } = countRolesAndShortNames(score);
    const roleSeen = new Map<PartRole, number>();
    const positions = new Map<string, StagePosition>();
    for (const part of score.parts) {
      const roleIdx = roleSeen.get(part.role) ?? 0;
      roleSeen.set(part.role, roleIdx + 1);
      const roleCount = roleCounts.get(part.role) ?? 1;
      const shortCount = shortCounts.get(normalizeShortName(part.shortName)) ?? 0;
      positions.set(part.partId, computeDefaultStagePosition(part, roleIdx, roleCount, shortCount));
    }
    return new RehearsalState({
      mixState: { mode: "full", focusedPartId: null, mutedPartIds: [] },
      stagePositions: positions,
      loopBracket: null,
      tempoTrainer: { rateBps: 10000, rampStepBps: 0 },
      readOnlyHashLock,
    });
  }

  public static fromRehearsalLinkParams(
    score: ScoreDTO,
    params: RehearsalLinkParams,
    readOnlyHashLock = true,
  ): RehearsalState {
    let state = RehearsalState.createDefault(score, readOnlyHashLock);
    const targetPartId = resolveFocusedPartId(score, params.focus);
    if (targetPartId !== null) {
      state = state.withSpotlight(targetPartId);
    }
    if (params.loop) {
      const startIdx = Math.max(0, params.loop.startBar - 1);
      const endIdx = Math.max(startIdx, params.loop.endBar - 1);
      state = state.withLoopBracket({ startMeasureIndex: startIdx, endMeasureIndex: endIdx });
    }
    if (params.rate !== undefined) {
      state = state.withTempoRate(Math.round(params.rate * 10000));
    }
    return state;
  }

  public withSpotlight(partId: string): RehearsalState {
    const alreadyFocused =
      this.mixState.mode === "spotlight" && this.mixState.focusedPartId === partId;
    return new RehearsalState({
      ...this,
      mixState: alreadyFocused
        ? { mode: "full", focusedPartId: null, mutedPartIds: this.mixState.mutedPartIds }
        : { mode: "spotlight", focusedPartId: partId, mutedPartIds: this.mixState.mutedPartIds },
    });
  }

  public withHardSolo(partId: string): RehearsalState {
    const alreadySolo =
      this.mixState.mode === "hard-solo" && this.mixState.focusedPartId === partId;
    return new RehearsalState({
      ...this,
      mixState: alreadySolo
        ? { mode: "full", focusedPartId: null, mutedPartIds: this.mixState.mutedPartIds }
        : { mode: "hard-solo", focusedPartId: partId, mutedPartIds: this.mixState.mutedPartIds },
    });
  }

  public withToggleMissingOne(partId: string): RehearsalState {
    const alreadyMissing =
      this.mixState.mode === "missing-one" && this.mixState.focusedPartId === partId;
    return new RehearsalState({
      ...this,
      mixState: alreadyMissing
        ? { mode: "full", focusedPartId: null, mutedPartIds: this.mixState.mutedPartIds }
        : { mode: "missing-one", focusedPartId: partId, mutedPartIds: this.mixState.mutedPartIds },
    });
  }

  public withFullMix(): RehearsalState {
    return new RehearsalState({
      ...this,
      mixState: { mode: "full", focusedPartId: null, mutedPartIds: this.mixState.mutedPartIds },
    });
  }

  public withToggleArrangeMute(partId: string): RehearsalState {
    const exists = this.mixState.mutedPartIds.includes(partId);
    const mutedPartIds = exists
      ? this.mixState.mutedPartIds.filter((id) => id !== partId)
      : [...this.mixState.mutedPartIds, partId];
    return new RehearsalState({
      ...this,
      mixState: { ...this.mixState, mutedPartIds },
    });
  }

  public withLoopBracket(loop: LoopBracket | null): RehearsalState {
    return new RehearsalState({ ...this, loopBracket: loop });
  }

  public withTempoRate(rateBps: number): RehearsalState {
    return new RehearsalState({
      ...this,
      tempoTrainer: { ...this.tempoTrainer, rateBps: clampRateBps(rateBps) },
    });
  }

  public withRampToggle(enabled?: boolean): RehearsalState {
    const nextEnabled = enabled ?? this.tempoTrainer.rampStepBps === 0;
    return new RehearsalState({
      ...this,
      tempoTrainer: { ...this.tempoTrainer, rampStepBps: nextEnabled ? 500 : 0 },
    });
  }

  public withStagePosition(partId: string, pos: StagePosition): RehearsalState {
    const next = new Map(this.stagePositions);
    next.set(partId, { x: clampUnit(pos.x), y: clampUnit(pos.y) });
    return new RehearsalState({ ...this, stagePositions: next });
  }

  public withUnlockedHash(): RehearsalState {
    return new RehearsalState({ ...this, readOnlyHashLock: false });
  }

  public withReconciledParts(score: ScoreDTO): RehearsalState {
    const validIds = new Set(score.parts.map((p) => p.partId));
    const defaults = RehearsalState.createDefault(score, this.readOnlyHashLock);
    const stagePositions = new Map<string, StagePosition>();
    for (const part of score.parts) {
      const existing = this.stagePositions.get(part.partId);
      const fallback = defaults.stagePositions.get(part.partId);
      if (existing) stagePositions.set(part.partId, existing);
      else if (fallback) stagePositions.set(part.partId, fallback);
    }
    const focusedAlive =
      this.mixState.focusedPartId !== null && validIds.has(this.mixState.focusedPartId);
    const mixState: MixState = {
      mode: this.mixState.mode !== "full" && !focusedAlive ? "full" : this.mixState.mode,
      focusedPartId: focusedAlive ? this.mixState.focusedPartId : null,
      mutedPartIds: this.mixState.mutedPartIds.filter((id) => validIds.has(id)),
    };
    return new RehearsalState({ ...this, mixState, stagePositions });
  }

  public resolveSpotlightStaffN(
    score: ScoreDTO,
    staffNByStaffId: ReadonlyMap<string, number>,
  ): number | null {
    // Missing-One keeps the muted target part 100% visually visible (AC-15)
    if (this.mixState.mode !== "spotlight" && this.mixState.mode !== "hard-solo") {
      return null;
    }
    if (!this.mixState.focusedPartId) return null;
    const part = score.parts.find((p) => p.partId === this.mixState.focusedPartId);
    const staffId = part?.staves[0]?.staffId;
    if (!staffId) return null;
    return staffNByStaffId.get(staffId) ?? null;
  }

  public toRehearsalLinkParams(
    score: ScoreDTO,
    focusPartIdOverride?: string | null,
  ): RehearsalLinkParams {
    const effectivePartId =
      focusPartIdOverride === undefined ? this.mixState.focusedPartId : focusPartIdOverride;
    const focus = encodeFocusedPart(score, effectivePartId);
    return {
      mode: "rehearse",
      focus,
      loop: this.loopBracket
        ? {
            startBar: this.loopBracket.startMeasureIndex + 1,
            endBar: this.loopBracket.endMeasureIndex + 1,
          }
        : undefined,
      rate: this.tempoTrainer.rateBps / 10000,
    };
  }
}
