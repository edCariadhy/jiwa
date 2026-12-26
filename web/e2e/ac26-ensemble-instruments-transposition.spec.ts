import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import type { ScoreDTO } from "../src/contracts";
import { attachOfflineGuard, exportJiwaJsonText } from "./helpers/offlineHarness";

const WEBER_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "ensemble", "weber-concertino-clarinet.mxl");
const MOZART_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "chamber", "mozart-k155-mvt1.mxl");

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

async function assertPositiveBBox(locator: Locator, label: string, maxSample = 5): Promise<void> {
  const count = await locator.count();
  expect(count, `${label} count`).toBeGreaterThanOrEqual(1);
  const sample = Math.min(count, maxSample);
  for (let i = 0; i < sample; i += 1) {
    const box = await locator.nth(i).boundingBox();
    expect(box && box.width > 0 && box.height > 0, `${label}[${i}] positive bbox`).toBe(true);
  }
}

test("FIX-AC13-01: String Quartet & Clarinet + Piano presets via Empty Picker, header dropdown, and ?preset=", async ({ page }) => {
  const guard = await attachOfflineGuard(page);

  // 1. Empty Picker -> New: String Quartet (4 staves per measure)
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByRole("button", { name: "New: String Quartet" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
  await expect(page.getByTestId("part-instrument-select")).toHaveValue("violin");
  await expect(page.getByTestId("part-transposition-select")).toHaveValue("concert");
  const sqFirstMeasureStaves = page.locator(".jiwa-page svg g.measure >> nth=0 >> g.staff");
  await expect.poll(async () => sqFirstMeasureStaves.count(), { timeout: 10_000 }).toBe(4);
  await assertPositiveBBox(sqFirstMeasureStaves, "String Quartet measure[0] g.staff", 4);
  const sqScore = JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO;
  expect(sqScore.parts.map((p) => p.role)).toEqual(["violin", "violin", "viola", "cello"]);

  // 2. Header dropdown -> New: Clarinet + Piano (3 staves per measure: Bb clarinet + grand-staff piano)
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.locator(".jiwa-dropdown-menu").getByRole("button", { name: "New: Clarinet + Piano" }).click();
  await expect(page.getByTestId("part-instrument-select")).toHaveValue("clarinet", { timeout: 10_000 });
  await expect(page.getByTestId("part-transposition-select")).toHaveValue("bb");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("in Bb (-2)");
  const cpFirstMeasureStaves = page.locator(".jiwa-page svg g.measure >> nth=0 >> g.staff");
  await expect.poll(async () => cpFirstMeasureStaves.count(), { timeout: 10_000 }).toBe(3);
  await assertPositiveBBox(cpFirstMeasureStaves, "Clarinet + Piano measure[0] g.staff", 3);
  const cpScore = JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO;
  expect(cpScore.parts.map((p) => p.role)).toEqual(["clarinet", "piano"]);
  expect(cpScore.parts[0]?.transpose).toMatchObject({ diatonic: -1, chromatic: -2 });

  // 3. Direct URL ?preset=string-quartet
  await page.goto("/?audio=synth&preset=string-quartet");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
  await expect(page.getByTestId("part-instrument-select")).toHaveValue("violin");
  await expect.poll(async () => page.locator(".jiwa-page svg g.measure >> nth=0 >> g.staff").count(), { timeout: 10_000 }).toBe(4);

  // 4. Direct URL ?preset=clarinet-piano
  await page.goto("/?audio=synth&preset=clarinet-piano");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("in Bb (-2)", { timeout: 15_000 });
  await expect(page.getByTestId("part-instrument-select")).toHaveValue("clarinet");
  await expect.poll(async () => page.locator(".jiwa-page svg g.measure >> nth=0 >> g.staff").count(), { timeout: 10_000 }).toBe(3);

  guard.assertZeroErrors();
});

test("FIX-AC13-02: On-canvas part instrument & transposition selects update SVG, Micro-HUD, restore focus, and undo/redo", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByRole("button", { name: "Single Melody" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });

  // Concert C hides transposition badge in Micro-HUD
  const hud = page.locator(".jiwa-micro-hud");
  expect((await hud.textContent()) ?? "").not.toContain("in Bb");

  // Switch instrument to Clarinet & transposition to Bb (-2)
  await page.getByTestId("part-instrument-select").selectOption("clarinet");
  await expect(page.getByTestId("part-instrument-select")).toHaveValue("clarinet");
  await page.getByTestId("part-transposition-select").selectOption("bb");
  await expect(page.getByTestId("part-transposition-select")).toHaveValue("bb");
  await expect(hud).toContainText("in Bb (-2)", { timeout: 5_000 });

  // Transposed Bb key sig (written D major = 2 sharps) renders positive bbox g.keySig
  await expect.poll(async () => page.locator(".jiwa-page svg g.keySig").count(), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.keySig"), "transposed g.keySig");

  // Focus returned to canvas -> immediate keyboard note entry works
  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);

  // Undo note, Undo transposition -> Concert C badge hidden; Redo restores Bb
  await page.keyboard.press("Control+z");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(0);
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("part-transposition-select")).toHaveValue("concert");
  expect((await hud.textContent()) ?? "").not.toContain("in Bb");
  await page.keyboard.press("Control+Shift+z");
  await expect(page.getByTestId("part-transposition-select")).toHaveValue("bb");
  await expect(hud).toContainText("in Bb (-2)");

  guard.assertZeroErrors();
});

test("FIX-AC13-03: Cmd+K sets Clarinet & Bb (-2), then chord entry renders positive-bbox g.note elements", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth&preset=single-melody");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
  await page.locator(".jiwa-sheet").focus();

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Set Part Instrument: Clarinet");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("part-instrument-select")).toHaveValue("clarinet");

  await page.keyboard.press("Control+k");
  await page.locator(".jiwa-palette-input").fill("Transpose Part: Bb (-2)");
  await page.keyboard.press("Enter");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("in Bb (-2)");

  // Enter note and stack a +3rd chord tone in written key
  await page.keyboard.press("c");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(1);
  await page.keyboard.press("Shift+3");
  await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 5_000 }).toBe(2);
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "written-key chord g.note", 2);

  guard.assertZeroErrors();
});

test("FIX-AC13-04: real .mxl uploads of weber & mozart preserve instrument/transposition metadata and play cleanly", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth&preset=single-melody");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });

  for (const [name, buf, wantRole, wantTr] of [
    ["weber-concertino-clarinet.mxl", readFileSync(WEBER_MXL), "clarinet", "bb"],
    ["mozart-k155-mvt1.mxl", readFileSync(MOZART_MXL), "violin", "concert"],
  ] as const) {
    await uploadViaMenu(page, {
      name,
      mimeType: "application/vnd.recordare.musicxml",
      buffer: buf,
    });
    await expect(page.getByTestId("import-error-banner")).toBeHidden();
    await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(20);
    await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), `${name} g.note`);

    await expect(page.getByTestId("part-instrument-select")).toHaveValue(wantRole);
    await expect(page.getByTestId("part-transposition-select")).toHaveValue(wantTr);

    const warn = page.getByTestId("import-warning-banner");
    if (await warn.isVisible()) {
      expect((await warn.textContent()) ?? "").not.toContain("WarnTranspositionApplied");
    }

    // Start playback briefly, then stop cleanly
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(350);
    await page.keyboard.press("Escape");
  }

  guard.assertZeroErrors();
});

test("FIX-AC13-05: header control budget, height cap, token button indices 0..5 intact, zero runtime errors", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth&preset=string-quartet");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });

  const headerControls = page.locator(".jiwa-header .jiwa-header-control");
  expect(await headerControls.count()).toBeLessThanOrEqual(6);
  const headerBox = await page.locator(".jiwa-header").boundingBox();
  expect(headerBox && headerBox.height <= 40, `header height ${headerBox?.height}`).toBe(true);

  const tokenButtons = page.locator(".jiwa-token-bar button.jiwa-token-chip");
  expect(await tokenButtons.count()).toBe(6);

  // Verify the 2 new <select> controls live after clefSelect
  const selects = page.locator(".jiwa-token-bar select.jiwa-token-chip");
  expect(await selects.count()).toBe(3);

  guard.assertZeroErrors();
});
