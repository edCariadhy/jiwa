import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-1: renders Abide With Me SATB score offline with 0 console/network errors", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth");
  await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  await expect(page.locator(".jiwa-page")).toHaveCount(1);
  await expect(page.locator(".jiwa-token-bar")).toContainText("Abide With Me");
  await expect(page.locator(".jiwa-token-bar")).toContainText("96");
  const noteCount = await page.locator(".jiwa-page svg g.note").count();
  expect(noteCount).toBeGreaterThanOrEqual(80);
  guard.assertZeroErrors();
});
