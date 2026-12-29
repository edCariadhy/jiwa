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
