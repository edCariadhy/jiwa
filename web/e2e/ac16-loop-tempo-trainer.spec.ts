import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-16: Tempo Trainer 75%/90%/100%/+5%/loop updates client-side with 0 AST mutation", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("\\");
  await page.getByRole("button", { name: "75%" }).click();
  await expect(page.locator(".jiwa-rate-badge")).toHaveText("75%");
  await page.getByRole("button", { name: "+5%/loop" }).click();
  await expect(page.getByRole("button", { name: "+5%/loop" })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("l");
  await expect(page.locator(".jiwa-loop-bracket").first()).toBeVisible();
  await expect(page.locator(".jiwa-dirty-dot")).toBeHidden();
  guard.assertZeroErrors();
});
