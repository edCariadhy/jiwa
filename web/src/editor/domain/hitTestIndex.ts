import type { RenderedScore } from "../../contracts";

const HIT_PAD_PX = 4;

/**
 * Pure spatial hit-test Value Object resolving SVG viewBox coordinates to exact eventId.
 */
export class SpatialHitTestIndex {
  public hitTest(
    pageIndex: number,
    viewBoxX: number,
    viewBoxY: number,
    renderedScore: RenderedScore,
  ): string | null {
    let bestId: string | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const hit of renderedScore.events.values()) {
      if (hit.pageIndex !== pageIndex) continue;
      const minX = hit.bbox.x - HIT_PAD_PX;
      const maxX = hit.bbox.x + hit.bbox.width + HIT_PAD_PX;
      const minY = hit.bbox.y - HIT_PAD_PX;
      const maxY = hit.bbox.y + hit.bbox.height + HIT_PAD_PX;

      if (viewBoxX < minX || viewBoxX > maxX || viewBoxY < minY || viewBoxY > maxY) {
        continue;
      }

      const centerY = hit.bbox.y + hit.bbox.height / 2;
      const dx = viewBoxX - hit.anchorX;
      const dy = viewBoxY - centerY;
      const distSq = dx * dx + dy * dy;

      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestId = hit.eventId;
      }
    }

    return bestId;
  }
}
