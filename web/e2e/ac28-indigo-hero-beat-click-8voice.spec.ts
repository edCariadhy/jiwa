import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test.describe("AC-28: Indigo Theme, Asymmetric 60/40 Hero, Beat-Click Playhead & 8-Voice SSAATTBB", () => {
  test("1440x900 asymmetric hero fits above the fold, auditions offline, and opens Abide With Me", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth");

    const hero = page.getByTestId("hero-screen");
    await expect(hero).toBeVisible();
    await expect(hero).toHaveClass(/jiwa-empty-picker/);

    const playBtn = page.getByTestId("hero-play-btn");
    const previewCard = page.getByTestId("hero-preview-card");
    const waveform = page.getByTestId("hero-waveform");
    await expect(playBtn).toBeVisible();
    await expect(previewCard).toBeVisible();
    await expect(waveform).toBeVisible();

    const playBox = await playBtn.boundingBox();
    const previewBox = await previewCard.boundingBox();
    expect(playBox).not.toBeNull();
    expect(previewBox).not.toBeNull();
    expect(playBox!.x).toBeLessThan(previewBox!.x);
    expect(previewBox!.y + previewBox!.height).toBeLessThanOrEqual(900);

    // Audition toggle & quick S/A/T/B buttons
    await expect(playBtn).toHaveAttribute("aria-pressed", "false");
    await playBtn.click();
    await expect(playBtn).toHaveAttribute("aria-pressed", "true");
    await playBtn.click();
    await expect(playBtn).toHaveAttribute("aria-pressed", "false");

    for (const role of ["soprano", "alto", "tenor", "bass"]) {
      await page.getByTestId(`hero-audition-${role}`).click();
    }

    // Open Abide With Me demo score
    await page.getByTestId("hero-open-score-btn").click();
    await expect(page.locator(".jiwa-sheet")).toBeVisible();
    const noteCount = await page.locator(".jiwa-page svg g.note").count();
    expect(noteCount).toBeGreaterThanOrEqual(80);

    guard.assertZeroErrors();
  });

  test("Studio Moods persist across reload, ?theme=pop overrides, and Rehearse header is jargon-free", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");

    // Default theme is indigo
    await expect(page.locator("html")).toHaveAttribute("data-theme", "indigo");

    // Switch to lilac and verify persistence after reload
    await page.getByTestId("mood-btn-lilac").click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "lilac");
    await expect(page.getByTestId("mood-btn-lilac")).toHaveAttribute("aria-pressed", "true");
    await page.reload();
    await expect(page.locator(".jiwa-sheet")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "lilac");

    // ?theme=pop query override takes precedence
    await page.goto("/?audio=synth&preset=satb-choir&theme=pop");
    await expect(page.locator(".jiwa-sheet")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "pop");

    // Enter Rehearse posture and check chrome detox invariants
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();

    const header = page.locator(".jiwa-header");
    const headerBox = await header.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.height).toBeLessThanOrEqual(40);
    expect(await header.locator(".jiwa-header-control").count()).toBeLessThanOrEqual(6);

    const bodyText = await page.evaluate(() => document.body.innerText);
    expect(bodyText).not.toContain("Share #s=");
    expect(bodyText).not.toContain("Cmd+K");
    expect(bodyText).not.toContain("Fork to Arrange");

    // File menu exposes Single Melody & SSAATTBB Divisi (8-Part)
    await header.getByRole("button", { name: "jiwa ▾" }).click();
    await expect(header.getByRole("button", { name: "New: Single Melody" })).toBeVisible();
    await expect(header.getByRole("button", { name: "New: SSAATTBB Divisi (8-Part)" })).toBeVisible();

    guard.assertZeroErrors();
  });

  test("active-bar glow renders beneath playhead and 8-voice SSAATTBB spotlight dims non-focused staves", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=ssaattbb-choir");

    // Z-order: active-bar-glow strictly precedes overlay-static and playhead
    const overlayChildren = await page.locator("svg.jiwa-overlay").first().evaluate((svg) =>
      Array.from(svg.children).map((el) => el.getAttribute("class")),
    );
    expect(overlayChildren).toEqual(["jiwa-active-bar-glow", "jiwa-overlay-static", "jiwa-playhead"]);

    // Switch to Rehearse and test keys 6 (T2) and 8 (B2)
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();

    await page.keyboard.press("6");
    await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "6");

    await page.keyboard.press("8");
    await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "8");

    const opacities = await page.locator(".jiwa-page svg").first().evaluate((svg) => {
      const s1 = svg.querySelector('g.staff[data-n="1"]');
      const s8 = svg.querySelector('g.staff[data-n="8"]');
      return {
        op1: s1 ? Number.parseFloat(getComputedStyle(s1).opacity) : -1,
        op8: s8 ? Number.parseFloat(getComputedStyle(s8).opacity) : -1,
      };
    });
    expect(opacities.op1).toBeGreaterThanOrEqual(0);
    expect(opacities.op1).toBeLessThan(0.5);
    expect(opacities.op8).toBeGreaterThan(0.9);

    guard.assertZeroErrors();
  });
});
