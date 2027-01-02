# 06. Software — `dual-viewport-byok-and-rail-e2e`

> **Epic:** `desktop-sustainability-rail-funding-and-e2e` (`jiwa` — Goal `byok-studio-audio-render-and-desktop-sustainability`, Vertical Epic 2 of 2 — Final)  
> **Bounded Domain:** `dual-viewport-byok-and-rail-e2e` (Wave 2 — after Wave 1 `oss-funding-and-rail-policy-ui` PR #154 + live-resize fix PR #155 `642e0c3`)  
> **Exclusive Write Path:** `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (`419` LOC, `<= 420` LOC)  
> **Status:** Complete — ready for Tier 2 Tech Lead review (`6/6` = `100.0%` frozen goal oracle)

---

## Summary

Implemented the offline-deterministic dual-viewport Playwright verification suite at `web/e2e/byok-studio-render-and-desktop-rail.spec.ts` (`419` LOC) covering `AC-8`, `AC-9`, and `AC-10`.

During Wave 2 verification, this suite caught a real production defect where `web/src/main.ts:37` froze `viewportWidth: window.innerWidth` at boot so live resize never detached the desktop sustainability rail. We bounced the defect to `oss-funding-and-rail-policy-ui` (bounce `1/2`), Wave 1 fixed and merged it in PR #155 (`642e0c3`), and re-running the full verification pipeline now passes every check cleanly at `6/6` (`100.0%`).

## Delivered Structure (`web/e2e/byok-studio-render-and-desktop-rail.spec.ts`)

- **Pure Value Objects & Specifications:**
  - `Pcm16WavFixture`: canonical silent mono PCM16 WAV builder (`4454` bytes, `22050 Hz`) and outbound `data:audio/wav;base64,...` parser validating `>= 44` bytes, `"RIFF"`, and `"WAVE"`.
  - `ViewportBoundingBox`: fail-fast positive-dimension bounding-box wrapper with `isHeightWithin(maxPx)`.
  - `DisjointFromSheetSpec`: strict non-overlap check against `.jiwa-sheet` (`1px` tolerance).
  - `NoAdNetworkScriptSpec`: rejects `<script>` `src` or inline content matching `/googlesyndication|doubleclick|pagead2/i`.
- **Playwright Adapters (`<= 3` methods per interface):**
  - `ByokMockRouteHandler` (`ByokMockController`): installed strictly **after** `bootSatbEditorOffline` (LIFO route precedence), verifying `POST`, non-empty `Authorization` header, zero API key in URL, and valid outbound RIFF/WAVE stem bytes before fulfilling `200 OK` `audio/wav`.
  - `PageFailureCollector` (`CleanSessionVerifier`): wraps `bootSatbEditorOffline` with HTTP `>= 400` response tracking.
- **3 Focused E2E Scenarios (`0` `waitForTimeout`, `toHaveCount(0)` physical airgap, fresh cold-boot page for `#s=`):**
  1. `Desktop 1440x900: BYOK Studio Render fail-closed validation, WAV wire check, and A/B audition` (`AC-8`)
  2. `Desktop 1440x900: sustainability rail geometry, header budget, zero ad scripts, and Rehearse / resize / sticky #s= airgap` (`AC-9` Desktop)
  3. `Mobile 390x844: zero sustainability rail DOM nodes, zero ad scripts, and zero horizontal overflow on shared #s= link and demo score` (`AC-9` Mobile)

## Deterministic Verification Results

| Gate | Command | Result |
| :--- | :--- | :--- |
| LOC Budget | `wc -l web/e2e/byok-studio-render-and-desktop-rail.spec.ts` | PASS (`419` `<= 420`) |
| Typecheck | `npm --prefix web run typecheck` | PASS (`0` errors) |
| Production Build | `npm --prefix web run build` | PASS (`972ms`) |
| Playwright E2E | `(cd web && npx playwright test e2e/byok-studio-render-and-desktop-rail.spec.ts --reporter=list)` | PASS (`3 passed`, `6.6s`) |
| Ontology Check | `bizwf ontology check --repo . --json` | PASS (`status: "ok"`, `252` files, `0` diagnostics) |
| Frozen Goal Oracle | `./scripts/goal-byok-studio-and-sustainability-oracle.sh` | PASS (`BIZWF_ORACLE_METRIC=100.0`, `checks=6/6`, `threshold_ok=True`) |
| Charter Path Audit | `git diff --exit-code` across forbidden/protected paths | PASS (zero forbidden edits; `ports.ts` = `15` interfaces, `editorSession.ts` = `493` LOC) |

## Non-Blocking Notes

- `web/src/editor/adapters/editorShell.ts:1445` still prefers `this.config.viewportWidth` over live `window.innerWidth` for engraver layout; PR #155 removed the static snapshot in `web/src/main.ts:37`, so production uses live `window.innerWidth` everywhere, while headless unit tests can still inject `config.viewportWidth`.
