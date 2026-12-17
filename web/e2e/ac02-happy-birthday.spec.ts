import { expect, test } from "@playwright/test";
import type { ScoreDTO } from "../src/contracts";
import {
  bootEditorOffline,
  exportJiwaJsonText,
  loadFixtureJson,
} from "./helpers/offlineHarness";

interface HappyBirthdayFixture {
  readonly setup: {
    readonly title: string;
    readonly keySignature: { readonly fifths: number; readonly mode: "major" };
    readonly timeSignature: { readonly beats: number; readonly beatType: number };
    readonly pickupDuration: { readonly num: number; readonly den: number };
    readonly tempo: { readonly bpm: number };
  };
  readonly keyboardScript: readonly string[];
  readonly maxE2EKeystrokeBudget: number;
}

test("AC-2 Happy Birthday: enters 9-bar pickup score in <= 45 keys and < 60s", async ({ page }) => {
  const guard = await bootEditorOffline(page);
  const fixture = loadFixtureJson<HappyBirthdayFixture>("happy-birthday.fixture.json");
  const startMs = Date.now();

  await page.getByTestId("title-input").fill(fixture.setup.title);
  await page.getByTestId("title-input").press("Enter");
  await page.getByTestId("key-select").selectOption(String(fixture.setup.keySignature.fifths));
  await page.getByTestId("time-select").selectOption(
    `${fixture.setup.timeSignature.beats}/${fixture.setup.timeSignature.beatType}`,
  );
  await page.getByTestId("pickup-select").selectOption(
    `${fixture.setup.pickupDuration.num}/${fixture.setup.pickupDuration.den}`,
  );
  await page.getByTestId("tempo-input").fill(String(fixture.setup.tempo.bpm));
  await page.getByTestId("tempo-input").press("Enter");

  expect(fixture.keyboardScript.length).toBeLessThanOrEqual(fixture.maxE2EKeystrokeBudget);
  for (const keyToken of fixture.keyboardScript) {
    await page.keyboard.press(keyToken);
  }

  const exportedRaw = await exportJiwaJsonText(page);
  const score = JSON.parse(exportedRaw) as ScoreDTO;
  const events = score.parts[0]!.staves[0]!.measures.flatMap((m) => m.voices[0]!.events);
  expect(score.measureMap).toHaveLength(9);
  expect(events).toHaveLength(26);
  expect(events.filter((e) => e.kind === "note")).toHaveLength(25);
  expect(Date.now() - startMs).toBeLessThan(60_000);

  guard.assertZeroErrors();
});
