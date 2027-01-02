# Lazy Notasi Angka Lens Activation, Zero-Footprint Menu/Palette Wiring, and Dual-Viewport E2E

- **Goal:** `optional-notasi-angka-lens` (`.bizwf/goals/optional-notasi-angka-lens/charter.md`)
- **Rationale:** Epic 1 (notasi-angka-engraver-lens-and-parser) delivered the pure TypeScript NotasiAngkaEngraver, movable-do projection, responsive layout/SVG renderer, parser, and Abide With Me SATB hit-map unit tests, raising the oracle to 4/6 (66.67%). Only the two E2E/UI-integration checks remain: check:zero-default-toolbar-footprint and check:e2e-notasi-angka-lens-rehearsal-parity. This final vertical epic wires lazy dynamic import() lens activation into EditorSession/EditorShell, exposes Notation Lens: Notasi Angka and Notation Lens: Western Staff exclusively inside Cmd+K Command Palette and the jiwa ▾ View menu (preserving zero default header footprint), adds unit coverage, and adds the dual-viewport Desktop (1440x900) + Mobile (390x844) Playwright E2E spec web/e2e/notasi-angka-lens.spec.ts to achieve 6/6 (100.0%).

## Target Paths

- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/lazyNotationLens.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/main.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `web/e2e/notasi-angka-lens.spec.ts`

## Verification Criteria

- Western staff remains the default view with 0 visible notasi angka controls in .jiwa-header by default (height <= 40px, .jiwa-header-control <= 6, 4 .jiwa-dropdown-section-label groups).
- Notation Lens: Notasi Angka and Notation Lens: Western Staff are accessible exclusively via Cmd+K Command Palette and the jiwa ▾ View & History menu, triggering lazy dynamic import() of web/src/engraver/notasiAngkaEngraver.ts with single-flight race protection and clean dispose().
- web/src/editor/domain/editorSession.ts and all web/src/editor/domain/*.ts stay <= 500 LOC and pass domainPurity.test.ts with zero DOM/Verovio imports.
- Unit tests in chromeViews.test.ts and editorShell.test.ts verify zero default header footprint, zero lazy-loader invocation on default Western boot, lens switching both ways, Spotlight parity, and disposal cleanup.
- Playwright E2E web/e2e/notasi-angka-lens.spec.ts passes on both Desktop (1440x900) and Mobile (390x844 with scrollWidth <= innerWidth), asserting zero default header footprint, activating the lens via Command Palette/menu, rendering numbered notation SVG (data-lens='notasi-angka'), clicking a note to move the playhead, running Rehearse/Spotlight with zero extra renders, and zero console/page/network errors.
- npm --prefix web run typecheck, npm --prefix web run test, and ./scripts/goal-notasi-angka-oracle.sh pass 6/6 checks (BIZWF_ORACLE_METRIC=100.0, threshold_ok=True) with zero edits to forbidden paths.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document — `notasi-angka-lens-ui-and-e2e`

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, `.bizwf/goals/optional-notasi-angka-lens/charter.md`, Vertical Epic 2 of 2)  
> **Workflow Track:** `--type swe` (domain lens state, ontology-safe lazy dynamic `import()` adapter, zero-footprint Command Palette / View menu wiring, unit tests, and dual-viewport Playwright E2E under `web/src/**` and `web/e2e/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`

## Essential Problem & Outcome

### The Problem
Epic 1 (`notasi-angka-engraver-lens-and-parser`, PRs #146–#147) delivered the standalone, pure TypeScript `NotasiAngkaEngraver` (`web/src/engraver/notasiAngkaEngraver.ts`), movable-do projection, responsive SATB layout/SVG renderer (`data-lens="notasi-angka"`, `g.staff[data-n]`, `g.note`, `g.rest`, `g.slur[data-staff]`, `g.mNum`), companion text parser, and 100% `Abide With Me` hit-map unit tests — advancing `./scripts/goal-notasi-angka-oracle.sh` to **4/6 (`66.67%`)**. However, the optional lens is not yet reachable by users or verified end-to-end:

1. **No Session Lens State or Lazy Lens Loader (`web/src/editor/` + `web/src/main.ts`):** `EditorSession` has no `notationLens` state (`"western" | "notasi-angka"`), and `EditorShell` renders unconditionally through `this.deps.engraver` (`VerovioEngraver`). There is no single-flight, race-safe lazy loader to dynamically `import("./engraver/notasiAngkaEngraver")` only when a user opts into *notasi angka*, nor clean `dispose()` teardown of the lazily loaded engraver.
2. **No Zero-Footprint Activation Controls (`commandPaletteView.ts`, `chromeHeaderView.ts`):** Neither `Cmd+K` Command Palette nor the `jiwa ▾` `View & History` menu exposes `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff`. Meanwhile, `AGENTS.md §1.3` and the goal charter strictly forbid adding any visible *notasi angka* button or toggle to `.jiwa-header` by default.
3. **No Dual-Viewport E2E Proof of Zero Footprint & Rehearsal Parity (`web/e2e/notasi-angka-lens.spec.ts`):** The two remaining oracle checks — `check:zero-default-toolbar-footprint` and `check:e2e-notasi-angka-lens-rehearsal-parity` — cannot pass until Playwright verifies both Desktop (`1440×900`) and Mobile (`390×844`) end-to-end: zero default header footprint, lazy activation, numbered notation SVG rendering, beat-clicking playhead sync, 0ms CSS Spotlight parity (`verovioRendersOnSpotlight === 0`), zero horizontal overflow on mobile, and zero console/page/network errors.

### Target Outcome & Measurable Exit Criteria
Wire the optional *notasi angka* engraver lens into `EditorSession`, `EditorShell`, `main.ts`, `CommandPaletteView`, and `ChromeHeaderView` with strict zero-footprint defaults and ontology-safe lazy dynamic `import()`, add deterministic unit tests, and ship the dual-viewport Playwright E2E spec — raising `./scripts/goal-notasi-angka-oracle.sh` from **4/6 (`66.67%`)** to **6/6 (`100.0%`, `threshold_ok=True`)**.

- **Measurable Exit Criteria:**
  1. **Zero Default UI Footprint (`chromeHeaderView.ts`, `commandPaletteView.ts`):** Western staff remains the sole default view with `0` visible *notasi angka* controls in `.jiwa-header` by default (`height <= 40px`, `.jiwa-header-control <= 6`, and strictly `4` `.jiwa-dropdown-section-label` groups in `jiwa ▾`). `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` live exclusively inside `Cmd+K` Command Palette and the existing `View & History` section of `jiwa ▾`.
  2. **Ontology-Safe Lazy Dynamic `import()` (`lazyNotationLens.ts`, `editorShell.ts`, `main.ts`):** Default Western boot never invokes the *notasi angka* loader (`0` dynamic imports). Selecting `Notation Lens: Notasi Angka` lazily loads `web/src/engraver/notasiAngkaEngraver.ts` via DIP-injected `loadNotasiAngkaEngraver` from `web/src/main.ts`, guards concurrent/stale switches with a single-flight epoch fence, falls back cleanly to Western staff on load error, and disposes the loaded engraver on `EditorShell.dispose()`.
  3. **Domain Purity & 500 LOC Ratchet (`domainPurity.test.ts`):** `web/src/editor/domain/editorSession.ts` (currently `491 LOC`) and every file in `web/src/editor/domain/*.ts` remain `<= 500 LOC` with zero DOM, Verovio, or `../adapters/` imports, and `web/src/editor/**` obeys `docs/ontology.cue` (`allowed_imports: ["web_contracts"]`).
  4. **Unit Coverage (`chromeViews.test.ts`, `editorShell.test.ts`):** Verifies zero default header footprint, `4` dropdown section labels, Command Palette and `View & History` lens entries, zero lazy-loader calls on default Western boot, bidirectional lens switching, rapid-toggle stale-load cancellation, Spotlight parity (`0` extra renders), load-failure recovery, and `dispose()` cleanup.
  5. **Dual-Viewport Playwright E2E (`web/e2e/notasi-angka-lens.spec.ts`):** Passes on both Desktop (`1440×900`) and Mobile (`390×844` with `scrollWidth <= innerWidth`), asserting zero default header footprint, activating `Notation Lens: Notasi Angka` via Command Palette (Desktop) and `jiwa ▾` `View & History` menu (Mobile), rendering numbered notation SVG (`svg[data-lens="notasi-angka"]` with positive-bbox `g.note` elements), clicking a note to move the playhead/selection, toggling Rehearse + Spotlight with `verovioRendersOnSpotlight === 0`, switching back to `Notation Lens: Western Staff`, and zero console/page/HTTP `>= 400` errors.
  6. **Full Verification & Frozen Oracle (`6/6` = `100.0%`):** `npm --prefix web run typecheck`, `npm --prefix web run test`, `bizwf ontology check`, and `./scripts/goal-notasi-angka-oracle.sh` all pass cleanly (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) with zero edits to forbidden/protected paths.

### Core Architectural Invariants (Non-Negotiable)
1. **Ontology Import Boundary (`docs/ontology.cue:55-62`):** `web_editor` (`web/src/editor/**`) has `allowed_imports: ["web_contracts"]`. Neither `lazyNotationLens.ts` nor `editorShell.ts` may import `../../engraver/notasiAngkaEngraver` directly; the dynamic `import()` callback MUST be injected via DIP from `web/src/main.ts` (matching `LazyAgentBridgeAdapter`).
2. **Domain Purity & 500 LOC Ceiling (`domainPurity.test.ts`):** Every `web/src/editor/domain/*.ts` file MUST stay `<= 500 LOC` and contain zero DOM/browser/Verovio/`../adapters/` references.
3. **Zero Default Footprint (`AGENTS.md §1.3`):** No new `.jiwa-header-control` groups (`<= 6`), no new `.jiwa-dropdown-section-label` headings (`=== 4`), header height `<= 40px`, and zero visible *notasi angka* text/buttons in `.jiwa-header` on default boot.
4. **0ms CSS Spotlight Parity:** Toggling Spotlight while viewing *notasi angka* MUST NOT call `executeRender()` (`window.__jiwaMetrics.verovioRendersOnSpotlight === 0`); dimming relies strictly on `.jiwa-sheet[data-spotlight-staff]` + `g.staff[data-n]`.
5. **Protected & Forbidden Paths Untouched:** Never modify `pkg/core/**`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires domain lens action/state/effect wiring, the single-flight `LazyNotationLensController` adapter, `EditorShell` + `main.ts` integration, zero-footprint Command Palette / View menu entries, unit tests, and the dual-viewport Playwright E2E spec.
- **`fe_needed: false`**: Reuses existing `ChromeHeaderView` dropdown buttons and `CommandPaletteView` list items with zero new CSS layout systems, custom modals, or visual design surfaces; all UI checks are deterministic assertions on existing chrome tokens and SVG lens output.
- **`state_diagram_needed: true`**: Lazy lens activation introduces a genuine async lifecycle state machine (`WesternActive <-> LoadingNotasiAngka -> NotasiAngkaActive | LoadFailed -> WesternActive`, plus `Disposed` cancellation and stale-epoch preemption when switching back to Western mid-load). A Stage 4 state diagram prevents race conditions and resource leaks.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `docs/ontology.cue`, `web/src/editor/domain/{actions.ts,effects.ts,editorSession.ts}`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/{chromeHeaderView.ts,commandPaletteView.ts,editorShell.ts,lazyAgentBridgeAdapter.ts,sheetViewport.ts}`, `web/src/main.ts`, `web/src/styles/editor.css`, and `scripts/goal-notasi-angka-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to resolve before coding:

1. **`docs/ontology.cue:55-62` Forbids `web/src/editor/**` from Importing `web/src/engraver/**`:**
   - *Empirical finding:* `docs/ontology.cue` declares `web_editor: { path: "web/src/editor", allowed_imports: ["web_contracts"] }`. Any direct static or dynamic `import("../../engraver/notasiAngkaEngraver")` inside `web/src/editor/adapters/lazyNotationLens.ts` violates the ontology boundary.
   - *Challenge:* The seed target paths omitted `web/src/main.ts`. Placing the `import()` call inside `web/src/editor/adapters/` would break `bizwf ontology check`.
   - *Required Stage 2 Decision:* Mirror `LazyAgentBridgeAdapter` — define an optional `loadNotasiAngkaEngraver?: () => Promise<ScoreEngraverPort>` dependency on `EditorShellDeps` (typed solely against `web/src/contracts`), encapsulate single-flight loading/caching/disposal in `web/src/editor/adapters/lazyNotationLens.ts`, and wire the actual `() => import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver())` inside `web/src/main.ts` (keeping `web/src/engraver/index.ts` untouched).

2. **`web/src/editor/domain/editorSession.ts` Is Already at `491 / 500` LOC (`domainPurity.test.ts` Hard Ratchet):**
   - *Empirical finding:* `wc -l web/src/editor/domain/editorSession.ts` is `491` lines, and `domainPurity.test.ts:28` fails the build if any file in `web/src/editor/domain/*.ts` exceeds `500` lines.
   - *Challenge:* Adding a multi-line lens handler directly inside `editorSession.ts` will immediately breach the 500 LOC ceiling.
   - *Required Stage 2 Decision:* Keep the `editorSession.ts` change to `<= 4` net lines (e.g., `notationLens: "western"` in `EditorSessionFactory.createBooting` and a 1-line `case "SetNotationLens":` returning a no-op if unchanged or committing `{ ...next, notationLens: action.lens }` with `[{ type: "SwitchNotationLens", lens: action.lens }]` / `CoalescedRenderScore`), staying strictly `<= 495 LOC`.

3. **Async Single-Flight Race, Stale-Request Cancellation, and Clean `dispose()` (`lazyNotationLens.ts` + `editorShell.ts`):**
   - *Empirical finding:* `NotasiAngkaEngraver` (`web/src/engraver/notasiAngkaEngraver.ts`) has an explicit `NotasiLensSession` lifecycle (`Uninitialized -> Ready -> Rendering -> Disposed`) and throws `ErrEngraverDisposed` if used after `dispose()`. `EditorShell.executeRender()` is synchronous and coalesced via `requestAnimationFrame`.
   - *Challenge:* Three race conditions can occur during async dynamic `import()`: (a) double-clicking `Notation Lens: Notasi Angka` triggers duplicate `import()`/`init()` calls; (b) user switches `Notasi Angka -> Western Staff` before the chunk resolves, and the stale `.then()` clobbers the active Western view; (c) `EditorShell.dispose()` runs while a load is in flight, leaking an undisposed engraver or mutating disposed DOM.
   - *Required Stage 2 Decision:* Freeze a `LazyNotationLensController` state machine (`idle -> loading -> ready | error -> disposed`) with a monotonic request epoch fence: `ensureReady()` deduplicates concurrent calls via a single `inFlight` promise, calls `engraver.init()` once, checks `disposed` after `await` (immediately calling `engraver.dispose()` if shell was disposed mid-flight), reverts `EditorSession` back to `"western"` with `AnnounceAssertive` / `errorBanner` if loading fails, and invokes `notasiEngraver.dispose()` inside `EditorShell.dispose()`.

4. **Mobile (`390×844`) & Rehearse Posture Hide `.jiwa-palette-btn` (`editor.css:2413`, `chromeHeaderView.ts:258`):**
   - *Empirical finding:* `web/src/styles/editor.css:2413` hides `.jiwa-palette-btn { display: none; }` on mobile viewports, and `chromeHeaderView.ts:258` sets `this.paletteBtn.hidden = isRehearse`. Existing tests in `chromeViews.test.ts:591,857` also hard-assert `header.root.querySelectorAll(".jiwa-dropdown-section-label")` has length `4` (`New Score`, `Open & Import`, `Export`, `View & History`).
   - *Challenge:* Adding a 5th dropdown section or relying solely on clicking `.jiwa-palette-btn` breaks existing unit tests and mobile E2E!
   - *Required Stage 2 Decision:* Add `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` directly inside the existing `View & History` section of `ChromeHeaderView` (preserving exactly `4` section labels and `<= 6` `.jiwa-header-control` groups) AND inside `CommandPaletteView`'s `score-file` category (without `arrangeOnly: true`), with stable `data-testid` attributes or accessible button labels (`Notation Lens: Notasi Angka` / `Notation Lens: Western Staff`) so both Desktop (`Cmd+K` Command Palette) and Mobile (`jiwa ▾` `View & History` menu) activate the lens cleanly.

5. **Spotlight 0ms CSS Parity & No-Op Re-Render Guard (`editorShell.ts:1344`, `ac15-rehearse-spotlight-stage.spec.ts`):**
   - *Empirical finding:* `editorShell.ts:1344` increments `this.metrics.verovioRendersOnSpotlight` whenever `executeRender()` runs while `activeInSpotlight` is true. `SheetViewport.setSpotlightStaff(staffN)` applies `data-spotlight-staff` on `.jiwa-sheet`, which `editor.css:331-358` matches against `g.staff[data-n="<staffN>"]`.
   - *Challenge:* If switching to Rehearse or selecting a Spotlight voice triggers an unnecessary re-render while in *notasi angka* lens (or if switching to the already-active lens triggers a re-render), `verovioRendersOnSpotlight` becomes `> 0` and fails Spotlight parity.
   - *Required Stage 2 Decision:* Make `SetNotationLens` a strict no-op when `action.lens === next.notationLens`; ensure `executeRender()` selects `activeEngraver = snap.notationLens === "notasi-angka" && loadedNotasi ? loadedNotasi : this.deps.engraver` and preserves `this.viewport.setSpotlightStaff(staffN)` identically; verify in both `editorShell.test.ts` and `notasi-angka-lens.spec.ts` that toggling Spotlight while in *notasi angka* yields `verovioRendersOnSpotlight === 0`.

6. **Dual-Viewport E2E Boot Path (`Studio Home` Hero -> Demo Score) & Real User Interaction (`web/e2e/notasi-angka-lens.spec.ts`):**
   - *Empirical finding:* Default app boot opens Studio Home (`[data-testid="hero-open-score-btn"]` -> `Ode to Joy` SATB demo, as verified in `scripts/goal-verify.sh:91-99`), and `AGENTS.md §3` requires E2E tests to invoke real user entry points and assert rendered musical content (`svg[data-lens="notasi-angka"] g.note` count + positive bounding boxes), not container visibility alone.
   - *Challenge:* Clicking a note in *notasi angka* SVG relies on `SheetViewport.toViewBoxCoords` + `HitTestIndex` resolving `EventHitBox` from `NotasiAngkaEngraver.render()`. In Arrange posture, clicking a note selects it and moves the cursor/bar readout; in Rehearse posture (or during playback/seek), clicking a note moves the playhead/cursor without horizontal overflow (`scrollWidth <= innerWidth` on `390×844`).
   - *Required Stage 2 Decision:* Freeze the exact E2E assertions in `web/e2e/notasi-angka-lens.spec.ts` across Desktop (`1440×900`) and Mobile (`390×844`):
     - Boot via real user entry (`?audio=synth`, click `[data-testid="hero-open-score-btn"]` if visible) and wait for Western staff `g.note`.
     - Assert **zero default header footprint**: `.jiwa-header` height `<= 40px` (or `<= 44px` on mobile if font-scaled, verify `<= 40px` on Desktop per charter), `.jiwa-header-control` count `<= 6`, and `0` visible elements in `.jiwa-header` matching `/notasi|angka/i`.
     - Activate `Notation Lens: Notasi Angka` via `Cmd+K` / `Ctrl+K` Command Palette on Desktop and via `jiwa ▾` `View & History` menu on Mobile.
     - Assert `svg[data-lens="notasi-angka"]` mounts with `g.note` count `> 0`, positive bounding boxes, `do=` header text present, and on Mobile `document.documentElement.scrollWidth <= window.innerWidth + 1`.
     - Click a distinct `g.note` (e.g., in a later bar) and assert cursor/playhead/selection moves accordingly.
     - Switch to Rehearse posture, activate a Spotlight part, assert `.jiwa-sheet[data-spotlight-staff]` is set and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0`.
     - Switch back to `Notation Lens: Western Staff`, assert `svg[data-lens="notasi-angka"]` is gone and Western `g.note` renders cleanly, with zero `console.error`, `pageerror`, or HTTP `>= 400` network errors.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Domain Purity & Ontology Check:** `npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts` + `bizwf ontology check` confirm `editorSession.ts <= 500 LOC`, zero DOM/Verovio imports in `domain/`, and zero `web_editor -> web_engraver` boundary violations.
2. **Gate 2 — Chrome & Shell Unit Tests:** `npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts src/editor/__tests__/editorShell.test.ts` confirm zero default footprint, zero lazy-loader invocation on default boot, single-flight race/error/dispose handling, and Spotlight parity.
3. **Gate 3 — Dual-Viewport Playwright E2E & Frozen Goal Oracle (`6/6`):** `npm --prefix web run typecheck && npm --prefix web run test && ./scripts/goal-notasi-angka-oracle.sh` pass all **6/6** checks (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`).

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`notasi-angka-lens-ui-and-e2e` — Vertical Epic 2):**
- `web/src/editor/domain/actions.ts`, `web/src/editor/domain/effects.ts`, `web/src/editor/domain/editorSession.ts`: Pure `NotationLens` type (`"western" | "notasi-angka"`), `notationLens` snapshot field, `SetNotationLens` action, and `SwitchNotationLens` effect (`editorSession.ts <= 500 LOC`).
- `web/src/editor/adapters/lazyNotationLens.ts`: Ontology-safe single-flight lazy lens controller wrapping DIP-injected `loadNotasiAngkaEngraver` with epoch cancellation, error recovery, and `dispose()`.
- `web/src/editor/adapters/editorShell.ts` & `web/src/main.ts`: Lazy lens activation on `SwitchNotationLens`, active engraver selection in `executeRender()`, disposal in `EditorShell.dispose()`, and dynamic `import("./engraver/notasiAngkaEngraver")` wiring at `web/src/main.ts`.
- `web/src/editor/adapters/chromeHeaderView.ts` & `web/src/editor/adapters/commandPaletteView.ts`: `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` entries exclusively in `jiwa ▾` `View & History` and `Cmd+K` Command Palette with zero default header footprint.
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/notasi-angka-lens.spec.ts`: Full unit + dual-viewport Desktop (`1440×900`) and Mobile (`390×844`) Playwright E2E verification.

**Explicitly Out of Scope (Already Done in Epic 1 or Forbidden):**
- Modifications to `NotasiAngkaEngraver` rendering/projection/parser internals under `web/src/engraver/**` unless a concrete E2E defect requires a minimal targeted fix (Epic 1 already passed `check:notasi-angka-bbox-hitmap-contract`).
- Static re-export of `NotasiAngkaEngraver` from `web/src/engraver/index.ts`.
- Visible *notasi angka* buttons, badges, or toggles in `.jiwa-header` by default.
- Any edits to `pkg/core/**`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `editor-lens-domain-and-loader` (`web/src/editor/domain/actions.ts`, `web/src/editor/domain/effects.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/adapters/lazyNotationLens.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`): Pure `NotationLens` domain state/action/effect (`<= 500 LOC` ratchet), single-flight epoch-guarded `LazyNotationLensController`, `EditorShell` lens switching + disposal, and `web/src/main.ts` dynamic `import()` composition root.
2. `editor-lens-chrome-tests-and-e2e` (`web/src/editor/adapters/chromeHeaderView.ts`, `web/src/editor/adapters/commandPaletteView.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, `web/e2e/notasi-angka-lens.spec.ts`): Zero-footprint `View & History` menu & `Cmd+K` Command Palette wiring, unit tests (footprint, lazy-load isolation, switching, Spotlight parity, disposal), and dual-viewport Playwright E2E spec.

---

## Nominated Research Council Experts

`nominated_personas: [editor-architecture-and-ontology-auditor, async-lazy-loading-and-lifecycle-specialist, dual-viewport-ui-and-e2e-verification-architect]`

1. **`editor-architecture-and-ontology-auditor`**: Audits `web/src/editor/domain/{actions.ts,effects.ts,editorSession.ts}` against `domainPurity.test.ts` (`<= 500 LOC`, zero DOM/Verovio/`../adapters/` imports) and verifies `docs/ontology.cue` compliance (`web_editor` imports only `web_contracts`, with dynamic `import("./engraver/notasiAngkaEngraver")` injected strictly from `web/src/main.ts`), plus enforces `chromeViews.test.ts` header/menu invariants (`<= 6` `.jiwa-header-control`, `=== 4` `.jiwa-dropdown-section-label`, `0` visible default *notasi angka* controls).
2. **`async-lazy-loading-and-lifecycle-specialist`**: Freezes the `LazyNotationLensController` state machine (`WesternActive <-> LoadingNotasiAngka -> NotasiAngkaActive | LoadFailed -> WesternActive`, `Disposed`), single-flight deduplication, monotonic epoch fence against stale switch-back races, load-failure rollback to Western staff, zero lazy-loader invocation on default Western boot, and clean `NotasiAngkaEngraver.dispose()` teardown in `EditorShell.dispose()`.
3. **`dual-viewport-ui-and-e2e-verification-architect`**: Freezes the exact Desktop (`1440×900`) and Mobile (`390×844`) Playwright user journeys in `web/e2e/notasi-angka-lens.spec.ts` — Studio Home -> demo boot, zero default header footprint (`height <= 40px`), Command Palette (Desktop) vs. `jiwa ▾` `View & History` menu (Mobile, where `.jiwa-palette-btn` is hidden), `svg[data-lens="notasi-angka"]` + `g.note` hit-test click -> playhead/cursor movement, Rehearse + Spotlight with `verovioRendersOnSpotlight === 0`, `scrollWidth <= innerWidth` mobile overflow check, Western round-trip, and zero console/page/network errors.
