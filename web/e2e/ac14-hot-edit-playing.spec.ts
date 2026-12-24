import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-14: Hot Edit-While-Playing keeps transport Playing with 0 WASM calls in rAF", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press(" ");
  const playBtn = page.locator('[data-control-group="transport"] button');
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await page.keyboard.press("c");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  const metrics = await page.evaluate(() => window.__jiwaMetrics);
  expect(metrics?.wasmCallsInRaf).toBe(0);
  expect(metrics?.lastHotEditCompileMs ?? 0).toBeLessThan(20);
  guard.assertZeroErrors();
});
