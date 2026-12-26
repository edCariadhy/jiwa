import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { attachOfflineGuard, exportJiwaJsonText } from "./helpers/offlineHarness";

const JOPLIN_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "keyboard-vocal", "joplin-maple-leaf-rag.mxl");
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

test("F-13A: interactive same-staff chord entry, selection, pop, undo, and JSON export", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("q");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Chord Entry (Q)");

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await page.keyboard.press("Shift+Digit3");
  await expect.poll(async () => page.locator(".jiwa-page svg g.chord").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  await page.keyboard.press("Shift+Digit5");
  const chord = page.locator(".jiwa-page svg g.chord").first();
  await expect.poll(async () => chord.locator("g.note").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(3);

  // Positive bounding boxes on chord and its child note elements
  const chordBox = await chord.boundingBox();
  expect(chordBox && chordBox.width > 0 && chordBox.height > 0).toBe(true);
  for (let i = 0; i < 3; i += 1) {
    const nb = await chord.locator("g.note").nth(i).boundingBox();
    expect(nb && nb.width > 0 && nb.height > 0).toBe(true);
  }

  // Click chord -> selection rect appears
  await chord.click({ force: true });
  await expect(page.locator(".jiwa-selection-rect").first()).toBeVisible({ timeout: 5_000 });

  // Export JSON contains "kind": "chord"
  const exported = await exportJiwaJsonText(page);
  expect(exported).toContain('"kind": "chord"');

  // Shift+Backspace twice: 3 -> 2 -> 1 note (g.chord becomes 0)
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("Shift+Backspace");
  await expect.poll(async () => page.locator(".jiwa-page svg g.chord").first().locator("g.note").count(), { timeout: 5_000 }).toBe(2);

  await page.keyboard.press("Shift+Backspace");
  await expect.poll(async () => page.locator(".jiwa-page svg g.chord").count(), { timeout: 5_000 }).toBe(0);

  // Undo restores chord
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.chord").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);

  guard.assertZeroErrors();
});

test("F-13B: interactive 4-voice creation, cycling, removal via Cmd+K, and Undo", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press("Shift+V");
  }
  await expect.poll(async () => page.locator(".jiwa-page svg g.measure").first().locator("g.layer").count(), { timeout: 5_000 }).toBe(4);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("V4/4");

  // Cycle V4 -> V1 -> V2 -> V3 -> V4
  await page.keyboard.press("v");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("V1/4");
  await page.keyboard.press("v");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("V2/4");
  await page.keyboard.press("v");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("V3/4");
  await page.keyboard.press("v");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("V4/4");

  // Switch to V2 and remove active voice via Cmd+K
  await page.keyboard.press("v");
  await page.keyboard.press("v");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("V2/4");

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Remove Active Voice");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.measure").first().locator("g.layer").count(), { timeout: 5_000 }).toBe(3);

  // Undo restores 4 voices
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.measure").first().locator("g.layer").count(), { timeout: 5_000 }).toBe(4);

  guard.assertZeroErrors();
});

test("F-13C: real .mxl corpus upload (Joplin & Weber) renders chords with zero truncation warnings", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  for (const [name, filePath] of [
    ["joplin-maple-leaf-rag.mxl", JOPLIN_MXL],
    ["weber-concertino-clarinet.mxl", WEBER_MXL],
  ] as const) {
    const buffer = readFileSync(filePath);
    await uploadViaMenu(page, {
      name,
      mimeType: "application/vnd.recordare.musicxml",
      buffer,
    });

    await expect(page.getByTestId("import-error-banner")).toBeHidden();
    await expect.poll(async () => page.locator(".jiwa-page svg g.chord").count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(10);
    await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(50);

    const chordSample = Math.min(await page.locator(".jiwa-page svg g.chord").count(), 5);
    for (let i = 0; i < chordSample; i += 1) {
      const box = await page.locator(".jiwa-page svg g.chord").nth(i).boundingBox();
      expect(box && box.width > 0 && box.height > 0, `${name} chord[${i}] bbox`).toBe(true);
    }

    const warnBanner = page.getByTestId("import-warning-banner");
    if (await warnBanner.isVisible()) {
      const warnText = (await warnBanner.textContent()) ?? "";
      expect(warnText).not.toContain("WarnChordTruncated");
      expect(warnText).not.toContain("WarnExtraVoiceDropped");
    }
  }

  guard.assertZeroErrors();
});
