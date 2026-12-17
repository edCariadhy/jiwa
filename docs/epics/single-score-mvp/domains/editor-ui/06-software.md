# 06. Software Implementation Report (`editor-ui`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `editor-ui`  
> **Upstream Contracts:** `05a-trd-ii.md`, `05b-tasks.md`, `04a-trd-i-c4.md` (§5.3–5.4), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `AGENTS.md`  
> **Status:** Ready for Tech Lead Review (`EUI-1`–`EUI-8` verified; SEiT Black-Box E2E revision findings resolved and all 8 Playwright E2E tests passing)

---

## 1. Delivered Tasks & Blast Radius Summary

| Task | Scope Implemented | Primary Artifacts | Verification Status |
| :--- | :--- | :--- | :--- |
| **`EUI-1`** | Web workspace & frozen cross-domain contracts (`04a` §5.3–5.4) | `web/package.json`, `web/package-lock.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/playwright.config.ts`, `web/index.html`, `web/src/contracts/*.ts` | **PASS** (`tsc --noEmit`, `0` external URLs) |
| **`EUI-2`** | Pure value objects, `Specification<T>` predicates & ISP ports (`<= 4` methods) | `web/src/editor/domain/{rational,cursor,durationSelection,specifications,ports}.ts` | **PASS** (`valueObjects.test.ts`: 5/5) |
| **`EUI-3`** | `EditorSession` Aggregate Root reducer & `KeyIntentPolicy` (39-key *Happy Birthday* trace, pre-transition `PlayStartTarget` capture, `PlaybackPausedSynced`, dynamic `targetVoiceId` reconciliation, read-only `Playing` guard, `Paused` cancel, `ErrBarOverflow` self-loop) | `web/src/editor/domain/{actions,effects,keyIntentPolicy,editorSession}.ts` | **PASS** (`keyIntentPolicy.test.ts`: 5/5, `editorSession.test.ts`: 3/3) |
| **`EUI-4`** | `OverlayProjector` (system-wrap-safe playhead strategy), `SpatialHitTestIndex`, & domain purity audit | `web/src/editor/domain/{overlayProjector,hitTestIndex}.ts` | **PASS** (`overlayProjector.test.ts`: 3/3, `domainPurity.test.ts`: 1/1; all domain files `<= 485` LOC) |
| **`EUI-5`** | Design tokens (`03b` §1), 3-band calm single-sheet CSS, accessible `TopBarView` (focus-return, custom `5/10` & `8/10` popover, adaptive `7: 1/D`), `StatusBarView` (`polite` + `assertive`), `ShortcutModalView`, `ImportErrorBannerView`, `DomFocusAdapter` | `web/src/styles/{tokens,editor}.css`, `web/src/editor/adapters/{topBarView,statusBarView,shortcutModalView,importErrorBannerView,domFocusAdapter}.ts` | **PASS** (`chromeViews.test.ts`: 3/3) |
| **`EUI-6`** | Multi-page virtualized `SheetViewport` (`> 4` pages `IntersectionObserver` + active-page mounting, CTM pointer hit-testing), zero-allocation `SvgOverlayRenderer`, `BrowserFileAdapter` (`beforeunload` guard) | `web/src/editor/adapters/{sheetViewport,svgOverlayRenderer,browserFileAdapter}.ts` | **PASS** (`viewportAndFile.test.ts`: 4/4) |
| **`EUI-7`** | `EditorShell` Coordinator, Composition Root (`main.ts`) & Integration Harness | `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/editor/__tests__/fakes.ts` | **PASS** (`editorShell.test.ts`: 2/2) |
| **`EUI-8`** | Offline Playwright E2E suite mapped 1-to-1 to `03c-test-fixtures.md` (`AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-11`, `AC-12`, `AC-13`, `AC-16`) & Vite production bundle budget check | `web/e2e/helpers/offlineHarness.ts`, `web/e2e/ac*.spec.ts` (8 files) | **PASS** (`8/8` Playwright E2E specs; bundle `36.56 kB <= 80 KB`) |

---

## 2. Tech Lead Revision Resolution Log

1. **Critical `AC-11` Playback Start & Pause Sync Bug (`editorSession.ts`, `effects.ts`, `actions.ts`, `editorShell.ts`):**
   - `applyPlayToggle()` now captures `target: PlayStartTarget` (`zero` | `paused` | `event`) **before** mutating `this._mode = "Playing"`, passing `target` on the `StartPlayback` effect to `EditorShell` -> `session.resolvePlayStartSec(plan, eff.target)`.
   - `EditorShell` `case "PausePlayback"` captures `const pausedSec = this.pbCtrl.pause()` and dispatches `{ type: "PlaybackPausedSynced", pausedSec }` back into `EditorSession` so resume from `Paused` starts at the exact paused timestamp.
   - Added Vitest unit and `EditorShell` integration tests covering `Space` from mid-score `NoteEntry`, `Navigate` selection, `Paused` resume at exact `pausedSec`, `GhostEndCursor` (`-> 0`), and `Shift+Space` (`-> 0`).
2. **Dynamic `targetVoiceId` & `main.ts` Core Client Glob (`editorSession.ts`, `effects.ts`, `main.ts`):**
   - Replaced hardcoded `"v_1"` in `delete-event` reconciliation with `origin.targetVoiceId` captured from `located.voiceId` (`Measure 2` `v_2` tested in `editorSession.test.ts`).
   - Updated `web/src/main.ts` `import.meta.glob` to check both `./core-client/index.ts` and `./core-client/wasmClient.ts`.
3. **Playwright E2E Oracle Gaps (`ac11-playback-sync.spec.ts`, `ac16-flexible-meter-300bars.spec.ts`):**
   - `ac11-playback-sync.spec.ts` now asserts `Space` pause -> `Space` resume does not reset playhead `x1` to `0`, and asserts stale-playhead cancellation (`.jiwa-playhead[display='inline']` cleared) on both `N` (`NoteEntry`) and `ArrowRight` (`Navigate`) from `Paused`.
   - `ac16-flexible-meter-300bars.spec.ts` now asserts `count > 1` rendered pages for the 300-bar score and exercises `8/10` alongside `5/10` with key `7` (`1/10`).

4. **SEiT Black-Box E2E Revision Resolution (`editor.css`, `topBarView.ts`, `svgOverlayRenderer.ts`, `ac13-cli-wasm-parity.spec.ts`):**
   - **Hidden Overlay Pointer Interception (`web/src/styles/editor.css`):** Added `[hidden] { display: none !important; }` so `.jiwa-modal-backdrop`, `.jiwa-popover`, `.jiwa-error-banner`, and `.jiwa-inline-error` (whose author rules set `display: flex` or `display: block`) are genuinely hidden when `element.hidden = true` and no longer intercept clicks on `[data-testid="save-btn"]` or the score canvas.
   - **TopBar Focus-Return on `Enter`/`Escape` (`web/src/editor/adapters/topBarView.ts`):** Added `keydown` handling (`Enter` -> `commitTempo()`, `Escape` -> revert `lastTempoBpm`, blur, `focusCanvas()`) on `tempoInput` so pressing `Enter` when BPM is unchanged (`120`) still returns focus to the score canvas before `AC-2` *Happy Birthday* keyboard entry; also added `Enter`/`Escape` keyboard handling to custom meter popover inputs (`beatsInput`, `beatTypeInput`).
   - **2D Overflow Caret Bounding Box (`web/src/editor/adapters/svgOverlayRenderer.ts`):** Wrapped the caret stem and top/bottom serifs in `<g class="jiwa-caret [jiwa-caret-overflow]">` so `.jiwa-caret-overflow` has a non-zero 2D bounding box (`width = 2 * serifHalfWidth`, `height = y2 - y1`) rather than a zero-width vertical `<line>` treated as hidden in Chromium (`AC-4`).
   - **CLI Replay Script Alignment (`web/e2e/ac13-cli-wasm-parity.spec.ts`):** Updated `PutEvent` replay commands to use `score-core`'s actual initial voice IDs (`v_7` for `m_1`, `v_8` for `m_2`) and canonical `RationalOffset` fractions (`{ num: 0, den: 1 }`, `{ num: 1, den: 2 }`).
   - Added Vitest regression tests in `chromeViews.test.ts` and `viewportAndFile.test.ts`.

---

## 3. Observed Verification Evidence

Executed after final edits:

1. **Go Core Suite:**
   - Command: `go test -race -count=1 ./...`
   - Result: Exit `0` (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core` all passed).
2. **TypeScript Strict Check:**
   - Command: `cd web && npx tsc --noEmit`
   - Result: Exit `0` (`strict: true`, `noUncheckedIndexedAccess: true`, `isolatedModules: true`).
3. **Vitest Full Web Suite:**
   - Command: `cd web && npx vitest run`
   - Result: **`25` test files passed, `96` tests passed, `0` failed** (`1.55s`), including `chromeViews.test.ts` (3 tests), `viewportAndFile.test.ts` (4 tests), and `domainPurity.test.ts` (1 test).
4. **Production Build & Gzipped Bundle Budget (`AC-15`):**
   - Command: `cd web && npm run build`
   - Output:
     - `dist/assets/index-CoAO1vnE.js`: **`34.58 kB`** gzipped
     - `dist/assets/index-rx2Y-6Ky.css`: **`1.98 kB`** gzipped
     - Combined JS + CSS gzipped: **`36.56 kB` (`<= 80 KB` ceiling)**
5. **Playwright Black-Box Offline E2E Suite (`EUI-8`):**
   - Command: `cd web && npx playwright test --timeout=15000`
   - Result: **`8 passed (6.3s)`** (`ac02`, `ac04`, `ac08`, `ac09`, `ac11`, `ac12`, `ac13`, `ac16` — 0 console/page errors, 0 external network requests).
6. **Workflow Integrity Gate:**
   - Verified with `bizwf check --epic single-score-mvp` and handed off via `bizwf handoff --epic single-score-mvp --artifact software --domain editor-ui`.
