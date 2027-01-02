# 05b. Implementation Task DAG — `editor-directions-domain` (`arrange-rehearse-directions-and-director-notes-ui`)

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `editor-directions-domain` *(Sequential Wave 1 — merges onto `main` before Wave 2 `editor-directions-ui-and-e2e`)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/editor/domain/{directionNotesPolicy,actions,effects,editorSession,selection2d,staffArrangePolicy,studioHomePolicy}.ts`, `web/src/editor/domain/__tests__/**`  
> **Zero-Touch Forbidden & Protected Paths:** `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

This task plan decomposes the Wave 1 pure editor directions and Director Notes domain into four dependency-ordered tasks with deterministic Vitest, purity, and ontology oracles at every step. First we define the frozen snapshot, action, and focus-target contracts and upgrade `Selection2D` and `StaffArrangePolicy` to synthesize atomic `SetDynamic` commands while guarding `lastEnteredEventId` against non-event WASM IDs (`dyn_*`, `dir_*`, `dn_*`). Next we implement the pure `directionNotesPolicy.ts` module (UTF-8 rune Value Objects, target resolution, edit-in-place lookup, mutual exclusion, and Rehearse toggle) and wire concise delegations into `EditorSession` and `StudioHomePolicy` within the 500-line ceiling. Finally we certify the entire Wave 1 domain against every `AC-1`–`AC-4` fixture, mutant killer (`M1`–`M6`, `M11`), domain purity, locked `15`-interface `ports.ts`, and `bizwf ontology check`.

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Linked ACs / Mutants |
| :--- | :--- | :--- | :--- |
| **`EDD-01`** | Snapshot/Action/Effect Contracts, Atomic `SetDynamic` Builders & `createdEventId` Guard | `[]` | `AC-1`, `AC-2` (`AC1-01..04`, `AC1-B1..B3`, `AC2-03`, `M1`, `M2`) |
| **`EDD-02`** | Pure `directionNotesPolicy.ts`: UTF-8 Rune Value Objects, Specs, Target Lookup & Transitions | `["EDD-01"]` | `AC-2`, `AC-3`, `AC-4` (`AC4-01..08`, `AC4-B1..B2`, `M5`, `M6`, `M11`) |
| **`EDD-03`** | `EditorSession` & `StudioHomePolicy` Delegation, 12-Trigger Teardown & Legacy Test Alignment | `["EDD-02"]` | `AC-1`, `AC-2`, `AC-3`, `AC-4` (`AC1-05`, `AC3`, `AC3-B1..B2`, `M3`, `M4`) |
| **`EDD-04`** | Full Wave 1 Certification: Unit Suite, 500-LOC Purity Ratchet, Locked Ports, Ontology & Boundary Diff | `["EDD-03"]` | `AC-1`–`AC-4`, `AC-11` (domain), `AC-12` (guardrails) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen & Wave 2 Files:** NEVER edit `web/src/editor/domain/ports.ts` (locked at `15` `export interface` blocks), `web/src/editor/adapters/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `pkg/core/**`, `web/src/contracts/**`, `docs/ontology.cue`, or `scripts/goal-*.sh`.
2. **Domain Purity & 500-LOC Ratchet (`domainPurity.test.ts`):** Every `web/src/editor/domain/*.ts` file MUST stay `<= 500` lines (`editorSession.ts <= 495` LOC, `directionNotesPolicy.ts <= 300` LOC) with zero forbidden tokens (`window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`) — including in comments.
3. **Coding Craft (`coding-ontology/v1`, `System` Tier):** Keep functions `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, parse-don't-validate Value Objects (`DirectionDraftVO`, `DirectorNoteDraftVO`), zero anemic `0`-method classes, and zero `any`.
4. **Wave 1 Compile Safety:** Keep `AddDynamic` in `EditorAction` (aliasing `SetDynamic`) and keep `FocusScopeElement.target` optional so existing Wave 2 adapters compile and pass all tests immediately when Wave 1 merges onto `main`.

---

## 3. Detailed Task Specifications

### `EDD-01` — Snapshot/Action/Effect Contracts, Atomic `SetDynamic` Builders & `createdEventId` Guard
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` *(modify)*
  - `web/src/editor/domain/effects.ts` *(modify)*
  - `web/src/editor/domain/selection2d.ts` *(modify)*
  - `web/src/editor/domain/staffArrangePolicy.ts` *(modify)*
  - `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` *(modify — align `SetDynamic`, 4-step fallback chain, empty-score `null`, and `dyn_*`/`dir_*`/`dn_*` guard)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/actions.ts`:
    - Import `DirectionCategory`, `DirectionPlacement` from `../../contracts`.
    - Export `DirectionEditorState` and `DirectorNoteEditorState` matching `05a-trd-ii.md` §2.1 verbatim.
    - Add `directionEditor`, `directorNoteEditor`, `directorNotesVisibleInRehearse`, and `inlineEditorSeq` to `EditorSnapshot`.
    - Add all 12 new `EditorAction` variants (`SetDynamic`, `QuickTechniqueDirection`, `OpenDirectionEditor`, `OpenDirectionEditorById`, `SaveDirectionEditor`, `DeleteDirectionEditor`, `CloseDirectionEditor`, `OpenDirectorNoteEditor`, `SaveDirectorNoteEditor`, `DeleteDirectorNoteEditor`, `CloseDirectorNoteEditor`, `ToggleDirectorNotesInRehearse`) while keeping `AddDynamic`.
  - In `web/src/editor/domain/effects.ts`:
    - Export `InlineFocusTarget = "direction-editor" | "director-note-editor"`.
    - Add optional `readonly target?: InlineFocusTarget` to `FocusScopeElement`.
  - In `web/src/editor/domain/selection2d.ts`:
    - Update `buildDynamicBatch(score: ScoreDTO, level: DynamicLevel | null): Command | null` to return `null` when `firstByStaff.size === 0` (killing empty `BatchCommand` bugs) and otherwise emit one atomic `BatchCommand` of `SetDynamic` commands (`label: level === null ? "Clear Dynamic" : \`Dynamic ${level}\``) — NEVER `AddSpan`.
  - In `web/src/editor/domain/staffArrangePolicy.ts`:
    - Update `reconcileAfterPartEdit` so `lastEnteredEventId` adopts `createdEventId` ONLY when `CursorPosition.findEventById(nextScore, createdEventId)` confirms it is a real score event (rejecting `dyn_*`, `dir_*`, `dn_*`, `p_*`).
    - Upgrade `resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId)` to enforce the deterministic 4-step chain: (1) `cursor.resolveEventAt(score)` -> (2) live `lastEnteredEventId` on active staff -> (3) `CursorPosition.previousEventBeforeSlot(...)` -> (4) first event on active staff or score (with fallback to live `lastEnteredEventId` if active staff is empty, returning `null` on an empty score).
    - Update `buildFallbackDynamicCommand(score, cursor, lastEnteredEventId, level: DynamicLevel | null): Command | null` to emit `{ type: "SetDynamic", staffId: loc.staffId, startEventId: loc.event.eventId, level }` (NEVER `AddSpan`).
  - Update `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` to verify `SetDynamic` (`sfz`, `mf`, `null`), `command.type !== "AddSpan"`, the 4-step fallback priority (`AC1-B3`), empty score returning `null` (`AC1-B1`), and `reconcileAfterPartEdit` ignoring `dyn_1`, `dir_7`, `dn_2` while adopting live event IDs (`AC2-03`, `AC2-B2`).
- **`oracle`:**
  ```bash
  npx --prefix web vitest run src/editor/domain/__tests__/staffArrangePolicy.test.ts src/editor/domain/__tests__/valueObjects.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `staffArrangePolicy.test.ts`, `valueObjects.test.ts`, and `domainPurity.test.ts` pass with `SetDynamic` verified, `dyn_1`/`dir_7`/`dn_2` `createdEventId` isolation verified, zero `AddSpan` dynamic synthesis remaining, and `ports.ts` untouched.

---

### `EDD-02` — Pure `directionNotesPolicy.ts`: UTF-8 Rune Value Objects, Specs, Target Lookup & Transitions
- **`deps`:** `["EDD-01"]`
- **`blast_radius`:**
  - `web/src/editor/domain/directionNotesPolicy.ts` *(create — pure domain core, `<= 300` LOC, zero DOM/browser/adapter imports)*
  - `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` *(create — thorough unit & mutant-killing suite covering `AC-1`, `AC-3`, `AC-4`, `F-1`)*
- **Implementation Requirements:**
  - Implement immutable Value Objects in `directionNotesPolicy.ts`:
    - `DirectionDraftVO` (`parse(category, rawText, placement?)`, trimming whitespace, enforcing `1 <= Array.from(trimmed).length <= 120` true UTF-8 runes, exposing `category()`, `text()`, `placement()`, `runeCount()`, `toUpsertCommand(staffId, startEventId, spanId?)`).
    - `DirectorNoteDraftVO` (`parse(rawText)`, trimming whitespace, enforcing `1 <= Array.from(trimmed).length <= 280` true UTF-8 runes, exposing `text()`, `runeCount()`, `toUpsertCommand(measureId, noteId?)`).
  - Implement `BaseSpec<T>` specifications:
    - `CanEditInlineDirectionsSpec` (`posture === "arrange" && !readOnlyHashLock && score !== null`).
    - `IsInlineEditorAnchorAliveSpec` (validates `startEventId` + optional `spanId` for `directionEditor`, and `measureId` + optional `noteId` for `directorNoteEditor`).
  - Implement `DirectionNotesPolicy` static methods:
    - `initialSnapshotFields()` (`directionEditor: null, directorNoteEditor: null, directorNotesVisibleInRehearse: true, inlineEditorSeq: 0`) and `clearedEditors()`.
    - `resolveEventTarget(score, cursor, selection, lastEnteredEventId)` (Selection2D primary event -> `StaffArrangePolicy.resolveDynamicFallbackEvent`).
    - `applyAction(action, snap)`:
      - `ToggleDirectorNotesInRehearse` FIRST (outside Arrange guard — works in Rehearse and under `readOnlyHashLock`, zero command, zero dirty change, emits `RenderOverlay` + `AnnouncePolite`).
      - Posture guard (`CanMutateInPostureSpec`) for all Arrange actions (`SetDynamic`, `AddDynamic`, `QuickTechniqueDirection`, `Open/Save/Delete/Close` editors).
      - `SetDynamic` / `AddDynamic`: uses `Selection2D.buildDynamicBatch` or `StaffArrangePolicy.buildFallbackDynamicCommand`; announces politely on empty target (zero empty `BatchCommand`); stops paused playback if needed.
      - `QuickTechniqueDirection`: resolves event target, reuses existing `category === "technique"` `spanId` on that exact anchor if present, stops paused playback if needed, emits `UpsertDirection` (`category: "technique"`, `placement: "above"`).
      - `OpenDirectionEditor` / `OpenDirectionEditorById` / `OpenDirectorNoteEditor`: resolves anchor/measure (reusing `RepeatVoltaPolicy.resolveActiveMeasureId`), defaults to edit-in-place unless `forceNew: true` (preserving current anchor on `forceNew` if already open), increments `inlineEditorSeq` for monotonic `openKey`, clears sibling inline editor + `activePopover: "none"`, sets `focusScope: "InlineTokenEditor"`, emits `FocusScopeElement(scope: "InlineTokenEditor", target)`.
      - `SaveDirectionEditor` / `SaveDirectorNoteEditor`: validates via `DirectionDraftVO` / `DirectorNoteDraftVO`; invalid drafts set `error` and stay open (`0` commands); valid drafts stop paused playback if needed, dispatch `UpsertDirection` / `UpsertDirectorNote` (`origin: "edit"`), close both editors, restore `focusScope: "Canvas"`, and emit `FocusCanvas`.
      - `DeleteDirectionEditor` / `DeleteDirectorNoteEditor`: dispatches `RemoveSpan` / `RemoveDirectorNote` when `spanId` / `noteId` is non-null, closes both editors, restores `focusScope: "Canvas"`, and emits `FocusCanvas`.
      - `CloseDirectionEditor` / `CloseDirectorNoteEditor`: closes both editors, restores `focusScope: "Canvas"`, emits `FocusCanvas`.
    - `closeInlineEditorsIfOpen(snap, effects)` and `reconcileAfterDispatch(origin, snap, nextScore, effects)` (teardown on `load`/`preset` with `directorNotesVisibleInRehearse: true`, plus orphaned-anchor teardown via `IsInlineEditorAnchorAliveSpec`).
  - Author `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` testing:
    - All `F-1` rune fixtures: blank (`""`, `"   "`, `"\t\n  "`), 120 ASCII pass / 121 fail, **120 four-byte `𝄞` (`U+1D11E`) runes pass / 121 fail** (kills UTF-16 `.length` and UTF-8 byte-length mutant `M5`), 280 runes pass / 281 fail, whitespace trimming (`"  dolce  "` -> `"dolce"`).
    - Edit-in-place lookup vs `forceNew: true` for both Direction (`spanId`) and Director Note (`noteId`) (kills `M6`).
    - Measure resolution priority chain (`explicit measureId -> selection -> cursor -> ghost-end last measure -> first measure`, `AC4-B2`).
    - Mutual exclusion between Direction Editor and Director Note Editor with strictly increasing `openKey`.
    - `ToggleDirectorNotesInRehearse` in Rehearse and under `readOnlyHashLock: true` (kills `M11`).
    - `QuickTechniqueDirection` (`pizz.` / `arco`) on same beat vs next beat and on `selection === null`.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/directionNotesPolicy.ts)" -le 350 && npx --prefix web vitest run src/editor/domain/__tests__/directionNotesPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `directionNotesPolicy.ts <= 350` LOC (target `<= 300` LOC), all `directionNotesPolicy.test.ts` and `domainPurity.test.ts` assertions pass, and zero forbidden tokens exist in `directionNotesPolicy.ts`.

---

### `EDD-03` — `EditorSession` & `StudioHomePolicy` Delegation, 12-Trigger Teardown & Legacy Test Alignment
- **`deps`:** `["EDD-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/studioHomePolicy.ts` *(modify — reset `directionEditor`, `directorNoteEditor`, `directorNotesVisibleInRehearse: true`, emit `FocusCanvas` only when tearing down an open inline editor)*
  - `web/src/editor/domain/editorSession.ts` *(modify — **strictly `<= 495` LOC**, hard cap `<= 500` LOC)*
  - `web/src/editor/domain/__tests__/editorSession.test.ts` *(modify — align legacy `AddDynamic` assertion to `SetDynamic` + add full `AC-1`..`AC-4` session transition and 12-trigger teardown tests)*
  - `web/src/editor/domain/__tests__/studioHomePolicy.test.ts` *(modify — append return-to-home inline editor teardown assertion while keeping existing 4-effect assertions green)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/studioHomePolicy.ts`:
    - Update `StudioHomeResetPlan` to record `inlineEditorOpen = snap.directionEditor !== null || snap.directorNoteEditor !== null` (with `requiresFocusCanvas(): boolean`), set `directionEditor: null, directorNoteEditor: null, directorNotesVisibleInRehearse: true` in `toTransition(snap)`, and push `{ type: "FocusCanvas" }` ONLY when `inlineEditorOpen` is `true` (preserving exact existing `studioHomePolicy.test.ts` effect order when no inline editor is open).
  - In `web/src/editor/domain/editorSession.ts` (**keep `<= 495` LOC**):
    - Import `DirectionNotesPolicy` from `./directionNotesPolicy`.
    - Spread `...DirectionNotesPolicy.initialSnapshotFields()` in `EditorSessionFactory.createBooting`.
    - Route all 13 `DirectionNotesAction` cases at top-level `applyAction` via `DirectionNotesPolicy.applyAction(action, next)` (ensuring `ToggleDirectorNotesInRehearse` runs outside `handleArrangeAction`, and removing the redundant `AddDynamic` branch inside `handleArrangeAction` to keep LOC `<= 495`).
    - Ensure all **12 teardown triggers** (`AC-3`) close both inline editors, restore `focusScope: "Canvas"`, and emit `FocusCanvas`:
      1. `CancelFocusScope` (`Escape`)
      2. Valid Save (`SaveDirectionEditor` / `SaveDirectorNoteEditor`)
      3. Delete (`DeleteDirectionEditor` / `DeleteDirectorNoteEditor`) & Close
      4. `Undo`
      5. `Redo`
      6. `TogglePosture`
      7. `SetPosture` (when changing posture)
      8. `ForkToArrange`
      9. `BootSucceeded` (also resets `directorNotesVisibleInRehearse: true`)
      10. `DispatchSucceeded` (`load` / `preset`, also resets `directorNotesVisibleInRehearse: true`)
      11. `ReturnToStudioHome` (via `StudioHomePolicy`)
      12. Orphaned anchor/span/note on `DispatchSucceeded` (via `DirectionNotesPolicy.reconcileAfterDispatch`).
    - Also clear open inline editors on `OpenFocusScope` and `OpenAgentBridge` (mutual exclusion).
    - Verify `PlayheadTick` while an inline editor is open leaves `openKey` constant and emits only `UpdatePlayheadFastPath` (zero `FocusScopeElement` re-emission, `AC3-B1`).
  - Update `web/src/editor/domain/__tests__/editorSession.test.ts`:
    - Update the legacy `AddDynamic` test (`line ~1164`) to assert `{ type: "SetDynamic", staffId: "s_t", startEventId: "e_t1", level: "mf" }` (never `AddSpan`).
    - Add comprehensive session tests covering:
      - `AC1-01..05` & `AC1-B1..B2`: `sfz` -> `mf` (via `AddDynamic` alias) -> `null` clear on `selection === null`, multi-staff `Selection2D` atomic `BatchCommand([SetDynamic...])`, empty-score polite announcement without empty batch, and Undo/Redo flow.
      - `AC3`: full 12-trigger teardown matrix (`CancelFocusScope`, Save, Delete, Undo, Redo, `TogglePosture`, `SetPosture`, `ForkToArrange`, `BootSucceeded`, `DispatchSucceeded` `load`/`preset`, `ReturnToStudioHome`, orphaned anchor after edit), mutual exclusion, `PlayheadTick` constant `openKey` with zero `FocusScopeElement` re-emit (`AC3-B1`), `KeyIntentPolicy` isolation (`A`–`G`, `Space`, `\` return `null`, `Escape` returns `CancelFocusScope`), and `ToggleDirectorNotesInRehearse` in Rehearse and `#s=` hash-lock (`AC3-B2`).
      - `AC2-03`: `DispatchSucceeded` (`origin: "edit"`) with `createdEventId: "dyn_1"`, `"dir_7"`, `"dn_2"` leaves `lastEnteredEventId` unchanged.
- **`oracle`:**
  ```bash
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 495 && \
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/studioHomePolicy.test.ts src/editor/domain/__tests__/keyIntentPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** `editorSession.ts <= 495` LOC, `typecheck` passes with `0` errors across the entire `web/` package (proving zero Wave 2 adapter breakage), and all 4 domain test suites pass with 12/12 teardown triggers verified.

---

### `EDD-04` — Full Wave 1 Certification: Unit Suite, 500-LOC Purity Ratchet, Locked Ports, Ontology & Boundary Diff
- **`deps`:** `["EDD-03"]`
- **`blast_radius`:**
  - `web/src/editor/domain/__tests__/directionNotesPolicy.test.ts` *(verify & finalize if any edge case remains)*
- **Implementation Requirements:**
  - Run full Web TypeScript typecheck (`npm --prefix web run typecheck`) and full Web Vitest suite (`npm --prefix web run test`), confirming zero regressions across all domain, adapter, engraver, playback, and shell unit tests.
  - Run Vite production build (`npm --prefix web run build`) and confirm entry chunk stays well within budget (`index-*.js <= 163,840 B` raw and `<= 61,440 B` gz, `>= 4` chunks).
  - Confirm every `.ts` file under `web/src/editor/domain/` is `<= 500` LOC (`editorSession.ts <= 495` LOC) and passes `domainPurity.test.ts`.
  - Confirm `web/src/editor/domain/ports.ts` has zero diff (`15` `export interface` blocks).
  - Run `bizwf ontology check --json` and confirm `status: "ok"` with `0` diagnostics.
  - Verify strict Wave 1 write-boundary hygiene: zero diffs under `web/src/editor/adapters/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- **`oracle`:**
  ```bash
  awk 'ENDFILE{if(FNR>500){print FILENAME, FNR; bad=1}} END{exit bad}' web/src/editor/domain/*.ts && \
  test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 495 && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  bizwf ontology check --json && \
  git diff --exit-code -- web/src/editor/domain/ports.ts web/src/editor/adapters web/src/styles web/e2e web/vite.config.ts pkg/core cmd web/src/contracts web/src/engraver web/src/playback docs/ontology.cue testdata/corpus scripts/goal-expressive-directions-oracle.sh scripts/goal-verify.sh .bizwf/goals .github/workflows Makefile go.mod go.sum
  ```
- **`done_when`:** All domain files `<= 500` LOC (`editorSession.ts <= 495`), `typecheck`, full `test` suite, production `build`, `bizwf ontology check --json` (`0` diagnostics), and zero-diff boundary check on `ports.ts`, Wave 2 files, and all Forbidden/Protected paths exit `0`.
