import type {
  PlaybackPlan,
  PlayheadFrame,
  RenderedScore,
} from "../../contracts";
import type { EditorSnapshot } from "./editorSession";
import type {
  CaretGeometry,
  GhostEndGeometry,
  HaloGeometry,
  OverflowBoxGeometry,
  PageOverlayModel,
  PlayheadGeometry,
  SelectionPillGeometry,
} from "./ports";

export type {
  CaretGeometry,
  GhostEndGeometry,
  HaloGeometry,
  OverflowBoxGeometry,
  PageOverlayModel,
  PlayheadGeometry,
  SelectionPillGeometry,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Pure Strategy computing system-wrap-safe linear anchorX interpolation for playback playhead.
 */
export class PlayheadInterpolationStrategy {
  public compute(
    frame: PlayheadFrame,
    renderedScore: RenderedScore,
    plan: PlaybackPlan | null,
    isPaused: boolean,
  ): PlayheadGeometry | null {
    if (!frame.activeEventId) return null;
    const activeHit = renderedScore.events.get(frame.activeEventId);
    if (!activeHit) return null;

    let endX = renderedScore.measures.get(activeHit.measureId)?.contentEndX ?? activeHit.anchorX;
    if (plan) {
      const idx = plan.events.findIndex((ev) => ev.eventId === frame.activeEventId);
      const nextEvent = idx >= 0 ? plan.events[idx + 1] : undefined;
      const nextHit = nextEvent ? renderedScore.events.get(nextEvent.eventId) : undefined;
      if (
        nextHit &&
        nextHit.pageIndex === activeHit.pageIndex &&
        nextHit.systemIndex === activeHit.systemIndex
      ) {
        endX = nextHit.anchorX;
      }
    }

    const progress = clamp01(frame.progressInEvent);
    const x = activeHit.anchorX + progress * Math.max(0, endX - activeHit.anchorX);

    return {
      pageIndex: activeHit.pageIndex,
      x,
      y1: activeHit.staffTop - 12,
      y2: activeHit.staffBottom + 12,
      isPaused,
      diamondSize: 10,
    };
  }
}

const defaultPlayheadStrategy = new PlayheadInterpolationStrategy();

/**
 * Pure geometry projection engine mapping EditorSnapshot + RenderedScore -> PageOverlayModel[].
 */
export class OverlayProjector {
  public static project(
    snapshot: EditorSnapshot,
    renderedScore: RenderedScore,
    plan: PlaybackPlan | null = null,
  ): readonly PageOverlayModel[] {
    const caretTarget =
      snapshot.mode === "NoteEntry" && snapshot.score && !snapshot.cursor.isGhostEnd()
        ? snapshot.cursor.resolveEventAt(snapshot.score)
        : null;
    const caretHit = caretTarget ? renderedScore.events.get(caretTarget.event.eventId) : undefined;

    const haloHit =
      snapshot.mode === "NoteEntry" && snapshot.lastEnteredEventId
        ? renderedScore.events.get(snapshot.lastEnteredEventId)
        : undefined;

    const lastMeasureId = snapshot.score?.measureMap.at(-1)?.measureId;
    const ghostMeasureHit =
      snapshot.mode === "NoteEntry" && snapshot.cursor.isGhostEnd() && lastMeasureId
        ? renderedScore.measures.get(lastMeasureId)
        : undefined;

    const selectedHit =
      snapshot.mode === "Navigate" && snapshot.selectedEventId
        ? renderedScore.events.get(snapshot.selectedEventId)
        : undefined;

    const isOverflow = snapshot.overflowFeedback !== null;
    const caretMeasureHit = caretHit
      ? renderedScore.measures.get(caretHit.measureId)
      : undefined;

    const playhead =
      (snapshot.mode === "Playing" || snapshot.mode === "Paused") &&
      snapshot.activePlayheadFrame
        ? OverlayProjector.projectPlayheadFastPath(
            snapshot.activePlayheadFrame,
            renderedScore,
            plan,
            snapshot.mode === "Paused",
          )
        : null;

    return renderedScore.pages.map((page) => {
      const caret: CaretGeometry | null =
        caretHit && caretHit.pageIndex === page.pageIndex
          ? {
              x: caretHit.anchorX,
              y1: caretHit.staffTop - 10,
              y2: caretHit.staffBottom + 10,
              serifHalfWidth: 3,
              isOverflow,
            }
          : null;

      const lastEnteredHalo: HaloGeometry | null =
        haloHit && haloHit.pageIndex === page.pageIndex
          ? {
              cx: haloHit.anchorX,
              cy: haloHit.bbox.y + haloHit.bbox.height / 2,
              radius: 11,
            }
          : null;

      const ghostEnd: GhostEndGeometry | null =
        ghostMeasureHit && ghostMeasureHit.pageIndex === page.pageIndex
          ? {
              rect: {
                x: ghostMeasureHit.contentEndX + 10,
                y: (ghostMeasureHit.staffTop + ghostMeasureHit.staffBottom) / 2 - 16,
                width: 30,
                height: 32,
              },
              glyphX: ghostMeasureHit.contentEndX + 25,
              glyphY: (ghostMeasureHit.staffTop + ghostMeasureHit.staffBottom) / 2,
            }
          : null;

      const overflowBox: OverflowBoxGeometry | null =
        isOverflow &&
        caretHit &&
        caretMeasureHit &&
        caretHit.pageIndex === page.pageIndex
          ? {
              rect: {
                x: caretHit.anchorX,
                y: caretHit.staffTop - 6,
                width: Math.max(24, caretMeasureHit.contentEndX + 24 - caretHit.anchorX),
                height: caretHit.staffBottom - caretHit.staffTop + 12,
              },
            }
          : null;

      const selectionPill: SelectionPillGeometry | null =
        selectedHit && selectedHit.pageIndex === page.pageIndex
          ? {
              rect: {
                x: selectedHit.bbox.x - 6,
                y: selectedHit.bbox.y - 6,
                width: selectedHit.bbox.width + 12,
                height: selectedHit.bbox.height + 12,
              },
              rx: 6,
            }
          : null;

      return {
        pageIndex: page.pageIndex,
        viewBox: page.viewBox,
        caret,
        lastEnteredHalo,
        ghostEnd,
        overflowBox,
        selectionPill,
        playhead: playhead && playhead.pageIndex === page.pageIndex ? playhead : null,
      };
    });
  }

  public static projectPlayheadFastPath(
    frame: PlayheadFrame,
    renderedScore: RenderedScore,
    plan: PlaybackPlan | null,
    isPaused: boolean,
  ): PlayheadGeometry | null {
    return defaultPlayheadStrategy.compute(frame, renderedScore, plan, isPaused);
  }
}
