# 05b. Implementation Task DAG — `core` (`e2e-product-hero-and-audio-visualizer`)

> **Epic:** `e2e-product-hero-and-audio-visualizer` (`jiwa` — Goal: `studio-home-product-hero-and-audio-viz`, `--type fast`, Vertical Epic 3)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope (1 file):** `web/e2e/studio-home-landing.spec.ts`  
> **Conditional Escape Hatches (touch ONLY if real Playwright E2E exposes a defect):** `web/src/editor/adapters/heroAudioVisualizer.ts`, `web/src/styles/editor.css`  
> **Forbidden & Protected Paths (Zero-Touch Proof Gate):** `pkg/core/**`, `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/src/editor/adapters/emptyPresetView.ts`, `web/src/editor/adapters/heroAuditionController.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/playback/**`, `web/e2e/helpers/**` (do NOT create or edit helper files outside `web/e2e/studio-home-landing.spec.ts`), `web/vite.config.ts`, `web/package.json`, `web/package-lock.json`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-*.sh`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`E2E-PHAV-01`** | Lazy Chunk Isolation, Product-First Hero & `Get Started` SATB Launch E2E | `[]` | Keep `hasChunk("arrange-")` / `hasChunk("agent-")` strictly `false` on bare `/` (Option 2: background Verovio WASM warmup in `editorShell.ts` is intentionally allowed and untouched); assert product-first `<h1>` (`"Choral & ensemble notation, alive in your browser."`, `!== "Ode to Joy"`), musicians + MCP agent subtitle, zero `.jiwa-hero-eyebrow`, visible equal-height (`>= 44px`, `|Δh| <= 1px`) **`Get Started`** (`hero-get-started-btn`) and **`Try Ode to Joy`** (`hero-open-score-btn`) CTAs; add 1-click `Get Started` test verifying `[data-testid="studio-home"]` hides and real engraved SATB SVG content renders (`.jiwa-page svg g.measure >= 4`, engraved `g.mRest`/`g.rest`/`g.note` with positive bounding boxes). |
| **`E2E-PHAV-02`** | Audio Visualizer Canvas Geometry, Live/Reduced-Motion Transitions & Mobile Parity E2E | `["E2E-PHAV-01"]` | Add cohesive `assertAudioVisualizerCanvas(page, mode)` helper verifying `[data-testid="hero-audio-viz"]` visibility, positive non-overflowing CSS bounding box (`x + width <= innerWidth + 1`), positive backing buffer (`canvas.width > 0 && canvas.height > 0` via `expect.poll`), and `data-viz-active` transitions: `"ambient"` at rest (desktop `1280×800` & mobile `390×844`) → `"live"` during Ode to Joy audition → `"ambient"` on stop, and `"reduced"` both at rest and during audition/spotlight under `prefers-reduced-motion: reduce`; include `hero-get-started-btn` in `>= 44px` mobile `390×844` touch-target checks; touch `heroAudioVisualizer.ts` or `editor.css` **only** if a real browser assertion fails. |
| **`E2E-PHAV-03`** | Triple-Oracle `100.00%` Gate, Ontology Check & Charter Path Proof Audit | `["E2E-PHAV-02"]` | Verify `./scripts/goal-product-hero-audio-viz-oracle.sh` exits `0` with all `7/7` `[PASS]` checks and `BIZWF_ORACLE_METRIC=100.00` (including green regression runs of `./scripts/goal-studio-home-oracle.sh` and `./scripts/goal-harmonic-flow-hero-oracle.sh`), `bizwf ontology check` exits `0`, and `git diff --name-only main` stays strictly within Charter Allowed Paths with zero forbidden/protected edits. |

```mermaid
flowchart LR
  E2E01["E2E-PHAV-01: Lazy Chunks, Product Hero & Get Started SATB E2E"]
  E2E02["E2E-PHAV-02: Audio Viz Canvas, Live/Reduced States & Mobile Parity E2E"]
  E2E03["E2E-PHAV-03: 7/7 Triple-Oracle 100%, Ontology & Charter Diff Audit"]

  E2E01 --> E2E02 --> E2E03
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **Charter Proof Gate & Single-File Default (`docs/ontology.cue` + `01-destination-document.md`):**
   - `web/e2e/studio-home-landing.spec.ts` is the **only** allowed path under `web/e2e/`. Do **not** create or edit files under `web/e2e/helpers/` or add new spec files.
   - Default to **zero** production-code edits: checks 1–5 of `goal-product-hero-audio-viz-oracle.sh` (`71.43%`) and all 7 existing Playwright tests already pass on `main`. Touch `web/src/editor/adapters/heroAudioVisualizer.ts` or `web/src/styles/editor.css` **strictly** as a conditional escape hatch if real Playwright execution proves a genuine canvas sizing, state-transition, touch-target, or overflow defect.
   - If `editor.css` is ever touched, preserve the **single** `@media (prefers-reduced-motion: reduce)` block at the bottom of `editor.css` containing `.jiwa-flow-*`, and if `heroAudioVisualizer.ts` is ever touched, keep it `<= 500 LOC` and re-run `npm --prefix web run test && npm --prefix web run build`.
2. **Triple-Oracle Static Token & Test Preservation:**
   - All three frozen oracle scripts scan `web/e2e/studio-home-landing.spec.ts` for literal substrings before executing Playwright:
     - `scripts/goal-product-hero-audio-viz-oracle.sh`: `"hero-get-started-btn"`, `"Try Ode to Joy"`, `"hero-audio-viz"`, `"data-viz-active"`.
     - `scripts/goal-harmonic-flow-hero-oracle.sh`: `"hero-voice-flow-svg"`, `"jiwa-flow-conduit"`, `"jiwa-flow-staff"`, `"data-playing"`, `"data-spotlight"`, `"animationName"`, `"reducedMotion"`.
     - `scripts/goal-studio-home-oracle.sh`: runs `npx playwright test e2e/studio-home-landing.spec.ts --reporter=list` and expects all Studio Home, Ode to Joy, File Menu/`Cmd+K`, MCP onboarding, `#s=1...` shared-link bypass, and `390×844` parity tests to pass.
   - Keep all 7 existing tests intact and preserve every existing assertion.
3. **Real Engraved Musical Content Verification (`AGENTS.md` §3):**
   - Clicking `[data-testid="hero-get-started-btn"]` dispatches `{ type: "SelectPreset", preset: "satb-choir" }`, which constructs a blank 4-bar 4/4 SATB Choir score (`pkg/core/score/factory.go`: 4 parts × 4 measures).
   - Because single-voice full-bar 4/4 rests serialize as `<mRest>` in `web/src/engraver/core/meiSerializer.ts`, Verovio renders them as SVG `g.mRest` elements (not `g.note`). Assert real engraved musical SVG content using `.jiwa-page svg g.measure` (`>= 4`) AND `.jiwa-page svg g.mRest, .jiwa-page svg g.rest, .jiwa-page svg g.note` (`>= 16`, with first and last bounding boxes `width > 0 && height > 0`), plus `[data-testid="score-header-title"]` visible and not `"Ode to Joy"`.
4. **Background Verovio Warmup & Lazy-Chunk Isolation (Option 2 — Operator Approved):**
   - `editorShell.ts:478` intentionally runs `warmEnginesInBackground()` (`coreLife.init()` + `engraver.init()`) on bare `/` so clicking **`Get Started`** or **`Try Ode to Joy`** engraves immediately (introduced in PR #116). Do **not** edit `editorShell.ts`; background Verovio WASM warmup (`/vendor/verovio/*`) is allowed on bare `/`, while optional feature chunks (`arrange-`, `agent-`) remain strictly blocked (`hasChunk(...) === false`) until invoked.
5. **Craft & Complexity Guardrails (`coding-ontology/v1`):**
   - Keep every helper function `<= 50 LOC`, `nesting <= 3`, `params <= 4`, with zero arbitrary `waitForTimeout` sleeps (use Playwright auto-retrying assertions / `expect.poll`), and keep `web/e2e/studio-home-landing.spec.ts <= 500 LOC`.

---

## 3. Detailed Vertical Tasks

### `E2E-PHAV-01` — Lazy Chunk Isolation, Product-First Hero & `Get Started` SATB Launch E2E
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/e2e/studio-home-landing.spec.ts`
- **Implementation Requirements:**
  1. **Preserve Lazy-Chunk Tracking (`attachTrackedSession`):**
     - Keep `hasChunk(prefix: string)` and `assertZeroErrors()` in `attachTrackedSession(page)` to assert zero eager `arrange-` / `agent-` JS chunks on bare `/` while allowing intentional background Verovio WASM warmup (`editorShell.ts:478`).
  2. **Add `assertProductFirstHeroAndDualCtas(page: Page)` Helper (`<= 50 LOC`):**
     - Locate `.jiwa-hero-title` (`<h1>`): assert visible, exact text `"Choral & ensemble notation, alive in your browser."`, and explicitly `not.toHaveText("Ode to Joy")`.
     - Locate `.jiwa-hero-subtitle`: assert visible, matches `/musicians/i`, `/MCP/i`, and `/agent/i`.
     - Assert `page.locator(".jiwa-hero-eyebrow")` has count `0`.
     - Locate `[data-testid="hero-get-started-btn"]` (`"Get Started"`) and `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`): assert both are visible, have exact expected text, have non-null `boundingBox()` with `height >= 44`, and equal height (`Math.abs(getStartedBox.height - tryDemoBox.height) <= 1`).
  3. **Add `waitForBlankSatbEngraved(page: Page)` Helper (`<= 50 LOC`):**
     - Assert `[data-testid="studio-home"]` becomes hidden and `.jiwa-sheet` becomes visible (timeout `20_000`).
     - Assert `[data-testid="score-header-title"]` is visible and does not contain `"Ode to Joy"`.
     - Wait for `.jiwa-page svg g.measure` first element visible (`20_000`) and assert measure count `>= 4`.
     - Query engraved musical glyphs `.jiwa-page svg g.mRest, .jiwa-page svg g.rest, .jiwa-page svg g.note`: wait for first visible, assert count `>= 16` (4 SATB voices × 4 bars), and assert both `first()` and `last()` have non-null bounding boxes with `width > 0` and `height > 0`.
  4. **Update Test 1 & Add Test 8 (`Get Started` 1-Click Blank SATB Launch):**
     - In **Test 1** (`1280×800` bare `/`): invoke `assertProductFirstHeroAndDualCtas(page)` and keep `hasChunk("arrange-") === false` and `hasChunk("agent-") === false` alongside `assertVoiceFlowStageGeometry`, 6 template labels, import/agent buttons, and zero-hymn checks (background Verovio warmup allowed per Option 2).
     - Add **Test 8** (`8. Get Started CTA opens a fresh engraved SATB Choir score in 1 click`): at `1280×800`, visit bare `/`, `waitForStudioHome(page)`, confirm zero eager `arrange-` / `agent-` JS chunks on Studio Home (background Verovio warmup allowed per Option 2), click `[data-testid="hero-get-started-btn"]`, run `waitForBlankSatbEngraved(page)`, verify `assertHeaderAndNoOverflow(page)`, and call `session.assertZeroErrors()`.
- **`oracle`:**
  ```bash
  grep -q 'hero-get-started-btn' web/e2e/studio-home-landing.spec.ts && \
  grep -q 'Try Ode to Joy' web/e2e/studio-home-landing.spec.ts && \
  npm --prefix web run typecheck && \
  (cd web && npx playwright test e2e/studio-home-landing.spec.ts --reporter=list)
  ```
- **`done_when`:** `web/e2e/studio-home-landing.spec.ts` asserts product-first headline/subtitle, equal-height `>= 44px` **`Get Started`** / **`Try Ode to Joy`** CTAs, zero eager `arrange-`/`agent-` JS chunks on bare `/` (with background Verovio warmup allowed per Option 2), and 1-click engraved blank SATB launch with verified SVG musical content, and typecheck + Playwright pass completely.

---

### `E2E-PHAV-02` — Audio Visualizer Canvas Geometry, Live/Reduced-Motion Transitions & Mobile Parity E2E
- **`deps`:** `["E2E-PHAV-01"]`
- **`blast_radius`:**
  - `web/e2e/studio-home-landing.spec.ts`
  - *(Conditional only if real Playwright failure proves a bug)* `web/src/editor/adapters/heroAudioVisualizer.ts`
  - *(Conditional only if real Playwright failure proves a bug)* `web/src/styles/editor.css`
- **Implementation Requirements:**
  1. **Add `assertAudioVisualizerCanvas(page: Page, expectedMode: "ambient" | "live" | "reduced")` Helper (`<= 50 LOC`):**
     - Locate `const viz = page.locator('[data-testid="hero-audio-viz"]')`; wait for visible (`20_000`).
     - Assert `await expect(viz).toHaveAttribute("data-viz-active", expectedMode)`.
     - Assert CSS `boundingBox()` is non-null with `width > 0`, `height > 0`, and `x + width <= innerWidth + 1`.
     - Verify positive DPR backing-store buffer via `expect.poll`:
       ```ts
       await expect.poll(async () => viz.evaluate((el) => {
         const c = el as HTMLCanvasElement;
         return { width: c.width, height: c.height };
       }), { timeout: 5_000 }).toEqual(expect.objectContaining({
         width: expect.any(Number),
         height: expect.any(Number),
       }));
       ```
       and assert `dims.width > 0 && dims.height > 0` (e.g., poll boolean `c.width > 0 && c.height > 0` to be `true`).
  2. **Wire Desktop Idle, Live Audition, Stop, Mobile & Reduced-Motion Assertions:**
     - **Test 1 (`1280×800` idle):** call `await assertAudioVisualizerCanvas(page, "ambient")`.
     - **Test 2 (`1440×900` live Audition & Spotlight):**
       - Before clicking `[data-testid="hero-play-btn"]`, assert `await assertAudioVisualizerCanvas(page, "ambient")`.
       - After clicking `[data-testid="hero-play-btn"]` (`aria-pressed="true"`, `flowSvg[data-playing="true"]`), assert `await assertAudioVisualizerCanvas(page, "live")`.
       - Keep all existing Soprano & Bass spotlight + SVG staff click + `assertSpotlightContrast` checks intact.
       - Click `[data-testid="hero-play-btn"]` to stop audition, assert `await expect(playBtn).toHaveAttribute("aria-pressed", "false")`, `await expect(flowSvg).toHaveAttribute("data-playing", "false")`, and `await expect(page.locator('[data-testid="hero-audio-viz"]')).toHaveAttribute("data-viz-active", "ambient")` before clicking `[data-testid="hero-open-score-btn"]` and asserting `waitForOdeToJoyEngraved(page)`.
     - **Test 6 (`390×844` mobile parity):**
       - Call `await assertAudioVisualizerCanvas(page, "ambient")` on bare `/` at `390×844`.
       - Add `'[data-testid="hero-get-started-btn"]'` to the `>= 44px` touch-target loop alongside `hero-open-score-btn`, `hero-play-btn`, `hero-audition-soprano`, and `hero-connect-agent-btn`.
     - **Test 7 (`prefers-reduced-motion: reduce`):**
       - On bare `/`, assert `await assertAudioVisualizerCanvas(page, "reduced")`.
       - After clicking `[data-testid="hero-play-btn"]` (`data-playing="true"`), assert `await expect(page.locator('[data-testid="hero-audio-viz"]')).toHaveAttribute("data-viz-active", "reduced")` alongside `animationName === "none"` checks for `.jiwa-flow-pulse`, `.jiwa-flow-playhead`, and `.jiwa-flow-ripple`.
       - After clicking `[data-testid="hero-audition-soprano"]`, assert `data-viz-active` remains `"reduced"`.
  3. **Keep `web/e2e/studio-home-landing.spec.ts <= 500 LOC` & Enforce Conditional Escape Hatch:**
     - Run Playwright against the unmodified production bundle first.
     - Touch `heroAudioVisualizer.ts` or `editor.css` **only** if a genuine browser failure is observed; if touched, keep `heroAudioVisualizer.ts <= 500 LOC`, keep a single `@media (prefers-reduced-motion: reduce)` block in `editor.css`, and rebuild (`npm --prefix web run build`) before re-testing.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/e2e/studio-home-landing.spec.ts)" -le 500 && \
  python3 - <<'EOF'
spec = open("web/e2e/studio-home-landing.spec.ts", encoding="utf-8").read()
required = [
    "hero-get-started-btn", "Try Ode to Joy", "hero-audio-viz", "data-viz-active",
    "hero-voice-flow-svg", "jiwa-flow-conduit", "jiwa-flow-staff",
    "data-playing", "data-spotlight", "animationName", "reducedMotion",
]
missing = [tok for tok in required if tok not in spec]
assert not missing, f"missing E2E tokens: {missing}"
print("All triple-oracle E2E tokens present")
EOF
  npm --prefix web run typecheck && \
  npx --prefix web playwright test e2e/studio-home-landing.spec.ts --reporter=list
  ```
- **`done_when`:** All 8 Playwright tests in `web/e2e/studio-home-landing.spec.ts` (`<= 500 LOC`) pass with desktop & mobile visualizer geometry/backing-buffer checks, `"ambient"` → `"live"` → `"ambient"` and `"reduced"` transitions, `>= 44px` mobile touch targets including `hero-get-started-btn`, and zero console/page/HTTP `>= 400` errors.

---

### `E2E-PHAV-03` — Triple-Oracle `100.00%` Gate, Ontology Check & Charter Path Proof Audit
- **`deps`:** `["E2E-PHAV-02"]`
- **`blast_radius`:** Verification-only (zero source edits; proves `7/7` = `100.00%` across all three Studio Home goal oracles, `docs/ontology.cue` compliance, and strict Charter Path Guardrails).
- **Implementation Requirements:**
  1. Run `./scripts/goal-product-hero-audio-viz-oracle.sh` and confirm exit `0`, all 7 `[PASS]` checks, and `BIZWF_ORACLE_METRIC=100.00` (this also executes `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build`, entry JS raw/gz budgets & `>= 4` split chunks, `ports.ts` `15` interfaces, Playwright `e2e/studio-home-landing.spec.ts`, `./scripts/goal-studio-home-oracle.sh`, and `./scripts/goal-harmonic-flow-hero-oracle.sh`).
  2. Run `bizwf ontology check` and verify `0` violations.
  3. Audit `git diff --name-only main` to confirm zero edits outside Charter Allowed Paths and zero edits to any forbidden/protected paths (and zero untracked files under `web/e2e/`).
- **`oracle`:**
  ```bash
  out="$(./scripts/goal-product-hero-audio-viz-oracle.sh)" && \
  echo "$out" && \
  echo "$out" | grep -q '^\[PASS\] check:product-first-hero-copy-and-ctas:' && \
  echo "$out" | grep -q '^\[PASS\] check:web-audio-analyser-tap:' && \
  echo "$out" | grep -q '^\[PASS\] check:archival-audio-visualizer-canvas:' && \
  echo "$out" | grep -q '^\[PASS\] check:full-viewport-hero-layout-and-css:' && \
  echo "$out" | grep -q '^\[PASS\] check:ports-ontology-and-bundle-budget:' && \
  echo "$out" | grep -q '^\[PASS\] check:e2e-product-hero-and-get-started:' && \
  echo "$out" | grep -q '^\[PASS\] check:e2e-audio-viz-live-and-reduced-motion:' && \
  echo "$out" | grep -q '^BIZWF_ORACLE_METRIC=100\.00$' && \
  bizwf ontology check && \
  test -z "$(git diff --name-only main -- pkg/core web/src/editor/domain/ports.ts web/src/editor/adapters/emptyPresetView.ts web/src/editor/adapters/heroAuditionController.ts web/src/editor/adapters/editorShell.ts web/src/editor/adapters/lazyStudioPanels.ts web/src/playback web/e2e/helpers web/vite.config.ts web/package.json web/package-lock.json docs/ontology.cue .bizwf .github Makefile go.mod go.sum scripts)"
  ```
- **`done_when`:** `./scripts/goal-product-hero-audio-viz-oracle.sh` exits `0` with `7/7` (`BIZWF_ORACLE_METRIC=100.00`), prior oracles (`goal-studio-home-oracle.sh` and `goal-harmonic-flow-hero-oracle.sh`) pass `100%`, `bizwf ontology check` exits `0`, and `git diff --name-only main` contains strictly Charter-allowed paths.
