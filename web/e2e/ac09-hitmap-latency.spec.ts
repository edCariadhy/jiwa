import { expect, test } from "@playwright/test";
import { bootEditorOffline } from "./helpers/offlineHarness";

test("AC-9 HitMap & Latency: renders SVG notation, selects events on click, and keeps warm render < 50ms", async ({ page }) => {
  const guard = await bootEditorOffline(page);

  for (const k of ["c", "d", "e", "f", "g", "a", "b", "c"]) {
    await page.keyboard.press(k);
  }

  const notationGroups = page.locator(".jiwa-page svg g[id^='e_']");
  await expect(notationGroups).toHaveCount(10);
  const count = await notationGroups.count();
  expect(count).toBeGreaterThanOrEqual(8);

  const firstBox = await notationGroups.first().boundingBox();
  expect(firstBox).not.toBeNull();
  expect(firstBox!.width).toBeGreaterThan(0);
  expect(firstBox!.height).toBeGreaterThan(0);

  await page.mouse.click(firstBox!.x + firstBox!.width / 2, firstBox!.y + firstBox!.height / 2);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Select");
  await expect(page.locator("svg.jiwa-overlay .jiwa-selection-rect")).toBeVisible();

  const renderMs = await page.evaluate(() => window.__jiwaMetrics?.lastRenderDurationMs ?? 999);
  expect(renderMs).toBeLessThan(50);

  guard.assertZeroErrors();
});
