# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`desktop-sustainability-rail-funding-and-e2e`)

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2 — Final)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: human`), `02b-epic-prd.md` (`approved_by: human`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [oss-funding-and-rail-policy-ui, dual-viewport-byok-and-rail-e2e]`  
> **Execution Waves:** `domain_waves: [oss-funding-and-rail-policy-ui:1, dual-viewport-byok-and-rail-e2e:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Charter Path Guardrails (see Section 8).

---

## In Three Sentences

Open-source supporters lack official funding links, and desktop arrangers have no quiet support slot separated from rehearsal mode. This architecture splits delivery into two waves: Wave 1 adds sponsorship metadata, a pure eligibility policy, and a lazy desktop inspector footer that detaches on resize, while Wave 2 adds offline dual-viewport browser tests for studio audio rendering and rail airgap rules. Singers on phones, rehearsal screens, or shared links keep zero support elements and zero ad scripts as the goal reaches one hundred percent.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | Two ordered waves: funding and rail UI (Wave 1), dual-viewport E2E (Wave 2) |
| **Ontology Delta** | Zero edits to `docs/ontology.cue` (`250` checked files, `0` diagnostics) |
| **Structural Locks** | `ports.ts` untouched (`15` interfaces); `editorSession.ts` untouched (`493` LOC) |
| **Physical Airgap** | Comment anchor with physical DOM removal (`0` nodes when ineligible) |
| **Live Lifecycle** | Sticky `#s=` session flag plus `window` resize listener cleaned up on disposal |
| **Goal Oracle Exit** | Lift frozen goal oracle from `3/6` (`50.0%`) to `6/6` (`100.0%`) |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir arranger Maya (`1440x900`), singer Tika (`390x844`), and supporter Raka across funding discovery, desktop studio rendering, and strict four-way airgap verification:

1. **Discover open-source funding cleanly:** Raka browses the repository on GitHub and finds `.github/FUNDING.yml` plus a quiet `## Support jiwa` section in `README.md` covering GitHub Sponsors and QRIS/GoPay tip-jar platforms, while `web/index.html` stays completely free of ad-network scripts.
2. **Arrange on desktop and audition BYOK audio:** Maya boots *Ode to Joy* from Studio Home at `1440x900` and enters Arrange posture. A quiet support footer mounts inside the bottom of `.jiwa-right-inspector` disjoint from `.jiwa-sheet` with `.jiwa-header` at `<= 40px`; she opens the Studio Render tab, validates empty-input fail-closed behavior, renders via a mocked endpoint, and toggles between Score Samples and Studio Render cleanly.
3. **Resize below `1280px` or switch to Rehearse:** Maya narrows the window to `1200x900` or switches into Rehearse at `1440x900`. A live `window` resize listener re-evaluates the pure policy and calls `remove()` so `0` rail DOM nodes exist; widening back to `1440x900` in Arrange remounts the single footer cleanly.
4. **Open a shared `#s=` link on mobile:** Maya copies an Alto rehearsal link from the Share Sheet and sends it to Tika on a `390x844` phone. Tika rehearses with `0` rail DOM nodes, horizontal overflow `<= 1px`, and `0` external ad requests.
5. **Unlock a shared `#s=` link on desktop:** Even if Maya opens that `#s=` URL at `1440x900` and clicks `Edit copy` (which clears the URL hash and read-only lock), the session-sticky shared-link flag keeps `0` rail DOM nodes permanently.

### Non-Negotiable Architectural Invariants

- **Physical `0`-node DOM airgap:** Never hide the rail with `hidden = true` or `display: none`. Physically insert before a comment anchor when eligible and call `remove()` whenever ineligible or disposed so `querySelectorAll` returns exact `0` nodes.
- **Sticky `#s=` shared-link protection:** Because `ForkToArrange` clears `window.location.hash` and resets `readOnlyHashLock`, `EditorShell` must record `openedFromSharedLink` at `mount()` so unlocked shared links never re-enable the rail.
- **Zero static ad scripts and zero idle network:** Keep `web/index.html` untouched with zero ad-network scripts, construct all rail DOM without `innerHTML`, and render the offline static support card with `0` outbound fetches.
- **Strict ontology and structural locks:** Keep `web/src/editor/**` importing strictly from `web/src/contracts`, leave `ports.ts` at exact `15` exported interfaces, leave `editorSession.ts` untouched (`493/500` LOC), and keep `lazyStudioPanels.ts` at exact `7` loader slots and `<= 500` LOC.
- **Charter path guardrails:** Limit all edits to `.github/FUNDING.yml`, `README.md`, `web/src/**`, `web/e2e/**`, and `docs/epics/**`. Never modify `pkg/core/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/workflows/**`, or frozen oracle scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2, `jiwa` adds repository funding metadata, a runtime-gated desktop sustainability rail inside the existing Arrange inspector, and an offline dual-viewport Playwright suite proving both Epic 1 studio rendering and Epic 2 airgap rules.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Role | Interaction Boundary |
| :--- | :--- | :--- |
| **Maya (Choir Arranger)** | Desktop User | Arranges at `1440x900`, audits BYOK A/B, resizes across `1280px` |
| **Tika (Choir Singer)** | Mobile / `#s=` User | Opens `390x844`, Rehearse, or `#s=` links with `0` rail DOM nodes |
| **Raka (OSS Supporter)** | GitHub Visitor | Sponsors via `.github/FUNDING.yml` and quiet `README.md` copy |
| **jiwa Web Studio** | Owned System | Hosts Wave 1 policy/lazy rail, shipped BYOK panel, and Wave 2 E2E |
| **Sponsor Platforms** | External Links | HTTPS-only GitHub Sponsors, Saweria, or Trakteer opened on user click |
| **Frozen Foundations** | Upstream Runtime | Pure Go core, Verovio, playback, `ports.ts`, `vite.config.ts`, HTML |
| **Verification Suite** | Quality Oracle | Vitest, offline Playwright (`1440x900` and `390x844`), and `6/6` oracle |

---

## 3. C4 Level 2 — Containers, Bounded Domains & Execution Waves

This epic executes across **two disjoint bounded domains in two ordered waves** (`domains: [oss-funding-and-rail-policy-ui, dual-viewport-byok-and-rail-e2e]`, `domain_waves: [oss-funding-and-rail-policy-ui:1, dual-viewport-byok-and-rail-e2e:2]`). Wave 1 merges funding metadata, pure eligibility/config policy, lazy rail UI, resize teardown, and Vitest suites onto `main` before Wave 2 dispatches the dual-viewport Playwright E2E spec.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Why Two Ordered Waves & Zero Layer-2 State Diagram

- **Clean runtime dependency:** Wave 2's Playwright spec asserts `[data-testid="desktop-sustainability-rail"]` placement, live resize detachment, and sticky `#s=` airgap delivered by Wave 1. Merging Wave 1 first prevents flaky speculative E2E tests and guarantees zero overlapping write paths.
- **Zero state-machine theater (`state_diagram_needed: false`):** Rail visibility is a pure stateless boolean predicate (`viewportWidth >= 1280`, Arrange posture, loaded score, non-shared link) mapped directly to physical mount or removal plus `dispose()` teardown. There is no cross-domain asynchronous state machine in Epic 2, so omitting `04a-state-handoff.excalidraw` avoids redundant diagrams.

### Bounded Domain Ownership Matrix

| Wave | Bounded Domain | Exclusive Write Paths | Core Deliverable |
| :---: | :--- | :--- | :--- |
| **Wave 1** | `oss-funding-and-rail-policy-ui` | `.github/FUNDING.yml`, `README.md`, `domain/sustainabilityRailPolicy.ts`, `adapters/{desktopSustainabilityRailView,arrangeRightInspectorView,lazyStudioPanels,editorShell}.ts`, `styles/editor.css`, unit tests | Funding hygiene, pure policy, lazy `0`-node rail, sticky `#s=`, resize teardown, Vitest suite |
| **Wave 2** | `dual-viewport-byok-and-rail-e2e` | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | Offline `1440x900` and `390x844` Playwright E2E closing oracle to `6/6` |

**Read-Only References:** `web/index.html`, `web/vite.config.ts`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/domain/rehearsalState.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/studioRenderPanelView.ts`, `web/src/editor/adapters/byokStudioRenderAdapter.ts`, `web/src/editor/adapters/shareSheetView.ts`, `web/e2e/helpers/offlineHarness.ts`.

**Must Never Touch:** `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/workflows/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, `go.sum`.

---

## 4. Ontology Delta (`docs/ontology.cue`) & Craft Alignment

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes `bizwf ontology check --json` cleanly (`250` checked files, `0` diagnostics). Epic 2 introduces zero new ontology domains and zero cross-domain import edges.

| Ontology Domain | Declared `allowed_imports` | Epic 2 Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds zero-DOM policy and lazy rail adapter with zero playback or engraver imports |
| **`web_contracts`** | `[]` | Untouched — Epic 1 contracts remain frozen |
| **`web_playback`, `web_engraver`** | `["web_contracts"]` | Untouched — exercised read-only through existing ports in E2E |
| **`pkg/core/*`** | Pure Go stdlib | Untouched — verified unchanged by goal oracle check 1 |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`, `COMPLEXITY_OVERLOAD`):** Keep `sustainabilityRailPolicy.ts` strictly zero-DOM at `140`–`220` LOC (`<= 500` LOC ceiling), keep `editorSession.ts` untouched (`493/500` LOC), and keep `lazyStudioPanels.ts` (currently `461/500` LOC) comfortably under `500` LOC with exact `7` loader slots.
- **Narrow consumer-owned interface (`FAT_INTERFACE`, `SOLID_BREACH`):** Define a 3-member `DockableSustainabilityRail` interface directly in `arrangeRightInspectorView.ts` (mirroring `DockableStudioRenderPanel`) so `web/src/editor/domain/ports.ts` remains completely untouched at exact `15` exported interfaces.
- **Parse-don't-validate security (`LEAKY_BOUNDARY`):** Parse any optional runtime sponsor URL via `new URL(...)`, verify `protocol === "https:"`, reject embedded `username` or `password`, block forbidden ad-network host tokens case-insensitively, and fail closed to the offline static support card.
- **Public-interface test oracles (`WEAKENED_ORACLE`):** Test policy functions directly, test `DesktopSustainabilityRailView` via real jsdom DOM queries (`querySelectorAll(...).length === 0`) and `window` `resize` events, and prove E2E strictly via real user boot (`hero-open-score-btn`) and `toHaveCount(0)` assertions.

---

## 5. Frozen Cross-Domain Contracts

### 5.1 Wave 1: Funding, Pure Policy & Lazy Rail UI (`oss-funding-and-rail-policy-ui`)

#### A. Open-Source Funding Hygiene (`.github/FUNDING.yml`, `README.md`, `web/index.html`)

- **`.github/FUNDING.yml`:** Configure GitHub Sponsors (`github: edCariadhy`) and a `custom:` list pointing to clean HTTPS Indonesian QRIS/GoPay tip-jar URLs (such as Saweria or Trakteer).
- **`README.md`:** Add a concise `## Support jiwa` section mentioning GitHub Sponsors and QRIS/GoPay tip-jar platforms (Saweria/Trakteer) without loud badge walls, popups, or scripts.
- **`web/index.html`:** Leave completely untouched with `0` references to `googlesyndication`, `doubleclick`, or `pagead2`.

#### B. Pure Zero-DOM Eligibility & Config Policy (`web/src/editor/domain/sustainabilityRailPolicy.ts`)

Target `140`–`220` LOC (`<= 500` LOC), zero browser globals (`window`, `document`, `HTMLElement`), and zero imports from `../adapters/`:

```ts
export const SUSTAINABILITY_RAIL_MIN_WIDTH_PX = 1280;
export const SUSTAINABILITY_RAIL_MAX_TITLE_CHARS = 60;
export const SUSTAINABILITY_RAIL_MAX_BODY_CHARS = 140;
export const SUSTAINABILITY_RAIL_MAX_CTA_CHARS = 32;

export interface SustainabilityRailEligibilityInput {
  readonly viewportWidth: number;
  readonly posture: "arrange" | "rehearse";
  readonly hasScore: boolean;
  readonly isSharedRehearsalLink: boolean;
}

export interface SustainabilityRailSponsorConfig {
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
}

export interface ResolvedSponsorCard {
  readonly source: "static-offline" | "runtime-validated";
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
  readonly ctaUrl: string;
}
```

**Frozen Policy Rules:**

1. **`SustainabilityRailPolicy.evaluateEligibility(input)`:** Returns `true` strictly when `Number.isFinite(input.viewportWidth) && input.viewportWidth >= 1280`, `input.posture === "arrange"`, `input.hasScore === true`, and `input.isSharedRehearsalLink === false`. Any `NaN`, `Infinity`, negative number, or width `< 1280` fails closed to `false`.
2. **`SustainabilityRailPolicy.resolveSponsorCard(config?)`:** Returns `DEFAULT_OFFLINE_SPONSOR_CARD` (`source: "static-offline"`, `0` network requests, HTTPS GitHub Sponsors link) whenever `config` is absent or fails any validation gate without throwing.
3. **Fail-closed URL & copy checks:** Accept a runtime config only when trimmed `title` (`1..60`), `body` (`1..140`), and `ctaLabel` (`1..32`) are non-empty plain strings, `new URL(ctaUrl)` succeeds with `protocol === "https:"`, `username === ""` and `password === ""`, and `hostname.toLowerCase()` contains none of `googlesyndication`, `doubleclick`, `pagead2`, `googleadservices`, or `adservice`.

#### C. Physical `0`-Node Lazy Rail View (`web/src/editor/adapters/desktopSustainabilityRailView.ts`)

Implements a narrow consumer-owned `DockableSustainabilityRail` contract:

```ts
export interface DockableSustainabilityRail {
  attachAnchor(anchor: Comment): void;
  render(snap: EditorSnapshot): void;
  dispose(): void;
}
```

**Hard DOM & Security Invariants:**

- **Physical mount and detachment:** When `evaluateEligibility(...)` is `true`, create `<aside class="jiwa-sustainability-rail" data-testid="desktop-sustainability-rail" aria-label="Support jiwa">` once and insert it immediately before the anchor comment inside `.jiwa-right-inspector`. Whenever `evaluateEligibility(...)` is `false` or `dispose()` is called, call `railEl.remove()` and clear the reference so `document.querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0`.
- **Zero-`innerHTML` & safe link hygiene:** Build every element with `document.createElement` and populate copy exclusively via `.textContent`. Every `<a>` sets `href`, `target="_blank"`, and `rel="noopener noreferrer"`. Never create `<script>`, `<iframe>`, or tracking `<img>` nodes, and emit `0` outbound fetches.
- **Sticky shared-link input:** Accept injected `getViewportWidth`, `isSharedRehearsalLink`, and optional `runtimeSponsorConfig` in `DesktopSustainabilityRailDeps`, combining `isSharedRehearsalLink() || snap.rehearsal.readOnlyHashLock` before calling `SustainabilityRailPolicy.evaluateEligibility(...)`.

#### D. Inspector Footer, Lazy Bundle & Live Resize Wiring (`arrangeRightInspectorView.ts`, `lazyStudioPanels.ts`, `editorShell.ts`, `editor.css`)

- **`ArrangeRightInspectorView` (`arrangeRightInspectorView.ts`):**
  - Keep `ArrangeRightInspectorViewModel` and `TimbrePanelView` docking completely untouched so `arrangeErgonomicsViews.test.ts` stays 100% green.
  - Append a neutral `Comment` anchor (`document.createComment("jiwa-anchor:sustainability-rail")`) as the final child of `.jiwa-right-inspector` below `.jiwa-inspector-body`.
  - Accept optional `sustainabilityRail?: DockableSustainabilityRail | null` on `ArrangeRightInspectorDeps`, attach it to the anchor, invoke `sustainabilityRail?.render(snap)` during `render(snap)`, and never reparent it into `floatingHost`.
- **`LazyStudioPanels` (`lazyStudioPanels.ts`):**
  - Dynamically import `./desktopSustainabilityRailView` inside `loadArrangeBundle()` alongside existing Arrange views (zero static top-level import, zero edits to `web/vite.config.ts`, exact `7` loader slots preserved, file stays `<= 500` LOC).
  - Add optional `isSharedRehearsalLink?: () => boolean` to `LazyStudioPanelsDeps`, store `sustainabilityRail?: DockableSustainabilityRail` on `ArrangePanelBundle`, and call `this.arrangeSlot.get()?.sustainabilityRail?.dispose()` inside `LazyStudioPanels.dispose()`.
- **`EditorShell` (`editorShell.ts`):**
  - Add `private openedFromSharedLink = false;` and set `this.openedFromSharedLink = Boolean(hash && hash.startsWith("#s="));` inside `mount()`.
  - Pass `isSharedRehearsalLink: () => this.openedFromSharedLink || (typeof window !== "undefined" && window.location.hash.startsWith("#s=")) || this.session.snapshot().rehearsal.readOnlyHashLock` into `LazyStudioPanels`.
  - Attach `const onResize = () => { if (!this.disposed) this.lazyPanels.render(this.session.snapshot()); }; window.addEventListener("resize", onResize);` inside `mount()` and register `() => window.removeEventListener("resize", onResize)` in `this.unsubs` for deterministic `dispose()` cleanup.
- **Footer CSS (`web/src/styles/editor.css`):**
  - Style `.jiwa-sustainability-rail` with `flex: 0 0 auto`, compact padding, subtle top border (`1px solid var(--border-subtle)`), muted surface background, and quiet link typography below `.jiwa-inspector-body`.
  - Preserve `--inspector-right-width: 276px`, zero overlap against `.jiwa-sheet`, and `.jiwa-header <= 40px`.

---

### 5.2 Wave 2: Dual-Viewport Offline Playwright E2E (`dual-viewport-byok-and-rail-e2e`)

Single focused E2E file: `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`.

#### A. Critical LIFO Route-Ordering Contract

`bootSatbEditorOffline` attaches `page.route("**/*", ...)` to abort and fail any external request. Because Playwright evaluates route handlers in **last-in, first-out (LIFO)** order, the spec must obey this exact registration sequence:

1. Call `const guard = await bootSatbEditorOffline(page, "?audio=synth");` first.
2. Call `await page.route("https://mock-studio-render.test/**", handler);` **immediately afterward** so only the synthetic BYOK endpoint is intercepted while all stray external or ad-network requests still trip `guard.assertZeroErrors()`.

#### B. Track A — Desktop (`1440x900`) BYOK Studio Render & A/B Audition

- Boot from Studio Home by clicking `hero-open-score-btn` and waiting for `.jiwa-page svg g.note`.
- Open `inspector-tab-studio-render`, click `studio-render-btn` with empty inputs, and assert `studio-render-error` is visible with `0` mock route hits.
- Fill `studio-render-endpoint` (`https://mock-studio-render.test/v1/render`), `studio-render-key` (`test-byok-key-9f8e7d6c`), and `studio-render-prompt`, then click `studio-render-btn`.
- Inside the mock handler, assert `Authorization` header is non-empty, request URL excludes the synthetic API key, and the base64 WAV payload decodes to `>= 44` bytes with `"RIFF"` at bytes `0..3` and `"WAVE"` at bytes `8..11`; fulfill `200 OK` with a valid 44-byte PCM16 `audio/wav` buffer.
- Assert `studio-render-status` reaches `"Studio Audio Ready"`, toggle `studio-render-track-studio` and `studio-render-track-score` asserting mutually exclusive `aria-pressed` states, trigger playback cleanly, and call `guard.assertZeroErrors()`.

#### C. Track B — Desktop Rail Geometry & 4-Way Physical `0`-Node Airgap

| Verification Scenario | Viewport & Mode | Mandatory Assertion |
| :--- | :--- | :--- |
| **Desktop Eligible** | `1440x900` Arrange | Rail `toHaveCount(1)`, disjoint from `.jiwa-sheet`, `.jiwa-header <= 40px`, `0` ad `<script>` tags |
| **Airgap 1: Rehearse** | `1440x900` Rehearse | Rail `toHaveCount(0)`; switching back to Arrange returns `toHaveCount(1)` |
| **Airgap 2: Live Resize** | `1200x900` -> `1440x900` | Live `setViewportSize` drops rail to `toHaveCount(0)` then recovers `toHaveCount(1)` |
| **Airgap 3: `#s=` Link** | `1440x900` Share Sheet | Open generated Alto `#s=` URL (`toHaveCount(0)`), click `Edit copy`, still `toHaveCount(0)` |
| **Airgap 4: Mobile** | `390x844` Mobile | Rail `toHaveCount(0)`, `scrollWidth <= innerWidth + 1`, `0` console/page/network errors |

---

## 6. 12-Factor App & 12-Factor Agent Compliance

| Principle | Architectural Enforcement |
| :--- | :--- |
| **Config (Factor III)** | Optional sponsor override is strictly validated runtime config with offline static fallback; zero hardcoded ad SDKs |
| **Stateless Processes (Factor VI)** | `sustainabilityRailPolicy.ts` is 100% pure, deterministic, and zero-DOM; all DOM and resize handles live in adapters |
| **Disposability (Factor IX)** | `dispose()` deterministically calls `railEl.remove()` and unregisters the `window` `resize` listener via `unsubs` |
| **Small Bounded Contexts (12-FA)** | Wave 1 owns funding/policy/UI and Wave 2 owns E2E with zero overlapping write paths |
| **Deterministic Oracles (12-FA)** | Every acceptance criterion maps to automated Vitest, typecheck, build, ontology, Playwright, and the `6/6` goal oracle |

---

## 7. Acceptance Criteria Traceability & Mandatory Verification Gates

| AC | Wave | Primary Files | Verification Gate |
| :--- | :---: | :--- | :--- |
| **AC-1** | W1 | `.github/FUNDING.yml`, `README.md`, `web/index.html` | Funding grep checks + untouched `web/index.html` |
| **AC-2** | W1 | `domain/sustainabilityRailPolicy.ts` | `domainPurity.test.ts` + `ports.ts` (`15`) + `editorSession.ts` (`493`) |
| **AC-3** | W1 | `domain/sustainabilityRailPolicy.ts` | `sustainabilityRailPolicy.test.ts` (HTTPS, creds, ad-domains, bounds) |
| **AC-4** | W1 | `adapters/desktopSustainabilityRailView.ts` | `desktopSustainabilityRailView.test.ts` (`0` nodes, zero-`innerHTML`) |
| **AC-5** | W1 | `adapters/lazyStudioPanels.ts`, `editorShell.ts` | `lazyStudioPanels.test.ts` (`7` slots), sticky `#s=`, resize cleanup |
| **AC-6** | W1 | `adapters/arrangeRightInspectorView.ts`, `styles/editor.css` | `arrangeErgonomicsViews.test.ts`, `276px` width, footer CSS |
| **AC-7** | W1 | New and existing Vitest suites | `npm --prefix web run test` (`100%` green, zero regressions) |
| **AC-8** | W2 | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | Playwright BYOK LIFO route, WAV wire check, A/B toggle |
| **AC-9** | W2 | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | Playwright geometry + 4-way `toHaveCount(0)` airgap |
| **AC-10** | W1–W2 | All owned files | `typecheck`, `test`, `build`, `ontology check`, goal oracle (`6/6`) |

### Mandatory Gate Commands

```bash
npm --prefix web run typecheck
npm --prefix web run test
npm --prefix web run build
bizwf ontology check --json
npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list
./scripts/goal-byok-studio-and-sustainability-oracle.sh
```

---

## 8. Architecture Standard Amendment (`04b`) Determination & Charter Compliance

- **Architecture Standard Amendment (`04b-arch-amendment.md`): Not Required.**
  - **Option B separation (`AGENTS.md §1`):** Pure Go core (`pkg/core/**`), Verovio engraving, and Web Audio playback remain completely untouched; rail eligibility lives in a pure zero-DOM policy and mounts through a lazy UI adapter.
  - **Ontology compliance (`docs/ontology.cue`):** Zero edits required; `web_editor` continues to import strictly from `web_contracts` (`250` checked files, `0` diagnostics).
  - **Structural & Charter locks:** `ports.ts` remains at exact `15` exported interfaces; `editorSession.ts` stays untouched (`493/500` LOC); `lazyStudioPanels.ts` preserves exact `7` loader slots and `<= 500` LOC; `web/vite.config.ts` and `web/index.html` stay completely untouched.
- **Charter Path Guardrails:** Every write path in Section 3 stays strictly inside Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`), with zero touches to Forbidden or Protected Paths.
