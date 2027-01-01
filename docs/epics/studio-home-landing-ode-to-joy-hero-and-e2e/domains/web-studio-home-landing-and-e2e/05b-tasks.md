# 05b. Implementation Task DAG — `web-studio-home-landing-and-e2e` (`studio-home-landing-ode-to-joy-hero-and-e2e`)

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `web-studio-home-landing-and-e2e` *(Wave 1 — 3 ordered internal implementation phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Allowed Write Scope:** `web/src/**`, `web/e2e/**`, `docs/epics/**`  
> **Zero-Touch Forbidden & Protected Paths:** `pkg/core/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-studio-home-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/public/jiwa-core.wasm`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Phase | Title | `deps` | Key Deliverables |
| :--- | :---: | :--- | :--- | :--- |
| **`SH-01`** | Phase 1 | Pure Domain Actions, Effects, `StudioHomePolicy`, Score-Optional MCP Spec & `EditorSession` Wiring | `[]` | `AgentModalTab`, `ReturnToStudioHomeRequested`, `ReturnToStudioHome`, `ConfirmReturnToStudioHome`, `studioHomePolicy.ts` (`<= 70` LOC), `CanOpenAgentBridgeSpec` (`initialTab: "mcp"`), `editorSession.ts <= 490` LOC, pure domain unit tests |
| **`SH-02`** | Phase 2 | `SheetViewport` Visibility/Clear & Lazy `HeroAuditionController` (Real 16-Bar *Ode to Joy*) | `["SH-01"]` | `SheetViewport` (`root.hidden = true` init, `renderVisibility`, `clear`), new `heroAuditionController.ts` compiling real 16-bar `ode-to-joy.jiwa.json` with S/A/T/B live spotlights, `auditionGen` fencing & teardown |
| **`SH-03`** | Phase 2 | Figma/MuseScore Studio Home View (`emptyPresetView.ts`) & Responsive CSS (`editor.css`) | `["SH-02"]` | Delete 1-bar `HERO_CADENCE_STEPS` stub, `data-testid="studio-home"`, zero legacy hymn copy, 16-bar *Ode to Joy* hero + 3 grouped start cards (`Templates`, `Import`, `AI & MCP`), `tokens.css` `--space-*` responsive layout |
| **`SH-04`** | Phase 2 | Return-to-Home Navigation (`ChromeHeaderView`, `CommandPaletteView`) & Score-Optional MCP Modal (`AgentBridgeModalView`) | `["SH-01"]` | `"Studio Home"` (`studio-home-menu-btn`) first in `"Open & Import"` & in `Cmd+K` `"score-file"`; `AgentBridgeModalView` closed->open tab sync, null-score BYOK guard + hint, warmup-aware live MCP self-test |
| **`SH-05`** | Phase 2 | Non-Blocking Bare `/` Boot, Engine Warmup Fence & Dirty-Guarded Return in `EditorShell` + `LazyStudioPanels` | `["SH-02", "SH-03", "SH-04"]` | Immediate Studio Home paint + parallel warmup on bare `/`; `enginesReady` fast path + `loadEpoch` async fence; `ConfirmReturnToStudioHome` rAF/viewport cleanup; lazy `HeroAuditionController` + `pbObs.onEnded` wiring; `#s=` zero-chunk airgap |
| **`SH-06`** | Phase 3 | Unit Test Reconciliation & Mutant-Killing Coverage (`AC-1`–`AC-10`) | `["SH-05"]` | Updated `chromeViews.test.ts`, `agentBridgeUi.test.ts`, `lazyStudioPanels.test.ts`, `editorShell.test.ts`; new `studioHomePolicy.test.ts` & `heroAuditionController.test.ts`; `domainPurity.test.ts` + `valueObjects.test.ts` + `typecheck` 100% green |
| **`SH-07`** | Phase 3 | Dual-Viewport Playwright E2E (`studio-home-landing.spec.ts`), Bundle Budget & Full `6/6` Goal Oracle | `["SH-06"]` | `web/e2e/studio-home-landing.spec.ts` covering Desktop `1440x900`, Mobile `390x844`, real 16-bar audition + `>= 60` notes, Return Home dirty guard, score-optional MCP self-test, `#s=` zero-chunk bypass; `./scripts/goal-studio-home-oracle.sh` `6/6` (`100.0%`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen Files:** NEVER edit `web/src/editor/domain/ports.ts` (must remain at exactly `15` exported interfaces), `pkg/core/**`, `docs/ontology.cue`, `web/vite.config.ts`, or `scripts/goal-studio-home-oracle.sh`.
2. **Domain Purity & LOC Ceilings (`domainPurity.test.ts`):**
   - Every `web/src/editor/domain/*.ts` file MUST stay `<= 500` LOC (`editorSession.ts <= 490` LOC, `studioHomePolicy.ts <= 70` LOC) with zero forbidden tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`) — not even in comments.
   - Keep helper functions `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, and zero `any`.
3. **Strict Lazy Bundle Isolation:** Never statically import `emptyPresetView.ts`, `heroAuditionController.ts`, or `agentBridgeModalView.ts` into `editorShell.ts` or any entry module. `web/dist/assets/index-*.js` MUST remain `<= 163,840 B` raw and `<= 61,440 B` gzipped across `>= 4` JS chunks.
4. **Oracle Side-Effect Guard (`web/public/jiwa-core.wasm`):** Check 1 of `./scripts/goal-studio-home-oracle.sh` copies a freshly compiled `jiwa-core.wasm` into `web/public/jiwa-core.wasm`, which is outside Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`). Always run `git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true` after running the oracle so it is never left modified or committed.

---

## 3. Detailed Task Specifications

### `SH-01` — Pure Domain Actions, Effects, `StudioHomePolicy`, Score-Optional MCP Spec & `EditorSession` Wiring
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` *(modify)*
  - `web/src/editor/domain/effects.ts` *(modify)*
  - `web/src/editor/domain/studioHomePolicy.ts` *(create — `<= 70` LOC)*
  - `web/src/editor/domain/agentBridgePolicy.ts` *(modify)*
  - `web/src/editor/domain/editorSession.ts` *(modify — keep `<= 490` LOC)*
  - `web/src/editor/domain/__tests__/studioHomePolicy.test.ts` *(create)*
  - `web/src/editor/domain/__tests__/agentBridgePolicy.test.ts` *(modify — append score-optional MCP & airgap cases)*
- **Implementation Requirements:**
  - In `actions.ts`: export `AgentModalTab = "byok" | "mcp"`, add `readonly agentModalTab: AgentModalTab` on `EditorSnapshot`, add `ReturnToStudioHomeRequested` and `ReturnToStudioHome` actions, and extend `OpenAgentBridge` with `readonly initialTab?: AgentModalTab`.
  - In `effects.ts`: add `{ readonly type: "ConfirmReturnToStudioHome" }`.
  - In `studioHomePolicy.ts`: implement `CanReturnToStudioHomeSpec extends BaseSpec<EditorSnapshot>`, immutable Value Object `StudioHomeResetPlan` (`forSnapshot`, `requiresHashClear`, `requiresGhostTeardown`, `toTransition`), and `StudioHomePolicy` (`requestReturn`, `buildReturnReset`) returning a clean `EmptyPresetPicker` snapshot (`score: null`, `posture: "arrange"`, `transport: "Stopped"`, `readOnlyHashLock: false`, clean overlays/errors/popovers/agent state) and emitting `StopPlayback`, `SyncUnloadGuard(false)`, `SyncSpotlightCssAttr(null)`, `SyncMixState(full)`, plus conditional `TeardownGhostDiffAudio` and `ClearLocationHash`.
  - In `agentBridgePolicy.ts`: add `agentModalTab: "byok"` to `initialSnapshotFields()` and `applyRehearseAirgap()`; extend `CanOpenAgentBridgeContext` with `initialTab?: AgentModalTab`; update `CanOpenAgentBridgeSpec.isSatisfiedBy()` so `rehearse || readOnlyHashLock` ALWAYS returns `false`, `initialTab === "mcp"` returns `true` even when `score === null`, and omitted/`"byok"` preserves `score !== null`; set `agentModalTab: action.initialTab ?? "byok"` on `OpenAgentBridge`.
  - In `editorSession.ts`: wire `ReturnToStudioHomeRequested` and `ReturnToStudioHome` to `StudioHomePolicy` without altering `BootToEmpty` (preserving `BootFailed` + `BootToEmpty` error banner behavior).
  - Add pure unit tests in `studioHomePolicy.test.ts` and `agentBridgePolicy.test.ts` covering all 5 `CanOpenAgentBridgeSpec` truth-table rows, clean vs hash-locked vs ghost-diff return reset, already-home no-op, and `BootFailed + BootToEmpty` banner preservation.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/studioHomePolicy.test.ts src/editor/domain/__tests__/agentBridgePolicy.test.ts src/editor/domain/__tests__/editorSession.test.ts
  ```
- **`done_when`:** All 5 pure domain test suites and `typecheck` pass, `ports.ts` has empty `git diff`, `editorSession.ts <= 490` LOC, `studioHomePolicy.ts <= 70` LOC, and zero forbidden browser/DOM tokens exist in `web/src/editor/domain/*.ts`.

---

### `SH-02` — `SheetViewport` Visibility/Clear & Lazy `HeroAuditionController` (Real 16-Bar *Ode to Joy*)
- **`deps`:** `["SH-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/sheetViewport.ts` *(modify)*
  - `web/src/editor/adapters/heroAuditionController.ts` *(create)*
  - `web/src/editor/adapters/__tests__/heroAuditionController.test.ts` *(create)*
- **Implementation Requirements:**
  - In `sheetViewport.ts`: set `this.root.hidden = true` in constructor; add `renderVisibility(snap: EditorSnapshot): void` (`this.root.hidden = snap.score === null`); add `clear(): void` disconnecting `IntersectionObserver`, clearing overlays/bar-reviews/pages/spotlight attribute, resetting internal caches, and setting `this.root.hidden = true`.
  - In `heroAuditionController.ts`: implement `HeroAuditionController implements HeroAuditionCallbacks` (`togglePlay`, `toggleVoice`, `stop`, `subscribe`) plus `onPlaybackEnded()` and `dispose()` consuming `HeroAuditionRuntime`:
    - Synchronous `pbCtrl.unlock()` on user click before any `await`.
    - Monotonic `auditionGen` counter fencing every post-`await` continuation; verifies `runtime.isOnStudioHome()` before invoking `compileDemoPlayback(rawJson)`.
    - Extracts SATB part IDs by `part.role` (`soprano`, `alto`, `tenor`, `bass`) and caches `{ plan, partIdByRole }` so replay skips redundant core compilation.
    - Live S/A/T/B spotlight toggle via `pbRehearse.setMixState(...)` without restarting playback; clicking a voice pill while stopped starts real 16-bar audition spotlighted on that voice.
    - `stop()`, `onPlaybackEnded()`, and `dispose()` stop playback, reset mix to full SATB, call `onInvalidatePlaybackPlan()`, and notify subscribers (`playing: false, loading: false, spotlight: null`).
    - Catches offline demo/engine errors cleanly and calls `runtime.onAnnounce(...)` with zero unhandled rejections.
  - Add unit tests in `heroAuditionController.test.ts` covering real 16-bar compilation + caching on replay, cold-click warmup fence, live voice spotlighting & untoggling, `isOnStudioHome()` guard preventing user-score clobber, `onPlaybackEnded` + `stop` mix reset, and offline degradation.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/adapters/__tests__/viewportAndFile.test.ts src/editor/adapters/__tests__/heroAuditionController.test.ts
  ```
- **`done_when`:** `SheetViewport` initializes hidden and cleans up cleanly via `clear()`, `HeroAuditionController` passes all state-machine and race-fencing unit tests, and `typecheck` passes with zero errors.

---

### `SH-03` — Figma/MuseScore Studio Home View (`emptyPresetView.ts`) & Responsive CSS (`editor.css`)
- **`deps`:** `["SH-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/emptyPresetView.ts` *(modify)*
  - `web/src/styles/editor.css` *(modify)*
- **Implementation Requirements:**
  - In `emptyPresetView.ts`:
    - Delete `HeroCadenceStep`, `HERO_VOICE_PITCHES`, `HERO_CADENCE_STEPS`, `HERO_CADENCE_TOTAL_MS`, and `HeroAuditionCadence` completely.
    - Set `root.dataset.testid = "studio-home"` while keeping `.jiwa-empty-picker` class (`jiwa-empty-picker jiwa-studio-home`) and 1-arg constructor compatibility `constructor(dispatch, audition?)`.
    - Ensure zero `"Abide With Me"` or `"W. H. Monk"` copy exists anywhere in the file.
    - Render top featured hero card (`.jiwa-hero`) for **Ludwig van Beethoven — *Ode to Joy*** (`16 bars · SATB · D Major`), archival 4-staff SVG preview (`hero-preview-card`), interactive audition strip (`hero-play-btn` `"▶ Audition"` / `"■ Stop"`, `hero-waveform`, `hero-audition-soprano..bass` pills syncing `aria-pressed` via `audition.subscribe`), and primary `hero-open-score-btn` (`"Open Demo: Ode to Joy"`).
    - Render bottom 3 grouped start cards (`.jiwa-studio-home-grid`):
      1. `[data-testid="studio-home-templates"]`: contiguous 6 templates (`SATB Choir`, `SSAATTBB 8-Part`, `SATB + Piano`, `Single Melody`, `String Quartet`, `Clarinet + Piano`).
      2. `[data-testid="studio-home-import"]`: `[data-testid="empty-import-musicxml-btn"]` (`"Import .musicxml / .mxl"`) and `[data-testid="empty-import-json-btn"]` (`"Import .jiwa.json"`).
      3. `[data-testid="studio-home-agent"]`: concise MCP onboarding copy + `[data-testid="hero-connect-agent-btn"]` (`"Connect Agent (MCP)"` dispatching `{ type: "OpenAgentBridge", initialTab: "mcp" }`).
    - On `render(snap)`: hide when `snap.substate !== "EmptyPresetPicker"` and call `audition?.stop()` whenever leaving Studio Home.
  - In `web/src/styles/editor.css`:
    - Style `.jiwa-studio-home`, `.jiwa-hero`, `.jiwa-studio-home-grid`, `.jiwa-studio-home-card`, and active voice pill `[aria-pressed="true"]` strictly with `tokens.css` `--space-*`, `--radius-*`, `--text-*`, and `--touch-target-min` variables and zero external CDN URLs.
    - Desktop (`>= 960px`): 2-column hero above 3-column grid (`max-width: 1180px`, `min-width: 0`).
    - Mobile (`<= 959px`): single-column stack with `>= 44px` touch targets on key actions, header `<= 40px` without wrapping, and zero horizontal overflow at `390x844`.
- **`oracle`:**
  ```bash
  ! grep -rniE 'Abide With Me|W\. H\. Monk|HERO_CADENCE_STEPS' web/src/editor/adapters/emptyPresetView.ts && grep -q 'studio-home' web/src/editor/adapters/emptyPresetView.ts && grep -q 'hero-connect-agent-btn' web/src/editor/adapters/emptyPresetView.ts && ! grep -niE 'url\(\s*["\x27]?https?://' web/src/styles/editor.css
  ```
- **`done_when`:** Legacy hymn copy and 1-bar stub are completely removed, all Studio Home selectors and grouped cards are rendered, CSS uses only local `tokens.css` variables, and the grep oracle passes.

---

### `SH-04` — Return-to-Home Navigation (`ChromeHeaderView`, `CommandPaletteView`) & Score-Optional MCP Modal (`AgentBridgeModalView`)
- **`deps`:** `["SH-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/chromeHeaderView.ts` *(modify)*
  - `web/src/editor/adapters/commandPaletteView.ts` *(modify)*
  - `web/src/editor/adapters/agentBridgeModalView.ts` *(modify)*
- **Implementation Requirements:**
  - In `chromeHeaderView.ts`:
    - Prepend `["Studio Home", { type: "ReturnToStudioHomeRequested" }]` as the first item under `"Open & Import"` with `item.dataset.testid = "studio-home-menu-btn"`.
    - Preserve exact `6` `.jiwa-header-control` groups, `4` `.jiwa-dropdown-section-label` headings, and contiguous preset ordering in `"New Score"`.
    - Avoid calling `this.cb.focusCanvas()` when `act.type === "ReturnToStudioHomeRequested"`.
  - In `commandPaletteView.ts`:
    - Add `{ label: "Studio Home", shortcut: "", category: "score-file", action: { type: "ReturnToStudioHomeRequested" } }` (not `arrangeOnly`, available in both Arrange and Rehearse; preserves 6 categories).
  - In `agentBridgeModalView.ts`:
    - Update `AgentModalViewModel` so `isOpen()` allows `snap.score === null` when `snap.agentModalTab === "mcp"` (still strictly blocked when `posture !== "arrange"` or `readOnlyHashLock === true`), and expose `hasScoreLoaded()` and `requestedTab()`.
    - Track closed-to-open transition (`wasOpen`) in `render(snap)` and call `this.switchMode(vm.requestedTab())` on open so Studio Home's `hero-connect-agent-btn` always lands on `agent-tab-mcp`.
    - When `!vm.hasScoreLoaded()`, disable `byokSendBtn` and show a clear hint in `studioStatus` (`"Open or create a score first to compose with BYOK."`), clearing that hint when a score loads.
    - Add optional `readonly ensureMcpReady?: () => Promise<void>` on `AgentModalCallbacks`: run `McpOnboardingGuide.runBrowserSelfTest()` synchronously when `__jiwaMcp.handleMcpRequest` is already loaded; if absent and `ensureMcpReady` is provided, show `"Warming WASM MCP engine..."`, `await ensureMcpReady()`, and re-run cleanly.
- **`oracle`:**
  ```bash
  grep -q 'Studio Home' web/src/editor/adapters/chromeHeaderView.ts && grep -q 'Studio Home' web/src/editor/adapters/commandPaletteView.ts && npm --prefix web run typecheck
  ```
- **`done_when`:** `"Studio Home"` is exposed in File Menu (`studio-home-menu-btn`) and `Cmd+K`, `AgentBridgeModalView` supports score-optional MCP auto-tab and warmup-aware self-test, and `typecheck` passes.

---

### `SH-05` — Non-Blocking Bare `/` Boot, Engine Warmup Fence & Dirty-Guarded Return in `EditorShell` + `LazyStudioPanels`
- **`deps`:** `["SH-02", "SH-03", "SH-04"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/lazyStudioPanels.ts` *(modify)*
  - `web/src/editor/adapters/editorShell.ts` *(modify)*
- **Implementation Requirements:**
  - In `lazyStudioPanels.ts`:
    - Remove `heroAuditionTimers`, `clearHeroAuditionTimers()`, and `HeroAuditionCadence` usage.
    - Add optional `heroAuditionRuntime?: HeroAuditionRuntime` and `ensureMcpReady?: () => Promise<void>` to `LazyStudioPanelsDeps`.
    - In `loadEmptyPresetView()`, dynamically `Promise.all([import("./emptyPresetView"), import("./heroAuditionController")])`, instantiate `HeroAuditionController` when `heroAuditionRuntime` is supplied, store it privately for `stopHeroAudition()`, `notifyHeroPlaybackEnded()`, and `dispose()`.
    - Pass `ensureMcpReady` into `AgentBridgeModalView` inside the `agentModal` lazy loader.
  - In `editorShell.ts`:
    - Delete `bootBareWithDemo`.
    - Track `private enginesReady = false`, `private engineWarmupPromise: Promise<void> | null = null`, and `private engineWarmupError: unknown = null`.
    - Extract `hydratePostInitStores()` (rule packs, stored custom timbres, initial bar reviews).
    - On bare `/` (`!(hash && hash.startsWith("#s=")) && !this.config.initialPreset`):
      - Start `void this.demoLoader.load().catch(() => null)` concurrently.
      - Dispatch `{ type: "BootToEmpty" }` immediately so Studio Home paints with `.jiwa-sheet` hidden.
      - Kick off `this.engineWarmupPromise = this.warmEnginesInBackground()` (non-blocking, swallowing background rejections into `engineWarmupError` to avoid `unhandledRejection`).
      - `await this.whenPanelsSettled()` and return.
    - On `#s=` or `?preset=`: keep existing blocking `await Promise.all([coreLife.init(), engraver.init()])`, set `enginesReady = true`, call `hydratePostInitStores()`, dispatch `BootWithHash` or `SelectPreset`, and `await this.whenPanelsSettled()` (preserving `0` `modals-`, `0` `arrange-`, `0` `agent-` chunks on `#s=`).
    - Implement `ensureEnginesReady()` and guard `CreateEnsemblePreset`, `LoadDemo`, `PickAndLoadJson`, `PickAndImportMusicXml`, and `HydrateRehearsalLink` with a synchronous fast path (`if (this.enginesReady)`) and a `loadEpoch`-fenced async path when still warming.
    - Wire `ConfirmReturnToStudioHome`: check `dirtySpec` + `ui.confirmDiscardUnsaved()`; on confirm/clean, invalidate `loadEpoch`, cancel pending `renderRafId` + `pendingRenderLayout = null`, tear down ghost diff audio, call `lazyPanels.stopHeroAudition()`, `pbCtrl.stop()`, reset `this.rendered = null` and cached plans, call `this.viewport.clear()`, and dispatch `{ type: "ReturnToStudioHome" }`.
    - Wire `pbObs.onEnded`: when `snap.substate === "EmptyPresetPicker" && snap.score === null`, call `this.lazyPanels.notifyHeroPlaybackEnded()`; otherwise dispatch `{ type: "PlaybackEnded" }`.
    - Call `this.viewport.renderVisibility(snap)` inside `renderViews(snap)`.
    - Wire `heroAuditionRuntime` (`compileDemoPlayback` guarded by `isOnStudioHome()`) and `ensureMcpReady: () => this.ensureEnginesReady()` into `LazyStudioPanels`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run build
  ```
- **`done_when`:** `typecheck` and Vite production `build` succeed with `web/dist/assets/index-*.js <= 163,840 B` raw and `<= 61,440 B` gzipped across `>= 4` split JS chunks, and zero static imports of `emptyPresetView`, `heroAuditionController`, or `agentBridgeModalView` exist in `editorShell.ts`.

---

### `SH-06` — Unit Test Reconciliation & Mutant-Killing Coverage (`AC-1`–`AC-10`)
- **`deps`:** `["SH-05"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts` *(modify)*
  - `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts` *(modify)*
  - `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` *(modify)*
  - `web/src/editor/__tests__/editorShell.test.ts` *(modify)*
- **Implementation Requirements:**
  - Reconcile `chromeViews.test.ts`:
    - Update `EmptyPresetView` assertions for `data-testid="studio-home"`, removed `HeroAuditionCadence`, grouped cards (`studio-home-templates` with 6 contiguous presets, `studio-home-import`, `studio-home-agent` + `hero-connect-agent-btn`), and new `HeroAuditionCallbacks` (`togglePlay`, `toggleVoice`, `stop`, `subscribe`).
    - Assert `"Studio Home"` (`studio-home-menu-btn`) is first in `"Open & Import"` (4 section headings intact, 6 header groups intact) and `"Studio Home"` appears in `CommandPaletteView` under `"Score & File"`.
  - Extend `agentBridgeUi.test.ts`:
    - Test opening `AgentBridgeModalView` with `score === null` and `agentModalTab === "mcp"` (lands on `agent-tab-mcp`, `agent-panel-mcp` visible; switching to BYOK disables send button with hint; reopening from Studio Home after previously viewing BYOK resets tab to `"mcp"`; `ensureMcpReady` async warmup path on self-test).
  - Reconcile & extend `lazyStudioPanels.test.ts`:
    - Verify `T8` (`#s=` mobile rehearsal boot still loads `0` lazy slots including `emptyPreset`, `arrange`, `agentModal`).
    - Add test confirming `LazyStudioPanels` wires lazy `HeroAuditionController` without bloating entry and cleanly stops/disposes audition.
  - Reconcile & extend `editorShell.test.ts`:
    - Update prior `ODJ-05` bare `/` tests to assert immediate Studio Home landing (`substate === "EmptyPresetPicker"`, `[data-testid="studio-home"]` visible, `.jiwa-sheet` `hidden === true`, parallel core + engraver + demo warmup, zero unhandled rejections when background init or demo fetch rejects).
    - Add tests for: (a) cold-click on `hero-open-score-btn` / `SelectPreset` while `coreLife.init()` is still deferred (waits cleanly and loads score), (b) real 16-bar hero audition + S/A/T/B spotlight + mix reset on Open Demo + `pbObs.onEnded` reset, (c) Return-to-Home dirty cancel preserves score and dirty confirm clears `.jiwa-sheet` + cancels pending rAF + returns to `studio-home`, (d) malformed `#s=` `BootFailed + BootToEmpty` still keeps `errorBanner` visible, and (e) score-optional `OpenAgentBridge(initialTab: "mcp")` from Studio Home vs Rehearse airgap rejection.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && bizwf ontology check --json
  ```
- **`done_when`:** `typecheck` passes with `0` errors, `100%` of Vitest unit suites pass (including untouched `domainPurity.test.ts` and `valueObjects.test.ts`), and `bizwf ontology check --json` reports `status: "ok"` with `0` diagnostics.

---

### `SH-07` — Dual-Viewport Playwright E2E (`studio-home-landing.spec.ts`), Bundle Budget & Full `6/6` Goal Oracle
- **`deps`:** `["SH-06"]`
- **`blast_radius`:**
  - `web/e2e/studio-home-landing.spec.ts` *(create)*
- **Implementation Requirements:**
  - Author `web/e2e/studio-home-landing.spec.ts` with offline/console/page/HTTP `>= 400` error tracking and JS chunk request tracking (`BUILT_CHUNK_RE`) covering all PRD and QA E2E acceptance criteria:
    1. **Desktop `1440x900` Bare `/` Studio Home Landing (`AC-1`, `AC-4`, `AC-11`):** Navigates to `/`; asserts `[data-testid="studio-home"]` visible, `.jiwa-sheet` hidden, `.jiwa-boot-loader` absent, `"Ode to Joy"` & `"Ludwig van Beethoven"` visible, zero `"Abide With Me"` / `"W. H. Monk"`, all 3 grouped start cards (`studio-home-templates` with 6 presets, `studio-home-import`, `studio-home-agent`), `0` `arrange-` and `0` `agent-` chunks fetched, header `<= 40px` (`<= 6` control groups), `scrollWidth <= innerWidth + 1`.
    2. **Real 16-Bar *Ode to Joy* Audition, S/A/T/B Spotlights & 1-Click Open Demo (`AC-2`, `AC-3`):** Clicks `hero-play-btn` (`aria-pressed="true"`), toggles `hero-audition-soprano` and `hero-audition-bass` (`aria-pressed` transitions), clicks `hero-open-score-btn` -> asserts `studio-home` hidden, `.jiwa-sheet` visible, title `"Ode to Joy"`, composer `"Ludwig van Beethoven"`, `>= 16` measures, `>= 60` SVG `g.note` elements with positive bounding boxes.
    3. **Return-to-Home via File Menu & `Cmd+K` + Dirty-Discard Guard (`AC-6`):** Returns cleanly via `jiwa ▾` -> `studio-home-menu-btn`; re-opens score, edits a note (dirty), verifies dismissing confirm dialog keeps score intact and accepting returns to `studio-home` with `.jiwa-sheet` hidden; verifies `Cmd+K` `"Studio Home"` return.
    4. **Score-Optional MCP Onboarding & Live Self-Test (`AC-5`):** From bare `/` (`score === null`, `0` `agent-` chunks yet), clicks `hero-connect-agent-btn` -> verifies `agent-` chunk loads lazily, `agent-modal` opens directly on `agent-tab-mcp` (`aria-selected="true"`, `agent-panel-mcp` visible), clicks `agent-mcp-selftest-btn` and asserts `>= 7` MCP tools ready; switches to `agent-tab-byok` and asserts `agent-byok-send-btn` disabled with hint.
    5. **`#s=1...` Shared Rehearsal Link Bypass & Zero-Chunk Airgap (`AC-7`):** Generates valid `#s=1...` link via Share sheet, opens in clean context -> asserts `studio-home` count `0`, `.jiwa-rehearse-dock` visible, `>= 60` SVG `g.note` elements, and `0` `arrange-`, `0` `agent-`, `0` `modals-` JS chunks fetched.
    6. **Mobile `390x844` Dual-Viewport Parity (`AC-11`):** Verifies bare `/` Studio Home and `#s=1...` Rehearse at `390x844`: header `<= 40px` (`<= 6` groups), `scrollWidth <= innerWidth + 1`, key mobile buttons `>= 44px` tall, `0` `arrange-`/`agent-`/`modals-` chunks on `#s=`, and zero console/page/HTTP `>= 400` errors across all tests.
  - Run the full goal oracle `./scripts/goal-studio-home-oracle.sh`, then restore the oracle's wasm copy side-effect (`git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true`) and verify Charter Path Guardrails (`git status` / `git diff --name-only`).
- **`oracle`:**
  ```bash
  ./scripts/goal-studio-home-oracle.sh && git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && test -z "$(git diff --name-only -- pkg/core web/src/editor/domain/ports.ts docs/ontology.cue scripts/goal-studio-home-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum web/public/jiwa-core.wasm)"
  ```
- **`done_when`:** `./scripts/goal-studio-home-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` and `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`, `go test -race -count=1 ./pkg/core/...` passes, `bizwf ontology check` passes with `0` diagnostics, and zero Forbidden or Protected Paths appear in `git diff`.
