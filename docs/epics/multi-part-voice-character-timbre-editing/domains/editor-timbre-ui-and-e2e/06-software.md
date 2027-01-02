# 06. Software Delivery — `editor-timbre-ui-and-e2e` (`multi-part-voice-character-timbre-editing`)

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Bounded Domain:** `editor-timbre-ui-and-e2e` (Wave 2 of 2)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** `in_review` (`ready_for_review`)

---

## Summary

Extracted a pure zero-DOM `TimbrePanelViewModel` Value Object and upgraded `TimbrePanelView`, `ArrangeRightInspectorView`, and `editor.css` with focus-stable cached multi-part chips, role-aware section shortcuts (`All`, `Upper`, `Lower`), mixed-state badge/select/slider indicators, backward-compatible single/multi-part dispatch, and multi-staff `Selection2D` handoff. Verified with comprehensive Vitest adapter tests (`AC-5`–`AC-8`), an offline Chromium Playwright E2E spec on the Ode to Joy SATB demo (`AC-9`–`AC-11`), zero entry-bundle growth (`-5 B` raw / `+1 B` gz), clean ontology check, and **`11/11` (`100.0%`)** on `./scripts/goal-expressive-directions-oracle.sh`.

---

## Task Execution Log

| Task ID | Status | Changes |
| :--- | :---: | :--- |
| **`ETUI-01`** | `done` | Created pure zero-DOM `web/src/editor/adapters/timbrePanelViewModel.ts` (`138` LOC, `<= 160` ceiling) projecting `targetPartIds`, `summary`, `canShowGroups`, `hasUpperGroup`, `hasLowerGroup`, `activeGroup`, `canMutate`, `canDeleteCustom`, `isPartTargeted`, `isSoleSelected`, `isFieldMixed`, `mixedBadgeText`, `partOptionsSignature` (`partId:name:role`), and `presetOptionsSignature`. Zero DOM globals or HTML sinks. |
| **`ETUI-02`** | `done` | Updated `web/src/editor/adapters/timbrePanelView.ts` (`475` LOC, `<= 495` ceiling) re-exporting `TimbrePanelViewModel`, adding cached `timbre-part-chip` buttons (`Map<string, HTMLButtonElement>`), `timbre-group-all`/`upper`/`lower`, `timbre-mixed-badge` (`role="status"`, `aria-live="polite"`), persistent disabled hidden `"Mixed presets…"` option outside `Built-In` `<optgroup>` (`14` built-in options preserved), `"Mixed"` slider outputs (`aria-valuetext="Mixed"`), sole-chip focus guard (`data-sole-selected="true"`, never disabled), and backward-compatible `singleTargetScope()` dispatch. Holds required oracle tokens directly; zero HTML sinks. |
| **`ETUI-03`** | `done` | Updated `web/src/editor/adapters/arrangeRightInspectorView.ts` (`193` LOC, `<= 210` ceiling) to omit `partId` in `buildSoundTabAction()` iff `Selection2D` spans `>= 2` parts via `TimbreMultiPartPolicy.resolveSelectionPartIds`. Added flex-wrap, `min-width: 0`, pressed-state, and amber mixed-state CSS in `web/src/styles/editor.css` (`+60` lines). |
| **`ETUI-04`** | `done` | Extended `web/src/editor/timbre.test.ts` (`+290` lines; `42/42` passing) and `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` (`+34` lines; `4/4` passing) covering `AC-5` topologies, `AC-6` mixed-state badge/select/sliders, `AC-7` focus stability, role cache invalidation & XSS safety, and `AC-8` single/multi-part dispatch, `#s=` lock, live hot-swap, and `Selection2D` multi-part tab handoff. |
| **`ETUI-05`** | `done` | Created offline Chromium Playwright E2E spec `web/e2e/multi-part-timbre-edit.spec.ts` verifying Ode to Joy SATB chips, last-part guard, section shortcuts, Tenor+Bass atomic edits (untouched Soprano+Alto), mixed-state detection, 1-step Undo/Redo, desktop (`1440x900`) and mobile (`390x844` Rehearse floating drawer) zero horizontal overflow, and zero network/console/HTTP errors (`1 passed in 3.4s`). |
| **`ETUI-06`** | `done` | Passed Go core (`go test -race -count=1 ./pkg/core/...`), TS typecheck, full Vitest suite (`75/75` files, `673/673` tests), Vite production build (`14` chunks; `index-hOwB7KPH.js` `113,449 B` raw / `30,648 B` gz), protected paths zero-diff check, `multi-part-timbre-edit.spec.ts` + `expressive-directions-and-director-notes.spec.ts` E2E specs (`3/3` passed), `bizwf ontology check` (`240` files, `0` diagnostics), and `./scripts/goal-expressive-directions-oracle.sh` (`checks=11/11`, `BIZWF_ORACLE_METRIC=100.0`). |

---

## Modified & Created Files

### Production Code & Styles
- `web/src/editor/adapters/timbrePanelViewModel.ts` *(new — `138` LOC)*
- `web/src/editor/adapters/timbrePanelView.ts` *(`475` LOC)*
- `web/src/editor/adapters/arrangeRightInspectorView.ts` *(`193` LOC)*
- `web/src/styles/editor.css` *(`+60` lines)*

### Tests
- `web/src/editor/timbre.test.ts` *(`+290` lines — `ETUI-04` adapter tests; existing tests untouched)*
- `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` *(`+34` lines)*
- `web/e2e/multi-part-timbre-edit.spec.ts` *(new)*

`git diff --stat`: `5 files changed, 594 insertions(+), 195 deletions(-)` (plus new `timbrePanelViewModel.ts` and `multi-part-timbre-edit.spec.ts`).

---

## Verification Evidence (`ETUI-06`)

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **File-Size Ceilings** | `wc -l timbrePanelViewModel.ts timbrePanelView.ts arrangeRightInspectorView.ts` | `PASS` (`138 <= 160`, `475 <= 495`, `193 <= 210`) |
| **Zero HTML Sinks / Purity** | `! grep -nE "innerHTML\|outerHTML\|insertAdjacentHTML" ...` + zero DOM globals in VM | `PASS` |
| **Oracle Static Tokens** | `timbre-part-chip`, `timbre-group-all`, `timbre-mixed-badge` in `timbrePanelView.ts` | `PASS` |
| **Go Core** | `go test -race -count=1 ./pkg/core/...` | `PASS` (all 9 packages green) |
| **TypeScript Typecheck** | `npm --prefix web run typecheck` | `PASS` (`0` errors) |
| **Full Vitest Suite** | `npm --prefix web run test` | `PASS` (`75/75` files, `673/673` tests) |
| **Vite Production Build** | `npm --prefix web run build` | `PASS` (`index-hOwB7KPH.js`: `113,449 B` raw / `30,648 B` gz; `14` chunks; `timbre-B9ySysNm.js`: `27,890 B` raw / `7.45 kB` gz; `-5 B` raw / `+1 B` gz vs Wave 1) |
| **Protected Paths Diff** | `git diff --exit-code web/src/editor/domain/ports.ts web/vite.config.ts docs/ontology.cue web/e2e/ac27-customizable-playback-timbre.spec.ts` | `PASS` (empty) |
| **New & Active E2E Specs** | `npx playwright test e2e/multi-part-timbre-edit.spec.ts e2e/expressive-directions-and-director-notes.spec.ts` | `PASS` (`3/3` in `8.9s`) |
| **Ontology Check** | `bizwf ontology check --repo .` | `PASS` (`240` files checked) |
| **Goal Oracle Gate** | `./scripts/goal-expressive-directions-oracle.sh` | `PASS` (`BIZWF_ORACLE_METRIC=100.0`, `EXPRESSIVE_DIRECTIONS_SUMMARY: checks=11/11 threshold_ok=True`) |

### Note on Frozen Legacy Spec (`web/e2e/ac27-customizable-playback-timbre.spec.ts`)
When run directly, the frozen `web/e2e/ac27-customizable-playback-timbre.spec.ts` timed out in test 1 looking for the pre-existing legacy button `"Abide With Me (Demo)"` (replaced on `main` by the secular Ode to Joy landing button `hero-open-score-btn`). Because `ac27-customizable-playback-timbre.spec.ts` is listed under Frozen / Forbidden Paths in `05b-tasks.md`, it was left untouched; all timbre behaviors on the live Ode to Joy demo are covered by `web/e2e/multi-part-timbre-edit.spec.ts` and `web/src/editor/timbre.test.ts`.
