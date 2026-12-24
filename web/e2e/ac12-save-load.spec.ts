import { expect, test } from "@playwright/test";
import type { ScoreDTO } from "../src/contracts";
import {
  bootEditorOffline,
  exportJiwaJsonText,
  importJiwaJsonText,
  loadFixtureJson,
} from "./helpers/offlineHarness";

interface InvalidVectorsFixture {
  readonly vectors: readonly { readonly id: string; readonly rawInput?: string }[];
}

test("AC-12 Save/Load: round-trips valid .jiwa.json and rejects all 11 invalid vectors cleanly", async ({ page }) => {
  const guard = await bootEditorOffline(page);

  await page.keyboard.press("c");
  await page.keyboard.press("d");
  const validRaw = await exportJiwaJsonText(page);
  const baseScore = JSON.parse(validRaw) as ScoreDTO;

  const invalidFixture = loadFixtureJson<InvalidVectorsFixture>("invalid-jiwa-json.fixture.json");
  expect(invalidFixture.vectors).toHaveLength(11);

  const buildBadPayload = (id: string): string => {
    const clone = JSON.parse(validRaw) as Record<string, unknown>;
    switch (id) {
      case "malformed_json": return "{not valid json";
      case "missing_schema_version": delete clone.schemaVersion; return JSON.stringify(clone);
      case "unsupported_major_version": clone.schemaVersion = "99.0"; return JSON.stringify(clone);
      case "zero_denominator_fraction":
        ((clone.parts as ScoreDTO["parts"])[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]! as { duration: { num: number; den: number } }).duration = { num: 1, den: 0 };
        return JSON.stringify(clone);
      case "negative_denominator_fraction":
        ((clone.parts as ScoreDTO["parts"])[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]! as { duration: { num: number; den: number } }).duration = { num: 1, den: -4 };
        return JSON.stringify(clone);
      case "invalid_time_signature_zero_beats":
        (clone.measureMap as { timeSignature: { beats: number; beatType: number } }[])[0]!.timeSignature = { beats: 0, beatType: 4 };
        return JSON.stringify(clone);
      case "invalid_time_signature_zero_beattype":
        (clone.measureMap as { timeSignature: { beats: number; beatType: number } }[])[0]!.timeSignature = { beats: 4, beatType: 0 };
        return JSON.stringify(clone);
      case "duplicate_event_ids": {
        const evs = (clone.parts as ScoreDTO["parts"])[0]!.staves[0]!.measures[0]!.voices[0]!.events as unknown as { eventId: string }[];
        evs[1]!.eventId = evs[0]!.eventId;
        return JSON.stringify(clone);
      }
      case "broken_bar_capacity_sum":
        ((clone.parts as ScoreDTO["parts"])[0]!.staves[0]!.measures[0]!.voices[0]!.events as unknown[]).pop();
        return JSON.stringify(clone);
      case "out_of_range_tempo":
        (clone.measureMap as { tempo: { bpm: number } }[])[0]!.tempo.bpm = 300;
        return JSON.stringify(clone);
      case "out_of_range_pitch_octave":
        ((clone.parts as ScoreDTO["parts"])[0]!.staves[0]!.measures[0]!.voices[0]!.events[0]! as { pitch?: { octave: number } }).pitch!.octave = 9;
        return JSON.stringify(clone);
      default:
        return "{}";
    }
  };

  for (const vec of invalidFixture.vectors) {
    await importJiwaJsonText(page, vec.rawInput ?? buildBadPayload(vec.id));
    await expect(page.getByTestId("import-error-banner")).toBeVisible();
  }

  // Active score stayed 100% untouched; round-trip validRaw cleanly
  expect(await exportJiwaJsonText(page)).toBe(validRaw);
  await importJiwaJsonText(page, validRaw);
  await expect(page.getByTestId("import-error-banner")).toBeHidden();
  expect(JSON.parse(await exportJiwaJsonText(page)) as ScoreDTO).toEqual(baseScore);

  guard.assertZeroErrors();
});
