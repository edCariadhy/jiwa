import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const WEBER_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "ensemble", "weber-concertino-clarinet.mxl");
const MOZART_K155_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "chamber", "mozart-k155-mvt1.mxl");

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

test("F-13A: keyboard /, Shift+N, P inserts/toggles grace notes, updates Micro-HUD, and undoes cleanly", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  await page.keyboard.press("/");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(2);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("grace:acc", { timeout: 5_000 });
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "acciaccatura g.note");

  await page.keyboard.press("Shift+N");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("grace:unacc", { timeout: 5_000 });

  await page.keyboard.press("p");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(3);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "appoggiatura g.note");

  // 3-step Undo rolls back appoggiatura, slash toggle, and acciaccatura cleanly.
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(2);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);
  await expect(page.locator(".jiwa-micro-hud")).not.toContainText("grace:");

  guard.assertZeroErrors();
});

test("F-13B: keyboard Y and Shift+Y applies/removes 3:2 triplet, renders g.tuplet/g.tupletNum, and undoes cleanly", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  await page.keyboard.press("y");
  await expect.poll(async () => page.locator(".jiwa-page svg g.tuplet").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await expect.poll(async () => page.locator(".jiwa-page svg g.tupletNum").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.tuplet"), "g.tuplet");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.tupletNum"), "g.tupletNum");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("tuplet 3:2", { timeout: 5_000 });

  await page.keyboard.press("Shift+Y");
  await expect.poll(async () => page.locator(".jiwa-page svg g.tuplet").count(), { timeout: 5_000 }).toBe(0);
  await expect(page.locator(".jiwa-micro-hud")).not.toContainText("tuplet 3:2");

  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.tuplet").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  guard.assertZeroErrors();
});

test("F-13C: Command Palette (Cmd+K) executes grace-note and triplet actions matching keyboard shortcuts", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Insert Acciaccatura");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(2);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("grace:acc", { timeout: 5_000 });

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Toggle Grace Slash");
  await page.keyboard.press("Enter");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("grace:unacc", { timeout: 5_000 });

  // Undo back to metric note and apply triplet via Command Palette.
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Apply Triplet");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.tuplet").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("tuplet 3:2", { timeout: 5_000 });

  guard.assertZeroErrors();
});

test("F-13D/F-13N1: real .mxl corpus upload (weber-concertino-clarinet & mozart-k155-mvt1) renders tuplets with zero grace/tuplet warnings", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await uploadViaMenu(page, {
    name: "weber-concertino-clarinet.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: readFileSync(WEBER_MXL),
  });
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
  await expect.poll(async () => page.locator(".jiwa-page svg g.tuplet").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "weber g.note");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.tuplet"), "weber g.tuplet");
  const weberWarn = page.getByTestId("import-warning-banner");
  if (await weberWarn.isVisible()) {
    expect((await weberWarn.textContent()) ?? "").not.toMatch(/grace|tuplet|time-modification/i);
  }

  await uploadViaMenu(page, {
    name: "mozart-k155-mvt1.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: readFileSync(MOZART_K155_MXL),
  });
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "mozart g.note");
  const mozartWarn = page.getByTestId("import-warning-banner");
  if (await mozartWarn.isVisible()) {
    expect((await mozartWarn.textContent()) ?? "").not.toMatch(/grace|tuplet|time-modification/i);
  }

  guard.assertZeroErrors();
});
