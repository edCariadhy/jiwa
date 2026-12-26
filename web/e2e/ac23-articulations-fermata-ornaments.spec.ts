import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const BACH_BWV10_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "choral", "bach-bwv10.7.mxl");
const WEBER_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "ensemble", "weber-concertino-clarinet.mxl");

async function uploadViaMenu(
  page: Page,
  payload: { name: string; mimeType: string; buffer: Buffer },
): Promise<void> {
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("import-musicxml-btn").click();
  const chooser = await chooserPromise;
  await chooser.setFiles(payload);
}

async function bootSingleMelody(page: Page) {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByRole("button", { name: "Single Melody" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
  await page.locator(".jiwa-sheet").focus();
  return guard;
}

async function assertPositiveBBox(locator: Locator, label: string, maxSample = 5): Promise<void> {
  const count = await locator.count();
  expect(count, `${label} count`).toBeGreaterThanOrEqual(1);
  const sample = Math.min(count, maxSample);
  for (let i = 0; i < sample; i += 1) {
    const box = await locator.nth(i).boundingBox();
    expect(box && box.width > 0 && box.height > 0, `${label}[${i}] positive bbox`).toBe(true);
  }
}

test("F-13A: keyboard entry + Shift+S, U, H, Shift+R renders expressions, updates Micro-HUD, and undoes cleanly", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await page.keyboard.press("Shift+S");
  await expect.poll(async () => page.locator(".jiwa-page svg g.artic").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await page.keyboard.press("u");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("stacc, acc", { timeout: 5_000 });

  await page.keyboard.press("h");
  await expect.poll(async () => page.locator(".jiwa-page svg g.fermata").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await page.keyboard.press("Shift+R");
  await expect.poll(async () => page.locator(".jiwa-page svg g.trill").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await expect(page.locator(".jiwa-micro-hud")).toContainText("stacc, acc, fermata, trill");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.artic"), "g.artic");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.fermata"), "g.fermata");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.trill"), "g.trill");

  // 4-step Undo clears trill, fermata, accent, and staccato cleanly.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.trill").count(), { timeout: 5_000 }).toBe(0);
  await expect(page.locator(".jiwa-micro-hud")).not.toContainText("trill");

  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.fermata").count(), { timeout: 5_000 }).toBe(0);
  await expect(page.locator(".jiwa-micro-hud")).not.toContainText("fermata");

  await page.keyboard.press("Control+z");
  await expect(page.locator(".jiwa-micro-hud")).not.toContainText(/\bacc\b/);
  await expect(page.locator(".jiwa-micro-hud")).toContainText(/\bstacc\b/);

  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.artic").count(), { timeout: 5_000 }).toBe(0);
  await expect(page.locator(".jiwa-micro-hud")).not.toContainText(/\bstacc\b/);

  guard.assertZeroErrors();
});

test("F-13B: rest fermata via H renders g.fermata with positive bbox and undoes cleanly", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  const rest = page.locator(".jiwa-page svg g.rest, .jiwa-page svg g.mRest").first();
  await expect(rest).toBeVisible({ timeout: 5_000 });
  await rest.click({ force: true });

  await page.keyboard.press("h");
  await expect.poll(async () => page.locator(".jiwa-page svg g.fermata").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.fermata"), "rest g.fermata");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("fermata");

  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.fermata").count(), { timeout: 5_000 }).toBe(0);

  guard.assertZeroErrors();
});

test("F-13C: Command Palette (Cmd+K) toggles Turn and Mordent with positive SVG bounding boxes", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Toggle Turn");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.turn").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.turn"), "g.turn");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("turn");

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Toggle Mordent");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.mordent").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.mordent"), "g.mordent");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("mordent");

  guard.assertZeroErrors();
});

test("F-13D: real .mxl corpus upload (bach-bwv10.7 & weber-concertino-clarinet) renders expressions with zero warnings", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await uploadViaMenu(page, {
    name: "bach-bwv10.7.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: readFileSync(BACH_BWV10_MXL),
  });
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  await expect.poll(async () => page.locator(".jiwa-page svg g.fermata").count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(16);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.fermata"), "bach g.fermata");
  const bachWarn = page.getByTestId("import-warning-banner");
  if (await bachWarn.isVisible()) {
    expect((await bachWarn.textContent()) ?? "").not.toMatch(/articulation|fermata|ornament/i);
  }

  await uploadViaMenu(page, {
    name: "weber-concertino-clarinet.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: readFileSync(WEBER_MXL),
  });
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  await expect.poll(async () => page.locator(".jiwa-page svg g.fermata").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => page.locator(".jiwa-page svg g.artic").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => page.locator(".jiwa-page svg g.trill").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.fermata"), "weber g.fermata");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.artic"), "weber g.artic");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.trill"), "weber g.trill");
  const weberWarn = page.getByTestId("import-warning-banner");
  if (await weberWarn.isVisible()) {
    expect((await weberWarn.textContent()) ?? "").not.toMatch(/articulation|fermata|ornament/i);
  }

  guard.assertZeroErrors();
});
