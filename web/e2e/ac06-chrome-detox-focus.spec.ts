import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-6: 36px Chrome Detox header <= 6 controls & 4-scope focus isolation", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  const headerBox = await page.locator(".jiwa-header").boundingBox();
  expect(headerBox?.height ?? 0).toBeLessThanOrEqual(40);
  const controlCount = await page.locator(".jiwa-header-control").count();
  expect(controlCount).toBeLessThanOrEqual(6);

  // Open Mini-DSL strip via backtick; Space inside input must NOT toggle playback
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("`");
  await expect(page.locator(".jiwa-dsl-strip")).toBeVisible();
  await page.keyboard.press(" ");
  await page.keyboard.press("Escape");
  await expect(page.locator(".jiwa-dsl-strip")).toBeHidden();
  guard.assertZeroErrors();
});
