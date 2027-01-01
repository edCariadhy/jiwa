# 05b. Implementation Task DAG — `core` (`typography-layout-and-engraving-polish`)

> **Epic:** `typography-layout-and-engraving-polish` (`jiwa` — supersedes reverted PR #117 / revert PR #119, `--type fast`)  
> **Bounded Domain:** `core`  
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Reusable Baseline:** Verified SIL OFL-1.1 `.woff2` binaries and `LICENSE.txt` from reverted commit `fafd52b`  
> **Primary Write Scope:** `web/src/assets/fonts/**`, `web/src/styles/{fonts,tokens,editor}.css`, `web/src/editor/adapters/{arrangeNotationPaletteView,editorShell}.ts`, `web/src/engraver/core/renderConfig.ts`, `web/src/engraver/adapters/svgDomGeometryExtractor.ts`, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, `web/src/engraver/__tests__/{valueObjects,svgGeometryExtractor}.test.ts`, `web/e2e/typography-and-layout-polish.spec.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/public/jiwa-core.wasm`, `web/vite.config.ts`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`TLEP-01`** | Self-Hosted Studio Webfonts, De-Boxed Notation Palette & Unclipped Desktop/Mobile Header Chrome | `[]` | Restore SIL OFL-1.1 `.woff2` fonts + `LICENSE.txt` from `fafd52b`; add `web/src/styles/fonts.css`; update `tokens.css` (`--dock-left-width: 268px`, `--inspector-right-width: 276px`, surface/font tokens across all 3 themes); refactor `arrangeNotationPaletteView.ts` + unit tests for de-boxed sub-rows (`dynamics-6`, `compact-4`, `compact-3`, `tiles-2`); update `editor.css` with **P0 unclipped header fix** (desktop `.jiwa-header` `overflow-x/y: visible` + `<= 1280px` compression + segmented posture toggle; viewport-safe `.jiwa-dropdown-menu` `max-height`; mobile `<= 767px` `position: fixed` dropdown escape). |
| **`TLEP-02`** | Bravura Engraving Config, Workspace-Fitted Sheet Width & Tight Non-Verse / Volta-CTM Geometry Extraction | `["TLEP-01"]` | Update `RenderConfig` (`font: "Bravura"`, tuned spacing/margins, `svgCss` with Newsreader + volta-start `g.mNum` lift); update `SvgDomGeometryExtractor` (`<= 500 LOC`) to bypass `pageMarginEl` CTM cache for volta-start `g.mNum` and exclude `g.verse` lyrics from note/chord bboxes with fallback; update `EditorShell` to fit `pageWidthPx` to active Arrange workspace (`dockReservePx = 544`); add/update unit tests in `valueObjects.test.ts` and `svgGeometryExtractor.test.ts`. |
| **`TLEP-03`** | Offline Desktop (`1280×800`) & Mobile (`390×844`) Visual, Hit-Test & Engraving E2E Suite | `["TLEP-02"]` | Author `web/e2e/typography-and-layout-polish.spec.ts` (`<= 500 LOC`) covering offline loading of all 3 webfonts (`Plus Jakarta Sans`, `Newsreader`, `JetBrains Mono`), zero CDN/HTTP/console errors, desktop header `overflow-x/y === "visible"` + zero right-edge clipping, `jiwa ▾` dropdown unclipped visibility (`>= 95%` ancestor-clipped intersection, `scrollTop === 0`, `document.elementFromPoint` hitting `[data-testid="studio-home-menu-btn"]`) at both `1280×800` and `390×844`, palette overflow/label-vs-kbd/button-overlap audit, volta bar-number clearance, and lyric-excluding note selection. |
| **`TLEP-04`** | Full Verification Gate: Go Core, Web Suite, Bundle Budget, Ontology & Protected-Path Audit | `["TLEP-03"]` | Pass `go test -race -count=1 ./...`, `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`, entry JS bundle budget (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks), Playwright E2E (`typography-and-layout-polish.spec.ts` + `studio-home-landing.spec.ts`), `bizwf ontology check`, and protected-path / `ports.ts` (`15` interfaces) audit. |

```mermaid
flowchart LR
  TLEP01["TLEP-01: Webfonts, De-Boxed Palette & Unclipped Header/Dropdown"]
  TLEP02["TLEP-02: Bravura Config, Workspace Width & Tight Geometry"]
  TLEP03["TLEP-03: Desktop 1280x800 & Mobile 390x844 Hit-Test E2E"]
  TLEP04["TLEP-04: Full Regression, Bundle Budget & Ontology Gate"]

  TLEP01 --> TLEP02 --> TLEP03 --> TLEP04
```

---

## 2. Architectural & Coding-Ontology Invariants (Hard Constraints)

1. **P0 Header Overflow Axis Coupling Guard (Root Cause of PR #117 Revert):**
   - Never copy `overflow-x: auto` or `overflow-y: hidden` onto desktop `.jiwa-header` from reverted commit `fafd52b`. Per CSS Overflow Level 3, setting `overflow-x: auto` forces computed `overflow-y` away from `visible` and clips `.jiwa-dropdown-menu` inside the `36px` header bar.
   - Desktop `.jiwa-header` MUST compute `overflow-x: visible` and `overflow-y: visible`, relying on compact segmented posture toggle styling (`[data-control-group="posture"]`) and `@media (max-width: 1280px)` padding/font compression so all `<= 6` header control groups fit cleanly inside `1280px`.
   - At `@media (max-width: 767px)`, where `.jiwa-header` intentionally retains `overflow-x: auto` for narrow phone screens, `.jiwa-dropdown-menu` MUST switch to `position: fixed` below `--header-height` so the menu escapes `.jiwa-header` clipping (verified safe because neither `.jiwa-app` nor `.jiwa-header` sets `transform`, `filter`, `perspective`, or `backdrop-filter`).
2. **Dock-Width Reserve Synchronization:**
   - `--dock-left-width: 268px` and `--inspector-right-width: 276px` in `web/src/styles/tokens.css` sum to `544px` and MUST stay synchronized with `dockReservePx = 544` in `web/src/editor/adapters/editorShell.ts` so the first Verovio render before `ResizeObserver` settles never clips sheet margins at `1280×800`.
3. **Locked Domain Boundaries & Contracts (`docs/ontology.cue` + `AGENTS.md`):**
   - Zero edits to `pkg/core/**`, `web/src/contracts/**`, `web/src/editor/domain/ports.ts` (locked at exactly `15` `export interface` declarations), or `docs/ontology.cue`.
   - Preserve `web/dist/assets/index-*.js <= 160 KB` raw (`163,840 B`) and `<= 60 KB` gzipped (`61,440 B`) with `>= 4` split JS chunks; `.woff2` font files must emit as separate static assets in `web/dist/assets/` with zero external CDN URLs.
4. **Craft & Verification Discipline (`coding-ontology/v1`):**
   - Keep newly added/modified helpers concise (`<= 50 LOC`, `nesting <= 3`, `params <= 4`, flat guard clauses) and keep `web/src/engraver/adapters/svgDomGeometryExtractor.ts <= 500 LOC` and `web/e2e/typography-and-layout-polish.spec.ts <= 500 LOC`.
   - Always run `npm --prefix web run build` before Playwright tests (`vite preview` serves `web/dist/`). Never weaken E2E assertions (`elementFromPoint`, ancestor clip intersection `>= 95%`, `scrollTop === 0`) to force green.

---

## 3. Detailed Vertical Tasks

### `TLEP-01` — Self-Hosted Studio Webfonts, De-Boxed Notation Palette & Unclipped Desktop/Mobile Header Chrome
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/assets/fonts/LICENSE.txt` (new)
  - `web/src/assets/fonts/plus-jakarta-sans-latin-wght-normal.woff2` (new)
  - `web/src/assets/fonts/newsreader-latin-wght-normal.woff2` (new)
  - `web/src/assets/fonts/newsreader-latin-wght-italic.woff2` (new)
  - `web/src/assets/fonts/jetbrains-mono-latin-wght-normal.woff2` (new)
  - `web/src/styles/fonts.css` (new)
  - `web/src/styles/tokens.css`
  - `web/src/styles/editor.css`
  - `web/src/editor/adapters/arrangeNotationPaletteView.ts`
  - `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
- **Implementation Requirements:**
  1. **Self-Hosted Offline Fonts (`web/src/assets/fonts/` & `web/src/styles/fonts.css`):**
     - Restore the exact verified SIL OFL-1.1 `.woff2` binaries (`plus-jakarta-sans-latin-wght-normal.woff2`, `newsreader-latin-wght-normal.woff2`, `newsreader-latin-wght-italic.woff2`, `jetbrains-mono-latin-wght-normal.woff2`) and `LICENSE.txt` from commit `fafd52b` (`git checkout fafd52b -- web/src/assets/fonts/`).
     - Author `web/src/styles/fonts.css` declaring `@font-face` rules for `"Plus Jakarta Sans"`, `"Newsreader"` (normal and italic), and `"JetBrains Mono"` referencing local `../assets/fonts/*.woff2` (`format("woff2-variations")`, `font-display: swap`), with zero external `http://` or `https://` URLs.
  2. **Design Tokens (`web/src/styles/tokens.css`):**
     - Add `@import "./fonts.css";` at the top of `web/src/styles/tokens.css`.
     - Define `--surface-panel`, `--surface-tile`, `--surface-tile-hover`, and `--border-hairline` across `:root[data-theme="indigo"]`, `:root[data-theme="lilac"]`, and `:root[data-theme="pop"]`.
     - Define `--font-score: "Newsreader", Georgia, serif;`, update `--font-sans` to `"Plus Jakarta Sans", system-ui, -apple-system, sans-serif`, `--font-display` to `"Newsreader", Georgia, serif`, and `--font-mono` to `"JetBrains Mono", ui-monospace, monospace`.
     - Update workspace geometry tokens to `--dock-left-width: 268px` and `--inspector-right-width: 276px`.
  3. **De-Boxed Notation Palette Adapter & Unit Tests (`arrangeNotationPaletteView.ts` + `arrangeErgonomicsViews.test.ts`):**
     - Add `NotationToolLayout = "compact" | "dynamic" | "tile"` and `NotationSubRow` (`"compact-4" | "compact-3" | "dynamics-6" | "tiles-2"`).
     - Tag durations/dot (`1/1`..`Dot`), voices (`V1`..`V4`), and chord intervals (`+3rd`, `+5th`, `+8ve`) with `layout: "compact"`, move dynamics (`pp`..`ff`) to the start of `expression-lyrics` with `layout: "dynamic"`, and keep remaining tools as `"tile"`.
     - Implement `partitionGroupRows(items)` to split consecutive layout runs cleanly into `compact-4` (durations, voices), `compact-3` (chord intervals), `dynamics-6` (single-row dynamics strip), and `tiles-2` (2-column stacked label + shortcut tiles).
     - Render `<summary class="jiwa-notation-summary">`, `<div class="jiwa-notation-group-body">`, per-row `.jiwa-notation-grid--<kind>`, `.jiwa-notation-btn--<variant>`, `<span class="jiwa-notation-label">`, and descriptive `btn.title` (`item.shortcut ? "${item.label} (${item.shortcut})" : item.label`).
     - Update `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` to assert `.jiwa-notation-grid--dynamics-6`, `.jiwa-notation-grid--compact-4`, `.jiwa-notation-grid--compact-3`, and `title="Staccato (Shift+S)"` on `[data-tool-id="art-staccato"]` alongside all existing shortcut assertions.
  4. **Unclipped Header, Mobile Fixed Dropdown & Studio Polish CSS (`web/src/styles/editor.css`):**
     - Add font smoothing on `html, body` and explicit `button, input, select, textarea { font-family: inherit; }`.
     - **Desktop Header (P0 Fix):** Set `.jiwa-header` background to `var(--surface-panel)` with explicit `overflow-x: visible; overflow-y: visible;` (NEVER `overflow-x: auto` or `overflow-y: hidden`). Add `flex-shrink: 0` on `.jiwa-header-control`, style `[data-control-group="posture"]` as a compact segmented pill toggle, polish `.jiwa-bar-readout` (`tabular-nums`, `white-space: nowrap`), and add `@media (max-width: 1280px)` compression (`padding`, `gap`, button padding/font-size, readout font-size) so all `<= 6` header groups fit cleanly within `1280px`.
     - **Dropdown Safety (Desktop & Mobile P0 Fix):**
       - On `.jiwa-dropdown-menu`, add `max-height: calc(100vh - var(--header-height) - 16px); overflow-y: auto;` so short viewports never clip menu actions.
       - Inside `@media (max-width: 767px)` (where `.jiwa-header` keeps `overflow-x: auto`), add:
         ```css
         .jiwa-dropdown-menu {
           position: fixed;
           top: calc(var(--header-height) + var(--space-1));
           left: var(--space-2);
           margin-top: 0;
           max-width: calc(100vw - var(--space-4));
         }
         ```
         so clicking `jiwa ▾` on mobile phones (`390×844`) floats the menu above the workspace outside `.jiwa-header`'s scroll clip.
     - Update `.jiwa-sheet` to `align-items: safe center;`, `.jiwa-score-header-title/composer/tempo` to `font-family: var(--font-score); font-optical-sizing: auto;`, and add SVG typography + volta-start bar-number lift rules (`.jiwa-page svg g.ending + g.measure > g.mNum { transform: translateY(-340px); }`).
     - Apply the de-boxed left dock, right inspector, surface-grouped `.jiwa-notation-group`, `.jiwa-notation-grid--*`, `.jiwa-notation-btn--*` (stacked vertical column layout with `.jiwa-notation-label` ellipsis and ghost `.jiwa-kbd-badge`), and `:focus-visible` outlines.
- **`oracle`:**
  ```bash
  test -f web/src/assets/fonts/LICENSE.txt && \
  test "$(ls -1 web/src/assets/fonts/*.woff2 | wc -l)" -eq 4 && \
  ! grep -rnE 'https?://' web/src/styles/fonts.css web/src/styles/tokens.css && \
  ! awk '/^\.jiwa-header[[:space:]]*\{/,/^\}/' web/src/styles/editor.css | grep -qE 'overflow-(x:\s*auto|y:\s*hidden)' && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts src/editor/adapters/__tests__/chromeViews.test.ts
  ```
- **`done_when`:** All 4 `.woff2` files + `LICENSE.txt` exist with zero CDN URLs, desktop `.jiwa-header` has zero `overflow-x: auto`/`overflow-y: hidden`, mobile `.jiwa-dropdown-menu` uses `position: fixed`, `ports.ts` stays at `15` interfaces, and typecheck + palette/chrome unit tests pass.

---

### `TLEP-02` — Bravura Engraving Config, Workspace-Fitted Sheet Width & Tight Non-Verse / Volta-CTM Geometry Extraction
- **`deps`:** `["TLEP-01"]`
- **`blast_radius`:**
  - `web/src/engraver/core/renderConfig.ts`
  - `web/src/engraver/adapters/svgDomGeometryExtractor.ts`
  - `web/src/editor/adapters/editorShell.ts`
  - `web/src/engraver/__tests__/valueObjects.test.ts`
  - `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`
- **Implementation Requirements:**
  1. **Bravura & Typography Engraving Options (`web/src/engraver/core/renderConfig.ts`):**
     - Extend `VerovioRenderOptions` and `RenderConfig.toVerovioOptions()` with:
       - `font: "Bravura"`
       - `dynamDist: 2`
       - `lyricTopMinMargin: 3`
       - `lyricWordSpace: 1.6`
       - `spacingStaff: 14`
       - `spacingSystem: 8`
       - `pageMarginTop: 60`
       - `svgCss` combining Newsreader font assignment on `g.syl text, g.label text, g.labelAbbr text, g.mNum text, g.voltaBracket text, g.dir text, g.tempo text`, muted italic `g.mNum text`, and `g.ending + g.measure > g.mNum { transform: translateY(-340px); }`.
  2. **Volta-Start Live CTM Bypass & Lyric-Excluding Note BBox (`web/src/engraver/adapters/svgDomGeometryExtractor.ts`):**
     - Add `isVoltaStartMeasureNumber(el)` checking `el.classList.contains("mNum") && Boolean(el.parentElement?.previousElementSibling?.classList.contains("ending"))` and bypass the `pageMarginEl` fast-path cache in `canUsePageMarginCache` when true so live `getScreenCTM()` captures CSS-translated volta bar numbers.
     - Add concise helpers `collectNonVerseEventBoxes` and `projectEventBBox` (`<= 50 LOC` each, `nesting <= 3`) so note/chord elements containing `g.verse` exclude child `g.verse` lyric groups when computing event bounding boxes, falling back to full `projectElement(evEl, cache)` when no positive non-verse geometry exists.
     - Use `projectEventBBox(evEl, cache)` during event extraction and keep `web/src/engraver/adapters/svgDomGeometryExtractor.ts <= 500 LOC`.
  3. **Workspace-Fitted Sheet Width (`web/src/editor/adapters/editorShell.ts`):**
     - Store `private workspaceEl: HTMLDivElement | null = null;` when mounting `.jiwa-workspace`.
     - In the Verovio render path, compute:
       - `measuredWorkspace = this.workspaceEl?.clientWidth ?? 0`
       - `dockReservePx = snap.posture === "arrange" && vw > 1024 ? 544 : 0` (matching `268 + 276`)
       - `availableWidth = measuredWorkspace > 0 && (dockReservePx === 0 || measuredWorkspace < vw - 100) ? measuredWorkspace : Math.max(368, vw - dockReservePx)`
       - `pageWidthPx = this.config.pageWidthPx ?? Math.max(320, Math.min(1000, availableWidth - 48))`
       - `scale = this.config.scale ?? (vw <= 767 ? 32 : availableWidth < 760 ? 36 : 40)`
  4. **Unit Tests (`valueObjects.test.ts` & `svgGeometryExtractor.test.ts`):**
     - Update `web/src/engraver/__tests__/valueObjects.test.ts` to assert `font: "Bravura"`, spacing/margin options, `pageMarginTop: 60`, and `svgCss`.
     - Add unit coverage in `web/src/engraver/__tests__/svgGeometryExtractor.test.ts` proving:
       - Notes/chords with child `g.verse` return tight bboxes strictly above `g.verse` (while falling back to full element projection if only `g.verse` children exist).
       - Volta-start `g.mNum` (`g.ending + g.measure > g.mNum`) bypasses `pageMarginEl` cache and queries live `getScreenCTM()` to capture shifted `y` geometry.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/engraver/adapters/svgDomGeometryExtractor.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/engraver/__tests__/valueObjects.test.ts src/engraver/__tests__/svgGeometryExtractor.test.ts src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts
  ```
- **`done_when`:** `svgDomGeometryExtractor.ts <= 500 LOC`, typecheck passes, and all engraver + palette unit tests pass with green assertions for Bravura options, lyric-excluded bboxes, fallback behavior, and volta-start live CTM extraction.

---

### `TLEP-03` — Offline Desktop (`1280×800`) & Mobile (`390×844`) Visual, Hit-Test & Engraving E2E Suite
- **`deps`:** `["TLEP-02"]`
- **`blast_radius`:** `web/e2e/typography-and-layout-polish.spec.ts` (new file).
- **Implementation Requirements:**
  1. **Reusable E2E Helpers (top of `web/e2e/typography-and-layout-polish.spec.ts`, each `<= 50 LOC`, total file `<= 500 LOC`):**
     - Wrap every page with `bootSatbEditorOffline(page, "?audio=synth")` (blocking external CDN requests and collecting console/page errors) **and** collect HTTP `>= 400` responses so zero network/runtime errors pass silently.
     - Implement `boxesOverlap(a, b, tolerancePx)` for geometry checks.
     - Implement `auditDropdownVisibilityAndHitTest(page, targetTestId)` performing the real user visibility proof that caught the PR #117 regression:
       - Reads `.jiwa-dropdown-menu` `getBoundingClientRect()` and intersects it with the viewport (`[0, 0, innerWidth, innerHeight]`) and every ancestor whose computed `overflowX` or `overflowY` is not `"visible"`.
       - Asserts visible intersection ratio `>= 0.95` (non-zero menu area).
       - Asserts `.jiwa-header` `scrollTop === 0`.
       - Computes center coordinates `(cx, cy)` of `[data-testid="${targetTestId}"]` and asserts `document.elementFromPoint(cx, cy)` resolves to the target element (or a descendant inside it).
  2. **Test 1 — Desktop (`1280×800`) Offline Webfonts, Unclipped Header & File Dropdown, De-Boxed Palette, Engraving & Tight Note Selection:**
     - Boot offline at `1280×800`, click `[data-testid="hero-open-score-btn"]`, verify `.jiwa-sheet` visible, `[data-testid="score-header-title"]` is `"Ode to Joy"`, and positive-bbox `.jiwa-page svg g.note` count `>= 60`.
     - **Desktop Header & Dropdown P0 Guard:**
       - Assert computed `overflowX === "visible"` and `overflowY === "visible"` on `.jiwa-header`.
       - Assert `.jiwa-header .jiwa-header-control` count `<= 6` and every control has `box.x + box.width <= 1281`.
       - Click `page.getByRole("button", { name: "jiwa ▾" })`, run `auditDropdownVisibilityAndHitTest(page, "studio-home-menu-btn")`, then press `Escape` to close the menu cleanly.
     - **Workspace-Fitted Sheet:**
       - Assert `.jiwa-page` sits inside `.jiwa-workspace` (`pageBox.x >= workspaceBox.x - 1` and `pageBox.x + pageBox.width <= workspaceBox.x + workspaceBox.width + 1`) and `Math.abs(scoreHeaderBox.width - pageBox.width) <= 2`.
     - **De-Boxed Palette & All 3 Offline Webfonts:**
       - Click `[data-testid="dock-tab-notation"]`, await `[data-testid="notation-palette"]` visible (which renders `--font-mono` shortcut badges).
       - Query `await document.fonts.ready` and assert loaded families contain `"Plus Jakarta Sans"`, `"Newsreader"`, and `"JetBrains Mono"`.
       - Audit every `button.jiwa-notation-btn` (`> 40` buttons):
         - Zero button horizontal overflow (`btn.scrollWidth <= btn.clientWidth + 1`).
         - Every `kbd.jiwa-kbd-badge` stays within its button bounds (`left >= btn.left - 1`, `right <= btn.right + 1`).
         - Zero bounding-box overlap between `.jiwa-notation-label` and `kbd.jiwa-kbd-badge` within each button.
         - Zero pairwise bounding-box overlap across all palette buttons.
     - **Volta Bar-Number Clearance & Lyric-Excluding Selection:**
       - Click `[data-tool-id="cycle-volta"]`, wait for `.jiwa-page svg g.voltaBracket` visible, and assert `boxesOverlap(voltaRect, mNumRect, 1)` is `false`.
       - Locate a lyric-bearing note (`g.note:has(g.verse)`), click its `.notehead`, wait for `.jiwa-overlay rect.jiwa-selection-rect` visible, and assert `sel.y + sel.height <= verse.y + 4`.
     - Assert zero offline/console/page/HTTP errors.
  3. **Test 2 — Mobile (`390×844`) Fixed File Dropdown Unclipped Hit-Test & Studio Home Return:**
     - Boot offline at `390×844`, click `[data-testid="hero-open-score-btn"]`, wait for `.jiwa-sheet` visible and positive-bbox `.jiwa-page svg g.note` rendered.
     - Click `page.getByRole("button", { name: "jiwa ▾" })`.
     - Assert `.jiwa-dropdown-menu` computed `position === "fixed"`.
     - Run `auditDropdownVisibilityAndHitTest(page, "studio-home-menu-btn")` (`>= 95%` ancestor-clipped visible area, header `scrollTop === 0`, `elementFromPoint(cx, cy)` hitting `studio-home-menu-btn`).
     - Click `[data-testid="studio-home-menu-btn"]` and verify `[data-testid="studio-home"]` becomes visible again.
     - Assert zero offline/console/page/HTTP errors.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/e2e/typography-and-layout-polish.spec.ts)" -le 500 && \
  npm --prefix web run build && \
  npx --prefix web playwright test e2e/typography-and-layout-polish.spec.ts e2e/studio-home-landing.spec.ts --reporter=list
  ```
- **`done_when`:** `web/e2e/typography-and-layout-polish.spec.ts` (`<= 500 LOC`) and `web/e2e/studio-home-landing.spec.ts` both pass deterministically against the freshly built `vite preview` bundle with zero errors and verified `elementFromPoint` hit-tests on both `1280×800` desktop and `390×844` mobile.

---

### `TLEP-04` — Full Verification Gate: Go Core, Web Suite, Bundle Budget, Ontology & Protected-Path Audit
- **`deps`:** `["TLEP-03"]`
- **`blast_radius`:** Verification-only (zero source edits; validates all `AC-1`..`AC-5` criteria, `docs/ontology.cue`, `AGENTS.md`, and protected boundaries).
- **Implementation Requirements:**
  1. Run Go core verification: `go test -race -count=1 ./...`.
  2. Run full web verification: `npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build`.
  3. Verify bundle budget on `web/dist/assets/`:
     - Entry `index-*.js` raw bytes `<= 163840` (`160 KB`) and gzipped bytes `<= 61440` (`60 KB`).
     - Total JS chunk count in `web/dist/assets/*.js` is `>= 4`.
     - All 4 `.woff2` font files emit as separate static assets in `web/dist/assets/`.
  4. Run Playwright E2E gate (`e2e/typography-and-layout-polish.spec.ts` and `e2e/studio-home-landing.spec.ts`).
  5. Run `bizwf ontology check` (`0` violations).
  6. Confirm zero diffs in protected/out-of-scope paths (`pkg/core`, `web/src/contracts`, `web/src/editor/domain/ports.ts`, `docs/ontology.cue`, `web/public/jiwa-core.wasm`) and verify `web/src/editor/domain/ports.ts` still contains exactly `15` `export interface` declarations.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  node -e '
    const fs = require("fs"), path = require("path"), zlib = require("zlib");
    const dir = "web/dist/assets";
    const files = fs.readdirSync(dir);
    const js = files.filter((f) => f.endsWith(".js"));
    const woff2 = files.filter((f) => f.endsWith(".woff2"));
    const idx = js.find((f) => /^index-.*\.js$/.test(f));
    if (!idx) throw new Error("missing index-*.js");
    const raw = fs.readFileSync(path.join(dir, idx));
    const gz = zlib.gzipSync(raw);
    console.log({ idx, rawBytes: raw.length, gzBytes: gz.length, jsChunks: js.length, woff2Assets: woff2.length });
    if (raw.length > 163840) throw new Error("index raw > 160 KB");
    if (gz.length > 61440) throw new Error("index gz > 60 KB");
    if (js.length < 4) throw new Error("js chunks < 4");
    if (woff2.length < 4) throw new Error("woff2 assets < 4");
  ' && \
  npx --prefix web playwright test e2e/typography-and-layout-polish.spec.ts e2e/studio-home-landing.spec.ts --reporter=list && \
  bizwf ontology check && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  test -z "$(git diff --name-only main -- pkg/core web/src/contracts web/src/editor/domain/ports.ts docs/ontology.cue web/public/jiwa-core.wasm)"
  ```
- **`done_when`:** Every gate (Go tests, web typecheck/unit/build, entry JS bundle budget + `.woff2` asset split, desktop & mobile Playwright E2E, `bizwf ontology check`, and zero protected-path diffs) exits `0`.
