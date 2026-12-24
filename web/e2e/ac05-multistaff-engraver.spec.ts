import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test("AC-5: Multistaff engraver mounts unified-viewBox SVG overlay with pointer-events: none", async ({ page }) => {
  const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");
  const overlay = page.locator("svg.jiwa-overlay").first();
  await expect(overlay).toBeAttached();
  await expect(overlay).toHaveCSS("pointer-events", "none");
  guard.assertZeroErrors();
});
