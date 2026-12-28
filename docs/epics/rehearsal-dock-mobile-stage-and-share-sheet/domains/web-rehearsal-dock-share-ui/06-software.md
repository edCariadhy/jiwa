# 06. Software Implementation — `web-rehearsal-dock-share-ui`

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Bounded Domain:** `web-rehearsal-dock-share-ui` (Wave 2)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete & Verified (`RD1`–`RD6` Done; `goal-rehearsal-ux-oracle.sh` `9/11 = 81.82%` post-PR #78) — ready for Tier 2 Tech Lead review

---

## In Three Sentences

All Wave 2 tasks (`RD1`–`RD6`) are complete strictly within the declared `web-rehearsal-dock-share-ui` write scope with zero edits to `web/src/editor/domain/**`, `web/src/contracts/**`, `web/src/playback/**`, `pkg/core/**`, `cmd/**`, existing sibling E2E specs, or goal-protected paths. Every unit, typecheck, race, ontology, build, and Playwright check passes (`go test -race`: 11/11 packages, `bizwf ontology check`: 182 files / 0 diagnostics, `tsc --noEmit`: 0 errors, Vitest x2: 43/43 files / 324/324 tests, `ac15`/`ac16`/`ac17`/`ac27`/`ac28`/`ac29`: 14/14 passed). Following PR #78 (`74c1844`), `./scripts/goal-rehearsal-ux-oracle.sh` reaches `BIZWF_ORACLE_METRIC=81.82` (`9/11`, Checks 1–5 and 7–10 passing; only Epic 4's WAV stem export Checks 6 and 11 remain deferred by design).

---

## 1. Completed Tasks (`RD1` .. `RD6`)

| Task | Status | Summary |
| :--- | :---: | :--- |
| **`RD1`** | Done | Updated `web/src/styles/editor.css` with chromatic `data-active-voice` custom properties, WCAG-safe Tenor `#14151A` (Indigo/Pop) vs `#FFFFFF` (Lilac), spring `.jiwa-voice-pill` transitions, wrapping `.jiwa-rehearse-loop`/`.jiwa-rehearse-tempo`, scoped `.jiwa-rehearse-dock > .jiwa-stage-2d` mobile hide, `.jiwa-popover-tap` `44×44px` mobile sizing, `180px` mobile workspace clearance, `.jiwa-share-sheet`/`.jiwa-share-last-link`, and `prefers-reduced-motion` overrides. |
| **`RD2`** | Done | Added `web/src/editor/adapters/shareSheetView.ts` with `ShareSheetStemExportSlot`, `ShareSheetCallbacks`, pure zero-DOM `ShareSheetViewModel`, and modeless `ShareSheetView` (`share-close-btn`, `share-copy-full`, `partSig`-reconciled `share-copy-part-<slug>`, synchronous ellipsized `share-last-link`, local `Escape` containment, hidden Epic 4 `share-audio-slot`). |
| **`RD3`** | Done | Upgraded `web/src/editor/adapters/rehearseDockView.ts` with pure zero-DOM `RehearseDockViewModel`, `normalizeStagePointer`, chromatic `data-active-voice`, in-place `partSig` reconciliation, touch Loop Range Stepper (`1..N` bootstrap, bare integers, clamped bounds, `.jiwa-popover-tap`), persistent dock `loop-rep-badge`, and Mobile 2D Stage Popover appended strictly after inline desktop `.jiwa-stage-2d`. |
| **`RD4`** | Done | Updated `web/src/editor/adapters/chromeHeaderView.ts` (`share-trigger` toggling `share-sheet` with synced `aria-controls`/`aria-expanded`/`aria-pressed`, keeping 1 button in `share`) and `web/src/editor/adapters/editorShell.ts` (mounting `ShareSheetView` in `.jiwa-app` after `timbrePanel.root`, synchronous `RecordShareLink` with `buildRehearsalShareUrl` resilient to clipboard errors, preserved `ErrPayloadTooLarge` fallback, and window `Escape` popover dismissal without stopping playback). |
| **`RD5`** | Done | Expanded `rehearseDock.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts` (all 8 existing tests preserved verbatim), created `shareSheetView.test.ts`, and created offline Playwright E2E `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` (3/3 passed). |
| **`RD6`** | Done | Passed `go test -race -count=1 ./...` (11/11), `bizwf ontology check --json` (182 files, 0 diagnostics), `tsc --noEmit`, two consecutive Vitest runs (43/43, 324/324), `vite build`, all 6 Playwright E2E specs (`ac15`–`ac17`, `ac27`–`ac29`, 14/14), protected-path zero-diff audit, and `./scripts/goal-rehearsal-ux-oracle.sh` at `9/11` (`BIZWF_ORACLE_METRIC=81.82`) after PR #78 (`74c1844`). |

---

## 2. Changed Files & Protected-Path Audit

| File | Action | LOC | Notes |
| :--- | :---: | :---: | :--- |
| `web/src/styles/editor.css` | Modified | — | Chromatic dock vars, Tenor contrast, popovers, mobile `390×844` layout, Share Sheet, reduced motion |
| `web/src/editor/adapters/shareSheetView.ts` | Created | 267 | `ShareSheetViewModel`, `ShareSheetStemExportSlot`, modeless `ShareSheetView` |
| `web/src/editor/adapters/rehearseDockView.ts` | Modified | 560 | `RehearseDockViewModel`, `normalizeStagePointer`, chromatic `partSig` dock, Loop Stepper, rep badge, mobile stage popover |
| `web/src/editor/adapters/chromeHeaderView.ts` | Modified | 261 | `share-trigger` popover toggle + ARIA sync (1 button, `<= 6` groups) |
| `web/src/editor/adapters/editorShell.ts` | Modified | 728 | `.jiwa-app` mount, synchronous `RecordShareLink` + clipboard error guard, window `Escape` dismissal |
| `web/src/editor/adapters/__tests__/rehearseDock.test.ts` | Modified | — | `M5.1`, `M5.2`, `M6.1`–`M6.5`, `M7.1`, `M7.3`, mobile drag rect normalization |
| `web/src/editor/adapters/__tests__/shareSheetView.test.ts` | Created | — | SATB/SSAATTBB slugs, `partSig` identity, synchronous `share-last-link`, hidden/enabled Epic 4 slot, `Escape` |
| `web/src/editor/adapters/__tests__/chromeViews.test.ts` | Modified | — | `share-trigger` toggle & ARIA sync |
| `web/src/editor/__tests__/editorShell.test.ts` | Modified | — | All 8 original tests unmodified + `.jiwa-app` mount (`M8.2`), clipboard rejection (`M8.1`), window `Escape` (`M6.5`) |
| `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` | Created | — | Desktop chromatic/Tenor/motion/Loop Stepper/wrap, mobile `390×844` SATB & SSAATTBB + stage drag, Share Sheet round-trips |

**Protected & forbidden paths:** Zero edits (`git status --short` lists strictly the 10 implementation/test files above plus this `06-software.md`). `web/src/editor/domain/editorSession.ts` remains `475` LOC (`<= 480`); `web/src/editor/domain/ports.ts` remains `156` LOC (`15` interfaces).

---

## 3. Verification Evidence

- **CSS contract greps (`RD1` oracle):** Exit `0` (`data-active-voice="tenor"`, `#14151A`, `.jiwa-rehearse-dock > .jiwa-stage-2d`, `.jiwa-popover-tap`, `.jiwa-share-sheet`, `prefers-reduced-motion`).
- **Go race suite (`go test -race -count=1 ./...`):** Exit `0` — all 11 packages passed (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core` and all 8 subpackages).
- **Ontology check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":182,"diagnostics":null}`.
- **TypeScript typecheck (`npm --prefix web run typecheck`):** Exit `0` (`0` errors).
- **Vitest consecutive runs (`npm --prefix web run test -- --run` x2):** Both exit `0` — `43 passed (43)` files, `324 passed (324)` tests (`domainPurity.test.ts` & `valueObjects.test.ts` green).
- **Production build (`npm --prefix web run build`):** Exit `0` (`526ms`).
- **Offline Playwright E2E (`ac15`, `ac16`, `ac17`, `ac27`, `ac28`, `ac29`):** Exit `0` — **`14 passed (18.1s)`**, zero console/page/network errors.
- **Goal Rehearsal UX Oracle (`./scripts/goal-rehearsal-ux-oracle.sh`, post-PR #78 `74c1844`):**
  ```text
  BIZWF_ORACLE_METRIC=81.82
  CHORAL_WEDGE_SUMMARY: checks=9/11 threshold_ok=False
  [FAIL] check:stem-exporter-contracts: no RIFF/WAVE encoder implementation found under web/src/playback/
  [FAIL] check:e2e-offline-wav-stem-export: locator.click: Timeout 4000ms exceeded. Call log:  - waiting for getByTestId('export-stem-full')
  ```
  Meets Epic 3's `RD6` bar (`>= 9/11` / `81.82%`), with Checks 1–5 and 7–10 all passing (including newly passing Check 9 `check:e2e-playful-rehearsal-beat-click-and-8voice` and Check 10 `check:e2e-mobile-390-stage-and-share-sheet`). Note: the script exits `1` (`threshold_ok=False`) solely because the remaining 2 checks (`check:stem-exporter-contracts` and `check:e2e-offline-wav-stem-export`) belong to Vertical Epic 4.

---

## 4. Non-Blocking Craft Note & Epic 4 Handoff

- **Epic 4 extension slot ready:** `ShareSheetView` mounts `[data-testid="share-audio-slot"]` strictly hidden with `0` buttons (`M8.4`) and accepts `ShareSheetStemExportSlot` via `ShareSheetCallbacks` (`export-stem-full`, `export-stem-part-<slug>`, `stem-export-status`).
- **Adapter size note:** `web/src/editor/adapters/rehearseDockView.ts` is `560` LOC (adapter, not pure domain). Pure domain files remain strictly `<= 500` LOC (`editorSession.ts` = `475` LOC). Future cleanup may extract `RehearseDockViewModel` + `normalizeStagePointer` into a dedicated `rehearseDockViewModel.ts` helper if the adapter continues growing in Epic 4.
