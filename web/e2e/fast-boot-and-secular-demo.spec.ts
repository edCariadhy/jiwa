import { expect, test, type Page } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const IMMUTABLE_CACHE_NAME = "jiwa-immutable-assets-v1";
const CORE_WASM_VERSIONED_RE = /\/jiwa-core\.wasm\?v=(?!dev$)[0-9a-zA-Z_-]+/;
const VEROVIO_WASM_VERSIONED_RE = /\/verovio-wasm\.wasm\?v=(?!dev$)[0-9a-zA-Z_-]+/;
const ODE_DEMO_VERSIONED_RE = /\/demos\/ode-to-joy\.jiwa\.json\?v=(?!dev$)[0-9a-zA-Z_-]+/;
const BUILT_CHUNK_RE = /\/assets\/([^/?]+\.js)(?:\?|$)/;
const ARRANGE_OR_AGENT_VISIBLE_SELECTOR =
  '[data-testid="arrange-left-dock"]:visible, [data-testid="arrange-right-inspector"]:visible, [data-testid="agent-modal"]:visible';

interface TrackedSession {
  hasChunk(prefix: string): boolean;
  getChunks(): readonly string[];
  assertZeroErrors(): void;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function attachTrackedSession(page: Page): Promise<TrackedSession> {
  const offlineGuard = await attachOfflineGuard(page);
  const httpErrors: string[] = [];
  const requestedChunks: string[] = [];

  page.on("response", (response) => {
    if (response.status() >= 400) {
      httpErrors.push(`HTTP ${response.status()}: ${response.url()}`);
    }
  });

  page.on("request", (request) => {
    const match = request.url().match(BUILT_CHUNK_RE);
    if (match?.[1]) {
      requestedChunks.push(match[1]);
    }
  });

  return {
    hasChunk(prefix: string): boolean {
      const pattern = new RegExp(`^${escapeRegExp(prefix)}[^/]+\\.js$`);
      return requestedChunks.some((name) => pattern.test(name));
    },
    getChunks(): readonly string[] {
      return [...requestedChunks];
    },
    assertZeroErrors(): void {
      offlineGuard.assertZeroErrors();
      expect(httpErrors).toEqual([]);
    },
  };
}

async function waitForOdeToJoyReady(page: Page): Promise<void> {
  await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 20_000 });
  await expect(page.locator(".jiwa-boot-loader")).toHaveCount(0);
  await expect(page.locator('[data-testid="score-header-title"]')).toHaveText("Ode to Joy");
  await expect(page.locator('[data-testid="score-header-composer"]')).toHaveText(
    "Ludwig van Beethoven",
  );
  const notes = page.locator(".jiwa-page svg g.note");
  await notes.first().waitFor({ state: "visible", timeout: 20_000 });
  expect(await notes.count()).toBeGreaterThanOrEqual(60);
}

async function assertHeaderAndNoOverflow(page: Page): Promise<void> {
  const header = page.locator(".jiwa-header");
  await header.waitFor({ state: "visible", timeout: 20_000 });
  const headerBox = await header.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(headerBox!.height).toBeLessThanOrEqual(40);
  const controlCount = await page.locator(".jiwa-header .jiwa-header-control").count();
  expect(controlCount).toBeLessThanOrEqual(6);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

async function assertPositiveNoteBBoxes(page: Page): Promise<void> {
  const notes = page.locator(".jiwa-page svg g.note");
  const count = await notes.count();
  expect(count).toBeGreaterThanOrEqual(1);

  const firstBox = await notes.first().boundingBox();
  expect(firstBox).not.toBeNull();
  expect(firstBox!.width).toBeGreaterThan(0);
  expect(firstBox!.height).toBeGreaterThan(0);

  const lastBox = await notes.last().boundingBox();
  expect(lastBox).not.toBeNull();
  expect(lastBox!.width).toBeGreaterThan(0);
  expect(lastBox!.height).toBeGreaterThan(0);
}

async function assertNoArrangeOrAgentNodes(page: Page): Promise<void> {
  await expect(page.locator(ARRANGE_OR_AGENT_VISIBLE_SELECTOR)).toHaveCount(0);
}

async function assertMobileRehearseTapTargets(page: Page): Promise<void> {
  const buttons = page.locator(".jiwa-rehearse-dock .jiwa-mobile-tap:visible");
  const count = await buttons.count();
  expect(count).toBeGreaterThanOrEqual(4);

  for (let i = 0; i < count; i += 1) {
    const box = await buttons.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThanOrEqual(44);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  }
}

async function readImmutableCacheUrls(page: Page): Promise<string[]> {
  return page.evaluate(async (cacheName) => {
    if (typeof caches === "undefined") return [];
    const cache = await caches.open(cacheName);
    const keys = await cache.keys();
    return keys.map((req) => req.url);
  }, IMMUTABLE_CACHE_NAME);
}

async function awaitServiceWorkerControlled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    if (!("serviceWorker" in navigator)) return;
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        navigator.serviceWorker.removeEventListener("controllerchange", done);
        resolve();
      };
      navigator.serviceWorker.addEventListener("controllerchange", done);
      setTimeout(done, 2_000);
    });
  });
}

test.describe("Fast-boot secular Ode to Joy demo & dual-viewport E2E", () => {
  test("1. bare / auto-loads 16-bar Ode to Joy demo and removes boot loader", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForOdeToJoyReady(page);
    await assertPositiveNoteBBoxes(page);

    await expect(page.locator('[data-testid="hero-screen"]')).toHaveCount(0);
    expect(await page.locator(".jiwa-page svg g.measure").count()).toBeGreaterThanOrEqual(16);

    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toMatch(/Abide With Me/i);
    expect(bodyText).not.toMatch(/W\. H\. Monk/i);

    session.assertZeroErrors();
  });

  test("2. initial boot skips lazy studio chunks and loads each on demand", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/?audio=synth");
    await waitForOdeToJoyReady(page);

    expect(session.hasChunk("agent-")).toBe(false);
    expect(session.hasChunk("share-stem-")).toBe(false);
    expect(session.hasChunk("timbre-")).toBe(false);
    expect(session.hasChunk("modals-")).toBe(false);

    await page.locator('[data-testid="timbre-trigger"]').click();
    await page.locator('[data-testid="timbre-panel"]').waitFor({ state: "visible" });
    expect(session.hasChunk("timbre-")).toBe(true);
    await page.locator('[data-testid="timbre-close-btn"]').click();

    await page.locator('[data-testid="share-trigger"]').click();
    await page.locator('[data-testid="share-sheet"]').waitFor({ state: "visible" });
    expect(session.hasChunk("share-stem-")).toBe(true);
    await page.locator('[data-testid="share-copy-full"]').click();
    const lastLink = page.locator('[data-testid="share-last-link"]');
    await lastLink.waitFor({ state: "visible" });
    expect(await lastLink.getAttribute("data-url")).toContain("#s=");
    await page.locator('[data-testid="share-close-btn"]').click();

    await page.locator('[data-testid="agent-bridge-btn"]').click();
    await page.locator('[data-testid="agent-modal"]').waitFor({ state: "visible" });
    expect(session.hasChunk("agent-")).toBe(true);
    await page.locator('[data-testid="agent-modal-close-btn"]').click();

    await page.locator('button[title="Keyboard Shortcuts"]').click();
    await page
      .getByRole("dialog", { name: "Keyboard Shortcuts" })
      .locator(".jiwa-modal")
      .waitFor({ state: "visible" });
    expect(session.hasChunk("modals-")).toBe(true);
    await page.keyboard.press("Escape");

    session.assertZeroErrors();
  });

  test("3. immutable Cache API and Service Worker persist WASM and Ode to Joy demo", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/?audio=synth");
    await waitForOdeToJoyReady(page);

    await expect
      .poll(async () => (await readImmutableCacheUrls(page)).some((u) => CORE_WASM_VERSIONED_RE.test(u)), {
        timeout: 10_000,
      })
      .toBe(true);
    await expect
      .poll(async () => (await readImmutableCacheUrls(page)).some((u) => VEROVIO_WASM_VERSIONED_RE.test(u)), {
        timeout: 10_000,
      })
      .toBe(true);

    await awaitServiceWorkerControlled(page);
    await page.reload();
    await waitForOdeToJoyReady(page);
    await assertPositiveNoteBBoxes(page);

    await expect
      .poll(async () => {
        const urls = await readImmutableCacheUrls(page);
        return (
          urls.some((u) => CORE_WASM_VERSIONED_RE.test(u)) &&
          urls.some((u) => ODE_DEMO_VERSIONED_RE.test(u))
        );
      }, { timeout: 10_000 })
      .toBe(true);

    await page.reload();
    await waitForOdeToJoyReady(page);
    session.assertZeroErrors();
  });

  test("4. mobile #s= rehearsal link downloads zero arrange/agent chunks and enforces airgap", async ({
    browser,
  }) => {
    const setupContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    let rehearsalHash = "";
    try {
      const setupPage = await setupContext.newPage();
      await setupPage.goto("/?audio=synth");
      await waitForOdeToJoyReady(setupPage);
      await setupPage.locator('[data-testid="share-trigger"]').click();
      await setupPage.locator('[data-testid="share-sheet"]').waitFor({ state: "visible" });
      await setupPage.locator('[data-testid="share-copy-full"]').click();
      const lastLink = setupPage.locator('[data-testid="share-last-link"]');
      await lastLink.waitFor({ state: "visible" });
      const dataUrl = await lastLink.getAttribute("data-url");
      expect(dataUrl).toBeTruthy();
      rehearsalHash = new URL(dataUrl!).hash;
      expect(rehearsalHash.startsWith("#s=")).toBe(true);
    } finally {
      await setupContext.close();
    }

    const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      const mobilePage = await mobileContext.newPage();
      const session = await attachTrackedSession(mobilePage);

      await mobilePage.goto(`/?audio=synth${rehearsalHash}`);
      await mobilePage.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 20_000 });
      await expect(mobilePage.locator(".jiwa-boot-loader")).toHaveCount(0);
      const notes = mobilePage.locator(".jiwa-page svg g.note");
      await notes.first().waitFor({ state: "visible", timeout: 20_000 });
      expect(await notes.count()).toBeGreaterThanOrEqual(60);

      expect(session.hasChunk("arrange-"), `chunks=${session.getChunks().join(",")}`).toBe(false);
      expect(session.hasChunk("agent-")).toBe(false);
      expect(session.hasChunk("share-stem-")).toBe(false);
      expect(session.hasChunk("timbre-")).toBe(false);
      expect(session.hasChunk("modals-")).toBe(false);

      await assertNoArrangeOrAgentNodes(mobilePage);
      await assertHeaderAndNoOverflow(mobilePage);
      await assertPositiveNoteBBoxes(mobilePage);
      await assertMobileRehearseTapTargets(mobilePage);

      session.assertZeroErrors();
    } finally {
      await mobileContext.close();
    }
  });

  test("5. desktop 1440x900 parity and interactive editing + playback smoke", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/?audio=synth");
    await waitForOdeToJoyReady(page);
    await assertHeaderAndNoOverflow(page);
    await assertPositiveNoteBBoxes(page);

    await page.getByRole("button", { name: "jiwa ▾" }).click();
    await page.locator(".jiwa-dropdown-menu button", { hasText: "New: Single Melody" }).click();
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("c");
    await page.locator(".jiwa-page svg g.note").first().waitFor({ state: "visible", timeout: 10_000 });
    await assertPositiveNoteBBoxes(page);

    const playBtn = page.locator('[data-control-group="transport"] button');
    await page.keyboard.press("Space");
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(200);
    await page.keyboard.press("Space");
    await expect(playBtn).toHaveAttribute("aria-pressed", "false");

    session.assertZeroErrors();
  });

  test("6. mobile 390x844 bare-URL parity, arrange-dock airgap, and rehearse tap targets", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const session = await attachTrackedSession(page);

    await page.goto("/?audio=synth");
    await waitForOdeToJoyReady(page);
    await assertHeaderAndNoOverflow(page);
    await assertPositiveNoteBBoxes(page);
    await assertNoArrangeOrAgentNodes(page);

    await page.getByRole("button", { name: /^Rehearse/ }).click();
    await page.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 10_000 });
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
    await assertMobileRehearseTapTargets(page);

    session.assertZeroErrors();
  });
});
