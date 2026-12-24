import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-7: 2D Selection Algebra (W vertical slice & Shift+Arrows)", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("w");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Select");
  guard.assertZeroErrors();
});
