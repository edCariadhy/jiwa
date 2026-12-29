import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

test.describe("AC-29: Chromatic Rehearsal Dock, Loop Stepper, Mobile 390x844 Stage Popover & Share Sheet", () => {
  test("desktop chromatic dock, Tenor WCAG contrast, reduced motion, Loop Stepper clamping, Escape & rep badge wrap", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth");

    await page.getByTestId("hero-open-score-btn").click();
    await expect(page.locator(".jiwa-page svg g.note").first()).toBeVisible();

    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    const dock = page.locator(".jiwa-rehearse-dock");
    await expect(dock).toBeVisible();

    // Spotlight Alto via '2' -> chromatic dock + 0 Verovio renders
    await page.keyboard.press("2");
    await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "2");
    await expect(dock).toHaveAttribute("data-active-voice", "alto");
    const renders = await page.evaluate(() => window.__jiwaMetrics?.verovioRendersOnSpotlight ?? -1);
    expect(renders).toBe(0);

    // Tenor WCAG contrast: #14151A in Indigo & Pop, #FFFFFF in Lilac (M5.3)
    await page.keyboard.press("3");
    await expect(dock).toHaveAttribute("data-active-voice", "tenor");
    const tenorPill = dock.locator('.jiwa-voice-pill[data-voice-role="tenor"]');
    await expect(tenorPill).toHaveCSS("color", "rgb(20, 21, 26)");

    await page.getByTestId("mood-btn-pop").click();
    await expect(tenorPill).toHaveCSS("color", "rgb(20, 21, 26)");

    await page.getByTestId("mood-btn-lilac").click();
    await expect(tenorPill).toHaveCSS("color", "rgb(255, 255, 255)");

    // Reduced motion disables transitions & animations (M5.4)
    await page.emulateMedia({ reducedMotion: "reduce" });
    const pillTransition = await tenorPill.evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(pillTransition).toBe("0s");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // Loop Range Stepper: bare integers, step down to 1..1, clamped limits
    await page.getByTestId("loop-popover-trigger").click();
    const loopPopover = page.getByTestId("loop-popover");
    await expect(loopPopover).toBeVisible();
    await expect(page.getByTestId("loop-start-val")).toHaveText("1");
    for (let i = 0; i < 16; i++) {
      const endTxt = (await page.getByTestId("loop-end-val").innerText()).trim();
      if (endTxt === "1") break;
      await page.getByTestId("loop-end-dec").click();
    }
    await expect(page.getByTestId("loop-end-val")).toHaveText("1");
    await expect(page.getByTestId("loop-end-dec")).toBeDisabled();
    await expect(page.getByTestId("loop-start-dec")).toBeDisabled();
    await expect(page.getByTestId("loop-start-inc")).toBeDisabled();
    await expect(page.locator(".jiwa-loop-bracket").first()).toBeVisible();

    // Start playback, close popover with Escape without stopping audio, verify persistent rep badge >= ×2
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("Space");
    await expect(page.locator(".jiwa-active-bar-glow").first()).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(loopPopover).toBeHidden();
    const repBadge = page.getByTestId("loop-rep-badge");
    await expect(repBadge).toBeVisible();

    await expect
      .poll(
        async () => {
          const txt = (await repBadge.innerText()).trim();
          const m = txt.match(/(\d+)/);
          return m ? Number(m[1]) : 0;
        },
        { timeout: 6_000, intervals: [200] },
      )
      .toBeGreaterThanOrEqual(2);

    await page.keyboard.press("Space");
    guard.assertZeroErrors();
  });

  test("mobile 390x844 SATB and SSAATTBB zero overflow, >= 44px taps, stage popover drag & Escape", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");

    for (const preset of ["satb-choir", "ssaattbb-choir"] as const) {
      if (preset === "ssaattbb-choir") {
        await page.goto(`/?audio=synth&preset=${preset}`);
        await page.locator(".jiwa-page svg g.staff").first().waitFor({ state: "visible", timeout: 12_000 });
      }
      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      const dock = page.locator(".jiwa-rehearse-dock");
      await expect(dock).toBeVisible();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);

      const tapBtns = dock.locator(".jiwa-mobile-tap");
      const tapCount = await tapBtns.count();
      expect(tapCount).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < tapCount; i++) {
        await expect(tapBtns.nth(i)).toBeVisible();
        const box = await tapBtns.nth(i).boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      }

      if (preset === "satb-choir") {
        await page.getByTestId("mobile-stage-toggle").click();
        const stagePop = page.getByTestId("mobile-stage-popover");
        await expect(stagePop).toBeVisible();
        const nodes = stagePop.locator(".jiwa-stage-node");
        expect(await nodes.count()).toBeGreaterThanOrEqual(4);

        const firstNode = nodes.first();
        const beforeLeft = await firstNode.evaluate((el) => (el as HTMLElement).style.left);
        const box = await firstNode.boundingBox();
        expect(box).not.toBeNull();
        await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
        await page.mouse.down();
        await page.mouse.move(box!.x + box!.width / 2 + 45, box!.y + box!.height / 2 + 20);
        await page.mouse.up();
        const afterLeft = await firstNode.evaluate((el) => (el as HTMLElement).style.left);
        expect(afterLeft).not.toBe(beforeLeft);

        await page.keyboard.press("Escape");
        await expect(stagePop).toBeHidden();
      }
    }

    guard.assertZeroErrors();
  });

  test("Share Sheet opens in Arrange & Rehearse, mounts in .jiwa-app, survives clipboard failure, and round-trips SATB Alto & SSAATTBB T2", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const guard = await bootSatbEditorOffline(page, "?audio=synth&preset=satb-choir");

    // Simulate restricted clipboard rejecting writes (M8.1)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error("Clipboard denied")),
        },
      });
    });

    // Opens in Arrange and is a direct child of .jiwa-app (not .jiwa-header)
    await page.getByTestId("share-trigger").click();
    const sheet = page.getByTestId("share-sheet");
    await expect(sheet).toBeVisible();
    const parentClass = await sheet.evaluate((el) => el.parentElement?.className ?? "");
    expect(parentClass).toBe("jiwa-app");

    // Epic 4 Practice Audio stem export slot active with Full Mix + per-part buttons
    const audioSlot = page.getByTestId("share-audio-slot");
    await expect(audioSlot).toBeVisible();
    await expect(audioSlot).toHaveAttribute("aria-busy", "false");
    await expect(audioSlot.getByTestId("export-stem-full")).toBeVisible();
    await expect(audioSlot.getByTestId("export-stem-part-soprano")).toBeVisible();
    await expect(audioSlot.getByTestId("export-stem-part-alto")).toBeVisible();
    await expect(audioSlot.getByTestId("export-stem-part-tenor")).toBeVisible();
    await expect(audioSlot.getByTestId("export-stem-part-bass")).toBeVisible();

    // SATB Alto round-trip
    await page.getByTestId("share-copy-part-alto").click();
    const altoUrl = (await page.getByTestId("share-last-link").getAttribute("data-url")) ?? "";
    expect(altoUrl).toContain("?theme=indigo#s=");

    await page.goto(`/?audio=synth${altoUrl.slice(altoUrl.indexOf("#s="))}`);
    await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
    await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "2");

    // SSAATTBB T2 divisi round-trip (Rehearse posture share trigger)
    await page.goto("/?audio=synth&preset=ssaattbb-choir");
    await page.locator(".jiwa-page svg g.staff").first().waitFor({ state: "visible", timeout: 12_000 });
    await page.locator(".jiwa-sheet").focus();
    await page.keyboard.press("\\");
    await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();

    await page.getByTestId("share-trigger").click();
    await expect(sheet).toBeVisible();
    await page.getByTestId("share-copy-part-t2").click();
    const t2Url = (await page.getByTestId("share-last-link").getAttribute("data-url")) ?? "";
    expect(t2Url).toContain("#s=");

    await page.goto(`/?audio=synth${t2Url.slice(t2Url.indexOf("#s="))}`);
    await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
    await expect(page.locator(".jiwa-sheet")).toHaveAttribute("data-spotlight-staff", "6");

    guard.assertZeroErrors();
  });
});
