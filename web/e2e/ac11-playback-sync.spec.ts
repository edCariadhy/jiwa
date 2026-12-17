import { expect, test } from "@playwright/test";
import { bootEditorOffline, exportJiwaJsonText } from "./helpers/offlineHarness";

test("AC-11 Playback & Sync: Space starts playback, read-only guard blocks edits, pause/resume without jump, stale-playhead cancel & 0 WASM calls in rAF", async ({ page }) => {
  const guard = await bootEditorOffline(page, "?audio=synth");

  for (const k of ["c", "d", "e", "f"]) {
    await page.keyboard.press(k);
  }
  const beforePlay = await exportJiwaJsonText(page);

  await page.keyboard.press("Shift+ ");
  await expect(page.getByTestId("mode-badge")).toHaveText("PLAYING");
  await page.waitForTimeout(350);

  // Mutating key during Playing must not mutate AST
  await page.keyboard.press("g");

  // Pause via Space and capture playhead X
  await page.keyboard.press(" ");
  await expect(page.getByTestId("mode-badge")).toHaveText("PAUSED");
  const playheadLine = page.locator("svg.jiwa-overlay g.jiwa-playhead line").first();
  const pausedX = Number(await playheadLine.getAttribute("x1"));
  expect(Number.isFinite(pausedX)).toBe(true);
  expect(pausedX).toBeGreaterThan(0);

  // Resume via Space: playhead must NOT jump back to initial note X
  await page.keyboard.press(" ");
  await expect(page.getByTestId("mode-badge")).toHaveText("PLAYING");
  const resumedX = Number(await playheadLine.getAttribute("x1"));
  expect(resumedX).toBeGreaterThanOrEqual(pausedX - 1);

  // Stale-playhead cancellation #1: Pause -> N enters NoteEntry and clears playhead
  await page.keyboard.press(" ");
  await expect(page.getByTestId("mode-badge")).toHaveText("PAUSED");
  await page.keyboard.press("n");
  await expect(page.getByTestId("mode-badge")).toHaveText("NOTE ENTRY");
  await expect(page.locator("svg.jiwa-overlay g.jiwa-playhead[display='inline']")).toHaveCount(0);

  // Stale-playhead cancellation #2: Play -> Pause -> ArrowRight enters Navigate and clears playhead
  await page.keyboard.press("Shift+ ");
  await page.waitForTimeout(150);
  await page.keyboard.press(" ");
  await expect(page.getByTestId("mode-badge")).toHaveText("PAUSED");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("mode-badge")).toHaveText("NAVIGATE");
  await expect(page.locator("svg.jiwa-overlay g.jiwa-playhead[display='inline']")).toHaveCount(0);

  const afterPlay = await exportJiwaJsonText(page);
  expect(afterPlay).toBe(beforePlay);

  const metrics = await page.evaluate(() => window.__jiwaMetrics);
  expect(metrics?.wasmCallsInRaf).toBe(0);
  expect(metrics?.wasmCallsInHover).toBe(0);

  guard.assertZeroErrors();
});
