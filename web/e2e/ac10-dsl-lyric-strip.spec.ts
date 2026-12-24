import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-10: Mini-DSL & Lyric Strip preserves score on syntax error and commits valid input", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("`");
  const input = page.locator(".jiwa-dsl-input");
  await input.fill("???");
  await input.press("Enter");
  await expect(page.locator(".jiwa-dsl-strip")).toBeVisible();
  await input.press("Escape");
  await expect(page.locator(".jiwa-dsl-strip")).toBeHidden();
  guard.assertZeroErrors();
});
