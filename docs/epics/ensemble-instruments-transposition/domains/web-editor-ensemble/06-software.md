# 06. Software Implementation — `web-editor-ensemble` (`ensemble-instruments-transposition`)

> **Epic:** `ensemble-instruments-transposition` (`jiwa` — Goal `corpus-mxl-ensemble-support`, Final Vertical Slice 6)  
> **Domain:** `web-editor-ensemble` (Wave 3)  
> **Branch:** `epic/ensemble-instruments-transposition/05-web-editor-ensemble-impl`  
> **Design & Tasks:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)

## Summary

Wave 3 completes Final Vertical Slice 6 by mirroring Wave 1 ensemble command wire contracts into TypeScript, rebuilding cache-busted `jiwa-core.wasm`, extending CLI↔WASM parity tests across ensemble presets and corpus scores, extracting the pure `ensemblePartPolicy.ts` deep module, wiring collision-free chamber presets and part instrument/transposition `<select>` controls into the web editor, and verifying everything with offline Playwright E2E tests and the `100.0` (`16/16`, `8/8`) corpus oracle.

## Completed Tasks (`WE1` – `WE6`)

| Task | Status | Key Changes |
| :--- | :---: | :--- |
| `WE1` | Done | Added `SetPartInstrument`, `SetPartTransposition`, and optional `AddPart.transpose` to `web/src/contracts/commands.ts`; added `TestWasmProtocolEnsembleInstrumentsTranspositionAndMxlCorpus` in `cmd/jiwa-wasm/protocol_test.go`; rebuilt `web/public/jiwa-core.wasm` (`2,037,188` B gzip-9 `< 2,621,440` B, `?v=f2ebe358e630`). |
| `WE2` | Done | Extended `web/src/core-client/__tests__/gate2Parity.test.ts` with Slice 6 Fixture #9a/#9b (`string-quartet`, `clarinet-piano`, `SetPartInstrument`, `SetPartTransposition`, `AddPart` with `transpose`, Undo/Redo, 5/6-col `JW1`, `FullScore`/delta-cache parity) and strengthened corpus assertions on `weber-concertino-clarinet.mxl`, `mozart-k155-mvt1.mxl`, and `corelli-op3no1-grave.xml`. |
| `WE3` | Done | Created pure `web/src/editor/domain/ensemblePartPolicy.ts` (`CANONICAL_PART_ROLES`, `PART_ROLE_LABELS`, `TRANSPOSITION_PRESETS`, `EnsemblePartBadgeSpec`, `TranspositionSelectModel`, `EnsemblePartPolicy`); updated `actions.ts`; wired `editorSession.ts` (**486 LOC** `<= 488 < 500`) with written-key chord stacking and clamped `[21..108]` sounding MIDI audition; added `ensemblePartPolicy.test.ts`. |
| `WE4` | Done | Widened `?preset=` in `web/src/main.ts`; appended `"New: String Quartet"` and `"New: Clarinet + Piano"` in `chromeHeaderView.ts` and `emptyPresetView.ts`; appended `part-instrument-select` and `part-transposition-select` (with dynamic `Custom (...)` support) after `clefSelect` in `onCanvasTokenView.ts`; added presets, 12 instrument roles, and 6 transposition presets in `commandPaletteView.ts`; added transposition badge (empty on Concert C) in `cursorMicroHudView.ts`; extended `chromeViews.test.ts`. |
| `WE5` | Done | Authored offline Playwright E2E `web/e2e/ac26-ensemble-instruments-transposition.spec.ts` covering `FIX-AC13-01`..`FIX-AC13-05`. |
| `WE6` | Done | Executed full Go, ontology, TS, Vitest, Vite build, WASM size/`?v=<sha256>`, audio-asset, protected-path, Playwright regression, and `goal-corpus-oracle.sh` verification gates with zero errors. |

## Verification Evidence

- **Go Core & WASM Race Tests:** `go test -race -count=1 ./...` — PASS (all 11 packages, 0 failures).
- **Ontology Check:** `bizwf ontology check` — `OK ontology check passed (168 files checked)`.
- **WASM Payload & Cache-Bust:**
  - `web/public/jiwa-core.wasm` raw `7,654,174` B, gzip-9 `2,037,188` B (`< 2,621,440` B).
  - Built `web/dist/assets/index-CUKlpNcu.js` references `jiwa-core.wasm?v=f2ebe358e630` matching `sha256sum` prefix `f2ebe358e630`.
  - New `.mp3`/`.wav` files under `web/public/`: `none`.
- **Editor Domain Ratchets:**
  - `web/src/editor/domain/editorSession.ts`: `486` LOC (`<= 488` target, `< 500` ratchet).
  - `ports.ts`, `rehearsalState.ts`, `keyIntentPolicy.ts`, and `editorShell.ts`: untouched.
- **TypeScript & Vitest:** `cd web && npm run typecheck && npm test && npm run build` — `35/35` test files, `229/229` tests PASS; production build completed in `468ms`.
- **Playwright E2E Suite:** `ac26-ensemble-instruments-transposition.spec.ts`, `ac25-repeats-and-voltas.spec.ts`, `ac21-mxl-import.spec.ts`, `ac02-v1-compat-presets.spec.ts`, `ac02-happy-birthday.spec.ts`, `ac16-flexible-meter-300bars.spec.ts` — `13/13` tests PASS (`35.7s`, 0 console/page errors).
- **Corpus Oracle:** `./scripts/goal-corpus-oracle.sh` — `BIZWF_ORACLE_METRIC=100.0`, `CORPUS_SUMMARY: scores=16/16 pillars=8/8 threshold_ok=True`.
- **Protected-Path Audit:** clean (zero edits to `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).

## Review Revision (`FIX-AC13-01` E2E Race Fix)

- **Root Cause:** After switching from String Quartet (16 `g.staff` elements across 4 measures) to Clarinet + Piano, `expect.poll(() => g.staff.count()).toBeGreaterThanOrEqual(3)` resolved immediately against the stale String Quartet SVG before rAF mounted the new SVG, causing `assertPositiveBBox` to read a detached element under `CI=1`.
- **Fix (`web/e2e/ac26-ensemble-instruments-transposition.spec.ts`):**
  - Asserted exact per-measure staff counts via `.jiwa-page svg g.measure >> nth=0 >> g.staff` (`4` for String Quartet, `3` for Clarinet + Piano) across Empty Picker, header dropdown, and `?preset=` URLs.
  - Waited for preset-specific HUD/select state (`part-instrument-select == "clarinet"`, `part-transposition-select == "bb"`, Micro-HUD contains `"in Bb (-2)"`) before asserting positive bounding boxes.
  - Verified exported `.jiwa.json` via `exportJiwaJsonText` (`"Save .jiwa.json"` download): String Quartet roles `["violin", "violin", "viola", "cello"]`, Clarinet + Piano roles `["clarinet", "piano"]` with Clarinet `transpose` matching `{ diatonic: -1, chromatic: -2 }`.
- **Re-Verification:**
  - `cd web && npm run typecheck && npm run build` — PASS (`481ms`).
  - `CI=1 npx playwright test e2e/ac26-ensemble-instruments-transposition.spec.ts` (2 consecutive runs):
    - Run 1: `5 passed (14.6s)`
    - Run 2: `5 passed (14.9s)`

## Minor Test Alignments

- `testdata/corpus/chamber/corelli-op3no1-grave.xml` is an uncompressed `.xml` trio sonata with 3 parts (`["violin", "violin", "organ"]`); updated `gate2Parity.test.ts` accordingly.
- Go `omitempty` omits zero-valued `octaveChange` on Weber's Bb clarinet transpose DTO (`{ diatonic: -1, chromatic: -2 }`); updated `gate2Parity.test.ts` expectation to match the canonical wire JSON.

## Deferred Post-Deploy Gate

- Live GitHub Pages check (`./scripts/goal-verify.sh`) runs upon merge/deployment to Pages (`FIX-AC14-02`).
