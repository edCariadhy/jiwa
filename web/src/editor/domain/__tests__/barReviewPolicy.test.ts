import { describe, expect, it } from "vitest";
import type { BarReviewItem, HistoryMeta, ScoreDTO } from "../../../contracts";
import { BarReviewPolicy, IsSafeCropImageUrlSpec } from "../barReviewPolicy";
import { EditorSessionFactory } from "../editorSession";

const CLEAN_HIST: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };

function makeScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 10,
    metadata: { title: "Review Fixture", composer: "" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m2", index: 1, timeSignature: { beats: 4, beatType: 4 } },
      { measureId: "m3", index: 2, timeSignature: { beats: 4, beatType: 4 } },
    ],
    parts: [],
    spans: [],
  };
}

describe("BarReviewPolicy (FIX-AC10-01..04)", () => {
  it("enforces all 10 cropImageUrl allowlist/denylist cases (FIX-AC10-02)", () => {
    const spec = new IsSafeCropImageUrlSpec();
    const allowed = [
      "data:image/png;base64,iVBORw0KGgo=",
      "data:image/jpeg;base64,/9j/4AAQ=",
      "data:image/webp;base64,UklGR=",
      "data:image/gif;base64,R0lGODlh",
      "data:image/svg+xml;utf8,<svg/>",
      "blob:http://localhost:5173/abc-123",
    ];
    for (const url of allowed) {
      expect(spec.isSatisfiedBy(url), url).toBe(true);
      expect(BarReviewPolicy.sanitizeCropImageUrl(url), url).toBe(url);
    }

    const denied = [
      "https://example.invalid/crop.png",
      "http://example.invalid/crop.png",
      "javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "data:image/png",
      "blob:",
      "",
    ];
    for (const url of denied) {
      expect(spec.isSatisfiedBy(url), url).toBe(false);
      expect(BarReviewPolicy.sanitizeCropImageUrl(url), url).toBeUndefined();
    }
  });

  it("drops unknown measureIds and empty messages while preserving raw XSS text for textContent rendering (FIX-AC10-03..04)", () => {
    const items: BarReviewItem[] = [
      {
        measureId: "m1",
        severity: "warning",
        message: '<img src=x onerror="window.__xss=1"> Check bar 1',
        sourceLabel: "<b>OMR</b>",
        cropImageUrl: "data:image/png;base64,iVBORw0KGgo=",
      },
      {
        measureId: "m2",
        severity: "error",
        message: "Bad external crop",
        cropImageUrl: "https://example.invalid/crop.png",
      },
      {
        measureId: "m-does-not-exist",
        severity: "info",
        message: "Should be ignored",
      },
      {
        measureId: "m3",
        severity: "info",
        message: "   ",
      },
    ];

    const map = BarReviewPolicy.sanitizeReviews(items, makeScore());
    expect(Object.keys(map)).toEqual(["m1", "m2"]);
    expect(map.m1?.[0]?.message).toBe('<img src=x onerror="window.__xss=1"> Check bar 1');
    expect(map.m1?.[0]?.sourceLabel).toBe("<b>OMR</b>");
    expect(map.m1?.[0]?.cropImageUrl).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(map.m2?.[0]?.cropImageUrl).toBeUndefined();
  });

  it("handles SetBarReviews, Arrange-only SelectBarReviewMeasure, CloseBarReviewPopover, and ClearBarReviews", () => {
    const session = EditorSessionFactory.createBooting();
    session.applyAction({ type: "BootSucceeded", score: makeScore(), history: CLEAN_HIST, diagnostics: [] });

    const setRes = BarReviewPolicy.applyAction(
      { type: "SetBarReviews", items: [{ measureId: "m1", severity: "info", message: "Verify tie" }] },
      session.snapshot(),
    );
    expect(Object.keys(setRes.state.barReviews)).toEqual(["m1"]);

    const opened = BarReviewPolicy.applyAction({ type: "SelectBarReviewMeasure", measureId: "m1" }, setRes.state);
    expect(opened.state.activeBarReviewMeasureId).toBe("m1");

    const blockedRehearse = BarReviewPolicy.applyAction(
      { type: "SelectBarReviewMeasure", measureId: "m1" },
      { ...setRes.state, posture: "rehearse" },
    );
    expect(blockedRehearse.state.activeBarReviewMeasureId).toBeNull();

    const closed = BarReviewPolicy.applyAction({ type: "CloseBarReviewPopover" }, opened.state);
    expect(closed.state.activeBarReviewMeasureId).toBeNull();

    const cleared = BarReviewPolicy.applyAction({ type: "ClearBarReviews" }, opened.state);
    expect(Object.keys(cleared.state.barReviews)).toEqual([]);
    expect(cleared.state.activeBarReviewMeasureId).toBeNull();
  });
});
