# 05b. Implementation Tasks & Verification DAG (`editor-ui`)

> **Epic:** `single-score-mvp` (`jiwa` — Epic 1)  
> **Bounded Domain:** `editor-ui`  
> **Upstream Contracts:** `05a-trd-ii.md`, `04a-trd-i-c4.md` (Section 5.3–5.4), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`  
> **Exclusive Write Scope:** `web/package.json`, `web/package-lock.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/playwright.config.ts`, `web/index.html`, `web/src/contracts/**`, `web/src/styles/**`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`

---

## Dependency Overview (Topological Order)

| Task ID | Title | `deps` | Primary Target | Linked ACs |
| :--- | :--- | :--- | :--- | :--- |
| **`EUI-1`** | Bootstrap `web/` Workspace & Frozen Cross-Domain Contracts | `[]` | `web/src/contracts/**`, toolchain configs | `AC-14`, `AC-15` |
| **`EUI-2`** | Pure Domain Value Objects, Specifications & ISP Ports | `["EUI-1"]` | `web/src/editor/domain/{rational,cursor,durationSelection,specifications,ports}.ts` | `AC-5`, `AC-16` |
| **`EUI-3`** | `EditorSession` Aggregate Root Reducer & `KeyIntentPolicy` | `["EUI-2"]` | `web/src/editor/domain/{actions,effects,keyIntentPolicy,editorSession}.ts` | `AC-2`, `AC-4`, `AC-7`, `AC-8`, `AC-11`, `AC-16` |
| **`EUI-4`** | `OverlayProjector`, `SpatialHitTestIndex` & Domain Purity Audit | `["EUI-3"]` | `web/src/editor/domain/{overlayProjector,hitTestIndex}.ts` | `AC-4`, `AC-9`, `AC-11`, `AC-14` |
| **`EUI-5`** | Design Tokens, Calm Single-Sheet CSS & Accessible Chrome Views | `["EUI-3"]` | `web/src/styles/**`, `web/src/editor/adapters/{topBarView,statusBarView,shortcutModalView,importErrorBannerView,domFocusAdapter}.ts` | `AC-4`, `AC-12`, `AC-14`, `AC-16` |
| **`EUI-6`** | Multi-Page Virtualized `SheetViewport`, `SvgOverlayRenderer` & `BrowserFileAdapter` | `["EUI-4", "EUI-5"]` | `web/src/editor/adapters/{sheetViewport,svgOverlayRenderer,browserFileAdapter}.ts` | `AC-9`, `AC-11`, `AC-12`, `AC-16` |
| **`EUI-7`** | `EditorShell` Coordinator, Composition Root (`main.ts`) & Integration Harness | `["EUI-5", "EUI-6"]` | `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, standalone fakes | `AC-2`, `AC-8`, `AC-11`, `AC-12`, `AC-15` |
| **`EUI-8`** | Offline Playwright E2E Suite (`AC-2`..`AC-16`) & Bundle Size Gate | `["EUI-7"]` | `web/e2e/**/*.spec.ts`, production bundle budget check | `AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-11`, `AC-12`, `AC-13`, `AC-15`, `AC-16` |

---

## Detailed Task Specifications

### `EUI-1` — Bootstrap `web/` Workspace & Frozen Cross-Domain Contracts

- **deps:** `[]`
- **blast_radius:**
  - `web/package.json`
  - `web/package-lock.json`
  - `web/tsconfig.json`
  - `web/vite.config.ts`
  - `web/playwright.config.ts`
  - `web/index.html`
  - `web/src/contracts/score.ts`
  - `web/src/contracts/errors.ts`
  - `web/src/contracts/commands.ts`
  - `web/src/contracts/ports.ts`
  - `web/src/contracts/engraver.ts`
  - `web/src/contracts/playback.ts`
  - `web/src/contracts/index.ts`
- **Implementation Notes:**
  - Configure TypeScript with `"strict": true`, `"noUncheckedIndexedAccess": true`, `"exactOptionalPropertyTypes": false`, `"isolatedModules": true`, `"noEmit": true`.
  - Author `web/src/contracts/*` **verbatim** from `04a-trd-i-c4.md` Section 5.3–5.4 (zero runtime business logic inside `contracts/`; include `pitchInput?: { readonly step: PitchStep }` on `PutEvent` and `AppendMeasureAndPutEvent`).
  - Configure `web/playwright.config.ts` to run against local Vite preview/dev server (`127.0.0.1`) with zero external network dependencies.
  - Ensure `web/index.html` loads zero external fonts, scripts, or stylesheets (`AC-15`).
- **oracle:**
  ```bash
  cd web && npm ci && npx tsc --noEmit && ! grep -REn 'https?://' index.html src/contracts/
  ```
- **done_when:**
  - `npx tsc --noEmit` exits `0` with strict mode enabled.
  - All 6 contract modules (`score`, `errors`, `commands`, `ports`, `engraver`, `playback`) and barrel `index.ts` export the exact frozen types from `04a-trd-i-c4.md` Section 5.3–5.4 with zero runtime logic.
  - `web/index.html` contains zero external HTTP/HTTPS URLs.

---

### `EUI-2` — Pure Domain Value Objects, Specifications & ISP Ports

- **deps:** `["EUI-1"]`
- **blast_radius:**
  - `web/src/editor/domain/rational.ts`
  - `web/src/editor/domain/cursor.ts`
  - `web/src/editor/domain/durationSelection.ts`
  - `web/src/editor/domain/specifications.ts`
  - `web/src/editor/domain/ports.ts`
  - `web/src/editor/domain/__tests__/valueObjects.test.ts`
- **Implementation Notes:**
  - Implement immutable `RationalOffset` (`of`, `add`, `sub`, `compare`, `equals`, `isZero`, `toFractionDTO`, `toDisplayString`, `effectiveCapacity`) using exact integer `gcd` reduction (`0` floating-point beat math).
  - Implement `CursorPosition` (`slot`, `ghostEnd`, `isGhostEnd`, `resolveEventAt`, `advanceAfterInsert`, `stepEvent`, `stepMeasure`, `jumpBoundary`) over read-only `ScoreDTO` including Bar 0 pickup overrides and non-dyadic `5/10` & `8/10` bars.
  - Implement `DurationSelection` (`2–6` dyadic + `7` adaptive `1/BeatType` returning `{1, 10}` in `5/10` & `8/10`).
  - Implement composable `Specification<T>` (`CanMutateScoreSpec`, `RequiresStopBeforeEditSpec`, `IsGhostEndAppendSpec`, `IsValidCustomMeterSpec`, `RequiresDirtyDiscardConfirmSpec`).
  - Define all segregated consumer-owned interfaces in `ports.ts` with **strictly `<= 4` methods per interface** (`CommandDispatcherPort`, `ScoreQueryPort`, `ScorePersistencePort`, `AsyncLifecyclePort`, `ScoreEngraverPort`, `PlaybackControlPort`, `PlaybackPlanPort`, `PlaybackObserverPort`, `SheetOverlayViewPort`, `BrowserFilePort`, `UiInteractionPort`), verified via TypeScript structural assignability tests against frozen `ScoreCorePort`, `EngraverPort`, and `PlaybackPort`.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - All unit tests pass for exact rational reduction (`16 × 1/16 === 1/1`, `5/10 === 1/2`, `8/10 === 4/5`), pickup `effectiveCapacity`, `GhostEndCursor` transition on final beat, `DurationSelection("7")` resolving `1/10`, and all 5 `Specification<T>` predicates.
  - Compile-time type assertions confirm `ScoreCorePort`, `EngraverPort`, and `PlaybackPort` satisfy every segregated interface in `ports.ts`, and no interface in `ports.ts` exceeds 4 methods.

---

### `EUI-3` — `EditorSession` Aggregate Root Reducer & `KeyIntentPolicy`

- **deps:** `["EUI-2"]`
- **blast_radius:**
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/effects.ts`
  - `web/src/editor/domain/keyIntentPolicy.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
- **Implementation Notes:**
  - Implement `KeyIntentPolicy` covering 100% of the frozen Sibelius laptop keymap (`02b-epic-prd.md` Decision 4): `2–6`, `7`, `A–G`, `R`, `=/-/0` (and aliases `+/ #/_`), arrows, `Shift+Up/Down` (`Cmd/Ctrl+Up/Down`), `Cmd/Ctrl+Left/Right`, `Home/End`, `N/Enter`, `Esc`, `Backspace/Delete`, `Cmd/Ctrl+B`, `Cmd/Ctrl+Backspace`, `Space`, `Shift+Space`, `Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`/`Ctrl+Y`, `Cmd/Ctrl+S`, `Cmd/Ctrl+O`, `?`, plus reserved-key hints (`1`, `.`) and text-input suppression (`Esc` only).
  - Implement `EditorSession` Aggregate Root + `EditorSessionFactory.createBooting()` enforcing every state transition in `05a-trd-ii.md` Section 1 & `05a-editor-ui-state.excalidraw`:
    - `Booting -> NoteEntry` (`NewClean`, Bar 0 Beat 0, duration `1/4`).
    - `NoteEntry` ghost-end continuity: `lastEnteredEventId` remains active on `GhostEndCursor` so `Shift+ArrowUp` immediately after Bar 3's final `D` targets that `D` before `AppendMeasureAndPutEvent` creates Bar 4 (`AC-2` *Happy Birthday* 39-key trace test!).
    - `ErrBarOverflow` self-loop: leaves AST snapshot, `cursor`, and `history` unchanged; emits `TriggerOverflowFlash(600ms)` + `AnnounceAssertive`.
    - `Playing` read-only guard: rejects `A–G`, `R`, `Backspace`, `Delete`, `Cmd/Ctrl+Z` with `0` `DispatchCommand` effects.
    - `Paused` stale-playhead cancel guard: `N`/`Enter`, arrows, click, `Undo`/`Redo` prepend `StopPlayback` before any edit/navigation effect; `VisibilityHidden` during `Playing` transitions to `Paused`.
    - `LoadFailed` preserves active score/cursor 100% untouched and sets `importError`; `LoadSucceeded` transitions cleanly to `Navigate` (`Saved`, first event selected).
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/keyIntentPolicy.test.ts src/editor/domain/__tests__/editorSession.test.ts
  ```
- **done_when:**
  - All unit tests pass, including: full 39-key *Happy Birthday* reducer trace (`docs/epics/single-score-mvp/fixtures/happy-birthday.fixture.json`) verifying exact command emission order and `GhostEndCursor` + `lastEnteredEventId` continuity; `Playing` read-only rejection (`0` commands); `Paused` stale-playhead cancellation; `ErrBarOverflow` zero-mutation preservation; `Dirty` badge derivation (`rev !== cleanRev`).

---

### `EUI-4` — `OverlayProjector`, `SpatialHitTestIndex` & Domain Purity Audit

- **deps:** `["EUI-3"]`
- **blast_radius:**
  - `web/src/editor/domain/overlayProjector.ts`
  - `web/src/editor/domain/hitTestIndex.ts`
  - `web/src/editor/domain/__tests__/overlayProjector.test.ts`
  - `web/src/editor/domain/__tests__/domainPurity.test.ts`
- **Implementation Notes:**
  - Implement `OverlayProjector.project(snapshot, renderedScore, plan?)` computing exact unified-`viewBox` geometry for all 7 visual elements in `03b-design.md` Section 5 (`NoteEntry` caret `staffTop - 10 .. staffBottom + 10` + `6px` serifs, `22×22` `lastEnteredEventId` halo, `30×32` dashed ghost `+` slot right of `contentEndX`, `Navigate` rounded selection pill `rx=6` + `6px` pad, `Playing` solid + filled diamond playhead, `Paused` dashed + hollow diamond playhead, `ErrBarOverflow` thickened amber caret + dashed overflow box).
  - Implement `OverlayProjector.projectPlayheadFastPath(frame, renderedScore, plan, isPaused)` with **system-wrap-safe interpolation**: when `nextEvent` is on another `systemIndex`/`pageIndex` (or absent), interpolate toward `measures.get(activeEvent.measureId).contentEndX`, guaranteeing `x` never decreases across system line wraps (`AC-11`).
  - Implement `SpatialHitTestIndex.hitTest(pageIndex, x, y, renderedScore)` with deterministic overlap tie-breaking and `<mRest>` support (`AC-9`).
  - Author `domainPurity.test.ts`: static source scan over every file in `web/src/editor/domain/*.ts` failing if any file references `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, or `../adapters/`.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/overlayProjector.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **done_when:**
  - Multi-system & multi-page playhead wrap tests confirm strictly non-decreasing `x` within each system and clean jump to next system/page at barline wrap.
  - Hit-test unit tests confirm clicking the center of every event (notes, rests, `<mRest>`) returns the exact `eventId`.
  - `domainPurity.test.ts` passes with `0` forbidden DOM/WASM/adapter imports in `web/src/editor/domain/`.

---

### `EUI-5` — Design Tokens, Calm Single-Sheet CSS & Accessible Chrome Views

- **deps:** `["EUI-3"]`
- **blast_radius:**
  - `web/src/styles/tokens.css`
  - `web/src/styles/editor.css`
  - `web/src/editor/adapters/topBarView.ts`
  - `web/src/editor/adapters/statusBarView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/importErrorBannerView.ts`
  - `web/src/editor/adapters/domFocusAdapter.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- **Implementation Notes:**
  - Implement `tokens.css` verbatim from `03b-design.md` Section 1 (`>= 4.5:1` contrast, system font stacks only, zero external fonts) and `editor.css` implementing the 3-band layout (`48px` top bar, centered `920px` multi-page paper sheet over `#f4f5f7` desk, `32px` status bar), responsive desktop breakpoints (`1024px–1199px`, `1200px–1439px`, `>= 1440px`), `:focus-visible` (`2px solid #0369a1`), `>= 32×32px` tap targets, and `@media (prefers-reduced-motion: reduce)`.
  - Implement `TopBarView` with all Epic 1 controls (`Title/Composer`, Key `C..Eb` major, Time presets `4/4, 3/4, 2/4, 6/8, 5/4, 7/8` + custom `Beats/BeatType` integer popover supporting `5/10` and `8/10` with invalid `<= 0` rejection, Pickup selector `None, 1/16..1/2, k/BeatType`, Tempo `40–240` BPM, Duration pills `2–6` + adaptive `7: 1/D`, Play/Pause, Undo/Redo, `+ Bar`, Open/Save, `?`) and strict **Focus-Return Contract** calling `uiInteraction.focusCanvas()` after every click/commit.
  - Implement `StatusBarView` (`role="status"`, `aria-live="polite"` + separate `aria-live="assertive"` region for `ErrBarOverflow` and import errors), `ShortcutModalView` (`560px` 2-column modal, focus trap + restore on `Esc`/`?`), and `ImportErrorBannerView` (dismissible red banner).
  - Verify **zero** Epic 2–4 UI controls or stubs (`AC-14`).
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/adapters/__tests__/chromeViews.test.ts
  ```
- **done_when:**
  - Vitest (`jsdom`/`happy-dom`) tests confirm every TopBar control dispatches the right `EditorAction` AND returns focus to the score canvas; custom meter popover accepts `5/10` & `8/10` and rejects `0/4` or `4/0`; adaptive pill `7` displays `1/10` in `5/10`; `aria-live="assertive"` populates on `ErrBarOverflow` and import error; `?` modal traps & returns focus on `Esc`.

---

### `EUI-6` — Multi-Page Virtualized `SheetViewport`, `SvgOverlayRenderer` & `BrowserFileAdapter`

- **deps:** `["EUI-4", "EUI-5"]`
- **blast_radius:**
  - `web/src/editor/adapters/sheetViewport.ts`
  - `web/src/editor/adapters/svgOverlayRenderer.ts`
  - `web/src/editor/adapters/browserFileAdapter.ts`
  - `web/src/editor/adapters/__tests__/viewportAndFile.test.ts`
- **Implementation Notes:**
  - Implement `SheetViewport` (`tabindex="0"`, `role="application"`, `aria-label="Score editor canvas. Press question mark for keyboard shortcuts."`) rendering stacked `.jiwa-page` containers with exact aspect-ratio virtualization for `> 4`-page (`300+` measure) scores (`IntersectionObserver` + always-mounted active cursor/playhead page).
  - Implement `SvgOverlayRenderer` sharing the **exact `viewBox`** of each Verovio page SVG (`pointer-events: none`), mutating pre-allocated `<g class="jiwa-playhead">` attributes in place during `updatePlayhead()` with `0` DOM element creation and `0` layout reads (`AC-11`).
  - Implement SVG CTM pointer conversion (`createSVGPoint` + `getScreenCTM().inverse()`) invoking `SpatialHitTestIndex.hitTest(...)` on `pointerdown` (`0` WASM calls on hover/click).
  - Implement `BrowserFileAdapter`: `.jiwa.json` download (`Blob` + `<a download>`), `<input type="file" accept=".jiwa.json,application/json">`, and `window.beforeunload` handler toggled strictly by `isDirty`.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/adapters/__tests__/viewportAndFile.test.ts
  ```
- **done_when:**
  - Unit tests verify exact `viewBox` synchronization between notation and overlay `<svg>` elements, in-place playhead attribute updates without node churn, 300-measure multi-page placeholder + active-page mounting, CTM pointer hit-testing, and `beforeunload` dirty guard attach/detach.

---

### `EUI-7` — `EditorShell` Coordinator, Composition Root (`main.ts`) & Integration Harness

- **deps:** `["EUI-5", "EUI-6"]`
- **blast_radius:**
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/main.ts`
  - `web/src/editor/__tests__/fakes.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **Implementation Notes:**
  - Implement `EditorShell` orchestrating `EditorSession` effects across all segregated ports (`CommandDispatcherPort`, `ScoreQueryPort`, `ScorePersistencePort`, `ScoreEngraverPort`, `PlaybackControlPort`, `PlaybackPlanPort`, `PlaybackObserverPort`, `SheetOverlayViewPort`, `BrowserFilePort`, `UiInteractionPort`):
    - Enforces **synchronous `playbackControl.unlock()`** inside `Space`/`Shift+Space`/Play click before any `await`.
    - Caches `PlaybackPlan` keyed by `history.revision`; invalidates on any successful mutation/load.
    - Handles `document.visibilitychange === "hidden"` by dispatching `VisibilityHidden` (`Playing -> Paused`).
    - Exposes read-only metrics (`window.__jiwaMetrics`) tracking `wasmCallsInRaf`, `wasmCallsInHover`, `lastRenderDurationMs`, `lastKeystrokeToPaintMs` (strictly read-only numbers, zero AST exposure).
    - Implements clean `dispose()` removing all `window`/`document` listeners, timers, and observers.
  - Implement `web/src/main.ts` parsing `EditorConfig` (`?audio=synth`, `pageWidthPx: 920`, `scale: 40`) and wiring `WasmScoreCoreClient`, `VerovioEngraver`, and `WebAudioPlayer` (note: while sibling domains are in parallel worktrees, compile-verify via `ScoreCorePort`/`EngraverPort`/`PlaybackPort` factories and verify full standalone behavior via deterministic `fakes.ts` in `editorShell.test.ts`).
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/__tests__/editorShell.test.ts && npx vitest run
  ```
- **done_when:**
  - All `editor-ui` Vitest suites pass `100%` (`0` failures).
  - Integration tests with fakes confirm: synchronous `unlock()` precedes `await play()`, `rAF` playhead callbacks make `0` calls to `ScoreCorePort`, `visibilitychange === 'hidden'` pauses playback, `ErrBarOverflow` skips `EngraverPort.render()` and triggers assertive announcement within `<= 100ms`, and `dispose()` detaches all listeners cleanly.

---

### `EUI-8` — Offline Playwright E2E Suite (`AC-2`..`AC-16`) & Bundle Budget Gate

- **deps:** `["EUI-7"]` *(full browser execution requires merged `score-core`, `engraver`, and `playback` containers at Stage 5/7 integration)*
- **blast_radius:**
  - `web/e2e/helpers/offlineHarness.ts`
  - `web/e2e/ac02-happy-birthday.spec.ts`
  - `web/e2e/ac04-overflow.spec.ts`
  - `web/e2e/ac08-undo-redo.spec.ts`
  - `web/e2e/ac09-hitmap-latency.spec.ts`
  - `web/e2e/ac11-playback-sync.spec.ts`
  - `web/e2e/ac12-save-load.spec.ts`
  - `web/e2e/ac13-cli-wasm-parity.spec.ts`
  - `web/e2e/ac16-flexible-meter-300bars.spec.ts`
- **Implementation Notes:**
  - `offlineHarness.ts`: aborts **every** non-localhost network request (`page.route('**/*', ...)`), fails any test on any `console.error` or uncaught `pageerror`, and reads golden fixtures directly from `docs/epics/single-score-mvp/fixtures/*.fixture.json`.
  - Map specs 1-to-1 to `03c-test-fixtures.md` SEiT oracles:
    - `ac02-happy-birthday.spec.ts`: runs exact 39-key keyboard script (`happy-birthday.fixture.json`) with zero pointer clicks after setup; asserts 9 bars, 25 notes + 1 auto-rest = 26 events, `12.50s` total duration, `<= 45` keys, `< 60s` wall-clock.
    - `ac04-overflow.spec.ts`: triggers `ErrBarOverflow` on `4/4` beat 3/4 + `Note(1/2)`; asserts amber caret feedback + `aria-live="assertive"` within `<= 100ms`, `0` AST/undo change, exact-fit `1/4` succeeds.
    - `ac08-undo-redo.spec.ts`: performs mixed edits including ghost-caret append, undoes all, redoes all, verifies byte-identical exported `.jiwa.json` and `isDirty` badge restoration.
    - `ac09-hitmap-latency.spec.ts`: asserts `100%` `eventId -> BBox` non-zero coverage (including `<mRest>`), clicking every event's bbox center selects that exact `eventId`, and 8-bar warm render p95 `< 50ms` (32-bar `< 120ms`).
    - `ac11-playback-sync.spec.ts`: verifies `Space` starts playback `< 300ms` (`0` external calls), playhead moves monotonically without sweeping backward across system line wraps, `Space` pauses/resumes without jump, `Esc` stops, mutating keys during `Playing` leave AST untouched, `N`/arrows during `Paused` clear playhead, and `wasmCallsInRaf === 0 && wasmCallsInHover === 0`.
    - `ac12-save-load.spec.ts`: exports & reloads `.jiwa.json` byte-identically; feeds all 11 vectors from `invalid-jiwa-json.fixture.json` verifying red error banner and untouched active score.
    - `ac13-cli-wasm-parity.spec.ts`: compares browser WASM exported `.jiwa.json` and `PlaybackPlan` JSON byte-for-byte against native `cmd/jiwa-cli` output across Golden Fixtures #1–#4.
    - `ac16-flexible-meter-300bars.spec.ts`: sets custom meters `5/10` and `8/10` via TopBar popover, enters `1/10` notes via key `7`, rejects `0/4`, verifies engraved numerals & `100%` hit-map; loads/edits measure `299` of a `300`-measure score and round-trips `.jiwa.json` cleanly.
  - Verify `vite build` gzipped JS + CSS bundle (`dist/assets/*.js`, `*.css`, excluding vendor WASM/audio) is **`<= 80 KB`**.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run && npm run build && npx playwright test
  ```
- **done_when:**
  - `npx tsc --noEmit`, `npx vitest run`, `npm run build`, and every Playwright E2E spec (`AC-2`, `AC-4`, `AC-8`, `AC-9`, `AC-11`, `AC-12`, `AC-13`, `AC-16`) pass with `0` failures, `0` console/page errors, and `0` external network calls.
  - Gzipped `web/src/` JS + CSS bundle size is `<= 80 KB`.
