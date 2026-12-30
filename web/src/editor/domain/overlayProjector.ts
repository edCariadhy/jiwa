import type {
  LintCode,
  MeasureHitBox,
  PlaybackPlan,
  RenderedScore,
} from "../../contracts";
import { Rational } from "../../contracts";
import type { EditorSnapshot } from "./actions";
import {
  EMPTY_GHOST_DIFF_PAGE_OVERLAY,
  GhostDiffPolicy,
  type GhostDiffPageOverlay,
} from "./ghostDiffPolicy";
import {
  PlayheadInterpolationStrategy,
  resolvePreferredPlayheadStaffId,
  type PlayheadGeometry,
  type RectOverlay,
} from "./playheadProjector";
import { ShadowRhythmPolicy } from "./shadowRhythm";
import { IsArrangeOnlyOverlayVisibleSpec } from "./specifications";

export {
  PlayheadInterpolationStrategy,
  resolvePreferredPlayheadStaffId,
  type PlayheadGeometry,
  type RectOverlay,
};

export interface CaretGeometry {
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly isChordStack: boolean;
}

export interface ShadowRhythmOverlay {
  readonly x: number;
  readonly yTop: number;
  readonly yBottom: number;
  readonly opacity: 0.55 | 0.30;
}

export interface TessituraHalo {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
  readonly code: LintCode;
  readonly message: string;
}

export interface VoiceLeadingHairline {
  readonly id: string;
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly label: string;
  readonly code: LintCode;
}

export interface LoopBracketOverlay {
  readonly x1: number;
  readonly x2: number;
  readonly y: number;
  readonly startBar: number;
  readonly endBar: number;
}

export interface PageOverlayModel {
  readonly pageIndex: number;
  readonly viewBox: string;
  readonly caret: CaretGeometry | null;
  readonly ghostSlot: RectOverlay | null;
  readonly overflowBox: RectOverlay | null;
  readonly selectionRects: readonly RectOverlay[];
  readonly shadowStems: readonly ShadowRhythmOverlay[];
  readonly tessituraHalos: readonly TessituraHalo[];
  readonly voiceLeadingHairlines: readonly VoiceLeadingHairline[];
  readonly loopBrackets: readonly LoopBracketOverlay[];
  readonly playhead: PlayheadGeometry | null;
  readonly ghostDiff?: GhostDiffPageOverlay;
}

const arrangeVisibleSpec = new IsArrangeOnlyOverlayVisibleSpec();

/**
 * Pure projection of EditorSnapshot + RenderedScore into per-page SVG overlay models.
 */
export class OverlayProjector {
  public static project(
    snapshot: EditorSnapshot,
    rendered: RenderedScore,
    plan: PlaybackPlan | null,
  ): readonly PageOverlayModel[] {
    const arrangeVisible = arrangeVisibleSpec.isSatisfiedBy(snapshot.posture);
    const preferredStaffId = resolvePreferredPlayheadStaffId(snapshot);
    const playhead = PlayheadInterpolationStrategy.project(
      snapshot.activePlayheadFrame,
      rendered,
      plan,
      snapshot.transport === "Paused",
      preferredStaffId,
    );
    const selectedIds = new Set(
      snapshot.score && snapshot.selection ? snapshot.selection.resolveEventIds(snapshot.score) : [],
    );

    return rendered.pages.map((page) => {
      const pageIdx = page.pageIndex;
      const pagePlayhead = playhead && playhead.pageIndex === pageIdx ? playhead : null;
      const loopBrackets = OverlayProjector.projectLoop(snapshot, rendered, pageIdx);

      if (!arrangeVisible || !snapshot.score) {
        return {
          pageIndex: pageIdx,
          viewBox: page.viewBox,
          caret: null,
          ghostSlot: null,
          overflowBox: null,
          selectionRects: [],
          shadowStems: [],
          tessituraHalos: [],
          voiceLeadingHairlines: [],
          loopBrackets,
          playhead: pagePlayhead,
          ghostDiff: EMPTY_GHOST_DIFF_PAGE_OVERLAY,
        };
      }

      const caret = OverlayProjector.projectCaret(snapshot, rendered, pageIdx);
      const ghostSlot = OverlayProjector.projectGhostSlot(snapshot, rendered, pageIdx);
      const overflowBox =
        snapshot.overflowActive && caret
          ? { x: caret.x - 10, y: caret.y1, width: 28, height: caret.y2 - caret.y1 }
          : null;
      const selectionRects = OverlayProjector.projectSelection(selectedIds, rendered, pageIdx);
      const shadowStems = OverlayProjector.projectShadowRhythm(snapshot, rendered, pageIdx);
      const { halos, hairlines } = OverlayProjector.projectLinter(snapshot, rendered, selectedIds, pageIdx);
      const ghostDiff = snapshot.ghostDiff
        ? GhostDiffPolicy.projectToPage(snapshot.ghostDiff, snapshot.score, snapshot.ghostDiff.proposedScore, rendered, pageIdx)
        : EMPTY_GHOST_DIFF_PAGE_OVERLAY;

      return {
        pageIndex: pageIdx,
        viewBox: page.viewBox,
        caret,
        ghostSlot,
        overflowBox,
        selectionRects,
        shadowStems,
        tessituraHalos: halos,
        voiceLeadingHairlines: hairlines,
        loopBrackets,
        playhead: pagePlayhead,
        ghostDiff,
      };
    });
  }

  private static projectCaret(
    snapshot: EditorSnapshot,
    rendered: RenderedScore,
    pageIndex: number,
  ): CaretGeometry | null {
    if (!snapshot.score || (snapshot.substate !== "NoteEntry" && snapshot.substate !== "ChordStack")) {
      return null;
    }
    const loc = snapshot.cursor.resolveEventAt(snapshot.score);
    const hit = loc ? rendered.events.get(loc.event.eventId) : undefined;
    if (!hit || hit.pageIndex !== pageIndex) return null;
    return {
      x: hit.anchorX - 4,
      y1: hit.staffTop - 8,
      y2: hit.staffBottom + 8,
      isChordStack: snapshot.substate === "ChordStack",
    };
  }

  private static projectGhostSlot(
    snapshot: EditorSnapshot,
    rendered: RenderedScore,
    pageIndex: number,
  ): RectOverlay | null {
    if (!snapshot.score || !snapshot.cursor.isGhostEnd()) return null;
    const lastMeta = snapshot.score.measureMap[snapshot.score.measureMap.length - 1];
    const mHit = lastMeta ? rendered.measures.get(lastMeta.measureId) : undefined;
    if (!mHit || mHit.pageIndex !== pageIndex) return null;
    return {
      x: mHit.contentEndX + 8,
      y: mHit.staffTop,
      width: 24,
      height: Math.max(24, mHit.staffBottom - mHit.staffTop),
    };
  }

  private static projectSelection(
    selectedIds: ReadonlySet<string>,
    rendered: RenderedScore,
    pageIndex: number,
  ): readonly RectOverlay[] {
    const rects: RectOverlay[] = [];
    for (const id of selectedIds) {
      const hit = rendered.events.get(id);
      if (hit && hit.pageIndex === pageIndex) {
        rects.push({
          x: hit.bbox.x - 4,
          y: hit.bbox.y - 4,
          width: hit.bbox.width + 8,
          height: hit.bbox.height + 8,
        });
      }
    }
    return rects;
  }

  private static projectShadowRhythm(
    snapshot: EditorSnapshot,
    rendered: RenderedScore,
    pageIndex: number,
  ): readonly ShadowRhythmOverlay[] {
    if (!snapshot.score || snapshot.substate !== "NoteEntry") return [];
    const stems = ShadowRhythmPolicy.projectBarStems(
      snapshot.score,
      snapshot.cursor,
      snapshot.shadowManualOverrideOffset,
    );
    if (stems.length === 0) return [];

    const targetStaffHit = rendered.staves.find(
      (s) => s.staffId === snapshot.cursor.staffId && s.pageIndex === pageIndex,
    );
    if (!targetStaffHit) return [];

    const sopPart = snapshot.score.parts.find((p) => p.role === "soprano");
    const sopStaffId = sopPart?.staves[0]?.staffId;
    if (!sopStaffId) return [];

    const out: ShadowRhythmOverlay[] = [];
    const sopMeasures = sopPart?.staves[0]?.measures ?? [];
    const sopMeasure = sopMeasures.find((m) => m.measureId === snapshot.cursor.measureId);
    const sopEvents = sopMeasure?.voices[0]?.events ?? [];

    let offset = Rational.ZERO;
    for (const ev of sopEvents) {
      if (ev.kind !== "rest" && ev.grace !== undefined) continue;
      const stem = stems.find((s) => s.offset.equals(offset));
      if (stem) {
        const sopHit = rendered.events.get(ev.eventId);
        if (sopHit && sopHit.pageIndex === pageIndex) {
          out.push({
            x: sopHit.anchorX,
            yTop: targetStaffHit.staffTop + 4,
            yBottom: targetStaffHit.staffBottom - 4,
            opacity: stem.opacity,
          });
        }
      }
      offset = offset.add(Rational.fromFraction(ev.duration));
    }
    return out;
  }

  private static projectLinter(
    snapshot: EditorSnapshot,
    rendered: RenderedScore,
    selectedIds: ReadonlySet<string>,
    pageIndex: number,
  ): { readonly halos: readonly TessituraHalo[]; readonly hairlines: readonly VoiceLeadingHairline[] } {
    const halos: TessituraHalo[] = [];
    const hairlines: VoiceLeadingHairline[] = [];

    for (const diag of snapshot.diagnostics) {
      if (
        diag.code === "TESSITURA_HIGH" ||
        diag.code === "TESSITURA_LOW" ||
        diag.code === "TESSITURA_STRAIN"
      ) {
        const hit = diag.eventIds[0] ? rendered.events.get(diag.eventIds[0]) : undefined;
        if (hit && hit.pageIndex === pageIndex) {
          halos.push({
            id: diag.id,
            cx: hit.anchorX,
            cy: hit.noteheadCenterY,
            r: 12,
            code: diag.code,
            message: diag.message,
          });
        }
        continue;
      }

      const isActive = diag.eventIds.some(
        (id) => id === snapshot.hoveredEventId || selectedIds.has(id),
      );
      if (!isActive) continue;

      const points: { x: number; y: number }[] = [];
      for (const id of diag.eventIds) {
        const hit = rendered.events.get(id);
        if (hit && hit.pageIndex === pageIndex) {
          points.push({ x: hit.anchorX, y: hit.noteheadCenterY });
        }
      }
      if (points.length >= 2) {
        hairlines.push({
          id: diag.id,
          points,
          label: diag.code === "PARALLEL_FIFTH" ? "∥5" : diag.code === "PARALLEL_OCTAVE" ? "∥8" : "CROSS",
          code: diag.code,
        });
      }
    }

    return { halos, hairlines };
  }

  private static projectLoop(
    snapshot: EditorSnapshot,
    rendered: RenderedScore,
    pageIndex: number,
  ): readonly LoopBracketOverlay[] {
    const loop = snapshot.rehearsal.loopBracket;
    if (!loop || !snapshot.score) return [];
    const bySystem = new Map<number, MeasureHitBox[]>();
    for (let idx = loop.startMeasureIndex; idx <= loop.endMeasureIndex; idx++) {
      const meta = snapshot.score.measureMap[idx];
      const hit = meta ? rendered.measures.get(meta.measureId) : undefined;
      if (!hit || hit.pageIndex !== pageIndex) continue;
      const arr = bySystem.get(hit.systemIndex) ?? [];
      arr.push(hit);
      bySystem.set(hit.systemIndex, arr);
    }
    const out: LoopBracketOverlay[] = [];
    for (const hits of bySystem.values()) {
      const first = hits[0];
      const last = hits[hits.length - 1];
      if (!first || !last) continue;
      out.push({
        x1: first.bbox.x,
        x2: last.contentEndX,
        y: first.mNumBBox ? first.mNumBBox.y : first.staffTop - 18,
        startBar: loop.startMeasureIndex + 1,
        endBar: loop.endMeasureIndex + 1,
      });
    }
    return out;
  }
}
