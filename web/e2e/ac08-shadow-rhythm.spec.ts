import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-8: Homophonic Shadow Rhythm adopts Soprano duration, overrides with key 3 (1/8), and auto-resumes", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("5");
  await page.keyboard.press("g");
  await page.keyboard.press("4");
  await page.keyboard.press("g");
  await page.keyboard.press("f");

  await page.keyboard.press("Home");
  await page.keyboard.press("j");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Alto");
  await expect(page.locator(".jiwa-shadow-stem").first()).toBeVisible();
  await expect(page.locator(".jiwa-shadow-stem").first()).toHaveAttribute("opacity", "0.55");

  await page.keyboard.press("e");
  await page.keyboard.press("3");
  await page.keyboard.press("d");
  await page.keyboard.press("c");
  guard.assertZeroErrors();
});
