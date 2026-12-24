import type { MixState } from "../../contracts/playback";
import type { AudioZoneCatalog } from "./audioCatalog";
import type { PlaybackEffect } from "./effects";
import { HotSwapPending, HotSwapReconciler, SustainingVoiceLedger } from "./hotSwap";
import { LookaheadWindowPolicy, PlayheadCursor } from "./policies";
import {
  type PendingLoopWrap,
  collectCommittedHotSwapLookahead,
  commitSwapAudioPhase,
  prepareLoopWrapData,
} from "./sessionHelpers";
import { LoopWindow, TempoTrainerState } from "./tempoAndLoop";
import type { ValidatedPlaybackPlan } from "./validatedPlan";

export interface SessionLoopContext {
  plan: ValidatedPlaybackPlan;
  cursor: PlayheadCursor;
  voiceLedger: SustainingVoiceLedger;
  pendingHotSwap: HotSwapPending | null;
  pendingLoopWrap: PendingLoopWrap | null;
  loopWindow: LoopWindow | null;
  tempoTrainer: TempoTrainerState;
  mixState: MixState;
}

export interface SessionLoopServices {
  readonly lookaheadPolicy: LookaheadWindowPolicy;
  readonly hotSwapReconciler: HotSwapReconciler;
  readonly catalog: AudioZoneCatalog;
  readonly lookaheadWindowSec: number;
  readonly releaseFadeSec: number;
}

export function stepLookaheadTick(
  ctx: SessionLoopContext,
  svc: SessionLoopServices,
  clockNowSec: number
): PlaybackEffect[] {
  ctx.voiceLedger = ctx.voiceLedger.pruneCompleted(ctx.cursor.songTimeAt(clockNowSec));

  if (ctx.pendingHotSwap?.isReadyForAudioCommit(clockNowSec, svc.lookaheadWindowSec)) {
    const res = commitSwapAudioPhase({
      swap: ctx.pendingHotSwap,
      voiceLedger: ctx.voiceLedger,
      reconciler: svc.hotSwapReconciler,
      lookaheadPolicy: svc.lookaheadPolicy,
      catalog: svc.catalog,
      loopWindow: ctx.loopWindow,
      rateBps: ctx.cursor.rateBps,
      clockNowSec,
      lookaheadWindowSec: svc.lookaheadWindowSec,
      releaseFadeSec: svc.releaseFadeSec,
    });
    ctx.voiceLedger = res.voiceLedger;
    ctx.pendingHotSwap = res.pendingHotSwap;
    return res.effects;
  }

  if (ctx.pendingHotSwap?.audioCommitted) {
    const res = collectCommittedHotSwapLookahead({
      swap: ctx.pendingHotSwap,
      voiceLedger: ctx.voiceLedger,
      lookaheadPolicy: svc.lookaheadPolicy,
      catalog: svc.catalog,
      loopWindow: ctx.loopWindow,
      rateBps: ctx.cursor.rateBps,
      clockNowSec,
      lookaheadWindowSec: svc.lookaheadWindowSec,
    });
    ctx.voiceLedger = res.voiceLedger;
    ctx.pendingHotSwap = res.pendingHotSwap;
    return res.effects;
  }

  const cap = ctx.pendingHotSwap
    ? ctx.pendingHotSwap.swapSongSec
    : ctx.loopWindow
      ? ctx.loopWindow.endSec
      : null;
  const due = svc.lookaheadPolicy.collectDueNotes(
    ctx.plan,
    ctx.cursor,
    clockNowSec,
    svc.lookaheadWindowSec,
    cap,
    svc.catalog
  );
  ctx.cursor = ctx.cursor.advanceScheduleIndex(due.nextIndex);
  ctx.voiceLedger = ctx.voiceLedger.record(due.ledgerEntries);
  const effects: PlaybackEffect[] = due.commands.map((command) => ({ type: "ScheduleVoice", command }));

  if (!ctx.pendingHotSwap && ctx.loopWindow && !ctx.pendingLoopWrap && due.rawHorizonSongSec >= ctx.loopWindow.endSec - 1e-9) {
    const wrap = prepareLoopWrapData({
      plan: ctx.plan,
      loop: ctx.loopWindow,
      cursor: ctx.cursor,
      tempoTrainer: ctx.tempoTrainer,
      voiceLedger: ctx.voiceLedger,
      lookaheadPolicy: svc.lookaheadPolicy,
      catalog: svc.catalog,
      clockNowSec,
      lookaheadWindowSec: svc.lookaheadWindowSec,
    });
    ctx.voiceLedger = wrap.voiceLedger;
    ctx.pendingLoopWrap = wrap.pendingLoopWrap;
    effects.push(...wrap.effects);
  }
  return effects;
}

export function commitHotSwapVisualPhase(
  ctx: SessionLoopContext,
  svc: SessionLoopServices,
  clockNowSec: number,
  reclampLoop: (plan: ValidatedPlaybackPlan) => LoopWindow | null
): { readonly effects: PlaybackEffect[]; readonly ended: boolean } {
  const effects: PlaybackEffect[] = [];
  if (!ctx.pendingHotSwap!.audioCommitted) {
    const res = commitSwapAudioPhase({
      swap: ctx.pendingHotSwap!,
      voiceLedger: ctx.voiceLedger,
      reconciler: svc.hotSwapReconciler,
      lookaheadPolicy: svc.lookaheadPolicy,
      catalog: svc.catalog,
      loopWindow: ctx.loopWindow,
      rateBps: ctx.cursor.rateBps,
      clockNowSec,
      lookaheadWindowSec: svc.lookaheadWindowSec,
      releaseFadeSec: svc.releaseFadeSec,
    });
    effects.push(...res.effects);
    ctx.voiceLedger = res.voiceLedger;
    ctx.pendingHotSwap = res.pendingHotSwap;
  }

  const swap = ctx.pendingHotSwap!;
  ctx.pendingHotSwap = null;
  ctx.pendingLoopWrap = null;
  ctx.plan = swap.nextPlan;

  if (swap.endAtSwap || swap.nextPlan.isEmpty()) {
    return { effects: [...effects, { type: "StopLoops" }, { type: "EmitEnded" }], ended: true };
  }

  ctx.loopWindow = reclampLoop(swap.nextPlan);
  const anchorSong = swap.wrapToLoopStart && ctx.loopWindow ? ctx.loopWindow.startSec : swap.nextSwapSongSec;
  const atSwap = swap.nextPlan.resolveFrameAt(anchorSong, ctx.cursor.rateBps, 0, {}, ctx.mixState.focusedPartId);
  ctx.cursor = ctx.cursor.anchorAt(
    anchorSong,
    swap.swapClockSec,
    ctx.cursor.rateBps,
    swap.committedNextScheduleIndex,
    atSwap.measureIndex,
    atSwap.spanIndicesByStaff
  );
  const curFrame = swap.nextPlan.resolveFrameAt(
    ctx.cursor.songTimeAt(clockNowSec),
    ctx.cursor.rateBps,
    ctx.cursor.lastMeasureIndex,
    ctx.cursor.lastSpanIndexByStaff,
    ctx.mixState.focusedPartId
  );
  ctx.cursor = ctx.cursor.advancePlayheadHints(curFrame.measureIndex, curFrame.spanIndicesByStaff);
  effects.push({ type: "EmitPlayheadFrame", frame: curFrame.frame });
  return { effects, ended: false };
}

export function stepPlayheadTick(
  ctx: SessionLoopContext,
  svc: SessionLoopServices,
  clockNowSec: number,
  reclampLoop: (plan: ValidatedPlaybackPlan) => LoopWindow | null
): { readonly effects: PlaybackEffect[]; readonly ended: boolean } {
  if (ctx.pendingHotSwap?.isReadyForVisualCommit(clockNowSec)) {
    return commitHotSwapVisualPhase(ctx, svc, clockNowSec, reclampLoop);
  }

  const effects: PlaybackEffect[] = [];
  if (ctx.pendingLoopWrap && clockNowSec >= ctx.pendingLoopWrap.wrapClockSec - 1e-9) {
    const wrap = ctx.pendingLoopWrap;
    ctx.pendingLoopWrap = null;
    if (wrap.rateChanged) {
      ctx.tempoTrainer = TempoTrainerState.fromDTO({
        rateBps: wrap.nextRateBps,
        rampStepBps: ctx.tempoTrainer.rampStepBps,
      });
      effects.push({ type: "EmitRateChange", rateBps: wrap.nextRateBps });
    }
    const resAtStart = ctx.plan.resolveFrameAt(wrap.nextLoopStartSec, wrap.nextRateBps, 0, {}, ctx.mixState.focusedPartId);
    ctx.cursor = ctx.cursor.anchorAt(
      wrap.nextLoopStartSec,
      wrap.wrapClockSec,
      wrap.nextRateBps,
      wrap.nextScheduleIndex,
      resAtStart.measureIndex,
      resAtStart.spanIndicesByStaff
    );
  } else if (
    !ctx.pendingHotSwap &&
    ctx.loopWindow &&
    !ctx.pendingLoopWrap &&
    ctx.cursor.songTimeAt(clockNowSec) >= ctx.loopWindow.endSec - 1e-9
  ) {
    const wrap = prepareLoopWrapData({
      plan: ctx.plan,
      loop: ctx.loopWindow,
      cursor: ctx.cursor,
      tempoTrainer: ctx.tempoTrainer,
      voiceLedger: ctx.voiceLedger,
      lookaheadPolicy: svc.lookaheadPolicy,
      catalog: svc.catalog,
      clockNowSec,
      lookaheadWindowSec: svc.lookaheadWindowSec,
    });
    ctx.voiceLedger = wrap.voiceLedger;
    ctx.pendingLoopWrap = wrap.pendingLoopWrap;
    const nested = stepPlayheadTick(ctx, svc, clockNowSec, reclampLoop);
    return { effects: [...wrap.effects, ...nested.effects], ended: nested.ended };
  }

  const songTime = ctx.cursor.songTimeAt(clockNowSec);
  if (!ctx.loopWindow && songTime >= ctx.plan.totalDurationSec - 1e-9) {
    return { effects: [...effects, { type: "StopLoops" }, { type: "EmitEnded" }], ended: true };
  }

  const resolved = ctx.plan.resolveFrameAt(
    songTime,
    ctx.cursor.rateBps,
    ctx.cursor.lastMeasureIndex,
    ctx.cursor.lastSpanIndexByStaff,
    ctx.mixState.focusedPartId
  );
  ctx.cursor = ctx.cursor.advancePlayheadHints(resolved.measureIndex, resolved.spanIndicesByStaff);
  effects.push({ type: "EmitPlayheadFrame", frame: resolved.frame });
  return { effects, ended: false };
}
