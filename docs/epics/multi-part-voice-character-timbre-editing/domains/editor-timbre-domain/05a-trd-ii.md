# 05a. TRD II — Domain & Essential Complexity Design (`editor-timbre-domain`)

> **Epic:** `multi-part-voice-character-timbre-editing` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 5 of 5)  
> **Bounded Domain:** `editor-timbre-domain` (Sequential Wave 1 — merges onto `main` before Wave 2 `editor-timbre-ui-and-e2e`)  
> **Upstream Human Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required), and `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`editor-timbre-domain`)  
> **State Diagram:** `state_diagram_needed: false` *(Multi-part timbre targeting extends the existing modeless boolean drawer `timbrePanelOpen` with pure synchronous target-set selection and atomic `BatchCommand` synthesis; zero new multi-state lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — owns `web_editor` at `web/src/editor`, `allowed_imports: ["web_contracts"]`, aggregate `EditorSession` at `web/src/editor/domain/editorSession.ts`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/editor/domain/{actions,timbreMultiPartPolicy,timbrePolicy,editorSession,studioHomePolicy,staffArrangePolicy}.ts`, domain unit tests in `web/src/editor/timbre.test.ts` and `web/src/editor/domain/__tests__/{directionNotesPolicy,studioHomePolicy,staffArrangePolicy}.test.ts`  
> **Read-Only Dependencies:** Frozen `web/src/contracts/**`, `web/src/editor/domain/{ports,selection2d,cursor,specifications,effects}.ts`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/ports.ts` (locked at `15` `export interface` blocks), `web/vite.config.ts`, `web/src/editor/adapters/**` (Wave 2 owned), `web/src/styles/**`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

`EditorSession` and `TimbrePolicy` currently target only a single `timbreTargetPartId`, forcing arrangers to repeat timbre edits across vocal sections and fracturing undo history into per-part commands. Wave 1 extracts pure multi-part targeting, `Selection2D` multi-staff extraction, role-aware section groups, last-part guard enforcement, and mixed-state aggregation into a strictly acyclic sibling module (`timbreMultiPartPolicy.ts`), while upgrading `timbrePolicy.ts` to synthesize flat atomic `BatchCommand` mutations with deduplicated custom preset rehydration. Keeping `editorSession.ts` at `491` LOC, `timbrePolicy.ts` under `495` LOC, and `ports.ts` untouched at `15` interfaces guarantees zero entry-bundle growth and a clean compile-time handoff to Wave 2 UI adapters.

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **New Pure Module** | `web/src/editor/domain/timbreMultiPartPolicy.ts` (`~160–200` LOC, strictly acyclic, zero DOM/WASM/`localStorage`) |
| **LOC & Purity Ratchet** | `editorSession.ts` (`491` LOC, `+0` net lines) and `timbrePolicy.ts` (`<= 495` LOC) stay under `500`-line hard ceiling |
| **Oracle Static Token** | Flat `BatchCommand` synthesis stays directly inside `web/src/editor/domain/timbrePolicy.ts` |
| **Target Synchronization** | `timbreTargetPartIds: readonly string[]` in score order, non-empty whenever `score.parts.length > 0`, synced with `timbreTargetPartId` |
| **Atomic Command Rules** | `0 -> null`, `1 -> single Command`, `>= 2 -> 1 flat BatchCommand` (`<= 1` `SaveCustomTimbre`, zero nesting) |
| **Ports & Adapters** | Zero edits to `web/src/editor/domain/ports.ts` (`15` interfaces) or any Wave 2 adapter; `0 B` entry bundle delta |
| **State Diagram** | `state_diagram_needed: false` (pure synchronous target-set & command algebra over existing modeless drawer) |

---

## Worked Example (Pure SATB Multi-Part Flow Without DOM)

Follow how `EditorSession`, `TimbreMultiPartPolicy`, and `TimbrePolicy` execute arranger Nadia's Tenor + Bass shaping flow headlessly:

1. **Boot & selection-aware open:** `BootSucceeded` loads the SATB score (`p_s, p_a, p_t, p_b`) and initializes `timbreTargetPartIds: ["p_s"]`, `timbreTargetPartId: "p_s"`. If Nadia holds a multi-staff `Selection2D` spanning Tenor and Bass and dispatches `{ type: "ToggleTimbrePanel", open: true }` (no explicit `partId`), `TimbreTargetSetVO.fromSelection` resolves `["p_t", "p_b"]` in score order.
2. **Safe section & chip targeting:** Dispatching `{ type: "SelectTimbreGroup", group: "lower" }` yields `["p_t", "p_b"]`. Toggling `p_b` off leaves `["p_t"]`; attempting to toggle `p_t` off fails the non-empty guard, leaving state unchanged and emitting `{ type: "AnnouncePolite", message: "At least one part must remain selected." }`.
3. **Flat atomic `BatchCommand` synthesis:** With `["p_t", "p_b"]` targeted, `{ type: "SetPartTimbrePreset", presetId: "choir-ooh" }` emits **1 flat `BatchCommand`** (`label: "multi-part-timbre"`) containing 2 `SetPartTimbre` commands. Subsequent `{ type: "UpdatePartTimbreShape", patch: { brightnessPct: 80 } }` emits **1 flat `BatchCommand`** (`label: "multi-part-timbre-shape"`); a duplicate slider `change` event resolves to `null` (`0` effects) so Undo remains strictly 1 step per gesture.
4. **Mixed-state projection:** Switching to `SelectTimbreGroup("all")` yields `["p_s", "p_a", "p_t", "p_b"]`. `TimbrePolicy.summarizeMultiPartTimbre` resolves Soprano/Alto (`choir-aah` defaults) against Tenor/Bass (`choir-ooh`, `brightnessPct: 80`), returning `presetMixed: true`, `mixedFields` containing `brightnessPct` and other differing slider keys, and `hasMixedValues: true`.
5. **Lifecycle reconciliation:** Removing `p_t` via `RemovePart` (`origin: "edit"`) prunes `p_t` to `["p_b"]`; removing all targeted parts falls back to `[nextScore.parts[0].partId]`. `FocusPart` while the panel is open syncs both fields to `[partId]`, and `StudioHomePolicy.buildReturnReset` resets `timbreTargetPartIds: []` and `timbreTargetPartId: null`.

---

## 1. First-Principles Domain Invariants

Before naming any DOM element or adapter, `editor-timbre-domain` is governed by pure algebraic state transitions ($\text{State}_t \times \text{Command} \rightarrow \text{State}_{t+1} \cup \text{Error}$):

```text
Target Transition:     (ScoreDTO x TargetSet_t) x (TogglePart | SelectGroup | SelectPart | OpenPanel)
                         -> (TargetSet_{t+1}, Effect[]) | GuardRejection(AnnouncePolite)
Command Synthesis:     (ScoreDTO x TargetSet x StoredCustomPresets) x (SetPreset | UpdateShape | Reset)
                         -> Command | BatchCommand | null
Mixed Projection:      (ScoreDTO x TargetSet x EffectiveTimbreResolver)
                         -> MultiPartTimbreSummary
Post-Dispatch Sync:    (Origin x EditorSnapshot_t x ScoreDTO)
                         -> (TargetSet_{t+1}, StoredCustomTimbres, Effect[])
```

### 1.1 Irreducible Domain Truths

1. **Synchronized Score-Ordered Target Set Invariant (`AC-1`):**
   - `EditorSnapshot.timbreTargetPartIds` is always an immutable, deduplicated array of live `partId`s ordered strictly by `score.parts` index (never click order).
   - **Non-Empty Live Invariant:** Whenever `score !== null && score.parts.length > 0`, `timbreTargetPartIds.length >= 1` and `timbreTargetPartId === timbreTargetPartIds[0]`. Whenever `score === null || score.parts.length === 0`, `timbreTargetPartIds` is `[]` and `timbreTargetPartId` is `null`.
   - **Lifecycle Synchronization:**
     - `EditorSessionFactory.createBooting()`: `timbreTargetPartIds: []`, `timbreTargetPartId: null` (via `TimbrePolicy.initialSnapshotFields()`).
     - `BootSucceeded` and `DispatchSucceeded` (`origin: "load" | "preset"`): reset to `[score.parts[0].partId]` (or `[]` if empty).
     - `StudioHomePolicy.buildReturnReset`: resets `timbrePanelOpen: false`, `timbreTargetPartId: null`, `timbreTargetPartIds: []`.
     - `StaffArrangePolicy.applyFocusPart`: when `snap.timbrePanelOpen === true`, sets both `timbreTargetPartId: targetPart.partId` and `timbreTargetPartIds: [targetPart.partId]`; when `false`, leaves both unchanged.
     - `reconcileAfterDispatch` (`origin: "edit"` / `"timbre"` / others): prunes deleted `partId`s from `timbreTargetPartIds`; if empty while `nextScore.parts.length > 0`, falls back to `[nextScore.parts[0].partId]`.
2. **Last-Part Guard, Role-Aware Section Groups & `Selection2D` Initialization (`AC-2`):**
   - `ToggleTimbrePart`: ignores unknown `partId`s cleanly (no-op); adds or removes valid `partId`s while maintaining score order; attempting to deselect the sole remaining active part leaves state unchanged and emits `{ type: "AnnouncePolite", message: "At least one part must remain selected." }`.
   - `SelectTimbreGroup`:
     - `"all"` -> all parts in `score.parts`.
     - `"upper"` -> parts with `role === "soprano" || role === "alto"`.
     - `"lower"` -> parts with `role === "tenor" || role === "bass"`.
     - If the matched group is empty (e.g., `"lower"` on a String Quartet), transition is a safe no-op leaving current targets intact.
     - `hasDistinctGroup(score, group)` (`group: "upper" | "lower"`) returns `true` strictly when `0 < matched.length && matched.length < score.parts.length` (non-empty proper subset).
   - `SelectTimbrePart`: validates `partId` exists and sets `timbreTargetPartIds: [partId]`, `timbreTargetPartId: partId` (100% single-part dropdown compatibility).
   - `ToggleTimbrePanel` (opening) follows exact 4-tier precedence:
     1. If `action.partId === undefined` and `Selection2D` spans `>= 2` distinct parts (handling both `anchorStaffIdx <= extentStaffIdx` and reversed upward drags `anchorStaffIdx > extentStaffIdx` via `Math.min`/`Math.max` over `CursorPosition.listStaves(score)`), use those distinct part IDs in score order.
     2. Else if `action.partId !== undefined` and exists in `score.parts`, use `[action.partId]`.
     3. Else if existing `snap.timbreTargetPartIds` contains `>= 1` valid live parts, preserve them normalized in score order.
     4. Else fall back to `[resolveTargetPartId(score, snap.timbreTargetPartId, snap.cursor)]`.
3. **Flat Atomic `BatchCommand` Synthesis & Deduplication (`AC-3`):**
   - Every multi-part mutation (`SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`) emits `null` (`0` commands), a single `Command` (`1` command), or **exactly 1 flat `BatchCommand`** (`>= 2` commands) where `cmd.commands.every(c => c.type !== "BatchCommand")`.
   - **Explicit `action.partId` compatibility:** When `action.partId` is explicitly supplied on a mutating action, target `[action.partId]` (preserving all single-part unit test payloads). When omitted, resolve `TimbreMultiPartPolicy.resolveTargetPartIds(score, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor)`.
   - **Unhydrated Custom Preset Deduplication:** When assigning `"custom:<id>"` absent from `score.customTimbres` across `N >= 1` valid targeted parts, prepend **at most one** `{ type: "SaveCustomTimbre", preset: found }` followed by only changed `SetPartTimbre` commands (never emit an orphan `SaveCustomTimbre` if `0` valid targets exist). Preserve `label: "rehydrate-timbre"` when `targetPartIds.length === 1` (`FIX-AC4-03`) and use `label: "multi-part-timbre"` when `targetPartIds.length > 1`.
   - **Per-Part Independent Shape Pruning:** `buildUpdateShapeCommandForParts` resolves each targeted part's own base layer (`presetId` + `baseShape`), applies `patch` onto that part's own `part.timbre?.shape`, prunes against that part's own `baseShape` (preserving explicit `0` overrides where `baseShape[k] !== 0`), and emits `SetPartTimbre` only for parts where `!equalPartTimbre(part.timbre, candidate)`. Identical duplicate dispatches (e.g., slider `change` following `input`) collapse to `null` (`0` undo entries).
   - **Reset & Save Custom:** `buildResetCommandForParts` emits `{ type: "SetPartTimbre", partId, timbre: null }` strictly for targeted parts with `part.timbre !== undefined` (`label: "multi-part-timbre-reset"`). `SaveCustomTimbre` derives its saved preset from the primary targeted part (`targetPartIds[0]`).
4. **Pure Mixed-State Aggregation (`AC-4`):**
   - Compares resolved effective `presetId` (`presetMixed`) and all 6 UI-editable slider fields (`brightnessPct`, `attackMs`, `releaseMs`, `vibratoDepthCents`, `warmthPct`, `vowelMorphPct`) across targeted parts (resolving `part.timbre === undefined` against role defaults and chained custom presets).
   - Comparing strictly the 6 visible slider keys ensures `hasMixedValues = presetMixed || mixedFields.size > 0` never surfaces a phantom mixed badge for an uneditable field.
   - Single-part targets (`<= 1` live part) always produce `presetMixed: false`, empty `mixedFields`, and `hasMixedValues: false`.
5. **Domain Purity, Acyclic Imports, `500`-LOC Ratchet & Locked Ports (`AC-4`):**
   - Every file under `web/src/editor/domain/*.ts` must stay `<= 500` LOC (target `<= 495` LOC) with zero `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `localStorage`, `verovio`, `__jiwaCore`, `../adapters/`, or duplicate `class Rational`.
   - `timbreMultiPartPolicy.ts` imports `timbrePolicy.ts` with **`import type` only** (zero runtime circular dependency in Rollup/Vite/Vitest).
   - `web/src/editor/domain/ports.ts` remains untouched at strictly `15` `export interface` blocks.

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Multi-part targeting extends pure synchronous target-set selection (`TimbreTargetSetVO`) and flat `BatchCommand` synthesis over the existing modeless `timbrePanelOpen` drawer without introducing any new modal focus-scope, async workflow, or multi-state lifecycle.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & Exact LOC Budget (`<= 500` LOC Hard Ceiling)

| File | Current -> Target LOC | Pure Core Responsibility |
| :--- | :---: | :--- |
| `web/src/editor/domain/timbreMultiPartPolicy.ts` | new (`~170–200`) | `TimbreSectionGroup`, `MultiPartTimbreSummary`, `TimbreTargetSetVO`, `RoleSectionGroupSpec`, `TimbreMultiPartPolicy` |
| `web/src/editor/domain/actions.ts` | `362 -> ~368` | Add `timbreTargetPartIds: readonly string[]` on `EditorSnapshot`; add `ToggleTimbrePart` & `SelectTimbreGroup` on `EditorAction` |
| `web/src/editor/domain/timbrePolicy.ts` | `457 -> ~482` (`<= 495`) | `collapseCommands`, `*ForParts` flat `BatchCommand` builders, `initialSnapshotFields`, `targetsForScore`, `summarizeMultiPartTimbre`, updated `applyAction` & `reconcileAfterDispatch` |
| `web/src/editor/domain/editorSession.ts` | `491 -> 491` (`+0` net) | Spread `TimbrePolicy.initialSnapshotFields()` & `targetsForScore`, route `ToggleTimbrePart`/`SelectTimbreGroup`, sync `timbreTargetPartIds` |
| `web/src/editor/domain/studioHomePolicy.ts` | `73 -> 73` (`+0` net) | Reset `timbreTargetPartIds: []` alongside `timbreTargetPartId: null` in `StudioHomeResetPlan.toTransition` |
| `web/src/editor/domain/staffArrangePolicy.ts` | `399 -> ~402` | Sync `timbreTargetPartIds: [targetPart.partId]` when `snap.timbrePanelOpen` is `true` in `applyFocusPart` |

Every function stays `<= 50` LOC with flat guard clauses (`nesting <= 3`, `cognitive <= 15`).

### 2.2 Acyclic Module Dependency Graph

```text
actions.ts (types)
   ^
   |-- timbreMultiPartPolicy.ts  (imports: ../../contracts, ./cursor, ./selection2d, ./specifications, import type from ./timbrePolicy)
   ^
   |-- timbrePolicy.ts           (imports: ../../contracts, ./actions, ./cursor, ./effects, ./specifications, ./timbreMultiPartPolicy)
   ^
   |-- editorSession.ts          (imports: ./timbrePolicy, ./studioHomePolicy, ./staffArrangePolicy, ...)
```

Zero runtime cycle exists between `timbrePolicy.ts` and `timbreMultiPartPolicy.ts`: `timbreMultiPartPolicy.ts` accepts an `EffectiveTimbreResolver` strategy function in `summarizeMultiPartTimbre`, while `TimbrePolicy.summarizeMultiPartTimbre` provides the bound convenience facade for Wave 2 and tests.

### 2.3 Detailed Module Algorithms

#### A. `web/src/editor/domain/timbreMultiPartPolicy.ts`

1. **`RoleSectionGroupSpec` (`Specification<PartDTO>`):**
   - Extends `BaseSpec<PartDTO>` with immutable `group: TimbreSectionGroup`:
     - `"all"`: always `true`.
     - `"upper"`: `part.role === "soprano" || part.role === "alto"`.
     - `"lower"`: `part.role === "tenor" || part.role === "bass"`.
2. **`TimbreTargetSetVO` (Rich Immutable Value Object):**
   - Private constructor wrapping a frozen, deduplicated, score-ordered `readonly string[]`.
   - `TimbreTargetSetVO.fromIds(score, rawIds)`: projects `score.parts.filter(p => idSet.has(p.partId)).map(p => p.partId)` (guarantees live IDs, zero duplicates, strict score order).
   - `TimbreTargetSetVO.fromSelection(score, selection)`: returns empty VO if `!score || !selection`; computes `[minS, maxS] = [Math.min(anchorStaffIdx, extentStaffIdx), Math.max(anchorStaffIdx, extentStaffIdx)]` over `CursorPosition.listStaves(score)`, collects distinct `partId`s for `s in minS..maxS`, and normalizes via `fromIds`.
   - `TimbreTargetSetVO.fromGroup(score, group)`: filters `score.parts` using `new RoleSectionGroupSpec(group)` in score order.
   - `TimbreTargetSetVO.withFallback(score, rawIds, fallbackPartId, cursor)`: uses `fromIds(score, rawIds)` when non-empty; else checks valid `fallbackPartId`; else valid `cursor?.partId`; else `[score.parts[0].partId]`.
   - Instance methods:
     - `partIds(): readonly string[]`
     - `primaryPartId(): string | null` (`this.ids[0] ?? null`)
     - `size(): number`
     - `isEmpty(): boolean`
     - `contains(partId: string): boolean`
     - `isSoleSelected(partId: string): boolean` (`this.ids.length === 1 && this.ids[0] === partId`)
     - `equals(other: TimbreTargetSetVO): boolean` (order-sensitive equality since both are score-ordered)
     - `toggle(score: ScoreDTO, partId: string)`:
       - Rejects non-existent `partId` as unchanged `{ ok: true, value: this }` (safe no-op, zero corruption).
       - If `this.contains(partId)` and `this.ids.length <= 1`: returns `{ ok: false, reason: "At least one part must remain selected." }`.
       - Otherwise returns `{ ok: true, value: TimbreTargetSetVO.fromIds(score, nextIds) }`.
3. **`TimbreMultiPartPolicy` Static Facade (Frozen Wave 1 -> Wave 2 Contract):**
   - `SOLE_TARGET_GUARD_MESSAGE = "At least one part must remain selected."`
   - `UI_MIXED_SHAPE_KEYS: readonly TimbreShapeKey[] = ["brightnessPct", "attackMs", "releaseMs", "vibratoDepthCents", "warmthPct", "vowelMorphPct"]`
   - `resolveSelectionPartIds(score, selection): readonly string[]` -> `TimbreTargetSetVO.fromSelection(score, selection).partIds()`
   - `resolveTargetPartIds(score, targetPartIds, fallbackPartId, cursor?): readonly string[]` -> `TimbreTargetSetVO.withFallback(...).partIds()`
   - `resolvePanelOpenTargetPartIds(score, explicitPartId, selection, existingTargetIds, fallbackPartId, cursor?): readonly string[]`:
     - Applies the exact 4-tier `ToggleTimbrePanel` precedence (`AC2-11..13`).
   - `togglePartId(score, currentTargetIds, partId)`:
     - Normalizes `currentTargetIds` via `TimbreTargetSetVO.fromIds`, delegates to `.toggle(score, partId)`, returns `{ ok: true; targetPartIds } | { ok: false; reason }`.
   - `resolveGroupPartIds(score, group): readonly string[]` -> `TimbreTargetSetVO.fromGroup(score, group).partIds()`
   - `hasDistinctGroup(score, group: Exclude<TimbreSectionGroup, "all">): boolean` -> `0 < ids.length && ids.length < score.parts.length`
   - `resolveActiveGroup(score, targetPartIds): TimbreSectionGroup | null`:
     - If `!score || score.parts.length < 2`, returns `null`.
     - Compares normalized `TimbreTargetSetVO` against `"all"`, distinct `"upper"`, and distinct `"lower"` via `.equals(...)`.
   - `reconcileTargetPartIds(origin, prevTargetIds, prevFallbackId, nextScore): readonly string[]`:
     - If `nextScore.parts.length === 0`, returns `[]`.
     - If `origin === "load" || origin === "preset"`, returns `[nextScore.parts[0]!.partId]`.
     - Else prunes `prevTargetIds` (seeding `[prevFallbackId]` if `prevTargetIds` is empty) against `nextScore.parts`; if empty, falls back to `[nextScore.parts[0]!.partId]`.
   - `summarizeMultiPartTimbre(score, targetPartIds, resolveEffective): MultiPartTimbreSummary`:
     - Normalizes live targets via `TimbreTargetSetVO.fromIds`.
     - If `targets.size() <= 1`, returns `{ targetPartIds, primaryPartId, presetMixed: false, mixedFields: new Set(), hasMixedValues: false }`.
     - Resolves each live part with `resolveEffective(part)`; compares `presetId` and each key in `UI_MIXED_SHAPE_KEYS` against the first resolved part.

#### B. `web/src/editor/domain/timbrePolicy.ts` (`<= 495` LOC, Retains `"BatchCommand"` Directly)

- **Flat Batch Collapse Helper:**
  ```ts
  function collapseCommands(commands: readonly Command[], label: string): Command | null {
    if (commands.length === 0) return null;
    return commands.length === 1 ? commands[0]! : { type: "BatchCommand", commands, label };
  }
  ```
- **Multi-Part Command Builders (Single-Part Builders Delegate in 1 Line):**
  - `buildSetPresetCommandForParts(score, partIds, presetId, storedCustomTimbres = [])`:
    - Normalizes live `parts` via `TimbreMultiPartPolicy` score order (no duplicates).
    - Custom preset branch: looks up `inScore` then `storedCustomTimbres`; if absent, returns `null`. Emits `SetPartTimbre` for parts where `!inScore || !equalPartTimbre(part.timbre, candidate)`. If `setCmds.length === 0`, returns `null`. If `!inScore`, prepends 1 `SaveCustomTimbre` and calls `collapseCommands([saveCmd, ...setCmds], parts.length === 1 ? "rehydrate-timbre" : "multi-part-timbre")`; else `collapseCommands(setCmds, "multi-part-timbre")`.
    - Built-in branch: validates `isBuiltinPresetId(presetId)`, emits `SetPartTimbre` only where `!equalPartTimbre(part.timbre, candidate)`, collapses via `collapseCommands(cmds, "multi-part-timbre")`.
  - `buildUpdateShapeCommandForParts(score, partIds, patch, storedCustomTimbres = [])`:
    - Computes `merged = TimbrePolicy.mergeCustomPresets(score.customTimbres ?? [], storedCustomTimbres)` once.
    - For each valid part independently, resolves `base = resolveBaseLayer(part, merged)`, builds `nextShape = TimbreShapeDraftVO.fromShape(part.timbre?.shape).withPatch(patch).pruneAgainst(base.baseShape).toDTO()`, appends `SetPartTimbre` iff `!equalPartTimbre(part.timbre, candidate)`.
    - Collapses via `collapseCommands(cmds, "multi-part-timbre-shape")`.
  - `buildResetCommandForParts(score, partIds)`:
    - Emits `{ type: "SetPartTimbre", partId: part.partId, timbre: null }` for each valid part with `part.timbre !== undefined`.
    - Collapses via `collapseCommands(cmds, "multi-part-timbre-reset")`.
  - Existing single-part methods (`buildSetPresetCommand`, `buildUpdateShapeCommand`, `buildResetCommand`) remain public and delegate directly to their `*ForParts` counterpart with `[partId]` for 100% API compatibility.
- **Snapshot Seed & Summary Facades:**
  - `initialSnapshotFields()`: returns `{ timbrePanelOpen: false, timbreTargetPartId: null, timbreTargetPartIds: [], storedCustomTimbres: [], hydratedCustomTimbreIds: [] }`.
  - `targetsForScore(score: ScoreDTO)`: computes `first = score.parts[0]?.partId ?? null`, returns `{ timbreTargetPartId: first, timbreTargetPartIds: first ? [first] : [] }`.
  - `summarizeMultiPartTimbre(score, targetPartIds, storedCustomTimbres = [])`: binds `mergeCustomPresets` + `resolveEffectiveTimbre` into `TimbreMultiPartPolicy.summarizeMultiPartTimbre`.
- **Action Routing (`applyAction` & `handleMutatingTimbreAction`):**
  - `ToggleTimbrePanel`: when opening, resolves `ids = TimbreMultiPartPolicy.resolvePanelOpenTargetPartIds(snap.score, action.partId, snap.selection, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor)` and sets `timbrePanelOpen: true, timbreTargetPartIds: ids, timbreTargetPartId: ids[0] ?? null`.
  - `SelectTimbrePart`: validates existence -> sets `timbreTargetPartId: action.partId, timbreTargetPartIds: [action.partId]`.
  - `ToggleTimbrePart`: calls `TimbreMultiPartPolicy.togglePartId(snap.score, snap.timbreTargetPartIds.length > 0 ? snap.timbreTargetPartIds : (snap.timbreTargetPartId ? [snap.timbreTargetPartId] : []), action.partId)`; on `!res.ok`, emits `[{ type: "AnnouncePolite", message: res.reason }]`; on `res.ok`, updates `timbreTargetPartIds: res.targetPartIds, timbreTargetPartId: res.targetPartIds[0] ?? null`.
  - `SelectTimbreGroup`: calls `ids = TimbreMultiPartPolicy.resolveGroupPartIds(snap.score, action.group)`; if `ids.length === 0`, no-op; else sets `timbreTargetPartIds: ids, timbreTargetPartId: ids[0]!`.
  - `handleMutatingTimbreAction`: resolves `targetPartIds = action.partId ? TimbreMultiPartPolicy.resolveTargetPartIds(score, [action.partId], action.partId, snap.cursor) : TimbreMultiPartPolicy.resolveTargetPartIds(score, snap.timbreTargetPartIds, snap.timbreTargetPartId, snap.cursor)`. Uses `targetPartIds[0]` for `SaveCustomTimbre`, and passes `targetPartIds` into `*ForParts` builders.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

Wave 1 (`editor-timbre-domain`) owns **zero runtime adapter or infrastructure edits**:

- **Storage Adapter Untouched:** `web/src/editor/adapters/timbreStorageAdapter.ts` (`jiwa.customTimbres.v1`) requires no changes because multi-part target selection (`timbreTargetPartIds`) is purely ephemeral UI state that never persists to `localStorage`, `.jiwa.json`, or MusicXML.
- **UI Adapters Frozen in Wave 1:** `timbrePanelView.ts` and `arrangeRightInspectorView.ts` are exclusively owned by Wave 2 (`editor-timbre-ui-and-e2e`). All existing `TimbrePolicy` single-part methods (`resolveTargetPartId`, `resolvePartTimbrePlan`, `mergeCustomPresets`, `buildSetPresetCommand`, `buildUpdateShapeCommand`, `buildResetCommand`) keep their exact signatures so Wave 2 adapters compile cleanly during Wave 1 `typecheck`.
- **Test Harness Isolation:** Only pure unit tests (`web/src/editor/timbre.test.ts` domain blocks and `web/src/editor/domain/__tests__/{directionNotesPolicy,studioHomePolicy,staffArrangePolicy}.test.ts`) are updated in Wave 1. Adapter-layer `TU4-*` tests in `timbre.test.ts` and `arrangeErgonomicsViews.test.ts` remain untouched and green.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Frozen Ports Invariant (`web/src/editor/domain/ports.ts`)

`web/src/editor/domain/ports.ts` is **completely untouched** in Epic 5, preserving strictly `15` `export interface` declarations (each `<= 4` methods, verified by `valueObjects.test.ts`) and all existing type-aliased ports (`TimbreStoragePort`, `RulePackPort`, `AgentBridgePort`, `BarReviewOverlayPort`).

### 4.2 Frozen Wave 1 -> Wave 2 Exported Type & Method Schemas

```ts
// web/src/editor/domain/timbreMultiPartPolicy.ts
export type TimbreSectionGroup = "all" | "upper" | "lower";

export interface MultiPartTimbreSummary {
  readonly targetPartIds: readonly string[];
  readonly primaryPartId: string | null;
  readonly presetMixed: boolean;
  readonly mixedFields: ReadonlySet<TimbreShapeKey>;
  readonly hasMixedValues: boolean;
}

export type EffectiveTimbreResolver = (
  part: PartDTO,
) => { readonly presetId: TimbrePresetID; readonly values: ResolvedShapeValues } | null;

export type TogglePartResult =
  | { readonly ok: true; readonly targetPartIds: readonly string[] }
  | { readonly ok: false; readonly reason: string };
```

```ts
// web/src/editor/domain/actions.ts — additive fields & action variants
// On EditorSnapshot (directly after timbreTargetPartId):
readonly timbreTargetPartIds: readonly string[];

// On EditorAction (directly after SelectTimbrePart):
| { readonly type: "ToggleTimbrePart"; readonly partId: string }
| { readonly type: "SelectTimbreGroup"; readonly group: TimbreSectionGroup }
```

### 4.3 Wave 1 -> Wave 2 Consumer Contract Checklist

| Wave 2 Consumer | Imported Wave 1 Symbol | Guaranteed Behavior |
| :--- | :--- | :--- |
| `TimbrePanelViewModel` | `TimbreMultiPartPolicy.{resolveTargetPartIds, hasDistinctGroup, resolveActiveGroup}` | Score-ordered live targets, proper-subset group visibility, exact active-group highlight |
| `TimbrePanelViewModel` | `TimbrePolicy.summarizeMultiPartTimbre(score, targetPartIds, storedCustomTimbres)` | Accurate `presetMixed`, 6-slider `mixedFields`, and `hasMixedValues` |
| `TimbrePanelView` | `EditorAction` (`ToggleTimbrePart`, `SelectTimbreGroup`, omitted-`partId` mutations) | Chip toggle with last-part guard; group clicks; multi-part flat `BatchCommand` dispatch |
| `ArrangeRightInspectorViewModel` | `TimbreMultiPartPolicy.resolveSelectionPartIds(score, selection)` | Detects `>= 2` selected parts so Sound tab omits `partId` and adopts `Selection2D` |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Enforcement in `editor-timbre-domain` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Single monorepo; zero new npm or Go dependencies; pure TypeScript stdlib only |
| **III–IV. Config & Backing Services** | Zero environment variables, secrets, storage calls, or network I/O in domain modules |
| **VI. Stateless Pure Core** | `TimbreTargetSetVO`, `RoleSectionGroupSpec`, `TimbreMultiPartPolicy`, and `TimbrePolicy` are 100% deterministic pure functions/VOs; `timbreTargetPartIds` is ephemeral UI state |
| **IX. Disposability & Atomicity** | Every multi-part mutation produces a single flat atomic `BatchCommand` (`0`, `1`, or flat `N` commands) so Undo/Redo never leaves partial state |
| **X. Dev/Prod Parity** | Identical pure policy executes in browser WASM editor and headless Node Vitest suites |
| **XI. Structured Feedback** | Guard rejections emit deterministic ARIA-ready `AnnouncePolite` effects; zero `console.log` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core domain construct carries cohesive behavior (zero anemic `0`-method data structs), pulling only precondition-gated patterns from `coding-ontology/v1`:

- **Aggregate Root (`EditorSession`):**
  - Enforces cross-slice invariants across `posture`, `transport`, `selection`, `rehearsal`, and `timbreTargetPartIds`, delegating timbre transitions to `TimbrePolicy` and lifecycle resets to `StudioHomePolicy` / `StaffArrangePolicy` without permitting direct field mutation from adapters. *Pull precondition:* multi-invariant transaction boundary across 9+ domain policies.
- **Rich Value Object (`TimbreTargetSetVO`, plus existing `CustomTimbreNameVO`, `TimbreShapeDraftVO`):**
  - `TimbreTargetSetVO` encapsulates score-order normalization, deduplication, `Selection2D` rectangle projection (`fromSelection`), role-group filtering (`fromGroup`), fallback resolution (`withFallback`), non-empty toggle guarding (`toggle`), sole-selection inspection (`isSoleSelected`), and value equality (`equals`). *Pull precondition:* non-empty, score-ordered, deduplicated part-ID set invariants reused across panel open, chip toggle, section groups, reconciliation, and mixed-state summarization.
- **`Specification<T>` (`RoleSectionGroupSpec`, plus existing `CanMutateTimbreSpec`):**
  - `RoleSectionGroupSpec` extends `BaseSpec<PartDTO>` to encapsulate vocal section membership (`all`, `upper` = `soprano | alto`, `lower` = `tenor | bass`) as a composable, unit-testable domain predicate rather than scattered inline role `if`/`switch` chains. *Pull precondition:* reusable role-subset rule shared by `SelectTimbreGroup`, `hasDistinctGroup`, and `resolveActiveGroup`.
- **Policy / Strategy (`TimbreMultiPartPolicy`, `TimbrePolicy` + `EffectiveTimbreResolver`):**
  - Splits multi-part target/group/mixed-state algebra (`TimbreMultiPartPolicy`) cleanly from preset catalog & flat `BatchCommand` command synthesis (`TimbrePolicy`), using injected `EffectiveTimbreResolver` strategy to keep the module dependency graph strictly acyclic while staying safely beneath the `500`-LOC domain purity ceiling. *Pull precondition:* cohesive multi-action domain policy split required by the 500-LOC ratchet and acyclic module boundary.
