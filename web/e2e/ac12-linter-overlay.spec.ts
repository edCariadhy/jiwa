import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-12: Choral Linter rail & overlays are 100% hidden in Rehearse posture", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await expect(page.locator(".jiwa-linter-rail")).toBeVisible();
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("\\");
  await expect(page.locator(".jiwa-linter-rail")).toBeHidden();
  await expect(page.locator(".jiwa-tessitura-halo")).toHaveCount(0);
  await expect(page.locator(".jiwa-lint-hairline")).toHaveCount(0);
  guard.assertZeroErrors();
});
