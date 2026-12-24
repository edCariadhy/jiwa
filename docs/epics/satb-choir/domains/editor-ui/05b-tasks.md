# 05b. Implementation Tasks & Verification DAG (`editor-ui`)

> **Epic:** `satb-choir` (`jiwa` — Epic 2)  
> **Bounded Domain:** `editor-ui` (`web_editor` in `docs/ontology.cue`)  
> **Upstream Contracts:** `05a-trd-ii.md`, `04a-trd-i-c4.md` (Section 6.3–6.4), `03a-wireframe.md`, `03b-design.md`, `03c-test-fixtures.md`, `docs/ontology.cue`  
> **Exclusive Write Scope:** `web/package.json`, `web/package-lock.json`, `web/tsconfig.json`, `web/vite.config.ts`, `web/playwright.config.ts`, `web/index.html`, `web/src/contracts/**`, `web/src/styles/**`, `web/src/editor/**`, `web/src/main.ts`, `web/e2e/**`

---

## Dependency Overview (Topological Order)

| Task ID | Title | `deps` | Primary Target | Linked ACs |
| :--- | :--- | :--- | :--- | :--- |
| **`EUI-1`** | Upgrade Frozen Cross-Domain Contracts (`web/src/contracts/**`) | `[]` | `web/src/contracts/{score,errors,commands,lint,interop,ports,engraver,playback,index}.ts` | `AC-1`, `AC-2`, `AC-19` |
| **`EUI-2`** | Pure Multistaff Value Objects, `Selection2D`, `RehearsalState`, `Specification<T>` & ISP Ports | `["EUI-1"]` | `web/src/editor/domain/{cursor,selection2d,durationSelection,shadowRhythm,chordStack,rehearsalState,specifications,ports}.ts` | `AC-2`, `AC-7`, `AC-8`, `AC-9`, `AC-15`, `AC-16`, `AC-17` |
| **`EUI-3`** | 4-Scope `KeyIntentPolicy` & Evolved `EditorSession` Aggregate Root Reducer | `["EUI-2"]` | `web/src/editor/domain/{actions,effects,keyIntentPolicy,editorSession}.ts` | `AC-3`, `AC-6`, `AC-7`, `AC-8`, `AC-9`, `AC-10`, `AC-14`, `AC-15`, `AC-16`, `AC-17` |
| **`EUI-4`** | Multistaff `OverlayProjector`, `SpatialHitTestIndex` & Domain Purity / 500-LOC Audit | `["EUI-3"]` | `web/src/editor/domain/{overlayProjector,hitTestIndex}.ts`, `domainPurity.test.ts` | `AC-5`, `AC-7`, `AC-8`, `AC-12`, `AC-16`, `AC-20` |
| **`EUI-5`** | Chrome Detox CSS Tokens & Arrange Views (`36px` Header, Tokens, Micro-HUD, Strip, Palette, Linter Rail, Empty) | `["EUI-3"]` | `web/src/styles/**`, `web/src/editor/adapters/{chromeHeaderView,onCanvasTokenView,cursorMicroHudView,miniDslStripView,commandPaletteView,shortcutModalView,choralLinterRailView,emptyPresetView,importErrorBannerView,domFocusAdapter}.ts` | `AC-2`, `AC-6`, `AC-10`, `AC-12`, `AC-20` |
| **`EUI-6`** | `RehearseDockView` (Desktop + Mobile `390×844` Dock & `140×80px` 2D Stage) | `["EUI-3", "EUI-5"]` | `web/src/editor/adapters/rehearseDockView.ts` | `AC-15`, `AC-16`, `AC-17` |
| **`EUI-7`** | Continuous-Flow `SheetViewport`, Unified-`viewBox` `SvgOverlayRenderer`, CSS Spotlight & `BrowserFileAdapter` | `["EUI-4", "EUI-5"]` | `web/src/editor/adapters/{sheetViewport,svgOverlayRenderer,browserFileAdapter}.ts` | `AC-5`, `AC-7`, `AC-8`, `AC-12`, `AC-15`, `AC-16`, `AC-17`, `AC-18` |
| **`EUI-8`** | `EditorShell` Coordinator (Hot-Swap, `rAF` Coalescing, `#s=...` Hydration), Composition Root & Fake-Port Suite | `["EUI-6", "EUI-7"]` | `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/editor/__tests__/{fakes,editorShell}.test.ts` | `AC-6`, `AC-10`, `AC-14`, `AC-15`, `AC-16`, `AC-17`, `AC-18` |
| **`EUI-9`** | Offline Playwright E2E Suite (`AC-1`–`AC-20` + Epic 1 Regressions) & Bundle Budget Gate | `["EUI-8"]` | `web/e2e/**/*.spec.ts`, `dist/` bundle budget & static out-of-scope audit | `AC-1`..`AC-20` |

---

## Detailed Task Specifications

### `EUI-1` — Upgrade Frozen Cross-Domain Contracts (`web/src/contracts/**`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/contracts/score.ts`
  - `web/src/contracts/errors.ts`
  - `web/src/contracts/commands.ts`
  - `web/src/contracts/lint.ts`
  - `web/src/contracts/interop.ts`
  - `web/src/contracts/ports.ts`
  - `web/src/contracts/engraver.ts`
  - `web/src/contracts/playback.ts`
  - `web/src/contracts/index.ts`
- **Implementation Notes:**
  - Update all contract modules **verbatim** from `04a-trd-i-c4.md` Section 6.3–6.4 (`ScoreDTO` v2.0, `PartRole`, `ClefKind`, `EnsemblePreset`, `LyricDTO`, `SpanDTO`, 16 `DomainErrorCode`s, 25 `Command` variants, `LintDiagnostic`, `DslStripRequest`/`DslSyntaxError`, `MusicXMLWarning`, `RehearsalLinkParams`, `ScoreCorePort`, `ScoreDelta`, `EngraverPort` with `EventHitBox.noteheadCenterY`/`staffN`/`layerN`, `MeasureHitBox.mNumBBox`, `StaffHitBox`, `SystemHitBox`, `PlaybackPort` with `hotSwapPlan`, `MixState`, `StagePosition`, `LoopBracket`, `TempoTrainerConfig`, `auditionChord`, `onRateChange`).
  - Keep `web/src/contracts/rational.ts` untouched as the single canonical Shared Kernel `Rational` value object registered in `docs/ontology.cue` (zero duplicate `Rational` classes anywhere in `web/src/`).
  - Keep zero runtime business logic inside `web/src/contracts/` (apart from existing pure `Rational` VO).
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npx tsc --noEmit && ! grep -REn 'https?://' index.html src/contracts/
  ```
- **done_when:**
  - `bizwf ontology check` exits `0` with `0` diagnostics.
  - All frozen Section 6.4 types and port interfaces compile cleanly under `strict: true` and `noUncheckedIndexedAccess: true`.
  - `web/src/contracts/index.ts` re-exports every Epic 2 type cleanly while preserving `Rational` from `./rational`.

---

### `EUI-2` — Pure Multistaff Value Objects, `Selection2D`, `RehearsalState`, `Specification<T>` & ISP Ports

- **deps:** `["EUI-1"]`
- **blast_radius:**
  - `web/src/editor/domain/cursor.ts`
  - `web/src/editor/domain/selection2d.ts`
  - `web/src/editor/domain/durationSelection.ts`
  - `web/src/editor/domain/shadowRhythm.ts`
  - `web/src/editor/domain/chordStack.ts`
  - `web/src/editor/domain/rehearsalState.ts`
  - `web/src/editor/domain/specifications.ts`
  - `web/src/editor/domain/ports.ts`
  - `web/src/editor/domain/__tests__/valueObjects.test.ts`
- **Implementation Notes:**
  - Upgrade `CursorPosition` to full multistaff (`partId`, `staffId`, `voiceSlot`, `measureId`, `offset: Rational` | `GhostEndCursor`) with `stepStaff` (`K`/`J`), `toggleVoiceSlot` (`V`), `findTiedContinuationIds`, and cross-barline `advanceAfterInsert`.
  - Implement immutable `Selection2D` (`Event | VerticalSlice | VoicePhrase | RegionBlock`) enforcing single contiguous 2D rectangle normalization, `resolveVocalSliceInfo` (excluding Piano/rests/tied continuations), and atomic `BatchCommand` builders (`AC-7`, `AC-9`).
  - Upgrade `DurationSelection` to slots `"1".."7"` (`1/32..1/1 + 1/BeatType`) + `dotted: boolean` (`×3/2` exact `Rational`).
  - Implement `ShadowRhythmPolicy` (`0.55` active / `0.30` guide stems on A/T/B Voice 1 rests aligned with Soprano onset; manual duration override + auto-resume at next Soprano onset, `AC-8`) and `ChordStackSession` (`S->A->T->B` vertical entry + cumulative MIDI pitch list).
  - Implement `RehearsalState` with exact Choral Arc 2D Stage defaults (`S(0.22,0.20), A(0.78,0.20), T(0.35,0.65), B(0.65,0.65), Pno(0.50,0.85)`), `resolveSpotlightStaffN` (returning `null` for `full` AND `missing-one` so muted part stays `100%` visible), integer basis-point Tempo Trainer (`7500|9000|10000`, ramp cap `10000`), and URL focus normalization (`s|a|t|b|pno|all` AND `soprano|alto|tenor|bass|piano|all`).
  - Implement composable `Specification<T>` predicates in `specifications.ts` (`CanMutateInPostureSpec`, `CanHotEditWhilePlayingSpec`, `RequiresStopBeforeEditSpec`, `IsGhostEndAppendSpec`, `CanApplyVoicingTransformSpec`, `IsArrangeOnlyOverlayVisibleSpec`, `IsValidCustomMeterSpec`, `RequiresDirtyDiscardConfirmSpec`).
  - Author all 15 segregated consumer-owned interfaces in `ports.ts`, each strictly `<= 4` methods (ISP + DIP), with compile-time structural assignability tests against `ScoreCorePort`, `EngraverPort`, and `PlaybackPort`.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - Unit tests verify: multistaff `CursorPosition` navigation & cross-barline advance; `Selection2D` contiguous rectangle normalization & `BatchCommand` generation; `DurationSelection` `1/32` (`1`) + dotted `3/8`/`3/4` (`.`) + `1/10` (`7`); `ShadowRhythmPolicy` adoption, override, and auto-resume at next Soprano onset; `RehearsalState` Spotlight/HardSolo/MissingOne visibility & `focus=alto`/`focus=a` hydration; all `Specification<T>` predicates; and static ISP assertion (`<= 4` methods/interface in `ports.ts`).

---

### `EUI-3` — 4-Scope `KeyIntentPolicy` & Evolved `EditorSession` Aggregate Root Reducer

- **deps:** `["EUI-2"]`
- **blast_radius:**
  - `web/src/editor/domain/actions.ts`
  - `web/src/editor/domain/effects.ts`
  - `web/src/editor/domain/keyIntentPolicy.ts`
  - `web/src/editor/domain/editorSession.ts`
  - `web/src/editor/domain/__tests__/keyIntentPolicy.test.ts`
  - `web/src/editor/domain/__tests__/editorSession.test.ts`
- **Implementation Notes:**
  - Implement 4-scope collision-free `KeyIntentPolicy` (`Canvas` Arrange vs. Rehearse, `MiniDslStrip`, `InlineTokenEditor`, `CommandPalette`):
    - Assert `A–G` are sacred in `Arrange`, zero tools bind to `Shift+A..G` or `Alt+*`, `X` toggles Chord-Stack, `I`/`Shift+I` invert voicing, `[`/`]` spread, `Shift+P` pedalLock, `K`/`J` & `Shift+K/J` staff nav/extend, `W`/`Shift+W` slice/phrase, `V` voice, `T`/`S`/`<`/`>` expression, `` ` ``/`L` strip, `M` scoped to `Rehearse` (`Shift+M` in Arrange), `\` posture toggle, `Cmd/Ctrl+K` palette, `?` legend, and `Space`/`A–G` never fire outside `Canvas`.
  - Evolve `EditorSession` (`< 450` LOC) implementing every transition in `05a-trd-ii.md` Section 1 & `05a-editor-ui-state.excalidraw`:
    - `Booting -> EmptyPresetPicker | Arrange::NoteEntry | Rehearse::ReadOnlyHashLock`.
    - `Arrange::NoteEntry` with Flow Auto-Tie (`autoTie: true` on pitched notes), Ghost-End continuity (Epic 1 *Happy Birthday* 39-key trace preserved!), Shadow Rhythm auto-duration, and `ChordStack` (`X`) cumulative `AuditionChord`.
    - `Arrange::Navigate` with `Selection2D`, atomic `BatchCommand` edits, and `ApplyVoicingTransform` (`pedalLock`).
    - **Hot Edit-While-Playing:** `Arrange` edits while `Playing` emit `CompileAndHotSwapPlan` instead of blocking; `Rehearse` edits always emit `0` commands; `Paused` edits always prepend `StopPlayback`.
    - **Zero-Mutation Error Guards:** `ErrBarOverflow`, `DslSyntaxError`, `LoadFailed`, `ErrUnsupportedMusicXML`, and `ErrPayloadTooLarge` leave AST/cursor/history untouched.
    - `Rehearse::ReadOnlyHashLock` blocks `\` until `ForkToArrange` clears hash lock.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/keyIntentPolicy.test.ts src/editor/domain/__tests__/editorSession.test.ts
  ```
- **done_when:**
  - All unit tests pass, including: 100% 4-scope focus isolation (`Space`/`A–G`/`M`/`X` inside text inputs emit `null`), zero `Alt+*` or `Shift+A..G` collision check, Epic 1 39-key *Happy Birthday* trace regression, *Homophonic Shadow Rhythm* (`AC-8`) reducer trace, *Voicing Transforms* (`AC-9`) reducer trace, *Hot Edit-While-Playing* (`AC-14`) emitting `CompileAndHotSwapPlan` without `StopPlayback`, `Rehearse` read-only rejection (`0` commands), `ReadOnlyHashLock -> ForkToArrange` (`AC-17`), and `editorSession.ts <= 500` LOC.

---

### `EUI-4` — Multistaff `OverlayProjector`, `SpatialHitTestIndex` & Domain Purity / 500-LOC Audit

- **deps:** `["EUI-3"]`
- **blast_radius:**
  - `web/src/editor/domain/overlayProjector.ts`
  - `web/src/editor/domain/hitTestIndex.ts`
  - `web/src/editor/domain/__tests__/overlayProjector.test.ts`
  - `web/src/editor/domain/__tests__/domainPurity.test.ts`
- **Implementation Notes:**
  - Upgrade `OverlayProjector.project(snapshot, rendered, plan)` to project:
    - Arrange-only overlays: Caret (`#2563EB`), Ghost `+`, Overflow box, `Selection2D` rectangles/pills, `ShadowRhythmOverlay[]` (`0.55`/`0.30` stems projected onto target `StaffHitBox`), `TessituraHalo[]` centered at `(hit.anchorX, hit.noteheadCenterY)` (`#F59E0B`), and hover/selection-filtered `VoiceLeadingHairline[]` (`#DC2626` dashed lines for `PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, `VOICE_CROSSING`).
    - Assert **100% suppression** of all Arrange-only overlays (`caret=null, selection=null, shadowStems=[], tessituraHalos=[], voiceLeadingHairlines=[]`) when `snapshot.posture === "rehearse"` (`AC-12`).
    - Shared overlays: `LoopBracketOverlay` spanning `[startMeasure..endMeasure]` aligned to `mNumBBox`, and system-wrap-safe multi-staff `PlayheadGeometry` (`y1 = systemTop - 12 .. y2 = systemBottom + 12`, clamping `endX` to `contentEndX` across system/page wraps).
  - Upgrade `SpatialHitTestIndex` with `hitTestEvent`, `hitTestMeasureNumber` (Loop Bracket drag), `hitTestStaff`, and `selectEventsInRect` (2D drag selection).
  - Update `domainPurity.test.ts` to scan all files in `web/src/editor/domain/*.ts`: verify `<= 500` LOC per file, `0` forbidden DOM/WASM/Verovio/WebAudio/adapter references, `0` duplicate `class Rational`, and `<= 4` methods per interface in `ports.ts`.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/domain/__tests__/overlayProjector.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **done_when:**
  - Unit tests verify: Amber Tessitura Halo centered at `(anchorX, noteheadCenterY)`; Voice-Leading Hairlines hidden by default and revealed on hover/selection; `0` Arrange/Linter overlay nodes emitted in `rehearse` posture; Shadow Rhythm `0.55`/`0.30` projection; wrap-safe multi-staff playhead; `mNumBBox` & 2D rect hit-testing; and `domainPurity.test.ts` passes with `0` violations.

---

### `EUI-5` — Chrome Detox CSS Tokens & Arrange Views (`36px` Header, Tokens, Micro-HUD, Strip, Palette, Linter Rail, Empty)

- **deps:** `["EUI-3"]`
- **blast_radius:**
  - `web/src/styles/tokens.css`
  - `web/src/styles/editor.css`
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/onCanvasTokenView.ts`
  - `web/src/editor/adapters/cursorMicroHudView.ts`
  - `web/src/editor/adapters/miniDslStripView.ts`
  - `web/src/editor/adapters/commandPaletteView.ts`
  - `web/src/editor/adapters/shortcutModalView.ts`
  - `web/src/editor/adapters/choralLinterRailView.ts`
  - `web/src/editor/adapters/emptyPresetView.ts`
  - `web/src/editor/adapters/importErrorBannerView.ts`
  - `web/src/editor/adapters/domFocusAdapter.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- **Implementation Notes:**
  - Implement `tokens.css` verbatim from `03b-design.md` (`--bg-canvas: #FFFFFF`, `--bg-surface: #F8FAFC`, `--bg-hud: #EFF6FF`, `--text-primary: #0F172A`, `--text-muted: #64748B`, `--accent-primary: #2563EB`, `--lint-amber: #F59E0B`, `--lint-hairline: #DC2626`, `--spotlight-dim: 0.28`, `--header-height: 36px`) and responsive `editor.css` (Desktop `>= 1024px`, Tablet `768–1023px`, Mobile `390×844` with `>= 44×44px` tap targets, `data-spotlight-staff` CSS rules, zero external fonts/CDNs).
  - Implement `ChromeHeaderView` (`36px` height, `<= 6` top-level controls: `jiwa`/File menu + Dirty dot, `Arrange | Rehearse` pill or `Rehearse (Read-Only)` + `Fork to Arrange`, Compact Transport, Share `#s=`, `Cmd+K`, `?`) enforcing Focus-Return to Canvas.
  - Implement `OnCanvasTokenView` (inline Title/Composer, Key major/minor, Time presets + custom `Beats/BeatType` popover supporting `5/10` & `8/10`, Pickup, `♩=BPM`, Part Pill hover Clef selector) trapping keys in `InlineTokenEditor` scope and returning focus on `Enter`/`Esc`.
  - Implement `CursorMicroHudView` (`~28px` contextual pill), `MiniDslStripView` (`` ` `` / `L`, `Tab` Note↔Lyric toggle, `Enter` commit / `Shift+Enter` commit+advance, inline `{column, token, message}` error display, `Esc` return to Canvas), `CommandPaletteView` (`Cmd+K`), `ShortcutModalView` (`?`), `ChoralLinterRailView` (hidden completely in Rehearse), `EmptyPresetView` (`SATB Choir`, `SATB + Piano`, `Single Melody`, Import, *Abide With Me*), and `ImportErrorBannerView` (errors + sorted `MusicXMLWarning[]` toast).
  - Remove legacy Epic 1 `topBarView.ts` / `statusBarView.ts` only if fully superseded (or keep polite/assertive ARIA live region inside `chromeHeaderView` / `cursorMicroHudView` so screen-reader & `ErrBarOverflow` tests stay green).
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/adapters/__tests__/chromeViews.test.ts
  ```
- **done_when:**
  - Vitest (`jsdom`) tests confirm: header has `<= 6` top-level controls and `36px` class/token; all 4 focus scopes trap keys properly and restore focus to `Canvas` on `Esc`/`Enter`; `MiniDslStripView` toggles Note↔Lyric on `Tab` and renders `{column, token, message}` without closing on syntax error; `ChoralLinterRailView` renders `0` visible nodes in `rehearse`; zero Epic 3/4 controls exist.

---

### `EUI-6` — `RehearseDockView` (Desktop + Mobile `390×844` Dock & `140×80px` 2D Stage)

- **deps:** `["EUI-3", "EUI-5"]`
- **blast_radius:**
  - `web/src/editor/adapters/rehearseDockView.ts`
  - `web/src/editor/adapters/__tests__/rehearseDock.test.ts`
- **Implementation Notes:**
  - Implement `RehearseDockView` covering both Desktop (`>= 1024px`) and Mobile (`390×844`) Rehearse postures (`03a-wireframe.md` §1.2, `03b-design.md` §3–5):
    - `S / A / T / B (/ Pno)` Part Pills with `aria-pressed`, `Click` -> `SetSpotlight`, `Shift+Click` -> `SetHardSolo`, `M` button (`aria-label="Mute <Part>"`) -> `ToggleMissingOne`, and `All` (`0`) reset.
    - Bar-Range Loop Bracket readout (`Bars M..N`) + toggle/clear control.
    - Client-Side Tempo Trainer pills (`75% | 90% | 100%` + `+5%/loop` toggle) displaying live `effectiveRateBps` updates from `onRateChange`.
    - `140×80px` **2D Acoustic Choir Stage** with pointer-draggable `S/A/T/B` nodes clamping normalized `(x, y) ∈ [0, 1]²` and emitting `SetStagePosition` (`0` AST mutations).
    - Mobile `390×844` layout enforces `min-width: 44px; min-height: 44px` on every transport, tempo, loop, and `S/A/T/B` button.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/adapters/__tests__/rehearseDock.test.ts
  ```
- **done_when:**
  - Vitest tests verify: Part Pill `Click` (Spotlight), `Shift+Click` (Hard Solo), Mute button (Missing-One), `aria-pressed`/`aria-label` attributes; Tempo Trainer `75%/90%/100%/+5%/loop` actions; 2D Stage pointer drag clamping `(x, y) ∈ [0, 1]²` and dispatching `SetStagePosition`; and Mobile dock button accessibility/structure.

---

### `EUI-7` — Continuous-Flow `SheetViewport`, Unified-`viewBox` `SvgOverlayRenderer`, CSS Spotlight & `BrowserFileAdapter`

- **deps:** `["EUI-4", "EUI-5"]`
- **blast_radius:**
  - `web/src/editor/adapters/sheetViewport.ts`
  - `web/src/editor/adapters/svgOverlayRenderer.ts`
  - `web/src/editor/adapters/browserFileAdapter.ts`
  - `web/src/editor/adapters/__tests__/viewportAndFile.test.ts`
- **Implementation Notes:**
  - Upgrade `SheetViewport` (`role="application"`, `aria-label="SATB Score Editor"`, `tabindex="0"`) for Continuous Vertical-System Flow default + Paginated Print/PDF view, multi-page virtualization (`> 4` pages), CTM pointer conversion (`0` WASM calls), pointer 2D drag-selection, `mNumBBox` drag for Bar-Range Loop Bracket `[M..N]`, pointer hover emitting `hoveredEventId` for Voice-Leading Hairlines, and `setSpotlightStaff(staffN)` toggling `data-spotlight-staff` attribute in `< 1ms` (`0` Verovio calls).
  - Upgrade `SvgOverlayRenderer` to render Caret, Ghost `+`, 2D Selection, Shadow Rhythm guide stems (`0.55`/`0.30`), Amber Tessitura Halos (`pointer-events: none`), hover-only Voice-Leading Hairlines (`pointer-events: none`), Loop Bracket, and zero-GC pre-allocated multi-staff `60fps` Playhead (`updatePlayhead` mutates attributes in place with `0` DOM allocations or layout reads).
  - Upgrade `BrowserFileAdapter` for `.jiwa.json` + `.musicxml` download/upload (`downloadTextFile`, `pickTextFile`), `#s=...` clipboard copy (`copyToClipboard`), and `beforeunload` dirty guard.
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/adapters/__tests__/viewportAndFile.test.ts
  ```
- **done_when:**
  - Unit tests verify: exact `viewBox` sync; `setSpotlightStaff(2)` sets `data-spotlight-staff="2"` with `0` SVG remounts; `pointer-events: none` on linter/selection overlays; in-place playhead updates without node churn; `mNumBBox` drag emitting Loop Bracket range; `.musicxml` / `.jiwa.json` file adapter & clipboard methods; and `beforeunload` guard.

---

### `EUI-8` — `EditorShell` Coordinator (Hot-Swap, `rAF` Coalescing, `#s=...` Hydration), Composition Root & Fake-Port Suite

- **deps:** `["EUI-6", "EUI-7"]`
- **blast_radius:**
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/main.ts`
  - `web/src/editor/__tests__/fakes.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
- **Implementation Notes:**
  - Upgrade `EditorShell` to orchestrate all 15 segregated ports:
    - `#s=...` boot hydration (`decodeRehearsalLink` -> `Rehearse::ReadOnlyHashLock`, URL `focus`/`loop`/`rate` sync) & `Fork to Arrange` hash clear.
    - `rAF`-coalesced `EngraverPort.render()` (max `1` render/frame on edit bursts; synchronous flush helper for tests).
    - Hot Edit-While-Playing: `Arrange` edits during `Playing` call `compilePlayback()` + `pbPlan.hotSwapPlan(nextPlan)` without stopping transport.
    - Synchronous `pbCtrl.unlock()` on `Space` / `Shift+Space` / Play click / mobile tap before any `await`.
    - `onRateChange` subscription updating Tempo Trainer live badge; `visibilitychange === "hidden"` pausing playback.
    - Read-only `window.__jiwaMetrics` (`wasmCallsInRaf`, `wasmCallsInHover`, `verovioRendersOnSpotlight`, `lastRenderDurationMs`, `lastHotEditCompileMs`, `lastKeystrokeToPaintMs`).
    - Complete `dispose()` cleaning up all listeners, timers, `rAF` handles, observers, and port subscriptions.
  - Upgrade `web/src/main.ts` parsing `EditorConfig` (`?audio=synth`, `?layout=paginated`, `?demo=...`, `window.location.hash`, viewport width) and wiring `WasmScoreCoreClient`, `VerovioEngraver`, and `WebAudioPlayer`.
  - Upgrade `fakes.ts` & `editorShell.test.ts` verifying every flow end-to-end with deterministic in-memory fakes (zero external network, zero sibling worktree blockers).
- **oracle:**
  ```bash
  cd web && npx tsc --noEmit && npx vitest run src/editor/
  ```
- **done_when:**
  - `100%` of `web/src/editor/` Vitest suites pass (`0` failures).
  - Integration tests with fakes confirm: `#s=...` hydrates Read-Only Rehearse with Spotlight/Loop/Rate and blocks edits until `Fork to Arrange`; Spotlight click causes `verovioRendersOnSpotlight === 0`; `Arrange` edit while `Playing` invokes `hotSwapPlan` without `stop()`; `rAF` playhead ticks record `wasmCallsInRaf === 0`; `ErrPayloadTooLarge` triggers `.jiwa.json` fallback; `dispose()` leaves `0` active listeners.

---

### `EUI-9` — Offline Playwright E2E Suite (`AC-1`–`AC-20` + Epic 1 Regressions) & Bundle Budget Gate

- **deps:** `["EUI-8"]` *(full browser integration executes once `score-core`, `engraver`, and `playback` containers merge in Stage 5/7)*
- **blast_radius:**
  - `web/e2e/helpers/offlineHarness.ts`
  - `web/e2e/ac01-abide-with-me.spec.ts`
  - `web/e2e/ac02-v1-compat-presets.spec.ts`
  - `web/e2e/ac03-auto-tie-undo.spec.ts`
  - `web/e2e/ac05-multistaff-engraver.spec.ts`
  - `web/e2e/ac06-chrome-detox-focus.spec.ts`
  - `web/e2e/ac07-selection-2d.spec.ts`
  - `web/e2e/ac08-shadow-rhythm.spec.ts`
  - `web/e2e/ac09-voicing-transforms.spec.ts`
  - `web/e2e/ac10-dsl-lyric-strip.spec.ts`
  - `web/e2e/ac12-linter-overlay.spec.ts`
  - `web/e2e/ac14-hot-edit-playing.spec.ts`
  - `web/e2e/ac15-rehearse-spotlight-stage.spec.ts`
  - `web/e2e/ac16-loop-tempo-trainer.spec.ts`
  - `web/e2e/ac17-rehearsal-link-mobile.spec.ts`
- **Implementation Notes:**
  - Preserve all Epic 1 offline E2E specs (`ac02-happy-birthday`, `ac04-overflow`, `ac08-undo-redo`, `ac09-hitmap-latency`, `ac11-playback-sync`, `ac12-save-load`, `ac13-cli-wasm-parity`, `ac16-flexible-meter-300bars`) and add Epic 2 offline specs mapped 1-to-1 to `03c-test-fixtures.md` (`--grep` patterns matching `03c` SEiT oracles verbatim!):
    - `offlineHarness.ts`: aborts every non-localhost network request (`AC-20`), fails on any `console.error` or uncaught `pageerror`, reads fixtures directly from `docs/epics/satb-choir/fixtures/*.fixture.json`.
    - `ac06-chrome-detox-focus.spec.ts`: asserts header height `<= 40px`, `<= 6` top-level controls, inline token editing + focus return, sacred `A–G` (including `Shift+C`/`Shift+M` safety), `Space` inside Strip/Palette never toggling playback, and `Esc` always returning focus to Canvas.
    - `ac08-shadow-rhythm.spec.ts`: loads Soprano Bar 1 from `shadow-rhythm-and-auto-tie.fixture.json`, verifies `0.55`/`0.30` Shadow Rhythm stems on Alto rest, verifies `E` adopts `1/2`, overrides to `1/8` passing tones (using canonical `02b` duration key `3` for `1/8`; noting the fixture JSON typo `"4"`), and verifies auto-resume to `1/4` at Beat 4.
    - `ac12-linter-overlay.spec.ts`: verifies Amber Tessitura Halo at `(anchorX, noteheadCenterY)`, hover-only dashed Voice-Leading Hairline with `pointer-events: none` (does not block clicking noteheads), and `0` visible linter nodes in Rehearse Posture.
    - `ac14-hot-edit-playing.spec.ts`: dispatches edits in `Arrange` while `Playing`, asserts transport stays `Playing`, `lastHotEditCompileMs < 5`, `0` `InvalidStateError`/console errors, and `wasmCallsInRaf === 0`.
    - `ac15-rehearse-spotlight-stage.spec.ts`: verifies `A` Part Pill sets `data-spotlight-staff` (`28%` computed opacity on S/T/B, `verovioRendersOnSpotlight === 0`), `Shift+Click` Hard Solo, `M` Missing-One (`100%` opacity on muted part), and `140×80px` 2D Stage drag with `0` `isDirty` change.
    - `ac16-loop-tempo-trainer.spec.ts`: drags `mNum` bar numbers to pin Loop `[1..4]`, toggles `75%` + `+5%/loop`, verifies client-side rate stepping capped at `100%`, `0` WASM calls, `0` AST mutation, `isDirty === false`.
    - `ac17-rehearsal-link-mobile.spec.ts`: encodes 8-bar *Abide With Me* (`< 4096` chars), opens `#s=...&mode=rehearse&focus=alto&loop=1-4&rate=0.8` in both Desktop (`1280×800`) and Mobile (`390×844`, tap targets `>= 44×44px`), verifies Read-Only lock, Alto Spotlight, Loop `[1..4]`, `80%` rate, first-tap playback `< 300ms`, `Fork to Arrange` unlock, and `ErrPayloadTooLarge` `.jiwa.json` fallback.
  - Verify `vite build` gzipped `web/src/` JS + CSS bundle (`dist/assets/*.js`, `*.css`, excluding vendor WASM/audio) is `<= 100 KB` and static audit confirms `0` deferred Epic 3/4 stubs (`AC-20`).
- **oracle:**
  ```bash
  bizwf ontology check && cd web && npx tsc --noEmit && npx vitest run && npm run build && npx playwright test && ! grep -REn 'TakeGroup|notasi.angka|agentic-audition|mcpBridge' src/
  ```
- **done_when:**
  - `bizwf ontology check`, `npx tsc --noEmit`, `npx vitest run`, `npm run build`, and every Playwright E2E spec (`AC-1`–`AC-20` + Epic 1 regressions) pass with `0` failures, `0` console/page errors, and `0` external network calls.
  - Gzipped `web/src/` JS + CSS bundle is `<= 100 KB` and static audit confirms `0` deferred Epic 3/4 stubs.
