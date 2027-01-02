# 05b. Implementation Task DAG — `oss-funding-and-rail-policy-ui`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2)  
> **Bounded Domain:** `oss-funding-and-rail-policy-ui` (Execution Wave 1 — merges onto `main` before Wave 2 `dual-viewport-byok-and-rail-e2e`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Charter Allowed Paths:** `web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`  
> **Wave 1 Exclusive Write Paths:** `.github/FUNDING.yml`, `README.md`, `web/src/editor/domain/sustainabilityRailPolicy.ts`, `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts`, `web/src/editor/adapters/desktopSustainabilityRailView.ts`, `web/src/editor/adapters/arrangeRightInspectorView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/engraver/**`, `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/src/editor/domain/editorSession.ts` (locked at `493` LOC), `web/src/styles/tokens.css`, `web/vite.config.ts`, `web/index.html`, `web/e2e/**` (Wave 2), `docs/ontology.cue`, `.github/workflows/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task DAG sequences Wave 1 delivery into six dependency-ordered, independently verifiable steps covering open-source funding hygiene, the pure eligibility and fail-closed sponsor policy, and the lazy desktop-only sustainability rail UI. It builds the pure domain policy and physical-detachment adapter first, then wires the inspector comment anchor, compact footer CSS, lazy Arrange dynamic import, sticky `#s=` flag, and live `window` resize teardown. It closes with full Vitest coverage, Vite build, ontology verification, Charter path audits, and advancing the frozen goal oracle from `3/6` (`50.0%`) to `4/6` (`66.67%`).

## At-a-Glance Snapshot

| Dimension | Execution Contract |
| :--- | :--- |
| **Total Tasks** | 6 ordered tasks (`OFRP-01` through `OFRP-06`) |
| **Domain Purity & Ratchets** | `sustainabilityRailPolicy.ts <= 500` LOC (zero DOM); `ports.ts` `15` interfaces; `editorSession.ts` `493` LOC; `lazyStudioPanels.ts` `7` slots & `<= 500` LOC |
| **Physical Airgap** | `querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0` on mobile, `< 1280px`, Rehearse, Studio Home, `#s=` (locked or unlocked), and after `dispose()` |
| **Security & XSS Locks** | Zero `innerHTML` sinks, `https:`-only sponsor URLs, no embedded credentials, no ad-network hosts, `noopener noreferrer`, zero default network requests, untouched `web/index.html` |
| **Wave 1 Exit Gate** | `typecheck`, `test`, `build`, `bizwf ontology check` exit `0`; goal oracle reaches `4/6` (`66.67%`) ready for Wave 2 Playwright E2E |

---

## Worked Execution Sequence

1. **OSS funding hygiene & pure domain policy (`OFRP-01`, `OFRP-02`):** Add `.github/FUNDING.yml` and the quiet `## Support jiwa` section in `README.md`, and implement zero-DOM `sustainabilityRailPolicy.ts` (`SponsorUrlVO`, `SponsorCardVO`, `BaseSpec<T>` specifications, `SustainabilityRailPolicy`) with full boundary/XSS/URL unit tests.
2. **Physical `0`-node rail adapter (`OFRP-03`):** Implement `desktopSustainabilityRailView.ts` with comment-anchor `insertBefore` / physical `remove()`, zero `innerHTML`, safe external link attributes, and jsdom unit tests.
3. **Inspector anchor, CSS, lazy import & live resize (`OFRP-04` -> `OFRP-05`):** Append the comment anchor and compact footer CSS inside `.jiwa-right-inspector`, dynamically import the rail inside `LazyStudioPanels.loadArrangeBundle()`, and wire `openedFromSharedLink` + `window` `resize` teardown in `EditorShell` with integration unit tests.
4. **Full Wave 1 verification gate (`OFRP-06`):** Run `typecheck`, full Vitest suite, Vite build, `bizwf ontology check`, structural ratchet checks, Charter path diff audit, and confirm `./scripts/goal-byok-studio-and-sustainability-oracle.sh` advances to `4/6` (`66.67%`).

---

## 1. Execution Order & Dependency DAG Summary

| Task | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`OFRP-01`** | OSS Funding Hygiene (`.github/FUNDING.yml` & `README.md`) | `[]` | Create `.github/FUNDING.yml`, add quiet `## Support jiwa` to `README.md`, verify untouched `web/index.html` (`AC-1`) |
| **`OFRP-02`** | Pure Zero-DOM `SustainabilityRailPolicy` & Unit Suite | `[]` | Create `sustainabilityRailPolicy.ts` (`<= 500` LOC) + `sustainabilityRailPolicy.test.ts` (`AC-2`, `AC-3`, `AC-7`) |
| **`OFRP-03`** | Physical `0`-Node `DesktopSustainabilityRailView` & Unit Suite | `["OFRP-02"]` | Create `desktopSustainabilityRailView.ts` (zero `innerHTML`) + `desktopSustainabilityRailView.test.ts` (`AC-4`, `AC-7`) |
| **`OFRP-04`** | Inspector Comment Anchor & Non-Overlapping Footer CSS | `["OFRP-03"]` | Update `arrangeRightInspectorView.ts` (`DockableSustainabilityRail`) and `web/src/styles/editor.css` (`AC-6`) |
| **`OFRP-05`** | Lazy Arrange Import, Sticky `#s=` & Live Resize Teardown | `["OFRP-04"]` | Update `lazyStudioPanels.ts` (`7` slots, `<= 500` LOC) and `editorShell.ts` + lifecycle tests (`AC-5`, `AC-7`) |
| **`OFRP-06`** | Full Wave 1 Typecheck, Vitest, Build, Ontology & `4/6` Oracle Gate | `["OFRP-01", "OFRP-05"]` | Verify `AC-1`–`AC-7`, ratchets, Charter Allowed Paths, and `checks=4/6` (`66.67%`) |

---

## 2. Shared Architectural & Craft Guardrails

1. **Ontology Import Boundary (`docs/ontology.cue`):** Files under `web/src/editor/**` may import strictly from `web/src/contracts` and sibling `web/src/editor/**` modules — never `web/src/playback/**` or `web/src/engraver/**`. Never modify `docs/ontology.cue`.
2. **Locked Files & Ratchets:** Never modify `web/src/editor/domain/ports.ts` (`15` exported interfaces), `web/src/editor/domain/editorSession.ts` (`493` LOC), `web/src/styles/tokens.css` (`--inspector-right-width: 276px`), `web/vite.config.ts`, `web/index.html`, `pkg/core/**`, or `web/e2e/**` (Wave 2). Keep `sustainabilityRailPolicy.ts <= 500` LOC and `lazyStudioPanels.ts <= 500` LOC with exact `7` slots.
3. **SOLID & Complexity Craft (`coding-ontology/v1`):** Keep every interface at `<= 4` methods, functions `<= 50` lines, nesting `<= 3` with flat guard clauses, zero `any`, zero `innerHTML` / `outerHTML` / `insertAdjacentHTML`, and zero anemic `0`-method classes.
4. **No Weakened Oracles:** Never delete, skip, or loosen assertions in `domainPurity.test.ts`, `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts`, `agentContracts.test.ts`, or `editorShell.test.ts`.

---

## 3. Detailed Task Specifications

### `OFRP-01` — Open-Source Funding Hygiene (`.github/FUNDING.yml` & `README.md`)

- **`deps`:** `[]`
- **`blast_radius`:**
  - `.github/FUNDING.yml` (create — clean GitHub Sponsors & custom QRIS/GoPay tip-jar YAML)
  - `README.md` (modify — add concise `## Support jiwa` section)
- **Implementation Requirements:**
  - Create `.github/FUNDING.yml` with `github: edCariadhy` and `custom:` HTTPS URLs compatible with Indonesian QRIS/GoPay tip-jar platforms (Saweria and Trakteer), with zero ad-network links.
  - Add a quiet, concise `## Support jiwa` section to `README.md` referencing GitHub Sponsors and QRIS/GoPay tip-jar platforms (Saweria / Trakteer) without badge walls, popups, or scripts.
  - Verify `web/index.html` remains completely untouched with `0` case-insensitive occurrences of `googlesyndication`, `doubleclick`, or `pagead2`.
- **`oracle`:**
  ```bash
  test -s .github/FUNDING.yml && grep -Eq 'github:[[:space:]]*(\[[^]]*edCariadhy|edCariadhy)' .github/FUNDING.yml && grep -Eq '^custom:' .github/FUNDING.yml && grep -Eq '^## Support jiwa$' README.md && grep -Eiq 'github sponsors' README.md && grep -Eiq 'qris|gopay|saweria|trakteer' README.md && ! grep -Eiq 'googlesyndication|doubleclick|pagead2' web/index.html && git diff --exit-code web/index.html
  ```
- **`done_when`:** `.github/FUNDING.yml` and `README.md` satisfy all `AC-1` assertions and `web/index.html` has zero diff and zero static ad-network scripts.

---

### `OFRP-02` — Pure Zero-DOM `SustainabilityRailPolicy` & Unit Suite

- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/sustainabilityRailPolicy.ts` (create — `<= 500` LOC, target `150`–`220` LOC, zero DOM)
  - `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts` (create — full boundary and fail-closed security suite)
- **Implementation Requirements:**
  - Export `SUSTAINABILITY_RAIL_MIN_WIDTH_PX = 1280`, `SUSTAINABILITY_RAIL_MAX_TITLE_CHARS = 60`, `SUSTAINABILITY_RAIL_MAX_BODY_CHARS = 140`, `SUSTAINABILITY_RAIL_MAX_CTA_CHARS = 32`, and `FORBIDDEN_AD_HOST_TOKENS` (`googlesyndication`, `doubleclick`, `pagead2`, `googleadservices`, `adservice`).
  - Implement immutable Value Objects `SponsorUrlVO` (`parse`, `href`, `hostname`, `equals`) and `SponsorCardVO` (`defaultOffline`, `fromRuntimeConfig`, `isRuntimeValidated`, `equals`, `toDTO`), composable `BaseSpec<T>` specifications (`IsDesktopViewportWidthSpec`, `IsSustainabilityRailEligibleSpec`, `IsSafeSponsorUrlSpec`), and `SustainabilityRailPolicy` (`evaluateEligibility`, `resolveSponsorCard`, `evaluateRailDecision`).
  - Enforce fail-closed eligibility: `Number.isFinite(viewportWidth) && viewportWidth >= 1280 && posture === "arrange" && hasScore === true && isSharedRehearsalLink === false`.
  - Enforce fail-closed runtime sponsor config validation (never throws; defaults to `DEFAULT_OFFLINE_SPONSOR_CARD` on `null`/`undefined`, non-`https:` schemes in any case, embedded `user:pass@`, malformed URLs, forbidden ad-network hosts in any case, empty/whitespace fields, or lengths exceeding `60 / 140 / 32`).
  - Write `sustainabilityRailPolicy.test.ts` covering all 14 eligibility cases (`ELIG-01..ELIG-14`, including `1279`, `1279.99`, `1280`, `NaN`, `Infinity`, `-1440`, Rehearse, no score, shared link) and all 17 sponsor config cases (`CFG-01..CFG-17`, exact max lengths `60/140/32` vs `61/141/33`, uppercase scheme/domain bypass attempts, and offline static default).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/domain/sustainabilityRailPolicy.ts)" -le 500 && npx --prefix web vitest run src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts && bizwf ontology check --repo . --json
  ```
- **`done_when`:** `sustainabilityRailPolicy.ts` passes `domainPurity.test.ts` (`<= 500` LOC, zero DOM), `sustainabilityRailPolicy.test.ts` passes 100% of `AC-2` and `AC-3` cases, and `bizwf ontology check` exits `0`.

---

### `OFRP-03` — Physical `0`-Node `DesktopSustainabilityRailView` & Unit Suite

- **`deps`:** `["OFRP-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/desktopSustainabilityRailView.ts` (create — `<= 220` LOC, zero `innerHTML`)
  - `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts` (create — physical DOM detachment, XSS, link hygiene, and `dispose()` tests)
- **Implementation Requirements:**
  - Implement `DesktopSustainabilityRailView` accepting `DesktopSustainabilityRailDeps` (`getViewportWidth?`, `isSharedRehearsalLink?`, `runtimeSponsorConfig?`) and implementing `attachAnchor(anchor: Comment)`, `render(snap: EditorSnapshot)`, and `dispose()`.
  - Evaluate `SustainabilityRailPolicy.evaluateRailDecision(...)` combining `isSharedRehearsalLink() || snap.rehearsal.readOnlyHashLock` and defaulting `getViewportWidth` to `typeof window !== "undefined" ? window.innerWidth : 0`.
  - When eligible: create `<aside class="jiwa-sustainability-rail" data-testid="desktop-sustainability-rail" aria-label="Support jiwa">` using `document.createElement` + `.textContent` exclusively (zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`), set `target="_blank"` and `rel="noopener noreferrer"` on the CTA `<a>`, insert before the comment anchor without duplicating nodes across repeated renders, and emit `0` network requests (`fetch`/`XMLHttpRequest`).
  - When ineligible (mobile `390`, `< 1280`, `1279`, Rehearse, Studio Home `score === null`, or `#s=` shared link) or on `dispose()`: physically call `railEl.remove()` so `document.querySelectorAll('[data-testid="desktop-sustainability-rail"]').length === 0`, and make post-dispose `render()` a no-op.
  - Write unit tests in `desktopSustainabilityRailView.test.ts` asserting `0` DOM nodes across all ineligible modes and `dispose()`, `1` node on eligible desktop Arrange (never duplicated on repeated renders), `noopener noreferrer` + `target="_blank"`, `0` `fetch` calls, and literal-text rendering of `<img src=x onerror=alert(1)>` with `0` `<img>`/`<script>`/`<iframe>` nodes.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/desktopSustainabilityRailView.ts)" -le 220 && ! grep -En 'innerHTML|outerHTML|insertAdjacentHTML|document\.write' web/src/editor/adapters/desktopSustainabilityRailView.ts && npx --prefix web vitest run src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts
  ```
- **`done_when`:** `desktopSustainabilityRailView.ts` is `<= 220` LOC with zero HTML injection sinks, and `desktopSustainabilityRailView.test.ts` proves all `AC-4` physical `0`-node detachment and security invariants.

---

### `OFRP-04` — Inspector Comment Anchor & Non-Overlapping Footer CSS

- **`deps`:** `["OFRP-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/arrangeRightInspectorView.ts` (modify — export `DockableSustainabilityRail`, add optional dep, comment anchor, and render delegation)
  - `web/src/styles/editor.css` (modify — add `.jiwa-sustainability-rail*` `flex: 0 0 auto` footer rules)
- **Implementation Requirements:**
  - Export 3-method `DockableSustainabilityRail` (`attachAnchor`, `render`, `dispose`) in `arrangeRightInspectorView.ts` without touching `web/src/editor/domain/ports.ts`.
  - Add optional `readonly sustainabilityRail?: DockableSustainabilityRail | null;` to `ArrangeRightInspectorDeps` and `attachSustainabilityRail(rail: DockableSustainabilityRail | null): void` on `ArrangeRightInspectorView`.
  - Append `document.createComment("jiwa-anchor:sustainability-rail")` as the final child of `this.root` below `.jiwa-inspector-body`, attach `sustainabilityRail` to it, and invoke `this.sustainabilityRail?.render(snap)` on every `render(snap)` call (including when `!vm.visible` so leaving Arrange immediately detaches the rail).
  - Leave `ArrangeRightInspectorViewModel` and `reconcileTimbreHost` completely unchanged; never reparent the rail into `floatingHost`.
  - Add compact `.jiwa-sustainability-rail` (`flex: 0 0 auto; border-top: 1px solid var(--border-subtle); background: var(--surface-tile); padding: var(--space-2) 10px;`) and typography rules to `web/src/styles/editor.css`, leaving `web/src/styles/tokens.css` (`--inspector-right-width: 276px`) and `.jiwa-header` (`<= 40px`) untouched.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && grep -Eq '\.jiwa-sustainability-rail' web/src/styles/editor.css && grep -Eq 'flex:[[:space:]]*0 0 auto' web/src/styles/editor.css && grep -Eq -- '--inspector-right-width:[[:space:]]*276px' web/src/styles/tokens.css && git diff --exit-code web/src/styles/tokens.css && npx --prefix web vitest run src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts
  ```
- **`done_when`:** `arrangeErgonomicsViews.test.ts` and `desktopSustainabilityRailView.test.ts` pass with zero regressions, the comment anchor sits cleanly below `.jiwa-inspector-body`, and `--inspector-right-width: 276px` stays untouched (`AC-6`).

---

### `OFRP-05` — Lazy Arrange Import, Sticky `#s=` & Live Resize Teardown

- **`deps`:** `["OFRP-04"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/lazyStudioPanels.ts` (modify — dynamic `import("./desktopSustainabilityRailView")`, optional `isSharedRehearsalLink` / `runtimeSponsorConfig`, `dispose()` cleanup; strictly `7` slots & `<= 500` LOC)
  - `web/src/editor/adapters/editorShell.ts` (modify — session-sticky `openedFromSharedLink`, `isSharedRehearsalLink` predicate, `window` `resize` listener with `unsubs` removal)
  - `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts` (modify — add `EditorShell` + `LazyStudioPanels` integration tests for live resize `1440 -> 1279 -> 1280 -> 1200`, sticky `#s=` after `Edit copy` / `ForkToArrange`, and `dispose()` resize listener removal)
- **Implementation Requirements:**
  - In `lazyStudioPanels.ts`: dynamically `import("./desktopSustainabilityRailView")` inside `loadArrangeBundle()` (zero static top-level import, zero `web/vite.config.ts` edits, exact `7` loader slots preserved, total file `<= 500` LOC), wire `sustainabilityRail` into `ArrangeRightInspectorView` and `ArrangePanelBundle`, and call `this.arrangeSlot.get()?.sustainabilityRail?.dispose()` inside `LazyStudioPanels.dispose()`.
  - In `editorShell.ts`: add `private openedFromSharedLink = false;`, set it from `hash.startsWith("#s=")` in `mount()` and on `#s=` `HydrateRehearsalLink`, pass `isSharedRehearsalLink` into `LazyStudioPanels`, and register `window.addEventListener("resize", onResize)` (calling `this.lazyPanels.render(this.session.snapshot())` when `!this.disposed`) with `() => window.removeEventListener("resize", onResize)` pushed to `this.unsubs`.
  - Extend `desktopSustainabilityRailView.test.ts` with `EditorShell` integration tests proving:
    1. Desktop `1440` Arrange mounts `1` rail inside `.jiwa-right-inspector`; live `window` `resize` to `1279` / `1200` detaches to `0` nodes; resize back to `1280` / `1440` remounts `1` node.
    2. Booting with `#s=` on desktop `1440` keeps `0` nodes both while read-only locked and after dispatching `ForkToArrange` (`Edit copy`, clearing hash and `readOnlyHashLock`).
    3. Calling `shell.dispose()` invokes `window.removeEventListener("resize", ...)`, detaches rail to `0` nodes, and subsequent `window.dispatchEvent(new Event("resize"))` performs `0` remounts.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && git diff --exit-code web/vite.config.ts && grep -Eq 'import\([^)]*desktopSustainabilityRailView' web/src/editor/adapters/lazyStudioPanels.ts && test "$(wc -l < web/src/editor/adapters/lazyStudioPanels.ts)" -le 500 && npx --prefix web vitest run src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts src/editor/adapters/__tests__/lazyStudioPanels.test.ts src/editor/__tests__/editorShell.test.ts
  ```
- **`done_when`:** Dynamic import, exact `7` slots, `<= 500` LOC ratchet, sticky `#s=` airgap, live resize mount/detach, and `dispose()` listener teardown all pass with zero regressions (`AC-5`, `AC-7`).

---

### `OFRP-06` — Full Wave 1 Typecheck, Vitest, Build, Ontology & `4/6` Oracle Gate

- **`deps`:** `["OFRP-01", "OFRP-05"]`
- **`blast_radius`:**
  - Read-only verification across repository and Wave 1 outputs (zero edits to forbidden, protected, or Wave 2 paths)
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck`, `npm --prefix web run test` (confirming `sustainabilityRailPolicy.test.ts`, `desktopSustainabilityRailView.test.ts`, `domainPurity.test.ts`, `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts`, `agentContracts.test.ts`, and all existing tests pass `100%`), `npm --prefix web run build` (confirming entry JS chunk stays `<= 160 KB` raw and `desktopSustainabilityRailView` is lazily code-split), and `bizwf ontology check --repo . --json`.
  - Verify all structural ratchets (`ports.ts === 15` interfaces, `editorSession.ts === 493` LOC, `sustainabilityRailPolicy.ts <= 500` LOC, `lazyStudioPanels.ts <= 500` LOC) and zero diff on Charter Forbidden/Protected Paths and `web/vite.config.ts` / `web/index.html` / `web/src/styles/tokens.css`.
  - Run `./scripts/goal-byok-studio-and-sustainability-oracle.sh` and confirm `checks=4/6` (`BIZWF_ORACLE_METRIC=66.67`) pass (`check:go-core-zero-regression`, `check:byok-audio-render-port-and-adapters`, `check:funding-and-oss-airgap`, `check:web-typecheck-and-unit-tests`), leaving only Wave 2's Playwright E2E checks (`5` and `6`) for Wave 2.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && bizwf ontology check --repo . --json && python3 -c "import re; s=open('web/src/editor/domain/ports.ts').read(); assert len(re.findall(r'^export interface ', s, re.M))==15; assert len(open('web/src/editor/domain/editorSession.ts').read().splitlines())==493; assert len(open('web/src/editor/domain/sustainabilityRailPolicy.ts').read().splitlines())<=500; assert len(open('web/src/editor/adapters/lazyStudioPanels.ts').read().splitlines())<=500; print('RATCHETS_OK')" && git diff --exit-code -- pkg/core web/vite.config.ts web/index.html web/src/styles/tokens.css web/src/editor/domain/ports.ts web/src/editor/domain/editorSession.ts docs/ontology.cue .github/workflows scripts/goal-byok-studio-and-sustainability-oracle.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals && (./scripts/goal-byok-studio-and-sustainability-oracle.sh || true) && git status --short
  ```
- **`done_when`:** Typecheck, full Vitest suite, Vite build, `bizwf ontology check`, and all ratchets/path guardrails exit `0`, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` reports `checks=4/6` (`BIZWF_ORACLE_METRIC=66.67`), unblocking Wave 2 (`dual-viewport-byok-and-rail-e2e`).
