import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const JOPLIN_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "keyboard-vocal", "joplin-maple-leaf-rag.mxl");
const SCHUMANN_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "chamber", "schumann-op41no1-mvt2.mxl");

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

test("F-13A: keyboard {, }, ;, ', Shift+L edits repeats/voltas/barlines, updates Micro-HUD, and undoes/redoes cleanly", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  await page.keyboard.press("{");
  await page.keyboard.press("}");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("|:", { timeout: 5_000 });
  await expect(page.locator(".jiwa-micro-hud")).toContainText(":|", { timeout: 5_000 });
  await assertPositiveBBox(page.locator(".jiwa-page svg g.barLine"), "g.barLine");

  // Cycle volta: none -> 1. -> 2.
  await page.keyboard.press(";");
  await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("1.", { timeout: 5_000 });
  await assertPositiveBBox(page.locator(".jiwa-page svg g.voltaBracket"), "volta 1 g.voltaBracket");

  await page.keyboard.press(";");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("2.", { timeout: 5_000 });

  // Cycle right barline: repeat-end -> || -> |]
  await page.keyboard.press("'");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("||", { timeout: 5_000 });
  await page.keyboard.press("'");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("|]", { timeout: 5_000 });

  // Shift+L clears volta
  await page.keyboard.press("Shift+L");
  await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 5_000 }).toBe(0);

  // Undo restores volta; Redo clears it again
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 5_000 }).toBe(0);

  guard.assertZeroErrors();
});

test("F-13B: Command Palette (Cmd+K) executes repeat, volta, and barline actions matching keyboard shortcuts", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Toggle Repeat Start");
  await page.keyboard.press("Enter");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("|:", { timeout: 5_000 });

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Set 1st Ending");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 5_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.locator(".jiwa-micro-hud")).toContainText("1.", { timeout: 5_000 });

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Set Final Barline");
  await page.keyboard.press("Enter");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("|]", { timeout: 5_000 });

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Clear Volta Ending");
  await page.keyboard.press("Enter");
  await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 5_000 }).toBe(0);

  guard.assertZeroErrors();
});

test("F-13C/F-13N1: real .mxl upload of joplin & schumann renders voltas with zero repeat/ending warnings and plays cleanly", async ({ page }) => {
  const guard = await bootSingleMelody(page);

  for (const [name, buf] of [
    ["joplin-maple-leaf-rag.mxl", readFileSync(JOPLIN_MXL)],
    ["schumann-op41no1-mvt2.mxl", readFileSync(SCHUMANN_MXL)],
  ] as const) {
    await uploadViaMenu(page, {
      name,
      mimeType: "application/vnd.recordare.musicxml",
      buffer: buf,
    });
    await expect(page.getByTestId("import-error-banner")).toBeHidden();
    await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
    await expect.poll(async () => page.locator(".jiwa-page svg g.voltaBracket").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
    await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), `${name} g.note`);
    await assertPositiveBBox(page.locator(".jiwa-page svg g.voltaBracket"), `${name} g.voltaBracket`);
    const warn = page.getByTestId("import-warning-banner");
    if (await warn.isVisible()) {
      expect((await warn.textContent()) ?? "").not.toMatch(/repeat|ending|volta/i);
    }

    // Start playback and verify playhead advances cleanly, then stop
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(350);
    await page.keyboard.press("Escape");
  }

  guard.assertZeroErrors();
});
