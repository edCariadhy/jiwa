import { expect, test, type Page } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

async function attachHttpFailureCollector(page: Page): Promise<string[]> {
  const httpErrors: string[] = [];
  page.on("response", (resp) => {
    if (resp.status() >= 400) {
      httpErrors.push(`HTTP ${resp.status()}: ${resp.url()}`);
    }
  });
  return httpErrors;
}

async function assertPositiveNoteBboxes(page: Page, selector: string, minCount: number): Promise<number> {
  const result = await page.evaluate(
    ({ sel }) => {
      const nodes = Array.from(document.querySelectorAll(sel));
      let positiveCount = 0;
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) positiveCount += 1;
      }
      return { total: nodes.length, positiveCount };
    },
    { sel: selector },
  );
  expect(result.total).toBeGreaterThanOrEqual(minCount);
  expect(result.positiveCount).toBeGreaterThanOrEqual(minCount);
  return result.positiveCount;
}

async function assertZeroDefaultHeaderFootprint(page: Page, checkHeight: boolean): Promise<void> {
  const header = page.locator(".jiwa-header");
  await expect(header).toBeVisible();
  if (checkHeight) {
    const headerBox = await header.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(40);
  }
  const controlCount = await page.locator(".jiwa-header-control").count();
  expect(controlCount).toBeLessThanOrEqual(6);

  const visibleLensNodes = await page.evaluate(() => {
    const hdr = document.querySelector(".jiwa-header");
    if (!hdr) return -1;
    const menu = hdr.querySelector(".jiwa-dropdown-menu");
    let count = 0;
    for (const el of Array.from(hdr.querySelectorAll("*"))) {
      if (menu && (el === menu || menu.contains(el))) continue;
      if (el.children.length > 0) continue;
      const htmlEl = el as HTMLElement;
      const style = window.getComputedStyle(htmlEl);
      if (style.display === "none" || style.visibility === "hidden" || htmlEl.hidden) continue;
      const text = `${htmlEl.textContent ?? ""} ${htmlEl.getAttribute("aria-label") ?? ""} ${htmlEl.getAttribute("title") ?? ""}`;
      if (/notasi|angka/i.test(text)) count += 1;
    }
    return count;
  });
  expect(visibleLensNodes).toBe(0);
}

async function openOdeToJoyDemo(page: Page): Promise<void> {
  const heroBtn = page.getByTestId("hero-open-score-btn");
  await heroBtn.waitFor({ state: "visible", timeout: 15_000 });
  await heroBtn.click();
  await expect(page.getByTestId("score-header-title")).toHaveText("Ode to Joy", { timeout: 15_000 });
  await expect.poll(() => assertPositiveNoteBboxes(page, ".jiwa-sheet svg:not([data-lens]) g.note", 20), {
    timeout: 15_000,
  }).toBeGreaterThanOrEqual(20);
}

async function clickDistinctNote(page: Page, svgSelector: string): Promise<void> {
  const target = page.locator(`${svgSelector} g.measure[data-n="2"] g.note`).first();
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
}

test("Desktop (1440x900): zero default footprint, Command Palette Notasi Angka activation, click selection, playhead, Spotlight parity, and round-trip", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const guard = await attachOfflineGuard(page);
  const httpErrors = await attachHttpFailureCollector(page);

  await page.goto("/?audio=synth");
  await openOdeToJoyDemo(page);
  await assertZeroDefaultHeaderFootprint(page, true);

  // Activate via Command Palette
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("ControlOrMeta+k");
  const paletteInput = page.locator(".jiwa-palette-input");
  await expect(paletteInput).toBeVisible();
  await paletteInput.fill("Notasi Angka");
  await page.getByRole("button", { name: "Notation Lens: Notasi Angka" }).click();

  const lensSvg = page.locator('svg[data-lens="notasi-angka"]').first();
  await expect(lensSvg).toBeVisible({ timeout: 15_000 });
  await expect(lensSvg).toContainText("do = D");
  await assertPositiveNoteBboxes(page, 'svg[data-lens="notasi-angka"] g.note', 20);

  // Click a distinct note in Arrange (bar 2+) and verify selection rect, micro-HUD, and bar readout update
  const barReadout = page.locator(".jiwa-bar-readout");
  await clickDistinctNote(page, 'svg[data-lens="notasi-angka"]');
  await expect(page.locator("svg.jiwa-overlay rect.jiwa-selection-rect").first()).toBeVisible({ timeout: 5_000 });
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Select", { timeout: 5_000 });
  await expect(barReadout).toContainText(/Bar [2-9]|Bar \d{2}/);

  // Start playback and verify playhead renders over notasi-angka sheet, then pause cleanly
  await page.locator('[data-control-group="transport"] button').click();
  await expect(page.locator("svg.jiwa-overlay line.jiwa-playhead").first()).toBeAttached({ timeout: 5_000 });
  await expect
    .poll(() => page.locator('svg.jiwa-overlay line.jiwa-playhead[visibility="visible"]').count(), {
      timeout: 5_000,
    })
    .toBeGreaterThanOrEqual(1);
  await page.locator('[data-control-group="transport"] button').click();

  // Switch to Rehearse and verify Alto Spotlight with 0 extra engraver renders
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
  const rendersBefore = await page.evaluate(() => window.__jiwaMetrics?.verovioRendersOnSpotlight ?? 0);
  await page.locator('.jiwa-voice-pill[data-voice-role="alto"]').click();
  await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "2");

  const opacities = await page.evaluate(() => {
    const s1 = document.querySelector('svg[data-lens="notasi-angka"] g.staff[data-n="1"]');
    const s2 = document.querySelector('svg[data-lens="notasi-angka"] g.staff[data-n="2"]');
    return {
      nonSolo: s1 ? Number(getComputedStyle(s1).opacity) : -1,
      solo: s2 ? Number(getComputedStyle(s2).opacity) : -1,
    };
  });
  expect(opacities.nonSolo).toBeLessThan(0.5);
  expect(opacities.solo).toBeCloseTo(1, 2);

  const rendersAfter = await page.evaluate(() => window.__jiwaMetrics?.verovioRendersOnSpotlight ?? -1);
  expect(rendersAfter).toBe(rendersBefore);
  expect(rendersAfter).toBe(0);

  // Switch back to Western staff via jiwa ▾ View & History menu
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("lens-western-menu-btn").click();
  await expect(page.locator('svg[data-lens="notasi-angka"]')).toHaveCount(0);
  await expect.poll(() => assertPositiveNoteBboxes(page, ".jiwa-sheet svg:not([data-lens]) g.note", 20), {
    timeout: 15_000,
  }).toBeGreaterThanOrEqual(20);

  expect(httpErrors).toEqual([]);
  guard.assertZeroErrors();
});

test("Mobile (390x844): zero default footprint, View & History menu activation, no horizontal overflow, click selection, Spotlight parity, and round-trip", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guard = await attachOfflineGuard(page);
  const httpErrors = await attachHttpFailureCollector(page);

  await page.goto("/?audio=synth");
  await openOdeToJoyDemo(page);
  await assertZeroDefaultHeaderFootprint(page, false);

  // Activate via jiwa ▾ View & History menu (palette button is hidden on mobile)
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("lens-notasi-angka-menu-btn").click();

  const lensSvg = page.locator('svg[data-lens="notasi-angka"]').first();
  await expect(lensSvg).toBeVisible({ timeout: 15_000 });
  await expect(lensSvg).toContainText("do = D");
  await assertPositiveNoteBboxes(page, 'svg[data-lens="notasi-angka"] g.note', 20);

  // Zero horizontal overflow and SVG fits within 390px viewport
  const layout = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.innerWidth + 1);
  const svgBox = await lensSvg.boundingBox();
  expect(svgBox).not.toBeNull();
  expect(svgBox!.width).toBeLessThanOrEqual(390);

  // Click a distinct note in Arrange and verify selection highlight and micro-HUD update
  await clickDistinctNote(page, 'svg[data-lens="notasi-angka"]');
  await expect(page.locator("svg.jiwa-overlay rect.jiwa-selection-rect").first()).toBeVisible({ timeout: 5_000 });
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Select", { timeout: 5_000 });

  // Switch to Rehearse, tap Alto Spotlight pill, verify 0 extra engraver renders
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
  await page.locator('.jiwa-voice-pill[data-voice-role="alto"]').click();
  await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "2");
  const spotRenders = await page.evaluate(() => window.__jiwaMetrics?.verovioRendersOnSpotlight ?? -1);
  expect(spotRenders).toBe(0);

  // Switch back to Western staff via jiwa ▾ View & History menu
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("lens-western-menu-btn").click();
  await expect(page.locator('svg[data-lens="notasi-angka"]')).toHaveCount(0);
  await expect.poll(() => assertPositiveNoteBboxes(page, ".jiwa-sheet svg:not([data-lens]) g.note", 20), {
    timeout: 15_000,
  }).toBeGreaterThanOrEqual(20);

  expect(httpErrors).toEqual([]);
  guard.assertZeroErrors();
});
