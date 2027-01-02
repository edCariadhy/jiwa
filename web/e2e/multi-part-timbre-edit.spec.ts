import { expect, test, type Locator, type Page } from "@playwright/test";
import { attachOfflineGuard, exportJiwaJsonText } from "./helpers/offlineHarness";

const MOD_KEY = process.platform === "darwin" ? "Meta" : "Control";

interface ExportedPart {
  readonly partId: string;
  readonly timbre?: {
    readonly presetId: string;
    readonly shape?: Record<string, number>;
  };
}

interface ExportedScore {
  readonly parts: readonly ExportedPart[];
}

async function readPartMap(page: Page): Promise<Map<string, ExportedPart>> {
  const raw = await exportJiwaJsonText(page);
  const score = JSON.parse(raw) as ExportedScore;
  return new Map(score.parts.map((p) => [p.partId, p]));
}

async function setSliderValue(slider: Locator, value: string): Promise<void> {
  await slider.evaluate((el, next) => {
    const input = el as HTMLInputElement;
    input.value = next;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test.describe("ETUI-05: Multi-part voice-character timbre editing (AC-9..AC-11)", () => {
  test("edits Tenor+Bass atomically, detects mixed state, undoes/redoes in 1 step, and fits desktop/mobile", async ({
    page,
  }) => {
    const httpErrors: string[] = [];
    page.on("response", (res) => {
      if (res.status() >= 400) {
        httpErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    const guard = await attachOfflineGuard(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/?audio=synth");

    await page.getByTestId("hero-open-score-btn").click();
    await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
    await expect.poll(async () => page.locator(".jiwa-page svg g.note").count(), {
      timeout: 15_000,
    }).toBeGreaterThanOrEqual(60);

    // Open Sound & Timbre tab in docked right inspector
    await page.getByTestId("inspector-tab-sound").click();
    const panel = page.getByTestId("timbre-panel");
    await expect(panel).toBeVisible();

    // 1. Verify 4 SATB chips and section shortcuts
    const chips = page.getByTestId("timbre-part-chip");
    await expect(chips).toHaveCount(4);
    const chipIds = await chips.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.partId));
    expect(chipIds).toEqual(["p_17", "p_97", "p_175", "p_253"]);

    const groupAll = page.getByTestId("timbre-group-all");
    const groupUpper = page.getByTestId("timbre-group-upper");
    const groupLower = page.getByTestId("timbre-group-lower");
    await expect(groupAll).toBeVisible();
    await expect(groupUpper).toBeVisible();
    await expect(groupLower).toBeVisible();

    const sopranoChip = page.locator('[data-testid="timbre-part-chip"][data-part-id="p_17"]');
    const altoChip = page.locator('[data-testid="timbre-part-chip"][data-part-id="p_97"]');
    const tenorChip = page.locator('[data-testid="timbre-part-chip"][data-part-id="p_175"]');
    const bassChip = page.locator('[data-testid="timbre-part-chip"][data-part-id="p_253"]');

    // 2. Last-part guard keeps sole active Soprano chip pressed and enabled
    await expect(sopranoChip).toHaveAttribute("aria-pressed", "true");
    await expect(sopranoChip).toHaveAttribute("data-sole-selected", "true");
    await expect(sopranoChip).toBeEnabled();
    await sopranoChip.click();
    await expect(sopranoChip).toHaveAttribute("aria-pressed", "true");
    await expect(sopranoChip).toHaveAttribute("data-sole-selected", "true");

    // 3. Exercise section shortcuts and direct chip toggling -> Tenor + Bass
    await groupAll.click();
    await expect(groupAll).toHaveAttribute("aria-pressed", "true");
    await expect(sopranoChip).toHaveAttribute("aria-pressed", "true");
    await expect(altoChip).toHaveAttribute("aria-pressed", "true");
    await expect(tenorChip).toHaveAttribute("aria-pressed", "true");
    await expect(bassChip).toHaveAttribute("aria-pressed", "true");

    await groupUpper.click();
    await expect(groupUpper).toHaveAttribute("aria-pressed", "true");
    await expect(sopranoChip).toHaveAttribute("aria-pressed", "true");
    await expect(altoChip).toHaveAttribute("aria-pressed", "true");
    await expect(tenorChip).toHaveAttribute("aria-pressed", "false");
    await expect(bassChip).toHaveAttribute("aria-pressed", "false");

    await groupLower.click();
    await expect(groupLower).toHaveAttribute("aria-pressed", "true");
    await expect(tenorChip).toHaveAttribute("aria-pressed", "true");
    await expect(bassChip).toHaveAttribute("aria-pressed", "true");

    // Toggle Bass off then back on directly via chip
    await bassChip.click();
    await expect(bassChip).toHaveAttribute("aria-pressed", "false");
    await expect(groupLower).toHaveAttribute("aria-pressed", "false");
    await bassChip.click();
    await expect(bassChip).toHaveAttribute("aria-pressed", "true");
    await expect(groupLower).toHaveAttribute("aria-pressed", "true");

    // 4. Unified edit on Tenor + Bass (preset -> brightness -> warmth)
    const presetSelect = page.getByTestId("timbre-preset-select");
    const brightSlider = page.getByTestId("timbre-slider-brightness");
    const warmthSlider = page.getByTestId("timbre-slider-warmth");
    const brightOut = page.locator('output[for="jiwa-timbre-slider-brightness"]');
    const warmthOut = page.locator('output[for="jiwa-timbre-slider-warmth"]');
    const mixedBadge = page.getByTestId("timbre-mixed-badge");

    await presetSelect.selectOption("choir-ooh");
    await setSliderValue(brightSlider, "80");
    await setSliderValue(warmthSlider, "45");

    const afterEdit = await readPartMap(page);
    expect(afterEdit.get("p_175")?.timbre).toEqual({
      presetId: "choir-ooh",
      shape: { brightnessPct: 80, warmthPct: 45 },
    });
    expect(afterEdit.get("p_253")?.timbre).toEqual({
      presetId: "choir-ooh",
      shape: { brightnessPct: 80, warmthPct: 45 },
    });
    expect(afterEdit.get("p_17")?.timbre).toBeUndefined();
    expect(afterEdit.get("p_97")?.timbre).toBeUndefined();

    // 5. Mixed-state detection across all 4 parts
    await groupAll.click();
    await expect(mixedBadge).toBeVisible();
    await expect(presetSelect).toHaveValue("");
    await expect(brightOut).toHaveText("Mixed");
    await expect(warmthOut).toHaveText("Mixed");

    await groupLower.click();
    await expect(mixedBadge).toBeHidden();
    await expect(brightOut).toHaveText("80%");
    await expect(warmthOut).toHaveText("45%");

    // 6. Single-step atomic Undo/Redo across both Tenor + Bass
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press(`${MOD_KEY}+z`);
    const afterUndo1 = await readPartMap(page);
    expect(afterUndo1.get("p_175")?.timbre).toEqual({
      presetId: "choir-ooh",
      shape: { brightnessPct: 80 },
    });
    expect(afterUndo1.get("p_253")?.timbre).toEqual({
      presetId: "choir-ooh",
      shape: { brightnessPct: 80 },
    });
    expect(afterUndo1.get("p_17")?.timbre).toBeUndefined();
    expect(afterUndo1.get("p_97")?.timbre).toBeUndefined();

    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press(`${MOD_KEY}+Shift+z`);
    const afterRedo1 = await readPartMap(page);
    expect(afterRedo1.get("p_175")?.timbre).toEqual({
      presetId: "choir-ooh",
      shape: { brightnessPct: 80, warmthPct: 45 },
    });
    expect(afterRedo1.get("p_253")?.timbre).toEqual({
      presetId: "choir-ooh",
      shape: { brightnessPct: 80, warmthPct: 45 },
    });

    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press(`${MOD_KEY}+z`);
    await page.keyboard.press(`${MOD_KEY}+z`);
    await page.keyboard.press(`${MOD_KEY}+z`);
    const afterUndo3 = await readPartMap(page);
    expect(afterUndo3.get("p_175")?.timbre).toBeUndefined();
    expect(afterUndo3.get("p_253")?.timbre).toBeUndefined();

    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press(`${MOD_KEY}+Shift+z`);
    const afterRedoPreset = await readPartMap(page);
    expect(afterRedoPreset.get("p_175")?.timbre).toEqual({ presetId: "choir-ooh" });
    expect(afterRedoPreset.get("p_253")?.timbre).toEqual({ presetId: "choir-ooh" });

    // 7. Desktop (1440x900) zero horizontal overflow
    const desktopOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(desktopOverflow.scrollWidth).toBeLessThanOrEqual(desktopOverflow.innerWidth + 1);

    // Mobile (390x844) floating drawer in Rehearse posture
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    await expect(panel).toBeVisible();
    await expect(chips).toHaveCount(4);
    await expect(groupAll).toBeVisible();

    const mobileOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(mobileOverflow.scrollWidth).toBeLessThanOrEqual(mobileOverflow.innerWidth + 1);

    expect(httpErrors).toEqual([]);
    guard.assertZeroErrors();
  });
});
