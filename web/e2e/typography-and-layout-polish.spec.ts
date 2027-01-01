import { expect, test } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function boxesOverlap(a: Box, b: Box, tolerancePx = 1): boolean {
  const horiz = a.x + a.width > b.x + tolerancePx && b.x + b.width > a.x + tolerancePx;
  const vert = a.y + a.height > b.y + tolerancePx && b.y + b.height > a.y + tolerancePx;
  return horiz && vert;
}

test("Track A: self-hosted webfonts, zero palette badge/button overflow, responsive 1280px header, tight note selection, and volta bar-number clearance", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const guard = await bootSatbEditorOffline(page, "?audio=synth");

  // Open Ode to Joy demo via the real user CTA
  await page.getByTestId("hero-open-score-btn").click();
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  await expect(page.getByTestId("score-header-title")).toHaveText("Ode to Joy");
  await expect(page.locator(".jiwa-page svg g.note").first()).toBeVisible();

  // 1. Self-hosted webfonts loaded offline (zero CDN requests asserted by guard)
  const loadedFamilies = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts)
      .filter((f) => f.status === "loaded")
      .map((f) => f.family.replace(/^["']|["']$/g, ""));
  });
  expect(loadedFamilies).toContain("Plus Jakarta Sans");
  expect(loadedFamilies).toContain("Newsreader");

  // 2. Top header fits within 1280px viewport with zero right-edge clipping
  const headerControls = page.locator(".jiwa-header .jiwa-header-control");
  const controlCount = await headerControls.count();
  expect(controlCount).toBeLessThanOrEqual(6);
  for (let i = 0; i < controlCount; i += 1) {
    const box = await headerControls.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width, `header control ${i} clipped right edge`).toBeLessThanOrEqual(1281);
  }

  // 2b. Engraved score page and header fit inside the center workspace with zero left/right clipping
  const workspaceBox = await page.locator(".jiwa-workspace").boundingBox();
  const pageBox = await page.locator(".jiwa-page").first().boundingBox();
  const scoreHeaderBox = await page.locator(".jiwa-score-header").boundingBox();
  expect(workspaceBox).not.toBeNull();
  expect(pageBox).not.toBeNull();
  expect(scoreHeaderBox).not.toBeNull();
  expect(pageBox!.x).toBeGreaterThanOrEqual(workspaceBox!.x - 1);
  expect(pageBox!.x + pageBox!.width).toBeLessThanOrEqual(workspaceBox!.x + workspaceBox!.width + 1);
  expect(Math.abs(scoreHeaderBox!.width - pageBox!.width)).toBeLessThanOrEqual(2);

  // 3. Switch to Notation tab and verify ZERO badge overflow and ZERO button overlaps
  await page.getByTestId("dock-tab-notation").click();
  const palette = page.getByTestId("notation-palette");
  await expect(palette).toBeVisible();

  const paletteAudit = await palette.evaluate((root) => {
    const btns = Array.from(root.querySelectorAll<HTMLButtonElement>("button.jiwa-notation-btn"));
    const overflows: string[] = [];
    const rects: { id: string; rect: DOMRect }[] = [];
    for (const btn of btns) {
      const id = btn.dataset.toolId ?? btn.textContent ?? "unknown";
      const br = btn.getBoundingClientRect();
      rects.push({ id, rect: br });
      if (btn.scrollWidth > btn.clientWidth + 1) {
        overflows.push(`${id}: scrollWidth=${btn.scrollWidth} > clientWidth=${btn.clientWidth}`);
      }
      const kbd = btn.querySelector<HTMLElement>("kbd.jiwa-kbd-badge");
      if (kbd) {
        const kr = kbd.getBoundingClientRect();
        if (kr.right > br.right + 1 || kr.left < br.left - 1) {
          overflows.push(`${id} kbd overflow: kbd=[${kr.left.toFixed(1)},${kr.right.toFixed(1)}] btn=[${br.left.toFixed(1)},${br.right.toFixed(1)}]`);
        }
      }
    }
    const overlaps: string[] = [];
    for (let i = 0; i < rects.length; i += 1) {
      for (let j = i + 1; j < rects.length; j += 1) {
        const a = rects[i]!.rect;
        const b = rects[j]!.rect;
        if (a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1) {
          overlaps.push(`${rects[i]!.id} <-> ${rects[j]!.id}`);
        }
      }
    }
    return { count: btns.length, overflows, overlaps };
  });
  expect(paletteAudit.count).toBeGreaterThan(40);
  expect(paletteAudit.overflows).toEqual([]);
  expect(paletteAudit.overlaps).toEqual([]);

  // 4. Add a 1st-ending volta on the active measure (Cycle Volta) and verify g.mNum does not overlap g.voltaBracket
  const cycleVoltaBtn = palette.locator('[data-tool-id="cycle-volta"]');
  await cycleVoltaBtn.click();
  await expect(page.locator(".jiwa-page svg g.voltaBracket").first()).toBeVisible();

  const voltaClearance = await page.evaluate(() => {
    const ending = document.querySelector(".jiwa-page svg g.ending");
    const nextMeasure = ending?.nextElementSibling;
    const volta = ending?.querySelector("g.voltaBracket");
    const mNum = nextMeasure?.querySelector(":scope > g.mNum");
    if (!volta || !mNum) return null;
    const vr = volta.getBoundingClientRect();
    const mr = mNum.getBoundingClientRect();
    return {
      volta: { x: vr.x, y: vr.y, width: vr.width, height: vr.height },
      mNum: { x: mr.x, y: mr.y, width: mr.width, height: mr.height },
    };
  });
  expect(voltaClearance).not.toBeNull();
  expect(boxesOverlap(voltaClearance!.volta, voltaClearance!.mNum, 1)).toBe(false);

  // 5. Verify lyric-bearing note selection rect does NOT swallow g.verse lyrics underneath
  const lyricNoteId = await page.evaluate(() => {
    const note = document.querySelector(".jiwa-page svg g.note:has(g.verse)");
    return note?.getAttribute("id") ?? null;
  });
  expect(lyricNoteId).not.toBeNull();
  await page.locator(`.jiwa-page svg g#${lyricNoteId} .notehead`).first().click();
  const selRect = page.locator(".jiwa-overlay rect.jiwa-selection-rect").first();
  await expect(selRect).toBeVisible();

  const selectionVsVerse = await page.evaluate((noteId) => {
    const rectEl = document.querySelector(".jiwa-overlay rect.jiwa-selection-rect");
    const verseEl = document.querySelector(`.jiwa-page svg g#${noteId} g.verse`);
    if (!rectEl || !verseEl) return null;
    const sr = rectEl.getBoundingClientRect();
    const vr = verseEl.getBoundingClientRect();
    return {
      sel: { x: sr.x, y: sr.y, width: sr.width, height: sr.height },
      verse: { x: vr.x, y: vr.y, width: vr.width, height: vr.height },
    };
  }, lyricNoteId!);
  expect(selectionVsVerse).not.toBeNull();
  expect(selectionVsVerse!.sel.y + selectionVsVerse!.sel.height).toBeLessThanOrEqual(selectionVsVerse!.verse.y + 4);

  guard.assertZeroErrors();
});
