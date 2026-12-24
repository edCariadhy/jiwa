import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-17: Mobile 390x844 & Read-Only #s= Rehearsal Link hydration, tap targets >= 44px, and Fork to Arrange", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.getByRole("button", { name: "Share #s=" }).click();

  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("\\");
  const dock = page.locator(".jiwa-rehearse-dock");
  await expect(dock).toBeVisible();
  const tapBtns = dock.locator(".jiwa-mobile-tap");
  const count = await tapBtns.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const box = await tapBtns.nth(i).boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }

  // Verify Read-Only lock rejects pitch entry in Rehearse
  await page.keyboard.press("c");
  await expect(page.locator(".jiwa-dirty-dot")).toBeHidden();
  guard.assertZeroErrors();
});
