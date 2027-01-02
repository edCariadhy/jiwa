# 05b. Implementation Task DAG — `editor-timbre-domain` (`multi-part-voice-character-timbre-editing`)

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Bounded Domain:** `editor-timbre-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `editor-timbre-ui-and-e2e`)  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Exclusive Write Scope:** `web/src/editor/domain/{actions,timbreMultiPartPolicy,timbrePolicy,editorSession,studioHomePolicy,staffArrangePolicy}.ts`, domain unit test blocks in `web/src/editor/timbre.test.ts`, and `web/src/editor/domain/__tests__/{directionNotesPolicy,studioHomePolicy,staffArrangePolicy}.test.ts`  
> **Read-Only Dependencies:** Frozen `web/src/contracts/**`, `web/src/editor/domain/{ports,selection2d,cursor,specifications,effects}.ts`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task DAG sequences Wave 1 (`editor-timbre-domain`) into four deterministic steps with executable compile, unit, purity, and ontology oracles at every gate. First we build the pure acyclic `timbreMultiPartPolicy.ts` module (`TimbreTargetSetVO`, `RoleSectionGroupSpec`, `TimbreMultiPartPolicy`), then extend `actions.ts` and `timbrePolicy.ts` with flat atomic `BatchCommand` synthesis under the 500-line ceiling, and next wire `timbreTargetPartIds` lifecycle synchronization across `editorSession.ts`, `studioHomePolicy.ts`, `staffArrangePolicy.ts`, and snapshot test fixtures. Finally we certify Wave 1 across the full Web typecheck, Vitest purity/interface ratchets, `bizwf ontology check`, boundary diff guards, and non-regression checks on the frozen goal oracle.

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Fixtures |
| :--- | :--- | :--- | :--- |
| **`ETD-M1`** | Pure `timbreMultiPartPolicy.ts` (`TimbreTargetSetVO`, `RoleSectionGroupSpec`, Mixed Summary) | `[]` | `AC-2`, `AC-4` (`AC2-01..13`, `AC2-B1..B3`, `AC4-01..06`, `AC4-B1..B2`) |
| **`ETD-M2`** | `actions.ts` Extensions & Flat Atomic `BatchCommand` Synthesis in `timbrePolicy.ts` | `["ETD-M1"]` | `AC-2`, `AC-3`, `AC-4` (`AC3-01..13`, `AC3-B1..B4`) |
| **`ETD-M3`** | Lifecycle Sync in `editorSession.ts`, `studioHomePolicy.ts`, `staffArrangePolicy.ts` & Fixture Updates | `["ETD-M2"]` | `AC-1`, `AC-2`, `AC-3` (`AC1-01..09`, `AC1-B1..B3`) |
| **`ETD-M4`** | Full Wave 1 Certification: Unit Suite, Purity/LOC, `15`-Interface Lock, Ontology & Guardrails | `["ETD-M3"]` | `AC-1`–`AC-4`, `AC-11`, `AC-12` (Wave 1 gate) |

---

## 2. Detailed Task Specifications

### `ETD-M1` — Pure `timbreMultiPartPolicy.ts` (`TimbreTargetSetVO`, `RoleSectionGroupSpec`, Mixed Summary)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/timbreMultiPartPolicy.ts` *(new — pure domain core, `<= 220` LOC, zero DOM/browser/WASM/`localStorage`/`../adapters/` references, strictly `import type` from `./timbrePolicy` so zero runtime circular dependency exists)*
  - `web/src/editor/timbre.test.ts` *(expand domain section only — add unit tests for `TimbreTargetSetVO`, `RoleSectionGroupSpec`, `TimbreMultiPartPolicy` selection/group/toggle/reconcile/mixed-summary cases `AC2-01..13`, `AC2-B1..B3`, `AC4-01..06`)*
- **Implementation Requirements:**
  - Export `TimbreSectionGroup` (`"all" | "upper" | "lower"`), `MultiPartTimbreSummary`, `EffectiveTimbreResolver`, `TogglePartResult`, `SOLE_TARGET_GUARD_MESSAGE` (`"At least one part must remain selected."`), and `UI_MIXED_SHAPE_KEYS` (`["brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents", "warmthPct", "vowelMorphPct"]`).
  - Implement `RoleSectionGroupSpec extends BaseSpec<PartDTO>` (`"all"` -> `true`; `"upper"` -> `soprano | alto`; `"lower"` -> `tenor | bass`).
  - Implement immutable Value Object `TimbreTargetSetVO` with `fromIds`, `fromSelection` (handling both downward and upward `Selection2D` ranges via `Math.min`/`Math.max` over `CursorPosition.listStaves(score)`), `fromGroup`, `withFallback`, `partIds()`, `primaryPartId()`, `size()`, `isEmpty()`, `contains()`, `isSoleSelected()`, `equals()`, and `toggle(score, partId)` (blocking removal of sole remaining active part with `SOLE_TARGET_GUARD_MESSAGE`, ignoring unknown `partId` safely, preserving strict score order).
  - Implement `TimbreMultiPartPolicy` static facade:
    - `resolveSelectionPartIds(score, selection)`
    - `resolveTargetPartIds(score, targetPartIds, fallbackPartId, cursor?)`
    - `resolvePanelOpenTargetPartIds(score, explicitPartId, selection, existingTargetIds, fallbackPartId, cursor?)` (exact 4-tier precedence: 2+ part `Selection2D` when `explicitPartId === undefined` -> valid explicit `partId` -> valid existing targets -> fallback)
    - `togglePartId(score, currentTargetIds, partId)`
    - `resolveGroupPartIds(score, group)`
    - `hasDistinctGroup(score, group)` (`0 < matched.length && matched.length < score.parts.length`)
    - `resolveActiveGroup(score, targetPartIds)` (`"all"` | `"upper"` | `"lower"` | `null` over `parts.length >= 2`)
    - `reconcileTargetPartIds(origin, prevTargetIds, prevFallbackId, nextScore)` (resets to `[parts[0].partId]` on `"load"`/`"preset"`; prunes removed parts on `"edit"`/`"timbre"` with fallback to first surviving part; `[]` on empty score)
    - `summarizeMultiPartTimbre(score, targetPartIds, resolveEffective)` (computes `presetMixed`, 6-slider `mixedFields`, and `hasMixedValues`; always non-mixed for `<= 1` target)
  - Keep every function `<= 50` LOC and `nesting <= 3`.
  - Add pure domain tests in `web/src/editor/timbre.test.ts` covering `F-1` topologies (`soloScoreParts`, `upperOnlyChoirParts`, `stringQuartetParts`, `satbParts`), reversed upward `Selection2D` (`AC2-B3`), click-order normalization to score order (`AC2-B1`), last-part guard (`AC2-04`, `AC2-B2`), empty-group no-op (`AC2-09`), and all 6 mixed-state cases (`AC4-01..06`).
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/timbreMultiPartPolicy.ts)" -le 500 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `timbreMultiPartPolicy.ts` compiles cleanly with zero runtime circular imports, stays `<= 220` LOC, and passes `typecheck`, `timbre.test.ts`, and `domainPurity.test.ts`.

---

### `ETD-M2` — `actions.ts` Extensions & Flat Atomic `BatchCommand` Synthesis in `timbrePolicy.ts`
- **`deps`:** `["ETD-M1"]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` *(modify — add `timbreTargetPartIds: readonly string[]` on `EditorSnapshot`; add `ToggleTimbrePart` and `SelectTimbreGroup` on `EditorAction`)*
  - `web/src/editor/domain/timbrePolicy.ts` *(modify — strictly `<= 495` LOC; keep `"BatchCommand"` literal directly in `timbrePolicy.ts`; keep all existing single-part method signatures 100% backward compatible)*
  - `web/src/editor/timbre.test.ts` *(expand domain section only — add tests for `AC3-01..13` and mutant killers `AC3-B1..B4`)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/actions.ts`:
    - Import `type { TimbreSectionGroup } from "./timbreMultiPartPolicy"`.
    - Add `readonly timbreTargetPartIds: readonly string[];` to `EditorSnapshot` directly below `timbreTargetPartId`.
    - Add `{ readonly type: "ToggleTimbrePart"; readonly partId: string }` and `{ readonly type: "SelectTimbreGroup"; readonly group: TimbreSectionGroup }` to `EditorAction`.
  - In `web/src/editor/domain/timbrePolicy.ts` (**must stay `<= 495` LOC**):
    - Widen `TimbreAction` to include `"ToggleTimbrePart" | "SelectTimbreGroup"`.
    - Add `collapseCommands(commands, label)` helper emitting `null` (`0`), `commands[0]` (`1`), or flat `{ type: "BatchCommand", commands, label }` (`>= 2`).
    - Implement `buildSetPresetCommandForParts`, `buildUpdateShapeCommandForParts`, and `buildResetCommandForParts`:
      - Unhydrated `custom:<id>` rehydration across `N >= 1` parts emits **at most 1** `SaveCustomTimbre` followed by changed `SetPartTimbre` commands (zero nested `BatchCommand`, zero orphan `SaveCustomTimbre`), preserving `label: "rehydrate-timbre"` when `parts.length === 1` (`AC3-05`, `FIX-AC4-03`) and `label: "multi-part-timbre"` when `parts.length > 1` (`AC3-01`, `AC3-04`).
      - Multi-part shape updates resolve each part's own base layer and prune against that part's own `baseShape` (preserving explicit `0`s, each part's own `presetId`, and untouched shape keys; collapsing duplicate `change` dispatches to `null`) with `label: "multi-part-timbre-shape"` (`AC3-06..08`).
      - Multi-part reset emits `SetPartTimbre { timbre: null }` only for parts with `part.timbre !== undefined` with `label: "multi-part-timbre-reset"` (`AC3-09..11`).
    - Delegate existing `buildSetPresetCommand`, `buildUpdateShapeCommand`, and `buildResetCommand` in 1 line each to their `*ForParts` counterparts.
    - Add `initialSnapshotFields()`, `targetsForScore(score)`, and `summarizeMultiPartTimbre(score, targetPartIds, storedCustomTimbres?)`.
    - Update `applyAction` for `ToggleTimbrePanel` (using `resolvePanelOpenTargetPartIds`), `SelectTimbrePart` (`[partId]`), `ToggleTimbrePart` (with `AnnouncePolite` guard), and `SelectTimbreGroup` (safe no-op if empty).
    - Update `handleMutatingTimbreAction` so explicit `action.partId` targets `[action.partId]` (`AC3-12`) while omitted `action.partId` targets `snap.timbreTargetPartIds`, and `SaveCustomTimbre` targets `targetPartIds[0]` (`AC3-13`).
    - Update `reconcileAfterDispatch` to return synchronized `timbreTargetPartIds` and `timbreTargetPartId: timbreTargetPartIds[0] ?? null`.
  - Add domain tests in `web/src/editor/timbre.test.ts` verifying every case in `AC3-01..13` and mutant killers `AC3-B1` (zero nested `BatchCommand`), `AC3-B2` (single `SaveCustomTimbre`), `AC3-B3` (explicit `0` preserved), and `AC3-B4` (`"BatchCommand"` present in `timbrePolicy.ts`).
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/timbrePolicy.ts)" -le 495 && \
  grep -q 'BatchCommand' web/src/editor/domain/timbrePolicy.ts && \
  npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `timbrePolicy.ts <= 495` LOC, directly contains `"BatchCommand"`, and all `AC3-*` and existing `ETD-01..04` / `TU4-*` tests in `timbre.test.ts` plus `domainPurity.test.ts` pass. *(Note: full `typecheck` completes in `ETD-M3` once `EditorSnapshot` consumers/fixtures in `editorSession.ts`, `studioHomePolicy.ts`, and `directionNotesPolicy.test.ts` receive `timbreTargetPartIds`.)*

---

### `ETD-M3` — Lifecycle Sync in `editorSession.ts`, `studioHomePolicy.ts`, `staffArrangePolicy.ts` & Fixture Updates
- **`deps`:** `["ETD-M2"]`
- **`blast_radius`:**
  - `web/src/editor/domain/editorSession.ts` *(modify — strictly `<= 495` LOC, hard ceiling `<= 500` LOC; target `+0` net lines at `491` LOC)*
  - `web/src/editor/domain/studioHomePolicy.ts` *(modify — reset `timbreTargetPartIds: []`)*
  - `web/src/editor/domain/staffArrangePolicy.ts` *(modify — sync `timbreTargetPartIds: [targetPart.partId]` when `timbrePanelOpen` is `true`)*
  - `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` *(modify — add `timbreTargetPartIds: []` to raw `EditorSnapshot` literal at line 173)*
  - `web/src/editor/domain/__tests__/studioHomePolicy.test.ts` *(modify — seed `timbreTargetPartIds: ["p_17", "p_97"]` and assert reset to `[]`)*
  - `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` *(modify — seed `timbreTargetPartIds: ["p_a", "p_t"]` and assert `["p_b"]` when open / unchanged when closed)*
  - `web/src/editor/timbre.test.ts` *(expand domain section — add end-to-end `EditorSession` tests for `AC1-01..09`, `AC1-B1..B3`, `AC2-11..13`, read-only `#s=` inspection via `ToggleTimbrePart`/`SelectTimbreGroup` with mutations blocked, and live playback hot-swap on multi-part `BatchCommand`)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/editorSession.ts`:
    - Replace inline timbre fields in `EditorSessionFactory.createBooting()` with `...TimbrePolicy.initialSnapshotFields()`.
    - Add `case "ToggleTimbrePart": case "SelectTimbreGroup":` to the existing timbre switch block delegating to `TimbrePolicy.applyAction`.
    - Spread `...TimbrePolicy.targetsForScore(action.score)` in `handleBootSucceeded`.
    - Assign `timbreTargetPartIds: tSync.timbreTargetPartIds` alongside `timbreTargetPartId: tSync.timbreTargetPartId` in `handleDispatchSucceeded`.
  - In `web/src/editor/domain/studioHomePolicy.ts`:
    - Add `timbreTargetPartIds: []` next to `timbrePanelOpen: false, timbreTargetPartId: null` in `StudioHomeResetPlan.toTransition`.
  - In `web/src/editor/domain/staffArrangePolicy.ts`:
    - In `applyFocusPart`, compute `const timbreTargetPartIds = snap.timbrePanelOpen ? [targetPart.partId] : snap.timbreTargetPartIds;` and include it in the returned snapshot.
  - Update the three snapshot fixture tests (`directionNotesPolicy.test.ts`, `studioHomePolicy.test.ts`, `staffArrangePolicy.test.ts`) and add `EditorSession` lifecycle & invariant tests in `web/src/editor/timbre.test.ts` asserting `snap.timbreTargetPartId === (snap.timbreTargetPartIds[0] ?? null)` across every transition (`AC1-B1`).
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 495 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/directionNotesPolicy.test.ts editor/domain/__tests__/studioHomePolicy.test.ts editor/domain/__tests__/staffArrangePolicy.test.ts editor/domain/__tests__/editorSession.test.ts editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `editorSession.ts <= 495` LOC, full `typecheck` passes with zero errors (including untouched Wave 2 adapters), and all six test files pass green.

---

### `ETD-M4` — Full Wave 1 Certification: Unit Suite, Purity/LOC, `15`-Interface Lock, Ontology & Guardrails
- **`deps`:** `["ETD-M3"]`
- **`blast_radius`:**
  - Verification & certification pass only (zero production edits outside `editor-timbre-domain` scope).
- **Implementation Requirements:**
  - Verify every `.ts` file under `web/src/editor/domain/*.ts` is `<= 500` LOC (and `timbrePolicy.ts`, `editorSession.ts` `<= 495` LOC) with zero `localStorage`, DOM, browser global, or `../adapters/` references.
  - Verify `web/src/editor/domain/ports.ts` has zero diff and strictly `15` `export interface` blocks (`valueObjects.test.ts`).
  - Run full Web `typecheck`, full Vitest suite (`npm --prefix web run test`), and `npm --prefix web run build` (confirming `web/dist/assets/index-*.js <= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks, and zero Rollup circular dependency warnings between `timbrePolicy.ts` and `timbreMultiPartPolicy.ts`).
  - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
  - Verify zero diffs on Wave 2-owned paths (`web/src/editor/adapters/**`, `web/src/styles/**`, `web/e2e/**`) and all protected/forbidden paths (`web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`).
  - Run `./scripts/goal-expressive-directions-oracle.sh` and confirm zero regressions on Checks 1 through 10 (`>= 10/11`, `BIZWF_ORACLE_METRIC >= 90.91`; Check 11 remains expected Wave 2 work).
- **`oracle`:**
  ```bash
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' web/src/editor/domain/*.ts && \
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 495 && \
  test "$(wc -l < web/src/editor/domain/timbrePolicy.ts)" -le 495 && \
  grep -q 'BatchCommand' web/src/editor/domain/timbrePolicy.ts && \
  ! grep -rn '\blocalStorage\b' web/src/editor/domain/*.ts && \
  test "$(grep -c '^export interface ' web/src/editor/domain/ports.ts)" -eq 15 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check && \
  test -z "$(git diff --name-only -- web/src/editor/domain/ports.ts web/vite.config.ts web/src/editor/adapters web/src/styles web/e2e pkg/core cmd web/src/contracts web/src/engraver web/src/playback docs/ontology.cue testdata/corpus scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum)" && \
  ./scripts/goal-expressive-directions-oracle.sh | tee /tmp/expressive-oracle-etd-w1.out && \
  awk -F= '/^BIZWF_ORACLE_METRIC=/{exit !($2 >= 90.91)}' /tmp/expressive-oracle-etd-w1.out
  ```
- **`done_when`:** All LOC, purity, static token, `15`-interface, typecheck, full Vitest suite, Vite build, `bizwf ontology check`, protected-path zero-diff, and non-regression oracle checks (`>= 10/11`, `BIZWF_ORACLE_METRIC >= 90.91`) exit `0`.
