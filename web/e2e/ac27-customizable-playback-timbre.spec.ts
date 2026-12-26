import { expect, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

async function openDemo(page: Page): Promise<void> {
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
  const firstNoteBox = await page.locator(".jiwa-page svg g.note").first().boundingBox();
  expect(firstNoteBox && firstNoteBox.width > 0 && firstNoteBox.height > 0, "demo g.note positive bbox").toBe(true);
}

async function setSliderValue(page: Page, testId: string, value: string): Promise<void> {
  const slider = page.getByTestId(testId);
  await slider.evaluate((el, next) => {
    const input = el as HTMLInputElement;
    input.value = next;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("FIX-AC9-01.1: Check 11 flow — Arrange preset/slider shaping, playback, and <=4 undos back to choir-aah", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await openDemo(page);

  await page.getByTestId("timbre-trigger").click();
  await expect(page.getByTestId("timbre-panel")).toBeVisible();
  await expect(page.getByTestId("timbre-preset-select")).toHaveValue("choir-aah");

  await page.getByTestId("timbre-preset-select").selectOption("flute");
  await expect(page.getByTestId("timbre-preset-select")).toHaveValue("flute");
  await setSliderValue(page, "timbre-slider-brightness", "85");
  await setSliderValue(page, "timbre-slider-vibrato-depth", "15");
  await expect(page.getByTestId("timbre-slider-brightness")).toHaveValue("85");
  await expect(page.getByTestId("timbre-slider-vibrato-depth")).toHaveValue("15");

  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(250);
  await page.keyboard.press("Space");

  let reverted = false;
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Control+z");
    const val = await page.getByTestId("timbre-preset-select").inputValue();
    if (val === "choir-aah") {
      reverted = true;
      break;
    }
  }
  expect(reverted, "preset should revert to choir-aah within <= 4 Control+z presses").toBe(true);
  guard.assertZeroErrors();
});

test("FIX-AC9-01.2: Check 12 flow — Save custom preset, reload/rehydrate, delete, and verify removal after reload", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await openDemo(page);

  await page.getByTestId("timbre-trigger").click();
  await expect(page.getByTestId("timbre-panel")).toBeVisible();

  await page.getByTestId("timbre-save-custom-name").fill("Warm Rehearsal");
  await page.getByTestId("timbre-save-custom-btn").click();
  await expect(page.locator('[data-testid="timbre-preset-select"] option[value="custom:warm-rehearsal"]')).toHaveCount(1);

  await page.getByTestId("timbre-preset-select").selectOption("custom:warm-rehearsal");
  await expect(page.getByTestId("timbre-preset-select")).toHaveValue("custom:warm-rehearsal");

  // Reload and reopen Demo -> custom preset persists from localStorage
  await openDemo(page);
  await page.getByTestId("timbre-trigger").click();
  await expect(page.locator('[data-testid="timbre-preset-select"] option[value="custom:warm-rehearsal"]')).toHaveCount(1);

  // Select custom preset (triggers BatchCommand rehydration) and delete it
  await page.getByTestId("timbre-preset-select").selectOption("custom:warm-rehearsal");
  await expect(page.getByTestId("timbre-preset-select")).toHaveValue("custom:warm-rehearsal");
  await expect(page.getByTestId("timbre-delete-custom-btn")).toBeEnabled();
  await page.getByTestId("timbre-delete-custom-btn").click();
  await expect(page.locator('[data-testid="timbre-preset-select"] option[value="custom:warm-rehearsal"]')).toHaveCount(0);

  // Reload and reopen Demo -> deleted preset stays gone
  await openDemo(page);
  await page.getByTestId("timbre-trigger").click();
  await expect(page.locator('[data-testid="timbre-preset-select"] option[value="custom:warm-rehearsal"]')).toHaveCount(0);
  guard.assertZeroErrors();
});

test("FIX-AC9-01.3 & 4: Dual-posture live hot-swap (Arrange & Rehearse) and reset button", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await openDemo(page);

  await page.getByTestId("timbre-trigger").click();
  const playBtn = page.locator('[data-control-group="transport"] button');

  // Arrange live hot-swap
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("timbre-preset-select").selectOption("clarinet");
  await setSliderValue(page, "timbre-slider-warmth", "80");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  // Rehearse live hot-swap
  await page.getByRole("button", { name: "Rehearse" }).click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("timbre-preset-select").selectOption("bowed-strings");
  await setSliderValue(page, "timbre-slider-brightness", "40");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  // Stop playback & reset part timbre to role default
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");
  await page.getByTestId("timbre-reset-btn").click();
  await expect(page.getByTestId("timbre-preset-select")).toHaveValue("choir-aah");
  guard.assertZeroErrors();
});

test("FIX-AC9-01.5: Text-input vs slider focus isolation and Escape closing to .jiwa-sheet", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await openDemo(page);

  await page.getByTestId("timbre-trigger").click();
  await page.getByTestId("timbre-preset-select").selectOption("flute");

  const playBtn = page.locator('[data-control-group="transport"] button');
  const nameInput = page.getByTestId("timbre-save-custom-name");
  await nameInput.focus();
  await page.keyboard.type("A B");
  await page.keyboard.press("Control+z");
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("timbre-preset-select")).toHaveValue("flute");

  // Space on focused slider toggles playback
  const slider = page.getByTestId("timbre-slider-brightness");
  await slider.focus();
  await page.keyboard.press("Space");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Space");
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");

  // Escape inside drawer closes it and restores focus to .jiwa-sheet
  await nameInput.focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("timbre-panel")).toBeHidden();
  await expect(page.locator(".jiwa-sheet")).toBeFocused();
  guard.assertZeroErrors();
});

test("FIX-AC9-01.6: Desktop (1280x800) & Mobile (390x844) Chrome Detox geometry", async ({ page }) => {
  const guard = await attachOfflineGuard(page);

  // Desktop geometry
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDemo(page);
  const desktopHeader = await page.locator(".jiwa-header").boundingBox();
  expect(desktopHeader && desktopHeader.height <= 40, `desktop header height ${desktopHeader?.height}`).toBe(true);
  expect(await page.locator(".jiwa-header .jiwa-header-control").count()).toBeLessThanOrEqual(6);
  expect(await page.locator('[data-control-group="transport"] button').count()).toBe(1);

  // Mobile 390x844 geometry
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Rehearse" }).click();
  const mobileHeader = await page.locator(".jiwa-header").boundingBox();
  expect(mobileHeader && mobileHeader.height <= 40, `mobile header height ${mobileHeader?.height}`).toBe(true);
  await expect(page.locator('[data-control-group="share"] button')).toBeVisible();

  const tapTargets = page.locator(".jiwa-rehearse-dock .jiwa-mobile-tap");
  const tapCount = await tapTargets.count();
  expect(tapCount).toBeGreaterThanOrEqual(1);
  for (let i = 0; i < Math.min(tapCount, 4); i += 1) {
    const box = await tapTargets.nth(i).boundingBox();
    expect(box && box.width >= 44 && box.height >= 44, `mobile tap target ${i} >= 44x44`).toBe(true);
  }
  guard.assertZeroErrors();
});
