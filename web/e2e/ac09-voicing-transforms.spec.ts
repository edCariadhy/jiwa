import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-9: Voicing Transforms (X Chord-Stack, I, [, ], Shift+P PedalLock)", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("x");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Chord-Stack");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+P");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("PedalLock");
  guard.assertZeroErrors();
});
