# Desktop-Only Sustainability Rail, OSS Funding Hygiene, and Dual-Viewport BYOK E2E

- **Goal:** `byok-studio-audio-render-and-desktop-sustainability` (`.bizwf/goals/byok-studio-audio-render-and-desktop-sustainability/charter.md`)
- **Rationale:** Closes all three remaining oracle checks (funding-and-oss-airgap, e2e-byok-studio-render-ab-audition, and e2e-desktop-only-rail-and-mobile-rehearse-airgap) to advance the goal from 50.0% (3/6) to 100.0% (6/6) by adding OSS funding hygiene (.github/FUNDING.yml and README.md), a lazy-loaded runtime-gated desktop-only (>=1280px) Arrange sustainability rail with strict zero-DOM-node airgap on mobile/Rehearse/shared links, and the dual-viewport Playwright E2E spec covering both BYOK studio audio render A/B audition and desktop-only rail airgap invariants.

## Target Paths

- `.github/FUNDING.yml`
- `README.md`
- `web/src/editor/domain/sustainabilityRailPolicy.ts`
- `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts`
- `web/src/editor/adapters/desktopSustainabilityRailView.ts`
- `web/src/editor/adapters/arrangeRightInspectorView.ts`
- `web/src/editor/adapters/lazyStudioPanels.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts`
- `web/src/styles/editor.css`
- `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`

## Verification Criteria

- .github/FUNDING.yml exists with clean open-source sponsorship configuration, README.md includes a quiet 'Support jiwa' section (compatible with GitHub Sponsors and QRIS/GoPay tip-jar platforms such as Saweria/Trakteer), and web/index.html contains zero static ad-network script tags (googlesyndication, doubleclick, pagead2).
- web/src/editor/domain/sustainabilityRailPolicy.ts is zero-DOM and <= 500 LOC (passing domainPurity.test.ts), enforcing strict eligibility (viewportWidth >= 1280, posture === 'arrange', score !== null, and not a #s= shared rehearsal link) plus fail-closed validation of any optional runtime sponsor/slot configuration with zero default network activity.
- web/src/editor/adapters/desktopSustainabilityRailView.ts is dynamically imported via lazyStudioPanels.ts (keeping initial boot JS within budget and ports.ts at exactly 15 export interfaces), mounts [data-testid="desktop-sustainability-rail"] cleanly outside .jiwa-sheet inside the Arrange right inspector on >= 1280px Arrange, physically detaches so 0 rail DOM nodes exist on mobile (390x844), < 1280px viewports, Rehearse posture, or #s= shared rehearsal links, and updates cleanly on window resize with proper dispose cleanup.
- npm --prefix web run typecheck, npm --prefix web run test (including sustainabilityRailPolicy.test.ts and desktopSustainabilityRailView.test.ts), and npm --prefix web run build all pass with zero regressions.
- web/e2e/byok-studio-render-and-desktop-rail.spec.ts passes via Playwright, verifying: (a) mocked score -> offline PCM16 WAV -> BYOK studio render -> A/B audition switching (Score Samples vs. Studio Render) and fail-closed validation with zero console/page errors; (b) 1440x900 Arrange desktop sustainability rail visible with zero overlap against .jiwa-sheet, .jiwa-header height <= 40px, and zero ad-network script tags; and (c) 0 rail DOM nodes on 1440x900 Rehearse, < 1280px viewport, #s= shared rehearsal link, and 390x844 mobile viewport with scrollWidth <= innerWidth.
- ./scripts/goal-byok-studio-and-sustainability-oracle.sh passes 6/6 checks (BIZWF_ORACLE_METRIC=100.0, threshold_ok=True) with zero edits outside Allowed Paths or inside Forbidden Paths.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document — `desktop-sustainability-rail-funding-and-e2e`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, `.bizwf/goals/byok-studio-audio-render-and-desktop-sustainability/charter.md`, Vertical Epic 2 of 2)  
> **Workflow Track:** `--type swe` (OSS funding hygiene, pure zero-DOM sustainability rail eligibility & runtime-config policy, lazy-loaded desktop-only Arrange rail view with physical DOM detachment and resize/dispose lifecycle, unit tests, and dual-viewport Playwright E2E under `.github/FUNDING.yml`, `README.md`, `web/src/**`, and `web/e2e/**`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false` | `status: in_review`

## Essential Problem & Outcome

### The Problem
Vertical Epic 1 (`byok-studio-audio-render-port-and-ui`, PRs #149 and #151) shipped the typed `StudioRenderPort` contract, pure `studioRenderPolicy.ts`, browser-local `ByokStudioRenderAdapter`, and lazy-loaded Arrange-only `StudioRenderPanelView` — advancing `./scripts/goal-byok-studio-and-sustainability-oracle.sh` to **`3/6` (`50.0%`)**. Three oracle checks remain red (`check:funding-and-oss-airgap`, `check:e2e-byok-studio-render-ab-audition`, and `check:e2e-desktop-only-rail-and-mobile-rehearse-airgap`) because three capabilities are still missing:

1. **No Open-Source Funding Hygiene (`.github/FUNDING.yml`, `README.md`):** The repository has no `.github/FUNDING.yml` sponsorship manifest and `README.md` has no quiet "Support jiwa" section compatible with GitHub Sponsors and QRIS/GoPay tip-jar platforms (such as Saweria/Trakteer).
2. **No Pure Sustainability Rail Policy or Desktop-Only Arrange Rail (`sustainabilityRailPolicy.ts`, `desktopSustainabilityRailView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `editor.css`):** There is no pure zero-DOM policy enforcing desktop-only (`viewportWidth >= 1280`), Arrange-only (`posture === "arrange"`), loaded-score (`score !== null`), non-shared-link (`!isSharedRehearsalLink`) eligibility and fail-closed runtime config validation; nor is there a lazy-loaded `[data-testid="desktop-sustainability-rail"]` view that physically detaches from the DOM (leaving `0` rail DOM nodes) on mobile (`390×844`), `< 1280px` viewports, Rehearse posture, or `#s=` shared rehearsal links and updates cleanly on `window` resize.
3. **No Dual-Viewport Playwright E2E Proof (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`):** Neither the Epic 1 BYOK Studio Audio-to-Audio Render flow (offline PCM16 `.wav` stem export -> mocked BYOK endpoint -> `Score Samples` vs. `Studio Render` A/B audition switch + fail-closed validation) nor the desktop-only rail geometry and mobile/Rehearse/`#s=` airgap invariants are verified end-to-end in Playwright.

### Target Outcome & Measurable Exit Criteria
Ship OSS funding hygiene, the pure `SustainabilityRailPolicy`, the lazy-loaded desktop-only `DesktopSustainabilityRailView` with physical DOM detachment and resize cleanup, unit tests, and the dual-viewport Playwright E2E spec — raising `./scripts/goal-byok-studio-and-sustainability-oracle.sh` from **`3/6` (`50.0%`)** to **`6/6` (`100.0%`, `threshold_ok=True`)**.

- **Measurable Exit Criteria:**
  1. **OSS Funding & Static Ad-Script Airgap (`.github/FUNDING.yml`, `README.md`, `web/index.html`):**
     - `.github/FUNDING.yml` exists with clean open-source sponsorship configuration (GitHub Sponsors + optional custom tip-jar URLs).
     - `README.md` includes a quiet, non-intrusive `## Support jiwa` section compatible with GitHub Sponsors and QRIS/GoPay tip-jar platforms (e.g., Saweria/Trakteer).
     - `web/index.html` remains untouched with `0` static ad-network `<script>` tags (`googlesyndication`, `doubleclick`, `pagead2`).
  2. **Pure Domain Policy & `<= 500 LOC` Ratchet (`web/src/editor/domain/sustainabilityRailPolicy.ts`, `sustainabilityRailPolicy.test.ts`):**
     - Zero DOM/browser/WASM/Verovio/`../adapters/` references and strictly `<= 500 LOC` (passing `domainPurity.test.ts`).
     - Enforces strict eligibility: `viewportWidth >= 1280 && posture === "arrange" && score !== null && !isSharedRehearsalLink` (treating both `#s=` hash URLs and `snap.rehearsal.readOnlyHashLock` as shared rehearsal links).
     - Validates any optional runtime sponsor/slot configuration fail-closed (HTTPS-only external links, rejecting `javascript:`/`data:`/insecure schemes and any forbidden ad-network script domains, falling back cleanly to the offline static OSS support card with zero default network activity).
  3. **Lazy Desktop-Only Rail with Physical DOM Detachment (`desktopSustainabilityRailView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `editor.css`, `desktopSustainabilityRailView.test.ts`):**
     - Dynamically imported via `import("./desktopSustainabilityRailView")` inside `lazyStudioPanels.ts` (`loadArrangeBundle()`), preserving initial boot JS budget, zero edits to `web/vite.config.ts`, `15` `export interface` blocks in `web/src/editor/domain/ports.ts`, and `editorSession.ts` untouched (`493/500 LOC`).
     - Mounts `[data-testid="desktop-sustainability-rail"]` cleanly inside `.jiwa-right-inspector` (below `.jiwa-inspector-body`, completely outside `.jiwa-sheet` with zero geometric overlap and zero impact on `.jiwa-header` height `<= 40px`) ONLY when `SustainabilityRailPolicy.isEligible(...)` is `true`.
     - Physically detaches `[data-testid="desktop-sustainability-rail"]` from the DOM (`document.querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0`) on mobile (`390×844`), `< 1280px` viewports, Rehearse posture, or `#s=` shared rehearsal links, re-evaluates immediately on `window` `resize`, and removes all listeners and DOM nodes on `dispose()`.
  4. **Dual-Viewport Playwright E2E (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`):**
     - **Desktop (`1440×900`) BYOK Studio Render & A/B Audition:** Boots via real user entry (`/?audio=synth` -> `[data-testid="hero-open-score-btn"]`), enters Arrange, opens `[data-testid="inspector-tab-studio-render"]`, verifies fail-closed validation (empty prompt / missing key -> inline `[data-testid="studio-render-error"]` with `0` outbound requests), then mocks a BYOK endpoint via `page.route(...)` verifying header-only auth (zero key in URL) and non-empty PCM16 WAV payload (`RIFF...WAVE`), returns a valid minimal PCM16 WAV (`audio/wav`), asserts `"Studio Audio Ready"`, toggles A/B audition (`Score Samples` <-> `Studio Render`), and confirms zero console/page errors.
     - **Desktop (`1440×900`) Rail Placement & Airgap Matrix:** Asserts `[data-testid="desktop-sustainability-rail"]` is visible in `1440×900` Arrange with zero bounding-box overlap against `.jiwa-sheet`, `.jiwa-header` height `<= 40px`, and `0` ad-network `<script>` tags (`googlesyndication`, `doubleclick`, `pagead2`); then verifies `0` rail DOM nodes across (i) `1440×900` Rehearse posture, (ii) `< 1280px` viewport resize (e.g., `1200×900`), (iii) `#s=` shared rehearsal link, and (iv) `390×844` mobile viewport with `document.documentElement.scrollWidth <= window.innerWidth + 1` and zero console/page errors.
  5. **Full Verification & Frozen Goal Oracle (`6/6` = `100.0%`):**
     - `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, `bizwf ontology check`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` all pass (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) with zero edits outside Allowed Paths or inside Forbidden/Protected Paths.

### Core Architectural Invariants (Non-Negotiable)
1. **Hard `0`-Node Physical Airgap:** `[data-testid="desktop-sustainability-rail"]` MUST be physically absent from the DOM (not merely `hidden` or `display: none`) on mobile (`390×844`), `< 1280px` viewports, Rehearse posture, and `#s=` shared rehearsal links.
2. **Zero Static Ad Scripts & Zero Default Network I/O:** Zero `<script>` tags for `googlesyndication`, `doubleclick`, or `pagead2` in `web/index.html` or runtime DOM; zero outbound network requests from the sustainability rail unless explicitly configured via validated runtime config.
3. **ISP Gate & Domain Purity Ratchet:** `web/src/editor/domain/ports.ts` stays at exactly `15` `export interface` blocks; `web/src/editor/domain/editorSession.ts` stays untouched (`493/500 LOC`); `sustainabilityRailPolicy.ts` stays `<= 500 LOC` with zero DOM/browser references (`domainPurity.test.ts`).
4. **Ontology & Lazy-Bundle Boundaries:** `web/src/editor/**` imports only `web_contracts` (`docs/ontology.cue`); `desktopSustainabilityRailView.ts` is dynamically imported via `lazyStudioPanels.ts` with zero edits to `web/vite.config.ts`.
5. **Hard Charter Path Guardrails:** Zero edits to `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/workflows/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `.bizwf/goals/**`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires `.github/FUNDING.yml`, `README.md` support copy, pure `sustainabilityRailPolicy.ts`, lazy `desktopSustainabilityRailView.ts`, `ArrangeRightInspectorView` + `LazyStudioPanels` + `EditorShell` wiring, CSS, Vitest unit tests, and the dual-viewport Playwright E2E spec.
- **`fe_needed: true`**: Adds a visible, non-intrusive desktop-only sustainability rail footer inside `.jiwa-right-inspector` with responsive styling in `web/src/styles/editor.css` and strict non-overlap geometry against `.jiwa-sheet` and `.jiwa-header`.
- **`state_diagram_needed: false`**: The sustainability rail's visibility is a pure stateless boolean predicate (`viewportWidth >= 1280 && posture === "arrange" && score !== null && !isSharedRehearsalLink`) mapping to physical mount/detach plus teardown on `dispose()`. There is no multi-step async workflow, retry loop, or approval gate (the BYOK Studio Render async state machine was already designed and implemented in Epic 1), so skipping a Stage 4 state diagram avoids diagram theater.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `.bizwf/goals/byok-studio-audio-render-and-desktop-sustainability/charter.md`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `web/index.html`, `README.md`, `docs/ontology.cue`, `web/src/editor/domain/{rehearsalState.ts,editorSession.ts,ports.ts}`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/{arrangeRightInspectorView.ts,lazyStudioPanels.ts,editorShell.ts,studioRenderPanelView.ts}`, `web/src/editor/adapters/__tests__/{arrangeErgonomicsViews.test.ts,lazyStudioPanels.test.ts}`, and `web/src/styles/editor.css` surfaced **six concrete technical traps** for Stage 2 to resolve before coding:

1. **Physical DOM Detachment vs. `hidden = true` (`0` Rail DOM Nodes Hard Airgap Rule):**
   - *Empirical finding:* `ArrangeRightInspectorView` (`arrangeRightInspectorView.ts:178`) toggles `this.root.hidden = !vm.visible` while keeping its child slots attached, and `StudioRenderPanelView` (`studioRenderPanelView.ts:327-331`) empties children while leaving `<section data-testid="studio-render-panel" hidden>` in the DOM.
   - *Challenge:* If `[data-testid="desktop-sustainability-rail"]` is left attached with `hidden = true`, `page.locator('[data-testid="desktop-sustainability-rail"]').count()` returns `1` instead of `0`, violating the charter's hard airgap invariant on mobile, `< 1280px`, Rehearse, and `#s=` links!
   - *Required Stage 2 Decision:* Keep the rail host inside `ArrangeRightInspectorView` as a neutral `Comment` anchor (or unlabelled footer slot) and have `DesktopSustainabilityRailView` physically append `[data-testid="desktop-sustainability-rail"]` ONLY when `SustainabilityRailPolicy.evaluate(...)` returns eligible, and call `this.railEl.remove()` whenever ineligible or disposed — guaranteeing `0` matching DOM nodes whenever ineligible.

2. **No `window` `resize` Listener Exists Today in `EditorShell` (`editorShell.ts:458-473`):**
   - *Empirical finding:* `EditorShell.init()` attaches `keydown` and `visibilitychange` listeners (`editorShell.ts:464-472`), NOT `window.addEventListener("resize", ...)`.
   - *Challenge:* When a desktop browser starts at `1440×900` Arrange (rail mounted) and resizes down to `1200×900` (or Playwright calls `page.setViewportSize({ width: 1200, height: 900 })`) without dispatching a score action, `ArrangeRightInspectorView.render()` will never re-run and the rail will stay illegally mounted!
   - *Required Stage 2 Decision:* Wire a `window` `resize` handler (either inside `EditorShell` calling `this.lazyPanels.render(this.session.snapshot())` or a lightweight `onViewportResize` subscription inside `DesktopSustainabilityRailView` / `ArrangeRightInspectorView`) with deterministic cleanup in `dispose()`, so resizing across the `1280px` threshold immediately mounts/detaches the rail with zero leaked listeners.

3. **Shared Rehearsal Link (`#s=`) Airgap Must Persist Even After Posture Unlock (`rehearsalState.ts:273,407`, `editorShell.ts:340,517`):**
   - *Empirical finding:* `BootWithHash` sets `snap.rehearsal.readOnlyHashLock = true` and opens in Rehearse posture. If a user clicks Arrange to unlock editing, `unlockFromReadOnlyHash()` flips `readOnlyHashLock` to `false`, even though the session was opened from a `#s=` shared rehearsal link (`config.initialHash` / `window.location.hash` still starts with `#s=`).
   - *Challenge:* Checking only `snap.rehearsal.readOnlyHashLock` would allow the sustainability rail to appear if someone switches a `#s=` shared rehearsal link into Arrange on desktop; checking only `window.location.hash` misses unit tests using `config.initialHash`.
   - *Required Stage 2 Decision:* Pass an injected `isSharedRehearsalLink?: () => boolean` predicate (evaluating `(this.config.initialHash ?? window.location.hash).startsWith("#s=") || snap.rehearsal.readOnlyHashLock`) into `SustainabilityRailPolicy.evaluate(...)` so `#s=` shared rehearsal links stay permanently airgapped with `0` rail DOM nodes.

4. **Non-Overlapping Layout Inside `.jiwa-right-inspector` (`editor.css:2331-2342`) & Existing Inspector Unit Tests (`arrangeErgonomicsViews.test.ts:362-420`):**
   - *Empirical finding:* `.jiwa-right-inspector` is a `flex: 0 0 var(--inspector-right-width); display: flex; flex-direction: column; overflow: hidden;` sibling outside `.jiwa-workspace` / `.jiwa-sheet`, and `arrangeErgonomicsViews.test.ts` asserts `ArrangeRightInspectorViewModel.activeTab` (`"rules" | "sound"`), `timbrePanel` reparenting into `floatingHost`, and `linterRail` behavior.
   - *Challenge:* Mounting the rail outside `.jiwa-right-inspector` risks overlapping `.jiwa-sheet` or shifting `.jiwa-header` height (`<= 40px`); mutating `ArrangeRightInspectorViewModel` or `timbrePanel` docking risks regressing `arrangeErgonomicsViews.test.ts`.
   - *Required Stage 2 Decision:* Place the rail footer anchor at the bottom of `.jiwa-right-inspector` (`flex: 0 0 auto; border-top: 1px solid var(--border-subtle)`) while `.jiwa-inspector-body` stays `flex: 1 1 auto; overflow-y: auto`. Keep `ArrangeRightInspectorViewModel` unchanged and ensure `DesktopSustainabilityRailView` is optional on `ArrangeRightInspectorDeps` (never reparented to `floatingHost`).

5. **Lazy Dynamic `import()` Without Touching `web/vite.config.ts` & Fail-Closed Runtime Config Validation:**
   - *Empirical finding:* `web/vite.config.ts` is outside Allowed Paths; `lazyStudioPanels.ts` already dynamically imports `studioRenderPanelView.ts` and `byokStudioRenderAdapter.ts` inside `loadArrangeBundle()` (`lazyStudioPanels.ts:390-416`), keeping Studio Home / Rehearse / mobile boot completely free of Arrange chunks.
   - *Challenge:* Static imports of `desktopSustainabilityRailView.ts` would bloat initial boot JS; unvalidated runtime sponsor config could allow `javascript:` links or forbidden third-party ad-network scripts (`googlesyndication`, `doubleclick`, `pagead2`) to execute during offline E2E or local runs.
   - *Required Stage 2 Decision:* Dynamically `import("./desktopSustainabilityRailView")` inside `lazyStudioPanels.ts` (`loadArrangeBundle()`), call `sustainabilityRail?.dispose()` inside `LazyStudioPanels.dispose()`, and validate any optional runtime sponsor config in `SustainabilityRailPolicy.validateConfig(...)` (strict `https:` URLs only, zero `<script>` tag injection, zero default network requests, fail-closed to a quiet offline static OSS support card).

6. **Offline Deterministic Dual-Viewport Playwright E2E (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`):**
   - *Empirical finding:* Default boot opens Studio Home (`[data-testid="hero-open-score-btn"]` -> `Ode to Joy` SATB demo). `StudioRenderPanelView` (`studioRenderPanelView.ts:279-302`) exposes `[data-testid="studio-render-endpoint"]`, `[data-testid="studio-render-key"]`, `[data-testid="studio-render-prompt"]`, `[data-testid="studio-render-btn"]`, `[data-testid="studio-render-status"]`, `[data-testid="studio-render-error"]`, `[data-testid="studio-render-track-score"]`, `[data-testid="studio-render-track-studio"]`, and `[data-testid="studio-render-play-btn"]`. Shared `#s=` links can be generated via Share Sheet (as in `ac29-rehearsal-dock-mobile-stage-share.spec.ts:153-174`) and navigated directly via `page.goto("/?audio=synth#s=...")`.
   - *Challenge:* E2E must remain 100% offline-deterministic with zero real external network traffic, verify real PCM16 WAV bytes flowing out of `jiwa`'s offline stem exporter into the mocked BYOK endpoint, verify fail-closed validation, verify zero bounding-box overlap between `[data-testid="desktop-sustainability-rail"]` and `.jiwa-sheet`, and verify `0` rail DOM nodes across all 4 airgap modes (`1440×900` Rehearse, `< 1280px` resize, `#s=` shared rehearsal link, and `390×844` mobile with `scrollWidth <= innerWidth`).
   - *Required Stage 2 Decision:* Freeze the exact Playwright test matrix in `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` using `page.route("https://mock-studio-render.test/**", ...)` returning a valid 44+ byte minimal PCM16 WAV binary (`Content-Type: audio/wav`), asserting `Authorization` header presence and zero API key in URL, asserting `RIFF`/`WAVE` header in the outbound WAV payload, testing A/B `aria-pressed` transitions + fail-closed validation, and asserting `0` console/page/HTTP `>= 400` errors across both viewports.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Funding Hygiene, Domain Purity & ISP Audit:** Verify `.github/FUNDING.yml` + `README.md` + `web/index.html` static ad-script check, plus `npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts src/contracts/__tests__/agentContracts.test.ts src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts` (`<= 500 LOC`, zero DOM, `15` `export interface` blocks in `ports.ts`).
2. **Gate 2 — Rail View, Inspector & Lazy Panels Unit Suite:** `npx --prefix web vitest run src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts src/editor/adapters/__tests__/lazyStudioPanels.test.ts` confirms physical DOM mount/detach (`0` nodes when ineligible), resize reactivity, `#s=` airgap, `dispose()` cleanup, and zero regressions.
3. **Gate 3 — Full Typecheck, Unit Suite, Build, Dual-Viewport Playwright E2E & Frozen Goal Oracle (`6/6` = `100.0%`):** `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && bizwf ontology check && ./scripts/goal-byok-studio-and-sustainability-oracle.sh` pass all **6/6** checks (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) with zero edits outside Allowed Paths or inside Forbidden/Protected Paths.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`desktop-sustainability-rail-funding-and-e2e` — Vertical Epic 2):**
- `.github/FUNDING.yml` & `README.md`: Clean GitHub Sponsors / tip-jar funding manifest and quiet `## Support jiwa` section.
- `web/src/editor/domain/sustainabilityRailPolicy.ts` & `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts`: Pure zero-DOM eligibility predicate (`viewportWidth >= 1280`, `posture === "arrange"`, `score !== null`, `!isSharedRehearsalLink`) and fail-closed runtime sponsor config validation (`<= 500 LOC`).
- `web/src/editor/adapters/desktopSustainabilityRailView.ts`, `arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts`: Lazy-loaded desktop-only Arrange sustainability rail with physical DOM attachment/detachment (`0` nodes when ineligible), `window` `resize` listener with `dispose()` cleanup, non-overlapping `.jiwa-right-inspector` footer layout, and unit tests.
- `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`: Dual-viewport Desktop (`1440×900`) + Mobile (`390×844`) Playwright E2E verifying BYOK Studio Render A/B audition + fail-closed validation, desktop rail geometry & `.jiwa-header <= 40px`, and `0`-node airgap on Rehearse, `< 1280px`, `#s=` shared rehearsal links, and mobile (`scrollWidth <= innerWidth`).

**Explicitly Out of Scope (Already Done in Epic 1 or Forbidden):**
- Modifying Epic 1's `StudioRenderPort`, `studioRenderPolicy.ts`, `byokStudioRenderAdapter.ts`, or `studioRenderPanelView.ts` unless an E2E defect proves a targeted bug fix is needed.
- Adding any static third-party ad-network `<script>` tags to `web/index.html` or injecting ad scripts at runtime.
- Modifying `web/vite.config.ts`, `web/index.html`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `pkg/core/**`, `docs/ontology.cue`, `.github/workflows/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `.bizwf/goals/**`.

### Planned Domain Fan-Out (Post-Design)
1. `oss-funding-and-rail-policy-ui` (`.github/FUNDING.yml`, `README.md`, `web/src/editor/domain/sustainabilityRailPolicy.ts`, `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts`, `web/src/editor/adapters/desktopSustainabilityRailView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts`): OSS funding hygiene, pure zero-DOM eligibility & fail-closed runtime config policy, lazy-loaded desktop-only rail with physical DOM detachment + `resize`/`dispose` lifecycle, inspector footer layout, and unit tests.
2. `dual-viewport-byok-and-rail-e2e` (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`): Full offline-deterministic Playwright E2E spec covering mocked score -> PCM16 WAV -> BYOK studio render -> A/B audition switch + fail-closed validation, `1440×900` Arrange rail placement & zero `.jiwa-sheet` overlap, `.jiwa-header <= 40px`, zero static ad scripts, and `0`-node airgap on `1440×900` Rehearse, `< 1280px` resize, `#s=` shared rehearsal link, and `390×844` mobile (`scrollWidth <= innerWidth`), plus final `6/6` oracle verification.

---

## Nominated Research Council Experts

`nominated_personas: [sustainability-airgap-and-policy-auditor, desktop-layout-and-lazy-lifecycle-architect, dual-viewport-playwright-e2e-specialist]`

1. **`sustainability-airgap-and-policy-auditor`**: Audits `.github/FUNDING.yml`, `README.md`, `web/index.html` static ad-script airgap, and `web/src/editor/domain/sustainabilityRailPolicy.ts` (`<= 500 LOC`, zero DOM, `domainPurity.test.ts`, strict `viewportWidth >= 1280 && posture === "arrange" && score !== null && !isSharedRehearsalLink` including both `#s=` hash and `readOnlyHashLock`, plus fail-closed HTTPS-only runtime sponsor config validation with zero default network activity).
2. **`desktop-layout-and-lazy-lifecycle-architect`**: Freezes `DesktopSustainabilityRailView` physical DOM mount/detach mechanics (`0` matching DOM nodes when ineligible), dynamic `import("./desktopSustainabilityRailView")` inside `lazyStudioPanels.ts` (zero edits to `web/vite.config.ts`, `ports.ts`, or `editorSession.ts`), `window` `resize` listener + `dispose()` teardown in `EditorShell`/`LazyStudioPanels`, and non-overlapping `.jiwa-right-inspector` footer flex CSS preserving `.jiwa-sheet` geometry, `.jiwa-header <= 40px`, and `arrangeErgonomicsViews.test.ts` parity.
3. **`dual-viewport-playwright-e2e-specialist`**: Freezes the offline-deterministic Playwright scenarios in `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` across Desktop (`1440×900`) and Mobile (`390×844`) — real user boot (`hero-open-score-btn`), `page.route` BYOK mock verifying `Authorization` header + PCM16 WAV `RIFF/WAVE` body, valid WAV response -> A/B audition (`Score Samples` <-> `Studio Render`) + fail-closed validation, non-overlap geometry checks against `.jiwa-sheet`, and `0` rail DOM nodes on Rehearse, `< 1280px` resize, `#s=` shared rehearsal link, and mobile (`scrollWidth <= innerWidth`) with zero console/page errors.
