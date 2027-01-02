# 06. Software Delivery — `editor-timbre-domain` (`multi-part-voice-character-timbre-editing`)

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Bounded Domain:** `editor-timbre-domain` (Sequential Wave 1)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** `in_review` (`ready_for_review`)

---

## Summary

Implemented pure multi-part timbre targeting, `Selection2D` multi-staff initialization, vocal section group filtering, last-part toggle guarding, mixed-state aggregation, and flat atomic `BatchCommand` synthesis for `editor-timbre-domain` with zero adapter/UI edits, zero entry-bundle growth, and zero edits to locked `ports.ts`.

### Recovery Note (Post-Pause Workspace State)

During the `emergency_force` pause cleanup, the uncommitted Wave 1 edits and untracked `docs/epics/multi-part-voice-character-timbre-editing/` directory were captured in commit `9b460c3` on `fix/acoustic-choir-dsp-and-cc-by-license`. They were restored onto `main` cleanly via `git checkout 9b460c3 -- <owned paths>` + `git reset HEAD` (leaving `fix/acoustic-choir-dsp-and-cc-by-license` untouched) and fully re-verified against every Wave 1 gate below.

---

## Task Execution Log

| Task ID | Status | Changes |
| :--- | :---: | :--- |
| **`ETD-M1`** | `done` | Created pure acyclic `web/src/editor/domain/timbreMultiPartPolicy.ts` (`195` LOC) with `TimbreSectionGroup`, `MultiPartTimbreSummary`, `EffectiveTimbreResolver`, `TogglePartResult`, `SOLE_TARGET_GUARD_MESSAGE`, `UI_MIXED_SHAPE_KEYS`, `RoleSectionGroupSpec`, `TimbreTargetSetVO`, and `TimbreMultiPartPolicy` (`import type` only from `./timbrePolicy` and `./actions`). Added `ETD-M1` unit tests in `web/src/editor/timbre.test.ts` covering `F-1` topologies, click-order normalization, upward/downward `Selection2D` ranges, 4-tier panel-open precedence, lifecycle reconciliation, and all 6 mixed-state cases (`AC2-01..13`, `AC2-B1..B3`, `AC4-01..06`). |
| **`ETD-M2`** | `done` | Added `timbreTargetPartIds: readonly string[]` on `EditorSnapshot` and `ToggleTimbrePart` / `SelectTimbreGroup` variants on `EditorAction` in `web/src/editor/domain/actions.ts` (`366` LOC). Extended `web/src/editor/domain/timbrePolicy.ts` (`474` LOC, `<= 495` ceiling, retains `"BatchCommand"` literal directly) with `collapseCommands`, `initialSnapshotFields`, `targetsForScore`, `summarizeMultiPartTimbre`, `buildSetPresetCommandForParts`, `buildUpdateShapeCommandForParts`, and `buildResetCommandForParts` (single-part builders delegate in 1 line; zero nested `BatchCommand`, at most 1 `SaveCustomTimbre`, no orphan `SaveCustomTimbre` on 0 live targets, explicit `0` overrides preserved, `label: "rehydrate-timbre"` preserved for single-part rehydration). Added `ETD-M2` unit tests (`AC3-01..13`, `AC3-B1..B4`). |
| **`ETD-M3`** | `done` | Updated `web/src/editor/domain/editorSession.ts` (`491` LOC, `+0` net lines), `web/src/editor/domain/studioHomePolicy.ts` (`73` LOC, `+0` net lines), and `web/src/editor/domain/staffArrangePolicy.ts` (`400` LOC) to keep `timbreTargetPartIds` synchronized with `timbreTargetPartId` across boot, load, preset, focus (open vs closed), part removal, Studio Home return, and empty scores. Updated snapshot fixtures in `directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts`, and `staffArrangePolicy.test.ts`, and added `ETD-M3` `EditorSession` lifecycle, `AC3-12`/`AC3-13`, read-only `#s=` inspection, and live hot-swap tests in `web/src/editor/timbre.test.ts`. |
| **`ETD-M4`** | `done` | Passed all static LOC/purity/token/`15`-interface checks, `tsc --noEmit`, full Vitest suite (`75/75` files, `668/668` tests), `vite build` (`index-onYOvHEJ.js` `113,454 B` raw / `30,647 B` gz, `14` chunks, zero circular warnings), `bizwf ontology check` (`status: "ok"`, `239` files, `0` diagnostics), `bizwf check`, protected-path zero-diff check, and `./scripts/goal-expressive-directions-oracle.sh` non-regression (`10/11`, `BIZWF_ORACLE_METRIC=90.91`). |

---

## Modified & Created Files

### Production Code (`web/src/editor/domain/`)
- `web/src/editor/domain/timbreMultiPartPolicy.ts` *(new — `195` LOC)*
- `web/src/editor/domain/actions.ts` *(`366` LOC, `+4`)*
- `web/src/editor/domain/timbrePolicy.ts` *(`474` LOC, `<= 495` ceiling)*
- `web/src/editor/domain/editorSession.ts` *(`491` LOC, `+0` net)*
- `web/src/editor/domain/studioHomePolicy.ts` *(`73` LOC, `+0` net)*
- `web/src/editor/domain/staffArrangePolicy.ts` *(`400` LOC, `+1` net)*

### Tests
- `web/src/editor/timbre.test.ts` *(`+459` lines — `ETD-M1`, `ETD-M2`, `ETD-M3` domain suites; `38/38` passing; `TU4-*` adapter tests untouched)*
- `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` *(`+1`)*
- `web/src/editor/domain/__tests__/studioHomePolicy.test.ts` *(`+2`)*
- `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` *(`+4/-1`)*

`git diff --stat`: `9 files changed, 561 insertions(+), 74 deletions(-)` (plus new `timbreMultiPartPolicy.ts`).

---

## Verification Evidence (`ETD-M4`)

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| **Domain LOC Ratchet** | `awk 'ENDFILE{if(FNR>500){bad=1}} END{exit bad}' web/src/editor/domain/*.ts` | `PASS` (`editorSession.ts=491`, `timbrePolicy.ts=474`, `timbreMultiPartPolicy.ts=195`) |
| **Static Oracle Token** | `grep -q 'BatchCommand' web/src/editor/domain/timbrePolicy.ts` | `PASS` |
| **No `localStorage` in Domain** | `! grep -rn '\blocalStorage\b' web/src/editor/domain/*.ts` | `PASS` |
| **Locked Ports Count** | `grep -c '^export interface ' web/src/editor/domain/ports.ts` | `PASS` (`15`) |
| **TypeScript Typecheck** | `npm --prefix web run typecheck` | `PASS` (`0` errors) |
| **Full Vitest Suite** | `npm --prefix web run test` | `PASS` (`75/75` files, `668/668` tests) |
| **Vite Production Build** | `npm --prefix web run build` | `PASS` (`index-onYOvHEJ.js`: `113,454 B` raw / `30,647 B` gz; `14` chunks; `0 B` entry delta) |
| **Ontology Check** | `bizwf ontology check --json` | `PASS` (`status: "ok"`, `checked_files: 239`, `diagnostics: null`) |
| **Workflow Integrity** | `bizwf check --epic multi-part-voice-character-timbre-editing --json` | `PASS` (`ok: 1`, `failures: 0`) |
| **Protected Paths Diff** | `git diff --name-only -- <protected/Wave 2 paths>` | `PASS` (empty) |
| **Goal Oracle Non-Regression** | `./scripts/goal-expressive-directions-oracle.sh` | `PASS` (`checks=10/11`, `BIZWF_ORACLE_METRIC=90.91`; Check 11 is expected Wave 2 UI hook `timbre-part-chip` in `timbrePanelView.ts`) |

---

## Wave 2 Handoff Contract (`editor-timbre-ui-and-e2e`)

All frozen Wave 1 exports required by `05a-trd-ii.md` §4.3 are live on `web/src/editor/domain/`:
- `TimbreMultiPartPolicy.{resolveTargetPartIds, hasDistinctGroup, resolveActiveGroup, resolveSelectionPartIds}`
- `TimbrePolicy.summarizeMultiPartTimbre(score, targetPartIds, storedCustomTimbres?)`
- `EditorAction`: `ToggleTimbrePart`, `SelectTimbreGroup`, and omitted-`partId` multi-part mutations on `SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`
- `EditorSnapshot.timbreTargetPartIds` strictly synchronized with `timbreTargetPartId === (timbreTargetPartIds[0] ?? null)`
