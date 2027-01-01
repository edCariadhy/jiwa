# 01. Destination Document — `fast-boot-secular-demo-and-dual-viewport-e2e`

> **Epic:** `fast-boot-secular-demo-and-dual-viewport-e2e` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, `.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`, Vertical Epic 4 of 4)  
> **Workflow Track:** `--type fast` (focused Playwright E2E verification suite + minimal responsive/shell polish if E2E surfaces any dual-viewport edge case)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `fast-boot-dual-viewport-and-secular-demo` (`.bizwf/goals/fast-boot-dual-viewport-and-secular-demo/charter.md`)
- **Rationale:** Create the Playwright E2E suite in `web/e2e/fast-boot-and-secular-demo.spec.ts` covering the final 2 of 7 oracle checks (`check:e2e-auto-loaded-secular-demo-and-lazy-chunks` and `check:e2e-dual-viewport-desktop-and-mobile-parity`), plus minimal responsive or shell fixes in `editorShell.ts` / `editor.css` only if E2E surfaces a real dual-viewport defect. Closes the goal at `7/7` (`BIZWF_ORACLE_METRIC=100.0`).

## Target Paths

- `web/e2e/fast-boot-and-secular-demo.spec.ts`
- `web/src/editor/adapters/editorShell.ts` *(only if E2E surfaces a dual-viewport or lazy-load defect)*
- `web/src/styles/editor.css` *(only if E2E surfaces a dual-viewport layout/overflow defect)*

## Verification Criteria

- `web/e2e/fast-boot-and-secular-demo.spec.ts` verifies bare-URL boot (`/`) auto-loads the 16-bar SATB Beethoven *"Ode to Joy"* demo directly onto `.jiwa-sheet` with `>= 60` rendered SVG `g.note` elements (zero extra clicks), removes `.jiwa-boot-loader` after mount, and contains no legacy *"Abide With Me"* text.
- `web/e2e/fast-boot-and-secular-demo.spec.ts` verifies lazy studio chunks (`agent-*.js`, `share-stem-*.js`, `timbre-*.js`, `modals-*.js`, and `arrange-*.js` on mobile Rehearse `#s=` links) are not fetched during initial boot and load on demand when invoked, and verifies repeat-visit Cache API / Service Worker persistence (`jiwa-immutable-assets-v1`) for version-hashed `jiwa-core.wasm?v=` and `ode-to-joy.jiwa.json?v=`.
- `web/e2e/fast-boot-and-secular-demo.spec.ts` verifies dual-viewport parity on Desktop (`1440×900`) and Mobile (`390×844`): header height `<= 40px` (`<= 6` control groups), zero horizontal overflow (`scrollWidth <= innerWidth + 1`), valid non-zero SVG note bounding boxes, desktop interactive smoke (editing + playback toggle), mobile Arrange-dock airgap (0 visible `[data-testid="arrange-left-dock"]`, `[data-testid="arrange-right-inspector"]`, or agent modal nodes) with `>= 44px` rehearse tap targets, and zero `console.error`, `pageerror`, or HTTP `>= 400` responses.
- `npx playwright test e2e/fast-boot-and-secular-demo.spec.ts --reporter=list` passes in `web/` and `./scripts/goal-fast-boot-secular-demo-oracle.sh` exits `0` with `checks=7/7` (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document (Fast Track)

## Essential Problem & Outcome

### The Problem
Epics 1–3 landed the 16-bar secular *"Ode to Joy"* demo + direct `/` boot, Vite code-splitting (`index-*.js` at `98 KB` raw across 11 split chunks), and the immutable Cache API + Service Worker + `.jiwa-boot-loader` progressive boot — bringing the goal oracle to `5/7` (`71.43%`). However, `web/e2e/fast-boot-and-secular-demo.spec.ts` does not yet exist, leaving the two end-to-end browser verification gates (`check:e2e-auto-loaded-secular-demo-and-lazy-chunks` and `check:e2e-dual-viewport-desktop-and-mobile-parity`) unverified against the real production `vite preview` bundle.

### Target Outcome & Measurable Exit Criteria
Ship a deterministic, fast, zero-flake Playwright E2E suite in `web/e2e/fast-boot-and-secular-demo.spec.ts` (plus minimal surgical fixes in `editorShell.ts` or `editor.css` only if a real dual-viewport defect is exposed) that closes the final 2 oracle checks and guarantees live parity with `scripts/goal-verify.sh`:

1. **Direct Auto-Load Secular Demo & Boot Loader Clearance (`/`):**
   - Navigating directly to `/?audio=synth` (bare path, zero clicks) renders `.jiwa-sheet` with `>= 60` visible `.jiwa-page svg g.note` elements, displays *"Ode to Joy"* / *"Ludwig van Beethoven"*, removes `.jiwa-boot-loader` after mount, and has zero *"Abide With Me"* text anywhere in the DOM.
2. **Lazy Chunk Boundary & Repeat-Visit Cache Persistence:**
   - Tracking `page.on("request")` against the built `vite preview` bundle (`web/dist/assets/`):
     - Initial boot on `/` fetches **0** `agent-*.js`, `share-stem-*.js`, `timbre-*.js`, or `modals-*.js` chunks; invoking one or more studio panels/modals loads its corresponding lazy chunk on demand.
     - Opening a `#s=` rehearsal link on Mobile (`390×844`) fetches **0** `arrange-*.js` or `agent-*.js` chunks.
     - After first load, `caches.open("jiwa-immutable-assets-v1")` contains version-hashed `jiwa-core.wasm?v=` and `ode-to-joy.jiwa.json?v=` entries, and a reload in the same browser context renders the score cleanly with zero HTTP `>= 400` / console / page errors.
3. **Dual-Viewport Parity (`Desktop 1440×900` & `Mobile 390×844`):**
   - **Desktop (`1440×900`):** Header height `<= 40px` (`<= 6` control groups), `scrollWidth <= innerWidth + 1`, valid non-zero SVG note `boundingBox()`, and interactive smoke (create/edit note + `Space` playback toggle) with zero errors.
   - **Mobile (`390×844`):** Header height `<= 40px`, `scrollWidth <= innerWidth + 1`, valid non-zero SVG note `boundingBox()`, **0** visible `[data-testid="arrange-left-dock"]`, `[data-testid="arrange-right-inspector"]`, or agent modal nodes, and mobile `.jiwa-rehearse-dock` controls meeting `>= 44px` tap-target dimensions.
4. **Oracle Gate:**
   - `npx playwright test e2e/fast-boot-and-secular-demo.spec.ts --reporter=list` passes in `web/`.
   - `./scripts/goal-fast-boot-secular-demo-oracle.sh` exits `0` with `checks=7/7`, `BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type fast`**: Single cohesive E2E verification slice (`web/e2e/fast-boot-and-secular-demo.spec.ts`) with at most minimal responsive/shell bugfixes if uncovered. Zero `pkg/core/`, `contracts/`, or `ports.ts` changes.
- **`dev_needed: true` | `fe_needed: true`**: Requires authoring the Playwright E2E spec and verifying against `vite preview` + full oracle.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater; this is a stateless verification suite with no new lifecycles or approval state machines.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/playwright.config.ts`, `web/dist/assets/`, `web/src/styles/editor.css`, and `scripts/goal-verify.sh` surfaced **four concrete E2E hazards** to prevent flakiness or false positives:

1. **Production Chunk Names vs. Dev Server (`web/playwright.config.ts` & `web/dist/assets/`):**
   - *Empirical finding:* `web/playwright.config.ts` runs `npm run preview` (`http://127.0.0.1:4173`), serving the built `web/dist/assets/` chunks: `index-*.js`, `editor-domain-*.js`, `engraver-*.js`, `playback-*.js`, `contracts-*.js`, plus lazy chunks `arrange-*.js`, `agent-*.js`, `share-stem-*.js`, `timbre-*.js`, `modals-*.js`.
   - *Decision:* Assert lazy-chunk isolation directly against these built chunk filename patterns (`/\/assets\/(agent|share-stem|timbre|modals)-.*\.js/` on `/` and `/\/assets\/(arrange|agent)-.*\.js/` on mobile `#s=` rehearsal links), and ensure `npm --prefix web run build` is current before running Playwright.
2. **Headless Audio & Sample Network Noise:**
   - *Empirical finding:* `scripts/goal-verify.sh` appends `?audio=synth` to avoid headless Chromium WebAudio/studio-sample timing noise.
   - *Decision:* Use `/?audio=synth` (and `#s=...` with `?audio=synth`) in E2E tests where playback is exercised, while still verifying bare `/` auto-load with zero extra clicks.
3. **Header Height Tightness (`40px` Charter vs. `44px` `goal-verify.sh`):**
   - *Empirical finding:* `editor.css` sets `.jiwa-header { max-height: 40px; }`, Charter §5 specifies `<= 40px` (`<= 6` control groups), while `goal-verify.sh` allows `<= 44px`.
   - *Decision:* Assert `headerBox.height <= 40` in `fast-boot-and-secular-demo.spec.ts` so both the stricter Charter bar and `goal-verify.sh` are guaranteed.
4. **Service Worker & Cache API Determinism in Playwright:**
   - *Empirical finding:* Playwright browser contexts allow Service Workers by default on `127.0.0.1`, and `assetCache.ts` writes directly to `caches.open("jiwa-immutable-assets-v1")` even before `sw.js` claims the page.
   - *Decision:* Verify Cache API population via `page.evaluate(() => caches.open("jiwa-immutable-assets-v1").then(c => c.keys().then(ks => ks.map(k => k.url))))` on first load and confirm clean reload in the same context, rather than brittlely racing SW `controllerchange` on the very first navigation.

---

## Nominated Research Council Experts

`nominated_personas: ["playwright-e2e-and-network-verification-engineer", "mobile-responsive-and-layout-architect", "qa-verification-engineer"]`

1. **`playwright-e2e-and-network-verification-engineer`**: Reviews `web/e2e/fast-boot-and-secular-demo.spec.ts` for deterministic selectors, network request interception for lazy chunks (`agent-`, `arrange-`, `share-stem-`, `timbre-`, `modals-`), Cache API / reload verification, and zero-flake execution under `vite preview`.
2. **`mobile-responsive-and-layout-architect`**: Audits Desktop (`1440×900`) and Mobile (`390×844`) parity assertions (header `<= 40px`, zero horizontal overflow, mobile Arrange-dock airgap, `>= 44px` touch targets) and reviews any minimal `editor.css` / `editorShell.ts` fix if surfaced.
3. **`qa-verification-engineer`**: Verifies full oracle alignment (`7/7`, `BIZWF_ORACLE_METRIC=100.0`), zero regressions in `typecheck`/`test`/`build` (preserving the `<= 160 KB` raw / `<= 60 KB` gzipped entry bundle budget and 15-interface `ports.ts` ISP invariant), and parity with `scripts/goal-verify.sh`.
