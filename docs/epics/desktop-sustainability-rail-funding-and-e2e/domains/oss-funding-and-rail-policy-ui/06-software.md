# 06. Software Implementation — `oss-funding-and-rail-policy-ui`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2)  
> **Bounded Domain:** `oss-funding-and-rail-policy-ui` (Execution Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [docs/ontology.cue](../../../../ontology.cue)  
> **Status:** Complete (Bounce 1 rework verified) — ready for Tech Lead review (`bizwf handoff`)

---

## Summary

Implemented Wave 1 (`OFRP-01` through `OFRP-06`) within the exact declared write paths:

1. **OSS Funding Hygiene (`OFRP-01`):**
   - Added `.github/FUNDING.yml` (`github: edCariadhy` + HTTPS `custom:` URLs for Saweria and Trakteer).
   - Added a quiet `## Support jiwa` section to `README.md` before `## License`.
   - Left `web/index.html` untouched with `0` ad-network references.
2. **Pure Zero-DOM Domain Policy (`OFRP-02`):**
   - Created `web/src/editor/domain/sustainabilityRailPolicy.ts` (`226` LOC, `<= 500` LOC ratchet, zero DOM/browser imports) with `SponsorUrlVO`, `SponsorCardVO`, `IsDesktopViewportWidthSpec`, `IsSustainabilityRailEligibleSpec`, `IsSafeSponsorUrlSpec`, and `SustainabilityRailPolicy`.
   - Added `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts` (`43` tests covering `ELIG-01..ELIG-14`, `CFG-01..CFG-17`, exact `60/140/32` length bounds, case-insensitive schemes/ad-hosts, malformed inputs, and offline default fallback).
3. **Physical `0`-Node Rail Adapter (`OFRP-03`):**
   - Created `web/src/editor/adapters/desktopSustainabilityRailView.ts` (`134` LOC, `<= 220` LOC, zero HTML-injection sinks) implementing `DockableSustainabilityRail` with comment-anchor `insertBefore` / physical `remove()`, `.textContent`-only rendering, `target="_blank"` + `rel="noopener noreferrer"`, and idempotent `dispose()`.
   - Added `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts` covering physical detachment across all ineligible modes, literal-text XSS safety, `0` `fetch` calls, and `dispose()` teardown.
4. **Inspector Comment Anchor & Non-Overlapping Footer CSS (`OFRP-04`):**
   - Updated `web/src/editor/adapters/arrangeRightInspectorView.ts` to export 3-method `DockableSustainabilityRail`, add optional `sustainabilityRail` dep & `attachSustainabilityRail`, append `jiwa-anchor:sustainability-rail` below `.jiwa-inspector-body`, and invoke `sustainabilityRail?.render(snap)` on every render pass (including `!vm.visible`). Left `ArrangeRightInspectorViewModel` and `reconcileTimbreHost` unchanged.
   - Updated `web/src/styles/editor.css` with `.jiwa-sustainability-rail*` (`flex: 0 0 auto` footer styling) while leaving `web/src/styles/tokens.css` (`--inspector-right-width: 276px`) untouched.
5. **Lazy Arrange Import, Sticky `#s=` & Live Resize Teardown (`OFRP-05`):**
   - Updated `web/src/editor/adapters/lazyStudioPanels.ts` (`469` LOC, `<= 500` LOC, exact `7` slots) to dynamically `import("./desktopSustainabilityRailView")` inside `loadArrangeBundle()` and call `sustainabilityRail?.dispose()` inside `dispose()`.
   - Updated `web/src/editor/adapters/editorShell.ts` with session-sticky `openedFromSharedLink` (captured in `mount()` and `HydrateRehearsalLink`), `isSharedRehearsalLink` predicate, and `window` `resize` listener removed cleanly via `unsubs` on `dispose()`.
   - Extended `desktopSustainabilityRailView.test.ts` with `EditorShell` + `LazyStudioPanels` lifecycle tests for live resize (`1440 -> 1279 -> 1280 -> 1200 -> 1440`), sticky `#s=` across `ForkToArrange` (`Edit copy`), and `dispose()` resize listener removal.

---

## Files Changed

| Path | Action | Notes |
| :--- | :--- | :--- |
| `.github/FUNDING.yml` | Create | GitHub Sponsors (`edCariadhy`) + Saweria/Trakteer HTTPS custom entries |
| `README.md` | Modify (`+4`) | Concise `## Support jiwa` section before `## License` |
| `web/src/editor/domain/sustainabilityRailPolicy.ts` | Create (`226` LOC) | Pure zero-DOM VOs, `BaseSpec<T>` specs, and `SustainabilityRailPolicy` |
| `web/src/editor/domain/__tests__/sustainabilityRailPolicy.test.ts` | Create | `43` unit tests (`ELIG-01..14`, `CFG-01..17`, spec composition, VOs) |
| `web/src/editor/adapters/desktopSustainabilityRailView.ts` | Create (`134` LOC) | Physical `0`-node DOM adapter implementing `DockableSustainabilityRail` |
| `web/src/editor/adapters/__tests__/desktopSustainabilityRailView.test.ts` | Create | Adapter unit + `EditorShell` lifecycle integration tests (`7` tests) |
| `web/src/editor/adapters/arrangeRightInspectorView.ts` | Modify (`+22/-1`) | Exports `DockableSustainabilityRail` (`3` methods), adds comment anchor |
| `web/src/editor/adapters/lazyStudioPanels.ts` | Modify (`+12/-4`, `469` LOC) | Dynamic `import("./desktopSustainabilityRailView")`, `dispose()` cleanup |
| `web/src/editor/adapters/editorShell.ts` | Modify (`+13/-1`) | Sticky `openedFromSharedLink`, `isSharedRehearsalLink`, `window` `resize` teardown |
| `web/src/styles/editor.css` | Modify (`+33`) | `.jiwa-sustainability-rail*` `flex: 0 0 auto` inspector footer styles |
| `web/src/main.ts` | Modify (`-1`) | Bounce 1 fix: removed static `viewportWidth: window.innerWidth` bootstrap snapshot so `EditorShell` reads live `window.innerWidth` on resize |

---

## Verification Evidence (`OFRP-06`)

- **`npm --prefix web run typecheck`:** exit `0`
- **`npm --prefix web run test`:** `81 passed (81)` test files, `776 passed (776)` tests (including `domainPurity.test.ts`, `sustainabilityRailPolicy.test.ts`, `desktopSustainabilityRailView.test.ts`, `arrangeErgonomicsViews.test.ts`, `lazyStudioPanels.test.ts`, `editorShell.test.ts`)
- **`npm --prefix web run build`:** exit `0` in `978ms`; entry chunk `dist/assets/index-DykTxWMr.js` is `120.53 kB` raw (`32.54 kB` gzip) and `dist/assets/desktopSustainabilityRailView-kIEsUQ4_.js` is lazily code-split at `2.02 kB` raw (`0.85 kB` gzip)
- **`bizwf ontology check --repo . --json`:** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":252,"diagnostics":null}`
- **Structural Ratchets (`RATCHETS_OK`):**
  - `web/src/editor/domain/ports.ts`: `15` exported interfaces (untouched)
  - `web/src/editor/domain/editorSession.ts`: `493` LOC (untouched)
  - `web/src/editor/domain/sustainabilityRailPolicy.ts`: `226` LOC (`<= 500`)
  - `web/src/editor/adapters/desktopSustainabilityRailView.ts`: `134` LOC (`<= 220`), zero HTML-injection sinks
  - `web/src/editor/adapters/lazyStudioPanels.ts`: `469` LOC (`<= 500`), exact `7` slots
- **Protected / Forbidden Paths (`GATE_OK`):** zero diff on `pkg/core`, `web/vite.config.ts`, `web/index.html`, `web/src/styles/tokens.css`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/editorSession.ts`, `docs/ontology.cue`, `.github/workflows`, `scripts/goal-byok-studio-and-sustainability-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus`, `.bizwf/goals`
- **Frozen Goal Oracle (`./scripts/goal-byok-studio-and-sustainability-oracle.sh`):**
  - `BIZWF_ORACLE_METRIC=66.67`
  - `BYOK_STUDIO_SUSTAINABILITY_SUMMARY: checks=4/6 threshold_ok=False`
  - Remaining `2/6` failures are Wave 2's Playwright E2E spec (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`), owned by `dual-viewport-byok-and-rail-e2e`.

## Bounce 1 Rework — Live Resize Fix (`dual-viewport-byok-and-rail-e2e`)

- **Root Cause:** `web/src/main.ts:37` froze `viewportWidth: window.innerWidth` at bootstrap into `EditorConfig`, causing `EditorShell.getViewportWidth()` (`editorShell.ts:452`) and `executeRender()` (`editorShell.ts:1445`) to keep returning the stale boot width (`1440`) after resizing to `1200x900`.
- **Minimal Fix:** Removed `viewportWidth: window.innerWidth` from `parseConfig()` in `web/src/main.ts` (`-1` line), preserving optional `config.viewportWidth` overrides for headless unit tests (`byokStudioRender.test.ts`, `lazyStudioPanels.test.ts`).
- **Verification:**
  - `npm --prefix web run typecheck`: exit `0`
  - `npm --prefix web run test`: `81 passed (81)` test files, `776 passed (776)` tests
  - `npm --prefix web run build`: exit `0` in `905ms` (`dist/assets/index-rx-i3tQ1.js` `120.50 kB` raw / `32.53 kB` gzip)
  - `cd web && npx playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list`: `3 passed (6.6s)` (BYOK Studio Render + live resize/Rehearse/sticky `#s=` airgap + mobile `390x844` overflow/airgap)
  - `bizwf ontology check --repo . --json`: `status: "ok"` (`252` files, `0` diagnostics)
  - `RATCHETS_OK` & `GATE_OK` (zero diff on forbidden/protected paths)
- **PR #155 Scope Cleanup:** Removed the two accidentally swept Wave 2 files (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts` and `docs/epics/desktop-sustainability-rail-funding-and-e2e/domains/dual-viewport-byok-and-rail-e2e/06-software.md`) via a normal follow-up revert commit so PR #155 strictly contains `web/src/main.ts` and `docs/epics/desktop-sustainability-rail-funding-and-e2e/domains/oss-funding-and-rail-policy-ui/06-software.md` (with `0701271` preserved in git history for Wave 2).

## Non-Blocking Note

- `03c-test-fixtures.md` (`AC-6` grep snippet) checks `--inspector-right-width: 276px` in `web/src/styles/editor.css`; the token is canonically defined in `web/src/styles/tokens.css:94` (imported by `editor.css`), as reflected in `05b-tasks.md` `OFRP-04`.
