# 06. Software Implementation — `web-tokens-and-arrange-domain` (`spacing-tokens-and-arrange-dock-inspector`)

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-tokens-and-arrange-domain` (Wave 1)  
> **Status:** `in_review` / `ready_for_review` (all `W1-01`–`W1-06` oracles passed)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [docs/ontology.cue](../../../../ontology.cue)

## Summary

Implemented the Wave 1 foundation for the Arrange Studio ergonomics epic within the exact declared write scope:

1. **`W1-01` — 4px CSS Token System & 4-Zone Studio Layout**
   - Extended `web/src/styles/tokens.css` inside `:root, :root[data-theme="indigo"]` with `--space-0..8` (exact `4px` steps), `--radius-*`, monotonic `--z-*` ladder (`1..50`), `--text-2xs..2xl`, and 4-zone geometry tokens (`--dock-left-width: 248px`, `--dock-left-collapsed-width: 36px`, `--inspector-right-width: 280px`, `--sheet-gutter`, `--control-height-*`, `--touch-target-min: 44px`). Preserved `lilac`/`pop` color overrides, `--spotlight-dim: 0.28`, and local system font stacks (`0` CDN URLs).
   - Refactored `web/src/styles/editor.css` to consume `var(--space-*)` (`174` uses, `>= 40` target), `var(--radius-*)`, `var(--text-*)`, and `var(--z-*)`; added `min-width: 0` on `.jiwa-main` and `.jiwa-workspace`; added Wave 2 dock, inspector, add-part picker, notation palette, and grouped chrome classes; unified `@media (max-width: 1024px)` hiding `.jiwa-left-dock`, `.jiwa-right-inspector`, and `.jiwa-linter-rail`; extended `prefers-reduced-motion: reduce`.
2. **`W1-02` — Typed `EditorAction` Contracts & Timbre Target Sync**
   - Updated `web/src/editor/domain/actions.ts` to import `PartTimbre`, add `insertAfterPartId` and `timbre` to `AddPart`, add `FocusPart`, and add optional `partId` to `ToggleTimbrePanel`.
   - Updated `web/src/editor/domain/timbrePolicy.ts` (`457` LOC, `+0`) to pass `action.partId ?? snap.timbreTargetPartId` when opening Timbre.
3. **`W1-03` — Pure `staffArrangePolicy.ts` & Unit Tests**
   - Created `web/src/editor/domain/staffArrangePolicy.ts` (`386` LOC, zero DOM/browser/WASM/adapter tokens) implementing `SOLE_PART_REMOVAL_MESSAGE`, `STAFF_ADD_CATALOG` (3 groups, 12 templates; Piano/Organ 2 staves; Bb Clarinet `(-1, -2, 0)`; F Horn `(-4, -7, 0)`), `IsVocalDivisiEligibleSpec`, `CanRemovePartSpec`, `DivisiPartNameVO`, and `StaffArrangePolicy`.
   - Added `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` covering vocal eligibility (Table 3A), divisi naming/Roman-numeral/collision cases (Table 3B), catalog templates and deduplication (Table 3C), `applyFocusPart`, `reconcileAfterPartEdit`, and `resolveDynamicFallbackEvent`.
4. **`W1-04` — Rehearsal Part Reconciliation**
   - Added `RehearsalState.withReconciledParts(score)` in `web/src/editor/domain/rehearsalState.ts` (`464` LOC, `<= 475` budget), preserving dragged stage positions, seeding defaults for newly added parts, resetting removed `focusedPartId` to `"full"`, and pruning removed IDs from `mutedPartIds`.
   - Updated `RehearsalPolicy.reconcileAfterScoreLoad` in `web/src/editor/domain/rehearsalPolicy.ts` (`257` LOC, `<= 260` budget) to reconcile `"edit"` transitions on part-list/position drift and emit `SyncMixState` only when `mixState` changed (leaving `"ghost-accept"` untouched).
   - Added unit tests in `rehearsalState.test.ts` and `rehearsalPolicy.test.ts`.
5. **`W1-05` — `EditorSession` Wiring & Integration Tests**
   - Updated `web/src/editor/domain/editorSession.ts` (`482` LOC, `<= 485` budget) to route `FocusPart`, forward `AddPart` and `RemovePart` strictly typed with zero `as any` casts, guard sole-part `RemovePart` with `AnnouncePolite(SOLE_PART_REMOVAL_MESSAGE)` and `errorBanner: null`, enable non-silent `NoteEntry` `AddDynamic` fallback, and call `StaffArrangePolicy.reconcileAfterPartEdit` on `"edit"` successes.
   - Added end-to-end session integration test in `web/src/editor/domain/__tests__/editorSession.test.ts`.

## Changed Files (Exact Blast Radius)

- Modified: `web/src/styles/tokens.css`, `web/src/styles/editor.css`, `web/src/editor/domain/actions.ts`, `web/src/editor/domain/timbrePolicy.ts`, `web/src/editor/domain/rehearsalState.ts`, `web/src/editor/domain/rehearsalPolicy.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/domain/__tests__/editorSession.test.ts`, `web/src/editor/domain/__tests__/rehearsalState.test.ts`, `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts`
- Added: `web/src/editor/domain/staffArrangePolicy.ts`, `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts`
- Protected/frozen paths: `0` diffs (`ports.ts` untouched at exact `15` `export interface` blocks; `contracts`, `core-client`, `adapters`, `e2e`, `pkg/core`, `cmd`, `docs/ontology.cue`, oracle scripts untouched)

## Verification Results (`W1-06`)

- **CSS Token & Layout Oracle (`W1-01`):** PASS (`var(--space-*)` uses = `174`, monotonic z-ladder `[1, 15, 25, 30, 32, 33, 34, 35, 36, 37, 40, 50]`, `.jiwa-workspace { min-width: 0 }`, unified `@media (max-width: 1024px)`, all Wave 2 classes present, `0` CDN font URLs)
- **Typecheck (`npm --prefix web run typecheck`):** PASS (`0` errors)
- **Unit & Integration Tests (`npm --prefix web run test`):** PASS (`53/53` test files, `422/422` tests, including `domainPurity`, `valueObjects` 15-interface ISP lock, `timbre`, `staffArrangePolicy`, `rehearsalState`, `rehearsalPolicy`, `editorSession`, `gate2Parity`)
- **Ontology Check (`bizwf ontology check --json`):** PASS (`status: "ok"`, `checked_files: 200`, `diagnostics: null`)
- **LOC & Zero-`as any` Audit:** PASS (`editorSession.ts` `482 <= 485`, `rehearsalState.ts` `464 <= 475`, `rehearsalPolicy.ts` `257 <= 260`, `staffArrangePolicy.ts` `386 <= 500`, `timbrePolicy.ts` `457`, zero `as any` in `actions.ts`/`staffArrangePolicy.ts`/`editorSession.ts`)
- **Goal Oracle (`./scripts/goal-arrange-ergonomics-oracle.sh`):** `checks=3/8` (`BIZWF_ORACLE_METRIC=37.5`); all 3 Wave 1 checks PASS (`check:go-core-adjacent-add-part-and-zero-regression`, `check:spacing-and-layout-token-system`, `check:web-typecheck-and-unit-tests`). Remaining 5 checks belong to Wave 2 (`web-arrange-dock-inspector-chrome`), Epic 3 (`agentBridgeModalView.ts`), and Epic 4 (`arrange-ergonomics-and-mcp.spec.ts`).
- **Protected Path Diff:** CLEAN
