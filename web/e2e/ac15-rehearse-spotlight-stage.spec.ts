import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-15: Rehearse Spotlight sets data-spotlight-staff with 0 Verovio renders, Hard Solo, Missing-One, and 2D Stage drag", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("\\");
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();

  await page.keyboard.press("2");
  await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "2");
  const metrics = await page.evaluate(() => window.__jiwaMetrics);
  expect(metrics?.verovioRendersOnSpotlight).toBe(0);

  const dimmedOpacity = await page.locator('.jiwa-sheet g.staff[data-n="1"]').first().evaluate(
    (el) => getComputedStyle(el).opacity,
  );
  expect(Number(dimmedOpacity)).toBeCloseTo(0.28, 1);

  await page.keyboard.press("Shift+2");
  await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "2");

  await page.keyboard.press("m");
  await expect(page.locator(".jiwa-sheet")).not.toHaveAttribute("data-spotlight-staff", "2");

  const stageNode = page.locator(".jiwa-stage-node").first();
  const box = await stageNode.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + 25, box.y + 15);
    await page.mouse.up();
  }
  await expect(page.locator(".jiwa-dirty-dot")).toBeHidden();
  guard.assertZeroErrors();
});
