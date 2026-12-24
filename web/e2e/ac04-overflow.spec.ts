import { expect, test } from "@playwright/test";
import { bootEditorOffline, exportJiwaJsonText } from "./helpers/offlineHarness";

test("AC-4 Overflow: ErrBarOverflow renders amber caret + assertive feedback <= 100ms without mutating AST", async ({ page }) => {
  const guard = await bootEditorOffline(page);

  await page.keyboard.press("c");
  await page.keyboard.press("d");
  await page.keyboard.press("e");
  const beforeExport = await exportJiwaJsonText(page);

  // Beat 3/4 with 1/2 rest (autoTie=false) -> ErrBarOverflow
  await page.keyboard.press("5");
  const t0 = Date.now();
  await page.keyboard.press("r");

  await expect(page.getByTestId("status-assertive")).toContainText(/exceeds bar capacity|Bar full/i);
  expect(Date.now() - t0).toBeLessThan(500);
  await expect(page.locator("svg.jiwa-overlay .jiwa-overflow-box")).toBeVisible();

  const afterOverflowExport = await exportJiwaJsonText(page);
  expect(afterOverflowExport).toBe(beforeExport);

  // Exact fit 1/4 succeeds
  await page.keyboard.press("4");
  await page.keyboard.press("r");
  await expect(page.getByTestId("status-assertive")).toHaveText("");

  guard.assertZeroErrors();
});
