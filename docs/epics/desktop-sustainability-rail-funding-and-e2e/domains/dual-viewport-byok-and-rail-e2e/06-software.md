# 06. Software — `dual-viewport-byok-and-rail-e2e` (Wave 2)

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa`)  
> **Domain:** `dual-viewport-byok-and-rail-e2e` (Wave 2 — blocked on Wave 1 `oss-funding-and-rail-policy-ui` defect)  
> **Exclusive Write Path:** `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (`419` LOC, `<= 420` LOC)  
> **Outcome:** **Bounced to `oss-funding-and-rail-policy-ui` (bounce 1/2)** — Track A (`BYOK Studio Render`) and Track B Mobile (`390x844`) passed; Track B Desktop caught a live-resize airgap defect in the production bundle (`web/src/main.ts:37` + `web/src/editor/adapters/editorShell.ts:452`).

---

## Verification Run Before Bounce

| Check | Result | Notes |
| :--- | :---: | :--- |
| Wave 1 preconditions (`.github/FUNDING.yml`, `README.md`, `sustainabilityRailPolicy.ts`, `desktopSustainabilityRailView.ts`) | PASS | Merged on `main` (`55cc1c4`) |
| `ports.ts` / `editorSession.ts` locks | PASS | `15` interfaces, `493` LOC |
| `wc -l web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | PASS | `419` LOC (`<= 420`) |
| `npm --prefix web run typecheck` | PASS | `0` errors |
| `npm --prefix web run build` | PASS | Built in `988ms` |
| Track A: `Desktop 1440x900: BYOK Studio Render...` | PASS | `2.4s` offline (fail-closed `0` hits, LIFO mock, header-only auth, RIFF/WAVE stem, A/B `aria-pressed`) |
| Track B Desktop: `Desktop 1440x900: sustainability rail geometry...` | **FAIL** | Passed Studio Home `0`-node, Arrange disjointness, `.jiwa-header <= 40px`, `0` ad scripts, Rehearse `0`-node; **failed at live resize `1200x900` (`expected 0, received 1`)** |
| Track B Mobile: `Mobile 390x844: zero sustainability rail DOM nodes...` | PASS | `2.0s` offline (shared `#s=` + demo boot, `0` rail nodes, `0` ad scripts, zero overflow) |

---

## Exact Root Cause Reported to `oss-funding-and-rail-policy-ui`

- **Failing Spec & Line:** `web/e2e/byok-studio-render-and-desktop-rail.spec.ts:355` (`assertResizeAirgap` line `230`) — after booting at `1440x900` and calling `page.setViewportSize({ width: 1200, height: 900 })`, `getByTestId("desktop-sustainability-rail")` remained at count `1` for the full `5000ms` timeout (expected `0`).
- **Root Cause:**
  1. `web/src/main.ts:37` snapshots `viewportWidth: window.innerWidth` once at bootstrap into `EditorConfig`.
  2. `web/src/editor/adapters/editorShell.ts:452` (and `:1445` for engraver layout) prefers `this.config.viewportWidth` over live `window.innerWidth`:
     `getViewportWidth: () => this.config.viewportWidth ?? (typeof window !== "undefined" ? window.innerWidth : 1200)`
  3. When `window` fires `"resize"`, `editorShell.ts:474` re-renders `this.lazyPanels.render(this.session.snapshot())`, but `getViewportWidth()` forever returns the frozen boot-time `1440`, so `DesktopSustainabilityRailView` never detaches on resize in the real browser bundle.
- **Note for Wave 1 Fix:** Removing the static `viewportWidth: window.innerWidth` snapshot in `web/src/main.ts:37` (and/or updating `editorShell.ts:452` so a real `resize` switches to live `window.innerWidth` while preserving `config.viewportWidth` overrides for headless unit tests) fixes the live-resize airgap cleanly. Existing unit tests in `byokStudioRender.test.ts` and `lazyStudioPanels.test.ts` pass explicit `config.viewportWidth` (`1440` / `390`), whereas `desktopSustainabilityRailView.test.ts` leaves it unset, which is why unit tests passed while the production bundle failed.

---

## Next Steps After Wave 1 Merges Fix

1. Re-fetch `origin/main` and confirm the Wave 1 live-resize fix is merged.
2. Rebuild `web/dist` and run `cd web && npx playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list` (all `3/3` tests must pass, including Airgap 3 sticky `#s=` + `Edit copy` unlock).
3. Run full `typecheck`, `test`, `build`, `bizwf ontology check --repo . --json`, Charter diff audit, and `./scripts/goal-byok-studio-and-sustainability-oracle.sh` (`6/6` = `100.0%`).
4. Update this artifact and run `bizwf handoff --epic desktop-sustainability-rail-funding-and-e2e --artifact software --domain dual-viewport-byok-and-rail-e2e`.
