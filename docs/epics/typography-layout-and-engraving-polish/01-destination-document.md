# 01. Destination Document — `typography-layout-and-engraving-polish`

> **Epic:** `typography-layout-and-engraving-polish` (`jiwa` — supersedes reverted PR #117 / revert PR #119)
> **Workflow Track:** `--type fast` (single-slice frontend typography, CSS layout, Verovio engraving config, geometry extraction, and Playwright E2E polish; zero `pkg/core/**` or `ports.ts` changes)
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

## In Three Sentences

`jiwa`'s web editor currently uses dated system fonts, crowds shortcut badges inside boxed palette tiles, clips score margins at `1280px`, and collides volta bar numbers with brackets. PR #117 (reverted in #119) fixed those layout issues, but setting `overflow-y: hidden` on the `36px` header clipped the `jiwa ▾` dropdown out of sight while Playwright's `.click()` silently scrolled past it. This epic restores typography, palette, Bravura engraving, and tight selection while keeping the file menu unclipped on desktop and mobile.

## At-a-Glance Snapshot

| Dimension | Target |
| --- | --- |
| Workflow Track | `--type fast` (`dev_needed: true`, `fe_needed: true`, `state_diagram_needed: false`) |
| Reusable Baseline | Verified SIL OFL-1.1 `.woff2` fonts and `LICENSE.txt` from reverted commit `fafd52b` |
| P0 Regression Guard | Desktop header `overflow-x/y: visible`; mobile dropdown `position: fixed` + `elementFromPoint` check |
| Core Boundaries | Zero edits to `pkg/core/**`, `web/src/editor/domain/ports.ts` (`15` interfaces), or `docs/ontology.cue` |
| Bundle & Offline Gate | Zero CDN requests; `index-*.js` `<= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks) |

## Concrete Worked Example

1. **Maya (choir arranger)** opens `jiwa` on a `1280x800` laptop with Wi-Fi disabled and loads *Ode to Joy*.
2. **Typography loads offline:** UI chrome renders in **Plus Jakarta Sans**, score titles and lyrics render in **Newsreader**, and shortcuts render in **JetBrains Mono**, with zero external network calls.
3. **File menu opens unclipped:** Maya clicks `jiwa ▾`; `.jiwa-dropdown-menu` drops cleanly over the workspace (`>= 95%` visible area, header `scrollTop === 0`) and `Studio Home` is directly hittable at its center coordinates on both `1280x800` desktop and `390x844` mobile.
4. **De-boxed palette stays legible:** In the `268px` left Arrange dock, dynamics appear as a single italic `pp`–`ff` strip and every button's label and shortcut sit in stacked rows with zero overlap or horizontal scroll.
5. **Engraving and selection stay crisp:** Verovio renders in **Bravura** sized to the Arrange workspace (`align-items: safe center`), volta-start bar numbers sit clear of `g.voltaBracket`, and clicking a lyric-bearing note highlights only the notehead/stem above `g.verse`.

---

## Essential Problem & Outcome

### Target Outcome

1. **Self-Hosted Studio Typography (Offline, Zero CDN):**
   - Bundle SIL OFL-1.1 Latin variable `.woff2` subsets for **Plus Jakarta Sans** (UI chrome), **Newsreader** normal + italic (engraved title, composer, lyrics, part labels, dynamics), and **JetBrains Mono** (shortcuts and readouts) in `web/src/assets/fonts/` plus `web/src/styles/fonts.css`, with explicit `font-family: inherit` on form controls.
   - Reuse the verified `.woff2` binaries and `LICENSE.txt` already committed in reverted commit `fafd52b`.
2. **De-Boxed Left Notation Palette:**
   - Widen `--dock-left-width` to `268px` (`--inspector-right-width` to `276px`) and replace nested rigid boxes with surface-grouped rows: single-row italic serif dynamics (`pp`–`ff`), 4-column duration/voice chips, 3-column chord intervals, and 2-column stacked label + ghost shortcut tiles.
3. **Unclipped Header & File Dropdown Menu (Desktop & Mobile — P0 Fix):**
   - Keep desktop `.jiwa-header` at both `overflow-x: visible` and `overflow-y: visible` (never `overflow-x: auto` or `overflow-y: hidden`) while compressing padding/font size at `<= 1280px` and styling `Arrange` / `Rehearse` as a compact segmented toggle so all 6 header groups fit without right-edge clipping.
   - Add a viewport-safe `max-height` with `overflow-y: auto` on `.jiwa-dropdown-menu` for short viewports, and on mobile (`<= 767px`, where `.jiwa-header` scrolls horizontally) anchor `.jiwa-dropdown-menu` with `position: fixed` below `--header-height` so `jiwa ▾` stays visible and clickable on phones.
4. **Modern Engraving & Workspace-Fitted Sheet:**
   - Switch Verovio to `Bravura`, tune `dynamDist`, `lyricTopMinMargin`, `lyricWordSpace`, `spacingStaff`, `spacingSystem`, and `pageMarginTop`, apply **Newsreader** via `svgCss`, and lift volta-start bar numbers (`g.ending + g.measure > g.mNum`) clear of volta brackets while bypassing the static `pageMarginEl` CTM cache for those shifted nodes in `SvgDomGeometryExtractor`.
   - Compute `pageWidthPx` from the active Arrange workspace width in `EditorShell` (`align-items: safe center` on `.jiwa-sheet`).
5. **Tight Note Selection Geometry:**
   - Exclude child `g.verse` lyric groups when projecting note/chord event bounding boxes in `SvgDomGeometryExtractor`, falling back to full element projection if no non-verse geometry is present.

### Target Paths

- `web/src/assets/fonts/` (`LICENSE.txt` and 4 `.woff2` files from `fafd52b`)
- `web/src/styles/fonts.css`, `web/src/styles/tokens.css`, `web/src/styles/editor.css`
- `web/src/editor/adapters/arrangeNotationPaletteView.ts`, `web/src/editor/adapters/editorShell.ts`
- `web/src/engraver/core/renderConfig.ts`, `web/src/engraver/adapters/svgDomGeometryExtractor.ts`
- `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
- `web/src/engraver/__tests__/svgGeometryExtractor.test.ts`, `web/src/engraver/__tests__/valueObjects.test.ts`
- `web/e2e/typography-and-layout-polish.spec.ts`

---

## Falsification & Scope (`dev_needed`)

### Track & Classification Rationale

- **`--type fast`**: Single cohesive frontend slice with a known reverted baseline (`fafd52b`), bounded strictly to `web/src/styles/`, `web/src/assets/fonts/`, `web/src/editor/adapters/`, `web/src/engraver/`, and `web/e2e/`. No Go core or domain-state architecture changes are needed.
- **`dev_needed: true` | `fe_needed: true`**: Requires frontend CSS, adapter, engraver-config, unit test, and Playwright E2E changes.
- **`state_diagram_needed: false`**: Purely visual/layout/geometry polish with zero new stateful lifecycles, status transitions, or approval gates.

### Anti-Agreement Challenges & Zero-Code Falsification Findings

Direct code inspection of `main` and reverted commit `fafd52b` surfaced five concrete failure modes to guard against up front:

1. **CSS Overflow Level 3 Axis Coupling (Root Cause of PR #117 Revert):** Setting `overflow-x: auto` on `.jiwa-header` forces `overflow-y` away from `visible`, turning the `36px` header into a scroll container that clips `.jiwa-dropdown-menu`. Playwright's `.click()` auto-scrolled inside that hidden container and passed falsely. *Guard:* Assert computed `overflowX === "visible"` and `overflowY === "visible"` on desktop `.jiwa-header`, header `scrollTop === 0`, `>= 95%` ancestor-clipped visible intersection, and `document.elementFromPoint(cx, cy)` hitting `[data-testid="studio-home-menu-btn"]`.
2. **Pre-Existing Mobile Dropdown Clipping (`<= 767px`):** `web/src/styles/editor.css` already sets `overflow-x: auto` on `.jiwa-header` under `@media (max-width: 767px)`. *Guard:* Because neither `.jiwa-app` nor `.jiwa-header` uses `transform`, `filter`, `perspective`, or `backdrop-filter`, setting `position: fixed` on `.jiwa-dropdown-menu` at `<= 767px` cleanly escapes header clipping; verify with the same `elementFromPoint` assertion at `390x844`.
3. **Arrange Dock Reserve Coupling:** Widening `--dock-left-width` to `268px` and `--inspector-right-width` to `276px` (`544px` total) must stay synchronized with `dockReservePx = 544` in `EditorShell` so the initial Verovio render before ResizeObserver settles does not clip sheet margins at `1280x800`.
4. **Shifted Bar-Number CTM Accuracy:** The CSS rule translating `g.ending + g.measure > g.mNum` upward bypasses SVG `transform` attributes, so `SvgDomGeometryExtractor` must skip the `pageMarginEl` fast-path cache for volta-start `g.mNum` elements to preserve exact live CTM geometry.
5. **Bundle & Port Invariants:** Static `.woff2` assets (`~196 KB` total) are served as separate Vite asset files and do not inflate `index-*.js`, keeping entry JS well within `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` chunks) while `web/src/editor/domain/ports.ts` remains untouched at `15` interfaces.

---

## Acceptance & Verification

- **AC-1 (Offline Webfonts & Bundle Budget):** `document.fonts` loads `Plus Jakarta Sans`, `Newsreader`, and `JetBrains Mono` offline with zero external network requests; `web/dist/assets/index-*.js` stays `<= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` split chunks).
- **AC-2 (De-Boxed Palette Integrity):** Zero horizontal overflow (`scrollWidth <= clientWidth`) and zero pairwise bounding-box overlap between labels and shortcut badges across all Notation palette buttons at `1280x800`.
- **AC-3 (Header Dropdown Unclipped — Desktop `1280x800` & Mobile `390x844`):** Computed `overflow-x` and `overflow-y` on desktop `.jiwa-header` are both `visible`; clicking `jiwa ▾` opens `.jiwa-dropdown-menu` with `>= 95%` visible intersection inside viewport and ancestor clip rects, `.jiwa-header` `scrollTop === 0`, and `document.elementFromPoint(cx, cy)` resolving directly to `[data-testid="studio-home-menu-btn"]` at both `1280x800` and `390x844`.
- **AC-4 (Engraving & Tight Note Selection):** Verovio renders with `Bravura`, `g.voltaBracket` and volta-start `g.mNum` have zero overlap, score sheet fits cleanly inside the Arrange workspace at `1280x800`, and clicking a lyric-bearing note produces a `.jiwa-selection-rect` strictly above its `g.verse` lyric box.
- **AC-5 (Full Gates):** `go test -race -count=1 ./...`, `cd web && npm run typecheck && npm test && npm run build`, Playwright E2E (`web/e2e/typography-and-layout-polish.spec.ts` and `web/e2e/studio-home-landing.spec.ts`), `docs/ontology.cue` validation, and `ports.ts` ISP (`15` interfaces) all pass cleanly.

---

## Nominated Research Council Experts

`nominated_personas: ["css-layout-and-responsive-chrome-architect", "music-engraving-and-verovio-geometry-engineer", "playwright-visual-and-hit-test-qa-engineer"]`

1. **`css-layout-and-responsive-chrome-architect`**: Audits `.jiwa-header` overflow axis coupling, `<= 1280px` desktop compression, `<= 767px` `position: fixed` dropdown anchoring, self-hosted `.woff2` font loading, and de-boxed Notation palette responsiveness.
2. **`music-engraving-and-verovio-geometry-engineer`**: Audits `RenderConfig` (`Bravura`, spacing margins, `svgCss`), `EditorShell` workspace-fitted `pageWidthPx`, and `SvgDomGeometryExtractor` live CTM bypass for shifted volta bar numbers plus `g.verse` lyric exclusion.
3. **`playwright-visual-and-hit-test-qa-engineer`**: Audits `typography-and-layout-polish.spec.ts` and `studio-home-landing.spec.ts` to ensure real user visibility checks (`elementFromPoint`, ancestor clip intersection `>= 95%`, `scrollTop === 0`, zero console/network errors) catch clipping regressions at both `1280x800` and `390x844`.
