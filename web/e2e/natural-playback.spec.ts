import { expect, type Locator, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

interface NetworkTracker {
  readonly okUrls: string[];
  readonly httpErrors: string[];
  readonly assertNoHttpErrors: () => void;
  readonly hasOk: (pattern: RegExp) => boolean;
}

const STUDIO_BANK_RE = /\/audio\/studio-bank\.json$/;
const CHOIR_WAV_RE = /\/audio\/studio\/choir-[^?]+\.wav\?v=[0-9a-f]{64}$/;
const STRINGS_WAV_RE = /\/audio\/studio\/strings-[^?]+\.wav\?v=[0-9a-f]{64}$/;
const WOODWINDS_WAV_RE = /\/audio\/studio\/woodwinds-[^?]+\.wav\?v=[0-9a-f]{64}$/;
const ANY_STUDIO_WAV_RE = /\/audio\/studio\/[^?]+\.wav\?v=[0-9a-f]{64}$/;
const HALL_IR_RE = /\/audio\/studio\/ir-concert-hall\.wav\?v=[0-9a-f]{64}$/;

function trackLocalResponses(page: Page): NetworkTracker {
  const okUrls: string[] = [];
  const httpErrors: string[] = [];
  page.on("response", (res) => {
    const url = res.url();
    if (!url.startsWith("http://127.0.0.1") && !url.startsWith("http://localhost")) return;
    if (res.status() >= 400) {
      httpErrors.push(`HTTP ${res.status()} ${url}`);
    } else if (res.status() === 200) {
      okUrls.push(url);
    }
  });
  return {
    okUrls,
    httpErrors,
    assertNoHttpErrors() {
      expect(httpErrors).toEqual([]);
    },
    hasOk(pattern: RegExp) {
      return okUrls.some((url) => pattern.test(url));
    },
  };
}

async function assertPositiveBBox(locator: Locator, label: string, minCount = 1): Promise<void> {
  await expect.poll(async () => locator.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(minCount);
  const firstBox = await locator.first().boundingBox();
  expect(firstBox && firstBox.width > 0 && firstBox.height > 0, `${label} positive bbox`).toBe(true);
}

async function openAbideDemo(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
  await expect(page.locator(".jiwa-micro-hud")).toBeVisible({ timeout: 15_000 });
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "demo g.note", 20);
}

async function openTimbreAndGetQualitySelect(page: Page): Promise<Locator> {
  await page.getByTestId("timbre-trigger").click();
  await expect(page.getByTestId("timbre-panel")).toBeVisible();
  const select = page.getByTestId("playback-quality-select");
  await expect(select).toBeVisible();
  return select;
}

async function assertHeaderDetoxGeometry(page: Page, viewportLabel: string): Promise<void> {
  const headerBox = await page.locator(".jiwa-header").boundingBox();
  expect(headerBox && headerBox.height <= 40, `${viewportLabel} header height <= 40px (got ${headerBox?.height})`).toBe(true);
  const controlCount = await page.locator(".jiwa-header .jiwa-header-control").count();
  expect(controlCount, `${viewportLabel} header control groups <= 6`).toBeLessThanOrEqual(6);
  const transportCount = await page.locator('[data-control-group="transport"] button').count();
  expect(transportCount, `${viewportLabel} transport button count === 1`).toBe(1);
}

test("NPU-03.1: Abide With Me choir demo switches Fast Offline <-> Studio Samples before and during active playback", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  const net = trackLocalResponses(page);

  await openAbideDemo(page, "/");
  const qualitySelect = await openTimbreAndGetQualitySelect(page);
  await expect(qualitySelect).toHaveValue("fast-offline");

  await qualitySelect.selectOption("studio-samples");
  await expect(qualitySelect).toHaveValue("studio-samples");

  const playBtn = page.locator('[data-control-group="transport"] button');
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await expect.poll(() => net.hasOk(STUDIO_BANK_RE), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => net.hasOk(CHOIR_WAV_RE), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => net.hasOk(HALL_IR_RE), { timeout: 10_000 }).toBe(true);

  await qualitySelect.selectOption("fast-offline");
  await expect(qualitySelect).toHaveValue("fast-offline");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await qualitySelect.selectOption("studio-samples");
  await expect(qualitySelect).toHaveValue("studio-samples");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");

  net.assertNoHttpErrors();
  guard.assertZeroErrors();
});

test("NPU-03.2: Orchestral presets (string-quartet & clarinet-piano) fetch cache-busted studio WAVs and toggle live", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  const net = trackLocalResponses(page);

  // String Quartet
  await page.goto("/?preset=string-quartet");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
  await expect.poll(async () => page.locator(".jiwa-page svg g.measure >> nth=0 >> g.staff").count(), { timeout: 10_000 }).toBe(4);
  await page.locator(".jiwa-sheet").focus();
  for (const key of ["c", "e", "g", "a"]) {
    await page.keyboard.press(key);
  }
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "string-quartet g.note", 4);

  let qualitySelect = await openTimbreAndGetQualitySelect(page);
  await qualitySelect.selectOption("studio-samples");
  let playBtn = page.locator('[data-control-group="transport"] button');
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => net.hasOk(STRINGS_WAV_RE), { timeout: 10_000 }).toBe(true);

  await qualitySelect.selectOption("fast-offline");
  await expect(qualitySelect).toHaveValue("fast-offline");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");

  // Clarinet + Piano
  await page.goto("/?preset=clarinet-piano");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", { timeout: 15_000 });
  await page.locator(".jiwa-sheet").focus();
  for (const key of ["c", "d", "e"]) {
    await page.keyboard.press(key);
  }
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "clarinet-piano g.note", 3);

  qualitySelect = await openTimbreAndGetQualitySelect(page);
  await qualitySelect.selectOption("studio-samples");
  playBtn = page.locator('[data-control-group="transport"] button');
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => net.hasOk(WOODWINDS_WAV_RE), { timeout: 10_000 }).toBe(true);
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");

  net.assertNoHttpErrors();
  guard.assertZeroErrors();
});

test("NPU-03.3: ?audio=studio cold boot loads studio bank and ?audio=synth locks fast-offline with zero studio fetches", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  const studioNet = trackLocalResponses(page);

  await openAbideDemo(page, "/?audio=studio");
  const studioSelect = await openTimbreAndGetQualitySelect(page);
  await expect(studioSelect).toHaveValue("studio-samples");

  const playBtn = page.locator('[data-control-group="transport"] button');
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => studioNet.hasOk(STUDIO_BANK_RE), { timeout: 10_000 }).toBe(true);
  await expect.poll(() => studioNet.hasOk(ANY_STUDIO_WAV_RE), { timeout: 10_000 }).toBe(true);
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "false");
  studioNet.assertNoHttpErrors();

  // ?audio=synth lock
  const synthStudioRequests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/audio/studio-bank.json") || url.includes("/audio/studio/")) {
      synthStudioRequests.push(url);
    }
  });

  await openAbideDemo(page, "/?audio=synth");
  const synthSelect = await openTimbreAndGetQualitySelect(page);
  await expect(synthSelect).toHaveValue("fast-offline");

  await synthSelect.selectOption("studio-samples");
  await expect(synthSelect).toHaveValue("fast-offline");

  const synthPlayBtn = page.locator('[data-control-group="transport"] button');
  await synthPlayBtn.click();
  await expect(synthPlayBtn).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(300);
  await synthPlayBtn.click();
  await expect(synthPlayBtn).toHaveAttribute("aria-pressed", "false");

  expect(synthStudioRequests).toEqual([]);
  guard.assertZeroErrors();
});

test("NPU-03.4: Read-only #s= rehearsal link keeps quality toggle enabled and preserves Chrome header detox on desktop & mobile", async ({ page }) => {
  const guard = await attachOfflineGuard(page);
  const net = trackLocalResponses(page);

  await page.setViewportSize({ width: 1280, height: 800 });
  await openAbideDemo(page, "/");
  await assertHeaderDetoxGeometry(page, "Desktop 1280x800");

  await page.getByTestId("share-trigger").click();
  await expect(page.getByTestId("share-sheet")).toBeVisible();
  await page.getByTestId("share-copy-full").click();
  const shareUrl = (await page.getByTestId("share-last-link").getAttribute("data-url")) ?? "";
  expect(shareUrl).toContain("#s=");

  await page.goto(shareUrl);
  await page.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 15_000 });
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "rehearsal link g.note", 20);

  const qualitySelect = await openTimbreAndGetQualitySelect(page);
  await expect(page.locator(".jiwa-timbre-readonly")).toBeVisible();
  await expect(page.getByTestId("timbre-preset-select")).toBeDisabled();
  await expect(qualitySelect).toBeEnabled();

  await qualitySelect.selectOption("studio-samples");
  await expect(qualitySelect).toHaveValue("studio-samples");
  await qualitySelect.selectOption("fast-offline");
  await expect(qualitySelect).toHaveValue("fast-offline");
  await assertHeaderDetoxGeometry(page, "Desktop Rehearse 1280x800");

  await page.setViewportSize({ width: 390, height: 844 });
  await assertHeaderDetoxGeometry(page, "Mobile 390x844");

  net.assertNoHttpErrors();
  guard.assertZeroErrors();
});
