import { expect, test, type Page } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const BUILT_CHUNK_RE = /\/assets\/([^/?]+\.js)(?:\?|$)/;

interface TrackedSession {
  hasChunk(prefix: string): boolean;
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
    assertZeroErrors(): void {
      offlineGuard.assertZeroErrors();
      expect(httpErrors).toEqual([]);
    },
  };
}

async function assertHeaderAndNoOverflow(page: Page): Promise<void> {
  const header = page.locator(".jiwa-header");
  await header.waitFor({ state: "visible", timeout: 20_000 });
  const headerBox = await header.boundingBox();
  expect(headerBox).not.toBeNull();
  expect(headerBox!.height).toBeLessThanOrEqual(40);
  expect(await page.locator(".jiwa-header .jiwa-header-control").count()).toBeLessThanOrEqual(6);

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
}

async function waitForStudioHome(page: Page): Promise<void> {
  await page.locator('[data-testid="studio-home"]').waitFor({ state: "visible", timeout: 20_000 });
  await expect(page.locator(".jiwa-boot-loader")).toHaveCount(0);
  await expect(page.locator(".jiwa-sheet")).toBeHidden();
}

async function waitForOdeToJoyEngraved(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="studio-home"]')).toBeHidden();
  await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 20_000 });
  await expect(page.locator('[data-testid="score-header-title"]')).toHaveText("Ode to Joy");
  await expect(page.locator('[data-testid="score-header-composer"]')).toHaveText("Ludwig van Beethoven");
  expect(await page.locator(".jiwa-page svg g.measure").count()).toBeGreaterThanOrEqual(16);

  const notes = page.locator(".jiwa-page svg g.note");
  await notes.first().waitFor({ state: "visible", timeout: 20_000 });
  expect(await notes.count()).toBeGreaterThanOrEqual(60);

  const firstBox = await notes.first().boundingBox();
  const lastBox = await notes.last().boundingBox();
  expect(firstBox!.width).toBeGreaterThan(0);
  expect(firstBox!.height).toBeGreaterThan(0);
  expect(lastBox!.width).toBeGreaterThan(0);
  expect(lastBox!.height).toBeGreaterThan(0);
}

async function assertProductFirstHeroAndDualCtas(page: Page): Promise<void> {
  const title = page.locator(".jiwa-hero-title");
  await expect(title).toBeVisible();
  await expect(title).toHaveText("Choral & ensemble notation, alive in your browser.");
  await expect(title).not.toHaveText("Ode to Joy");
  const subtitle = page.locator(".jiwa-hero-subtitle");
  await expect(subtitle).toBeVisible();
  await expect(subtitle).toContainText(/musicians/i);
  await expect(subtitle).toContainText(/MCP/i);
  await expect(subtitle).toContainText(/agent/i);
  await expect(page.locator(".jiwa-hero-eyebrow")).toHaveCount(0);

  const getStarted = page.locator('[data-testid="hero-get-started-btn"]');
  const tryDemo = page.locator('[data-testid="hero-open-score-btn"]');
  await expect(getStarted).toBeVisible();
  await expect(getStarted).toHaveText("Get Started");
  await expect(tryDemo).toBeVisible();
  await expect(tryDemo).toHaveText("Try Ode to Joy");
  const [startBox, demoBox] = await Promise.all([getStarted.boundingBox(), tryDemo.boundingBox()]);
  expect(startBox).not.toBeNull();
  expect(demoBox).not.toBeNull();
  expect(startBox!.height).toBeGreaterThanOrEqual(44);
  expect(demoBox!.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(startBox!.height - demoBox!.height)).toBeLessThanOrEqual(1);
}

async function waitForBlankSatbEngraved(page: Page): Promise<void> {
  await expect(page.locator('[data-testid="studio-home"]')).toBeHidden({ timeout: 20_000 });
  await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 20_000 });
  const headerTitle = page.locator('[data-testid="score-header-title"]');
  await expect(headerTitle).toBeVisible();
  await expect(headerTitle).not.toContainText("Ode to Joy");
  const measures = page.locator(".jiwa-page svg g.measure");
  await measures.first().waitFor({ state: "visible", timeout: 20_000 });
  expect(await measures.count()).toBeGreaterThanOrEqual(4);
  const glyphs = page.locator(".jiwa-page svg g.mRest, .jiwa-page svg g.rest, .jiwa-page svg g.note");
  await glyphs.first().waitFor({ state: "visible", timeout: 20_000 });
  expect(await glyphs.count()).toBeGreaterThanOrEqual(16);
  const [firstBox, lastBox] = await Promise.all([glyphs.first().boundingBox(), glyphs.last().boundingBox()]);
  for (const box of [firstBox, lastBox]) {
    expect(box!.width).toBeGreaterThan(0);
    expect(box!.height).toBeGreaterThan(0);
  }
}

async function assertAudioVisualizerCanvas(page: Page, expectedMode: "ambient" | "live" | "reduced"): Promise<void> {
  const viz = page.locator('[data-testid="hero-audio-viz"]');
  await viz.waitFor({ state: "visible", timeout: 20_000 });
  await expect(viz).toHaveAttribute("data-viz-active", expectedMode);
  const [box, innerWidth] = await Promise.all([viz.boundingBox(), page.evaluate(() => window.innerWidth)]);
  expect(box).not.toBeNull();
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(innerWidth + 1);
  await expect.poll(
    () => viz.evaluate((el) => (el as HTMLCanvasElement).width > 0 && (el as HTMLCanvasElement).height > 0),
    { timeout: 5_000 },
  ).toBe(true);
}

async function assertVoiceFlowStageGeometry(page: Page): Promise<void> {
  const svg = page.locator('[data-testid="hero-voice-flow-svg"]');
  await svg.waitFor({ state: "visible", timeout: 20_000 });
  const svgBox = await svg.boundingBox();
  const innerWidth = await page.evaluate(() => window.innerWidth);
  expect(svgBox).not.toBeNull();
  expect(svgBox!.width).toBeGreaterThan(0);
  expect(svgBox!.height).toBeGreaterThan(0);
  expect(svgBox!.x + svgBox!.width).toBeLessThanOrEqual(innerWidth + 1);

  const conduits = svg.locator(".jiwa-flow-conduit");
  await expect(conduits).toHaveCount(4);
  for (let i = 0; i < 4; i++) {
    const box = await conduits.nth(i).boundingBox();
    expect(box, `conduit[${i}]`).not.toBeNull();
    expect(box!.width, `conduit[${i}].width`).toBeGreaterThan(0);
    expect(box!.height, `conduit[${i}].height`).toBeGreaterThan(0);
  }

  const staves = svg.locator(".jiwa-flow-staff");
  await expect(staves).toHaveCount(4);
  const roles = await staves.evaluateAll((els) => els.map((el) => el.getAttribute("data-voice")));
  expect(roles).toEqual(["soprano", "alto", "tenor", "bass"]);
  for (let i = 0; i < 4; i++) {
    const box = await staves.nth(i).boundingBox();
    expect(box, `staff[${i}]`).not.toBeNull();
    expect(box!.width, `staff[${i}].width`).toBeGreaterThan(0);
    expect(box!.height, `staff[${i}].height`).toBeGreaterThan(0);
  }
}

async function assertSpotlightContrast(
  page: Page,
  activeRole: "soprano" | "alto" | "tenor" | "bass",
): Promise<void> {
  const roles = ["soprano", "alto", "tenor", "bass"] as const;
  await expect.poll(async () => {
    const opacities = await page
      .locator('[data-testid="hero-voice-flow-svg"] .jiwa-flow-staff')
      .evaluateAll((els) => {
        const map: Record<string, number> = {};
        for (const el of els) {
          const role = el.getAttribute("data-voice");
          if (role) map[role] = Number.parseFloat(getComputedStyle(el).opacity);
        }
        return map;
      });
    const activeOk = (opacities[activeRole] ?? 0) >= 0.99;
    const othersOk = roles
      .filter((r) => r !== activeRole)
      .every((r) => (opacities[r] ?? 1) <= 0.35);
    return activeOk && othersOk;
  }, { timeout: 5_000 }).toBe(true);
}

test.describe("Studio Home landing, real Ode to Joy hero audition & dual-viewport E2E", () => {
  test("1. desktop bare / renders Studio Home with grouped cards, zero hymn copy, and lazy isolation", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    await assertHeaderAndNoOverflow(page);
    await assertProductFirstHeroAndDualCtas(page);
    await assertAudioVisualizerCanvas(page, "ambient");
    await assertVoiceFlowStageGeometry(page);

    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).toContain("Ode to Joy");
    expect(bodyText).toContain("Ludwig van Beethoven");
    expect(bodyText).not.toMatch(/Abide With Me|W\. H\. Monk/i);

    const templateButtons = page.locator('[data-testid="studio-home-templates"] button');
    await expect(templateButtons).toHaveCount(6);
    await expect(templateButtons).toHaveText([
      "SATB Choir",
      "SSAATTBB 8-Part",
      "SATB + Piano",
      "Single Melody",
      "String Quartet",
      "Clarinet + Piano",
    ]);
    await expect(page.locator('[data-testid="studio-home-import"] [data-testid="empty-import-musicxml-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="studio-home-import"] [data-testid="empty-import-json-btn"]')).toBeVisible();
    await expect(page.locator('[data-testid="studio-home-agent"] [data-testid="hero-connect-agent-btn"]')).toBeVisible();

    // Background Verovio WASM warmup on bare / is intentional (editorShell.ts); feature chunks stay lazy.
    expect(session.hasChunk("arrange-")).toBe(false);
    expect(session.hasChunk("agent-")).toBe(false);
    session.assertZeroErrors();
  });

  test("2. real 16-bar Ode to Joy audition toggles S/A/T/B spotlights and opens engraved score in 1 click", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    await assertAudioVisualizerCanvas(page, "ambient");

    const flowSvg = page.locator('[data-testid="hero-voice-flow-svg"]');
    await expect(flowSvg).toHaveAttribute("data-playing", "false");

    const playBtn = page.locator('[data-testid="hero-play-btn"]');
    await playBtn.click();
    await expect(playBtn).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
    await expect(flowSvg).toHaveAttribute("data-playing", "true");
    await assertAudioVisualizerCanvas(page, "live");

    const playAnimNames = await flowSvg.evaluate((el) => ({
      pulse: getComputedStyle(el.querySelector(".jiwa-flow-pulse")!).animationName,
      playhead: getComputedStyle(el.querySelector(".jiwa-flow-playhead")!).animationName,
    }));
    expect(playAnimNames.pulse).not.toBe("none");
    expect(playAnimNames.pulse).toBe("jiwa-flow-pulse-play");
    expect(playAnimNames.playhead).toBe("jiwa-flow-playhead-sweep");

    const sopranoBtn = page.locator('[data-testid="hero-audition-soprano"]');
    const bassBtn = page.locator('[data-testid="hero-audition-bass"]');
    await sopranoBtn.click();
    await expect(sopranoBtn).toHaveAttribute("aria-pressed", "true");
    await expect(bassBtn).toHaveAttribute("aria-pressed", "false");
    await expect(flowSvg).toHaveAttribute("data-spotlight", "soprano");
    await assertSpotlightContrast(page, "soprano");

    await flowSvg.locator('.jiwa-flow-staff[data-voice="bass"]').click();
    await expect(bassBtn).toHaveAttribute("aria-pressed", "true");
    await expect(sopranoBtn).toHaveAttribute("aria-pressed", "false");
    await expect(flowSvg).toHaveAttribute("data-spotlight", "bass");
    await assertSpotlightContrast(page, "bass");

    await playBtn.click();
    await expect(playBtn).toHaveAttribute("aria-pressed", "false");
    await expect(flowSvg).toHaveAttribute("data-playing", "false");
    await expect(page.locator('[data-testid="hero-audio-viz"]')).toHaveAttribute("data-viz-active", "ambient");

    await page.locator('[data-testid="hero-open-score-btn"]').click();
    await waitForOdeToJoyEngraved(page);
    session.assertZeroErrors();
  });

  test("3. Return to Studio Home via File Menu and Cmd+K respects dirty-discard confirmation", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    await page.locator('[data-testid="hero-open-score-btn"]').click();
    await waitForOdeToJoyEngraved(page);

    // Clean return via File Menu
    await page.getByRole("button", { name: "jiwa ▾" }).click();
    await page.locator('[data-testid="studio-home-menu-btn"]').click();
    await waitForStudioHome(page);

    // Re-open, dirty the score, cancel discard -> stays on score, then accept -> returns home
    await page.locator('[data-testid="hero-open-score-btn"]').click();
    await waitForOdeToJoyEngraved(page);
    await page.locator(".jiwa-sheet").click({ position: { x: 120, y: 120 } });
    await page.keyboard.press("n");
    await page.keyboard.press("c");
    await expect(page.locator(".jiwa-dirty-dot")).toBeVisible();

    page.once("dialog", (dialog) => dialog.dismiss());
    await page.getByRole("button", { name: "jiwa ▾" }).click();
    await page.locator('[data-testid="studio-home-menu-btn"]').click();
    await expect(page.locator(".jiwa-sheet")).toBeVisible();
    await expect(page.locator('[data-testid="studio-home"]')).toBeHidden();

    page.once("dialog", (dialog) => dialog.accept());
    await page.keyboard.press("ControlOrMeta+k");
    await page.locator(".jiwa-palette-input").fill("Studio Home");
    await page.locator(".jiwa-palette-input").press("Enter");
    await waitForStudioHome(page);

    session.assertZeroErrors();
  });

  test("4. score-optional MCP onboarding opens directly on MCP tab, runs live self-test, and guards BYOK", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    expect(session.hasChunk("agent-")).toBe(false);

    await page.locator('[data-testid="hero-connect-agent-btn"]').click();
    await page.locator('[data-testid="agent-modal"]').waitFor({ state: "visible", timeout: 20_000 });
    expect(session.hasChunk("agent-")).toBe(true);

    await expect(page.locator('[data-testid="agent-tab-mcp"]')).toHaveAttribute("aria-selected", "true");
    await expect(page.locator('[data-testid="agent-panel-mcp"]')).toBeVisible();

    await page.locator('[data-testid="agent-mcp-selftest-btn"]').click();
    const statusText = page.locator('[data-testid="agent-mcp-selftest-status"]');
    await expect(statusText).toContainText(/tools ready\./, { timeout: 20_000 });
    expect(await page.locator('[data-testid="agent-mcp-selftest-tools"] li').count()).toBeGreaterThanOrEqual(7);

    await page.locator('[data-testid="agent-tab-byok"]').click();
    await expect(page.locator('[data-testid="agent-byok-send-btn"]')).toBeDisabled();
    await expect(page.locator('[data-testid="agent-studio-status"]')).toContainText("Open or create a score first");

    session.assertZeroErrors();
  });

  test("5. #s=1... shared rehearsal link bypasses Studio Home with zero arrange/agent/modals chunks", async ({ page, context }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const senderSession = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    await page.locator('[data-testid="hero-open-score-btn"]').click();
    await waitForOdeToJoyEngraved(page);
    await page.locator('[data-testid="share-trigger"]').click();
    await page.locator('[data-testid="share-sheet"]').waitFor({ state: "visible" });
    await page.locator('[data-testid="share-copy-full"]').click();
    const shareUrl = await page.locator('[data-testid="share-last-link"]').innerText();
    const hashIdx = shareUrl.indexOf("#s=1");
    expect(hashIdx).toBeGreaterThanOrEqual(0);
    const hash = shareUrl.slice(hashIdx).trim();
    senderSession.assertZeroErrors();

    const receiver = await context.newPage();
    await receiver.setViewportSize({ width: 1440, height: 900 });
    const recvSession = await attachTrackedSession(receiver);

    await receiver.goto(`/${hash}`);
    await receiver.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 20_000 });
    await receiver.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 20_000 });
    await expect(receiver.locator('[data-testid="studio-home"]')).toHaveCount(0);
    await expect(receiver.locator(".jiwa-page svg g.note").first()).toBeVisible({ timeout: 20_000 });
    expect(await receiver.locator(".jiwa-page svg g.note").count()).toBeGreaterThanOrEqual(60);

    expect(recvSession.hasChunk("arrange-")).toBe(false);
    expect(recvSession.hasChunk("agent-")).toBe(false);
    expect(recvSession.hasChunk("modals-")).toBe(false);
    recvSession.assertZeroErrors();
    await receiver.close();
  });

  test("6. mobile 390x844 Studio Home & #s= shared-link parity with touch targets and zero overflow", async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileSession = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    await assertHeaderAndNoOverflow(page);
    await assertAudioVisualizerCanvas(page, "ambient");
    await assertVoiceFlowStageGeometry(page);

    for (const sel of [
      '[data-testid="hero-get-started-btn"]',
      '[data-testid="hero-play-btn"]',
      '[data-testid="hero-audition-soprano"]',
      '[data-testid="hero-open-score-btn"]',
      '[data-testid="hero-connect-agent-btn"]',
    ]) {
      const box = await page.locator(sel).boundingBox();
      expect(box, sel).not.toBeNull();
      expect(box!.height, sel).toBeGreaterThanOrEqual(44);
    }
    mobileSession.assertZeroErrors();

    // Generate valid #s=1 link on desktop page, then open in fresh mobile context
    const genPage = await context.newPage();
    await genPage.setViewportSize({ width: 1280, height: 800 });
    await genPage.goto("/?preset=satb-choir");
    await genPage.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 20_000 });
    await genPage.locator('[data-testid="share-trigger"]').click();
    await genPage.locator('[data-testid="share-copy-full"]').click();
    const shareUrl = await genPage.locator('[data-testid="share-last-link"]').innerText();
    const hash = shareUrl.slice(shareUrl.indexOf("#s=1")).trim();
    await genPage.close();

    const recvMobile = await context.newPage();
    await recvMobile.setViewportSize({ width: 390, height: 844 });
    const recvSession = await attachTrackedSession(recvMobile);

    await recvMobile.goto(`/${hash}`);
    await recvMobile.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 20_000 });
    await assertHeaderAndNoOverflow(recvMobile);
    await expect(recvMobile.locator('[data-testid="studio-home"]')).toHaveCount(0);
    expect(recvSession.hasChunk("arrange-")).toBe(false);
    expect(recvSession.hasChunk("agent-")).toBe(false);
    expect(recvSession.hasChunk("modals-")).toBe(false);
    recvSession.assertZeroErrors();
    await recvMobile.close();
  });

  test("7. prefers-reduced-motion disables flow animations while preserving static spotlight contrast", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    await assertAudioVisualizerCanvas(page, "reduced");
    await assertVoiceFlowStageGeometry(page);

    const flowSvg = page.locator('[data-testid="hero-voice-flow-svg"]');
    const idlePulseAnim = await flowSvg.locator(".jiwa-flow-pulse").first().evaluate(
      (el) => getComputedStyle(el).animationName,
    );
    expect(idlePulseAnim).toBe("none");

    await page.locator('[data-testid="hero-play-btn"]').click();
    await expect(flowSvg).toHaveAttribute("data-playing", "true", { timeout: 20_000 });
    await expect(page.locator('[data-testid="hero-audio-viz"]')).toHaveAttribute("data-viz-active", "reduced");
    const playingAnims = await flowSvg.evaluate((el) => ({
      pulse: getComputedStyle(el.querySelector(".jiwa-flow-pulse")!).animationName,
      playhead: getComputedStyle(el.querySelector(".jiwa-flow-playhead")!).animationName,
      ripple: getComputedStyle(el.querySelector(".jiwa-flow-ripple")!).animationName,
    }));
    expect(playingAnims.pulse).toBe("none");
    expect(playingAnims.playhead).toBe("none");
    expect(playingAnims.ripple).toBe("none");

    await page.locator('[data-testid="hero-audition-soprano"]').click();
    await expect(flowSvg).toHaveAttribute("data-spotlight", "soprano");
    await expect(page.locator('[data-testid="hero-audio-viz"]')).toHaveAttribute("data-viz-active", "reduced");
    await assertSpotlightContrast(page, "soprano");

    session.assertZeroErrors();
  });

  test("8. Get Started CTA opens a fresh engraved SATB Choir score in 1 click", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const session = await attachTrackedSession(page);

    await page.goto("/");
    await waitForStudioHome(page);
    // Background Verovio WASM warmup on bare / is intentional (editorShell.ts); feature chunks stay lazy.
    expect(session.hasChunk("arrange-")).toBe(false);
    expect(session.hasChunk("agent-")).toBe(false);

    await page.locator('[data-testid="hero-get-started-btn"]').click();
    await waitForBlankSatbEngraved(page);
    await assertHeaderAndNoOverflow(page);
    session.assertZeroErrors();
  });
});
