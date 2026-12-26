import type { MixState, PartTimbrePlan } from "../../contracts/playback";
import type { PlaybackPartRole } from "../ports";
import type { AudioZoneCatalog } from "./audioCatalog";
import type { PlaybackEffect } from "./effects";
import { PlaybackDomainError } from "./errors";
import { HotSwapPending, HotSwapReconciler, SustainingVoiceLedger } from "./hotSwap";
import type { PartMixPolicy, StagePositionVO } from "./mixAndStage";
import { StagePositionVO as StageVO } from "./mixAndStage";
import { LookaheadWindowPolicy, PlayheadCursor } from "./policies";
import { LoopWindow, TempoTrainerState } from "./tempoAndLoop";
import type { ValidatedPlaybackPlan } from "./validatedPlan";

export interface PendingLoopWrap {
  readonly wrapClockSec: number;
  readonly nextLoopStartSec: number;
  readonly nextRateBps: number;
  readonly rateChanged: boolean;
  readonly nextScheduleIndex: number;
}

export function buildBusAndMixEffects(
  plan: ValidatedPlaybackPlan,
  mixPolicy: PartMixPolicy,
  mixState: MixState,
  stagePositions: ReadonlyMap<string, StagePositionVO>,
  releaseFadeSec: number
): PlaybackEffect[] {
  const profiles = plan.partProfiles();
  if (profiles.length === 0) return [];
  const targets = mixPolicy.computeTargets(profiles, mixState);
  const positions = profiles.map((p) => {
    const vo = stagePositions.get(p.partId) ?? StageVO.defaultForRole(p.role);
    return { partId: p.partId, params: vo.toAcousticParams() };
  });
  const effects: PlaybackEffect[] = [{ type: "EnsurePartBuses", profiles }];
  const timbreUpdates = plan.partTimbreEntries().map((t) => ({ partId: t.partId, timbre: t }));
  if (timbreUpdates.length > 0) {
    // Run formant allocation before ApplyMix so Spotlight/Solo/Mute owns final send gains.
    effects.push({ type: "ApplyTimbreFormants", updates: timbreUpdates, rampSec: releaseFadeSec });
  }
  effects.push(
    { type: "ApplyMix", targets, rampSec: releaseFadeSec },
    { type: "ApplyStageAll", positions, rampSec: releaseFadeSec }
  );
  return effects;
}

export function resolveMeasurePosition(
  plan: ValidatedPlaybackPlan,
  songSec: number
): { readonly measureIndex: number; readonly progress: number } {
  const spans = plan.measureSpans;
  if (spans.length === 0 || songSec >= plan.totalDurationSec - 1e-6) {
    return { measureIndex: spans.length, progress: 0 };
  }
  const t = Math.max(0, songSec);
  for (let i = 0; i < spans.length; i++) {
    const m = spans[i]!;
    const end = m.startSec + m.durationSec;
    if (t < end - 1e-6) {
      const progress = Math.max(0, Math.min(1, (t - m.startSec) / m.durationSec));
      return { measureIndex: i, progress };
    }
  }
  return { measureIndex: spans.length, progress: 0 };
}

export function computeSwapMapping(
  activePlan: ValidatedPlaybackPlan,
  swapSongSec: number,
  nextPlan: ValidatedPlaybackPlan,
  loopWindow: LoopWindow | null
): {
  readonly nextSwapSongSec: number;
  readonly endAtSwap: boolean;
  readonly wrapToLoopStart: boolean;
} {
  if (nextPlan.isEmpty()) {
    return { nextSwapSongSec: 0, endAtSwap: true, wrapToLoopStart: false };
  }

  const pos = resolveMeasurePosition(activePlan, swapSongSec);
  const nextLoop = loopWindow ? loopWindow.reclampTo(nextPlan.measureSpans) : null;

  if (
    nextLoop &&
    (pos.measureIndex > nextLoop.endMeasureIndex ||
      (pos.measureIndex === nextLoop.endMeasureIndex && pos.progress >= 1 - 1e-6))
  ) {
    return { nextSwapSongSec: nextLoop.startSec, endAtSwap: false, wrapToLoopStart: true };
  }

  if (pos.measureIndex >= nextPlan.measureSpans.length) {
    return nextLoop
      ? { nextSwapSongSec: nextLoop.startSec, endAtSwap: false, wrapToLoopStart: true }
      : { nextSwapSongSec: nextPlan.totalDurationSec, endAtSwap: true, wrapToLoopStart: false };
  }

  const targetMeasure = nextPlan.measureSpans[pos.measureIndex]!;
  const mappedSongSec = targetMeasure.startSec + pos.progress * targetMeasure.durationSec;
  return { nextSwapSongSec: mappedSongSec, endAtSwap: false, wrapToLoopStart: false };
}

export function createOrCoalescePendingSwap(params: {
  readonly activePlan: ValidatedPlaybackPlan;
  readonly nextPlan: ValidatedPlaybackPlan;
  readonly existing: HotSwapPending | null;
  readonly cursor: PlayheadCursor;
  readonly loopWindow: LoopWindow | null;
  readonly clockNowSec: number;
  readonly minSwapLeadSec: number;
}): HotSwapPending {
  const curSongSec = params.cursor.songTimeAt(params.clockNowSec);
  let swapSongSec = params.activePlan.findNextBeatBoundary(
    curSongSec + params.minSwapLeadSec * params.cursor.rateMultiplier()
  );
  if (params.loopWindow) {
    swapSongSec = Math.min(swapSongSec, params.loopWindow.endSec);
  }
  const swapClockSec = Math.max(
    params.clockNowSec + params.minSwapLeadSec,
    params.cursor.clockTimeForSongSec(swapSongSec)
  );

  if (params.existing && !params.existing.audioCommitted) {
    const keepTiming =
      params.clockNowSec + params.minSwapLeadSec <= params.existing.swapClockSec;
    const targetSong = keepTiming ? params.existing.swapSongSec : swapSongSec;
    const targetClock = keepTiming ? params.existing.swapClockSec : swapClockSec;
    const behavior = computeSwapMapping(
      params.activePlan,
      targetSong,
      params.nextPlan,
      params.loopWindow
    );
    return params.existing.coalesceNextPlan(
      params.nextPlan,
      targetSong,
      behavior.nextSwapSongSec,
      targetClock,
      behavior.endAtSwap,
      behavior.wrapToLoopStart
    );
  }

  const behavior = computeSwapMapping(
    params.activePlan,
    swapSongSec,
    params.nextPlan,
    params.loopWindow
  );
  return new HotSwapPending({
    nextPlan: params.nextPlan,
    swapSongSec,
    nextSwapSongSec: behavior.nextSwapSongSec,
    swapClockSec,
    audioCommitted: false,
    endAtSwap: behavior.endAtSwap,
    wrapToLoopStart: behavior.wrapToLoopStart,
  });
}

export function commitSwapAudioPhase(params: {
  readonly swap: HotSwapPending;
  readonly voiceLedger: SustainingVoiceLedger;
  readonly reconciler: HotSwapReconciler;
  readonly lookaheadPolicy: LookaheadWindowPolicy;
  readonly catalog: AudioZoneCatalog;
  readonly loopWindow: LoopWindow | null;
  readonly rateBps: number;
  readonly clockNowSec: number;
  readonly lookaheadWindowSec: number;
  readonly releaseFadeSec: number;
}): {
  readonly effects: PlaybackEffect[];
  readonly voiceLedger: SustainingVoiceLedger;
  readonly pendingHotSwap: HotSwapPending;
} {
  const { swap } = params;
  const rec = params.reconciler.reconcile(
    params.voiceLedger,
    swap.nextPlan,
    swap.swapSongSec,
    swap.nextSwapSongSec,
    swap.swapClockSec,
    swap.endAtSwap
  );

  const effects: PlaybackEffect[] = [{ type: "CancelVoicesFrom", audioStartSec: rec.cancelFromAudioSec }];
  for (const voiceId of rec.fadeOutIds) {
    effects.push({
      type: "FadeOutVoice",
      voiceId,
      atAudioSec: swap.swapClockSec,
      fadeSec: params.releaseFadeSec,
    });
  }
  const timbreUpdates = swap.nextPlan.partTimbreEntries().map((t) => ({ partId: t.partId, timbre: t }));
  if (timbreUpdates.length > 0) {
    effects.push({ type: "ApplyTimbreFormants", updates: timbreUpdates, rampSec: params.releaseFadeSec });
  }
  let ledger = params.voiceLedger.filterByIds(rec.keepIds);

  if (swap.endAtSwap || swap.nextPlan.isEmpty()) {
    return { effects, voiceLedger: ledger, pendingHotSwap: swap.markAudioCommitted(0) };
  }

  const nextLoop = params.loopWindow ? params.loopWindow.reclampTo(swap.nextPlan.measureSpans) : null;
  const startSongSec = swap.wrapToLoopStart && nextLoop ? nextLoop.startSec : rec.nextPlanStartSongSec;
  const startIndex = swap.nextPlan.findScheduleStartIndex(startSongSec);
  const nextCursor = PlayheadCursor.initial(params.rateBps).anchorAt(
    startSongSec,
    swap.swapClockSec,
    params.rateBps,
    startIndex
  );
  const windowRemaining = Math.max(0, params.clockNowSec + params.lookaheadWindowSec - swap.swapClockSec);
  const due = params.lookaheadPolicy.collectDueNotes(
    swap.nextPlan,
    nextCursor,
    swap.swapClockSec,
    windowRemaining,
    nextLoop ? nextLoop.endSec : null,
    params.catalog
  );

  ledger = ledger.record(due.ledgerEntries);
  for (const command of due.commands) {
    effects.push({ type: "ScheduleVoice", command });
  }
  return { effects, voiceLedger: ledger, pendingHotSwap: swap.markAudioCommitted(due.nextIndex) };
}

export function collectCommittedHotSwapLookahead(params: {
  readonly swap: HotSwapPending;
  readonly voiceLedger: SustainingVoiceLedger;
  readonly lookaheadPolicy: LookaheadWindowPolicy;
  readonly catalog: AudioZoneCatalog;
  readonly loopWindow: LoopWindow | null;
  readonly rateBps: number;
  readonly clockNowSec: number;
  readonly lookaheadWindowSec: number;
}): {
  readonly effects: PlaybackEffect[];
  readonly voiceLedger: SustainingVoiceLedger;
  readonly pendingHotSwap: HotSwapPending;
} {
  const { swap } = params;
  if (swap.endAtSwap || swap.nextPlan.isEmpty()) {
    return { effects: [], voiceLedger: params.voiceLedger, pendingHotSwap: swap };
  }

  const nextLoop = params.loopWindow ? params.loopWindow.reclampTo(swap.nextPlan.measureSpans) : null;
  const startSongSec = swap.wrapToLoopStart && nextLoop ? nextLoop.startSec : swap.nextSwapSongSec;
  const nextCursor = PlayheadCursor.initial(params.rateBps).anchorAt(
    startSongSec,
    swap.swapClockSec,
    params.rateBps,
    swap.committedNextScheduleIndex
  );
  const windowRemaining = Math.max(0, params.clockNowSec + params.lookaheadWindowSec - swap.swapClockSec);
  const due = params.lookaheadPolicy.collectDueNotes(
    swap.nextPlan,
    nextCursor,
    swap.swapClockSec,
    windowRemaining,
    nextLoop ? nextLoop.endSec : null,
    params.catalog
  );

  return {
    effects: due.commands.map((command) => ({ type: "ScheduleVoice", command })),
    voiceLedger: params.voiceLedger.record(due.ledgerEntries),
    pendingHotSwap: swap.advanceCommittedScheduleIndex(due.nextIndex),
  };
}

export function prepareLoopWrapData(params: {
  readonly plan: ValidatedPlaybackPlan;
  readonly loop: LoopWindow;
  readonly cursor: PlayheadCursor;
  readonly tempoTrainer: TempoTrainerState;
  readonly voiceLedger: SustainingVoiceLedger;
  readonly lookaheadPolicy: LookaheadWindowPolicy;
  readonly catalog: AudioZoneCatalog;
  readonly clockNowSec: number;
  readonly lookaheadWindowSec: number;
}): {
  readonly effects: PlaybackEffect[];
  readonly voiceLedger: SustainingVoiceLedger;
  readonly pendingLoopWrap: PendingLoopWrap;
} {
  const wrapClockSec = params.cursor.clockTimeForSongSec(params.loop.endSec);
  const ramp = params.tempoTrainer.advanceOnLoopWrap();
  const nextRateBps = ramp.next.rateBps;
  const wrapCursor = PlayheadCursor.initial(nextRateBps).anchorAt(
    params.loop.startSec,
    wrapClockSec,
    nextRateBps,
    params.plan.findScheduleStartIndex(params.loop.startSec)
  );
  const remaining = Math.max(0, params.clockNowSec + params.lookaheadWindowSec - wrapClockSec);
  const due = params.lookaheadPolicy.collectDueNotes(
    params.plan,
    wrapCursor,
    wrapClockSec,
    remaining,
    params.loop.endSec,
    params.catalog
  );
  return {
    effects: due.commands.map((command) => ({ type: "ScheduleVoice", command })),
    voiceLedger: params.voiceLedger.record(due.ledgerEntries),
    pendingLoopWrap: {
      wrapClockSec,
      nextLoopStartSec: params.loop.startSec,
      nextRateBps,
      rateChanged: ramp.changed,
      nextScheduleIndex: due.nextIndex,
    },
  };
}

export function buildAuditionCommands(
  pitches: readonly number[],
  partRole: PlaybackPartRole,
  catalog: AudioZoneCatalog,
  timbre?: PartTimbrePlan
): PlaybackEffect[] {
  if (!Array.isArray(pitches)) {
    throw new PlaybackDomainError("ErrInvalidAuditionPitch", "pitches must be an array.");
  }
  const unique: number[] = [];
  const seen = new Set<number>();
  for (const p of pitches) {
    if (!Number.isInteger(p) || p < 21 || p > 108) {
      throw new PlaybackDomainError("ErrInvalidAuditionPitch", `Invalid audition MIDI pitch: ${String(p)}`);
    }
    if (!seen.has(p)) {
      seen.add(p);
      unique.push(p);
    }
  }
  const capped = unique.slice(0, 8);
  if (capped.length === 0) return [];
  return [
    {
      type: "PlayAuditionChord",
      commands: capped.map((midiPitch) => {
        const pMap = catalog.mapPianoMidi(midiPitch);
        const vMap = catalog.mapVocalMidi(midiPitch);
        return {
          midiPitch,
          pianoRootMidi: pMap.rootMidi,
          pianoPlaybackRate: pMap.playbackRate,
          vocalRootMidi: vMap.rootMidi,
          vocalPlaybackRate: vMap.playbackRate,
          role: partRole,
          velocity: 88,
          durationSec: 0.65,
          timbre,
        };
      }),
    },
  ];
}
