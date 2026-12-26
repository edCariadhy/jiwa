import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const BACH_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "choral", "bach-bwv1.6.mxl");
const MOZART_MXL = resolve(process.cwd(), "..", "testdata", "corpus", "chamber", "mozart-k155-mvt1.mxl");
const REQUIRED_ACCEPT_TOKENS = [
  ".mxl",
  ".musicxml",
  ".xml",
  "application/vnd.recordare.musicxml",
  "application/vnd.recordare.musicxml+xml",
  "application/xml",
  "text/xml",
] as const;

async function uploadViaMenu(
  page: Page,
  payload: { name: string; mimeType: string; buffer: Buffer },
): Promise<string | null> {
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("import-musicxml-btn").click();
  const chooser = await chooserPromise;
  const accept = await chooser.element().getAttribute("accept");
  await chooser.setFiles(payload);
  return accept;
}

async function selectNewSingleMelody(page: Page): Promise<void> {
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByRole("button", { name: "New: Single Melody" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
}

async function assertRenderedNotes(page: Page, minCount: number, maxMs: number, startMs: number): Promise<number> {
  const notes = page.locator(".jiwa-page svg g.note");
  await expect.poll(async () => notes.count(), { timeout: maxMs }).toBeGreaterThanOrEqual(minCount);
  const elapsed = Date.now() - startMs;
  expect(elapsed).toBeLessThan(maxMs);

  let validCount = 0;
  const sample = Math.min(await notes.count(), minCount);
  for (let i = 0; i < sample; i += 1) {
    const box = await notes.nth(i).boundingBox();
    if (box && box.width > 0 && box.height > 0) validCount += 1;
  }
  expect(validCount).toBe(sample);
  return notes.count();
}

test("AC-21 MXL Import: uploads bach & mozart via menu, validates accept attribute, and rejects bad files (FX-10.1, FX-10.2, FX-10.4, FX-10.5)", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByRole("button", { name: "Single Melody" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });

  // FX-10.1 & FX-10.5: bach-bwv1.6.mxl via menu + accept attribute check
  const bachBuf = readFileSync(BACH_MXL);
  const t0 = Date.now();
  const accept = await uploadViaMenu(page, {
    name: "bach-bwv1.6.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: bachBuf,
  });
  for (const token of REQUIRED_ACCEPT_TOKENS) {
    expect(accept ?? "").toContain(token);
  }
  await assertRenderedNotes(page, 20, 4_000, t0);
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  await expect(page.getByTestId("import-warning-banner")).toBeHidden();

  // FX-10.4: negative corrupt, empty, and oversized .mxl preserve active score
  const badCases: readonly { readonly name: string; readonly buffer: Buffer }[] = [
    { name: "corrupt.mxl", buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0xff, 0x00]) },
    { name: "empty.mxl", buffer: Buffer.alloc(0) },
    {
      name: "oversized.mxl",
      buffer: (() => {
        const b = Buffer.alloc(16 * 1024 * 1024 + 1);
        b[0] = 0x50;
        b[1] = 0x4b;
        b[2] = 0x03;
        b[3] = 0x04;
        return b;
      })(),
    },
  ];
  const errBanner = page.getByTestId("import-error-banner");
  for (const bad of badCases) {
    await uploadViaMenu(page, {
      name: bad.name,
      mimeType: "application/vnd.recordare.musicxml",
      buffer: bad.buffer,
    });
    await expect(errBanner).toBeVisible({ timeout: 5_000 });
    expect(await page.locator(".jiwa-page svg g.note").count()).toBeGreaterThanOrEqual(20);
    await errBanner.getByRole("button", { name: "Dismiss" }).click();
    await expect(errBanner).toBeHidden();
  }

  // FX-10.2: reset to Single Melody -> mozart-k155-mvt1.mxl via menu -> amber warning banner dismissible
  await selectNewSingleMelody(page);
  const mozartBuf = readFileSync(MOZART_MXL);
  const t1 = Date.now();
  await uploadViaMenu(page, {
    name: "mozart-k155-mvt1.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: mozartBuf,
  });
  await assertRenderedNotes(page, 20, 4_000, t1);
  await expect(errBanner).toBeHidden();
  const warnBanner = page.getByTestId("import-warning-banner");
  await expect(warnBanner).toBeVisible();
  await page.getByTestId("dismiss-warnings-btn").click();
  await expect(warnBanner).toBeHidden();

  guard.assertZeroErrors();
});

test("AC-21 MXL Import: uploads mozart-k155-mvt1.mxl from empty-state button (FX-10.3)", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-empty-picker").waitFor({ state: "visible", timeout: 15_000 });

  const mozartBuf = readFileSync(MOZART_MXL);
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByTestId("empty-import-musicxml-btn").click();
  const chooser = await chooserPromise;
  const t0 = Date.now();
  await chooser.setFiles({
    name: "mozart-k155-mvt1.mxl",
    mimeType: "application/vnd.recordare.musicxml",
    buffer: mozartBuf,
  });

  await assertRenderedNotes(page, 20, 4_000, t0);
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  await expect(page.getByTestId("import-warning-banner")).toBeVisible();

  guard.assertZeroErrors();
});
