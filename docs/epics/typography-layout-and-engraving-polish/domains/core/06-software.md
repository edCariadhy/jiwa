# 06. Software — `core` (`typography-layout-and-engraving-polish`)

> **Epic:** `typography-layout-and-engraving-polish` (`jiwa` — supersedes reverted PR #117 / revert PR #119)
> **Bounded Domain:** `core`
> **Specifications:** [01-destination-document.md](../../01-destination-document.md) | [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue)

## Summary

Restores offline self-hosted studio typography, de-boxed left Notation palette layout, Bravura engraving with workspace-fitted sheet sizing, volta bar-number clearance, and lyric-excluding note selection from reverted baseline `fafd52b` — while fixing the P0 header overflow clipping regression that caused PR #117's revert and adding real user hit-test E2E coverage for both desktop (`1280×800`) and mobile (`390×844`).

## Key Fixes Beyond Reverted Baseline (`fafd52b`)

1. **Desktop Header Overflow (P0 Fix):** Replaced `overflow-x: auto; overflow-y: hidden;` (and desktop scrollbar hiding) on `.jiwa-header` with explicit `overflow-x: visible; overflow-y: visible;` so `.jiwa-dropdown-menu` never gets clipped by the `36px` header bar under CSS Overflow Level 3 axis coupling.
2. **Viewport-Safe & Mobile Fixed Dropdown (P0 Fix):** Added `max-height: calc(100vh - var(--header-height) - 16px); overflow-y: auto;` on `.jiwa-dropdown-menu`, and anchored it with `position: fixed; top: calc(var(--header-height) + var(--space-1)); left: var(--space-2);` inside `@media (max-width: 767px)` so it escapes mobile `.jiwa-header` horizontal scroll clipping.
3. **File-Size Ratchet & Fallback Test:** Consolidated `unionRects` in `web/src/engraver/adapters/svgDomGeometryExtractor.ts` to bring it from `507` LOC down to `494` LOC (`<= 500` LOC ratchet) and added a unit test proving verse-only note elements fall back to full element projection.
4. **Expanded Offline Hit-Test E2E Suite:** Added `web/e2e/typography-and-layout-polish.spec.ts` (`299` LOC) verifying all 3 loaded webfonts (`Plus Jakarta Sans`, `Newsreader`, `JetBrains Mono`), zero HTTP/console/page/network errors, desktop `overflowX/Y === "visible"`, CSS-containing-block-accurate ancestor clip intersection (`>= 95%`), `header.scrollTop === 0`, `document.elementFromPoint` hitting `[data-testid="studio-home-menu-btn"]` on both `1280×800` desktop and `390×844` mobile, label-vs-kbd overlap checks, volta bar-number clearance, and lyric-excluding note selection.

## Modified & Added Files

| Task | Files |
| :--- | :--- |
| `TLEP-01` | `web/src/assets/fonts/LICENSE.txt`, 4 `.woff2` font files, `web/src/styles/{fonts,tokens,editor}.css`, `web/src/editor/adapters/arrangeNotationPaletteView.ts`, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` |
| `TLEP-02` | `web/src/engraver/core/renderConfig.ts`, `web/src/engraver/adapters/svgDomGeometryExtractor.ts` (`494` LOC), `web/src/editor/adapters/editorShell.ts`, `web/src/engraver/__tests__/{valueObjects,svgGeometryExtractor}.test.ts` |
| `TLEP-03` | `web/e2e/typography-and-layout-polish.spec.ts` (`299` LOC) |
| `TLEP-04` | Verification only (zero source edits) |

## Verification Results

- **Go Core (`go test -race -count=1 ./...`):** Passed across all 12 packages (`cmd/jiwa-cli`, `cmd/jiwa-wasm`, `pkg/core/**`, `pkg/mcp`).
- **Web Typecheck (`npm --prefix web run typecheck`):** Passed (`0` errors).
- **Web Unit Tests (`npm --prefix web run test`):** `65/65` files, `536/536` tests passed (including `arrangeErgonomicsViews.test.ts`, `chromeViews.test.ts`, `valueObjects.test.ts`, `svgGeometryExtractor.test.ts`, and `gate2Parity.test.ts`).
- **Production Build & Bundle Budget (`npm --prefix web run build`):**
  - Entry chunk `index-R_GWKKBu.js`: `101,811 B` raw (`<= 163,840 B`), `28,091 B` gzipped (`<= 61,440 B`)
  - JS chunks: `11` (`>= 4`)
  - Separate static `.woff2` font assets: `4` (`>= 4`), zero external CDN URLs in `fonts.css` / `tokens.css`
- **Playwright E2E (`cd web && npx playwright test e2e/typography-and-layout-polish.spec.ts e2e/studio-home-landing.spec.ts --reporter=list`):** `8/8` passed in `8.6s` (desktop `1280×800`, mobile `390×844`, and Studio Home regression suite).
- **Ontology & Protected Paths:**
  - `bizwf ontology check`: `OK ontology check passed (215 files checked)`
  - `web/src/editor/domain/ports.ts`: exactly `15` `export interface` declarations
  - Zero diffs vs `main` in `pkg/core`, `web/src/contracts`, `web/src/editor/domain/ports.ts`, `docs/ontology.cue`, and `web/public/jiwa-core.wasm`

## Non-Blocking Notes (Out of Blast Radius)

- `web/src/editor/adapters/chromeHeaderView.ts`: The `jiwa ▾` file menu is currently a click toggle without `Escape` or outside-click dismissal; worth adding in a separate header-interaction polish slice.
