import { expect, type Locator, type Page, test } from "@playwright/test";
import { attachOfflineGuard } from "./helpers/offlineHarness";

const SOUNDBANK_GLOB = "**/jiwa-soundbanks/**";
const SOUND_ENGINE_KEY = "jiwa.soundEngine.v1";
const enc = new TextEncoder();

function concatBytes(parts: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.byteLength; }
  return out;
}

function writeAscii(dst: Uint8Array, offset: number, text: string): void {
  const bytes = enc.encode(text);
  dst.set(bytes.subarray(0, Math.min(bytes.length, dst.length - offset)), offset);
}

function buildSyntheticWavBuffer(): Buffer {
  const sampleRate = 44100;
  const frameCount = 4410; // 0.1 s decodable 16-bit mono PCM sine wave
  const dataSize = frameCount * 2;
  const out = new Uint8Array(44 + dataSize);
  const dv = new DataView(out.buffer);
  writeAscii(out, 0, "RIFF");
  dv.setUint32(4, 36 + dataSize, true);
  writeAscii(out, 8, "WAVE");
  writeAscii(out, 12, "fmt ");
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  writeAscii(out, 36, "data");
  dv.setUint32(40, dataSize, true);
  for (let i = 0; i < frameCount; i += 1) {
    dv.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * 440 * i) / sampleRate) * 4000), true);
  }
  return Buffer.from(out);
}

function sfChunk(fourcc: string, data: Uint8Array): Uint8Array {
  const pad = data.byteLength & 1;
  const out = new Uint8Array(8 + data.byteLength + pad);
  writeAscii(out, 0, fourcc);
  new DataView(out.buffer).setUint32(4, data.byteLength, true);
  out.set(data, 8);
  return out;
}

function sfList(type: string, children: readonly Uint8Array[]): Uint8Array {
  return sfChunk("LIST", concatBytes([enc.encode(type), ...children]));
}

function buildMinimalSf2Buffer(name = "Jiwa Test SF2"): Buffer {
  const frames = 1024;
  const smpl = new Uint8Array(frames * 2);
  const sdv = new DataView(smpl.buffer);
  for (let i = 0; i < frames; i += 1) {
    sdv.setInt16(i * 2, Math.round(Math.sin(i * 0.1) * 12000), true);
  }

  const ifil = new Uint8Array(4);
  new DataView(ifil.buffer).setUint16(0, 2, true);
  new DataView(ifil.buffer).setUint16(2, 1, true);

  const phdr = new Uint8Array(2 * 38);
  const pdv = new DataView(phdr.buffer);
  writeAscii(phdr, 0, "Choir Aah");
  pdv.setUint16(20, 52, true); pdv.setUint16(22, 0, true); pdv.setUint16(24, 0, true);
  writeAscii(phdr, 38, "EOP");
  pdv.setUint16(38 + 24, 1, true);

  const bags = new Uint8Array(2 * 4);
  const bdv = new DataView(bags.buffer);
  bdv.setUint16(0, 0, true); bdv.setUint16(4, 1, true);

  const pgen = new Uint8Array(4);
  const pgdv = new DataView(pgen.buffer);
  pgdv.setUint16(0, 41, true); pgdv.setUint16(2, 0, true);

  const inst = new Uint8Array(2 * 22);
  const idv = new DataView(inst.buffer);
  writeAscii(inst, 0, "ChoirInst"); idv.setUint16(20, 0, true);
  writeAscii(inst, 22, "EOI"); idv.setUint16(22 + 20, 1, true);

  const igen = new Uint8Array(4);
  const igdv = new DataView(igen.buffer);
  igdv.setUint16(0, 53, true); igdv.setUint16(2, 0, true);

  const shdr = new Uint8Array(2 * 46);
  const shdv = new DataView(shdr.buffer);
  writeAscii(shdr, 0, "ChoirC4");
  shdv.setUint32(20, 0, true); shdv.setUint32(24, frames, true);
  shdv.setUint32(28, 32, true); shdv.setUint32(32, frames - 32, true);
  shdv.setUint32(36, 44100, true); shdr[40] = 60; shdv.setUint16(44, 1, true);
  writeAscii(shdr, 46, "EOS");

  const body = concatBytes([
    enc.encode("sfbk"),
    sfList("INFO", [sfChunk("ifil", ifil), sfChunk("INAM", enc.encode(`${name}\0`))]),
    sfList("sdta", [sfChunk("smpl", smpl)]),
    sfList("pdta", [
      sfChunk("phdr", phdr), sfChunk("pbag", bags), sfChunk("pgen", pgen),
      sfChunk("inst", inst), sfChunk("ibag", bags), sfChunk("igen", igen),
      sfChunk("shdr", shdr),
    ]),
  ]);
  const out = new Uint8Array(8 + body.byteLength);
  writeAscii(out, 0, "RIFF");
  new DataView(out.buffer).setUint32(4, body.byteLength, true);
  out.set(body, 8);
  return Buffer.from(out);
}

async function assertPositiveBBox(locator: Locator, label: string, minCount = 1): Promise<void> {
  await expect.poll(async () => locator.count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(minCount);
  const box = await locator.first().boundingBox();
  expect(box && box.width > 0 && box.height > 0, `${label} positive bbox`).toBe(true);
}

async function openDemoScore(page: Page, path = "/"): Promise<void> {
  await page.goto(path);
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  const tryDemo = page.getByTestId("hero-open-score-btn");
  await expect(tryDemo).toBeVisible({ timeout: 15_000 });
  await tryDemo.click();
  await expect(page.locator(".jiwa-micro-hud")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("score-header-title")).toHaveText("Ode to Joy");
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "demo g.note", 20);
}

async function openTimbreDrawer(page: Page): Promise<void> {
  await page.getByTestId("timbre-trigger").click();
  await expect(page.getByTestId("timbre-panel")).toBeVisible();
  await expect(page.getByTestId("sound-engine-group")).toBeVisible();
}

async function assertViewportGeometry(page: Page, label: string): Promise<void> {
  const headerBox = await page.locator(".jiwa-header").boundingBox();
  expect(headerBox && headerBox.height <= 44, `${label} header height <= 44 (got ${headerBox?.height})`).toBe(true);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth, `${label} horizontal overflow`).toBeLessThanOrEqual(metrics.innerWidth + 1);
}

async function attachSoundbankRoutes(page: Page, wavBuf: Buffer, sf2Buf: Buffer, hitUrls: string[]): Promise<void> {
  const cc0Manifest = {
    schemaVersion: "1.0",
    engineId: "cc0-acoustic",
    packId: "e2e-cc0-choir",
    license: "CC0-1.0",
    totalBytes: wavBuf.byteLength,
    assets: [{
      id: "choir-c4", path: "cc0/choir-c4.wav", bytes: wavBuf.byteLength,
      format: "wav", mime: "audio/wav", family: "choir",
      rootMidi: 60, minMidi: 0, maxMidi: 127, minVelocity: 0, maxVelocity: 127,
    }],
  };
  const sfManifest = {
    schemaVersion: "1.0",
    engineId: "soundfont",
    packId: "e2e-soundfont-choir",
    license: "CC0-1.0",
    totalBytes: sf2Buf.byteLength,
    assets: [{
      id: "choir-sf2", path: "soundfont/choir.sf2", bytes: sf2Buf.byteLength,
      format: "sf2", mime: "application/octet-stream", family: "choir",
    }],
  };

  await page.route(SOUNDBANK_GLOB, async (route) => {
    const url = route.request().url();
    hitUrls.push(url);
    if (url.includes("/cc0/manifest.json")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(cc0Manifest) });
    }
    if (url.includes("/cc0/choir-c4.wav")) {
      return route.fulfill({ status: 200, contentType: "audio/wav", body: wavBuf });
    }
    if (url.includes("/soundfont/manifest.json")) {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(sfManifest) });
    }
    if (url.includes("/soundfont/choir.sf2")) {
      return route.fulfill({ status: 200, contentType: "application/octet-stream", body: sf2Buf });
    }
    return route.fulfill({ status: 404, contentType: "text/plain", body: "Not found" });
  });
}

test("SEUI-06.1: zero-fetch cold boot and 4-engine switching during active playback", async ({ page }) => {
  const wavBuf = buildSyntheticWavBuffer();
  const sf2Buf = buildMinimalSf2Buffer("Hosted Choir");
  const hitUrls: string[] = [];
  const guard = await attachOfflineGuard(page);
  await attachSoundbankRoutes(page, wavBuf, sf2Buf, hitUrls);

  await openDemoScore(page, "/");
  expect(hitUrls).toEqual([]);
  await openTimbreDrawer(page);
  expect(hitUrls).toEqual([]);

  const qualitySelect = page.getByTestId("playback-quality-select");
  const status = page.getByTestId("soundbank-status");
  await expect(page.getByTestId("sound-engine-mode-fast-offline")).toHaveAttribute("aria-pressed", "true");
  await expect(qualitySelect).toHaveValue("fast-offline");

  // Start playback and cycle all 4 engines live
  const playBtn = page.locator('[data-control-group="transport"] button');
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("sound-engine-mode-studio-samples").click();
  await expect(page.getByTestId("sound-engine-mode-studio-samples")).toHaveAttribute("aria-pressed", "true", { timeout: 10_000 });
  await expect(qualitySelect).toHaveValue("studio-samples");

  await page.getByTestId("sound-engine-mode-cc0-acoustic").click();
  await expect(page.getByTestId("sound-engine-mode-cc0-acoustic")).toHaveAttribute("data-active", "true", { timeout: 15_000 });
  await expect(status).toHaveAttribute("data-engine", "cc0-acoustic");
  expect(hitUrls.some((u) => u.includes("/cc0/manifest.json"))).toBe(true);

  await page.getByTestId("sound-engine-mode-soundfont").click();
  await expect(page.getByTestId("sound-engine-mode-soundfont")).toHaveAttribute("data-active", "true", { timeout: 15_000 });
  await expect(status).toHaveAttribute("data-engine", "soundfont");
  expect(hitUrls.some((u) => u.includes("/soundfont/manifest.json"))).toBe(true);

  await page.getByTestId("sound-engine-mode-fast-offline").click();
  await expect(page.getByTestId("sound-engine-mode-fast-offline")).toHaveAttribute("aria-pressed", "true", { timeout: 10_000 });
  await expect(qualitySelect).toHaveValue("fast-offline");
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await playBtn.click();
  guard.assertZeroErrors();
});

test("SEUI-06.2: HTTP 503 soundbank failure gracefully falls back to fast-offline with zero unexpected errors", async ({ page }) => {
  const unexpectedErrors: string[] = [];
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost") || url.startsWith("data:") || url.startsWith("blob:")) {
      return route.continue();
    }
    unexpectedErrors.push(`Blocked external request: ${url}`);
    return route.abort();
  });
  await page.route(SOUNDBANK_GLOB, (route) =>
    route.fulfill({ status: 503, contentType: "text/plain", body: "Service Unavailable" }),
  );
  page.on("pageerror", (err) => unexpectedErrors.push(`pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    const locUrl = msg.location().url ?? "";
    if (text.includes("Failed to load resource") && (text.includes("503") || locUrl.includes("jiwa-soundbanks"))) return;
    unexpectedErrors.push(`console.error: ${text} (${locUrl})`);
  });

  await openDemoScore(page, "/");
  await openTimbreDrawer(page);
  const playBtn = page.locator('[data-control-group="transport"] button');
  await playBtn.click();
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");

  await page.getByTestId("sound-engine-mode-cc0-acoustic").click();
  const status = page.getByTestId("soundbank-status");
  await expect(page.getByTestId("sound-engine-mode-fast-offline")).toHaveAttribute("aria-pressed", "true", { timeout: 10_000 });
  await expect(status).toHaveAttribute("data-fallback-reason", /.+/, { timeout: 10_000 });
  expect((await status.textContent())?.trim().length ?? 0).toBeGreaterThan(0);
  await expect(playBtn).toHaveAttribute("aria-pressed", "true");
  expect(unexpectedErrors).toEqual([]);
});

test("SEUI-06.3: local .sf2 upload, corrupt rejection preserving bank, and clear", async ({ page }) => {
  const wavBuf = buildSyntheticWavBuffer();
  const sf2Buf = buildMinimalSf2Buffer("Local Choir");
  const hitUrls: string[] = [];
  const guard = await attachOfflineGuard(page);
  await attachSoundbankRoutes(page, wavBuf, sf2Buf, hitUrls);

  await openDemoScore(page, "/");
  await openTimbreDrawer(page);

  const fileInput = page.getByTestId("soundfont-local-file-input");
  const clearBtn = page.getByTestId("soundfont-local-clear-btn");
  const meta = page.getByTestId("soundfont-local-meta");
  const status = page.getByTestId("soundbank-status");

  await expect(clearBtn).toBeHidden();
  await fileInput.setInputFiles({ name: "test-choir.sf2", mimeType: "application/octet-stream", buffer: sf2Buf });
  await expect(page.getByTestId("sound-engine-mode-soundfont")).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  await expect(clearBtn).toBeVisible();
  await expect(meta).toContainText("test-choir.sf2");
  await expect(meta).toContainText("SF2");
  await expect(meta).toContainText("preset");
  expect(hitUrls).toEqual([]);

  // Corrupt .sf2 surfaces error notice while preserving existing local bank
  await fileInput.setInputFiles({
    name: "broken.sf2",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("NOT_A_SOUNDFONT!", "utf8"),
  });
  await expect(status).toContainText(/error|invalid|soundfont|riff/i, { timeout: 10_000 });
  await expect(clearBtn).toBeVisible();
  await expect(meta).toContainText("test-choir.sf2");
  expect(hitUrls).toEqual([]);

  // Clear removes local bank cleanly
  await clearBtn.click();
  await expect(clearBtn).toBeHidden({ timeout: 10_000 });
  await expect(meta).toContainText(/no local soundfont/i);
  guard.assertZeroErrors();
});

test("SEUI-06.4: ?audio=synth locks active engine to fast-offline with 0 soundbank/studio fetches", async ({ page }) => {
  const sf2Buf = buildMinimalSf2Buffer("Locked Test");
  const blockedHits: string[] = [];
  const guard = await attachOfflineGuard(page);
  await page.route(SOUNDBANK_GLOB, (route) => { blockedHits.push(route.request().url()); return route.abort(); });
  page.on("request", (req) => {
    const u = req.url();
    if (u.includes("jiwa-soundbanks") || u.includes("/audio/studio")) blockedHits.push(u);
  });

  await openDemoScore(page, "/?audio=synth");
  await openTimbreDrawer(page);
  const status = page.getByTestId("soundbank-status");

  await page.getByTestId("sound-engine-mode-cc0-acoustic").click();
  await expect(page.getByTestId("sound-engine-mode-fast-offline")).toHaveAttribute("aria-pressed", "true");
  await expect(status).toHaveAttribute("data-fallback-reason", "force-synth-locked");

  await page.getByTestId("sound-engine-mode-soundfont").click();
  await expect(page.getByTestId("sound-engine-mode-fast-offline")).toHaveAttribute("aria-pressed", "true");
  await expect(status).toHaveAttribute("data-fallback-reason", "force-synth-locked");

  await page.getByTestId("soundfont-local-file-input").setInputFiles({
    name: "test-choir.sf2", mimeType: "application/octet-stream", buffer: sf2Buf,
  });
  await expect(page.getByTestId("sound-engine-mode-fast-offline")).toHaveAttribute("aria-pressed", "true");
  await expect(status).toHaveAttribute("data-fallback-reason", "force-synth-locked");

  expect(await page.evaluate((k) => localStorage.getItem(k), SOUND_ENGINE_KEY)).toBeNull();
  expect(blockedHits).toEqual([]);
  guard.assertZeroErrors();
});

test("SEUI-06.5: read-only #s= link preserves enabled engine controls, passive saved pref, and desktop/mobile geometry", async ({ page }) => {
  const sf2Buf = buildMinimalSf2Buffer("Long Filename Bank");
  const hitUrls: string[] = [];
  const guard = await attachOfflineGuard(page);
  await page.route(SOUNDBANK_GLOB, (route) => { hitUrls.push(route.request().url()); return route.abort(); });

  await page.setViewportSize({ width: 1440, height: 900 });
  await openDemoScore(page, "/");
  await page.evaluate((k) => localStorage.setItem(k, "cc0-acoustic"), SOUND_ENGINE_KEY);

  await page.getByTestId("share-trigger").click();
  await page.getByTestId("share-copy-part-soprano").click();
  const shareUrl = (await page.getByTestId("share-last-link").getAttribute("data-url")) ?? "";
  expect(shareUrl).toContain("#s=");

  // Force full cold boot for the #s= rehearsal link (same-origin hash-only goto does not reload)
  await page.goto("about:blank");
  await page.goto(`/${shareUrl.slice(shareUrl.indexOf("#s="))}`);
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible({ timeout: 15_000 });
  await assertPositiveBBox(page.locator(".jiwa-page svg g.note"), "shared #s= g.note", 20);
  expect(hitUrls).toEqual([]);

  await openTimbreDrawer(page);
  expect(hitUrls).toEqual([]);
  await expect(page.getByTestId("soundbank-status")).toHaveAttribute("data-saved-engine", "cc0-acoustic");
  await expect(page.getByTestId("timbre-preset-select")).toBeDisabled();
  await expect(page.getByTestId("playback-quality-select")).toBeEnabled();
  await expect(page.getByTestId("sound-engine-mode-cc0-acoustic")).toBeEnabled();
  await expect(page.getByTestId("soundfont-local-file-input")).toBeEnabled();
  await assertViewportGeometry(page, "desktop-1440x900");

  // Upload long filename on mobile 390x844 and assert zero horizontal overflow
  await page.setViewportSize({ width: 390, height: 844 });
  const longName = "very-long-community-choir-rehearsal-soundfont-bank-v2-final.sf2";
  await page.getByTestId("soundfont-local-file-input").setInputFiles({
    name: longName, mimeType: "application/octet-stream", buffer: sf2Buf,
  });
  await expect(page.getByTestId("soundfont-local-meta")).toContainText("very-long-community-choir", { timeout: 15_000 });
  await assertViewportGeometry(page, "mobile-390x844");
  guard.assertZeroErrors();
});
