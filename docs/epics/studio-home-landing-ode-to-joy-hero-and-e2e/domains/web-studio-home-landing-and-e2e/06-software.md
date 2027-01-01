# 06. Software Implementation — `web-studio-home-landing-and-e2e`

> **Epic:** `studio-home-landing-ode-to-joy-hero-and-e2e` (`jiwa` — Goal `studio-home-landing-and-ode-to-joy-hero`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `web-studio-home-landing-and-e2e` *(Wave 1)*  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md)  
> **Oracle Result:** `BIZWF_ORACLE_METRIC=100.0` | `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`

---

## Summary

Bare `/` visits now land immediately on a Figma/MuseScore-style Studio Home (`[data-testid="studio-home"]`) with `.jiwa-sheet` hidden while Go WASM, Verovio, and `ode-to-joy.jiwa.json` warm concurrently in the background. The legacy 1-bar cadence stub and hymn copy are deleted in favor of a lazily loaded `HeroAuditionController` that compiles and plays Beethoven's real 16-bar SATB *Ode to Joy* score with live S/A/T/B voice spotlights and clean teardown. Arrangers can return to Studio Home from both the `jiwa ▾` File Menu and `Cmd+K` Command Palette behind a dirty-discard guard, first-time visitors can open Agent Studio directly on the MCP tab without loading a score, and `#s=1...` shared rehearsal links bypass Studio Home with zero `arrange-`, `agent-`, or `modals-` chunks fetched.

## Task Completion Matrix (`SH-01` – `SH-07`)

| Task | Status | Key Changes |
| :--- | :---: | :--- |
| **`SH-01`** | **Done** | Added `AgentModalTab`, `ReturnToStudioHomeRequested`, `ReturnToStudioHome`, `ConfirmReturnToStudioHome`, `OpenAgentBridge.initialTab`, new pure `studioHomePolicy.ts` (`67` LOC), updated `CanOpenAgentBridgeSpec` (`agentBridgePolicy.ts`), wired `editorSession.ts` (`485` LOC), added `studioHomePolicy.test.ts` and expanded `agentBridgePolicy.test.ts` |
| **`SH-02`** | **Done** | Updated `SheetViewport` (`root.hidden = true` init, `renderVisibility`, `clear`), created lazy `heroAuditionController.ts` with `auditionGen` fencing, SATB part-ID role extraction, plan caching, live spotlights, and clean teardown; added `heroAuditionController.test.ts` |
| **`SH-03`** | **Done** | Replaced `emptyPresetView.ts` stub (`HERO_CADENCE_STEPS` deleted, zero legacy hymn copy) with `[data-testid="studio-home"]`, 16-bar *Ode to Joy* hero + 3 grouped cards (`studio-home-templates`, `studio-home-import`, `studio-home-agent`); updated responsive `tokens.css`-based styles in `web/src/styles/editor.css` |
| **`SH-04`** | **Done** | Prepended `"Studio Home"` (`studio-home-menu-btn`) under `"Open & Import"` in `chromeHeaderView.ts` (preserving 4 headings, 6 header groups, contiguous preset order); added `"Studio Home"` under `"score-file"` in `commandPaletteView.ts`; updated `agentBridgeModalView.ts` for score-optional MCP auto-tab sync, null-score BYOK guard/hint, and warmup-aware live MCP self-test |
| **`SH-05`** | **Done** | Updated `lazyStudioPanels.ts` to dynamically import `emptyPresetView` + `heroAuditionController` and pass `ensureMcpReady`; replaced `bootBareWithDemo` in `editorShell.ts` with non-blocking bare `/` Studio Home boot, background warmup + `ensureEnginesReady()` fence, `ConfirmReturnToStudioHome` dirty-guarded teardown, `pbObs.onEnded` hero reset, and `viewport.renderVisibility` |
| **`SH-06`** | **Done** | Reconciled and expanded `chromeViews.test.ts`, `agentBridgeUi.test.ts`, `lazyStudioPanels.test.ts` (kept `T8`, added `T9`), and `editorShell.test.ts` (bare `/` landing, parallel warmup, failure silence, cold-click fence, dirty-discard cancel/confirm, malformed `#s=` error preservation, score-optional MCP) |
| **`SH-07`** | **Done** | Created dual-viewport `web/e2e/studio-home-landing.spec.ts` covering Desktop `1440x900`, Mobile `390x844`, real 16-bar audition + `>= 60` SVG `g.note` elements, Return Home dirty guard, score-optional MCP live self-test, and `#s=` zero-chunk bypass; passed full `6/6` goal oracle |

## Modified & Created Files (Within Charter Write Scope)

### Created
- `web/src/editor/domain/studioHomePolicy.ts` (`67` LOC)
- `web/src/editor/domain/__tests__/studioHomePolicy.test.ts`
- `web/src/editor/adapters/heroAuditionController.ts`
- `web/src/editor/adapters/__tests__/heroAuditionController.test.ts`
- `web/e2e/studio-home-landing.spec.ts`

### Modified
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/effects.ts`
- `web/src/editor/domain/agentBridgePolicy.ts`
- `web/src/editor/domain/editorSession.ts` (`485` LOC)
- `web/src/editor/domain/__tests__/agentBridgePolicy.test.ts`
- `web/src/editor/adapters/sheetViewport.ts`
- `web/src/editor/adapters/emptyPresetView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/agentBridgeModalView.ts`
- `web/src/editor/adapters/lazyStudioPanels.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/styles/editor.css`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/adapters/__tests__/agentBridgeUi.test.ts`
- `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`

## Verification Evidence

| Gate | Command | Result |
| :--- | :--- | :--- |
| **Pure Domain & LOC Ratchets** | `wc -l`, `ports.ts` count, `domainPurity.test.ts`, `valueObjects.test.ts`, `studioHomePolicy.test.ts`, `agentBridgePolicy.test.ts`, `editorSession.test.ts` | **PASS** (`5/5` files, `43/43` tests; `studioHomePolicy.ts` = `67` LOC, `editorSession.ts` = `485` LOC, `ports.ts` = `15` exported interfaces untouched) |
| **Typecheck & Full Web Unit Suite** | `npm --prefix web run typecheck && npm --prefix web run test` | **PASS** (`0` TS errors; `65/65` test files, `535/535` tests) |
| **Ontology Conformance** | `bizwf ontology check --json` | **PASS** (`status: "ok"`, `checked_files: 215`, `diagnostics: null`) |
| **Production Build & Bundle Budget** | `npm --prefix web run build` | **PASS** (`index-7lMj90fo.js` = `101,631 B` raw / `27,919 B` gz; `11` split JS chunks; `heroAuditionController-*.js` = `2.82 kB` lazy) |
| **Dual-Viewport Playwright E2E** | `cd web && npx playwright test e2e/studio-home-landing.spec.ts --reporter=list` | **PASS** (`6/6` passed in `6.2s`; Desktop `1440x900` + Mobile `390x844`; `0` console/page/HTTP `>= 400` errors) |
| **Goal Oracle (All 6 Checks)** | `./scripts/goal-studio-home-oracle.sh` | **PASS** (`BIZWF_ORACLE_METRIC=100.0`, `STUDIO_HOME_SUMMARY: checks=6/6 threshold_ok=True`) |
| **Protected / Forbidden Paths** | `git checkout -- web/public/jiwa-core.wasm` + `git diff --name-only` check | **PASS** (`GUARDRAILS_OK`; zero diffs in `pkg/core`, `ports.ts`, `docs/ontology.cue`, oracle scripts, corpus, or protected harness files) |

## Notes on Refinements & Test Fixes
- Initial E2E run hit two test-selector issues only (zero production defects): in Test 3, Verovio's dynamic mark (`dyn_331`) intercepted pointer clicks at the center of the first note (resolved by clicking the sheet canvas and entering a note via `n`/`c`); in Test 5, `satb-choir` is an empty rest-only preset (resolved by sharing the engraved 16-bar *Ode to Joy* score and asserting `>= 60` SVG `g.note` elements on the `#s=` receiver).
- `studioHomePolicy.ts` was trimmed by 4 lines after the full oracle run to sit strictly at `67` LOC (`<= 70`), followed by re-running `typecheck` and all 5 pure domain test suites (`43/43` passed).
- Unrelated untracked directory `.bizwf/goals/rule-packs-and-engraved-header/` existed prior to this session and was left untouched.
