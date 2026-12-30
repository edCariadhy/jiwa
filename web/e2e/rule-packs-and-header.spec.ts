import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

const TIGHT_SOPRANO_PACK = JSON.stringify({
  id: "tight-soprano",
  name: "Tight Soprano",
  ranges: {
    soprano: { minMidi: 60, maxMidi: 64 },
  },
  voiceLeading: {
    parallelFifths: false,
    parallelOctaves: false,
    voiceCrossing: false,
  },
});

test.describe("Rule Packs & Linter Rail", () => {
  test("switches built-in packs, fails closed on bad JSON, jumps to diagnostic, and airgaps Rehearse posture", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth");

    await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
    await expect(page.locator(".jiwa-sheet")).toBeVisible();
    const noteCount = await page.locator(".jiwa-page svg g.note").count();
    expect(noteCount).toBeGreaterThan(20);

    const select = page.getByTestId("rule-pack-select");
    await expect(select).toBeVisible();
    await expect(select).toHaveValue("choral");
    await expect(page.getByTestId("linter-item")).toHaveCount(0);
    await expect(page.locator(".jiwa-tessitura-halo")).toHaveCount(0);

    await select.selectOption("strings");
    await expect(select).toHaveValue("strings");
    await select.selectOption("keyboard");
    await expect(select).toHaveValue("keyboard");
    await select.selectOption("none");
    await expect(select).toHaveValue("none");
    await expect(page.getByTestId("linter-item")).toHaveCount(0);

    await select.selectOption("custom");
    const textarea = page.getByTestId("rule-pack-custom-json");
    await expect(textarea).toBeVisible();
    await textarea.fill('{"id":"","ranges":{}}');
    await page.getByTestId("rule-pack-apply-btn").click();
    await expect(page.getByTestId("rule-pack-error")).toBeVisible();
    await expect(textarea).toHaveValue('{"id":"","ranges":{}}');

    await textarea.fill(TIGHT_SOPRANO_PACK);
    await page.getByTestId("rule-pack-apply-btn").click();
    await expect(page.getByTestId("rule-pack-custom-drawer")).toBeHidden();
    await expect(page.getByTestId("rule-pack-edit-custom-btn")).toBeVisible();
    expect(await page.getByTestId("linter-item").count()).toBeGreaterThan(0);
    expect(await page.locator(".jiwa-tessitura-halo").count()).toBeGreaterThan(0);

    const firstItem = page.getByTestId("linter-item").first();
    await firstItem.click();
    await expect(firstItem).toHaveClass(/is-selected/);
    expect(await page.locator(".jiwa-selection-rect, .is-selected").count()).toBeGreaterThan(0);

    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    const rail = page.locator(".jiwa-linter-rail");
    await expect(rail).toBeHidden();
    expect(await rail.evaluate((el) => el.children.length)).toBe(0);
    await expect(page.locator(".jiwa-tessitura-halo")).toHaveCount(0);
    await expect(page.locator(".jiwa-lint-hairline")).toHaveCount(0);

    guard.assertZeroErrors();
  });
});

test.describe("MuseScore-Style Engraved Score Header", () => {
  test("renders prominent serif title, composer, and metronome tempo mark above Measure 1 and updates inline", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth");

    await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
    const sheet = page.locator(".jiwa-sheet");
    await expect(sheet).toBeVisible();

    const title = sheet.getByTestId("score-header-title");
    const composer = sheet.getByTestId("score-header-composer");
    const tempo = sheet.getByTestId("score-header-tempo");
    const pageZero = sheet.locator('.jiwa-page[data-page-index="0"]');

    await expect(title).toBeVisible();
    await expect(title).toHaveText("Abide With Me");
    const titleFontSize = await title.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(titleFontSize).toBeGreaterThanOrEqual(24);

    await expect(composer).toBeVisible();
    await expect(tempo).toBeVisible();
    await expect(tempo).toContainText("96");
    await expect(tempo.locator("svg.jiwa-tempo-glyph")).toBeVisible();

    // Title is centered inside .jiwa-sheet and tempo sits above page 0 (Measure 1).
    const titleBox = await title.boundingBox();
    const sheetBox = await sheet.boundingBox();
    const tempoBox = await tempo.boundingBox();
    const pageBox = await pageZero.boundingBox();
    expect(titleBox && sheetBox && tempoBox && pageBox).toBeTruthy();
    if (titleBox && sheetBox && tempoBox && pageBox) {
      const titleCenter = titleBox.x + titleBox.width / 2;
      const sheetCenter = sheetBox.x + sheetBox.width / 2;
      expect(Math.abs(titleCenter - sheetCenter)).toBeLessThan(24);
      expect(tempoBox.y + tempoBox.height).toBeLessThanOrEqual(pageBox.y + 4);
    }

    // Inline edit title and tempo in Arrange posture updates the engraved header immediately.
    await title.click();
    const input = sheet.getByTestId("score-header-input");
    await expect(input).toBeVisible();
    await input.fill("Abide With Me (Arr.)");
    await input.press("Enter");
    await expect(title).toHaveText("Abide With Me (Arr.)");

    await tempo.click();
    await expect(input).toBeVisible();
    await input.fill("112");
    await input.press("Enter");
    await expect(tempo).toContainText("112");

    // Compact chrome header detox invariants preserved.
    const header = page.locator(".jiwa-header");
    const headerBox = await header.boundingBox();
    expect(headerBox?.height ?? 999).toBeLessThanOrEqual(40);
    expect(await page.locator(".jiwa-header-control").count()).toBeLessThanOrEqual(6);

    guard.assertZeroErrors();
  });
});
