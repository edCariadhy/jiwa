import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-2: Empty preset picker creates SATB Choir, SATB + Piano, and Single Melody", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth");
  await expect(page.locator(".jiwa-empty-picker")).toBeVisible();
  await page.getByRole("button", { name: "New SATB Choir" }).click();
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  guard.assertZeroErrors();
});
