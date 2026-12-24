# 06. Software Implementation Report (`editor-ui`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `editor-ui` (`web_editor` in `docs/ontology.cue`)  
> **Tasks Completed:** `EUI-1` through `EUI-9` (unit/integration/build/E2E verified: `9` Vitest suites / `30` tests + `22/22` Playwright E2E tests passing)

---

## 1. Summary of Implemented Artifacts

### 1.1 Frozen Cross-Domain Contracts (`web/src/contracts/`)
- Upgraded `score.ts`, `errors.ts`, `commands.ts`, `lint.ts`, `interop.ts`, `ports.ts`, `engraver.ts`, `playback.ts`, and `index.ts` verbatim from `04a-trd-i-c4.md` Section 6.3–6.4 (`ScoreDTO` v2.0, 16 `DomainErrorCode`s, 25 `Command` variants, `LintDiagnostic`, `DslStripRequest`/`DslSyntaxError`, `MusicXMLWarning`, `RehearsalLinkParams`, `EventHitBox.noteheadCenterY`/`mNumBBox`, `PlaybackPort` with `hotSwapPlan`/`MixState`/`StagePosition`/`LoopBracket`/`TempoTrainerConfig`/`auditionChord`).
- Preserved `web/src/contracts/rational.ts` as the single Shared Kernel `Rational` value object.

### 1.2 Pure Domain Core (`web/src/editor/domain/`)
All 14 pure domain modules have `0` DOM/browser/WASM/Verovio/WebAudio/adapter imports, `0` duplicate `Rational` classes, and are strictly `<= 500` LOC (`editorSession.ts` = 434 LOC):
- `cursor.ts`: Multistaff `CursorPosition` VO (`partId`, `staffId`, `voiceSlot`, `measureId`, `offset` | `ghost-end`), `stepStaff` (`K`/`J`), `toggleVoiceSlot` (`V`), `findTiedContinuationIds`, cross-barline `advanceAfterInsert`.
- `selection2d.ts`: Immutable `Selection2D` VO (`Event | VerticalSlice | VoicePhrase | RegionBlock`) enforcing contiguous 2D rectangles, `resolveVocalSliceInfo`, and atomic `BatchCommand` builders.
- `durationSelection.ts`: `DurationSelection` VO (`1=1/32..6=1/1, 7=1/BeatType`, dotted `×3/2`).
- `shadowRhythm.ts`: `ShadowRhythmPolicy` Strategy (`0.55`/`0.30` stems, manual duration override, auto-resume at next Soprano onset).
- `chordStack.ts`: `ChordStackSession` VO (`S->A->T->B` vertical entry + cumulative MIDI pitch list).
- `rehearsalState.ts`: `RehearsalState` VO (Spotlight, HardSolo, MissingOne with 100% visual visibility, Choral Arc 2D Stage defaults, LoopBracket, TempoTrainer, `#s=` link hydration for both shorthand and full role names).
- `specifications.ts`: Composable `Specification<T>` predicates (`CanMutateInPostureSpec`, `CanHotEditWhilePlayingSpec`, `RequiresStopBeforeEditSpec`, `IsGhostEndAppendSpec`, `CanApplyVoicingTransformSpec`, `IsArrangeOnlyOverlayVisibleSpec`, `IsValidCustomMeterSpec`, `RequiresDirtyDiscardConfirmSpec`).
- `ports.ts`: 15 ISP-segregated consumer-owned interfaces (`<= 4` methods each).
- `actions.ts`, `effects.ts`, `keyIntentPolicy.ts` (4-scope collision-free keymap), `editorSession.ts` (Aggregate Root reducer with Hot-Edit, Paused-Stop, ReadOnlyHashLock, and zero-mutation error guards).
- `overlayProjector.ts` & `hitTestIndex.ts`: Arrange/Rehearse overlay projection (`0` Arrange/Linter nodes in `rehearse`), wrap-safe multi-staff `PlayheadInterpolationStrategy`, and `0`-WASM `SpatialHitTestIndex`.

### 1.3 Adapters, Styles, Composition Root & E2E (`web/src/editor/adapters/`, `web/src/styles/`, `web/src/main.ts`, `web/e2e/`)
- `tokens.css` & `editor.css`: `36px` Chrome Detox header, `data-spotlight-staff` `0ms` CSS dimming (`opacity: 0.28`), mobile `390×844` Rehearsal Dock (`>= 44×44px` tap targets).
- Arrange & Shared Views: `ChromeHeaderView` (`<= 6` controls), `OnCanvasTokenView`, `CursorMicroHudView`, `MiniDslStripView`, `CommandPaletteView`, `ShortcutModalView`, `ChoralLinterRailView` (hidden in Rehearse), `EmptyPresetView`, `ImportErrorBannerView`, `DomFocusAdapter`, `RehearseDockView` (`140×80px` 2D Stage + Tempo Trainer), `SheetViewport`, `SvgOverlayRenderer` (`pointer-events: none`, 0-alloc playhead), `BrowserFileAdapter`, `EditorShell` (`rAF` coalescing, `hotSwapPlan`, `#s=` hydration, `window.__jiwaMetrics`), and `main.ts`.
- Offline Playwright E2E specs (`web/e2e/ac01..ac17*.spec.ts`) mapped to `03c-test-fixtures.md`.

---

## 2. Deterministic Verification Results

- `bizwf ontology check`: **PASS** (`123 files checked`).
- `npx vitest run src/editor/`: **PASS** (`9` test files, `30` tests, `0` failures).
  - Includes `domainPurity.test.ts` (500-LOC ratchet & purity, `editorSession.ts` = 461 LOC), `valueObjects.test.ts`, `keyIntentPolicy.test.ts`, `editorSession.test.ts`, `overlayProjector.test.ts`, `chromeViews.test.ts`, `rehearseDock.test.ts`, `viewportAndFile.test.ts`, `editorShell.test.ts`.
- `npx tsc --noEmit`: **PASS** (`0` errors).
- `npm run build` (`vite build`): **PASS** (`dist/assets/index-*.js` `56.00 KB` + `onCanvasTokenView-*.js` `1.57 KB` + `*.css` `1.68 KB` = `59.25 KB` gzipped, within `<= 100 KB` budget).
- `npx playwright test --reporter=line`: **PASS** (`22/22` tests passing in `13.8s`, `0` failures).
- Static out-of-scope audit (`! grep -REn 'TakeGroup|notasi\.angka|agentic-audition|mcpBridge' src/editor src/contracts src/main.ts`): **PASS** (`0` matches).

## 3. Tech Lead Review Fixes Applied
1. Wired `createWebAudioPlayer({ forceSynth })` and `createVerovioEngraver()` cleanly in `web/src/main.ts` with zero `as never` / `as unknown as` casts and single `window.location.search` parse.
2. Restored `Shift+ArrowUp/Down`, `Cmd/Ctrl+ArrowUp/Down` (`±1` octave), `Home`/`End` (`MoveBoundary`), Rehearse `L` (`ToggleLoopBracket`), and NoteEntry/GhostEnd `lastEnteredEventId`/`previousEventBeforeSlot` target continuity in `keyIntentPolicy.ts` and `editorSession.ts`.
3. Added idempotent `SetPosture` in `ChromeHeaderView`/`EditorSession`, handled `LoadDemo`, `ScrollEventIntoView`, `SaveSucceeded` (clearing dirty dot), `RequiresDirtyDiscardConfirmSpec` + `StopPlayback` before file load, `ui.isEditingTextInput(ev.target)` guard, and `setDirtyUnloadGuard(false)` + playback `dispose()` in `EditorShell.dispose()`.
4. Implemented active-path telemetry tracking (`wasmCallsInRaf`, `wasmCallsInHover`, `verovioRendersOnSpotlight`) and exposed `window.__jiwaMetrics` as a read-only frozen getter.
5. Updated `SheetViewport` to use SVG `createSVGPoint()` + `getScreenCTM().inverse()` (with jsdom fallback) and `IntersectionObserver` multi-page virtualization (`> 4` pages).
6. Pre-filled Key/Meter/Tempo/Composer/Pickup values + added `SetStaffClef` selector in `OnCanvasTokenView`, restored dashed amber paused playhead (`isPaused`) in `SvgOverlayRenderer`, and emitted per-system `loopBrackets` in `OverlayProjector`.
## 4. E2E Revision Fixes Applied
1. Added `[hidden] { display: none !important; }` in `web/src/styles/editor.css` so hidden `.jiwa-modal-backdrop` and flex overlays cannot intercept pointer events on Share `#s=`, Empty Preset buttons, or Rehearse Dock controls.
2. Removed `transition: opacity 120ms ease` on `.jiwa-sheet[data-spotlight-staff]` in `web/src/styles/editor.css` for true `0ms` CSS Spotlight dimming (`opacity: 0.28`).
3. Separated `.jiwa-palette-input` (`CommandPaletteView`) and `.jiwa-token-input` (`OnCanvasTokenView`) from `.jiwa-dsl-input` (`MiniDslStripView`) to eliminate strict-mode locator collisions.
4. Rendered `.jiwa-shadow-stem` and `.jiwa-loop-bracket` as non-zero-width/height SVG `<rect>` elements in `SvgOverlayRenderer` so Playwright `toBeVisible()` succeeds.
5. Set explicit `.jiwa-page` width (`page.width`) and targeted the notation `<svg:not(.jiwa-overlay)>` CTM in `SheetViewport.toViewBoxCoords` so click hit-testing (`ac09-hitmap-latency`) maps accurately.
6. Added `stopIfPaused` + `RenderOverlay` in `EditorSession` on `EnterNoteEntry`, `MoveSelection`, and `ErrBarOverflow` (`TriggerOverflowFlash`), and cleared `status-assertive` when overflow/error clears in `ChromeHeaderView`.
7. Added `save-btn`, `open-btn`, `status-assertive`, and `import-error-banner` `data-testid`s and updated `web/e2e/helpers/offlineHarness.ts` and Epic 1/2 E2E specs (`ac02`, `ac04`, `ac08`, `ac09`, `ac11`, `ac12`, `ac13`, `ac16`) to match Epic 2's Chrome Detox UI and Flow Auto-Tie behavior.
8. Initialized `this.root.hidden = true` in `CursorMicroHudView`, `ChoralLinterRailView`, and `OnCanvasTokenView` constructors, called `this.renderViews(this.session.snapshot())` immediately after `container.replaceChildren(app)` in `EditorShell.mount()`, and hardened `bootSatbEditorOffline` to wait for `.jiwa-micro-hud` to contain `"Note Entry"` when `preset=` is present.
