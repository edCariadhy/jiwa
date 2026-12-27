import type {
  MeasureHitBox,
  MeasureSpan,
  PlaybackPlan,
  PlayheadFrame,
  RenderedScore,
} from "../../contracts";
import type { EditorSnapshot } from "./actions";

export interface RectOverlay {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PlayheadGeometry {
  readonly pageIndex: number;
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly isPaused: boolean;
  readonly measureId?: string;
  readonly barGlow?: RectOverlay;
  readonly onsetKey?: string;
  readonly beatIndex?: number;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function coversTime(timeSec: number, startSec: number, durationSec: number): boolean {
  return timeSec >= startSec - 1e-6 && timeSec <= startSec + durationSec + 1e-6;
}

function resolveActiveEventId(
  frame: PlayheadFrame,
  rendered: RenderedScore,
  preferredStaffId?: string,
): string | undefined {
  const candidates = [
    preferredStaffId ? frame.activeEventIdsByStaff[preferredStaffId] : undefined,
    frame.activeEventId ?? undefined,
    Object.values(frame.activeEventIdsByStaff)[0],
  ];
  for (const id of candidates) {
    if (id && rendered.events.has(id)) return id;
  }
  return undefined;
}

function resolveActiveMeasureSpan(
  frame: PlayheadFrame,
  plan: PlaybackPlan | null,
): MeasureSpan | undefined {
  if (!plan) return undefined;
  return plan.measureSpans.find(
    (s) => s.measureId === frame.activeMeasureId && coversTime(frame.timeSec, s.startSec, s.durationSec),
  );
}

function resolvePassStartSec(
  frame: PlayheadFrame,
  plan: PlaybackPlan | null,
  measureSpan: MeasureSpan | undefined,
  activeEventId: string | undefined,
): number {
  if (measureSpan) return measureSpan.startSec;
  if (!plan) return 0;

  if (activeEventId) {
    const evSpan = plan.playheadSpans.find(
      (s) => s.eventId === activeEventId && coversTime(frame.timeSec, s.startSec, s.durationSec),
    );
    if (evSpan) return evSpan.startSec;
  }

  const measurePlayheadSpan = plan.playheadSpans.find(
    (s) => s.measureId === frame.activeMeasureId && coversTime(frame.timeSec, s.startSec, s.durationSec),
  );
  return measurePlayheadSpan ? measurePlayheadSpan.startSec : 0;
}

function computeBeatsInBar(measureSpan: MeasureSpan | undefined): number {
  if (!measureSpan || !(measureSpan.beatDurationSec > 0)) return 4;
  return Math.max(1, Math.round(measureSpan.durationSec / measureSpan.beatDurationSec));
}

function computeBarGlow(measureHit: MeasureHitBox, y1: number, y2: number): RectOverlay {
  return {
    x: measureHit.bbox.x,
    y: y1,
    width: measureHit.bbox.width,
    height: y2 - y1,
  };
}

/**
 * Selects the focused part's primary staff during Spotlight or Hard Solo playback in Rehearse mode.
 */
export function resolvePreferredPlayheadStaffId(snapshot: EditorSnapshot): string | undefined {
  if (snapshot.posture !== "rehearse" || !snapshot.score) return undefined;
  const { mode, focusedPartId } = snapshot.rehearsal.mixState;
  if ((mode !== "spotlight" && mode !== "hard-solo") || !focusedPartId) return undefined;
  const focusedPart = snapshot.score.parts.find((p) => p.partId === focusedPartId);
  return focusedPart?.staves[0]?.staffId;
}

/**
 * Pure Strategy for discrete beat-clicking playhead projection with active-bar glow and repeat-safe onset keys.
 */
export class PlayheadInterpolationStrategy {
  public static project(
    frame: PlayheadFrame | null,
    rendered: RenderedScore,
    plan: PlaybackPlan | null,
    isPaused = false,
    preferredStaffId?: string,
  ): PlayheadGeometry | null {
    if (!frame || !frame.activeMeasureId) return null;
    const measureHit = rendered.measures.get(frame.activeMeasureId);
    if (!measureHit) return null;

    const sys = rendered.systems.find(
      (s) => s.pageIndex === measureHit.pageIndex && s.systemIndex === measureHit.systemIndex,
    );
    const y1 = (sys ? sys.bbox.y : measureHit.staffTop) - 12;
    const y2 = (sys ? sys.bbox.y + sys.bbox.height : measureHit.staffBottom) + 12;
    const barGlow = computeBarGlow(measureHit, y1, y2);

    const activeEventId = resolveActiveEventId(frame, rendered, preferredStaffId);
    const activeHit = activeEventId ? rendered.events.get(activeEventId) : undefined;
    const measureSpan = resolveActiveMeasureSpan(frame, plan);
    const passKey = Math.round(resolvePassStartSec(frame, plan, measureSpan, activeHit?.eventId) * 1000);
    const beatsInBar = computeBeatsInBar(measureSpan);
    const beatIndex = Math.min(beatsInBar - 1, Math.max(0, Math.floor(clamp01(frame.progressInMeasure) * beatsInBar)));

    if (activeHit) {
      return {
        pageIndex: activeHit.pageIndex,
        x: activeHit.anchorX,
        y1,
        y2,
        isPaused,
        measureId: frame.activeMeasureId,
        barGlow,
        onsetKey: `${frame.activeMeasureId}@${passKey}:${activeHit.eventId}`,
        beatIndex,
      };
    }

    const x =
      measureHit.contentStartX +
      ((measureHit.contentEndX - measureHit.contentStartX) * beatIndex) / beatsInBar;
    return {
      pageIndex: measureHit.pageIndex,
      x,
      y1,
      y2,
      isPaused,
      measureId: frame.activeMeasureId,
      barGlow,
      onsetKey: `${frame.activeMeasureId}@${passKey}:beat:${beatIndex}`,
      beatIndex,
    };
  }
}
