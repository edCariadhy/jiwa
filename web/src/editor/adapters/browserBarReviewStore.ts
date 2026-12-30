import type { BarReviewItem, BarReviewMap, BarReviewSeverity } from "../../contracts";
import { BarReviewPolicy } from "../domain/barReviewPolicy";
import type { BarReviewOverlayPort } from "../domain/ports";

export interface FrozenBarReviewExtension {
  readonly setReviews: (items: readonly BarReviewItem[]) => BarReviewMap;
  readonly clear: () => void;
  readonly getReviews: () => BarReviewMap;
}

const VALID_SEVERITIES = new Set<string>(["info", "warning", "error"]);

function normalizeSeverity(raw: unknown): BarReviewSeverity {
  return typeof raw === "string" && VALID_SEVERITIES.has(raw) ? (raw as BarReviewSeverity) : "info";
}

function sanitizeForStore(items: readonly BarReviewItem[]): BarReviewMap {
  if (!Array.isArray(items) || items.length === 0) return Object.freeze({});
  const buckets = new Map<string, BarReviewItem[]>();

  for (const item of items) {
    if (!item || typeof item.measureId !== "string") continue;
    const measureId = item.measureId.trim();
    const message = typeof item.message === "string" ? item.message.trim() : "";
    if (measureId.length === 0 || message.length === 0) continue;

    const safeCrop = BarReviewPolicy.sanitizeCropImageUrl(item.cropImageUrl);
    const sourceLabel = typeof item.sourceLabel === "string" ? item.sourceLabel.trim() : "";
    const clean: BarReviewItem = Object.freeze({
      measureId,
      severity: normalizeSeverity(item.severity),
      message,
      ...(safeCrop !== undefined ? { cropImageUrl: safeCrop } : {}),
      ...(sourceLabel.length > 0 ? { sourceLabel } : {}),
    });

    const list = buckets.get(measureId);
    if (list) list.push(clean);
    else buckets.set(measureId, [clean]);
  }

  const map: Record<string, readonly BarReviewItem[]> = {};
  for (const [measureId, list] of buckets.entries()) {
    map[measureId] = Object.freeze(list);
  }
  return Object.freeze(map);
}

/**
 * Provider-agnostic read-only bar-review store implementing BarReviewOverlayPort (4 methods).
 * Sanitizes crop URLs and severity fields via BarReviewPolicy; EditorSession filters measureIds
 * against the active ScoreDTO on projection.
 */
export class BrowserBarReviewStore implements BarReviewOverlayPort {
  private reviews: BarReviewMap = Object.freeze({});
  private readonly listeners = new Set<(reviews: BarReviewMap) => void>();

  public getReviews(): BarReviewMap {
    return this.reviews;
  }

  public setReviews(items: readonly BarReviewItem[]): BarReviewMap {
    this.reviews = sanitizeForStore(items);
    this.notify();
    return this.reviews;
  }

  public clear(): void {
    this.reviews = Object.freeze({});
    this.notify();
  }

  public subscribe(listener: (reviews: BarReviewMap) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public createFrozenExtensionSurface(): FrozenBarReviewExtension {
    return Object.freeze({
      setReviews: (items: readonly BarReviewItem[]) => this.setReviews(items),
      clear: () => this.clear(),
      getReviews: () => this.getReviews(),
    });
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener(this.reviews);
    }
  }
}
