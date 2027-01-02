# 06. Software Implementation — `editor-directions-domain`

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `editor-directions-domain` *(Wave 1 — pure TypeScript domain foundation)*  
> **Status:** Complete — ready for Tier 2 Tech Lead review  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md)

---

## 1. Summary

Implemented the pure TypeScript `editor-directions-domain` foundation with zero DOM, browser, adapter, or `ports.ts` modifications:

- **`EDD-01` (Contracts, Atomic `SetDynamic`, `createdEventId` Guard):** Added `DirectionEditorState`, `DirectorNoteEditorState`, four snapshot fields (`directionEditor`, `directorNoteEditor`, `directorNotesVisibleInRehearse`, `inlineEditorSeq`), and 12 new `EditorAction` variants in `actions.ts` (preserving `AddDynamic` as a lossless alias). Added optional `target?: InlineFocusTarget` on `FocusScopeElement` in `effects.ts`. Upgraded `Selection2D.buildDynamicBatch` and `StaffArrangePolicy.buildFallbackDynamicCommand` to emit atomic `SetDynamic` (`level: DynamicLevel | null`) and return `null` on empty targets. Upgraded `StaffArrangePolicy.reconcileAfterPartEdit` to verify `createdEventId` with `CursorPosition.findEventById` (blocking `dyn_*`, `dir_*`, `dn_*`, `p_*` pollution) and implemented the 4-step null-selection dynamic fallback chain.
- **`EDD-02` (Pure `directionNotesPolicy.ts` & Rune-Validated Tests):** Added `directionNotesPolicy.ts` (`329` LOC) owning immutable Value Objects (`DirectionDraftVO`, `DirectorNoteDraftVO`) using true Unicode scalar value (`Array.from`) validation (`1..120` and `1..280` runes), `BaseSpec` predicates (`CanEditInlineDirectionsSpec`, `IsInlineEditorAnchorAliveSpec`), edit-in-place lookup vs. `forceNew`, `QuickTechniqueDirection` same-anchor reuse, `InlineTokenEditor` mutual exclusion with monotonic `openKey`, and Rehearse-safe `ToggleDirectorNotesInRehearse`. Added `directionNotesPolicy.test.ts` covering `F-1` multi-byte `U+1D11E` G-clef rune boundaries (`M5`), edit-in-place (`M6`), measure resolution priority (`AC4-B2`), empty-target guards, and hash-locked toggle (`M11`).
- **`EDD-03` (`EditorSession` & `StudioHomePolicy` Delegation + 12-Trigger Teardown):** Delegated all 13 direction/note actions at top-level `EditorSession.applyAction` (keeping `ToggleDirectorNotesInRehearse` outside `handleArrangeAction` and removing the redundant `AddDynamic` branch inside `handleArrangeAction`), wired mutual exclusion into `OpenFocusScope` and `OpenAgentBridge`, wired atomic teardown into `StudioHomePolicy` (`requiresFocusCanvas()`) and all 12 triggers (`CancelFocusScope`, Save, Delete/Close, `Undo`, `Redo`, `TogglePosture`, `SetPosture`, `ForkToArrange`, `BootSucceeded`, `DispatchSucceeded` `load`/`preset`, `ReturnToStudioHome`, orphaned anchor/span/note), and updated `editorSession.test.ts` & `studioHomePolicy.test.ts`.
- **`EDD-04` (Wave 1 Certification):** Verified LOC ratchets, full `tsc --noEmit`, all `73` Vitest suites (`653/653` tests), Vite production bundle (`index-CGh4yij0.js` = `102,553 B` raw / `28,309 B` gz, `13` JS chunks), `bizwf ontology check --json` (`0` diagnostics), and zero-diff guardrails on `ports.ts` (`15` interfaces), Wave 2 paths, and all protected paths.

---

## 2. Modified & Created Files (Exact Blast Radius)

| File | Action | LOC | Purpose |
| :--- | :---: | :---: | :--- |
| `web/src/editor/domain/actions.ts` | modify | 362 | `DirectionEditorState`, `DirectorNoteEditorState`, 4 snapshot fields, 12 new actions |
| `web/src/editor/domain/effects.ts` | modify | 83 | `InlineFocusTarget` and optional `FocusScopeElement.target` |
| `web/src/editor/domain/selection2d.ts` | modify | 396 | `buildDynamicBatch` emits atomic `SetDynamic` batch or `null` when empty |
| `web/src/editor/domain/staffArrangePolicy.ts` | modify | 399 | `createdEventId` existence guard, 4-step fallback chain, `SetDynamic` fallback |
| `web/src/editor/domain/directionNotesPolicy.ts` | create | 329 | Value Objects, Specs, target/edit-in-place lookup, transitions, teardown helpers |
| `web/src/editor/domain/studioHomePolicy.ts` | modify | 73 | Clears inline editors, resets `directorNotesVisibleInRehearse`, conditional `FocusCanvas` |
| `web/src/editor/domain/editorSession.ts` | modify | 491 | Top-level delegation (`<= 495` LOC ratchet), mutual exclusion, 12-trigger teardown |
| `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` | modify | — | `SetDynamic`, 4-step fallback, empty-score `null`, `dyn_*`/`dir_*`/`dn_*` guard tests |
| `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` | create | — | Rune-boundary (`U+1D11E`), edit-in-place, `forceNew`, measure priority, toggle tests |
| `web/src/editor/domain/__tests__/studioHomePolicy.test.ts` | modify | — | Inline editor teardown and `requiresFocusCanvas()` test |
| `web/src/editor/domain/__tests__/editorSession.test.ts` | modify | — | `AC-1..AC-4` session flow, `PlayheadTick` stability, `KeyIntentPolicy`, 12-trigger matrix |

`web/src/editor/domain/ports.ts`: untouched (`190` LOC, `15` exported interfaces).

---

## 3. TDD & Acceptance / Mutant Coverage

- **`AC-1` / `M1` (Atomic `SetDynamic`):** Red repro in `staffArrangePolicy.test.ts` confirmed `AddSpan` emission and cross-staff fallback bug before green fix; verified `sfz`, `mf` (via `AddDynamic` alias), `null` clear, multi-staff `BatchCommand([SetDynamic...])`, and empty-score `null` / polite announcement.
- **`AC-2` / `M2` (`createdEventId` Guard & Purity):** Red repro confirmed `dyn_1` polluted `lastEnteredEventId`; verified `dyn_1`, `dir_7`, `dn_2`, and `p_ghost` are rejected while live event IDs are adopted. All `web/src/editor/domain/*.ts` files are `<= 500` LOC (`editorSession.ts` = `491`, `directionNotesPolicy.ts` = `329`) with zero forbidden DOM/browser/adapter tokens.
- **`AC-3` / `M3`, `M4`, `M11` (Focus Isolation, Teardown & Toggle):** Verified `FocusScopeElement(scope: "InlineTokenEditor", target)`, `KeyIntentPolicy` blocking `A`–`G`, `Space`, and `\` while mapping `Escape -> CancelFocusScope`, constant `openKey` with zero `FocusScopeElement` re-emit on `PlayheadTick`, mutual exclusion across inline editors / `OpenFocusScope` / `OpenAgentBridge`, all 12 teardown triggers emitting `FocusCanvas`, and `ToggleDirectorNotesInRehearse` succeeding in Rehearse and under `readOnlyHashLock` with zero AST/dirty mutation.
- **`AC-4` / `M5`, `M6` (Rune Validation & Edit-in-Place):** Verified `120 × U+1D11E` (240 UTF-16 units / 480 bytes) passes and `121` fails for directions, `280` passes / `281` fails for Director Notes, blank/whitespace trimming, edit-in-place `spanId`/`noteId` preservation vs. `forceNew: true`, and `QuickTechniqueDirection` same-anchor reuse.

---

## 4. Verification Oracle Results

| Gate | Command / Check | Result |
| :--- | :--- | :--- |
| Domain 500-LOC & ratchets | `awk` on `web/src/editor/domain/*.ts` (`editorSession.ts` = `491 <= 495`, `directionNotesPolicy.ts` = `329 <= 350`) | `PASS` (exit 0) |
| TypeScript typecheck | `npm --prefix web run typecheck` | `PASS` (0 errors) |
| Full Web unit suite | `npm --prefix web run test` (`73` files, `653` tests, includes `domainPurity.test.ts` & `valueObjects.test.ts`) | `PASS` (`653/653`) |
| Production build & budgets | `npm --prefix web run build` (`index-CGh4yij0.js`: `102,553 B` raw / `28,309 B` gz, `13` JS chunks) | `PASS` (806ms) |
| Ontology check | `bizwf ontology check --json` (`status: "ok"`, `checked_files: 235`, `diagnostics: null`) | `PASS` (0 diagnostics) |
| Protected & Wave 2 diff | `git diff --exit-code -- web/src/editor/domain/ports.ts web/src/editor/adapters web/src/styles web/e2e web/vite.config.ts pkg/core cmd web/src/contracts web/src/engraver web/src/playback docs/ontology.cue testdata/corpus scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum` | `PASS` (0 diffs) |

Note on test invocation: `domainPurity.test.ts` and `valueObjects.test.ts` resolve relative paths against `process.cwd()` inside `web/`, so targeted runs execute from `web/` (matching `npm --prefix web run test`).

---

## 5. Notes for Tech Lead Review & Wave 2 (`editor-directions-ui-and-e2e`)

- `AddDynamic` remains in `EditorAction` (aliasing `SetDynamic`) and `FocusScopeElement.target` is optional so existing Wave 2 adapters continue compiling and passing tests unchanged.
- Non-blocking note: `directionNotesPolicy.ts` is `329` LOC (above the `300` LOC stretch target in `05a-trd-ii.md`, comfortably below the `350` LOC oracle in `05b-tasks.md` and the `500` LOC hard ratchet) to keep cohesive helper signatures readable without cramping lines.
