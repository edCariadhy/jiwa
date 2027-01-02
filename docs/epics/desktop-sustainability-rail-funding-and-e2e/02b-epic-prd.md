# 02b. Epic PRD — `desktop-sustainability-rail-funding-and-e2e`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2)
> **Upstream Gate:** `01-destination-document.md` (`approved_by: human`, human-approved intake gate)
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`
> **Planned Bounded Domains:** `oss-funding-and-rail-policy-ui` (Wave 1) -> `dual-viewport-byok-and-rail-e2e` (Wave 2)
> **Research Council Roster:** Product Manager, Software Architect, Security Red-Team Specialist, Sustainability Airgap & Policy Auditor, Desktop Layout & Lazy Lifecycle Architect, Dual-Viewport Playwright E2E Specialist

---

## In Three Sentences

Open-source supporters lack official funding links, and desktop arrangers have no quiet support slot separated from rehearsal mode. This epic adds repository funding metadata, a pure eligibility policy with a lazy desktop-only sustainability rail inside the Arrange inspector, and a dual-viewport browser test suite covering studio audio rendering and rail airgap rules. Singers on mobile, rehearsal mode, or shared links see zero support nodes and zero ad scripts while the goal reaches full completion.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Raise oracle from `3/6` (`50.0%`) to `6/6` (`100.0%`) |
| **OSS Funding** | GitHub Sponsors manifest plus quiet README support section |
| **Rail Eligibility** | Desktop `>= 1280px`, Arrange posture, loaded score, non-shared link |
| **Hard Airgap** | Physically `0` DOM nodes on mobile, Rehearse, `< 1280px`, `#s=` links |
| **Static Script Ban** | Zero ad-network scripts in HTML or runtime DOM |
| **Dual-Viewport E2E** | Offline Playwright proof at `1440x900` desktop and `390x844` mobile |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 1 shipped the browser-local studio audio render port, pure validation policy, HTTP adapter, and lazy Arrange panel, raising the frozen goal oracle to `3/6` (`50.0%`). Three concrete gaps remain before the goal reaches `6/6` (`100.0%`):

1. **No open-source funding hygiene:** The repository has no `.github/FUNDING.yml` sponsorship manifest, and `README.md` lacks a quiet support section compatible with GitHub Sponsors and Indonesian tip-jar platforms.
2. **No pure sustainability rail policy or lazy desktop rail:** No zero-DOM policy governs desktop Arrange eligibility and fail-closed runtime sponsor configuration. No lazy rail view physically detaches from the DOM on mobile, narrow viewports, Rehearse posture, or shared rehearsal links.
3. **No live resize teardown or dual-viewport Playwright proof:** The editor shell does not re-evaluate inspector layout on window resize, and no Playwright spec verifies studio audio A/B auditioning alongside desktop rail geometry and mobile airgap invariants.

### Concrete Worked Example (Desktop Arranging vs. Shared Mobile Rehearsal)

1. **Open desktop Arrange at `1440x900`:** Arranger "Maya" boots *Ode to Joy* from Studio Home and works in Arrange posture. A quiet support footer appears at the bottom of the right inspector, fully clear of the music sheet and keeping the top header at `<= 40px`.
2. **Render and A/B audition studio audio:** Maya opens the Studio Render tab, tests fail-closed validation on empty input, then submits a valid prompt and local API key. After the studio audio returns, she switches cleanly between Score Samples and Studio Render with zero page errors.
3. **Resize below `1280px` or switch to Rehearse:** Maya narrows her window to `1200x900`, or switches into Rehearse posture at `1440x900`. The sustainability rail detaches physically so `0` rail DOM nodes remain in the document.
4. **Share a `#s=` Alto link to mobile:** Maya copies an Alto rehearsal link from the Share Sheet and sends it to choir singer "Tika" on a `390x844` phone. Tika opens the score with `0` rail DOM nodes, `0` horizontal overflow, and `0` external ad requests.
5. **Unlock shared link on desktop:** Even if a desktop user opens that `#s=` link at `1440x900` and clicks `Edit copy`, the session remains permanently airgapped with `0` rail DOM nodes.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Arranger ("Maya")** | Desktop Arrange (`1440x900`) | Unobstructed score plus studio A/B audition | Quiet inspector footer, zero sheet overlap |
| **Choir Singer ("Tika")** | Mobile (`390x844`) or Rehearse | Fast, calm sheet with zero distractions | Physically `0` rail nodes and zero ad scripts |
| **OSS Supporter ("Raka")** | Browsing GitHub repo or README | Clear, trustworthy ways to sponsor work | Clean `FUNDING.yml` and QRIS/Sponsors section |

### North-Star Measurable Exit Criteria

1. **Funding Hygiene & Static Script Airgap:** `.github/FUNDING.yml` and a quiet `## Support jiwa` section in `README.md` exist, while `web/index.html` stays untouched with `0` ad-network script tags.
2. **Pure Policy & Port/Session Locks:** `web/src/editor/domain/sustainabilityRailPolicy.ts` stays zero-DOM and `<= 500` lines, while `ports.ts` keeps exact `15` exported interfaces and `editorSession.ts` stays untouched at `493` lines.
3. **Physical `0`-Node Rail & Live Resize:** `DesktopSustainabilityRailView` loads lazily inside the Arrange bundle, physically mounts only when eligible, detaches to `0` DOM nodes otherwise, and cleans up resize listeners on disposal.
4. **Verified `6/6` (`100.0%`) Goal Oracle:** TypeScript typecheck, Vitest suites, Vite build, ontology check, Playwright dual-viewport E2E, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` all pass strictly inside Charter Allowed Paths.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `README.md`, `web/index.html`, `docs/ontology.cue`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/domain/rehearsalState.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/studioRenderPanelView.ts`, `web/src/editor/adapters/byokStudioRenderAdapter.ts`, `web/src/styles/editor.css`, `web/e2e/helpers/offlineHarness.ts`, and `web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts`. Six binding decisions lock every security, airgap, lifecycle, layout, and E2E contract before Stage 4 design.

### Decision 1: Open-Source Funding Hygiene & Zero Static Ad-Script Airgap

Auditing `.github/` and `README.md` confirmed no funding manifest or support section exists today, while `web/index.html` contains only the Vite entry module and zero third-party scripts.

- **Sponsorship manifest:** Add `.github/FUNDING.yml` configuring GitHub Sponsors (`github: edCariadhy`) alongside clean `custom:` entries suitable for Indonesian QRIS/GoPay tip-jar platforms such as Saweria or Trakteer.
- **Quiet README support section:** Add a concise `## Support jiwa` section to `README.md` mentioning GitHub Sponsors and QRIS/GoPay tip-jar support without loud badges, popups, or commercial clutter.
- **Untouched HTML airgap:** Keep `web/index.html` completely untouched with `0` references to `googlesyndication`, `doubleclick`, or `pagead2`.

### Decision 2: Pure Zero-DOM `SustainabilityRailPolicy` & Fail-Closed Security Validation

`domainPurity.test.ts` enforces zero browser globals (`window`, `document`, `HTMLElement`), zero adapter imports, and a `<= 500`-line ceiling on every file inside `web/src/editor/domain/`. Meanwhile, `rehearsalState.ts` flips `readOnlyHashLock` to `false` when a user clicks `Edit copy` on a shared `#s=` link.

- **Pure eligibility predicate:** Create `web/src/editor/domain/sustainabilityRailPolicy.ts` (target `140`–`220` lines, strictly `<= 500` lines) exporting `SUSTAINABILITY_RAIL_MIN_WIDTH_PX = 1280` and `SustainabilityRailPolicy.evaluateEligibility(input)`.
- **Four mandatory eligibility gates:** Return eligible **only** when `Number.isFinite(viewportWidth) && viewportWidth >= 1280`, `posture === "arrange"`, `hasScore === true`, and `isSharedRehearsalLink === false`. Any `NaN`, negative, or sub-`1280` width fails closed.
- **Permanent `#s=` shared-link airgap:** Treat a session as a shared rehearsal link whenever it booted from `#s=`, the current hash starts with `#s=`, or `readOnlyHashLock` is true. Unlocking via `ForkToArrange` never re-enables the rail.
- **Fail-closed runtime sponsor config:** Default to an offline static OSS support card with zero outbound requests. Any optional runtime sponsor override must pass strict validation: `https:` scheme only (rejecting `http:`, `javascript:`, `data:`, `blob:`, `vbscript:`, and embedded `user:pass@` credentials), zero forbidden ad-network hostnames (`googlesyndication`, `doubleclick`, `pagead2`, `googleadservices`, `adservice`), and bounded plain-text strings (`title <= 60`, `body <= 140`, `ctaLabel <= 32` chars). Invalid config falls back silently to the offline static support card.

### Decision 3: Physical `0`-Node DOM Detachment & Zero-`innerHTML` Hygiene

Auditing `arrangeRightInspectorView.ts` showed it hides panels via `hidden = true`, which still leaves DOM nodes countable by `querySelectorAll` and Playwright locators. Leaving a hidden rail node in the DOM would violate the charter's `0`-node airgap rule.

- **Comment anchor with physical mount and removal:** `ArrangeRightInspectorView` places a neutral comment anchor at the bottom of `.jiwa-right-inspector`. `DesktopSustainabilityRailView` inserts `<aside data-testid="desktop-sustainability-rail">` before that anchor only when eligible, and calls `remove()` whenever ineligible or disposed.
- **Zero-`innerHTML` & safe link attributes:** Construct all elements via `document.createElement` and populate text exclusively via `.textContent`. Every external support link sets `target="_blank"` and `rel="noopener noreferrer"`, with zero dynamic `<script>`, `<iframe>`, or image-beacon creation.
- **Zero default network I/O:** Rendering the static offline support card emits `0` network requests, keeping local builds and Playwright offline guards clean.

### Decision 4: Lazy Arrange Loading, Live `window` Resize & Clean `dispose()` Teardown

Auditing `editorShell.ts` confirmed `mount()` attaches `keydown` and `visibilitychange` listeners but no `window` `resize` listener. Meanwhile, `lazyStudioPanels.test.ts` locks the `7`-slot loader map, and `arrangeErgonomicsViews.test.ts` locks `ArrangeRightInspectorViewModel`.

- **Dynamic import inside `loadArrangeBundle()`:** Dynamically import `desktopSustainabilityRailView.ts` inside `LazyStudioPanels.loadArrangeBundle()` with zero edits to `web/vite.config.ts`, exact `7` loader slots preserved, `ports.ts` untouched at `15` interfaces, and `editorSession.ts` untouched at `493` lines.
- **Backward-compatible inspector wiring:** Add an optional `sustainabilityRail` dependency to `ArrangeRightInspectorView` without modifying `ArrangeRightInspectorViewModel` or `TimbrePanelView` docking, and never reparent the rail into `floatingHost`.
- **Session-sticky shared-link predicate & resize listener:** In `EditorShell.mount()`, capture `openedFromSharedLink = hash.startsWith("#s=")` and wire a `window` `resize` listener that triggers `this.lazyPanels.render(this.session.snapshot())` when not disposed. Register listener removal in `this.unsubs`, and call `sustainabilityRail?.dispose()` inside `LazyStudioPanels.dispose()`.

### Decision 5: Non-Overlapping `.jiwa-right-inspector` Footer CSS

Auditing `web/src/styles/editor.css` confirmed `.jiwa-right-inspector` is a `276px` flex column sibling outside `.jiwa-workspace` and `.jiwa-sheet`, with `.jiwa-inspector-body` set to `flex: 1 1 auto; min-height: 0; overflow-y: auto`.

- **Compact inspector footer:** Style `.jiwa-sustainability-rail` as a `flex: 0 0 auto` footer anchored below `.jiwa-inspector-body` with a subtle top divider, muted surface tokens, and compact typography.
- **Protected layout invariants:** Preserve `--inspector-right-width: 276px`, zero bounding-box overlap against `.jiwa-sheet`, and `.jiwa-header` height `<= 40px` across both desktop and mobile viewports.

### Decision 6: Offline-Deterministic Dual-Viewport Playwright E2E Matrix

Auditing `web/e2e/helpers/offlineHarness.ts` revealed a critical route-ordering invariant: `attachOfflineGuard` registers `page.route("**/*", ...)` to fail on external URLs, and Playwright evaluates routes in reverse registration order.

- **LIFO route registration for BYOK mock:** Call `bootSatbEditorOffline(page, "?audio=synth")` first, then register `page.route("https://mock-studio-render.test/**", ...)` afterward. The mock intercepts only the intended BYOK endpoint while `attachOfflineGuard` still catches any stray external or ad-network request.
- **Real user boot & BYOK A/B verification (`1440x900`):** Boot from Studio Home by clicking `hero-open-score-btn` and waiting for `.jiwa-page svg g.note`. Open `inspector-tab-studio-render`, verify fail-closed inline error on empty input with `0` outbound requests, then submit a valid endpoint, synthetic key, and prompt.
- **Wire & security assertions in mock handler:** Assert the `Authorization` header is present, the request URL contains zero API key substring, and the base64 WAV payload decodes to valid PCM16 bytes (`RIFF` at bytes `0..3`, `WAVE` at bytes `8..11`, length `>= 44`). Fulfill `200 OK` with a valid minimal PCM16 WAV (`audio/wav`), assert status reaches `Studio Audio Ready`, toggle `studio-render-track-studio` and `studio-render-track-score` checking `aria-pressed`, trigger playback cleanly, and assert zero console or page errors.
- **Geometry & 4-way `0`-node airgap verification:** Assert `desktop-sustainability-rail` has count `1`, sits cleanly disjoint from `.jiwa-sheet`, keeps `.jiwa-header` height `<= 40px`, and emits `0` ad-network script tags in `1440x900` Arrange. Then verify count drops to `0` across all four airgap modes: `1440x900` Rehearse, live viewport resize to `1200x900` (and back to `1440x900` returning to `1`), a `#s=` shared rehearsal link generated via Share Sheet (both locked and after clicking `Edit copy`), and `390x844` mobile with `scrollWidth <= innerWidth + 1` and zero console or page errors.

### State Diagram Determination (`state_diagram_needed: false`)

The sustainability rail is governed by a pure stateless boolean predicate (`viewportWidth >= 1280`, Arrange posture, loaded score, non-shared link) mapped directly to physical DOM mount or removal plus `dispose()` teardown. There is no multi-step asynchronous workflow or retry state machine in this epic, so keeping `state_diagram_needed: false` avoids unnecessary diagram theater.

---

## 3. Prioritized User Stories (`US-1` – `US-5`)

| ID | Priority | Wave | User Story |
| :--- | :---: | :---: | :--- |
| **US-1** | **P0** | Wave 1 | Add clean GitHub Sponsors and tip-jar funding metadata without ad scripts |
| **US-2** | **P0** | Wave 1 | Enforce pure desktop Arrange rail eligibility and fail-closed sponsor config |
| **US-3** | **P0** | Wave 1 | Mount a lazy desktop-only rail that physically detaches to zero DOM nodes |
| **US-4** | **P0** | Wave 2 | Verify BYOK studio audio render and A/B audition end-to-end in Playwright |
| **US-5** | **P0** | Wave 2 | Verify desktop rail geometry and 4-way zero-node airgap across viewports |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — OSS Funding Hygiene & Static Script Ban):** `.github/FUNDING.yml` exists with valid GitHub Sponsors and custom tip-jar configuration, `README.md` includes a quiet `## Support jiwa` section compatible with GitHub Sponsors and QRIS/GoPay tip-jar platforms (Saweria/Trakteer), and `web/index.html` stays untouched with `0` occurrences of `googlesyndication`, `doubleclick`, or `pagead2`.
- **AC-2 (US-2 — Pure `<= 500`-Line Eligibility Policy):** `web/src/editor/domain/sustainabilityRailPolicy.ts` passes `domainPurity.test.ts` (`<= 500` lines, zero browser or adapter references), leaves `ports.ts` at exact `15` exported interfaces and `editorSession.ts` untouched at `493` lines, and returns eligible strictly when `viewportWidth >= 1280`, `posture === "arrange"`, `hasScore === true`, and `isSharedRehearsalLink === false`.
- **AC-3 (US-2 — Fail-Closed Runtime Sponsor Config):** `SustainabilityRailPolicy` defaults to an offline static OSS support card with `0` network requests, accepts only `https:` sponsor URLs with bounded plain-text copy, and falls back fail-closed to the static card on `http:`, `javascript:`, `data:`, `blob:`, embedded URL credentials, malformed URLs, oversized strings, or forbidden ad-network domains.
- **AC-4 (US-3 — Physical `0`-Node DOM Airgap & Zero-`innerHTML`):** `web/src/editor/adapters/desktopSustainabilityRailView.ts` physically inserts `[data-testid="desktop-sustainability-rail"]` only when eligible and calls `remove()` whenever ineligible or disposed, leaving `0` matching DOM nodes on mobile, `< 1280px`, Rehearse, Studio Home, or `#s=` links. All DOM nodes are built without `innerHTML`, and external links carry `target="_blank"` and `rel="noopener noreferrer"`.
- **AC-5 (US-3 — Lazy Loading, Sticky `#s=` Airgap & Resize Teardown):** `desktopSustainabilityRailView.ts` is dynamically imported inside `LazyStudioPanels.loadArrangeBundle()` with zero `vite.config.ts` edits and exact `7` loader slots preserved. `EditorShell` passes the session-sticky `#s=` predicate, wires a `window` `resize` listener that re-renders panels across the `1280px` threshold, and removes all listeners and rail nodes on `dispose()`.
- **AC-6 (US-3 — Non-Overlapping Inspector Layout & Zero Regressions):** `.jiwa-sustainability-rail` docks cleanly as a `flex: 0 0 auto` footer inside `.jiwa-right-inspector` without overlapping `.jiwa-sheet`, altering `--inspector-right-width` (`276px`), pushing `.jiwa-header` past `40px`, or mutating `ArrangeRightInspectorViewModel`.
- **AC-7 (US-2 & US-3 — Vitest Policy & Adapter Coverage):** `sustainabilityRailPolicy.test.ts` and `desktopSustainabilityRailView.test.ts` pass alongside `domainPurity.test.ts`, `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts`, and `agentContracts.test.ts`, covering boundary widths (`1279` vs `1280`), posture toggles, sticky `#s=` links, fail-closed XSS/URL rejection, live resize mount/detach, and `dispose()` listener cleanup.
- **AC-8 (US-4 — Playwright BYOK Studio Render & A/B Audition):** `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` boots via `hero-open-score-btn` at `1440x900`, verifies fail-closed validation with `0` outbound calls, intercepts `https://mock-studio-render.test/**` verifying `Authorization` header, zero API key in URL, and valid outbound PCM16 WAV (`RIFF`/`WAVE`, `>= 44` bytes), returns a valid WAV, asserts `Studio Audio Ready`, switches A/B audition tracks cleanly, and reports `0` console or page errors.
- **AC-9 (US-5 — Playwright Desktop Rail Geometry & 4-Way `0`-Node Airgap):** The same Playwright spec verifies `1` visible rail disjoint from `.jiwa-sheet`, `.jiwa-header <= 40px`, and `0` ad-network scripts at `1440x900` Arrange, then proves `0` rail DOM nodes across `1440x900` Rehearse, live resize to `1200x900` (and recovery at `1440x900`), `#s=` shared rehearsal links (locked and unlocked via `Edit copy`), and `390x844` mobile (`scrollWidth <= innerWidth + 1`, zero console or page errors).
- **AC-10 (Goal Oracle `6/6` & Charter Path Guardrails):** `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, `bizwf ontology check`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` all pass (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`) with every modified file strictly inside Charter Allowed Paths and zero edits to Forbidden or Protected Paths.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domain Architecture

All code changes stay strictly inside `.github/FUNDING.yml`, `README.md`, `web/src/editor/**`, `web/src/styles/editor.css`, and `web/e2e/**`. Go core, engraving, playback, `web/vite.config.ts`, `web/index.html`, and `docs/ontology.cue` remain untouched.

| Wave | Bounded Domain | Owned Paths | Key Deliverables |
| :---: | :--- | :--- | :--- |
| **Wave 1** | `oss-funding-and-rail-policy-ui` | `.github/FUNDING.yml`, `README.md`, `editor/domain/sustainabilityRailPolicy.ts`, `editor/adapters/{desktopSustainabilityRailView,arrangeRightInspectorView,lazyStudioPanels,editorShell}.ts`, `styles/editor.css`, unit tests | Funding hygiene, pure policy, lazy physical-detach rail, resize teardown, CSS, Vitest suite |
| **Wave 2** | `dual-viewport-byok-and-rail-e2e` | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | Offline dual-viewport Playwright E2E and `6/6` goal oracle proof |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-byok-studio-and-sustainability-oracle.sh` | `6/6` checks (`100.0%`) | `100.0%` (`threshold_ok=True`) |
| **Airgap DOM** | Rail nodes on mobile, Rehearse, `< 1280px`, `#s=` | `0` nodes | Exact `0` DOM nodes |
| **Layout** | `.jiwa-header` height & mobile horizontal overflow | `<= 40px`, `0px` overflow | `<= 40px`, `<= 1px` overflow |
| **Domain Purity** | `sustainabilityRailPolicy.ts` / `editorSession.ts` | `~180` / `493` lines | `<= 500` lines each, zero DOM |
| **Port & Bundle** | `ports.ts` interfaces & entry JS chunk | `15` interfaces, lazy rail | Exact `15` interfaces, `<= 160 KB` raw |
| **Network Hygiene** | Unintended external requests during boot or E2E | `0` requests | Exact `0` ad or sponsor requests |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Reuse `jiwa`'s existing `ArrangeRightInspectorView`, `LazyStudioPanels`, `EditorShell`, and Playwright `offlineHarness` alongside native DOM APIs with zero new npm dependencies and zero third-party ad SDKs.
- **Config, Purity & Graceful Teardown (`12-Factor III, VI, IX`):** Optional runtime sponsor configuration is validated fail-closed with an offline static fallback; policy functions remain stateless and pure; `dispose()` deterministically detaches DOM nodes and removes window resize listeners.
- **Charter Guardrails:** Zero edits to `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `docs/ontology.cue`, `.github/workflows/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `.bizwf/goals/**`.
