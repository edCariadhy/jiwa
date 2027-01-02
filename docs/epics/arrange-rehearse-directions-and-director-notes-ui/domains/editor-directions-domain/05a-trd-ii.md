# 05a. TRD II — Domain & Essential Complexity Design (`editor-directions-domain`)

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `editor-directions-domain` *(Wave 1 — pure TypeScript domain foundation; merges onto `main` before Wave 2 `editor-directions-ui-and-e2e`)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`editor-directions-domain`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-editor-directions-domain-state.excalidraw](../../diagrams/05a-editor-directions-domain-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/editor/domain/ports.ts`, or `pkg/core/**`)  
> **Exclusive Write Scope:** `web/src/editor/domain/{directionNotesPolicy,actions,effects,editorSession,selection2d,staffArrangePolicy,studioHomePolicy}.ts`, `web/src/editor/domain/__tests__/**`  
> **Forbidden / Protected Paths:** `web/src/editor/domain/ports.ts`, `web/src/editor/adapters/**`, `web/src/styles/**`, `web/e2e/**`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`web/src/editor/domain/` currently synthesizes legacy `AddSpan` commands for dynamics (causing duplicate-dynamic errors and blocking dynamic clears), lacks any pure state machine for inline direction or Director Note editing, and lets non-event WASM IDs (`dyn_*`, `dir_*`, `dn_*`) corrupt `lastEnteredEventId`. This domain design introduces a pure `directionNotesPolicy.ts` module (`<= 300` LOC) owning immutable draft Value Objects, UTF-8 rune validation, deterministic target resolution, edit-in-place lookup, `InlineTokenEditor` focus routing, 12-trigger atomic teardown, and a Rehearse-safe notes visibility toggle — while keeping `editorSession.ts <= 495` LOC and `ports.ts` untouched at `15` exported interfaces. Merging Wave 1 onto `main` delivers a 100% pure, compile-safe, mutant-tested domain foundation that Wave 2 UI adapters and Playwright E2E consume directly without touching a single domain file.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Pure Domain Core** | New `directionNotesPolicy.ts` (`<= 300` LOC) + surgical edits to `actions`, `effects`, `selection2d`, `staffArrangePolicy`, `studioHomePolicy`, `editorSession` |
| **500-LOC Ratchet** | Every `web/src/editor/domain/*.ts` file stays `<= 495` LOC (`editorSession.ts` stays `<= 495` LOC via policy delegation) |
| **Locked Interfaces** | `web/src/editor/domain/ports.ts` untouched (`15` exported interfaces, each `<= 4` methods); zero `vite.config.ts` edits |
| **Atomic Dynamics (`SD-2`)** | `Selection2D.buildDynamicBatch` & `StaffArrangePolicy.buildFallbackDynamicCommand` emit `SetDynamic` (`level: DynamicLevel \| null`), never `AddSpan` |
| **Focus & Teardown (`SD-1`)** | `FocusScopeElement.target?: InlineFocusTarget`, pure monotonic `inlineEditorSeq` -> `openKey`, and guaranteed 12-trigger teardown |
| **Rehearse Toggle (`SD-3`)** | `ToggleDirectorNotesInRehearse` routed outside `handleArrangeAction`; works under `readOnlyHashLock` with zero AST/dirty mutation |

---

## 1. First-Principles Domain Invariants

Before binding any DOM popover, CSS class, or Playwright harness, `editor-directions-domain` is governed by three pure reducer state machines (`SD-1`, `SD-2`, `SD-3`) and seven irreducible domain truths:

```text
SD-1 (Inline Editors & Focus): EditorSnapshot x (OpenDirection* | OpenDirectorNote | Save* | Delete* | Close* | TeardownTrigger) -> (EditorSnapshot', readonly EditorEffect[])
SD-2 (Dynamic & Technique):    EditorSnapshot x (SetDynamic | AddDynamic | QuickTechniqueDirection) -> (EditorSnapshot', readonly EditorEffect[])
SD-3 (Rehearse Visibility):    EditorSnapshot x (ToggleDirectorNotesInRehearse | BootSucceeded | Load | Preset | ReturnToStudioHome) -> (EditorSnapshot', readonly EditorEffect[])
```

![Layer-3 Pure Domain Reducer State Machines](../../diagrams/05a-editor-directions-domain-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-editor-directions-domain-state.excalidraw](../../diagrams/05a-editor-directions-domain-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Strict Command-Only Mutation & Atomic `SetDynamic` (`AC-1`, `AGENTS.md` §1):**
   - Domain policies NEVER mutate `ScoreDTO` directly; every expressive mutation emits a typed `DispatchCommand` (`origin: "edit"`) carrying `SetDynamic`, `BatchCommand([SetDynamic...])`, `UpsertDirection`, `RemoveSpan`, `UpsertDirectorNote`, or `RemoveDirectorNote`.
   - `Selection2D.buildDynamicBatch(score, level)` and `StaffArrangePolicy.buildFallbackDynamicCommand(score, cursor, lastEnteredEventId, level)` MUST synthesize `SetDynamic` (`level: DynamicLevel | null`) and NEVER `AddSpan` (`kind: "dynamic"`), enabling lossless in-place replacement (`sfz -> mf`) and atomic clearing (`level: null`) with full Undo/Redo.
   - Legacy `AddDynamic` actions MUST route through the exact same `SetDynamic` builder so existing callers inherit lossless replace behavior without breaking compilation.
   - Empty targets (empty score or stale selection resolving `0` events) MUST emit `AnnouncePolite` and MUST NEVER dispatch an empty `BatchCommand`.
2. **Deterministic Target Resolution & Edit-in-Place Priority (`AC-1`, `AC-4`):**
   - **Event target chain (dynamics & directions):**
     1. Active `Selection2D`: first event per selected staff (for `SetDynamic` multi-staff batch) or primary selected event (`selection.primaryEventId` -> `CursorPosition.findEventById`, else `selection.resolveLocatedEvents(score)[0]`) for single-anchor directions (`QuickTechniqueDirection`, `OpenDirectionEditor`).
     2. When `selection === null`, resolve deterministically in strict order:
        - `cursor.resolveEventAt(score)` (cursor event at slot)
        - live `lastEnteredEventId` on the active staff (`loc && (cursor.staffId === null || loc.staffId === cursor.staffId)`)
        - `CursorPosition.previousEventBeforeSlot(score, cursor.staffId, cursor.voiceSlot, cursor.measureId, cursor.offset)`
        - first event in active staff (`cursor.staffId ? CursorPosition.flattenEvents(score, cursor.staffId)[0] : undefined`) or first event in score (`CursorPosition.flattenEvents(score)[0]`), with final fallback to any live `lastEnteredEventId` before returning `null` on an empty score.
   - **Measure target chain (Director Notes):** Explicit `action.measureId` -> active open `directorNoteEditor.measureId` (when `forceNew: true`) -> `RepeatVoltaPolicy.resolveActiveMeasureId(score, cursor, selection)` (selection start measure -> cursor measure -> last measure on ghost-end -> first measure).
   - **Edit-in-place before insert:**
     - `OpenDirectionEditorById({ spanId })` opens the exact existing `DirectionSpanDTO` with `spanId` preserved (enabling Delete via `RemoveSpan`).
     - `OpenDirectionEditor({ forceNew })` defaults to editing the first existing `DirectionSpanDTO` on `(staffId, startEventId)` unless `forceNew === true` (which opens a fresh co-located draft with `spanId: null`, preserving the currently open editor's `(staffId, startEventId)` anchor if already open and still valid).
     - `OpenDirectorNoteEditor({ measureId?, noteId?, forceNew? })` opens by exact `noteId` when provided, else defaults to the first existing `DirectorNoteDTO` on `measureId` unless `forceNew === true`.
     - `QuickTechniqueDirection({ text: "pizz." | "arco" })` reuses an existing `category === "technique"` direction `spanId` on the exact same `(staffId, startEventId)` (avoiding conflicting `pizz.` + `arco` stacked on one beat) while creating a new span when moving to another beat.
3. **True UTF-8 Code-Point (Rune) Boundary Validation (`AC-4`):**
   - Direction drafts MUST trim leading/trailing whitespace and satisfy `1 <= Array.from(trimmed).length <= 120` Unicode scalar values (runes) — never UTF-16 `.length` or UTF-8 byte length (so `120` four-byte `𝄞` `U+1D11E` runes = 240 UTF-16 units = 480 bytes MUST PASS, while `121` runes MUST FAIL).
   - Director Note drafts MUST trim leading/trailing whitespace and satisfy `1 <= Array.from(trimmed).length <= 280` Unicode scalar values.
   - Validation failure populates `error` on the active editor state, keeps the editor open under `focusScope: "InlineTokenEditor"`, emits `AnnounceAssertive`, and dispatches `0` WASM commands.
4. **`InlineTokenEditor` Focus Isolation, Monotonic `openKey` & 12-Trigger Atomic Teardown (`AC-3`):**
   - Opening either inline editor enters `focusScope: "InlineTokenEditor"` (where `KeyIntentPolicy.resolve` blocks `A`–`G`, `Space`, and `\` while mapping `Escape -> CancelFocusScope`), enforces mutual exclusion (clears the sibling inline editor and sets `activePopover: "none"`), increments pure snapshot counter `inlineEditorSeq` to assign a strictly monotonic `openKey`, and emits `{ type: "FocusScopeElement", scope: "InlineTokenEditor", target }`.
   - `PlayheadTick` while an inline editor is open MUST preserve `openKey` unchanged and emit zero `FocusScopeElement` effects so 60fps playback never steals focus from `<select>` or buttons.
   - Every one of the **12 teardown triggers** MUST yield `directionEditor === null`, `directorNoteEditor === null`, `focusScope === "Canvas"`, and emit `FocusCanvas` (when closing an active inline editor):
     1. `CancelFocusScope` (`Escape`)
     2. Valid `SaveDirectionEditor` / `SaveDirectorNoteEditor`
     3. `DeleteDirectionEditor` / `DeleteDirectorNoteEditor` (plus `CloseDirectionEditor` / `CloseDirectorNoteEditor`)
     4. `Undo`
     5. `Redo`
     6. `TogglePosture`
     7. `SetPosture` (changing posture)
     8. `ForkToArrange`
     9. `BootSucceeded`
     10. `DispatchSucceeded` (`origin === "load" || origin === "preset"`)
     11. `ReturnToStudioHome` (`StudioHomePolicy.buildReturnReset`)
     12. Orphaned anchor/span/note on any `DispatchSucceeded` (`IsInlineEditorAnchorAliveSpec` returns `false`).
   - Opening another exclusive focus scope (`OpenFocusScope`, `OpenAgentBridge`) clears any open `directionEditor` and `directorNoteEditor`.
5. **Non-Event `createdEventId` Isolation (`AC-2`):**
   - `StaffArrangePolicy.reconcileAfterPartEdit` MUST adopt `createdEventId` into `lastEnteredEventId` ONLY when `CursorPosition.findEventById(nextScore, createdEventId)` confirms it is a real score event — rejecting `dyn_*`, `dir_*`, `dn_*`, `p_*`, or any non-event ID so `lastEnteredEventId` stays valid.
6. **Rehearse Airgap & Read-Only Visibility Toggle Outside Arrange Guard (`AC-3`, `AC-8`):**
   - `ToggleDirectorNotesInRehearse` MUST execute at top-level `EditorSession.applyAction` (outside `handleArrangeAction`), succeeding in Rehearse posture and under `readOnlyHashLock === true` while emitting only `RenderOverlay` + `AnnouncePolite` with `0` WASM commands and unchanged `history.isDirty`.
   - `directorNotesVisibleInRehearse` defaults to `true` on boot (`createBooting`, `BootSucceeded`), score load/preset (`DispatchSucceeded` `load`/`preset`), and `ReturnToStudioHome`.
7. **Locked Purity, LOC, Port & Ontology Ratchets (`AC-2`, `docs/ontology.cue`):**
   - Every file under `web/src/editor/domain/*.ts` stays `<= 500` LOC (`editorSession.ts <= 495` LOC, `directionNotesPolicy.ts <= 300` LOC) with zero DOM, browser global, WASM, Verovio, or `../adapters/` references (`domainPurity.test.ts`).
   - `web/src/editor/domain/ports.ts` remains completely unmodified (`15` `export interface` blocks, each `<= 4` methods).
   - `web_editor` imports exclusively from `web_contracts` (`bizwf ontology check` = `0` diagnostics).

---

## 2. Essential Complexity (Pure Domain Core)

All Wave 1 production edits live strictly under `web/src/editor/domain/` with zero I/O, zero DOM, and zero adapter imports.

### 2.1 `web/src/editor/domain/actions.ts` & `web/src/editor/domain/effects.ts`

1. **`actions.ts` additions (keeps `actions.ts <= 360` LOC):**
   - Import `DirectionCategory`, `DirectionPlacement` from `../../contracts`.
   - Export immutable editor state records matching `04a-trd-i-c4.md` §6.1.A verbatim:
     ```ts
     export interface DirectionEditorState {
       readonly openKey: number;
       readonly spanId: string | null;
       readonly staffId: string;
       readonly startEventId: string;
       readonly category: DirectionCategory;
       readonly text: string;
       readonly placement: DirectionPlacement;
       readonly error: string | null;
     }

     export interface DirectorNoteEditorState {
       readonly openKey: number;
       readonly noteId: string | null;
       readonly measureId: string;
       readonly measureNumber: number;
       readonly text: string;
       readonly error: string | null;
     }
     ```
   - Add four immutable fields on `EditorSnapshot` (initialized by `DirectionNotesPolicy.initialSnapshotFields()`):
     - `readonly directionEditor: DirectionEditorState | null;`
     - `readonly directorNoteEditor: DirectorNoteEditorState | null;`
     - `readonly directorNotesVisibleInRehearse: boolean;`
     - `readonly inlineEditorSeq: number;`
   - Add the 12 new `EditorAction` variants (retaining existing `AddDynamic` as a lossless alias):
     - `{ readonly type: "SetDynamic"; readonly level: DynamicLevel | null }`
     - `{ readonly type: "QuickTechniqueDirection"; readonly text: "pizz." | "arco" }`
     - `{ readonly type: "OpenDirectionEditor"; readonly forceNew?: boolean }`
     - `{ readonly type: "OpenDirectionEditorById"; readonly spanId: string }`
     - `{ readonly type: "SaveDirectionEditor"; readonly category: DirectionCategory; readonly text: string; readonly placement?: DirectionPlacement }`
     - `{ readonly type: "DeleteDirectionEditor" }`
     - `{ readonly type: "CloseDirectionEditor" }`
     - `{ readonly type: "OpenDirectorNoteEditor"; readonly measureId?: string; readonly noteId?: string; readonly forceNew?: boolean }`
     - `{ readonly type: "SaveDirectorNoteEditor"; readonly text: string }`
     - `{ readonly type: "DeleteDirectorNoteEditor" }`
     - `{ readonly type: "CloseDirectorNoteEditor" }`
     - `{ readonly type: "ToggleDirectorNotesInRehearse"; readonly visible?: boolean }`

2. **`effects.ts` additions (keeps `effects.ts <= 85` LOC):**
   - Export `export type InlineFocusTarget = "direction-editor" | "director-note-editor";`.
   - Extend `FocusScopeElement` with optional `readonly target?: InlineFocusTarget` (100% backward-compatible with every existing caller and test).

### 2.2 New Pure Module: `web/src/editor/domain/directionNotesPolicy.ts` (`<= 300` LOC)

Encapsulates all expressive direction, `SetDynamic` routing, Director Note editor, rune validation, target resolution, and inline teardown logic in rich, testable domain abstractions:

- **Constants:**
  - `DIRECTION_MAX_RUNES = 120`
  - `DIRECTOR_NOTE_MAX_RUNES = 280`
- **Action Union & Transition Record:**
  - `DirectionNotesAction` extracting `SetDynamic`, `AddDynamic`, `QuickTechniqueDirection`, `OpenDirectionEditor`, `OpenDirectionEditorById`, `SaveDirectionEditor`, `DeleteDirectionEditor`, `CloseDirectionEditor`, `OpenDirectorNoteEditor`, `SaveDirectorNoteEditor`, `DeleteDirectorNoteEditor`, `CloseDirectorNoteEditor`, and `ToggleDirectorNotesInRehearse`.
  - `DirectionNotesTransition = { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] }`.
- **Specifications (extending `BaseSpec<T>`):**
  - `CanEditInlineDirectionsSpec`: verifies `posture === "arrange" && !readOnlyHashLock && score !== null`.
  - `IsInlineEditorAnchorAliveSpec`: verifies an open `directionEditor`'s `(startEventId, spanId?)` and an open `directorNoteEditor`'s `(measureId, noteId?)` still exist in `nextScore`.
- **Immutable Value Objects (parse-don't-validate, frozen instances, rich methods):**
  - `DirectionDraftVO`:
    - `static parse(category: DirectionCategory, rawText: string, placement?: DirectionPlacement): { ok: true; draft: DirectionDraftVO } | { ok: false; error: string }`
    - Trims text, counts Unicode scalar values via `Array.from(trimmed).length`, rejects blank (`"Direction text cannot be empty."`) or `> 120` runes (`"Direction text must be 120 characters or fewer."`).
    - Methods: `category()`, `text()`, `placement()`, `runeCount()`, `toUpsertCommand(staffId, startEventId, spanId?)`.
  - `DirectorNoteDraftVO`:
    - `static parse(rawText: string): { ok: true; draft: DirectorNoteDraftVO } | { ok: false; error: string }`
    - Trims text, counts Unicode scalar values via `Array.from(trimmed).length`, rejects blank (`"Director note cannot be empty."`) or `> 280` runes (`"Director note must be 280 characters or fewer."`).
    - Methods: `text()`, `runeCount()`, `toUpsertCommand(measureId, noteId?)`.
- **Pure Policy (`DirectionNotesPolicy`):**
  - `static initialSnapshotFields()`: returns `{ directionEditor: null, directorNoteEditor: null, directorNotesVisibleInRehearse: true, inlineEditorSeq: 0 }`.
  - `static clearedEditors()`: returns `{ directionEditor: null, directorNoteEditor: null }`.
  - `static resolveEventTarget(score, cursor, selection, lastEnteredEventId)`: implements the deterministic primary-selection -> 4-step fallback chain.
  - `static applyAction(action: DirectionNotesAction, snap: EditorSnapshot): DirectionNotesTransition`:
    - Handles `ToggleDirectorNotesInRehearse` first (outside Arrange guard!): computes `nextVisible = action.visible ?? !snap.directorNotesVisibleInRehearse`, returns updated `directorNotesVisibleInRehearse` + `[{ type: "RenderOverlay" }, { type: "AnnouncePolite", message: nextVisible ? "Director notes shown." : "Director notes hidden." }]`.
    - For all other actions, enforces `CanMutateInPostureSpec` (rejecting Rehearse/hash-locked with `"Rehearse mode is read-only."`).
    - For `SetDynamic` / `AddDynamic`: builds command via `selection.buildDynamicBatch(score, action.level)` when `selection !== null` else `StaffArrangePolicy.buildFallbackDynamicCommand(...)`; if `null`, announces politely and never dispatches empty batch; otherwise stops paused playback (`RequiresStopBeforeEditSpec`) and emits `DispatchCommand` (`origin: "edit"`).
    - For `QuickTechniqueDirection`: resolves target event via `resolveEventTarget`; checks for existing `category === "technique"` `DirectionSpanDTO` on `(loc.staffId, loc.event.eventId)` for clean in-place replacement; stops paused playback if needed; emits `UpsertDirection` (`category: "technique"`, `placement: "above"`, `text: action.text`).
    - For `OpenDirectionEditor` / `OpenDirectionEditorById` / `OpenDirectorNoteEditor`: resolves anchor/measure, performs edit-in-place lookup unless `forceNew: true`, increments `inlineEditorSeq`, clears sibling inline editor and `activePopover: "none"`, sets `focusScope: "InlineTokenEditor"`, and emits `FocusScopeElement` with `target: "direction-editor"` or `"director-note-editor"`.
    - For `SaveDirectionEditor` / `SaveDirectorNoteEditor`: parses via `DirectionDraftVO.parse` / `DirectorNoteDraftVO.parse`; on error keeps editor open with `error` set + `AnnounceAssertive`; on success stops paused playback if needed, clears both editors, sets `focusScope: "Canvas"`, and emits `[...stopEffects, { type: "DispatchCommand", origin: "edit", command }, { type: "FocusCanvas" }]`.
    - For `DeleteDirectionEditor` / `DeleteDirectorNoteEditor`: if `spanId` / `noteId` exists, stops paused playback if needed and dispatches `RemoveSpan` / `RemoveDirectorNote` (`origin: "edit"`); always clears both editors, sets `focusScope: "Canvas"`, and emits `FocusCanvas`.
    - For `CloseDirectionEditor` / `CloseDirectorNoteEditor`: clears both editors, resets `focusScope: "Canvas"`, emits `FocusCanvas`.
  - `static closeInlineEditorsIfOpen(snap: EditorSnapshot, effects: EditorEffect[]): EditorSnapshot`: shared teardown helper used by `Undo`, `Redo`, `handleTogglePosture`, `OpenFocusScope`, and `OpenAgentBridge` — whenever `snap.directionEditor !== null || snap.directorNoteEditor !== null || snap.focusScope === "InlineTokenEditor"`, clears both editors, resets `focusScope: "Canvas"`, and appends `{ type: "FocusCanvas" }`.
  - `static reconcileAfterDispatch(origin, snap, nextScore, effects)`: on `"load"` or `"preset"`, resets `directorNotesVisibleInRehearse: true` and tears down any open inline editor (`FocusCanvas` if open); on any other origin, checks `IsInlineEditorAnchorAliveSpec` and tears down orphaned editors cleanly (`FocusCanvas` if torn down).

### 2.3 Upgrades to Existing Domain Modules

1. **`web/src/editor/domain/selection2d.ts` (`398 -> ~406` LOC):**
   - Widen `buildDynamicBatch(score: ScoreDTO, level: DynamicLevel | null): Command | null`.
   - Return `null` when `firstByStaff.size === 0` (never emit an empty `BatchCommand`).
   - Emit `SetDynamic` (`{ type: "SetDynamic", staffId: item.staffId, startEventId: item.event.eventId, level }`) inside one atomic `BatchCommand` (`label: level === null ? "Clear Dynamic" : \`Dynamic ${level}\``).
2. **`web/src/editor/domain/staffArrangePolicy.ts` (`386 -> ~404` LOC):**
   - In `reconcileAfterPartEdit`: verify `createdEventId` with `CursorPosition.findEventById(nextScore, createdEventId)` before adopting it into `lastEnteredEventId` (falling back to `prevLastEnteredEventId` whenever `createdEventId` is a non-event ID such as `dyn_*`, `dir_*`, `dn_*`, or `p_*`).
   - Upgrade `resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId)` to implement the full 4-step null-selection fallback chain:
     1. `cursor.resolveEventAt(score)`
     2. live `lastEnteredEventId` on the active staff (`loc && (cursor.staffId === null || loc.staffId === cursor.staffId)`)
     3. `CursorPosition.previousEventBeforeSlot(score, cursor.staffId, cursor.voiceSlot, cursor.measureId, cursor.offset)`
     4. first event on active staff (`cursor.staffId ? CursorPosition.flattenEvents(score, cursor.staffId)[0] : undefined`) or first event in score (`CursorPosition.flattenEvents(score)[0]`), else live `lastEnteredEventId`, else `null`.
   - Upgrade `buildFallbackDynamicCommand(score, cursor, lastEnteredEventId, level: DynamicLevel | null): Command | null` to emit `{ type: "SetDynamic", staffId: loc.staffId, startEventId: loc.event.eventId, level }` (never `AddSpan`).
3. **`web/src/editor/domain/studioHomePolicy.ts` (`67 -> ~75` LOC):**
   - In `StudioHomeResetPlan`: capture `inlineEditorOpen = snap.directionEditor !== null || snap.directorNoteEditor !== null` (exposed via `requiresFocusCanvas(): boolean`), spread `...DirectionNotesPolicy.clearedEditors()` and `directorNotesVisibleInRehearse: true` into reset state, and append `{ type: "FocusCanvas" }` ONLY when `inlineEditorOpen` is `true` (preserving exact 4-effect compatibility with existing `studioHomePolicy.test.ts` while guaranteeing `AC-3` teardown!).
4. **`web/src/editor/domain/editorSession.ts` (`485 -> <= 495` LOC):**
   - Import `DirectionNotesPolicy` from `./directionNotesPolicy`.
   - Spread `...DirectionNotesPolicy.initialSnapshotFields()` inside `EditorSessionFactory.createBooting`.
   - Delegate all 13 `DirectionNotesAction` variants (`ToggleDirectorNotesInRehearse`, `SetDynamic`, `AddDynamic`, `QuickTechniqueDirection`, `Open/Save/Delete/Close` Direction & Director Note) at top-level `applyAction` via `DirectionNotesPolicy.applyAction(action, next)`.
   - Remove the 6-line `AddDynamic` handling from `case "TransposeSelection": case "DeleteSelection":` inside `handleArrangeAction` (reclaiming LOC headroom!).
   - Wire atomic teardown in `OpenFocusScope`, `CancelFocusScope`, `handleBootSucceeded`, `handleTogglePosture`, `ForkToArrange`, `OpenAgentBridge` (or via `AgentBridgePolicy` / `applyAction`), `Undo`, `Redo`, and `handleDispatchSucceeded` via compact 1-line calls to `DirectionNotesPolicy.clearedEditors()` / `closeInlineEditorsIfOpen()` / `reconcileAfterDispatch()`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

**Wave 1 (`editor-directions-domain`) owns zero adapters, DOM views, CSS, or Playwright specs.** All accidental complexity is strictly deferred to Wave 2 (`editor-directions-ui-and-e2e`) across the typed contract boundary frozen in `04a-trd-i-c4.md` §6.2:

| Boundary Responsibility | Wave 1 Domain Output | Wave 2 Adapter Consumer (`editor-directions-ui-and-e2e`) |
| :--- | :--- | :--- |
| **Dynamic & Technique Controls** | `SetDynamic`, `QuickTechniqueDirection` actions -> `DispatchCommand` | `ArrangeNotationPaletteView` (`dyn-ppp..fff`, `sfz`, `fp`, `dyn-clear`, `tech-pizz`, `tech-arco`) |
| **Inline Focus Routing** | `FocusScopeElement(scope: "InlineTokenEditor", target)` + monotonic `openKey` | `EditorShell` focuses input once per `openKey` (never steals focus on 60fps `PlayheadTick`) |
| **Popover & Note Editor DOM** | `snap.directionEditor`, `snap.directorNoteEditor`, `snap.posture` | `DirectionEditorPopoverView` (lazy) & `DirectorNoteOverlayView` empty neutral hosts via `replaceChildren()` |
| **Rehearse Badge Toggle** | `snap.directorNotesVisibleInRehearse` + `ToggleDirectorNotesInRehearse` | `RehearseDockView` (`director-notes-toggle-btn`, always visible) & `DirectorNoteOverlayView` (`textContent` only) |
| **Engraved Click / Badge Click** | `OpenDirectionEditorById({ spanId })`, `OpenDirectorNoteEditor({ measureId, noteId })` | `SheetViewport` click hit-test (`g.dir`, `g.tempo`, `g.reh`) & Arrange bar badges |

**Zero-Breakage Guarantee Across Wave 1 Merge:** Existing Wave 2-owned adapters (`arrangeNotationPaletteView.ts`, `editorShell.ts`, `engravedScoreHeaderView.ts`, `onCanvasTokenView.ts`) continue to compile and pass 100% of existing Vitest suites on `main` immediately after Wave 1 merges because:
- `AddDynamic` stays in `EditorAction` (aliasing `SetDynamic`).
- `FocusScopeElement.target` is optional (`target?: InlineFocusTarget`).
- `ports.ts` is completely untouched (`15` `export interface` blocks).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Locked Consumer Ports (`web/src/editor/domain/ports.ts` — Untouched)

`web/src/editor/domain/ports.ts` MUST have an empty `git diff`. All `15` exported interfaces remain `<= 4` methods each (`valueObjects.test.ts` enforced):
- `CommandDispatcherPort` (4), `ScoreQueryPort` (4), `ScorePersistencePort` (4), `ScoreInteropPort` (4), `AsyncLifecyclePort` (2), `ScoreEngraverPort` (3), `PlaybackControlPort` (4), `PlaybackPlanPort` (4), `PlaybackRehearsePort` (4), `PlaybackAuditionPort` (1), `PlaybackObserverPort` (4), `SheetOverlayViewPort` (4), `ViewportScrollPort` (1), `BrowserFilePort` (4), `UiInteractionPort` (4).

### 4.2 Pure Domain API Surface (Consumed by Wave 2 & Unit Tests)

| Module | Exported Type / Class / Method | Signature Contract |
| :--- | :--- | :--- |
| `actions.ts` | `DirectionEditorState`, `DirectorNoteEditorState` | Immutable readonly interfaces with `openKey`, `spanId`/`noteId`, anchor IDs, `text`, `error` |
| `effects.ts` | `InlineFocusTarget`, `FocusScopeElement` | `target?: "direction-editor" \| "director-note-editor"` |
| `directionNotesPolicy.ts` | `DirectionDraftVO` | `parse(category, rawText, placement?)`, `category()`, `text()`, `placement()`, `runeCount()`, `toUpsertCommand(staffId, startEventId, spanId?)` |
| `directionNotesPolicy.ts` | `DirectorNoteDraftVO` | `parse(rawText)`, `text()`, `runeCount()`, `toUpsertCommand(measureId, noteId?)` |
| `directionNotesPolicy.ts` | `CanEditInlineDirectionsSpec`, `IsInlineEditorAnchorAliveSpec` | `BaseSpec<T>` implementations (`isSatisfiedBy`, `and`, `or`, `not`) |
| `directionNotesPolicy.ts` | `DirectionNotesPolicy` | `initialSnapshotFields()`, `clearedEditors()`, `resolveEventTarget(...)`, `applyAction(action, snap)`, `closeInlineEditorsIfOpen(snap, effects)`, `reconcileAfterDispatch(origin, snap, nextScore, effects)` |
| `selection2d.ts` | `Selection2D.buildDynamicBatch` | `(score: ScoreDTO, level: DynamicLevel \| null) => Command \| null` |
| `staffArrangePolicy.ts` | `StaffArrangePolicy.buildFallbackDynamicCommand` | `(score, cursor, lastEnteredEventId, level: DynamicLevel \| null) => Command \| null` |
| `staffArrangePolicy.ts` | `StaffArrangePolicy.reconcileAfterPartEdit` | Verifies `createdEventId` via `CursorPosition.findEventById(nextScore, createdEventId)` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Compliance in `editor-directions-domain` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm or Go packages; pure TypeScript stdlib (`Array.from` for Unicode runes) importing only `../../contracts` and sibling domain modules. |
| **III–IV. Config & Backing Services** | Zero environment variables, global singletons, or browser storage inside `web/src/editor/domain/`. |
| **VI. Stateless Processes** | `EditorSession` and `DirectionNotesPolicy` form a deterministic pure reducer ($\text{State}_t \times \text{Action} \rightarrow \text{State}_{t+1} \times \text{Effects}$); even `openKey` derives from pure snapshot state `inlineEditorSeq`, never module-level mutable state. |
| **IX. Disposability** | All 12 teardown triggers clear transient editor drafts atomically with zero dangling focus scopes or orphaned IDs. |
| **XI. Structured Signals** | Every validation error, read-only guard rejection, empty-target fallback, and visibility toggle emits deterministic `AnnouncePolite` / `AnnounceAssertive` effects (zero `console.*` calls). |
| **12-Factor Agent Boundaries** | Wave 1 owns exclusively `web/src/editor/domain/**` with self-contained Vitest + typecheck + purity + ontology oracles before Wave 2 fans out. |

---

## 6. Domain Design Patterns & Behavioral Richness

All domain constructs in Wave 1 embody rich behavior and invariant enforcement (zero anemic `0`-method classes):

- **Aggregate Root (`EditorSession`):** Owns the single authoritative `EditorSnapshot` transition boundary and transactional invariants (posture guards, paused-playback stop-before-edit, focus-scope exclusivity, and 12-trigger atomic teardown). No external caller or adapter can mutate snapshot fields directly.
- **Immutable Value Objects (`DirectionDraftVO`, `DirectorNoteDraftVO`, `Selection2D`, `StudioHomeResetPlan`):**
  - `DirectionDraftVO` and `DirectorNoteDraftVO` freeze parsed, trimmed, UTF-8 rune-validated payloads (`1..120` and `1..280` scalar values) and expose behavioral command-synthesis methods (`toUpsertCommand`, `runeCount`, `text`, `category`, `placement`), eliminating scattered length checks across reducers and adapters.
  - `Selection2D` enforces contiguous 2D rectangle selection algebra and encapsulates `buildDynamicBatch(score, level)` emitting atomic `BatchCommand([SetDynamic...])` or `null` when empty.
  - `StudioHomeResetPlan` freezes home-return preconditions (`requiresHashClear()`, `requiresGhostTeardown()`, `requiresFocusCanvas()`) and materializes the clean transition (`toTransition(snap)`).
- **`Specification<T>` (`CanEditInlineDirectionsSpec`, `IsInlineEditorAnchorAliveSpec`, `CanMutateInPostureSpec`, `RequiresStopBeforeEditSpec`):**
  - Composable `BaseSpec<T>` predicates isolate posture/hash-lock eligibility and orphaned-anchor detection (`startEventId`, `spanId`, `measureId`, `noteId`) from transition switch statements.
- **Domain Policies / Strategy (`DirectionNotesPolicy`, `StaffArrangePolicy`, `StudioHomePolicy`, `RepeatVoltaPolicy`):**
  - Stateless domain policies decompose target resolution, edit-in-place lookup, `createdEventId` verification, and inline editor lifecycle transitions so `EditorSession` stays concise (`<= 495` LOC) and every function stays `<= 50` LOC with nesting `<= 3`.
- **Factory (`EditorSessionFactory`):**
  - Bootstraps `EditorSession` with consistent `DirectionNotesPolicy.initialSnapshotFields()` defaults (`directionEditor: null`, `directorNoteEditor: null`, `directorNotesVisibleInRehearse: true`, `inlineEditorSeq: 0`).
