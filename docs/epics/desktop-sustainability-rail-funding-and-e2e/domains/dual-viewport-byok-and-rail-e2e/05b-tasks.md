# 05b. Implementation Task DAG — `dual-viewport-byok-and-rail-e2e`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2 — Final)  
> **Bounded Domain:** `dual-viewport-byok-and-rail-e2e` (Execution Wave 2 — requires Wave 1 `oss-funding-and-rail-policy-ui` merged on `main`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Charter Allowed Paths:** `web/src/**`, `web/e2e/**`, `.github/FUNDING.yml`, `README.md`, `docs/epics/**`  
> **Wave 2 Exclusive Write Path:** `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/**` (owned by Epic 1 / Wave 1; zero edits in Wave 2 unless a verified Wave 2-blocked defect triggers an explicit escalate/fix), `.github/FUNDING.yml` (Wave 1), `README.md` (Wave 1), `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/workflows/**`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task DAG sequences Wave 2 delivery into five ordered, independently verifiable steps once Wave 1's funding hygiene and lazy desktop sustainability rail land on `main`. It first verifies Wave 1 preconditions and builds the pure WAV, geometry, and LIFO mock helpers in `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`, then implements Track A (desktop BYOK studio render and A/B audition) and Track B (desktop rail geometry, four-way physical zero-node airgap, and mobile `390x844` zero-overflow). It closes by running the full typecheck, Vitest, Vite build, ontology check, Playwright suite, Charter path audit, and frozen goal oracle at `6/6` (`100.0%`).

## At-a-Glance Snapshot

| Dimension | Execution Contract |
| :--- | :--- |
| **Total Tasks** | 5 ordered tasks (`DVRE-01` through `DVRE-05`) |
| **Wave 1 Prerequisite** | `.github/FUNDING.yml`, `README.md` (`## Support jiwa`), `sustainabilityRailPolicy.ts`, `desktopSustainabilityRailView.ts`, resize & sticky `#s=` merged on `main` |
| **Single Owned File** | `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (`<= 420` LOC, zero `any`, functions `<= 50` LOC) |
| **Critical E2E Invariants** | LIFO `bootSatbEditorOffline` -> `page.route`; `toHaveCount(0)` (never `toBeHidden()`); cold-boot fresh page for `#s=` |
| **Dual Viewports** | Desktop `1440x900` (+ live resize `1200/1279/1280/1440`) and Mobile `390x844` (`scrollWidth <= innerWidth + 1`) |
| **Final Exit Gate** | `./scripts/goal-byok-studio-and-sustainability-oracle.sh` exits `0` with `BIZWF_ORACLE_METRIC=100.0` (`checks=6/6`, `threshold_ok=True`) |

---

## Worked Execution Sequence

1. **Preconditions & pure helpers (`DVRE-01`):** Confirm Wave 1 merged on `main` (escalate via `bizwf block` if missing) and scaffold `Pcm16WavFixture`, `ViewportBoundingBox`, `DisjointFromSheetSpec`, `NoAdNetworkScriptSpec`, `ByokMockRouteHandler`, and `PageFailureCollector` in `web/e2e/byok-studio-render-and-desktop-rail.spec.ts`.
2. **Track A — BYOK Studio Render (`DVRE-02`):** Implement the `1440x900` desktop BYOK render & A/B audition test proving fail-closed empty/missing-key validation (`0` hits), LIFO route interception, header-only auth, outbound `RIFF/WAVE` stem bytes, `"Studio Audio Ready"`, and mutually exclusive `aria-pressed` A/B switching.
3. **Track B Desktop — Rail Geometry & 3 Desktop Airgaps (`DVRE-03`):** Implement the `1440x900` rail visibility, `.jiwa-sheet` disjointness, `.jiwa-header <= 40px`, `0` ad scripts, Studio Home `0`-node, Rehearse `0`-node, live resize `1200/1279/1280/1440`, and fresh-page cold-boot `#s=` + `Edit copy` sticky `0`-node assertions.
4. **Track B Mobile — `390x844` Airgap & Overflow (`DVRE-04`):** Implement the `390x844` mobile test covering both the Alto `#s=` shared rehearsal link and standard `hero-open-score-btn` boot with `toHaveCount(0)` rail nodes, `0` ad scripts, `scrollWidth <= innerWidth + 1`, and zero console/page/HTTP errors.
5. **Final `6/6` Gate (`DVRE-05`):** Rebuild `web/dist` (`npm --prefix web run build` — Playwright runs against `npm run preview`), run typecheck, Vitest, ontology check, Playwright spec, Charter path diff audit, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`6/6` = `100.0%`).

---

## 1. Execution Order & Dependency DAG Summary

| Task | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`DVRE-01`** | Verify Wave 1 Preconditions & Scaffold Pure E2E Helpers | `[]` | Confirm Wave 1 merged; scaffold `Pcm16WavFixture`, `ViewportBoundingBox`, specs, `ByokMockRouteHandler`, `PageFailureCollector` |
| **`DVRE-02`** | Track A: Desktop (`1440x900`) BYOK Studio Render & A/B Audition (`AC-8`) | `["DVRE-01"]` | Fail-closed validation (`0` hits), LIFO mock wire/WAV assertions, `"Studio Audio Ready"`, A/B `aria-pressed` switching |
| **`DVRE-03`** | Track B (Desktop): Rail Geometry & Rehearse / Resize / Sticky `#s=` Airgap (`AC-9`) | `["DVRE-02"]` | Disjoint `.jiwa-sheet`, `.jiwa-header <= 40px`, `0` ad scripts, Studio Home + Rehearse + resize + fresh-page `#s=` + `Edit copy` `toHaveCount(0)` |
| **`DVRE-04`** | Track B (Mobile): `390x844` Shared `#s=` & Demo Zero-Node Airgap (`AC-9`) | `["DVRE-03"]` | Mobile `390x844` `#s=` + demo boot: rendered SVG notes, `toHaveCount(0)`, `0` ad scripts, `scrollWidth <= innerWidth + 1` |
| **`DVRE-05`** | Full Verification, Charter Audit & `6/6` (`100.0%`) Frozen Goal Oracle (`AC-10`) | `["DVRE-04"]` | `typecheck`, `test`, `build`, `ontology check`, Playwright spec, Charter diff audit, `goal-byok-studio-and-sustainability-oracle.sh` (`6/6`) |

---

## 2. Shared Architectural & Craft Guardrails

1. **Wave 1 Precondition Gate:** Before writing `DVRE-01`, verify `.github/FUNDING.yml`, `web/src/editor/domain/sustainabilityRailPolicy.ts`, and `web/src/editor/adapters/desktopSustainabilityRailView.ts` exist on the current branch. If any Wave 1 deliverable is missing, **halt immediately** and run `bizwf block --epic desktop-sustainability-rail-funding-and-e2e --artifact software --domain dual-viewport-byok-and-rail-e2e --reason "Waiting for Wave 1 oss-funding-and-rail-policy-ui to merge on main"`.
2. **Fresh Production Build Before Playwright:** `web/playwright.config.ts` serves `npm run preview` (`web/dist`). Always run `npm --prefix web run build` before executing `npx --prefix web playwright test ...` so Playwright tests the exact compiled Wave 1 bundle.
3. **Hard Anti-Flake & Anti-Weakened-Oracle Rules:**
   - Never use `toBeHidden()` for airgap checks; always use `await expect(rail).toHaveCount(0)`.
   - Never register `page.route("https://mock-studio-render.test/**", ...)` before `bootSatbEditorOffline(...)`; always register it **after** to respect Playwright LIFO route matching.
   - Never test `#s=` sticky airgap via same-document hashchange on `/?audio=synth`; always open a fresh page (`context.newPage()`) with `bootSatbEditorOffline(sharedPage, "?audio=synth", hash)` and close auxiliary pages in `finally`.
   - Always assert real rendered musical SVG content (`.jiwa-page svg g.note` count `> 0`) after real user entry (`hero-open-score-btn` or `#s=` link).
4. **Craft Ceilings (`coding-ontology/v1`):** Keep `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` `<= 420` LOC, every function `<= 50` LOC, nesting `<= 3`, zero `any`, zero `waitForTimeout` arbitrary sleeps (use deterministic `expect` / `expect.poll` / `waitFor`).
5. **Charter Path Lock:** Touch only `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (and epic tracking docs as required by workflow). Never edit `pkg/core/**`, `web/src/**`, `web/vite.config.ts`, `web/index.html`, `docs/ontology.cue`, `.github/workflows/**`, or frozen oracle scripts.

---

## 3. Detailed Task Specifications

### `DVRE-01` — Verify Wave 1 Preconditions & Scaffold Pure E2E Helpers

- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (create — pure Value Objects, Specifications, and Playwright route/error adapters)
- **Implementation Requirements:**
  - Verify Wave 1 deliverables exist on disk (`.github/FUNDING.yml`, `README.md` containing `## Support jiwa`, `web/src/editor/domain/sustainabilityRailPolicy.ts`, `web/src/editor/adapters/desktopSustainabilityRailView.ts`). If missing, stop and run `bizwf block`.
  - Create `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` with:
    - Synthetic constants: `MOCK_BYOK_URL_PATTERN = "https://mock-studio-render.test/**"`, `MOCK_BYOK_ENDPOINT = "https://mock-studio-render.test/v1/render"`, `SYNTHETIC_BYOK_KEY = "test-byok-key-9f8e7d6c"`, `SYNTHETIC_STYLE_PROMPT = "Warm cathedral chamber choir with subtle hall reverb and legato phrasing"`.
    - `Pcm16WavFixture`:
      - `static createSilent(durationSamples = 2205, sampleRate = 22050): Uint8Array` building a valid `44 + durationSamples * 2` (`4454`-byte) PCM16 mono WAV (`RIFF`, `WAVE`, `fmt `, `data`) that decodes cleanly in headless Chromium `<audio>`.
      - `static parseOutboundDataUri(payload: unknown): Pcm16WavFixture` extracting `body.input?.audio ?? body.audio_url ?? body.audio_data_uri`, validating the `"data:audio/wav;base64,"` prefix, decoding base64 via `Buffer.from(..., "base64")`, and asserting `byteLength >= 44`, bytes `0..3 === "RIFF"`, and bytes `8..11 === "WAVE"`.
      - `isValidPcm16Header(): boolean` and `readonly byteLength: number`.
    - `ViewportBoundingBox` (validates non-null positive `width`/`height`, exposes `left`, `top`, `right`, `bottom`, `isHeightWithin(maxPx)`).
    - `DisjointFromSheetSpec` (`isSatisfiedBy({ rail, sheet, tolerancePx })`) and `NoAdNetworkScriptSpec` (`isSatisfiedBy(scriptSignals)` checking `/googlesyndication|doubleclick|pagead2/i`).
    - `ByokMockRouteHandler` implementing `ByokMockController` (`install`, `getHitCount`, `getCapturedRequests`) verifying `POST`, non-empty `Authorization` header, `!url.includes(SYNTHETIC_BYOK_KEY)`, and `Pcm16WavFixture.parseOutboundDataUri(...)`, fulfilling `200 OK` `Content-Type: audio/wav` with `Buffer.from(Pcm16WavFixture.createSilent())`.
    - `PageFailureCollector` wrapping `bootSatbEditorOffline` + HTTP `>= 400` response collection with `assertClean()`.
    - Small DOM action helpers: `openOdeToJoyFromHome(page)` (clicks `hero-open-score-btn`, asserts `score-header-title` is `"Ode to Joy"` and `.jiwa-page svg g.note` count `>= 20`), `assertZeroAdScripts(page)` (queries all `document.querySelectorAll("script")` `src` + `textContent` and evaluates `NoAdNetworkScriptSpec`), and `generateAltoSharedHash(page)` (clicks `share-trigger` -> `share-copy-part-alto` -> extracts `#s=...` from `share-last-link[data-url]`).
- **`oracle`:**
  ```bash
  test -s .github/FUNDING.yml \
    && test -f web/src/editor/domain/sustainabilityRailPolicy.ts \
    && test -f web/src/editor/adapters/desktopSustainabilityRailView.ts \
    && npm --prefix web run typecheck
  ```
- **`done_when`:** Wave 1 preconditions are verified on disk and `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` compiles cleanly under `npm --prefix web run typecheck` with all pure Value Objects, Specifications, and route/failure adapters in place.

---

### `DVRE-02` — Track A: Desktop (`1440x900`) BYOK Studio Render & A/B Audition (`AC-8`)

- **`deps`:** `["DVRE-01"]`
- **`blast_radius`:**
  - `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (modify — add Track A Playwright test)
- **Implementation Requirements:**
  - Add `test("Desktop 1440x900: BYOK Studio Render fail-closed validation, WAV wire check, and A/B audition", ...)`:
    1. Set viewport `1440x900`.
    2. Initialize `PageFailureCollector` via `bootSatbEditorOffline(page, "?audio=synth")` **first**, then call `await mockByok.install(page)` **after** (LIFO ordering).
    3. Call `openOdeToJoyFromHome(page)` (real user entry via `hero-open-score-btn`, verifying `"Ode to Joy"` and `.jiwa-page svg g.note` count `>= 20`).
    4. Click `[data-testid="inspector-tab-studio-render"]` and verify `[data-testid="studio-render-panel"]` is visible.
    5. **Fail-closed check 1 (empty form):** Click `[data-testid="studio-render-btn"]` -> assert `[data-testid="studio-render-error"]` is visible and non-empty, and `mockByok.getHitCount() === 0`.
    6. **Fail-closed check 2 (missing API key):** Fill `studio-render-endpoint` with `MOCK_BYOK_ENDPOINT` and `studio-render-prompt` with `SYNTHETIC_STYLE_PROMPT` (leaving `studio-render-key` empty), click `studio-render-btn` -> assert `studio-render-error` is visible and `mockByok.getHitCount() === 0`.
    7. **Valid BYOK render:** Fill `studio-render-key` with `SYNTHETIC_BYOK_KEY` and click `studio-render-btn`.
    8. Assert `[data-testid="studio-render-status"]` contains `"Studio Audio Ready"` (`timeout: 15_000`) and `[data-testid="studio-render-error"]` is hidden.
    9. Assert `mockByok.getHitCount() === 1`, captured request had non-empty `authorization`, `!url.includes(SYNTHETIC_BYOK_KEY)`, and `wavByteLength >= 44`.
    10. **A/B Audition switching:** Assert `[data-testid="studio-render-track-studio"]` is enabled. Click `studio-render-track-studio` -> assert `aria-pressed="true"` on `studio-render-track-studio` and `aria-pressed="false"` on `studio-render-track-score`. Click `studio-render-play-btn` cleanly. Then click `studio-render-track-score` -> assert `aria-pressed="true"` on `studio-render-track-score` and `aria-pressed="false"` on `studio-render-track-studio`. Trigger `studio-render-play-btn` and stop playback cleanly before test exit.
    11. Call `collector.assertClean()` (`0` console errors, `0` page errors, `0` HTTP `>= 400`, `0` blocked external requests).
- **`oracle`:**
  ```bash
  npm --prefix web run build && npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts -g "BYOK Studio Render" --reporter=list
  ```
- **`done_when`:** Track A passes deterministically offline in Playwright with `0` console, page, HTTP, or network errors and proves `AC-8` end-to-end.

---

### `DVRE-03` — Track B (Desktop): Rail Geometry & Rehearse / Resize / Sticky `#s=` Airgap (`AC-9`)

- **`deps`:** `["DVRE-02"]`
- **`blast_radius`:**
  - `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (modify — add Track B Desktop Playwright test)
- **Implementation Requirements:**
  - Add `test("Desktop 1440x900: sustainability rail geometry, header budget, zero ad scripts, and Rehearse / resize / sticky #s= airgap", ...)`:
    1. Set viewport `1440x900` and boot offline via `PageFailureCollector` (`/?audio=synth`).
    2. Assert `[data-testid="desktop-sustainability-rail"]` has `toHaveCount(0)` on Studio Home (`score === null`).
    3. Call `openOdeToJoyFromHome(page)`.
    4. **Eligible desktop Arrange assertions:**
       - `const rail = page.getByTestId("desktop-sustainability-rail");`
       - `await expect(rail).toHaveCount(1);` and `await expect(rail).toBeVisible();`
       - Measure `ViewportBoundingBox.from(await rail.boundingBox(), "rail")` and `ViewportBoundingBox.from(await page.locator(".jiwa-sheet").boundingBox(), "sheet")`, asserting `DisjointFromSheetSpec.isSatisfiedBy({ rail, sheet, tolerancePx: 1 }) === true`.
       - Measure `.jiwa-header` via `ViewportBoundingBox.from(...)` and assert `headerBox.isHeightWithin(40) === true`.
       - Call `await assertZeroAdScripts(page)`.
    5. **Airgap 1 — Desktop Rehearse (`1440x900`):**
       - Click `page.getByRole("button", { name: "Rehearse", exact: true })`.
       - Assert `.jiwa-rehearse-dock` is visible AND `await expect(rail).toHaveCount(0)`.
       - Click `page.getByRole("button", { name: "Arrange", exact: true })` -> assert `await expect(rail).toHaveCount(1)` and visible.
    6. **Airgap 2 — Live Viewport Resize (`1200x900`, `1279x900`, `1280x900`, `1440x900`):**
       - `await page.setViewportSize({ width: 1200, height: 900 });` -> `await expect(rail).toHaveCount(0);`
       - `await page.setViewportSize({ width: 1279, height: 900 });` -> `await expect(rail).toHaveCount(0);`
       - `await page.setViewportSize({ width: 1280, height: 900 });` -> `await expect(rail).toHaveCount(1);`
       - `await page.setViewportSize({ width: 1440, height: 900 });` -> `await expect(rail).toHaveCount(1);`
    7. **Airgap 3 — Sticky `#s=` Shared Rehearsal Link (Cold Boot + `Edit copy` Unlock):**
       - Call `const altoHash = await generateAltoSharedHash(page);` (assert `altoHash.startsWith("#s=")`).
       - Open a fresh cold-boot page `const sharedPage = await context.newPage();` inside `try { ... } finally { await sharedPage.close(); }`:
         - `await sharedPage.setViewportSize({ width: 1440, height: 900 });`
         - Boot via `PageFailureCollector` with `bootSatbEditorOffline(sharedPage, "?audio=synth", altoHash)`.
         - Assert `.jiwa-rehearse-dock` is visible, `.jiwa-page svg g.note` count `> 0`, and `sharedPage.getByTestId("desktop-sustainability-rail")` has `toHaveCount(0)`.
         - Click `sharedPage.getByRole("button", { name: "Edit copy", exact: true })`.
         - Assert `sharedPage.getByTestId("arrange-right-inspector")` is visible (proving unlock into desktop Arrange succeeded) AND `sharedPage.getByTestId("desktop-sustainability-rail")` STILL has `toHaveCount(0)`.
         - Call `await assertZeroAdScripts(sharedPage)` and `sharedCollector.assertClean()`.
    8. Call `collector.assertClean()`.
- **`oracle`:**
  ```bash
  npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts -g "sustainability rail geometry" --reporter=list
  ```
- **`done_when`:** Track B Desktop passes deterministically in Playwright, proving non-overlap geometry, `.jiwa-header <= 40px`, zero ad scripts, and physical `toHaveCount(0)` across Studio Home, Rehearse, live resize, and locked/unlocked `#s=` cold boot.

---

### `DVRE-04` — Track B (Mobile): `390x844` Shared `#s=` & Demo Zero-Node Airgap (`AC-9`)

- **`deps`:** `["DVRE-03"]`
- **`blast_radius`:**
  - `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (modify — add Track B Mobile Playwright test)
- **Implementation Requirements:**
  - Add `test("Mobile 390x844: zero sustainability rail DOM nodes, zero ad scripts, and zero horizontal overflow on shared #s= link and demo score", ...)`:
    1. Generate a valid Alto `#s=` hash cleanly using a temporary `1440x900` page opened via `context.newPage()` (closed in `finally` after calling `openOdeToJoyFromHome` + `generateAltoSharedHash`, asserting clean exit on the helper page too).
    2. **Mobile `#s=` shared rehearsal link (`390x844`):**
       - Set viewport `390x844` on `page` and boot offline via `PageFailureCollector` with `bootSatbEditorOffline(page, "?audio=synth", altoHash)`.
       - Assert `.jiwa-rehearse-dock` is visible and `.jiwa-page svg g.note` count `> 0`.
       - Assert `page.getByTestId("desktop-sustainability-rail")` has `toHaveCount(0)`.
       - Call `await assertZeroAdScripts(page)`.
       - Assert horizontal overflow check: `await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)` is `true`.
       - Call `collector.assertClean()`.
    3. **Mobile standard demo boot (`390x844`):**
       - Open a fresh `390x844` mobile page via `context.newPage()` (closed in `finally`), boot offline (`/?audio=synth`), assert rail `toHaveCount(0)` on Studio Home, click `hero-open-score-btn`, wait for `.jiwa-page svg g.note` count `> 0`, assert `desktop-sustainability-rail` `toHaveCount(0)`, `assertZeroAdScripts(demoPage)`, `scrollWidth <= window.innerWidth + 1`, and `demoCollector.assertClean()`.
- **`oracle`:**
  ```bash
  npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list && test "$(wc -l < web/e2e/byok-studio-render-and-desktop-rail.spec.ts)" -le 420
  ```
- **`done_when`:** All 3 Playwright tests in `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` pass cleanly (`<= 420` LOC) with `0` console, page, HTTP, or network errors across Desktop (`1440x900`) and Mobile (`390x844`).

---

### `DVRE-05` — Full Verification, Charter Audit & `6/6` (`100.0%`) Frozen Goal Oracle (`AC-10`)

- **`deps`:** `["DVRE-04"]`
- **`blast_radius`:**
  - Read-only verification across repository, Wave 1 + Wave 2 deliverables, ontology check, and frozen goal oracle (zero edits to forbidden or protected paths)
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, and `bizwf ontology check --repo . --json`.
  - Run `npx --prefix web playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list`.
  - Run `./scripts/goal-byok-studio-and-sustainability-oracle.sh` and confirm exit `0` with `BIZWF_ORACLE_METRIC=100.0` and `BYOK_STUDIO_SUSTAINABILITY_SUMMARY: checks=6/6 threshold_ok=True`.
  - Audit `git status --short` and `git diff --exit-code` across all Forbidden/Protected Paths (`pkg/core`, `web/vite.config.ts`, `web/index.html`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `docs/ontology.cue`, `.github/workflows`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus`, `.bizwf/goals`), and verify `ports.ts` has `15` `export interface` blocks and `editorSession.ts` has `493` lines.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck \
    && npm --prefix web run test \
    && npm --prefix web run build \
    && bizwf ontology check --repo . --json \
    && ./scripts/goal-byok-studio-and-sustainability-oracle.sh \
    && git diff --exit-code -- \
         pkg/core web/vite.config.ts web/index.html \
         web/src/editor/domain/ports.ts web/src/editor/domain/editorSession.ts \
         docs/ontology.cue .github/workflows \
         scripts/goal-byok-studio-and-sustainability-oracle.sh \
         scripts/goal-verify.sh testdata/corpus .bizwf/goals
  ```
- **`done_when`:** Typecheck, full Vitest suite, Vite build, `bizwf ontology check`, Playwright dual-viewport spec, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` all exit `0` (`BIZWF_ORACLE_METRIC=100.0`, `checks=6/6`, `threshold_ok=True`) with zero edits outside Charter Allowed Paths (`AC-10`).
