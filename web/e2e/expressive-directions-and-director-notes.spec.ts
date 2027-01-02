import { expect, test } from "@playwright/test";
import type { ScoreDTO } from "../src/contracts";
import { attachOfflineGuard, exportJiwaJsonText } from "./helpers/offlineHarness";

const MOD_KEY = process.platform === "darwin" ? "Meta" : "Control";

async function openOdeToJoyDemo(page: import("@playwright/test").Page): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?audio=synth");
  const openBtn = page.getByTestId("hero-open-score-btn");
  await openBtn.waitFor({ state: "visible", timeout: 15_000 });
  await openBtn.click();
  await expect(page.locator(".jiwa-page svg g.note").first()).toBeVisible({ timeout: 20_000 });
  const noteCount = await page.locator(".jiwa-page svg g.note").count();
  expect(noteCount).toBeGreaterThanOrEqual(60);
  await page.getByTestId("dock-tab-notation").click();
}

async function moveCursorToBar2(page: import("@playwright/test").Page): Promise<void> {
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press(`${MOD_KEY}+ArrowRight`);
}

test.describe("Expressive Directions & Director Notes UI (Checks 9 & 10)", () => {
  test("Check 9: SetDynamic sfz/mf/clear, pizz./arco, inline direction popover with focus isolation, SVG bboxes, Undo/Redo, and .jiwa.json spans", async ({ page }) => {
    const guard = await attachOfflineGuard(page);
    const httpErrors: string[] = [];
    page.on("response", (res) => {
      if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
    });

    await openOdeToJoyDemo(page);

    const dynamLoc = page.locator(".jiwa-page svg g.dynam");
    const initialDynams = await dynamLoc.count();
    expect(initialDynams).toBe(16);

    // Replace mf -> sfz (count invariant 16, positive bbox)
    await page.locator('[data-tool-id="dyn-sfz"]').click();
    await expect(dynamLoc).toHaveCount(16);
    const sfzBox = await dynamLoc.first().boundingBox();
    expect(sfzBox && sfzBox.width > 0 && sfzBox.height > 0).toBe(true);

    // Replace sfz -> mf (count invariant 16)
    await page.locator('[data-tool-id="dyn-mf"]').click();
    await expect(dynamLoc).toHaveCount(16);

    // Clear dynamic (count drops to 15)
    await page.locator('[data-tool-id="dyn-clear"]').click();
    await expect(dynamLoc).toHaveCount(15);

    // Undo / Redo restores dynamic cleanly
    await page.keyboard.press(`${MOD_KEY}+z`);
    await expect(dynamLoc).toHaveCount(16);
    await page.keyboard.press(`${MOD_KEY}+Shift+z`);
    await expect(dynamLoc).toHaveCount(15);

    // Quick techniques: pizz. then advance and arco
    await page.locator('[data-tool-id="tech-pizz"]').click();
    await expect(page.locator(".jiwa-page svg g.dir", { hasText: "pizz." }).first()).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await page.locator('[data-tool-id="tech-arco"]').click();
    await expect(page.locator(".jiwa-page svg g.dir", { hasText: "arco" }).first()).toBeVisible();

    // Open inline direction popover on next beat, verify focus isolation (a-e + Space)
    await page.keyboard.press("ArrowRight");
    const noteCountBefore = await page.locator(".jiwa-page svg g.note").count();
    await page.locator('[data-tool-id="add-direction"]').click();
    const popover = page.getByTestId("direction-editor-popover");
    await expect(popover).toBeVisible();
    const textInput = page.getByTestId("direction-text-input");
    await expect(textInput).toBeFocused();

    await page.getByTestId("direction-category-select").selectOption("expression");
    await textInput.click();
    await page.keyboard.type("dolce cantabile");
    expect(await page.locator(".jiwa-page svg g.note").count()).toBe(noteCountBefore);
    await expect(page.locator('[data-testid="active-bar-glow"][visibility="visible"]')).toHaveCount(0);

    await page.keyboard.press("Enter");
    await expect(popover).toHaveCount(0);

    const dolceEl = page.locator(".jiwa-page svg g.dir", { hasText: "dolce cantabile" }).first();
    await expect(dolceEl).toBeVisible();
    const dolceBox = await dolceEl.boundingBox();
    expect(dolceBox && dolceBox.width > 0 && dolceBox.height > 0).toBe(true);

    const pizzBox = await page.locator(".jiwa-page svg g.dir", { hasText: "pizz." }).first().boundingBox();
    const arcoBox = await page.locator(".jiwa-page svg g.dir", { hasText: "arco" }).first().boundingBox();
    expect(pizzBox && pizzBox.width > 0 && pizzBox.height > 0).toBe(true);
    expect(arcoBox && arcoBox.width > 0 && arcoBox.height > 0).toBe(true);

    // Export .jiwa.json and verify persisted direction spans
    const raw = await exportJiwaJsonText(page);
    const parsed = JSON.parse(raw) as ScoreDTO;
    const dirTexts = parsed.spans
      .filter((s): s is Extract<ScoreDTO["spans"][number], { kind: "direction" }> => s.kind === "direction")
      .map((s) => s.text);
    expect(dirTexts).toContain("pizz.");
    expect(dirTexts).toContain("arco");
    expect(dirTexts).toContain("dolce cantabile");

    expect(httpErrors).toEqual([]);
    guard.assertZeroErrors();
  });

  test("Check 10: Bar 2 Director Note create/edit, .jiwa.json cold reload, Rehearse read-only toggle, 0 edit DOM nodes, and desktop/mobile overflow", async ({ page }) => {
    const guard = await attachOfflineGuard(page);
    const httpErrors: string[] = [];
    page.on("response", (res) => {
      if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
    });

    await openOdeToJoyDemo(page);
    await moveCursorToBar2(page);

    const noteCountBefore = await page.locator(".jiwa-page svg g.note").count();
    await page.locator('[data-tool-id="add-director-note"]').click();
    const editor = page.getByTestId("director-note-editor");
    await expect(editor).toBeVisible();
    const input = page.getByTestId("director-note-input");
    await expect(input).toBeFocused();

    await page.keyboard.type("Breathe before bar 2 cadence");
    expect(await page.locator(".jiwa-page svg g.note").count()).toBe(noteCountBefore);
    await page.getByTestId("director-note-save-btn").click();
    await expect(editor).toHaveCount(0);

    const bar2Badge = page.locator('[data-testid="director-note-badge"][data-measure-id="m_2"]');
    await expect(bar2Badge).toHaveCount(1);
    await expect(bar2Badge).toHaveText("Breathe before bar 2 cadence");

    // Edit-in-place preserves single Bar 2 badge
    await bar2Badge.click();
    await expect(editor).toBeVisible();
    await expect(page.getByTestId("director-note-delete-btn")).toBeEnabled();
    await input.fill("Breathe before bar 2 cadence (mf)");
    await page.getByTestId("director-note-save-btn").click();
    await expect(bar2Badge).toHaveCount(1);
    await expect(bar2Badge).toHaveText("Breathe before bar 2 cadence (mf)");

    // Export .jiwa.json, cold reload to Studio Home, re-import
    const raw = await exportJiwaJsonText(page);
    await page.goto("/?audio=synth");
    const importBtn = page.getByTestId("empty-import-json-btn");
    await importBtn.waitFor({ state: "visible", timeout: 15_000 });
    const chooserPromise = page.waitForEvent("filechooser");
    await importBtn.click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: "director-notes.jiwa.json",
      mimeType: "application/json",
      buffer: Buffer.from(raw, "utf8"),
    });

    await expect(bar2Badge).toBeVisible({ timeout: 20_000 });
    await expect(bar2Badge).toHaveText("Breathe before bar 2 cadence (mf)");

    // Switch to Rehearse posture via `\`
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
    await expect(bar2Badge).toBeVisible();

    // Hard DOM airgap: 0 Arrange edit DOM nodes in Rehearse
    const editNodes = page.locator(
      '[data-testid="director-note-editor"], [data-testid="director-note-input"], [data-testid="director-note-save-btn"], [data-testid="director-note-delete-btn"], [data-testid="direction-editor-popover"]',
    );
    await expect(editNodes).toHaveCount(0);

    // Toggle Director Notes visibility in Rehearse
    const toggleBtn = page.getByTestId("director-notes-toggle-btn");
    await expect(toggleBtn).toBeVisible();
    await expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("director-note-badge")).toHaveCount(0);
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute("aria-pressed", "true");
    await expect(bar2Badge).toBeVisible();

    // Zero horizontal overflow on desktop & mobile
    const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(desktopOverflow).toBe(true);
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(mobileOverflow).toBe(true);

    expect(httpErrors).toEqual([]);
    guard.assertZeroErrors();
  });
});
