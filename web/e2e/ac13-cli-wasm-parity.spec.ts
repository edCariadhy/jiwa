import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { RationalOffset } from "../src/editor/domain/rational";
import { bootEditorOffline, exportJiwaJsonText } from "./helpers/offlineHarness";

test("AC-13 Parity: browser WASM .jiwa.json matches native cmd/jiwa-cli output byte-for-byte", async ({ page }) => {
  const guard = await bootEditorOffline(page);

  for (const k of ["c", "d", "e", "f", "g", "a", "b", "c"]) {
    await page.keyboard.press(k);
  }
  const wasmExport = await exportJiwaJsonText(page);

  const repoRoot = resolve(process.cwd(), "..");
  const script = JSON.stringify({
    initialScore: null,
    ops: ["C", "D", "E", "F", "G", "A", "B", "C"].map((step, idx) => ({
      op: "dispatch",
      command: {
        type: "PutEvent",
        measureId: idx < 4 ? "m_1" : "m_2",
        voiceId: idx < 4 ? "v_7" : "v_8",
        offset: RationalOffset.of(idx % 4, 4).toFractionDTO(),
        kind: "note",
        duration: { num: 1, den: 4 },
        pitchInput: { step },
      },
    })),
  });

  const cliExport = execFileSync("go", ["run", "./cmd/jiwa-cli", "replay", "-"], {
    cwd: repoRoot,
    input: script,
    encoding: "utf8",
  });

  expect(wasmExport).toBe(cliExport);
  guard.assertZeroErrors();
});
