import { expect, test, type Locator, type Page } from "@playwright/test";
import { bootSatbEditorOffline, type OfflineSessionGuard } from "./helpers/offlineHarness";

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface StrictSessionGuard {
  assertZeroErrors(): void;
}

function boxesOverlap(a: Box, b: Box, tolerancePx = 1): boolean {
  const horiz = a.x + a.width > b.x + tolerancePx && b.x + b.width > a.x + tolerancePx;
  const vert = a.y + a.height > b.y + tolerancePx && b.y + b.height > a.y + tolerancePx;
  return horiz && vert;
}

async function bootOfflineStrict(page: Page, query = "?audio=synth"): Promise<StrictSessionGuard> {
  const httpErrors: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) {
      httpErrors.push(`HTTP ${response.status()}: ${response.url()}`);
    }
  });
  const offline: OfflineSessionGuard = await bootSatbEditorOffline(page, query);
  return {
    assertZeroErrors() {
      offline.assertZeroErrors();
      expect(httpErrors).toEqual([]);
    },
  };
}

async function waitForPositiveNotes(page: Page, minCount = 1): Promise<number> {
  const notes = page.locator(".jiwa-page svg g.note");
  await notes.first().waitFor({ state: "visible", timeout: 20_000 });
  const count = await notes.count();
  expect(count).toBeGreaterThanOrEqual(minCount);
  const firstBox = await notes.first().boundingBox();
  expect(firstBox).not.toBeNull();
  expect(firstBox!.width).toBeGreaterThan(0);
  expect(firstBox!.height).toBeGreaterThan(0);
  return count;
}

async function auditDropdownVisibilityAndHitTest(
  page: Page,
  targetTestId: string,
): Promise<void> {
  const menu = page.locator(".jiwa-dropdown-menu");
  await expect(menu).toBeVisible();

  const audit = await page.evaluate((testId) => {
    const header = document.querySelector<HTMLElement>(".jiwa-header");
    const menuEl = document.querySelector<HTMLElement>(".jiwa-dropdown-menu");
    const target = document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    if (!header || !menuEl || !target) return null;

    const mr = menuEl.getBoundingClientRect();
    let left = 0;
    let top = 0;
    let right = window.innerWidth;
    let bottom = window.innerHeight;

    const isFixed = getComputedStyle(menuEl).position === "fixed";
    const establishesFixedCB = (el: HTMLElement): boolean => {
      const s = getComputedStyle(el);
      if (s.transform !== "none" || s.perspective !== "none" || s.filter !== "none") return true;
      if (s.backdropFilter && s.backdropFilter !== "none") return true;
      if (/\b(paint|layout|strict|content)\b/.test(s.contain)) return true;
      return /\b(transform|perspective|filter|backdrop-filter)\b/.test(s.willChange);
    };

    let ancestor: HTMLElement | null = menuEl.parentElement;
    let inFixedScope = isFixed;
    while (ancestor) {
      if (inFixedScope && !establishesFixedCB(ancestor)) {
        ancestor = ancestor.parentElement;
        continue;
      }
      inFixedScope = false;
      const style = getComputedStyle(ancestor);
      if (style.overflowX !== "visible" || style.overflowY !== "visible") {
        const ar = ancestor.getBoundingClientRect();
        left = Math.max(left, ar.left);
        top = Math.max(top, ar.top);
        right = Math.min(right, ar.right);
        bottom = Math.min(bottom, ar.bottom);
      }
      ancestor = ancestor.parentElement;
    }

    const visW = Math.max(0, Math.min(mr.right, right) - Math.max(mr.left, left));
    const visH = Math.max(0, Math.min(mr.bottom, bottom) - Math.max(mr.top, top));
    const totalArea = mr.width * mr.height;
    const visibleRatio = totalArea > 0 ? (visW * visH) / totalArea : 0;

    const tr = target.getBoundingClientRect();
    const cx = tr.left + tr.width / 2;
    const cy = tr.top + tr.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    const hitMatches = Boolean(hit && (hit === target || target.contains(hit)));

    return {
      headerScrollTop: header.scrollTop,
      totalArea,
      visibleRatio,
      hitMatches,
      hitTag: hit?.tagName ?? null,
      hitTestId: hit?.getAttribute("data-testid") ?? null,
    };
  }, targetTestId);

  expect(audit, "dropdown audit elements missing").not.toBeNull();
  expect(audit!.totalArea).toBeGreaterThan(0);
  expect(audit!.visibleRatio, "dropdown clipped by viewport or ancestor").toBeGreaterThanOrEqual(0.95);
  expect(audit!.headerScrollTop, "header scrolled unexpectedly").toBe(0);
  expect(
    audit!.hitMatches,
    `elementFromPoint hit <${audit!.hitTag} data-testid="${audit!.hitTestId}"> instead of ${targetTestId}`,
  ).toBe(true);
}

async function auditPaletteGeometry(palette: Locator): Promise<void> {
  const result = await palette.evaluate((root) => {
    const btns = Array.from(root.querySelectorAll<HTMLButtonElement>("button.jiwa-notation-btn"));
    const overflows: string[] = [];
    const labelKbdOverlaps: string[] = [];
    const rects: { id: string; rect: DOMRect }[] = [];

    for (const btn of btns) {
      const id = btn.dataset.toolId ?? btn.textContent ?? "unknown";
      const br = btn.getBoundingClientRect();
      rects.push({ id, rect: br });
      if (btn.scrollWidth > btn.clientWidth + 1) {
        overflows.push(`${id}: scrollWidth=${btn.scrollWidth} > clientWidth=${btn.clientWidth}`);
      }
      const kbd = btn.querySelector<HTMLElement>("kbd.jiwa-kbd-badge");
      if (!kbd) continue;
      const kr = kbd.getBoundingClientRect();
      if (kr.right > br.right + 1 || kr.left < br.left - 1) {
        overflows.push(`${id} kbd overflow: kbd=[${kr.left.toFixed(1)},${kr.right.toFixed(1)}] btn=[${br.left.toFixed(1)},${br.right.toFixed(1)}]`);
      }
      const label = btn.querySelector<HTMLElement>(".jiwa-notation-label");
      if (!label) continue;
      const lr = label.getBoundingClientRect();
      const overlaps = lr.right > kr.left + 1 && kr.right > lr.left + 1 && lr.bottom > kr.top + 1 && kr.bottom > lr.top + 1;
      if (overlaps) {
        labelKbdOverlaps.push(`${id}: label overlaps kbd`);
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
    return { count: btns.length, overflows, labelKbdOverlaps, overlaps };
  });

  expect(result.count).toBeGreaterThan(40);
  expect(result.overflows).toEqual([]);
  expect(result.labelKbdOverlaps).toEqual([]);
  expect(result.overlaps).toEqual([]);
}

test("Desktop 1280x800: offline webfonts, unclipped header/dropdown, de-boxed palette, volta clearance, and tight note selection", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const guard = await bootOfflineStrict(page, "?audio=synth");

  // Open Ode to Joy demo via the real user CTA
  await page.getByTestId("hero-open-score-btn").click();
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  await expect(page.getByTestId("score-header-title")).toHaveText("Ode to Joy");
  await waitForPositiveNotes(page, 60);

  // Desktop header overflow axes must remain visible (PR #117 P0 regression guard)
  const headerOverflow = await page.locator(".jiwa-header").evaluate((el) => {
    const cs = getComputedStyle(el);
    return { overflowX: cs.overflowX, overflowY: cs.overflowY };
  });
  expect(headerOverflow.overflowX).toBe("visible");
  expect(headerOverflow.overflowY).toBe("visible");

  const headerControls = page.locator(".jiwa-header .jiwa-header-control");
  const controlCount = await headerControls.count();
  expect(controlCount).toBeLessThanOrEqual(6);
  for (let i = 0; i < controlCount; i += 1) {
    const box = await headerControls.nth(i).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width, `header control ${i} clipped right edge`).toBeLessThanOrEqual(1281);
  }

  // Open file menu and verify unclipped visibility + direct elementFromPoint hit
  const fileMenuBtn = page.getByRole("button", { name: "jiwa ▾" });
  await fileMenuBtn.click();
  await auditDropdownVisibilityAndHitTest(page, "studio-home-menu-btn");
  await fileMenuBtn.click();
  await expect(page.locator(".jiwa-dropdown-menu")).toBeHidden();

  // Workspace-fitted sheet and score header alignment
  const workspaceBox = await page.locator(".jiwa-workspace").boundingBox();
  const pageBox = await page.locator(".jiwa-page").first().boundingBox();
  const scoreHeaderBox = await page.locator(".jiwa-score-header").boundingBox();
  expect(workspaceBox).not.toBeNull();
  expect(pageBox).not.toBeNull();
  expect(scoreHeaderBox).not.toBeNull();
  expect(pageBox!.x).toBeGreaterThanOrEqual(workspaceBox!.x - 1);
  expect(pageBox!.x + pageBox!.width).toBeLessThanOrEqual(workspaceBox!.x + workspaceBox!.width + 1);
  expect(Math.abs(scoreHeaderBox!.width - pageBox!.width)).toBeLessThanOrEqual(2);

  // Switch to Notation tab so --font-mono shortcut badges are rendered, then audit fonts & palette
  await page.getByTestId("dock-tab-notation").click();
  const palette = page.getByTestId("notation-palette");
  await expect(palette).toBeVisible();

  const loadedFamilies = await page.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts)
      .filter((f) => f.status === "loaded")
      .map((f) => f.family.replace(/^["']|["']$/g, ""));
  });
  expect(loadedFamilies).toContain("Plus Jakarta Sans");
  expect(loadedFamilies).toContain("Newsreader");
  expect(loadedFamilies).toContain("JetBrains Mono");

  await auditPaletteGeometry(palette);

  // Add a 1st-ending volta and verify g.mNum clears g.voltaBracket
  await palette.locator('[data-tool-id="cycle-volta"]').click();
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

  // Verify lyric-bearing note selection rect stays strictly above g.verse
  const lyricNoteId = await page.evaluate(() => {
    const note = document.querySelector(".jiwa-page svg g.note:has(g.verse)");
    return note?.getAttribute("id") ?? null;
  });
  expect(lyricNoteId).not.toBeNull();
  await page.locator(`.jiwa-page svg g#${lyricNoteId} .notehead`).first().click();
  await expect(page.locator(".jiwa-overlay rect.jiwa-selection-rect").first()).toBeVisible();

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

test("Mobile 390x844: fixed file dropdown escapes header overflow and navigates back to Studio Home", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const guard = await bootOfflineStrict(page, "?audio=synth");

  await page.getByTestId("hero-open-score-btn").click();
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  await waitForPositiveNotes(page, 60);

  await page.getByRole("button", { name: "jiwa ▾" }).click();
  const menuPosition = await page.locator(".jiwa-dropdown-menu").evaluate((el) => getComputedStyle(el).position);
  expect(menuPosition).toBe("fixed");

  await auditDropdownVisibilityAndHitTest(page, "studio-home-menu-btn");
  await page.getByTestId("studio-home-menu-btn").click();
  await expect(page.getByTestId("studio-home")).toBeVisible();

  guard.assertZeroErrors();
});
