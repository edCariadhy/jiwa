# 05b. Implementation Task DAG — `core` (`fast-boot-secular-demo-and-dual-viewport-e2e`)

> **Epic:** `fast-boot-secular-demo-and-dual-viewport-e2e` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 4 of 4, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/e2e/fast-boot-and-secular-demo.spec.ts` (plus strictly conditional minimal surgical fixes in `web/src/editor/adapters/editorShell.ts` and/or `web/src/styles/editor.css` **only** if Playwright exposes a genuine dual-viewport layout, overflow, header-height, or lazy-load defect)  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `web/public/demos/**`, `web/public/sw.js`, `web/public/jiwa-core.wasm`, `web/vite.config.ts`, `web/index.html`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`FBSD-01`** | Auto-Load Secular *"Ode to Joy"* Demo, Boot-Loader Clearance & Lazy Studio Chunk E2E | `[]` | Create `web/e2e/fast-boot-and-secular-demo.spec.ts` with a shared offline + HTTP `>= 400` + Vite asset-chunk request harness (`attachOfflineGuard`). Verify bare `/` auto-loads the 16-bar SATB Beethoven *"Ode to Joy"* score (`>= 60` positive-bbox SVG `g.note` elements, `>= 16` `g.measure` elements, zero extra clicks, `.jiwa-boot-loader` removed, zero *"Abide With Me"* text), and verify initial `/` boot fetches **0** `agent-*.js`, `share-stem-*.js`, `timbre-*.js`, or `modals-*.js` chunks while each loads on demand when invoked. |
| **`FBSD-02`** | Repeat-Visit Cache API + Service Worker Persistence & Mobile `#s=` Zero-Arrange/Agent Chunk Isolation | `["FBSD-01"]` | Extend `web/e2e/fast-boot-and-secular-demo.spec.ts` with (a) first-load + SW-controlled reload verification of `caches.open("jiwa-immutable-assets-v1")` containing version-hashed `jiwa-core.wasm?v=` and `demos/ode-to-joy.jiwa.json?v=` with clean repeat-visit render, and (b) cold-context Mobile (`390×844`) `#s=` rehearsal link E2E verifying **0** `arrange-*.js` / `agent-*.js` / `share-stem-*.js` / `timbre-*.js` / `modals-*.js` fetches, **0** visible Arrange/Agent DOM nodes, header `<= 40px` (`<= 6` control groups), zero horizontal overflow, and `>= 44px` mobile Rehearse tap targets. |
| **`FBSD-03`** | Dual-Viewport Parity (`Desktop 1440×900` Interactive Smoke + `Mobile 390×844` Bare-URL Rehearse Parity) & Conditional Surgical Fix Gate | `["FBSD-02"]` | Complete `web/e2e/fast-boot-and-secular-demo.spec.ts` with Desktop (`1440×900`) interactive editing + playback smoke (matching `scripts/goal-verify.sh`) and Mobile (`390×844`) bare-URL (`/?audio=synth`) auto-load + Rehearse dock parity checks (`header <= 40px`, `<= 6` control groups, `scrollWidth <= innerWidth + 1`, positive-bbox SVG notes, `0` visible Arrange/Agent nodes, `>= 44px` tap targets). Apply minimal surgical fix in `editor.css` / `editorShell.ts` **only** if Playwright exposes a real defect. |
| **`FBSD-04`** | Full Regression, Bundle Budget, Ontology, Charter Path Guardrail & 7/7 Goal Oracle Gate | `["FBSD-03"]` | Run `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`, `bizwf ontology check`, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` asserting `checks=7/7`, `threshold_ok=True`, `BIZWF_ORACLE_METRIC=100.0`; restore `web/public/jiwa-core.wasm` if dirtied by Check 1 and verify zero Forbidden/Protected/out-of-scope diffs. |

```mermaid
flowchart LR
  FBSD01["FBSD-01: Auto-Load Demo, Boot Loader & Lazy Chunk E2E"]
  FBSD02["FBSD-02: Cache API/SW Reload & Mobile #s= Zero-Chunk E2E"]
  FBSD03["FBSD-03: Dual-Viewport Parity (1440x900 & 390x844) + Fix Gate"]
  FBSD04["FBSD-04: Regression, Ontology, Path Guardrails & 7/7 Oracle"]

  FBSD01 --> FBSD02 --> FBSD03 --> FBSD04
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **Charter Path Guardrails (Hard Proof Gate):**
   - **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/public/demos/**`, `web/public/sw.js`, `web/vite.config.ts`, `web/index.html`, `docs/epics/**`.
   - **Forbidden / Protected Paths (Zero-Touch):** `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.
   - Note that Check 1 of `./scripts/goal-fast-boot-secular-demo-oracle.sh` copies a freshly built `jiwa-core.wasm` to `web/public/jiwa-core.wasm` — always run `git checkout -- web/public/jiwa-core.wasm` afterward so the worktree carries zero accidental binary diff.
2. **Locked Contracts & Bundle Budget Preservation:**
   - Do **not** modify `web/src/editor/domain/ports.ts` (locked at exactly 15 `export interface` declarations, `<= 4` methods each) or `web/src/contracts/**`.
   - Preserve `web/dist/assets/index-*.js` strictly within `<= 160 KB` raw (`163,840 B`) and `<= 60 KB` gzipped (`61,440 B`), with `>= 4` split JS chunks and zero statically inlined `Abide With Me` / `W. H. Monk` content.
   - Preserve `docs/ontology.cue` boundaries (`bizwf ontology check` exits `0`).
3. **Production Build Before Playwright (`vite preview`):**
   - `web/playwright.config.ts` serves the compiled bundle via `npm run preview` (`http://127.0.0.1:4173`) from `web/dist/assets/`.
   - Always run `npm --prefix web run build` before invoking `npx playwright test e2e/fast-boot-and-secular-demo.spec.ts` so network chunk assertions (`agent-*.js`, `arrange-*.js`, `share-stem-*.js`, `timbre-*.js`, `modals-*.js`) reflect the latest bundle.
4. **Cache API & Service Worker Determinism (`assetCache.ts` + `sw.js`):**
   - On the **first** navigation in a fresh context, `BrowserWasmLoader` (`ImmutableAssetCache`) and `VerovioWasmLoader` write `jiwa-core.wasm?v=<hash>` and `verovio-wasm.wasm?v=<hash>` directly into `caches.open("jiwa-immutable-assets-v1")`.
   - `CachedDemoLoader` (`web/src/editor/adapters/demoLoader.ts`) fetches `demos/ode-to-joy.jiwa.json?v=<hash>` via `fetch()` in parallel with WASM init before `ServiceWorkerRegistrar` registers `./sw.js` on `window.load`. Therefore, `demos/ode-to-joy.jiwa.json?v=<hash>` enters `jiwa-immutable-assets-v1` once `./sw.js` activates (`navigator.serviceWorker.ready` + `clients.claim()`) and handles the controlled reload.
   - Do **not** race `ode-to-joy.jiwa.json?v=` in `jiwa-immutable-assets-v1` before SW activation; instead assert `jiwa-core.wasm?v=` on first load, await `navigator.serviceWorker.ready`, reload in the same context, and then assert both `jiwa-core.wasm?v=` and `ode-to-joy.jiwa.json?v=` in `jiwa-immutable-assets-v1` plus a clean repeat-visit render.
5. **E2E Craft & Anti-Flake Rules (`coding-ontology/v1` + `AGENTS.md` §3):**
   - Keep test helpers modular and cohesive (`<= 50 LOC` per helper, flat guard clauses, `nesting <= 3`, file `<= 500 LOC`).
   - Wrap every Playwright page with `attachOfflineGuard(page)` (`./helpers/offlineHarness`) **and** an HTTP `>= 400` response collector so zero external CDN requests, HTTP errors, `console.error`, or `pageerror` pass silently.
   - Assert real rendered musical SVG content (`>= 60` visible `.jiwa-page svg g.note` elements with positive `boundingBox()`, score header title/composer), never just container visibility.
   - Use `?audio=synth` whenever playback is triggered (matching `scripts/goal-verify.sh`), and verify literal bare `/` (zero query params, zero extra clicks) for initial auto-load.
   - Enforce the stricter Charter header height bar (`headerBox.height <= 40` and `.jiwa-header .jiwa-header-control` count `<= 6`) on both Desktop (`1440×900`) and Mobile (`390×844`).

---

## 3. Detailed Vertical Tasks

### `FBSD-01` — Auto-Load Secular *"Ode to Joy"* Demo, Boot-Loader Clearance & Lazy Studio Chunk E2E
- **`deps`:** `[]`
- **`blast_radius`:** `web/e2e/fast-boot-and-secular-demo.spec.ts` (new file).
- **Implementation Requirements:**
  1. **Shared Session, Error & Chunk-Request Harness (top of `web/e2e/fast-boot-and-secular-demo.spec.ts`):**
     - Implement a small, cohesive helper (`attachTrackedSession(page)`):
       - Attaches `attachOfflineGuard(page)` from `./helpers/offlineHarness`.
       - Collects HTTP `>= 400` responses into `httpErrors: string[]`.
       - Collects requested built JS chunk filenames matching `/\/assets\/([^/?]+\.js)(?:\?|$)/` into `requestedChunks: string[]` (using `page.on("request", ...)`).
       - Exposes `hasChunk(prefix: string): boolean` (e.g., `hasChunk("agent-")` matches `/^agent-[^/]+\.js$/`), `getChunks(): readonly string[]`, and `assertZeroErrors()` (asserting both `offlineGuard.assertZeroErrors()` and `expect(httpErrors).toEqual([])`).
     - Implement reusable assertion helpers (`<= 50 LOC` each):
       - `waitForOdeToJoyReady(page)`: waits for `.jiwa-sheet` visible, `.jiwa-boot-loader` detached (`count() === 0`), `[data-testid="score-header-title"]` text `"Ode to Joy"`, `[data-testid="score-header-composer"]` text `"Ludwig van Beethoven"`, and `>= 60` `.jiwa-page svg g.note` elements visible.
       - `assertHeaderAndNoOverflow(page)`: asserts `.jiwa-header` `boundingBox().height <= 40`, `.jiwa-header .jiwa-header-control` count `<= 6`, and `document.documentElement.scrollWidth <= window.innerWidth + 1`.
       - `assertPositiveNoteBBoxes(page)`: asserts first and last `.jiwa-page svg g.note` elements have non-null `boundingBox()` with `width > 0 && height > 0`.
  2. **Test 1 — Bare `/` Direct Auto-Load of 16-Bar Secular *"Ode to Joy"* Demo & Boot-Loader Clearance:**
     - Viewport `1440×900`, attach tracked session, navigate directly to `"/"` (zero query params, zero hash, zero clicks).
     - Run `waitForOdeToJoyReady(page)` and `assertPositiveNoteBBoxes(page)`.
     - Assert `[data-testid="hero-screen"]` count is `0` (no 1-bar landing barrier).
     - Assert `.jiwa-page svg g.measure` count is `>= 16`.
     - Assert `document.body.innerText` does **not** match `/Abide With Me/i` or `/W\. H\. Monk/i`.
     - Call `session.assertZeroErrors()`.
  3. **Test 2 — Lazy Studio Chunk Isolation on Initial `/` Boot & On-Demand Loading:**
     - Fresh page at `1440×900`, attach tracked session, navigate directly to `"/?audio=synth"`, wait for `waitForOdeToJoyReady(page)`.
     - Assert initial boot fetched **0** lazy studio chunks:
       - `expect(session.hasChunk("agent-")).toBe(false)`
       - `expect(session.hasChunk("share-stem-")).toBe(false)`
       - `expect(session.hasChunk("timbre-")).toBe(false)`
       - `expect(session.hasChunk("modals-")).toBe(false)`
     - Trigger each studio panel/modal on demand and verify its chunk fetches cleanly and mounts its UI:
       - Click `[data-testid="timbre-trigger"]` -> expect `[data-testid="timbre-panel"]` visible and `session.hasChunk("timbre-")` is `true` -> click `[data-testid="timbre-close-btn"]`.
       - Click `[data-testid="share-trigger"]` -> expect `[data-testid="share-sheet"]` visible and `session.hasChunk("share-stem-")` is `true` -> click `[data-testid="share-copy-full"]` -> expect `[data-testid="share-last-link"]` visible with `data-url` containing `#s=` -> click `[data-testid="share-close-btn"]`.
       - Click `[data-testid="agent-bridge-btn"]` -> expect `[data-testid="agent-modal"]` visible and `session.hasChunk("agent-")` is `true` -> click `[data-testid="agent-modal-close-btn"]`.
       - Click `button[title="Keyboard Shortcuts"]` -> expect `.jiwa-modal` visible and `session.hasChunk("modals-")` is `true` -> press `Escape`.
     - Call `session.assertZeroErrors()`.
- **`oracle`:**
  ```bash
  npm --prefix web run build && \
  npx --prefix web playwright test e2e/fast-boot-and-secular-demo.spec.ts --reporter=list
  ```
- **`done_when`:** `web/e2e/fast-boot-and-secular-demo.spec.ts` exists, passes Tests 1 and 2 deterministically against the freshly built `vite preview` bundle with zero console/page/HTTP errors.

---

### `FBSD-02` — Repeat-Visit Cache API + Service Worker Persistence & Mobile `#s=` Zero-Arrange/Agent Chunk Isolation
- **`deps`:** `["FBSD-01"]`
- **`blast_radius`:** `web/e2e/fast-boot-and-secular-demo.spec.ts`.
- **Implementation Requirements:**
  1. **Test 3 — Immutable Cache API (`jiwa-immutable-assets-v1`) & Service Worker Repeat-Visit Persistence:**
     - Viewport `1440×900`, attach tracked session, navigate to `"/?audio=synth"`, wait for `waitForOdeToJoyReady(page)`.
     - Poll `caches.open("jiwa-immutable-assets-v1").then(c => c.keys().then(ks => ks.map(k => k.url)))` via `expect.poll(...)` to confirm first-load Cache API population of version-hashed `jiwa-core.wasm?v=` (matching `/\/jiwa-core\.wasm\?v=(?!dev$)[0-9a-zA-Z_-]+/`) and `verovio-wasm.wasm?v=`.
     - Await Service Worker registration and activation in the page:
       ```ts
       await page.evaluate(async () => {
         if ("serviceWorker" in navigator) {
           await navigator.serviceWorker.ready;
         }
       });
       ```
     - Reload the page (`await page.reload()`) in the same browser context (so `sw.js` controls the navigation and intercepts `demos/ode-to-joy.jiwa.json?v=`), then run `waitForOdeToJoyReady(page)` and `assertPositiveNoteBBoxes(page)`.
     - Poll `caches.open("jiwa-immutable-assets-v1")` keys to confirm **both**:
       - version-hashed `jiwa-core.wasm?v=` (non-empty, non-`dev`)
       - version-hashed `demos/ode-to-joy.jiwa.json?v=` (matching `/\/demos\/ode-to-joy\.jiwa\.json\?v=(?!dev$)[0-9a-zA-Z_-]+/`)
     - Perform a second repeat-visit `await page.reload()` in the same context and verify `waitForOdeToJoyReady(page)` succeeds cleanly with `session.assertZeroErrors()`.
  2. **Test 4 — Mobile (`390×844`) `#s=` Rehearsal Link Fetches Zero Arrange/Agent Chunks & Enforces Mobile Airgap:**
     - In a short-lived setup page (or `browser.newContext({ viewport: { width: 1440, height: 900 } })`), load `"/?audio=synth"`, open `[data-testid="share-trigger"]`, click `[data-testid="share-copy-full"]`, extract the `#s=...` hash from `[data-testid="share-last-link"]`'s `data-url` attribute, and close that setup context.
     - Create a **fresh cold context** at Mobile viewport (`{ width: 390, height: 844 }`), open a new page, attach tracked session, and navigate to `"/?audio=synth" + rehearsalHash`.
     - Wait for `.jiwa-rehearse-dock` visible, `.jiwa-boot-loader` removed (`count() === 0`), and `>= 60` visible `.jiwa-page svg g.note` elements.
     - Assert **zero** Arrange, Agent, or other lazy studio chunks were requested:
       - `expect(session.hasChunk("arrange-")).toBe(false)`
       - `expect(session.hasChunk("agent-")).toBe(false)`
       - `expect(session.hasChunk("share-stem-")).toBe(false)`
       - `expect(session.hasChunk("timbre-")).toBe(false)`
       - `expect(session.hasChunk("modals-")).toBe(false)`
     - Assert **zero** visible Arrange/Agent DOM nodes:
       - `expect(page.locator('[data-testid="arrange-left-dock"]:visible, [data-testid="arrange-right-inspector"]:visible, [data-testid="agent-modal"]:visible')).toHaveCount(0)`
     - Assert `assertHeaderAndNoOverflow(page)` (`headerBox.height <= 40`, `.jiwa-header-control <= 6`, `scrollWidth <= innerWidth + 1`) and `assertPositiveNoteBBoxes(page)`.
     - Assert mobile `.jiwa-rehearse-dock .jiwa-mobile-tap` buttons: `count() >= 4`, every visible button has `boundingBox()` with `width >= 44 && height >= 44`.
     - Call `session.assertZeroErrors()` and close the mobile context in `finally`.
- **`oracle`:**
  ```bash
  npm --prefix web run build && \
  npx --prefix web playwright test e2e/fast-boot-and-secular-demo.spec.ts --reporter=list
  ```
- **`done_when`:** Tests 1–4 pass deterministically with zero console/page/HTTP errors, verifying `jiwa-immutable-assets-v1` persistence for both `jiwa-core.wasm?v=` and `ode-to-joy.jiwa.json?v=` and confirming cold-context mobile `#s=` rehearsal links download zero `arrange-*.js` or `agent-*.js` chunks.

---

### `FBSD-03` — Dual-Viewport Parity (`Desktop 1440×900` Interactive Smoke + `Mobile 390×844` Bare-URL Rehearse Parity) & Conditional Surgical Fix Gate
- **`deps`:** `["FBSD-02"]`
- **`blast_radius`:** `web/e2e/fast-boot-and-secular-demo.spec.ts` (and *strictly conditional* minimal fix in `web/src/editor/adapters/editorShell.ts` and/or `web/src/styles/editor.css` **only** if Playwright exposes a genuine dual-viewport defect).
- **Implementation Requirements:**
  1. **Test 5 — Desktop (`1440×900`) Parity & Interactive Editing + Playback Smoke (Parity with `scripts/goal-verify.sh`):**
     - Viewport `1440×900`, attach tracked session, navigate to `"/?audio=synth"`.
     - Run `waitForOdeToJoyReady(page)`, `assertHeaderAndNoOverflow(page)`, and `assertPositiveNoteBBoxes(page)`.
     - Exercise interactive editing and playback smoke:
       - Click `jiwa ▾` button -> click `.jiwa-dropdown-menu button` with text `"New: Single Melody"`.
       - Focus `.jiwa-sheet` -> press `"c"` -> wait for `.jiwa-page svg g.note` visible -> assert `count() >= 1` and positive `boundingBox()`.
       - Press `"Space"` -> assert `[data-control-group="transport"] button` has `aria-pressed="true"` -> wait `200ms` -> press `"Space"` -> assert `aria-pressed="false"`.
     - Call `session.assertZeroErrors()`.
  2. **Test 6 — Mobile (`390×844`) Bare-URL (`/`) Parity, Arrange-Dock Airgap & Rehearse Touch Targets:**
     - Viewport `390×844`, attach tracked session, navigate directly to `"/?audio=synth"` (bare path, zero extra clicks — mirrors `scripts/goal-verify.sh` mobile check).
     - Run `waitForOdeToJoyReady(page)`, `assertHeaderAndNoOverflow(page)`, and `assertPositiveNoteBBoxes(page)`.
     - Assert **zero** visible Arrange/Agent DOM nodes:
       - `expect(page.locator('[data-testid="arrange-left-dock"]:visible, [data-testid="arrange-right-inspector"]:visible, [data-testid="agent-modal"]:visible')).toHaveCount(0)`
     - Click the header `"Rehearse"` button (`page.getByRole("button", { name: /^Rehearse/ })`) -> assert `.jiwa-rehearse-dock` is visible, `document.documentElement.scrollWidth <= window.innerWidth + 1`, and every visible `.jiwa-rehearse-dock .jiwa-mobile-tap` button (`count() >= 4`) satisfies `width >= 44 && height >= 44`.
     - Call `session.assertZeroErrors()`.
  3. **Conditional Surgical Fix Rule:**
     - Keep `web/e2e/fast-boot-and-secular-demo.spec.ts <= 500 LOC`.
     - If any assertion in Tests 1–6 fails due to a real responsive/shell bug (e.g., mobile horizontal overflow `scrollWidth > innerWidth + 1`, `.jiwa-header` height `> 40px` at `390×844`, or a leaked visible Arrange node), apply the smallest targeted fix in `web/src/styles/editor.css` or `web/src/editor/adapters/editorShell.ts` (never weaken E2E assertions to force green, never touch `ports.ts` or break `index-*.js <= 160 KB` raw / `<= 60 KB` gzipped). If all 6 tests pass cleanly as-is, do **not** modify `editorShell.ts` or `editor.css`.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/e2e/fast-boot-and-secular-demo.spec.ts)" -le 500 && \
  npm --prefix web run build && \
  npx --prefix web playwright test e2e/fast-boot-and-secular-demo.spec.ts --reporter=list
  ```
- **`done_when`:** All 6 E2E tests in `web/e2e/fast-boot-and-secular-demo.spec.ts` (`<= 500 LOC`) pass deterministically across Desktop (`1440×900`) and Mobile (`390×844`) with zero console/page/HTTP errors and zero weakened assertions.

---

### `FBSD-04` — Full Regression, Bundle Budget, Ontology, Charter Path Guardrail & 7/7 Goal Oracle Gate
- **`deps`:** `["FBSD-03"]`
- **`blast_radius`:** Verification-only (zero source edits; validates all 7 Charter Pass Bar checks, `docs/ontology.cue`, `AGENTS.md`, and Charter Path Guardrails).
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`.
  - Run `bizwf ontology check` (`0` errors).
  - Run `./scripts/goal-fast-boot-secular-demo-oracle.sh` and verify exit `0` with:
    - `BIZWF_ORACLE_METRIC=100.0`
    - `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=7/7 threshold_ok=True`
  - Restore `web/public/jiwa-core.wasm` if dirtied by Check 1 (`git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true`).
  - Verify `git diff --name-only main` contains zero edits to any Forbidden, Protected, or out-of-scope path (`scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `pkg/core/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `web/src/editor/domain/ports.ts`, `web/public/jiwa-core.wasm`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  ./scripts/goal-fast-boot-secular-demo-oracle.sh | tee /tmp/fast-boot-oracle.out && \
  grep -q '^BIZWF_ORACLE_METRIC=100\.0$' /tmp/fast-boot-oracle.out && \
  grep -q '^FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=7/7 threshold_ok=True$' /tmp/fast-boot-oracle.out && \
  rm -f /tmp/fast-boot-oracle.out && \
  git checkout -- web/public/jiwa-core.wasm 2>/dev/null || true && \
  test -z "$(git diff --name-only main -- scripts/goal-fast-boot-secular-demo-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue pkg/core .bizwf/goals .github/workflows Makefile go.mod go.sum web/src/editor/domain/ports.ts web/public/jiwa-core.wasm)"
  ```
- **`done_when`:** Typecheck, unit tests, production build, `bizwf ontology check`, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` all exit `0` with `7/7` checks passing (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`), and zero Forbidden/Protected/out-of-scope files modified or dirty.
