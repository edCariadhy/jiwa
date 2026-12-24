import type {
  EventHitBox,
  MeasureHitBox,
  Rect,
  RenderedScore,
  StaffHitBox,
} from "../../contracts";

function containsPoint(rect: Rect, x: number, y: number, pad = 0): boolean {
  return (
    x >= rect.x - pad &&
    x <= rect.x + rect.width + pad &&
    y >= rect.y - pad &&
    y <= rect.y + rect.height + pad
  );
}

function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

/**
 * Pure Value Object for 0-WASM, 0-DOM-reflow spatial hit-testing in SVG viewBox space.
 */
export class SpatialHitTestIndex {
  private readonly rendered: RenderedScore;

  private constructor(rendered: RenderedScore) {
    this.rendered = rendered;
  }

  public static fromRendered(rendered: RenderedScore): SpatialHitTestIndex {
    return new SpatialHitTestIndex(rendered);
  }

  public hitTestEvent(pageIndex: number, x: number, y: number): EventHitBox | null {
    let best: EventHitBox | null = null;
    let bestDist = Infinity;
    for (const hit of this.rendered.events.values()) {
      if (hit.pageIndex !== pageIndex) continue;
      if (!containsPoint(hit.bbox, x, y, 6)) continue;
      const dist = Math.hypot(x - hit.anchorX, y - hit.noteheadCenterY);
      if (dist < bestDist) {
        best = hit;
        bestDist = dist;
      }
    }
    return best;
  }

  public hitTestMeasureNumber(pageIndex: number, x: number, y: number): MeasureHitBox | null {
    for (const m of this.rendered.measures.values()) {
      if (m.pageIndex !== pageIndex || !m.mNumBBox) continue;
      if (containsPoint(m.mNumBBox, x, y, 6)) return m;
    }
    return null;
  }

  public hitTestStaff(pageIndex: number, x: number, y: number): StaffHitBox | null {
    for (const st of this.rendered.staves) {
      if (st.pageIndex !== pageIndex) continue;
      if (x >= st.leftX && x <= st.rightX && y >= st.staffTop - 8 && y <= st.staffBottom + 8) {
        return st;
      }
    }
    return null;
  }

  public selectEventsInRect(pageIndex: number, rect: Rect): readonly EventHitBox[] {
    const out: EventHitBox[] = [];
    for (const hit of this.rendered.events.values()) {
      if (hit.pageIndex !== pageIndex) continue;
      if (rectsIntersect(hit.bbox, rect)) {
        out.push(hit);
      }
    }
    return out;
  }
}
