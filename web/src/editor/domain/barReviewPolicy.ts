import type { BarReviewItem, BarReviewMap, BarReviewSeverity, ScoreDTO } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "./actions";
import type { EditorEffect } from "./effects";
import { BaseSpec } from "./specifications";

export type BarReviewAction = Extract<
  EditorAction,
  | { type: "SetBarReviews" }
  | { type: "ClearBarReviews" }
  | { type: "SelectBarReviewMeasure" }
  | { type: "CloseBarReviewPopover" }
>;

export interface BarReviewTransition {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

const ALLOWED_DATA_IMAGE_PREFIXES: readonly string[] = [
  "data:image/png;",
  "data:image/png,",
  "data:image/jpeg;",
  "data:image/jpeg,",
  "data:image/webp;",
  "data:image/webp,",
  "data:image/gif;",
  "data:image/gif,",
  "data:image/svg+xml;",
  "data:image/svg+xml,",
];

const VALID_SEVERITIES = new Set<string>(["info", "warning", "error"]);

/** Strict offline-first allowlist for bar-review crop image URIs. */
export class IsSafeCropImageUrlSpec extends BaseSpec<string> {
  public isSatisfiedBy(rawUrl: string): boolean {
    if (typeof rawUrl !== "string") return false;
    const trimmed = rawUrl.trim();
    if (trimmed.length === 0) return false;
    const lower = trimmed.toLowerCase();
    if (lower.startsWith("blob:")) return trimmed.length > 5;
    return ALLOWED_DATA_IMAGE_PREFIXES.some((prefix) => lower.startsWith(prefix));
  }
}

const SAFE_CROP_URL_SPEC = new IsSafeCropImageUrlSpec();

function normalizeSeverity(raw: unknown): BarReviewSeverity {
  return typeof raw === "string" && VALID_SEVERITIES.has(raw) ? (raw as BarReviewSeverity) : "info";
}

/**
 * Pure domain policy sanitizing provider-agnostic bar-level review items and crop URIs.
 */
export class BarReviewPolicy {
  public static sanitizeCropImageUrl(rawUrl: string | undefined): string | undefined {
    if (typeof rawUrl !== "string") return undefined;
    const trimmed = rawUrl.trim();
    return SAFE_CROP_URL_SPEC.isSatisfiedBy(trimmed) ? trimmed : undefined;
  }

  public static sanitizeReviews(items: readonly BarReviewItem[], score: ScoreDTO | null): BarReviewMap {
    if (!score || items.length === 0) return Object.freeze({});
    const validMeasureIds = new Set(score.measureMap.map((m) => m.measureId));
    const buckets = new Map<string, BarReviewItem[]>();

    for (const item of items) {
      if (!validMeasureIds.has(item.measureId)) continue;
      const message = typeof item.message === "string" ? item.message.trim() : "";
      if (message.length === 0) continue;

      const safeCrop = BarReviewPolicy.sanitizeCropImageUrl(item.cropImageUrl);
      const sourceLabel = typeof item.sourceLabel === "string" ? item.sourceLabel.trim() : "";
      const clean: BarReviewItem = Object.freeze({
        measureId: item.measureId,
        severity: normalizeSeverity(item.severity),
        message,
        ...(safeCrop !== undefined ? { cropImageUrl: safeCrop } : {}),
        ...(sourceLabel.length > 0 ? { sourceLabel } : {}),
      });

      const list = buckets.get(item.measureId);
      if (list) list.push(clean);
      else buckets.set(item.measureId, [clean]);
    }

    const map: Record<string, readonly BarReviewItem[]> = {};
    for (const [measureId, list] of buckets.entries()) {
      map[measureId] = Object.freeze(list);
    }
    return Object.freeze(map);
  }

  public static applyAction(action: BarReviewAction, snap: EditorSnapshot): BarReviewTransition {
    switch (action.type) {
      case "SetBarReviews": {
        const barReviews = BarReviewPolicy.sanitizeReviews(action.items, snap.score);
        const keepActive =
          snap.activeBarReviewMeasureId !== null &&
          Object.prototype.hasOwnProperty.call(barReviews, snap.activeBarReviewMeasureId);
        return {
          state: {
            ...snap,
            barReviews,
            activeBarReviewMeasureId: keepActive ? snap.activeBarReviewMeasureId : null,
          },
          effects: [{ type: "RenderOverlay" }],
        };
      }
      case "ClearBarReviews":
        return {
          state: { ...snap, barReviews: Object.freeze({}), activeBarReviewMeasureId: null },
          effects: [{ type: "RenderOverlay" }],
        };
      case "SelectBarReviewMeasure": {
        if (snap.posture !== "arrange") return { state: snap, effects: [] };
        const entries = snap.barReviews[action.measureId];
        if (!entries || entries.length === 0) return { state: snap, effects: [] };
        const nextId = snap.activeBarReviewMeasureId === action.measureId ? null : action.measureId;
        return { state: { ...snap, activeBarReviewMeasureId: nextId }, effects: [] };
      }
      case "CloseBarReviewPopover":
        return snap.activeBarReviewMeasureId === null
          ? { state: snap, effects: [] }
          : { state: { ...snap, activeBarReviewMeasureId: null }, effects: [] };
    }
  }
}
