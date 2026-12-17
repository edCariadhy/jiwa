import { expect, test } from "@playwright/test";
import { bootEditorOffline, exportJiwaJsonText } from "./helpers/offlineHarness";

test("AC-8 Undo/Redo: mixed edits + ghost append undo/redo yields byte-identical .jiwa.json and clean dirty state", async ({ page }) => {
  const guard = await bootEditorOffline(page);

  await expect(page.getByTestId("persistence-badge")).toHaveText("NewClean");

  // Fill 4 bars + 1 ghost append = 17 notes
  const keys = ["c", "d", "e", "f", "g", "a", "b", "c", "d", "e", "f", "g", "a", "b", "c", "d", "e"];
  for (const k of keys) {
    await page.keyboard.press(k);
  }
  await page.keyboard.press("=");
  await expect(page.getByTestId("persistence-badge")).toHaveText("Dirty");

  const finalExport = await exportJiwaJsonText(page);
  await expect(page.getByTestId("persistence-badge")).toHaveText("Saved");

  const mod = process.platform === "darwin" ? "Meta" : "Control";
  for (let i = 0; i < 18; i++) {
    await page.keyboard.press(`${mod}+z`);
  }
  await expect(page.getByTestId("persistence-badge")).toHaveText("Dirty");

  for (let i = 0; i < 18; i++) {
    await page.keyboard.press(`${mod}+Shift+z`);
  }
  await expect(page.getByTestId("persistence-badge")).toHaveText("Saved");

  const redoneExport = await exportJiwaJsonText(page);
  expect(redoneExport).toBe(finalExport);

  guard.assertZeroErrors();
});
