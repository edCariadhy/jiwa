# 05b. Implementation Task DAG — `web-rehearsal-dock-share-ui` (`rehearsal-dock-mobile-stage-and-share-sheet`)

> **Epic:** `rehearsal-dock-mobile-stage-and-share-sheet` (`jiwa` — Goal `free-choral-wedge`, Vertical Epic 3)  
> **Domain:** `web-rehearsal-dock-share-ui` (Wave 2 — begins after Wave 1 `web-rehearsal-share-domain` merges onto `main`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/{rehearseDockView,shareSheetView,chromeHeaderView,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/{rehearseDock,shareSheetView,chromeViews}.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`  
> **Must Never Touch:** `web/src/editor/domain/**` (`ports.ts`, `editorSession.ts`, `rehearsalPolicy.ts`, `rehearsalState.ts`, `keyIntentPolicy.ts`, etc.), `web/src/contracts/**`, `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, existing `web/e2e/ac15*`–`ac17*`/`ac27*`–`ac28*` specs, `docs/ontology.cue`, `scripts/goal-rehearsal-ux-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Independent Fixtures:** [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## Task Execution Order & Dependency DAG

Execution order: `[RD1, RD2] -> RD3 -> RD4 -> RD5 -> RD6`.

- `RD1` updates `web/src/styles/editor.css` with chromatic `data-active-voice` custom properties, WCAG-safe Tenor foreground (`#14151A` Indigo/Pop, `#FFFFFF` Lilac), reduced-motion spring pill transitions, wrapping `.jiwa-rehearse-tempo` / `.jiwa-rehearse-pills`, Loop Stepper & Mobile Stage popover layout, scoped `.jiwa-rehearse-dock > .jiwa-stage-2d` mobile hide, `.jiwa-popover-tap` `44×44px` mobile sizing, `180px` mobile workspace clearance, and modeless `.jiwa-share-sheet` / `.jiwa-share-last-link` styles (`AC-5`, `AC-7`, `AC-8`, `M5.3`–`M5.4`, `M7.1`–`M7.4`).
- `RD2` implements `ShareSheetView` + pure `ShareSheetViewModel` and `ShareSheetStemExportSlot` in `web/src/editor/adapters/shareSheetView.ts` (modeless `.jiwa-app` panel, `share-copy-full`, `partSig`-reconciled `share-copy-part-<slug>`, synchronous ellipsized `share-last-link`, local `Escape` containment, hidden Epic 4 `share-audio-slot`) (`AC-8`, `M8.2`–`M8.4`).
- `RD3` upgrades `RehearseDockView` (`web/src/editor/adapters/rehearseDockView.ts`) with pure `RehearseDockViewModel` + `normalizeStagePointer`, chromatic `data-active-voice`, zero-teardown `partSig` reconciliation for pills and stage nodes, touch Loop Range Stepper (`loop-popover-trigger`, `loop-popover`, `loop-start/end-dec/inc/val`, `loop-clear-btn`), persistent dock `loop-rep-badge`, and Mobile `390×844` 2D Stage Popover (`mobile-stage-toggle`, `mobile-stage-popover` mounted strictly after inline desktop `.jiwa-stage-2d`) (`AC-5`, `AC-6`, `AC-7`, `M5.1`–`M7.4`).
- `RD4` updates `ChromeHeaderView` (`share-trigger` toggling `share-sheet` with `aria-controls`/`aria-expanded`/`aria-pressed`, keeping `<= 40px` height and `<= 6` control groups) and wires `EditorShell` (`ShareSheetView` mounted in `.jiwa-app` after `timbrePanel.root`, synchronous `RecordShareLink` with `buildRehearsalShareUrl` before async `.catch(() => false)` clipboard copy, preserved `ErrPayloadTooLarge` `.jiwa.json` fallback, and modeless window `Escape` dismissal for `activePopover !== "none"`) (`AC-6`, `AC-8`, `M6.5`, `M8.1`–`M8.2`).
- `RD5` expands unit tests (`rehearseDock.test.ts`, new `shareSheetView.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts`) and authors offline Playwright E2E `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` covering desktop chromatic dock + Loop Stepper + `loop-rep-badge >= 2` wrap without ramp, mobile `390×844` SATB & SSAATTBB zero-overflow + `>= 44px` taps + 2D Stage Popover drag/Escape, and Share Sheet SATB Alto & SSAATTBB `T2` (`data-spotlight-staff="6"`) round-trips + clipboard-failure resilience (`AC-5`–`AC-9`).
- `RD6` runs the full Wave 2 certification gate: `go test -race`, `bizwf ontology check --json`, TS typecheck, consecutive Vitest runs, Vite build, offline Playwright across `ac15`/`ac16`/`ac17`/`ac27`/`ac28`/`ac29`, `>= 9/11` `./scripts/goal-rehearsal-ux-oracle.sh`, and protected/forbidden path zero-diff audit (`AC-9`, `AC-10`).

---

### `RD1` — Chromatic Dock, Popover, Mobile `390×844` Overflow-Free & Share Sheet CSS (`AC-5`, `AC-7`, `AC-8`, `M5.3`–`M5.4`, `M7.1`–`M7.4`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/styles/editor.css`
- **oracle:**
  ```bash
  grep -q 'data-active-voice="tenor"' web/src/styles/editor.css && grep -q '#14151A' web/src/styles/editor.css && grep -q '\.jiwa-rehearse-dock > \.jiwa-stage-2d' web/src/styles/editor.css && grep -q '\.jiwa-popover-tap' web/src/styles/editor.css && grep -q '\.jiwa-share-sheet' web/src/styles/editor.css && grep -q 'prefers-reduced-motion' web/src/styles/editor.css && npm --prefix web run build
  ```
- **done_when:**
  - `web/src/styles/editor.css` defines `--voice-active` and `--voice-active-fg` rules for `data-active-voice="soprano|alto|tenor|bass"` on `.jiwa-rehearse-dock`, pairing Tenor with `#14151A` in Indigo/Pop and overriding to `#FFFFFF` under `:root[data-theme="lilac"]` (`M5.3`).
  - `.jiwa-voice-pill` defines spring active styling; `.jiwa-rehearse-loop` and `.jiwa-rehearse-tempo` wrap cleanly (`flex-wrap: wrap; max-width: 100%`); `.jiwa-rehearse-dock` has **no** `overflow: hidden` (`M7.4`).
  - `.jiwa-mobile-stage-toggle` defaults to `display: none` on desktop and `display: inline-flex` inside `@media (max-width: 767px)`.
  - Inside `@media (max-width: 767px)`: bare `.jiwa-stage-2d { display: none; }` is replaced with `.jiwa-rehearse-dock > .jiwa-stage-2d { display: none; }` (`M7.2`), `.jiwa-popover-tap` enforces `min-width: 44px; min-height: 44px;`, `.jiwa-rehearse-pills` wraps at `max-width: 100%`, `.jiwa-workspace` reserves `180px` bottom padding, popovers anchor flush (`left: 0; right: 0; transform: none;`), and `.jiwa-share-sheet` spans `left: 8px; right: 8px; width: auto;`.
  - `.jiwa-share-last-link` enforces single-line ellipsis (`overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;`).
  - `@media (prefers-reduced-motion: reduce)` disables animations/transitions on `.jiwa-rehearse-dock`, `.jiwa-voice-pill`, `.jiwa-stage-node`, `.jiwa-loop-popover`, `.jiwa-mobile-stage-popover`, and `.jiwa-share-sheet` (`M5.4`).
  - `npm --prefix web run build` exits `0`.

---

### `RD2` — Modeless `ShareSheetView`, Pure `ShareSheetViewModel` & Epic 4 Audio Slot (`AC-8`, `M8.2`–`M8.4`)

- **deps:** `[]`
- **blast_radius:**
  - `web/src/editor/adapters/shareSheetView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/domain/__tests__/domainPurity.test.ts editor/domain/__tests__/valueObjects.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/shareSheetView.ts` exports `ShareSheetStemExportSlot`, `ShareSheetCallbacks` (`2` methods), pure zero-DOM Value Object `ShareSheetViewModel` (`fromSnapshot`, `partSignature`, `isAudioSlotVisible`, `isAudioBusy`), and `ShareSheetView`.
  - Root element is `<aside id="jiwa-share-sheet" class="jiwa-share-sheet" data-testid="share-sheet" role="region" aria-label="Share Rehearsal Links" tabindex="-1" hidden>` with local `Escape` listener dispatching `{ type: "CloseActivePopover" }` (`ev.preventDefault(); ev.stopPropagation()`).
  - Renders `[data-testid="share-close-btn"]`, `[data-testid="share-copy-full"]` (dispatching `{ type: "ShareRehearsalLink", focusPartId: null, label: "Full Mix link" }`), `partSig`-reconciled `[data-testid="share-copy-part-<slug>"]` buttons strictly derived from Wave 1's `resolvePartShareSlugs(score)` (zero duplicate slug logic; zero `replaceChildren()` when `partSig` is unchanged), and `[data-testid="share-last-link"]` exposing `data-url`, `title`, and text from `snap.lastShareLink`.
  - Renders `[data-testid="share-audio-slot"]` hidden with zero buttons when `stemExportSlot` is absent or `enabled === false` (`M8.4`), and renders `export-stem-full`, `export-stem-part-<slug>`, and `stem-export-status` (disabling buttons while `busyTarget !== null`) when enabled.
  - `typecheck`, `domainPurity.test.ts`, and `valueObjects.test.ts` (`15` interfaces in `ports.ts`) pass cleanly.

---

### `RD3` — Chromatic Zero-Teardown `RehearseDockView`, Loop Stepper, Rep Badge & Mobile Stage Popover (`AC-5`, `AC-6`, `AC-7`, `M5.1`–`M7.4`)

- **deps:** `["RD1"]`
- **blast_radius:**
  - `web/src/editor/adapters/rehearseDockView.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/rehearseDock.test.ts
  ```
- **done_when:**
  - `web/src/editor/adapters/rehearseDockView.ts` exports pure zero-DOM `RehearseDockViewModel` (`fromSnapshot`, `partSignature`, `stepLoopBounds`, `boundButtonState`), pure `normalizeStagePointer`, and upgraded `RehearseDockView`.
  - Sets `data-active-voice` on `.jiwa-rehearse-dock` to the focused part's `role` in Spotlight/Hard Solo and `"all"` in Full Mix or Missing-One (`M5.2`).
  - Reconciles voice pills (`.jiwa-voice-pill`, `data-voice-role`), desktop stage nodes, and mobile stage nodes strictly in place across `60fps` `PlayheadTick` renders whenever `partSig` is unchanged (`M5.1`).
  - Mounts `[data-testid="loop-popover-trigger"]` (`.jiwa-mobile-tap`, `"Loop: Off"` / `"Loop <start>..<end>"`) and persistent `[data-testid="loop-rep-badge"]` directly on the dock (`hidden` when off; `×1`, `×2`, … when active — `M6.3`).
  - Mounts `#jiwa-loop-popover` (`[data-testid="loop-popover"]`) as a direct child of `.jiwa-rehearse-dock` with bare 1-based integer `[data-testid="loop-start-val"]` & `[data-testid="loop-end-val"]` (`1..N` when off — `M6.4`), `.jiwa-popover-tap` buttons (`loop-start-dec/inc`, `loop-end-dec/inc`, `loop-clear-btn` — NEVER `.jiwa-mobile-tap` — `M7.1`), 1-bar bootstrap enabled when off (`M6.1`), clamped `1 <= start <= end <= N` (`M6.2`), and local `Escape` closing without stopping audio (`M6.5`).
  - Mounts `[data-testid="mobile-stage-toggle"]` (`.jiwa-mobile-tap`) and appends `[data-testid="mobile-stage-popover"]` strictly **after** inline desktop `.jiwa-stage-2d` (`M7.3`), normalizing drags on each stage against its own `getBoundingClientRect()` with `touch-action: none` and local `Escape` containment.
  - Existing `rehearseDock.test.ts` passes cleanly.

---

### `RD4` — `ChromeHeaderView` Share Toggle & `EditorShell` Synchronous Share + Modeless `Escape` Wiring (`AC-6`, `AC-8`, `M6.5`, `M8.1`–`M8.2`)

- **deps:** `["RD2", "RD3"]`
- **blast_radius:**
  - `web/src/editor/adapters/chromeHeaderView.ts`
  - `web/src/editor/adapters/editorShell.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test -- editor/adapters/__tests__/chromeViews.test.ts editor/__tests__/editorShell.test.ts
  ```
- **done_when:**
  - `ChromeHeaderView` keeps `[data-control-group="share"]` at strictly `1` `<button>` (`data-testid="share-trigger"`, text `"Share"`, `aria-controls="jiwa-share-sheet"`), dispatches `{ type: "ToggleActivePopover", popover: "share-sheet" }`, and syncs `aria-expanded`, `aria-pressed`, and `.is-active` to `snap.activePopover === "share-sheet"` while preserving `<= 40px` height and `<= 6` control groups.
  - `EditorShell.mount` mounts `ShareSheetView` directly inside `.jiwa-app` immediately after `this.timbrePanel.root` (never inside `.jiwa-header` — `M8.2`) and renders it inside `renderViews(snap)`.
  - `EditorShell` handles `EncodeAndCopyRehearsalLink` by calling `buildRehearsalShareUrl(baseOriginPath, enc.hash, this.studioMood.current())`, dispatching `{ type: "RecordShareLink", url, label: eff.label ?? "Rehearsal link" }` **synchronously**, then calling `void this.deps.files.copyToClipboard(url).catch(() => false)` (`M8.1`), while preserving `ErrPayloadTooLarge` `.jiwa.json` fallback download unmodified.
  - `EditorShell.handleKeyDown` intercepts `Escape` when `snap.focusScope === "Canvas" && !snap.shortcutModalOpen && snap.activePopover !== "none"`, calling `ev.preventDefault()` and dispatching `{ type: "CloseActivePopover" }` before `KeyIntentPolicy.resolve` (`M6.5`).
  - Existing `chromeViews.test.ts` and `editorShell.test.ts` pass cleanly.

---

### `RD5` — Adapter/Shell Unit Tests & Offline Playwright E2E `ac29-rehearsal-dock-mobile-stage-share.spec.ts` (`AC-5`–`AC-9`)

- **deps:** `["RD4"]`
- **blast_radius:**
  - `web/src/editor/adapters/__tests__/rehearseDock.test.ts`
  - `web/src/editor/adapters/__tests__/shareSheetView.test.ts`
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts`
  - `web/src/editor/__tests__/editorShell.test.ts`
  - `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`
- **oracle:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test:e2e -- ac29-rehearsal-dock-mobile-stage-share.spec.ts
  ```
- **done_when:**
  - `rehearseDock.test.ts` verifies `data-active-voice` (Spotlight/Solo vs Full/Missing-One — `M5.2`), zero-teardown DOM identity across `30` `PlayheadTick` renders + clean rebuild on `partSig` change (`M5.1`), `RehearseDockViewModel.stepLoopBounds` clamping & 1-bar bootstrap (`M6.1`, `M6.2`), dock-level `loop-rep-badge` visibility when popover closed (`M6.3`), bare integer `loop-start-val`/`loop-end-val` (`M6.4`), popover buttons lacking `.jiwa-mobile-tap` (`M7.1`), desktop inline `.jiwa-stage-2d` preceding `mobile-stage-popover` (`M7.3`), mobile popover stage drag rect normalization, and popover `Escape` containment (`M6.5`).
  - `shareSheetView.test.ts` verifies `ShareSheetViewModel`, SATB (`alto`) & SSAATTBB (`t2`) `share-copy-part-<slug>` rendering, `partSig` zero-teardown reconciliation, `share-copy-full`, synchronous `share-last-link` (`data-url` + text), local `Escape` & `share-close-btn`, and `share-audio-slot` hidden with `0` buttons by default (`M8.4`) vs enabled Epic 4 `ShareSheetStemExportSlot` callbacks & busy disabling.
  - `chromeViews.test.ts` verifies `share-trigger` dispatches `{ type: "ToggleActivePopover", popover: "share-sheet" }` and syncs `aria-expanded`/`aria-pressed` while keeping `<= 6` groups and strictly `1` button in `share`.
  - `editorShell.test.ts` preserves all existing assertions (`M9.1`) and appends tests verifying `share-sheet` mounted inside `.jiwa-app` (not `.jiwa-header` — `M8.2`), synchronous `RecordShareLink` with `?theme=<mood>#s=...` even when `copyToClipboard` rejects (`M8.1`), and window `Escape` closing an active popover while playing without calling `playback.stop()` (`M6.5`).
  - `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` runs offline under `attachOfflineGuard` verifying:
    1. Desktop (`1440×900`): chromatic `data-active-voice="alto"` on key `2` with `verovioRendersOnSpotlight === 0`, Tenor active contrast `#14151A` in Indigo vs `#FFFFFF` in Lilac (`M5.3`), reduced-motion `0s`/`none` (`M5.4`), Loop Stepper clamping `1..1`, `Escape` closing stepper without stopping audio, and `loop-rep-badge` incrementing to `>= 2` across a 1-bar wrap with tempo ramp off (`AC-5`, `AC-6`).
    2. Mobile (`390×844`): SATB and SSAATTBB `scrollWidth - clientWidth <= 1`, every `.jiwa-rehearse-dock .jiwa-mobile-tap` visible and `>= 44×44px`, `mobile-stage-toggle` opening `mobile-stage-popover` with `>= 4` draggable `.jiwa-stage-node` bubbles, drag position update + `Escape` close (`AC-7`).
    3. Share Sheet: Arrange & Rehearse open, `.jiwa-app` parent, SATB Alto (`share-copy-part-alto`) and SSAATTBB `T2` (`share-copy-part-t2`) round-trip hydrating `data-spotlight-staff="6"`, clipboard-rejection resilience (`share-last-link` updates synchronously with `0` errors), and hidden `share-audio-slot` (`AC-8`).

---

### `RD6` — Full Wave 2 Regression, Build, Protected-Path Audit & `>= 9/11` Goal Oracle Gate (`AC-9`, `AC-10`)

- **deps:** `["RD5"]`
- **blast_radius:**
  - `web/dist/**` *(build verification artifact, gitignored)*
- **oracle:**
  ```bash
  go test -race -count=1 ./... && bizwf ontology check --json && npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run test && npm --prefix web run build && npm --prefix web run test:e2e -- ac15-rehearse-spotlight-stage.spec.ts ac16-loop-tempo-trainer.spec.ts ac17-rehearsal-link-mobile.spec.ts ac27-customizable-playback-timbre.spec.ts ac28-indigo-hero-beat-click-8voice.spec.ts ac29-rehearsal-dock-mobile-stage-share.spec.ts && ./scripts/goal-rehearsal-ux-oracle.sh && test -z "$(git diff --name-only main...HEAD -- web/src/editor/domain web/src/contracts web/src/playback web/src/core-client pkg/core cmd web/e2e/ac15-rehearse-spotlight-stage.spec.ts web/e2e/ac16-loop-tempo-trainer.spec.ts web/e2e/ac17-rehearsal-link-mobile.spec.ts web/e2e/ac27-customizable-playback-timbre.spec.ts web/e2e/ac28-indigo-hero-beat-click-8voice.spec.ts scripts/goal-rehearsal-ux-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **done_when:**
  - `go test -race -count=1 ./...` and `bizwf ontology check --json` exit `0` with `0` diagnostics.
  - `npm --prefix web run typecheck`, two consecutive full parallel `npm --prefix web run test` runs, and `npm --prefix web run build` exit `0` (`domainPurity.test.ts` and `valueObjects.test.ts` green).
  - All 6 Playwright E2E specs (`ac15`, `ac16`, `ac17`, `ac27`, `ac28`, `ac29`) pass offline with `0` console, page, external-network, or HTTP `>= 400` errors.
  - `./scripts/goal-rehearsal-ux-oracle.sh` passes at least `9/11` checks (`81.82%`), including newly passing `check:e2e-playful-rehearsal-beat-click-and-8voice` (Check 9) and `check:e2e-mobile-390-stage-and-share-sheet` (Check 10) with zero regressions on Checks 1–5 and 7–8.
  - Zero diff on `web/src/editor/domain/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/core-client/**`, `pkg/core/**`, `cmd/**`, existing sibling E2E specs, and all goal-protected/forbidden paths.
