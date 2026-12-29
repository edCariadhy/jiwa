import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

interface ParsedWav {
  readonly sampleRate: number;
  readonly channels: number;
  readonly durationSec: number;
  readonly rms: number;
  readonly samples: Float32Array;
}

function parseWav16(buf: Buffer): ParsedWav {
  expect(buf.length).toBeGreaterThanOrEqual(44);
  expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
  expect(buf.toString("ascii", 8, 12)).toBe("WAVE");

  let offset = 12;
  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataStart = -1;
  let dataLen = 0;

  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const sz = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      audioFormat = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      dataStart = body;
      dataLen = Math.min(sz, buf.length - body);
    }
    offset = body + sz + (sz % 2);
  }

  expect(audioFormat).toBe(1);
  expect(bitsPerSample).toBe(16);
  expect(channels).toBe(2);
  expect(sampleRate).toBeGreaterThanOrEqual(8000);
  expect(dataStart).toBeGreaterThan(0);
  expect(dataLen).toBeGreaterThanOrEqual(100);

  const sampleCount = Math.floor(dataLen / 2);
  const samples = new Float32Array(sampleCount);
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const s = buf.readInt16LE(dataStart + i * 2) / 32768;
    samples[i] = s;
    sumSq += s * s;
  }
  return {
    sampleRate,
    channels,
    durationSec: sampleCount / (sampleRate * channels),
    rms: Math.sqrt(sumSq / sampleCount),
    samples,
  };
}

function computeDiffRms(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length);
  let diffSq = 0;
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    diffSq += d * d;
  }
  return Math.sqrt(diffSq / Math.max(1, n));
}

function trackHttpErrors(page: Page): string[] {
  const httpErrors: string[] = [];
  page.on("response", (res) => {
    if (res.status() >= 400) {
      httpErrors.push(`HTTP ${res.status()}: ${res.url()}`);
    }
  });
  return httpErrors;
}

async function downloadStemWav(page: Page, testId: string): Promise<{ filename: string; wav: ParsedWav }> {
  const dlPromise = page.waitForEvent("download", { timeout: 25_000 });
  dlPromise.catch(() => null);
  await page.getByTestId(testId).click();
  const dl = await dlPromise;
  const fp = await dl.path();
  if (!fp) throw new Error(`Download path unavailable for ${testId}`);
  return {
    filename: dl.suggestedFilename(),
    wav: parseWav16(readFileSync(fp)),
  };
}

test.describe("AC-30: Client-Side Offline WAV Stem Export", () => {
  test("E2E-1 & E2E-2: exports Abide With Me Bars 1-2 Full/Soprano/Bass stems before Play, scales at 75% tempo, and plays afterwards", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const httpErrors = trackHttpErrors(page);
    const guard = await bootSatbEditorOffline(page, "?audio=synth");

    await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
    await expect(page.locator(".jiwa-page svg g.note").first()).toBeVisible();

    // Enter Rehearse and set Bars 1-2 loop without pressing Play first
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    await page.getByTestId("loop-popover-trigger").click();
    for (let i = 0; i < 16; i++) {
      const endTxt = (await page.getByTestId("loop-end-val").innerText()).trim();
      if (endTxt === "2") break;
      await page.getByTestId("loop-end-dec").click();
    }
    await expect(page.getByTestId("loop-end-val")).toHaveText("2");

    await page.getByTestId("share-trigger").click();
    const sheet = page.getByTestId("share-sheet");
    const audioSlot = page.getByTestId("share-audio-slot");
    const status = page.getByTestId("stem-export-status");
    await expect(sheet).toBeVisible();
    await expect(audioSlot).toBeVisible();

    const full = await downloadStemWav(page, "export-stem-full");
    expect(full.filename).toBe("abide-with-me-full.wav");
    await expect(status).toContainText("abide-with-me-full.wav");
    await expect(sheet).toBeVisible();
    await expect(audioSlot).toHaveAttribute("aria-busy", "false");
    await expect(page.getByTestId("export-stem-full")).toBeEnabled();

    const sop = await downloadStemWav(page, "export-stem-part-soprano");
    expect(sop.filename).toBe("abide-with-me-soprano.wav");

    const bass = await downloadStemWav(page, "export-stem-part-bass");
    expect(bass.filename).toBe("abide-with-me-bass.wav");

    for (const stem of [full.wav, sop.wav, bass.wav]) {
      expect(stem.durationSec).toBeGreaterThan(1.0);
      expect(stem.durationSec).toBeLessThan(20.0);
      expect(stem.rms).toBeGreaterThan(0.003);
    }
    expect(computeDiffRms(sop.wav.samples, bass.wav.samples)).toBeGreaterThan(0.005);

    // E2E-2: Switch tempo trainer to 75% and verify >20% longer Full Mix WAV
    await page.locator('button[data-rate-bps="7500"]').click();
    const full75 = await downloadStemWav(page, "export-stem-full");
    expect(full75.wav.rms).toBeGreaterThan(0.003);
    expect(full75.wav.durationSec).toBeGreaterThan(full.wav.durationSec * 1.2);

    // Post-export Space playback works seamlessly using cached plan
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("Space");
    await expect(page.locator(".jiwa-active-bar-glow").first()).toBeVisible();
    await page.keyboard.press("Space");

    expect(httpErrors).toEqual([]);
    guard.assertZeroErrors();
  });

  test("E2E-3: isolates 8-voice ssaattbb-choir S1 vs S2 stems with distinct entered pitches", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const httpErrors = trackHttpErrors(page);
    const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=ssaattbb-choir");
    await page.locator(".jiwa-page svg g.staff").first().waitFor({ state: "visible", timeout: 12_000 });

    // Enter distinct pitches into S1 (quarter notes: g, a, b, g)
    await page.locator(".jiwa-sheet").focus();
    for (const k of ["5", "g", "a", "b", "g"]) {
      await page.keyboard.press(k);
    }

    // Step down to S2 and enter distinct pitches (c, d, e, d)
    await page.keyboard.press("j");
    await page.keyboard.press("Home");
    for (const k of ["5", "c", "d", "e", "d"]) {
      await page.keyboard.press(k);
    }

    await page.getByTestId("share-trigger").click();
    await expect(page.getByTestId("share-sheet")).toBeVisible();

    const s1 = await downloadStemWav(page, "export-stem-part-s1");
    const s2 = await downloadStemWav(page, "export-stem-part-s2");

    expect(s1.wav.rms).toBeGreaterThan(0.003);
    expect(s2.wav.rms).toBeGreaterThan(0.003);
    expect(computeDiffRms(s1.wav.samples, s2.wav.samples)).toBeGreaterThan(0.005);

    expect(httpErrors).toEqual([]);
    guard.assertZeroErrors();
  });

  test("E2E-4: keeps mobile 390x844 Share Sheet overflow <= 1px, header <= 40px, and zero Rehearse jargon", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const httpErrors = trackHttpErrors(page);
    const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");

    for (const preset of ["satb-choir", "ssaattbb-choir"] as const) {
      if (preset === "ssaattbb-choir") {
        await page.goto(`/?audio=synth&preset=${preset}`);
        await page.locator(".jiwa-page svg g.staff").first().waitFor({ state: "visible", timeout: 12_000 });
      }
      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();

      await page.getByTestId("share-trigger").click();
      const sheet = page.getByTestId("share-sheet");
      await expect(sheet).toBeVisible();
      await expect(page.getByTestId("share-audio-slot")).toBeVisible();

      const headerBox = await page.locator(".jiwa-header").boundingBox();
      expect(headerBox?.height ?? 999).toBeLessThanOrEqual(40.5);
      expect(await page.locator(".jiwa-header-control").count()).toBeLessThanOrEqual(6);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const sheetBox = await sheet.boundingBox();
      expect(sheetBox?.height ?? 9999).toBeLessThanOrEqual(784);

      const visibleText = await page.evaluate(() => document.body.innerText);
      for (const bad of ["Share #s=", "Cmd+K", "Fork to Arrange"]) {
        expect(visibleText).not.toContain(bad);
      }
    }

    expect(httpErrors).toEqual([]);
    guard.assertZeroErrors();
  });
});
