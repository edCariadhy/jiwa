# 05b. Implementation Task DAG — `editor-lens-ui-and-e2e`

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 2 of 2 — Final)
> **Bounded Domain:** `editor-lens-ui-and-e2e` (single cohesive wave across two ordered internal phases)
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)
> **Charter Allowed Paths:** `web/src/**`, `web/e2e/**`, `docs/epics/**`
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/engraver/index.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan sequences the optional numbered-notation lens wiring into seven small, verifiable engineering steps across two internal phases. Phase 1 lands pure domain lens state, the race-safe lazy loader, and editor shell wiring; Phase 2 lands zero-footprint menu and palette entries, unit coverage, dual-viewport Playwright tests, and the final oracle gate. Every step specifies its dependencies, exact files touched, and a deterministic command proving completion before moving forward.

## At-a-Glance Snapshot

| Dimension | Execution Contract |
| :--- | :--- |
| **Total Tasks** | 7 ordered tasks (`ELUI-01` through `ELUI-07`) |
| **Phase 1 Scope** | Domain lens state, lazy controller, shell, and `main.ts` (`ELUI-01`..`ELUI-03`) |
| **Phase 2 Scope** | Menu/palette controls, Vitest, Playwright E2E, and 6/6 oracle (`ELUI-04`..`ELUI-07`) |
| **Hard Ratchets** | `editorSession.ts <= 500` lines; `ports.ts` untouched at 15 interfaces |
| **Boundary Check** | Zero `web_editor` imports from `web/src/engraver/**`; ontology check clean |
| **Final Exit Gate** | `./scripts/goal-notasi-angka-oracle.sh` exits 0 at `6/6` (`100.0%`) |

---

## Worked Execution Sequence

1. **Pure core first (`ELUI-01`):** Add `NotationLens`, session transitions, Studio Home reset, and update `directionNotesPolicy.test.ts` while proving `domainPurity.test.ts` (`<= 500` lines) stays green.
2. **Lazy runtime next (`ELUI-02` -> `ELUI-03`):** Build `LazyNotationLensController` with single-flight epoch fencing, wire `EditorShell` active engraver selection and disposal, and inject the dynamic import from `web/src/main.ts`.
3. **Zero-footprint UI & Vitest (`ELUI-04` -> `ELUI-05`):** Add `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` exclusively inside `jiwa ▾` `View & History` and `Cmd+K` Command Palette, then lock every footprint, race, rollback, Spotlight, and disposal invariant in Vitest.
4. **Dual-viewport E2E & final proof (`ELUI-06` -> `ELUI-07`):** Ship `web/e2e/notasi-angka-lens.spec.ts` for Desktop (`1440x900`) and Mobile (`390x844`), verify `bizwf ontology check` and Charter diff guardrails, and pass `./scripts/goal-notasi-angka-oracle.sh` at `6/6` (`100.0%`).

---

## 1. Execution Order & Dependency DAG Summary

| Task (Phase) | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`ELUI-01` (P1)** | Pure Domain Lens State, Rollback & Studio Home Reset | `[]` | Update `actions.ts`, `effects.ts`, `editorSession.ts` (`<= 500` LOC), `studioHomePolicy.ts`, `directionNotesPolicy.test.ts` |
| **`ELUI-02` (P1)** | Single-Flight Epoch-Fenced `LazyNotationLensController` | `["ELUI-01"]` | Create `lazyNotationLens.ts` (`<= 160` LOC, ISP `<= 3` methods/interface, zero engraver imports) |
| **`ELUI-03` (P1)** | `EditorShell` Lens Routing, Scroll Sync, Disposal & `main.ts` DIP | `["ELUI-02"]` | Wire `SwitchNotationLens`, `executeRender`, `ConfirmReturnToStudioHome`, `dispose()`, and `main.ts` dynamic import |
| **`ELUI-04` (P2)** | Zero-Footprint `View & History` Menu & Command Palette Wiring | `["ELUI-03"]` | Add both lens actions to `chromeHeaderView.ts` and `commandPaletteView.ts` with zero default header footprint |
| **`ELUI-05` (P2)** | Comprehensive Vitest Coverage (`chromeViews` & `editorShell`) | `["ELUI-04"]` | Add footprint, zero cold-boot, race, rollback/retry, Spotlight `0`-render, and mid-flight dispose tests |
| **`ELUI-06` (P2)** | Dual-Viewport Playwright E2E (`1440x900` & `390x844`) | `["ELUI-05"]` | Create `web/e2e/notasi-angka-lens.spec.ts` covering zero footprint, click selection, Spotlight, overflow, zero errors |
| **`ELUI-07` (P2)** | Full Verification, Ontology Audit, Path Check & `6/6` Oracle | `["ELUI-06"]` | Pass typecheck, Vitest, Playwright E2E, `bizwf ontology check`, Charter diff check, and `goal-notasi-angka-oracle.sh` |

---

## 2. Shared Architectural & Craft Guardrails

1. **Frozen & Forbidden Paths:** Never touch `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts` (locked at `15` exported interfaces), `web/src/engraver/index.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
2. **Ontology Import Boundary (`docs/ontology.cue`):** Files under `web/src/editor/**` may import only `web/src/contracts` and sibling editor modules — never `web/src/engraver/**`.
3. **Domain Purity & Line Ratchet:** Every file under `web/src/editor/domain/*.ts` MUST remain `<= 500` lines (`src.split(/\r?\n/).length <= 500`) with zero DOM, browser, or adapter tokens.
4. **SOLID & Complexity Craft (`coding-ontology/v1`):** Keep every interface at `<= 4` methods, functions `<= 50` lines, nesting `<= 3` with flat early-return guard clauses, zero `any`, and zero anemic `0`-method classes.
5. **No Weakened Oracles:** Never delete, skip, or relax existing assertions in `domainPurity.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts`, or `03c-test-fixtures.md`.

---

## 3. Detailed Task Specifications

### `ELUI-01` — Pure Domain Lens State, Rollback & Studio Home Reset

- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` (modify — add `NotationLens`, `EditorSnapshot.notationLens`, `SetNotationLens`, `NotationLensLoadFailed`)
  - `web/src/editor/domain/effects.ts` (modify — add `SwitchNotationLens` effect)
  - `web/src/editor/domain/editorSession.ts` (modify — `+2` net lines; strictly `<= 500` lines)
  - `web/src/editor/domain/studioHomePolicy.ts` (modify — reset `notationLens: "western"` in `StudioHomeResetPlan.toTransition`)
  - `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` (modify — add `notationLens: "western"` to `makeSnap()`)
- **Implementation Requirements:**
  - Export `export type NotationLens = "western" | "notasi-angka";` in `actions.ts`, add `readonly notationLens: NotationLens;` to `EditorSnapshot`, and add `SetNotationLens` plus `NotationLensLoadFailed` to `EditorAction`.
  - Add `{ readonly type: "SwitchNotationLens"; readonly lens: NotationLens }` to `EditorEffect` in `effects.ts`.
  - In `editorSession.ts`, initialize `notationLens: "western"` inline inside `EditorSessionFactory.createBooting` (`0` net lines).
  - In `applyAction` before `default: return this.handleArrangeAction(...)`, handle `SetNotationLens` (strict no-op when `action.lens === next.notationLens`; otherwise commit `{ ...next, notationLens: action.lens, errorBanner: null }` with `SwitchNotationLens`) and `NotationLensLoadFailed` (atomic commit `{ ...next, notationLens: "western", errorBanner: action.message }` with `AnnounceAssertive`).
  - Reset `notationLens: "western"` in `StudioHomeResetPlan.toTransition`, and update `makeSnap()` in `directionNotesPolicy.test.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/directionNotesPolicy.test.ts && test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 498
  ```
- **`done_when`:** `typecheck` passes with `0` errors, `domainPurity.test.ts` and `directionNotesPolicy.test.ts` pass, `editorSession.ts` stays `<= 498` lines, and `SetNotationLens` works across Arrange, Rehearse, and `#s=` links.

---

### `ELUI-02` — Single-Flight Epoch-Fenced `LazyNotationLensController`

- **`deps`:** `["ELUI-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/lazyNotationLens.ts` (create — `<= 160` LOC, imports only `ScoreEngraverPort` from `../domain/ports`)
- **Implementation Requirements:**
  - Export `LazyNotationLensState`, `NotationLensLoadOutcome`, `NotationLensLoader`, `NotationLensLifecyclePort` (`3` methods), `NotationLensQueryPort` (`3` methods), and `LazyNotationLensController implements NotationLensLifecyclePort, NotationLensQueryPort`.
  - Enforce single-flight loading inside `loadAndInit()`: concurrent `activate()` calls share one `inFlight` promise, calling `loader()` and `engraver.init()` at most once.
  - Enforce partial-failure cleanup: if `engraver.init()` rejects, call `engraver.dispose()` inside a guarded `try/catch`, clear `inFlight` in `finally`, set `state = "error"` (unless disposed), and allow subsequent retries.
  - Enforce monotonic epoch fencing: `cancelPending()` increments `epoch` so an in-flight resolution caches `readyEngraver` silently (`state = "ready"`) while returning `{ status: "stale" }`, and an in-flight rejection returns `{ status: "stale" }` without surfacing a stale error banner.
  - Enforce idempotent disposal: `dispose()` marks `disposed = true`, increments `epoch`, clears `inFlight`, disposes any cached `readyEngraver` immediately, and guarantees any late-resolving in-flight engraver is disposed strictly once inside `loadAndInit()` with zero unhandled rejections.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/lazyNotationLens.ts)" -le 160 && ! grep -rnE "engraver/notasi" web/src/editor/ && bizwf ontology check --repo . --json
  ```
- **`done_when`:** `lazyNotationLens.ts` compiles cleanly (`<= 160` LOC), all exported interfaces have `<= 3` methods, zero imports reference `web/src/engraver/**`, and `bizwf ontology check` returns `"ok"`.

---

### `ELUI-03` — `EditorShell` Lens Routing, Scroll Sync, Disposal & `main.ts` DIP

- **`deps`:** `["ELUI-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/editorShell.ts` (modify — optional `loadNotasiAngkaEngraver`, `SwitchNotationLens` handler, `executeRender` active engraver + scroll preserve, `ConfirmReturnToStudioHome` cancel, `dispose()`)
  - `web/src/main.ts` (modify — pass `loadNotasiAngkaEngraver` dynamic import callback into `EditorShell`)
- **Implementation Requirements:**
  - Add `readonly loadNotasiAngkaEngraver?: NotationLensLoader;` to `EditorShellDeps` and initialize `private readonly lazyNotasiLens = new LazyNotationLensController(deps.loadNotasiAngkaEngraver);`.
  - In `runEffects`:
    - Add `case "SwitchNotationLens":`: for `"western"`, call `this.lazyNotasiLens.cancelPending()`, schedule render if `snap.score` exists, and announce `"Notation lens: Western staff."` politely; for `"notasi-angka"`, run `void this.activateNotasiAngkaLens()`.
    - In `activateNotasiAngkaLens()`: await `this.lazyNotasiLens.activate()`, ignore `"disposed"` or `"stale"`, dispatch `NotationLensLoadFailed` on `"failed"`, and on `"ready"` re-check `latest.notationLens === "notasi-angka" && latest.score !== null` before scheduling render and announcing `"Notation lens: Notasi Angka."` politely.
    - Inside `ConfirmReturnToStudioHome`, call `this.lazyNotasiLens.cancelPending()` before dispatching `ReturnToStudioHome`.
  - In `executeRender(layoutMode)`:
    - Select `activeEngraver = snap.notationLens === "notasi-angka" ? (this.lazyNotasiLens.getReady() ?? this.deps.engraver) : this.deps.engraver`.
    - Capture `.jiwa-workspace` `scrollTop` and `scrollLeft` before `this.viewport.mountPages(rendered)` and restore them right after mount while keeping `setSpotlightStaff`, `renderOverlays`, `renderBarReviews`, and `renderDirectorNotes` intact.
  - In `EditorShell.dispose()`: call `this.lazyNotasiLens.dispose()` alongside `this.deps.engraver.dispose()`.
  - In `web/src/main.ts`: pass `loadNotasiAngkaEngraver: () => import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver())` into `new EditorShell({ ... })`. Keep `web/src/engraver/index.ts`, `web/vite.config.ts`, and `web/src/editor/domain/ports.ts` completely untouched.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/__tests__/editorShell.test.ts && bizwf ontology check --repo . --json && ! grep -i "notasi" web/src/engraver/index.ts
  ```
- **`done_when`:** `typecheck` and existing `editorShell.test.ts` pass, `bizwf ontology check` passes with `0` diagnostics, and `web/src/engraver/index.ts` remains untouched.

---

### `ELUI-04` — Zero-Footprint `View & History` Menu & Command Palette Wiring

- **`deps`:** `["ELUI-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/chromeHeaderView.ts` (modify — add two lens items inside existing `View & History` section with `data-testid` hooks)
  - `web/src/editor/adapters/commandPaletteView.ts` (modify — add two non-`arrangeOnly` lens items inside existing `score-file` category plus safe `activeLens` default)
- **Implementation Requirements:**
  - In `chromeHeaderView.ts`:
    - Append `["Notation Lens: Notasi Angka", { type: "SetNotationLens", lens: "notasi-angka" }]` (`data-testid="lens-notasi-angka-menu-btn"`) and `["Notation Lens: Western Staff", { type: "SetNotationLens", lens: "western" }]` (`data-testid="lens-western-menu-btn"`) inside the existing `View & History` section of `fileMenuSections`.
    - Preserve exact `6` `.jiwa-header-control` groups, exact `4` `.jiwa-dropdown-section-label` headings, `.jiwa-dropdown-menu` `hidden = true` on boot, and `0` visible numbered-notation buttons or labels inside `.jiwa-header`.
  - In `commandPaletteView.ts`:
    - Append `{ label: "Notation Lens: Notasi Angka", shortcut: "", category: "score-file", action: { type: "SetNotationLens", lens: "notasi-angka" } }` and `{ label: "Notation Lens: Western Staff", shortcut: "", category: "score-file", action: { type: "SetNotationLens", lens: "western" } }` to `PALETTE_ITEMS` without `arrangeOnly: true`.
    - Track `private activeLens: NotationLens = "western"` defaulting cleanly before `render(snap)` and preserve exact `6` `.jiwa-palette-group-heading` categories.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts
  ```
- **`done_when`:** `typecheck` and all existing assertions in `chromeViews.test.ts` pass with exact `6` header control groups, `4` dropdown section labels, `6` palette categories, and `0` visible default lens controls in `.jiwa-header`.

---

### `ELUI-05` — Comprehensive Vitest Coverage (`chromeViews` & `editorShell`)

- **`deps`:** `["ELUI-04"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/chromeViews.test.ts` (modify — add zero-footprint header, `View & History` menu, and Command Palette lens tests)
  - `web/src/editor/__tests__/editorShell.test.ts` (modify — add cold-boot isolation, bidirectional switching, single-flight concurrency, stale cancel, rollback/retry, Spotlight `0`-render, and disposal tests)
- **Implementation Requirements:**
  - In `chromeViews.test.ts`, add tests covering `AC-5`, `AC-6`, and `AC-8`:
    - Assert exact `6` `.jiwa-header-control` groups, exact `4` `.jiwa-dropdown-section-label` headings, and `0` visible elements in `.jiwa-header` (outside hidden `.jiwa-dropdown-menu`) matching `/notasi|angka/i`.
    - Assert `[data-testid="lens-notasi-angka-menu-btn"]` and `[data-testid="lens-western-menu-btn"]` live inside `View & History`, close the dropdown, restore canvas focus, and dispatch matching `SetNotationLens` actions.
    - Assert `CommandPaletteView` preserves exact `6` `.jiwa-palette-group-heading` categories, works if `focus()` is called before `render(snap)`, keeps both lens items visible and dispatchable in Arrange, Rehearse, and read-only `#s=` mode, and dispatches `CancelFocusScope` + `SetNotationLens`.
  - In `editorShell.test.ts`, add tests covering `AC-1`, `AC-3`, `AC-4`, `AC-7`, and `AC-8`:
    - Assert `0` calls to `loadNotasiAngkaEngraver` during default Western boot, demo load, `#s=` boot, and Western renders.
    - Assert bidirectional switching (`western -> notasi-angka -> western`), idempotent no-op when re-selecting active lens, and posture-agnostic switching in Rehearse and read-only `#s=` links.
    - Assert single-flight deduplication (`loadCalls === 1`, `initCalls === 1` on concurrent switches), stale switch-back cancellation (caches silently without flipping view), Studio Home mid-load cancellation, and pending-rAF safe fallback to Western while loading.
    - Assert missing loader, loader rejection, and `init()` failure roll back to `"western"`, set `errorBanner`, preserve non-empty `[data-testid="status-assertive"]` text after `ChromeHeaderView.render()`, dispose partial instances, suppress stale errors, and allow clean retry recovery.
    - Assert Spotlight changes while in `notasi-angka` apply `data-spotlight-staff` with `getMetrics().verovioRendersOnSpotlight === 0`.
    - Assert `shell.dispose()` disposes both Western and loaded (or late-resolving mid-flight) numbered engravers strictly once with zero unhandled rejections or post-dispose renders.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npx --prefix web vitest run src/editor/adapters/__tests__/chromeViews.test.ts src/editor/__tests__/editorShell.test.ts && npm --prefix web run test
  ```
- **`done_when`:** All new and existing Vitest suites pass cleanly with `0` failures and full coverage of `AC-1` through `AC-8`.

---

### `ELUI-06` — Dual-Viewport Playwright E2E (`1440x900` & `390x844`)

- **`deps`:** `["ELUI-05"]`
- **`blast_radius`:**
  - `web/e2e/notasi-angka-lens.spec.ts` (create — dual-viewport Desktop `1440x900` and Mobile `390x844` E2E spec)
- **Implementation Requirements:**
  - Use `attachOfflineGuard(page)` from `./helpers/offlineHarness` plus a `page.on("response", ...)` collector failing on any HTTP `>= 400` response.
  - **Test 1 — Desktop (`1440x900`):**
    - Call `await page.setViewportSize({ width: 1440, height: 900 })` **before** `page.goto("/?audio=synth")`.
    - Click `[data-testid="hero-open-score-btn"]` if visible; verify `[data-testid="score-header-title"]` equals `"Ode to Joy"` and Western `g.note` count `>= 20` with positive bounding boxes.
    - Assert zero default header footprint: `.jiwa-header` bounding box height `<= 40px`, `.jiwa-header-control` count `<= 6`, and `0` visible elements inside `.jiwa-header` matching `/notasi|angka/i`.
    - Press `ControlOrMeta+k`, type `Notasi Angka`, click `"Notation Lens: Notasi Angka"`.
    - Assert `svg[data-lens="notasi-angka"]` is visible, contains `do = D`, and has `>= 20` positive-bbox `g.note` nodes.
    - Click a distinct `g.note` (e.g., bar `2` or Alto) in Arrange and assert `svg.jiwa-overlay rect.jiwa-selection-rect`, `.jiwa-micro-hud`, and `.jiwa-bar-readout` update; press Play and assert `line.jiwa-playhead` renders, then pause/stop cleanly.
    - Switch to Rehearse, click the Alto voice pill, assert `.jiwa-sheet[data-spotlight-staff="2"]`, non-spotlight staff opacity `< 0.5` vs spotlight staff opacity `1`, and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0`.
    - Switch back via Command Palette (`ControlOrMeta+k`) or `jiwa ▾` `View & History` (`[data-testid="lens-western-menu-btn"]`) to `"Notation Lens: Western Staff"`, assert `svg[data-lens="notasi-angka"]` is gone and Western `g.note >= 20` returns.
  - **Test 2 — Mobile (`390x844`):**
    - Call `await page.setViewportSize({ width: 390, height: 844 })` **before** `page.goto("/?audio=synth")`.
    - Enter demo via `[data-testid="hero-open-score-btn"]`, verify Western `g.note >= 20` and zero default header footprint (`.jiwa-header-control <= 6`, `0` visible `/notasi|angka/i` controls inside `.jiwa-header`).
    - Open `jiwa ▾` file menu and click `[data-testid="lens-notasi-angka-menu-btn"]`.
    - Assert `svg[data-lens="notasi-angka"]` is visible with `do = D`, positive-bbox `g.note >= 20`, `document.documentElement.scrollWidth <= window.innerWidth + 1`, and `svg[data-lens="notasi-angka"]` bounding box width `<= 390`.
    - Click a distinct `g.note` in Arrange and assert selection highlight and `.jiwa-micro-hud` update.
    - Switch to Rehearse, tap Alto Spotlight pill, assert `data-spotlight-staff="2"` and `window.__jiwaMetrics.verovioRendersOnSpotlight === 0`.
    - Open `jiwa ▾`, click `[data-testid="lens-western-menu-btn"]`, assert `svg[data-lens="notasi-angka"]` disappears and Western `g.note >= 20` returns.
  - Assert `0` console errors, `0` uncaught page errors, `0` HTTP `>= 400` responses, and `guard.assertZeroErrors()` in both tests.
- **`oracle`:**
  ```bash
  npx --prefix web playwright test e2e/notasi-angka-lens.spec.ts --reporter=list
  ```
- **`done_when`:** Both Desktop (`1440x900`) and Mobile (`390x844`) E2E tests pass deterministically with zero console, page, or network errors and full coverage of `AC-9`, `AC-10`, and `AC-11`.

---

### `ELUI-07` — Full Verification, Ontology Audit, Path Check & `6/6` Oracle Gate

- **`deps`:** `["ELUI-06"]`
- **`blast_radius`:**
  - Read-only verification across the repository and epic artifacts (zero edits to forbidden or protected paths)
- **Implementation Requirements:**
  - Run TypeScript typecheck, full Vitest suite, dual-viewport Playwright E2E, `bizwf ontology check`, and the frozen goal oracle `./scripts/goal-notasi-angka-oracle.sh`.
  - Audit `git diff --name-only` and `git status --porcelain` to confirm every modified or created file lies strictly within Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`), with `web/src/editor/domain/ports.ts` (`15` interfaces), `web/src/engraver/index.ts`, `web/vite.config.ts`, `pkg/core/**`, and `docs/ontology.cue` completely untouched.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && bizwf ontology check --repo . --json && ./scripts/goal-notasi-angka-oracle.sh && git status --porcelain
  ```
- **`done_when`:** All checks exit `0`, `./scripts/goal-notasi-angka-oracle.sh` reports `BIZWF_ORACLE_METRIC=100.0` and `NOTASI_ANGKA_SUMMARY: checks=6/6 threshold_ok=True`, and zero forbidden or protected paths were modified (`AC-12`).
