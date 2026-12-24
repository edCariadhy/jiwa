import { expect, test } from "@playwright/test";
import type { ScoreDTO } from "../src/contracts";
import {
  bootEditorOffline,
  exportJiwaJsonText,
  importJiwaJsonText,
} from "./helpers/offlineHarness";

test("AC-16 Flexible Meter & 300-Bar Score: sets 5/10 and 8/10, rejects 0/4, and edits bar 300 cleanly", async ({ page }) => {
  const guard = await bootEditorOffline(page, "?audio=synth&preset=single-melody&layout=paginated");

  const meterChip = page.locator(".jiwa-token-bar button.jiwa-token-chip").nth(3);
  await meterChip.click();
  await page.locator(".jiwa-token-input").fill("0/4");
  await page.locator(".jiwa-token-input").press("Enter");
  await expect(meterChip).toHaveText("4/4");

  await meterChip.click();
  await page.locator(".jiwa-token-input").fill("5/10");
  await page.locator(".jiwa-token-input").press("Enter");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("7");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("1/10");

  await page.keyboard.press("c");
  await page.keyboard.press("d");

  const exported510 = JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO;
  expect(exported510.measureMap[0]?.timeSignature).toEqual({ beats: 5, beatType: 10 });

  // Also verify 8/10 meter with key 7 (1/10 beat unit)
  await meterChip.click();
  await page.locator(".jiwa-token-input").fill("8/10");
  await page.locator(".jiwa-token-input").press("Enter");
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("7");
  await expect(page.locator(".jiwa-micro-hud")).toContainText("1/10");

  await page.keyboard.press("e");
  await page.keyboard.press("f");
  const exported810 = JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO;
  expect(exported810.measureMap[0]?.timeSignature).toEqual({ beats: 8, beatType: 10 });

  // Build and import a valid 300-measure 4/4 score, then navigate & edit measure 299
  await meterChip.click();
  await page.locator(".jiwa-token-input").fill("4/4");
  await page.locator(".jiwa-token-input").press("Enter");
  await page.locator(".jiwa-sheet").focus();
  const base44 = JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO;
  let nextId = base44.nextId;
  const map = [...base44.measureMap];
  const measures = [...base44.parts[0]!.staves[0]!.measures];
  while (map.length < 300) {
    const mId = `m_${nextId++}`;
    const vId = `v_${nextId++}`;
    const eId = `e_${nextId++}`;
    map.push({ measureId: mId, index: map.length });
    measures.push({
      measureId: mId,
      voices: [{ voiceId: vId, events: [{ eventId: eId, kind: "rest", duration: { num: 1, den: 1 } }] }],
    });
  }
  const score300: ScoreDTO = {
    ...base44,
    nextId,
    measureMap: map,
    parts: [{ ...base44.parts[0]!, staves: [{ ...base44.parts[0]!.staves[0]!, measures }] }],
  };

  await importJiwaJsonText(page, JSON.stringify(score300, null, 2));
  expect(await page.locator(".jiwa-page").count()).toBeGreaterThan(1);
  await page.keyboard.press("End");
  await page.keyboard.press("n");
  await page.keyboard.press("c");

  const reExported = JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO;
  expect(reExported.measureMap).toHaveLength(300);
  expect(reExported.parts[0]!.staves[0]!.measures[299]!.voices[0]!.events[0]!.kind).toBe("note");

  guard.assertZeroErrors();
});
