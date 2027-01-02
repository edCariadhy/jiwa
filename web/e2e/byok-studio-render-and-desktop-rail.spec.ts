import { expect, test, type Page, type Route } from "@playwright/test";
import { bootSatbEditorOffline, type OfflineSessionGuard } from "./helpers/offlineHarness";

const MOCK_BYOK_URL_PATTERN = "https://mock-studio-render.test/**";
const MOCK_BYOK_ENDPOINT = "https://mock-studio-render.test/v1/render";
const SYNTHETIC_BYOK_KEY = "test-byok-key-9f8e7d6c";
const SYNTHETIC_STYLE_PROMPT =
  "Warm cathedral chamber choir with subtle hall reverb and legato phrasing";
const AD_SCRIPT_PATTERN = /googlesyndication|doubleclick|pagead2/i;
const WAV_DATA_URI_PREFIX = "data:audio/wav;base64,";
const HEADER_HEIGHT_MAX_PX = 40;
const MIN_RENDERED_NOTES = 20;

interface CapturedByokRequest {
  readonly url: string;
  readonly method: string;
  readonly authorization: string;
  readonly wavByteLength: number;
  readonly validWavHeader: boolean;
  readonly violation: string | null;
}

interface ByokMockController {
  install(page: Page): Promise<void>;
  getHitCount(): number;
  getCapturedRequests(): readonly CapturedByokRequest[];
}

interface CleanSessionVerifier {
  assertClean(): void;
}

interface BoxLike {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

class Pcm16WavFixture {
  public readonly byteLength: number;
  private readonly bytes: Uint8Array;
  private constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.byteLength = bytes.byteLength;
  }
  public static createSilent(durationSamples = 2205, sampleRate = 22050): Uint8Array {
    const dataBytes = durationSamples * 2;
    const totalBytes = 44 + dataBytes;
    const buf = new Uint8Array(totalBytes);
    const dv = new DataView(buf.buffer);
    buf.set([0x52, 0x49, 0x46, 0x46], 0);
    dv.setUint32(4, totalBytes - 8, true);
    buf.set([0x57, 0x41, 0x56, 0x45], 8);
    buf.set([0x66, 0x6d, 0x74, 0x20], 12);
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * 2, true);
    dv.setUint16(32, 2, true);
    dv.setUint16(34, 16, true);
    buf.set([0x64, 0x61, 0x74, 0x61], 36);
    dv.setUint32(40, dataBytes, true);
    return buf;
  }
  public static parseOutboundDataUri(payload: unknown): Pcm16WavFixture {
    const uri = extractAudioDataUri(payload);
    if (!uri || !uri.startsWith(WAV_DATA_URI_PREFIX)) {
      throw new Error("Outbound BYOK payload missing data:audio/wav;base64, URI");
    }
    const fixture = new Pcm16WavFixture(
      new Uint8Array(Buffer.from(uri.slice(WAV_DATA_URI_PREFIX.length), "base64")),
    );
    if (!fixture.isValidPcm16Header()) {
      throw new Error(`Invalid outbound WAV header (byteLength=${fixture.byteLength})`);
    }
    return fixture;
  }
  public isValidPcm16Header(): boolean {
    if (this.bytes.byteLength < 44) return false;
    return (
      String.fromCharCode(...this.bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...this.bytes.slice(8, 12)) === "WAVE"
    );
  }
}

function extractAudioDataUri(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const rec = payload as Record<string, unknown>;
  const input =
    typeof rec.input === "object" && rec.input !== null ? (rec.input as Record<string, unknown>) : null;
  const candidate = input?.audio ?? rec.audio_url ?? rec.audio_data_uri;
  return typeof candidate === "string" ? candidate : null;
}

class ViewportBoundingBox {
  public readonly left: number;
  public readonly top: number;
  public readonly right: number;
  public readonly bottom: number;
  public readonly width: number;
  public readonly height: number;
  private constructor(box: BoxLike) {
    this.left = box.x;
    this.top = box.y;
    this.width = box.width;
    this.height = box.height;
    this.right = box.x + box.width;
    this.bottom = box.y + box.height;
  }
  public static from(box: BoxLike | null, label: string): ViewportBoundingBox {
    if (!box || box.width <= 0 || box.height <= 0) {
      throw new Error(`Expected positive bounding box for ${label}, got ${JSON.stringify(box)}`);
    }
    return new ViewportBoundingBox(box);
  }
  public isHeightWithin(maxPx: number): boolean {
    return this.height <= maxPx;
  }
}

class DisjointFromSheetSpec {
  public static isSatisfiedBy(p: {
    readonly rail: ViewportBoundingBox;
    readonly sheet: ViewportBoundingBox;
    readonly tolerancePx?: number;
  }): boolean {
    const tol = p.tolerancePx ?? 1;
    return (
      p.rail.right <= p.sheet.left + tol ||
      p.rail.left >= p.sheet.right - tol ||
      p.rail.bottom <= p.sheet.top + tol ||
      p.rail.top >= p.sheet.bottom - tol
    );
  }
}

class NoAdNetworkScriptSpec {
  public static isSatisfiedBy(scriptSignals: readonly string[]): boolean {
    return scriptSignals.every((signal) => !AD_SCRIPT_PATTERN.test(signal));
  }
}

class ByokMockRouteHandler implements ByokMockController {
  private readonly captured: CapturedByokRequest[] = [];
  private hitCount = 0;
  public async install(page: Page): Promise<void> {
    await page.route(MOCK_BYOK_URL_PATTERN, (route) => this.handle(route));
  }
  public getHitCount(): number {
    return this.hitCount;
  }
  public getCapturedRequests(): readonly CapturedByokRequest[] {
    return [...this.captured];
  }
  private async handle(route: Route): Promise<void> {
    this.hitCount += 1;
    const req = route.request();
    const url = req.url();
    const method = req.method();
    const authorization = (req.headers()["authorization"] ?? "").trim();
    let wavByteLength = 0;
    let validWavHeader = false;
    let violation = this.checkRequestEnvelope(method, url, authorization);
    if (!violation) {
      try {
        const wav = Pcm16WavFixture.parseOutboundDataUri(req.postDataJSON());
        wavByteLength = wav.byteLength;
        validWavHeader = wav.isValidPcm16Header();
      } catch (err) {
        violation = err instanceof Error ? err.message : "Failed to parse outbound WAV";
      }
    }
    this.captured.push({ url, method, authorization, wavByteLength, validWavHeader, violation });
    if (violation) {
      await route.abort("failed");
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "audio/wav",
      body: Buffer.from(Pcm16WavFixture.createSilent()),
    });
  }
  private checkRequestEnvelope(method: string, url: string, authorization: string): string | null {
    if (method !== "POST") return `Expected POST, got ${method}`;
    if (!authorization) return "Missing Authorization header";
    if (url.includes(SYNTHETIC_BYOK_KEY)) return "API key leaked into request URL";
    return null;
  }
}

class PageFailureCollector implements CleanSessionVerifier {
  private readonly guard: OfflineSessionGuard;
  private readonly httpErrors: readonly string[];
  private constructor(guard: OfflineSessionGuard, httpErrors: readonly string[]) {
    this.guard = guard;
    this.httpErrors = httpErrors;
  }
  public static async bootOffline(page: Page, query = "?audio=synth", hash = ""): Promise<PageFailureCollector> {
    const httpErrors: string[] = [];
    page.on("response", (res) => {
      if (res.status() >= 400) httpErrors.push(`HTTP ${res.status()} ${res.url()}`);
    });
    return new PageFailureCollector(await bootSatbEditorOffline(page, query, hash), httpErrors);
  }
  public assertClean(): void {
    this.guard.assertZeroErrors();
    expect(this.httpErrors).toEqual([]);
  }
}

async function assertRailGeometryAndHeader(page: Page): Promise<void> {
  const rail = page.getByTestId("desktop-sustainability-rail");
  await expect(rail).toHaveCount(1);
  await expect(rail).toBeVisible();
  const railBox = ViewportBoundingBox.from(await rail.boundingBox(), "rail");
  const sheetBox = ViewportBoundingBox.from(await page.locator(".jiwa-sheet").boundingBox(), "sheet");
  expect(DisjointFromSheetSpec.isSatisfiedBy({ rail: railBox, sheet: sheetBox })).toBe(true);
  const headerBox = ViewportBoundingBox.from(await page.locator(".jiwa-header").boundingBox(), "header");
  expect(headerBox.isHeightWithin(HEADER_HEIGHT_MAX_PX)).toBe(true);
}

async function assertResizeAirgap(page: Page, rail: ReturnType<Page["getByTestId"]>): Promise<void> {
  const cases: ReadonlyArray<readonly [number, number]> = [[1200, 0], [1279, 0], [1280, 1], [1440, 1]];
  for (const [width, expectedCount] of cases) {
    await page.setViewportSize({ width, height: 900 });
    await expect(rail).toHaveCount(expectedCount);
  }
}

async function openOdeToJoyFromHome(page: Page): Promise<void> {
  const openBtn = page.getByTestId("hero-open-score-btn");
  await expect(openBtn).toBeVisible({ timeout: 15_000 });
  await openBtn.click();
  await expect(page.getByTestId("score-header-title")).toContainText("Ode to Joy", { timeout: 15_000 });
  await expect.poll(() => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(MIN_RENDERED_NOTES);
}

async function assertZeroAdScripts(page: Page): Promise<void> {
  const signals = await page.evaluate(() =>
    Array.from(document.querySelectorAll("script")).map((s) => `${s.getAttribute("src") ?? ""}\n${s.textContent ?? ""}`),
  );
  expect(NoAdNetworkScriptSpec.isSatisfiedBy(signals)).toBe(true);
}

async function generateAltoSharedHash(page: Page): Promise<string> {
  await page.getByTestId("share-trigger").click();
  const altoBtn = page.getByTestId("share-copy-part-alto");
  await expect(altoBtn).toBeVisible({ timeout: 10_000 });
  await altoBtn.click();
  const lastLink = page.getByTestId("share-last-link");
  await expect(lastLink).toHaveAttribute("data-url", /#s=/, { timeout: 10_000 });
  const hash = new URL((await lastLink.getAttribute("data-url")) ?? "").hash;
  expect(hash.startsWith("#s=")).toBe(true);
  return hash;
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

test("Desktop 1440x900: BYOK Studio Render fail-closed validation, WAV wire check, and A/B audition", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const collector = await PageFailureCollector.bootOffline(page, "?audio=synth");
  const mockByok = new ByokMockRouteHandler();
  // Register mock strictly AFTER bootSatbEditorOffline so Playwright LIFO matches it first.
  await mockByok.install(page);

  await openOdeToJoyFromHome(page);
  await page.getByTestId("inspector-tab-studio-render").click();
  await expect(page.getByTestId("studio-render-panel")).toBeVisible();

  const errorEl = page.getByTestId("studio-render-error");
  const renderBtn = page.getByTestId("studio-render-btn");

  // Fail-closed check 1: empty form.
  await renderBtn.click();
  await expect(errorEl).toBeVisible();
  await expect(errorEl).not.toHaveText("");
  expect(mockByok.getHitCount()).toBe(0);

  // Fail-closed check 2: missing API key for remote endpoint.
  await page.getByTestId("studio-render-endpoint").fill(MOCK_BYOK_ENDPOINT);
  await page.getByTestId("studio-render-prompt").fill(SYNTHETIC_STYLE_PROMPT);
  await renderBtn.click();
  await expect(errorEl).toBeVisible();
  expect(mockByok.getHitCount()).toBe(0);

  // Valid BYOK submission and wire verification.
  await page.getByTestId("studio-render-key").fill(SYNTHETIC_BYOK_KEY);
  await renderBtn.click();
  await expect(page.getByTestId("studio-render-status")).toContainText("Studio Audio Ready", { timeout: 15_000 });
  await expect(errorEl).toBeHidden();

  expect(mockByok.getHitCount()).toBe(1);
  const [req] = mockByok.getCapturedRequests();
  expect(req).toBeDefined();
  if (!req) throw new Error("Expected captured BYOK request");
  expect(req.violation).toBeNull();
  expect(req.authorization.length).toBeGreaterThan(0);
  expect(req.url).not.toContain(SYNTHETIC_BYOK_KEY);
  expect(req.validWavHeader).toBe(true);
  expect(req.wavByteLength).toBeGreaterThanOrEqual(44);

  // Mutually exclusive A/B audition toggle and clean playback stop.
  const studioTrackBtn = page.getByTestId("studio-render-track-studio");
  const scoreTrackBtn = page.getByTestId("studio-render-track-score");
  const playBtn = page.getByTestId("studio-render-play-btn");
  await expect(studioTrackBtn).toBeEnabled();

  await studioTrackBtn.click();
  await expect(studioTrackBtn).toHaveAttribute("aria-pressed", "true");
  await expect(scoreTrackBtn).toHaveAttribute("aria-pressed", "false");
  await playBtn.click();

  await scoreTrackBtn.click();
  await expect(scoreTrackBtn).toHaveAttribute("aria-pressed", "true");
  await expect(studioTrackBtn).toHaveAttribute("aria-pressed", "false");
  await playBtn.click();
  await playBtn.click();

  collector.assertClean();
});

test("Desktop 1440x900: sustainability rail geometry, header budget, zero ad scripts, and Rehearse / resize / sticky #s= airgap", async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const collector = await PageFailureCollector.bootOffline(page, "?audio=synth");
  const rail = page.getByTestId("desktop-sustainability-rail");

  // Studio Home (score === null): zero rail nodes.
  await expect(rail).toHaveCount(0);
  await openOdeToJoyFromHome(page);

  // Eligible desktop Arrange: rail visible, disjoint from sheet, header <= 40px, 0 ad scripts.
  await assertRailGeometryAndHeader(page);
  await assertZeroAdScripts(page);

  // Airgap 1: Desktop Rehearse posture detaches rail physically.
  await page.getByRole("button", { name: "Rehearse", exact: true }).click();
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
  await expect(rail).toHaveCount(0);
  await page.getByRole("button", { name: "Arrange", exact: true }).click();
  await expect(rail).toHaveCount(1);
  await expect(rail).toBeVisible();

  // Airgap 2: Live resize threshold 1279 vs 1280.
  await assertResizeAirgap(page, rail);

  // Airgap 3: Sticky #s= shared rehearsal link on fresh cold-boot page + Edit copy unlock.
  const altoHash = await generateAltoSharedHash(page);
  const sharedPage = await context.newPage();
  try {
    await sharedPage.setViewportSize({ width: 1440, height: 900 });
    const sharedCollector = await PageFailureCollector.bootOffline(sharedPage, "?audio=synth", altoHash);
    await expect(sharedPage.locator(".jiwa-rehearse-dock")).toBeVisible();
    await expect.poll(() => sharedPage.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThan(0);
    const sharedRail = sharedPage.getByTestId("desktop-sustainability-rail");
    await expect(sharedRail).toHaveCount(0);
    await sharedPage.getByRole("button", { name: "Edit copy", exact: true }).click();
    await expect(sharedPage.getByTestId("arrange-right-inspector")).toBeVisible();
    await expect(sharedRail).toHaveCount(0);
    await assertZeroAdScripts(sharedPage);
    sharedCollector.assertClean();
  } finally {
    await sharedPage.close();
  }

  collector.assertClean();
});

test("Mobile 390x844: zero sustainability rail DOM nodes, zero ad scripts, and zero horizontal overflow on shared #s= link and demo score", async ({
  page,
  context,
}) => {
  const helperPage = await context.newPage();
  let altoHash = "";
  try {
    await helperPage.setViewportSize({ width: 1440, height: 900 });
    const helperCollector = await PageFailureCollector.bootOffline(helperPage, "?audio=synth");
    await openOdeToJoyFromHome(helperPage);
    altoHash = await generateAltoSharedHash(helperPage);
    helperCollector.assertClean();
  } finally {
    await helperPage.close();
  }

  // Mobile shared #s= rehearsal link.
  await page.setViewportSize({ width: 390, height: 844 });
  const collector = await PageFailureCollector.bootOffline(page, "?audio=synth", altoHash);
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
  await expect.poll(() => page.locator(".jiwa-page svg g.note").count(), { timeout: 15_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId("desktop-sustainability-rail")).toHaveCount(0);
  await assertZeroAdScripts(page);
  await assertNoHorizontalOverflow(page);
  collector.assertClean();

  // Mobile standard demo boot from Studio Home.
  const demoPage = await context.newPage();
  try {
    await demoPage.setViewportSize({ width: 390, height: 844 });
    const demoCollector = await PageFailureCollector.bootOffline(demoPage, "?audio=synth");
    await expect(demoPage.getByTestId("desktop-sustainability-rail")).toHaveCount(0);
    await openOdeToJoyFromHome(demoPage);
    await expect(demoPage.getByTestId("desktop-sustainability-rail")).toHaveCount(0);
    await assertZeroAdScripts(demoPage);
    await assertNoHorizontalOverflow(demoPage);
    demoCollector.assertClean();
  } finally {
    await demoPage.close();
  }
});
