# 06. Software Implementation — `web-editor-stem-export-ui` (`offline-wav-stem-export`)

> **Epic:** `offline-wav-stem-export` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 4 — Final Epic)  
> **Bounded Domain:** `web-editor-stem-export-ui` (Sequential Wave 2 — built on Wave 1 `web-playback-stem-exporter` merged in PR #80)  
> **Specification:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete — ready for Tech Lead review

---

## Summary

Wired Wave 1's pure `StemExportPort` into the editor without breaking the frozen `15`-interface ISP ratchet in `ports.ts` or `docs/ontology.cue` boundaries. Widened `BrowserFilePort.downloadTextFile` for binary `Uint8Array` payloads with subarray-safe copy isolation and deferred `5000ms` URL revocation, introduced the zero-DOM `StemExportTarget` Value Object and dynamic `getStemExportSlot` binding in `ShareSheetView`, added lazy playback compilation with a `planLoadedInPlayback` guard and single-flight busy handling in `EditorShell`, injected `createPureStemExporter()` from `web/src/main.ts`, updated `ac29`, authored offline Playwright `ac30`, and certified `11/11` (`100.0%`) in `./scripts/goal-rehearsal-ux-oracle.sh`.

## Changes by Task

| Task | Files | Summary |
| :--- | :--- | :--- |
| **`SE1`** | `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/browserFileAdapter.ts`, `web/src/editor/__tests__/fakes.ts` | Widened `BrowserFilePort.downloadTextFile` to `string \| Uint8Array` while keeping strictly `15` exported interfaces (`<= 4` methods each); copied binary `Uint8Array` payloads via `new Uint8Array(content)` before constructing `Blob` and deferred `URL.revokeObjectURL` by `5000ms` (with synchronous fallback when `setTimeout` is absent); extended `FakeFiles`, added `compileCount` on `FakeScoreCore` and `loadPlanCount` on `FakePlayback`, and exported `FakeStemExporter`. |
| **`SE2`** | `web/src/editor/adapters/shareSheetView.ts`, `web/src/styles/editor.css` | Added pure zero-DOM `StemExportTarget` Value Object (`full`, `part`, `busyKey`, `filename`, `mixState`, `toExportRequest`, `downloadedStatus`) with `"score"`/`"part"` slug fallbacks, empty `mutedPartIds` overrides, and `ReadonlyMap -> Record` stage conversion; added `ShareSheetViewModel.ariaBusyValue()`; added dynamic `getStemExportSlot` with `activeAudioSlot` click routing and `aria-busy` sync while preserving default-hidden `0`-button behavior; added `.jiwa-btn:disabled` and `.jiwa-share-audio-status` wrapping rules in `editor.css`. |
| **`SE3`** | `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts` | Added optional `stemExporter?: StemExportPort` (imported strictly from `../../contracts`) to `EditorShellDeps`; wired `getStemExportSlot: () => this.resolveStemExportSlot()`; implemented `ensureCachedPlan()` and `planLoadedInPlayback` Play guard so stem export compiles lazily without `loadPlan` and post-export Play loads once without recompiling; synchronized `planLoadedInPlayback = true` on `CompileAndHotSwapPlan` and reset `cachedPlan`, `planLoadedInPlayback`, and `stemStatusText` on `handleCoreResult` and `HydrateRehearsalLink` success; added single-flight `stemBusyTarget` guard, `finally` recovery, and zero-`console.error` failure handling; injected `createPureStemExporter()` in `web/src/main.ts`. |
| **`SE4`** | `web/src/editor/adapters/__tests__/browserFileAdapter.test.ts`, `web/src/editor/adapters/__tests__/shareSheetView.test.ts`, `web/src/editor/__tests__/editorShell.test.ts` | Added TDD Red-Green-Refactor unit tests covering sliced `Uint8Array` copy isolation, deferred `5000ms` revoke, plain `string` downloads, `StemExportTarget` slug/mix/stage projection, dynamic `getStemExportSlot` without stale closures, updated legacy Epic 3 assertion in `editorShell.test.ts`, lazy compile + post-export Play, edit/load/hash cache invalidation, empty mutes for Full/Solo, re-entrant click blocking, `finally` error recovery with zero `console.error`, and hidden-slot omission. |
| **`SE5`** | `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`, `web/e2e/ac30-offline-wav-stem-export.spec.ts` *(new)* | Updated `ac29` to assert the live active `share-audio-slot` (`aria-busy="false"`, Full + SATB part buttons) while preserving share-link round-trip, clipboard failure, and mobile overflow checks; authored offline `ac30` covering `E2E-1` (*Abide With Me* Bars `1–2` Full/Soprano/Bass WAV isolation before Play + post-export playback), `E2E-2` (`75%` tempo scaling `> 20%`), `E2E-3` (`ssaattbb-choir` `S1` vs `S2` note entry & isolation), and `E2E-4` (`390×844` fit, header `<= 40px`, `<= 6` controls, zero Rehearse jargon, zero console/page/external/HTTP `>= 400` errors). |
| **`SE6`** | *Certification gate* | Passed Go race suite, `bizwf ontology check`, TS typecheck, two consecutive Vitest runs, Vite build, offline Playwright `ac29` & `ac30`, `11/11` `./scripts/goal-rehearsal-ux-oracle.sh`, and zero-diff protected/Wave-1 path audit. |

## Verification Evidence

- **Go Core Race Suite:** `go test -race -count=1 ./pkg/core/...` -> **PASS** (all 9 packages exit `0`).
- **Ontology Check:** `bizwf ontology check --json` -> `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":183,"diagnostics":null}`.
- **TypeScript Typecheck:** `npm --prefix web run typecheck` -> **PASS** (`0` errors).
- **Web Unit Suite (2 consecutive runs):** `npm --prefix web run test` -> **PASS** (`44 passed (44)` test files, `347 passed (347)` tests both runs).
- **Production Build:** `npm --prefix web run build` -> **PASS** (`482ms`).
- **Playwright Offline E2E (`ac29` + `ac30`):** `npm --prefix web run build && npm --prefix web run test:e2e -- ac29-rehearsal-dock-mobile-stage-share.spec.ts ac30-offline-wav-stem-export.spec.ts` -> **PASS** (`6 passed (10.2s)`).
- **Rehearsal UX Goal Oracle:** `./scripts/goal-rehearsal-ux-oracle.sh` -> **`BIZWF_ORACLE_METRIC=100.0`**, **`CHORAL_WEDGE_SUMMARY: checks=11/11 threshold_ok=True`**.
- **Protected & Wave-1 Path Audit:** `git diff --name-only main -- web/src/contracts web/src/playback web/src/editor/domain/{actions,effects,editorSession,rehearsalPolicy,rehearsalState}.ts pkg/core cmd web/index.html scripts/goal-rehearsal-ux-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum` -> **PASS** (empty output).

## Revision Response (`share-audio-slot` hidden in Playwright)

- **Root Cause (no source code defect):** The Playwright run executed `vite preview` against a stale `web/dist/` bundle built at `08:40:23` (`index-DWaV6qsD.js`, missing `stemExporter` and `getStemExportSlot`), prior to the `08:43:23` PR #81 checkout (`2fab259`). Source files on `main` (`web/src/main.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/shareSheetView.ts`) already contained the complete wiring.
- **Repro & Verification:**
  1. Confirmed `index-DWaV6qsD.js` lacked `stemExporter` / `getStemExportSlot` and reproduced the exact `4/6` `share-audio-slot` hidden failure before rebuilding.
  2. Rebuilt `web/dist/` (`npm --prefix web run build`, emitting `dist/assets/index-DVwMtIfS.js` in `623ms`).
  3. Re-ran `npm --prefix web run test:e2e -- ac29-rehearsal-dock-mobile-stage-share.spec.ts ac30-offline-wav-stem-export.spec.ts` -> **`6 passed (10.2s)`** (including `ac29` test 3 and `ac30` `E2E-1`–`E2E-4`).
- **Scope Note:** `web/playwright.config.ts` and `web/package.json` are outside `05b-tasks.md` write scope, so no build-script changes were made here; running `npm --prefix web run build` before `npm --prefix web run test:e2e` is required whenever switching branches or checking out updated source.
