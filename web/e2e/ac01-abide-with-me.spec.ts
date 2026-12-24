import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-1: renders Abide With Me SATB score offline with 0 console/network errors", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  await expect(page.locator(".jiwa-page")).toHaveCount(1);
  guard.assertZeroErrors();
});
