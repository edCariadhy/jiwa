# 06. Software Implementation Report — `editor-timbre-domain`

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Bounded Domain:** `editor-timbre-domain` (Sequential Wave 1)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)  
> **Status:** Complete & Ready for Tier 2 Tech Lead Review (`ETD-01`–`ETD-04` green; `goal-timbre-oracle.sh` at `9/12`, Check 8 passing)

---

## 1. Summary of Changes

Implemented the Wave 1 pure editor timbre domain, resilient browser storage adapter, segregated port/test fakes, and `EditorSession` wiring without modifying any Wave 2 UI view, `editorShell.ts`, or frozen/protected repository path.

### Files Created / Modified

| File | Action | LOC | Purpose |
| :--- | :--- | :---: | :--- |
| `web/src/editor/domain/timbrePolicy.ts` | Created | 457 | 14-preset catalog (`EDITOR_BUILTIN_TIMBRE_PRESETS`), `TIMBRE_SHAPE_BOUNDS`, `CustomTimbreNameVO`, `TimbreShapeDraftVO`, `CanMutateTimbreSpec`, and `TimbrePolicy` (helpers, `applyAction`, `reconcileAfterDispatch`, `resolvePartTimbrePlan`, sanitization, merging, base unwrapping, two-layer dedup, atomic `BatchCommand` rehydration) |
| `web/src/editor/domain/actions.ts` | Modified | 222 | Added 4 readonly `EditorSnapshot` fields (`timbrePanelOpen`, `timbreTargetPartId`, `storedCustomTimbres`, `hydratedCustomTimbreIds`), 9 timbre actions, and `"timbre"` on `DispatchSucceeded["origin"]` |
| `web/src/editor/domain/effects.ts` | Modified | 54 | Added `DispatchTimbreCommand` (preserving `DispatchCommand.origin` for Wave 2 compile safety), `PersistCustomTimbres`, and optional `timbre?: PartTimbrePlan` on `AuditionChord` |
| `web/src/editor/domain/ports.ts` | Modified | 156 | Added `export type TimbreStoragePort` (2 methods, preserving strictly 15 `export interface` blocks) and optional `timbre?: PartTimbrePlan` on `PlaybackAuditionPort.auditionChord` |
| `web/src/editor/domain/editorSession.ts` | Modified | 491 | Initialized 4 snapshot fields, routed 9 timbre actions via `TimbrePolicy.applyAction` without `stopIfPaused`, skipped cursor reconciliation and `CoalescedRenderScore` on `origin === "timbre"`, enabled live `CompileAndHotSwapPlan` while playing in both Arrange and Rehearse postures, reconciled storage/target part state on dispatch, and populated `timbre` on all 3 `AuditionChord` effects |
| `web/src/editor/adapters/timbreStorageAdapter.ts` | Created | 52 | Fault-tolerant `TimbreStorageAdapter` over `localStorage` key `jiwa.customTimbres.v1` with injected storage support and `TimbrePolicy.sanitizeCustomPresets` filtering |
| `web/src/editor/__tests__/fakes.ts` | Modified | 243 | Added `FakeTimbreStorage` and `FakePlayback.lastAuditionTimbre` |
| `web/src/editor/timbre.test.ts` | Created | 467 | 17 unit tests covering `FIX-AC1-01..04`, `FIX-AC3-01..03`, `FIX-AC4-01..04`, 1:1 `BUILTIN_TIMBRE_PRESETS` parity, storage fault injection, and static domain purity guards |
| `web/src/editor/domain/__tests__/ensemblePartPolicy.test.ts` | Modified | +14 | Updated existing strict `AuditionChord` deep-equality assertion (`line 262`) to include the resolved `clarinet` default `PartTimbrePlan` required by `05a-trd-ii.md` §1.1 item 5 |

---

## 2. Key Architectural & Invariant Verification

- **Domain Purity & LOC Ratchet:** Every file under `web/src/editor/domain/*.ts` is `<= 500` LOC (`editorSession.ts` = `491`, `timbrePolicy.ts` = `457`), with zero `localStorage`, DOM, browser global, Verovio, WASM, `../../playback/`, or `../adapters/` references (`domainPurity.test.ts` + `timbre.test.ts` static guard green).
- **ISP `ports.ts` Guard:** `TimbreStoragePort` uses `export type`, keeping `ports.ts` at strictly `15` `export interface` declarations (each `<= 4` methods), verified by unmodified `valueObjects.test.ts`.
- **Rich Domain Behavior:** `CustomTimbreNameVO`, `TimbreShapeDraftVO`, `CanMutateTimbreSpec`, and `TimbrePolicy` carry full immutable validation, explicit-zero preservation, base-layer unwrapping, and atomic rehydration logic with zero anemic 0-method structs.
- **Wave 1 -> Wave 2 Compile-Time Boundary:** Emits `DispatchTimbreCommand` (leaving `DispatchCommand.origin` untouched) so Wave 2-owned `editorShell.ts` compiles cleanly in Wave 1 with zero diff.
- **Non-Target Test Adjustment Note:** Updating `web/src/editor/domain/__tests__/ensemblePartPolicy.test.ts:262` was necessary because `EditorSession` now strictly attaches the resolved `PartTimbrePlan` to all `AuditionChord` effects per `05a-trd-ii.md` §1.1 item 5; the assertion remains strict (full 12-field `clarinet` default object rather than loosening with `objectContaining`).

---

## 3. Verification Evidence

| Check | Result |
| :--- | :--- |
| `npm --prefix web run typecheck` | Pass (`0` errors) |
| `npm --prefix web run test` | Pass (`37/37` test files, `268/268` tests — including `editor/timbre.test.ts` 17/17, `domainPurity.test.ts`, `valueObjects.test.ts`, `editorSession.test.ts`, `editorShell.test.ts`, `playback/timbre.test.ts`, and `gate2Parity.test.ts` 6/6) |
| `web/src/editor/domain/*.ts` LOC (`<= 500`) & zero `localStorage` | Pass (`editorSession.ts`: 491, `timbrePolicy.ts`: 457) |
| `bizwf ontology check` | Pass (`OK ontology check passed (176 files checked)`) |
| Frozen / Wave 2 zero-diff boundary check | Pass (empty diff across all forbidden/Wave 2 paths) |
| `./scripts/goal-timbre-oracle.sh` | `BIZWF_ORACLE_METRIC=75.0`, `checks=9/12` — **Check 8 (`check:web-typecheck-and-unit-tests`) PASS** alongside Checks 1–7 and 9. Remaining failures are Checks 10–12 (Wave 2 `editor-timbre-ui-e2e` UI testids and Playwright E2E) |

---

## 4. Wave 2 Handoff Contract (`editor-timbre-ui-e2e`)

In Wave 2, wire `web/src/editor/adapters/editorShell.ts` to:
1. Hydrate `TimbreStorageAdapter.loadCustomTimbres()` on boot via `{ type: "HydrateStoredCustomTimbres", presets }`.
2. Handle `case "DispatchTimbreCommand"` -> `this.handleCoreResult("timbre", this.deps.coreCmd.dispatch(eff.command))` and widen `handleCoreResult`'s `origin` parameter union with `"timbre"`.
3. Handle `case "PersistCustomTimbres"` -> `this.deps.timbreStorage?.saveCustomTimbres(eff.presets)`.
4. Forward `eff.timbre` in `case "AuditionChord"` -> `this.deps.playback.auditionChord(eff.pitches, eff.partRole, eff.timbre)`.
5. Render `timbrePanelView.ts` using `TimbrePolicy.mergeCustomPresets`, `EDITOR_BUILTIN_TIMBRE_PRESETS`, and `TIMBRE_SHAPE_BOUNDS`, and add the Wave 2 testids/Playwright E2E tests for Checks 10–12.

---

## 5. Non-Blocking Observations

- Pre-existing dirty file `docs/epics/wasm-contracts-playback-timbre/07-working-tool.md` was present in the working tree before Wave 1 edits and left untouched.
