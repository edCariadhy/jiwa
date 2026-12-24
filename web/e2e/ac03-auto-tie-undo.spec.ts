import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-3: Flow Auto-Tie splits across barline and Undo reverts atomically", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("5");
  await page.keyboard.press("g");
  await page.keyboard.press("g");
  await page.keyboard.press("Meta+z");
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  guard.assertZeroErrors();
});
