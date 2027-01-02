# 02b. Epic PRD — `notasi-angka-lens-ui-and-e2e`

> **Epic:** `notasi-angka-lens-ui-and-e2e` (`jiwa` — Goal `optional-notasi-angka-lens`, Vertical Epic 2 of 2 — Final)
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:optional-notasi-angka-lens`, human-approved goal charter)
> **Classification:** `dev_needed: true` | `fe_needed: false` | `state_diagram_needed: true`
> **Planned Bounded Domains:** Single cohesive domain or two wave-ordered domains (`editor-lens-domain-and-loader` -> `editor-lens-chrome-tests-and-e2e`, finalized in Stage 4 TRD-I)
> **Research Council Roster:** Product Manager, Software Architect, Editor Architecture & Ontology Auditor, Async Lazy-Loading & Lifecycle Specialist, Dual-Viewport UI & E2E Verification Architect

---

## In Three Sentences

Choir directors now have a tested numbered-notation engraver in the codebase, yet musicians still cannot turn it on from the editor or verify it on desktop and phone screens. This final epic wires lazy lens switching into the editor session, exposes both lens choices strictly inside the command palette and View menu, and adds dual-viewport browser tests. Western-staff users keep an untouched default toolbar while singers gain instant numbered notation with click selection and voice spotlight, lifting the oracle to one hundred percent.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Raise oracle from `4/6` (`66.67%`) to `6/6` (`100.0%`) |
| **Default Footprint** | Zero visible numbered-notation controls in top header bar |
| **Activation Paths** | `Cmd+K` Command Palette and `jiwa ▾` View menu only |
| **Boundary Safety** | Dynamic import injected from `main.ts`; zero cross-domain imports |
| **Domain Ratchets** | Keep `editorSession.ts <= 500` lines and `ports.ts` at `15` interfaces |
| **Dual-Viewport E2E** | Desktop `1440x900` and Mobile `390x844` with zero horizontal overflow |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 1 (`notasi-angka-engraver-lens-and-parser`, PRs #146 and #147) delivered the standalone numbered-notation engraver, movable-do projection, responsive choral layout, companion text parser, and hit-map unit tests, advancing the goal oracle to `4/6` (`66.67%`). Three user-facing and verification gaps remain before the optional lens goal is complete:

1. **No session lens state or lazy lens controller:** The editor session tracks only layout flow (`continuous` or `paginated`), and the editor shell always renders through the Western-staff engraver. No race-safe lazy loader exists to load the numbered-notation module on demand and dispose it cleanly on teardown.
2. **No zero-footprint activation controls:** Neither the command palette nor the `jiwa ▾` View menu offers commands to switch between numbered notation and Western staff. At the same time, project rules forbid adding any visible numbered-notation button to the default top header bar.
3. **No dual-viewport browser verification:** The two remaining oracle checks require real Chromium proof on both desktop (`1440x900`) and mobile (`390x844`) viewports confirming zero default header footprint, responsive numbered-notation rendering, note clicking, zero-rerender voice spotlight, and zero runtime errors.

### Concrete Worked Example (Rehearsing *Ode to Joy* on Desktop and Phone)

1. **Boot cleanly into Western staff:** Choir director "Sari" opens the app on a `1440x900` desktop screen and clicks `Try Ode to Joy` on Studio Home. The header bar stays compact at `36px` tall with six control groups and zero visible numbered-notation buttons, while the Western four-part score renders over `60` clickable notes and runs `0` lazy lens loads.
2. **Activate numbered notation via Command Palette:** Sari presses `Cmd+K` (or `Ctrl+K` on Linux), types `Notasi Angka`, and selects `Notation Lens: Notasi Angka`. The editor lazily initializes the numbered-notation engraver once and renders `do = D` (`4/4 · ♩ = 120`) across all four voices without dropping playback state.
3. **Click notes and run Spotlight rehearsal:** In Arrange mode, Sari clicks a note in bar `2` of the numbered-notation sheet; the selection highlight, cursor HUD, and bar readout jump cleanly to that note. She switches to Rehearse mode and taps Alto Spotlight; non-focused voices dim instantly via CSS with `0` extra engraver renders while transport playback tracks the numbered staves.
4. **Return cleanly to Western staff:** Sari opens the menu or palette and selects `Notation Lens: Western Staff`. The numbered-notation canvas disappears immediately and Western staff notation returns with zero console, page, or network errors.
5. **Rehearse on a phone without overflow:** Singer "Raka" opens the same score on a `390x844` mobile viewport where the palette button is hidden. He taps `jiwa ▾`, chooses `Notation Lens: Notasi Angka` under `View & History`, sees two-bar responsive systems fitting inside `390px` with zero horizontal scroll, clicks a note, tests Alto Spotlight, and switches back cleanly.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Sari")** | Rehearsing SATB scores on desktop | Switch to numbered notation without cluttering Western mode | Palette activation, click hit-testing, instant Spotlight |
| **Choir Singer ("Raka")** | Practicing on a `390x844` phone | Open numbered notation via touch menu with no clipping | `jiwa ▾` View menu entry and zero-overflow wrapping |
| **Western Musician ("Adi")** | Composing in standard staff view | Zero toolbar clutter and zero cold-boot overhead | Unchanged header bar and zero default lens loads |

### North-Star Measurable Exit Criteria

1. **Zero Default Header Footprint:** Default Western boot shows `0` visible numbered-notation controls in `.jiwa-header`, preserving height `<= 40px`, exact `6` header control groups, exact `4` dropdown section labels, and exact `6` palette categories.
2. **Ontology-Safe Lazy Activation:** Switching lenses uses a dependency-injected loader from `web/src/main.ts` with single-flight deduplication, monotonic epoch fencing, failure rollback to Western staff, and clean disposal.
3. **Domain Purity & Structural Locks:** Every file in `web/src/editor/domain/*.ts` stays `<= 500` lines with zero browser imports, `ports.ts` stays untouched at `15` interfaces, and `bizwf ontology check` passes.
4. **Unit & Dual-Viewport Oracle Completion (`6/6`):** Vitest suites, `web/e2e/notasi-angka-lens.spec.ts` on Desktop (`1440x900`) and Mobile (`390x844`), and `./scripts/goal-notasi-angka-oracle.sh` all pass (`100.0%`).

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `docs/ontology.cue`, `web/vite.config.ts`, `web/src/main.ts`, `web/src/editor/domain/**`, `web/src/editor/adapters/**`, `web/src/engraver/notasiAngkaEngraver.ts`, `web/src/styles/editor.css`, and the existing Vitest and Playwright suites. Seven binding decisions resolve every architectural, lifecycle, and testing trap before Stage 4 design.

### Decision 1: Ontology-Safe DIP Injection, `ports.ts` Lock & Charter-Safe Chunking

Auditing `docs/ontology.cue` and the test suite surfaced three hard structural guardrails that constrain how lazy loading is wired.

- **Strict import boundary:** `web_editor` (`web/src/editor/**`) may import only `web_contracts`. Never import `web/src/engraver/**` anywhere inside `web/src/editor/**`.
- **Reuse existing `ScoreEngraverPort`:** Three Vitest suites and four goal oracles enforce exact `15` exported interfaces in `web/src/editor/domain/ports.ts`. Do not modify `ports.ts`; reuse existing `ScoreEngraverPort` and add an optional `loadNotasiAngkaEngraver` callback on `EditorShellDeps` (matching `loadStemExporter`).
- **Composition root dynamic import:** Wire the dynamic `import("./engraver/notasiAngkaEngraver")` closure solely inside `web/src/main.ts`, leaving `web/src/engraver/index.ts` untouched with zero static exports of the optional lens.
- **Charter guardrail on `web/vite.config.ts`:** The current manual chunk classifier in `web/vite.config.ts` maps `/src/engraver/` to the `engraver` chunk, while the goal charter restricts Allowed Paths strictly to `web/src/**`, `web/e2e/**`, and `docs/epics/**`. Do **not** edit `web/vite.config.ts` in this epic; keep dynamic `import()` in `main.ts` so default boot never invokes the loader or instantiates the lens, and `index-*.js` entry size stays unchanged.

### Decision 2: Pure Domain Lens State Under the `500`-Line Ratchet

`web/src/editor/domain/editorSession.ts` is currently `491` lines, leaving only `9` lines under the `500`-line ceiling enforced by `domainPurity.test.ts`.

- **Minimal domain types:** Add `NotationLens` (`"western" | "notasi-angka"`), `notationLens` on `EditorSnapshot`, `SetNotationLens` and `NotationLensLoadFailed` actions in `actions.ts`, and `SwitchNotationLens` in `effects.ts`.
- **Posture-agnostic handling:** Handle `SetNotationLens` and `NotationLensLoadFailed` inside `applyAction` before `handleArrangeAction` so lens switching works in Arrange, Rehearse, and read-only `#s=` links. Return a strict no-op when the requested lens matches the current lens.
- **Strict line budget (`<= 496` lines):** Keep net additions in `editorSession.ts` to `3`–`5` lines total. Reset `notationLens` back to `"western"` in `studioHomePolicy.ts` on Studio Home return so freshly opened scores always start in Western staff.
- **Update manual snapshot fixtures:** Update `makeSnap()` in `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` with `notationLens: "western"` so TypeScript typecheck stays green.

### Decision 3: Single-Flight, Epoch-Fenced `LazyNotationLensController` & Rollback Trap

`NotasiAngkaEngraver` enforces an explicit `Uninitialized -> Ready -> Rendering -> Disposed` lifecycle, and `ChromeHeaderView.render()` clears `[data-testid="status-assertive"]` whenever both `overflowActive` and `errorBanner` are falsy.

- **Single-flight deduplication:** Encapsulate loading inside `web/src/editor/adapters/lazyNotationLens.ts` with states `idle | loading | ready | error | disposed`. Repeated activation requests while a load is in flight share one promise and call the loader and `init()` at most once.
- **Monotonic epoch fence:** Increment a request epoch on every lens switch, Studio Home reset, or disposal. If a user switches back to Western staff before loading finishes, cache the ready instance silently without rendering or flipping state, and suppress stale load errors.
- **Atomic failure rollback (avoiding assertive-live wipe):** If the loader is absent, rejects, or `init()` fails, dispose any partially created instance, clear the in-flight promise so retry works later, and dispatch `NotationLensLoadFailed` (which reverts `notationLens` to `"western"`, sets `errorBanner`, and emits `AnnounceAssertive` so the banner and live region survive `ChromeHeaderView.render()`).
- **Safe disposal and pending rAF guard:** `EditorShell.dispose()` disposes both the Western engraver and `LazyNotationLensController` (including late-resolving in-flight instances). Inside `executeRender()`, fall back cleanly to the Western engraver if a queued animation frame fires before the lazy engraver finishes `init()`.

### Decision 4: Zero-Footprint Chrome Menu & Command Palette Wiring

Existing unit tests in `chromeViews.test.ts` assert exact counts across the header bar, dropdown sections, and palette headings, and CSS hides `.jiwa-palette-btn` on mobile and in Rehearse mode.

- **Header dropdown placement (`chromeHeaderView.ts`):** Add `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` buttons directly inside the existing `View & History` section of `jiwa ▾`. Keep exact `6` `.jiwa-header-control` groups, exact `4` `.jiwa-dropdown-section-label` headings, height `<= 40px`, and `0` visible numbered-notation text in `.jiwa-header`.
- **Command Palette placement (`commandPaletteView.ts`):** Add both lens items inside the existing `Score & File` (`score-file`) category without `arrangeOnly: true` so users in Arrange, Rehearse, and read-only `#s=` links can trigger them via `Cmd+K` or `Ctrl+K`. Keep exact `6` `.jiwa-palette-group-heading` categories and default any active-lens field safely to `"western"` in the constructor.
- **Stable test hooks:** Give the two View menu buttons deterministic `data-testid` attributes (`lens-notasi-angka-menu-btn` and `lens-western-menu-btn`) alongside their exact visible labels (`Notation Lens: Notasi Angka` and `Notation Lens: Western Staff`).

### Decision 5: Seamless Playback, Overlays & Zero-Rerender Spotlight Parity

`NotasiAngkaEngraver` already emits `g.staff[data-n]` and sibling `[data-staff]` groups (`labelAbbr`, `slur`, `dynam`, `hairpin`, `dir`) matching the CSS Spotlight selectors in `web/src/styles/editor.css`.

- **Zero-rerender Spotlight guarantee:** Switching Spotlight voices emits only CSS attribute and mix updates, never `CoalescedRenderScore`. Calling `SetNotationLens` with the already-active lens is a no-op, ensuring `window.__jiwaMetrics.verovioRendersOnSpotlight === 0` in both lenses.
- **Live playback & overlay continuity:** Switching lenses through `executeRender()` swaps `this.rendered` without stopping transport playback, re-applies `setSpotlightStaff()`, projects cursor, selection, playhead, bar reviews, and director notes onto the new hit-map immediately, and preserves `.jiwa-workspace` scroll position.

### Decision 6: Dual-Viewport E2E Test Matrix & Empirical Browser Traps

Auditing `editorShell.ts`, `sheetViewport.ts`, `editor.css`, and existing Playwright specs uncovered four browser traps that `web/e2e/notasi-angka-lens.spec.ts` must handle explicitly:

1. **Boot viewport before navigation:** `main.ts` reads `window.innerWidth` once at boot without a resize listener. Run Desktop (`1440x900`) and Mobile (`390x844`) as separate tests setting viewport size **before** `page.goto("/?audio=synth")`.
2. **Real Studio Home entry & live demo name:** Boot via `[data-testid="hero-open-score-btn"]` (`Try Ode to Joy`), asserting `[data-testid="score-header-title"]` equals `Ode to Joy` and Western `g.note` count `>= 20` with positive bounding boxes. In numbered notation, assert `svg[data-lens="notasi-angka"]` renders `do = D` and positive-bbox `g.note` nodes.
3. **Arrange vs. Rehearse click & playhead observables:** In Arrange mode, clicking a distinct `g.note` (such as a note in bar `2` or Alto) updates `svg.jiwa-overlay rect.jiwa-selection-rect`, `.jiwa-micro-hud`, and (on desktop) `.jiwa-bar-readout`, and pressing Play renders `line.jiwa-playhead`. In Rehearse mode, pointer note clicks are read-only by design; verify Rehearse by tapping the Alto voice pill, asserting `data-spotlight-staff="2"`, dimmed opacity (`~0.28` vs `1`), `verovioRendersOnSpotlight === 0`, and live playhead playback.
4. **True mobile width & cross-platform shortcuts:** Because `.jiwa-workspace` uses `overflow: auto`, assert **both** `documentElement.scrollWidth <= innerWidth + 1` **and** `svg[data-lens="notasi-angka"]` bounding box width `<= 390` on mobile. On Desktop, trigger Command Palette via `ControlOrMeta+k` (safe on Linux Chromium); on Mobile, activate via `jiwa ▾` `View & History`.

### Decision 7: Recommended Bounded Domain Execution Strategy

Because Chrome menu/palette actions and Playwright E2E depend directly on the domain lens actions and `LazyNotationLensController`, Stage 4 TRD-I should either execute this epic as **one cohesive bounded domain** in two ordered internal phases (matching Epic 5 of the soundbanks goal to land one atomic, CI-green `6/6` oracle PR) or as **two sequential waves** (`editor-lens-domain-and-loader` then `editor-lens-chrome-tests-and-e2e`).

---

## 3. Business & User Lifecycle (State Model)

Two user-facing lifecycles govern this epic's behavior: **Notation Lens Activation & Fallback Lifecycle** and **Dual-Viewport Rehearsal & Spotlight Lifecycle**. Internal DOM adapters, module loaders, and Playwright hooks belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Zero-Footprint Default Boot:** Every score starts in `Western Staff (Default)` with zero visible numbered-notation controls in the header bar and zero lazy lens loads until the musician explicitly activates the lens.
2. **Race-Safe Lazy Activation & Graceful Fallback:** Concurrent activation clicks share a single load, switching back to Western mid-load cancels activation silently, and load failures fall back cleanly to Western staff with a visible announcement and full retry support.
3. **Full Rehearsal & Spotlight Parity Across Viewports:** While `Notasi Angka Active`, desktop (`Cmd+K` or `jiwa ▾`) and mobile (`jiwa ▾`, zero horizontal overflow) musicians get identical note selection, playback tracking, and zero-rerender Voice Spotlight dimming, plus clean resource teardown on Studio Home return or session close.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Phase | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Phase 1 | Track optional notation lens state cleanly in the pure editor session |
| **US-2** | **P0** | Phase 1 | Lazily load, fence, fall back, and dispose the numbered-notation lens |
| **US-3** | **P0** | Phase 2 | Activate either lens from Command Palette and `jiwa ▾` View menu |
| **US-4** | **P0** | Phase 2 | Keep zero default header footprint for Western-staff users |
| **US-5** | **P0** | Phase 2 | Verify footprint, lazy races, Spotlight, and disposal with Vitest |
| **US-6** | **P0** | Phase 2 | Prove desktop and mobile lens rehearsal parity via Playwright E2E |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Pure Domain Lens State & `500`-Line Ratchet):** `web/src/editor/domain/actions.ts`, `effects.ts`, and `editorSession.ts` add `NotationLens` (`"western" | "notasi-angka"`), `notationLens` defaulting to `"western"`, posture-agnostic `SetNotationLens` (strict no-op when unchanged) and `NotationLensLoadFailed` rollback, and `SwitchNotationLens` effect while keeping every `web/src/editor/domain/*.ts` file `<= 500` lines, passing `domainPurity.test.ts`, updating `directionNotesPolicy.test.ts`, and resetting `notationLens` to `"western"` on Studio Home return.
- **AC-2 (US-2 — Ontology-Safe DIP Loader & `ports.ts` Lock):** `web/src/editor/adapters/editorShell.ts` accepts optional `loadNotasiAngkaEngraver` typed via existing `ScoreEngraverPort`; `web/src/main.ts` supplies `() => import("./engraver/notasiAngkaEngraver").then((m) => m.createNotasiAngkaEngraver())`; `web/src/editor/**` contains zero imports from `web/src/engraver/**`; `web/src/engraver/index.ts` and `web/src/editor/domain/ports.ts` (`15` interfaces) remain untouched; `bizwf ontology check` passes.
- **AC-3 (US-2 — Single-Flight, Epoch Fencing & Error Rollback):** `web/src/editor/adapters/lazyNotationLens.ts` deduplicates concurrent loads (`1` loader call and `1` `init()` call), cancels stale activation via monotonic epoch when switching back to Western mid-load or returning to Studio Home, disposes any partially initialized engraver on failure, clears failed state so retry succeeds, and rolls back to `"western"` with `errorBanner` plus persistent `[data-testid="status-assertive"]` announcement.
- **AC-4 (US-2 — Zero Cold-Boot Invocation & Clean Disposal):** Default Western boot, background warmup, and Western renders invoke `loadNotasiAngkaEngraver` exactly `0` times; `EditorShell.dispose()` disposes both the Western engraver and any loaded or late-resolving `NotasiAngkaEngraver` with zero unhandled rejections or post-dispose DOM mutations.
- **AC-5 (US-3 & US-4 — Zero-Footprint `jiwa ▾` View Menu):** `web/src/editor/adapters/chromeHeaderView.ts` adds `Notation Lens: Notasi Angka` (`lens-notasi-angka-menu-btn`) and `Notation Lens: Western Staff` (`lens-western-menu-btn`) exclusively inside the existing `View & History` section, preserving exact `6` `.jiwa-header-control` groups, exact `4` `.jiwa-dropdown-section-label` headings, header height `<= 40px`, and `0` visible numbered-notation buttons or text in `.jiwa-header` by default.
- **AC-6 (US-3 & US-4 — Zero-Footprint Command Palette):** `web/src/editor/adapters/commandPaletteView.ts` adds `Notation Lens: Notasi Angka` and `Notation Lens: Western Staff` inside the existing `Score & File` category without `arrangeOnly: true` (accessible in Arrange, Rehearse, and read-only `#s=` links), preserving exact `6` `.jiwa-palette-group-heading` categories and safe default `"western"` state before `render(snap)`.
- **AC-7 (US-2 & US-5 — Spotlight Parity & Active-Engraver Continuity):** Rendering in `notasi-angka` preserves selection overlays, playhead tracking during live playback, and Spotlight dimming (`data-spotlight-staff`) with `window.__jiwaMetrics.verovioRendersOnSpotlight === 0` across repeated Spotlight changes.
- **AC-8 (US-5 — Comprehensive Unit Test Coverage):** `web/src/editor/adapters/__tests__/chromeViews.test.ts` and `web/src/editor/__tests__/editorShell.test.ts` verify zero default header footprint, exact section/group/palette counts, menu and palette lens dispatch, `0` lazy-loader calls on default boot, bidirectional lens switching, concurrent single-flight deduplication, stale switch-back cancellation, load-failure rollback and retry, Spotlight `0`-render parity, and `dispose()` teardown (including mid-flight disposal).
- **AC-9 (US-6 — Desktop `1440x900` Playwright E2E):** `web/e2e/notasi-angka-lens.spec.ts` boots `/?audio=synth` at `1440x900`, enters the demo via `[data-testid="hero-open-score-btn"]`, asserts Western `g.note >= 20` and zero default header footprint (`height <= 40px`, `.jiwa-header-control <= 6`, `0` visible `/notasi|angka/i` controls), activates `Notation Lens: Notasi Angka` via `ControlOrMeta+k` Command Palette, asserts `svg[data-lens="notasi-angka"]` with `do = D` and positive-bbox `g.note` elements, clicks a distinct note in Arrange (verifying selection highlight, cursor HUD, and bar readout move) and starts playback (verifying playhead), switches to Rehearse + Alto Spotlight (`data-spotlight-staff="2"`, dimmed opacity, `verovioRendersOnSpotlight === 0`), and switches back cleanly to Western staff.
- **AC-10 (US-6 — Mobile `390x844` Playwright E2E & Zero Overflow):** `web/e2e/notasi-angka-lens.spec.ts` runs a dedicated `390x844` test (viewport set before `page.goto`), verifies zero default header footprint, activates `Notation Lens: Notasi Angka` via the `jiwa ▾` `View & History` menu (since `.jiwa-palette-btn` is hidden on mobile), verifies `svg[data-lens="notasi-angka"]` width `<= 390` plus `documentElement.scrollWidth <= innerWidth + 1`, clicks a note in Arrange to move selection, activates Rehearse + Alto Spotlight with `verovioRendersOnSpotlight === 0`, and switches back cleanly to Western staff.
- **AC-11 (US-6 — Zero Runtime Errors & Offline Hygiene):** Both Desktop and Mobile Playwright E2E tests enforce `attachOfflineGuard(page)` plus an HTTP `>= 400` response collector, passing with `0` console errors, `0` uncaught page errors, and `0` failed network responses.
- **AC-12 (US-6 — Full Verification & `6/6` Frozen Oracle):** `npm --prefix web run typecheck`, `npm --prefix web run test`, `bizwf ontology check`, and `./scripts/goal-notasi-angka-oracle.sh` all exit `0` with `6/6` checks passing (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`), and every changed file stays strictly within Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`), leaving `web/vite.config.ts`, `pkg/core/**`, `docs/ontology.cue`, and all forbidden/protected paths completely untouched.

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain Architecture

All code changes stay strictly inside `web/src/editor/**`, `web/src/main.ts`, and `web/e2e/notasi-angka-lens.spec.ts`, leaving Go core (`pkg/core/**`), Western engraving (`web/src/engraver/**`), and build config (`web/vite.config.ts`) untouched.

| Phase / Slice | Owned Paths | Key Deliverables |
| :---: | :--- | :--- |
| **Phase 1** | `editor/domain/{actions,effects,editorSession,studioHomePolicy}.ts`, `domain/__tests__/directionNotesPolicy.test.ts`, `editor/adapters/{lazyNotationLens,editorShell}.ts`, `main.ts` | Pure `NotationLens` state, single-flight epoch-guarded controller, DIP loader wiring, disposal |
| **Phase 2** | `editor/adapters/{chromeHeaderView,commandPaletteView}.ts`, `adapters/__tests__/chromeViews.test.ts`, `editor/__tests__/editorShell.test.ts`, `web/e2e/notasi-angka-lens.spec.ts` | Zero-footprint menu/palette entries, Vitest suite, dual-viewport Playwright E2E, `6/6` oracle |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-notasi-angka-oracle.sh` | `6/6` checks (`100.0%`) | Exit `0`, `threshold_ok=True` |
| **Default Footprint** | Visible lens UI in `.jiwa-header` | `0` elements, `36px` tall | `0` elements, `<= 40px`, `<= 6` groups |
| **Domain Purity** | `editorSession.ts` line count | `493`–`496` lines | `<= 500` lines (`domainPurity.test.ts`) |
| **Port Stability** | `ports.ts` exported interfaces | `15` (untouched) | Exact `15` exported interfaces |
| **Spotlight Cost** | `verovioRendersOnSpotlight` | `0` renders | Strictly `0` in both lenses |
| **Mobile Fit** | Width at `390x844` viewport | `<= 390px`, `0px` overflow | `scrollWidth <= innerWidth + 1` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Reuse `jiwa`'s existing `EngraverPort`, `ChromeHeaderView` dropdown, `CommandPaletteView` registry, and `LazyAgentBridgeAdapter` virtual-proxy pattern with zero third-party UI or state-machine dependencies.
- **Strict Stateless Purity & Disposal (`12-Factor VI & IX`):** Domain lens transitions remain pure, deterministic functions with zero DOM or browser globals, while `LazyNotationLensController` guarantees graceful cancellation and deterministic disposal on shutdown so in-flight loads never leak resources.
- **Charter & Option B Path Guardrails:** Zero edits to `pkg/core/**`, `web/src/engraver/**` (unless an unexpected E2E defect requires a minimal fix inside allowed `web/src/**`), `web/vite.config.ts`, `scripts/goal-notasi-angka-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
