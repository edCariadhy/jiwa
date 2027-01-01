# 06. Software Implementation — `core`

> **Epic:** `fast-boot-secular-demo-and-dual-viewport-e2e` (`jiwa` — Goal `fast-boot-dual-viewport-and-secular-demo`, Vertical Epic 4 of 4, `--type fast`)  
> **Domain:** `core`  
> **Status:** Complete & verified (ready for Tech Lead review)

## Summary

Implemented the deterministic Playwright E2E suite in `web/e2e/fast-boot-and-secular-demo.spec.ts` (`342` LOC, `<= 500` LOC budget) covering direct bare-`/` auto-loading of the 16-bar SATB Beethoven *"Ode to Joy"* demo, boot-loader removal, lazy studio chunk isolation and on-demand loading, immutable Cache API (`jiwa-immutable-assets-v1`) + Service Worker repeat-visit persistence, cold-context mobile `#s=` rehearsal link chunk airgap, and dual-viewport parity across Desktop (`1440×900`) and Mobile (`390×844`). Zero responsive or shell defects were exposed in `editorShell.ts` or `editor.css`, so neither file was modified. Advanced `./scripts/goal-fast-boot-secular-demo-oracle.sh` from `5/7` to **`7/7` (`BIZWF_ORACLE_METRIC=100.0`, `threshold_ok=True`)**.

## Changed Files (Strict Blast Radius — 1 Source File)

| Task | File | Change |
| :--- | :--- | :--- |
| `FBSD-01` | `web/e2e/fast-boot-and-secular-demo.spec.ts` *(new, 342 LOC)* | Added `attachTrackedSession()` (wraps `attachOfflineGuard`, tracks HTTP `>= 400` responses, and records `/assets/*.js` chunk requests), reusable assertions (`waitForOdeToJoyReady`, `assertHeaderAndNoOverflow`, `assertPositiveNoteBBoxes`, `assertNoArrangeOrAgentNodes`, `assertMobileRehearseTapTargets`), and Tests 1–2 covering bare `/` auto-load (`>= 60` positive-bbox `g.note`, `>= 16` `g.measure`, `.jiwa-boot-loader` detached, 0 legacy *"Abide With Me"* / *"W. H. Monk"* text, 0 `[data-testid="hero-screen"]`) and lazy chunk isolation + on-demand mounting (`timbre-`, `share-stem-`, `agent-`, `modals-`). |
| `FBSD-02` | `web/e2e/fast-boot-and-secular-demo.spec.ts` | Added Tests 3–4 covering `jiwa-immutable-assets-v1` Cache API persistence (`jiwa-core.wasm?v=` and `verovio-wasm.wasm?v=` on first load, `awaitServiceWorkerControlled()` + reload, then `jiwa-core.wasm?v=` + `demos/ode-to-joy.jiwa.json?v=` and repeat-visit render) and cold-context Mobile (`390×844`) `#s=` rehearsal links (0 `arrange-`, `agent-`, `share-stem-`, `timbre-`, `modals-` chunks, 0 visible Arrange/Agent DOM nodes, header `<= 40px` / `<= 6` controls, zero horizontal overflow, `>= 4` tap targets `>= 44×44px`). |
| `FBSD-03` | `web/e2e/fast-boot-and-secular-demo.spec.ts` | Added Tests 5–6 covering Desktop (`1440×900`) interactive editing (`New: Single Melody` + `c`) and playback (`Space` `aria-pressed` toggle) parity with `scripts/goal-verify.sh`, and Mobile (`390×844`) bare-URL (`/?audio=synth`) auto-load + Rehearse dock parity. No defects surfaced in `editorShell.ts` or `editor.css`; left both untouched. |
| `FBSD-04` | *(verification only)* | Verified typecheck, unit tests, production build, `bizwf ontology check`, Charter path guardrails, and `./scripts/goal-fast-boot-secular-demo-oracle.sh` (`7/7`, `100.0`). Restored `web/public/jiwa-core.wasm` after Oracle Check 1. |

## Verification Notes & Fixes During Implementation

- On the first Playwright run, Tests 1, 3, 4, 5, and 6 passed immediately. Test 2 hit a Playwright strict-mode match on `.jiwa-modal` (matching both Keyboard Shortcuts and the hidden Agent modal); scoped Test 2's assertion to `page.getByRole("dialog", { name: "Keyboard Shortcuts" }).locator(".jiwa-modal")` without weakening any assertion. Re-run passed **`6/6` in `8.5s`**.

## Bundle & Runtime Metrics

- **Spec file size:** `342` LOC (`<= 500` LOC ceiling)
- **Total JS chunks:** `10` (`vite build` in `710ms`)
- **Entry chunk:** `index-C0r6eVdp.js` — **`98,438 B` raw / `27,404 B` gzip-9** (`<= 163,840 B` raw / `<= 61,440 B` gzip-9)
- **Zero-touch check:** Clean across `pkg/**`, `cmd/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/public/demos/**`, `web/public/sw.js`, `web/public/jiwa-core.wasm`, `web/vite.config.ts`, `web/index.html`, `scripts/goal-fast-boot-secular-demo-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.

## Verification Evidence

- **Playwright E2E (`(cd web && npx playwright test e2e/fast-boot-and-secular-demo.spec.ts --reporter=list)`):** PASS (`6 passed (8.5s)`)
- **TypeScript (`npm --prefix web run typecheck`):** PASS (`tsc --noEmit`, 0 errors)
- **Unit & Parity Tests (`npm --prefix web run test`):** PASS (`63 / 63` test files, `521 / 521` tests)
- **Production Build (`npm --prefix web run build`):** PASS (`index-C0r6eVdp.js` `98,438 B` raw / `27,404 B` gzip-9 across `10` JS chunks)
- **Ontology Check (`bizwf ontology check --json`):** `{"schema":"ontology/v1","repo":"jiwa","status":"ok","checked_files":213,"diagnostics":null}`
- **Goal Oracle (`./scripts/goal-fast-boot-secular-demo-oracle.sh`):**
  - `BIZWF_ORACLE_METRIC=100.0`
  - `FAST_BOOT_SECULAR_DEMO_SUMMARY: checks=7/7 threshold_ok=True`
- **Path Guardrails:** `git diff --name-only main` empty across all Forbidden/Protected/out-of-scope paths (`web/public/jiwa-core.wasm` restored after Check 1).
