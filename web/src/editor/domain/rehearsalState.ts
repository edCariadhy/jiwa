import type {
  LoopBracket,
  MixState,
  PartRole,
  RehearsalLinkParams,
  ScoreDTO,
  StagePosition,
  TempoTrainerConfig,
} from "../../contracts";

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

const ROLE_TO_FOCUS: Record<PartRole, RehearsalLinkParams["focus"]> = {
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
    const positions = new Map<string, StagePosition>();
    for (const part of score.parts) {
      positions.set(part.partId, CHORAL_ARC_DEFAULTS[part.role] ?? { x: 0.5, y: 0.5 });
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
    const normalized = FOCUS_ALIAS_TO_ROLE[params.focus.toLowerCase()] ?? "all";
    if (normalized !== "all") {
      const targetPart = score.parts.find((p) => p.role === normalized);
      if (targetPart) {
        state = state.withSpotlight(targetPart.partId);
      }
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

  public toRehearsalLinkParams(score: ScoreDTO): RehearsalLinkParams {
    const focusedPart = this.mixState.focusedPartId
      ? score.parts.find((p) => p.partId === this.mixState.focusedPartId)
      : undefined;
    const focus = focusedPart ? (ROLE_TO_FOCUS[focusedPart.role] ?? "all") : "all";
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
