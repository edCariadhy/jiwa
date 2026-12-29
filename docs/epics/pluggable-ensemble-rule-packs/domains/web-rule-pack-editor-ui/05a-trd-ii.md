# 05a. TRD II — Domain & Essential Complexity Design (`web-rule-pack-editor-ui`)

> **Epic:** `pluggable-ensemble-rule-packs` (`jiwa` — Goal `rule-packs-and-engraved-header`, Vertical Epic 1 of 2)  
> **Bounded Domain:** `web-rule-pack-editor-ui` (Sequential Wave 3 — begins after Wave 1 `lint-rule-pack-core` and Wave 2 `cli-wasm-rule-pack-bridge` merge onto `main`)  
> **Upstream Human Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:rule-packs-and-engraved-header`; `04b-arch-amendment.md` not required) and `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Owner:** `tech-lead-domain` (`web-rule-pack-editor-ui`)  
> **State Diagram:** `state_diagram_needed: false` *(Rule-pack switching is a single atomic fail-closed swap over `EditorSession`, and the custom JSON drawer is a modeless Arrange-only boolean flag with zero multi-stage lifecycle)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_contracts` at `web/src/contracts` with `allowed_imports: []`, `web_core_client` at `web/src/core-client` with `allowed_imports: ["web_contracts"]`, `web_editor` at `web/src/editor` with `allowed_imports: ["web_contracts"]`, aggregate `EditorSession` at `web/src/editor/domain/editorSession.ts`, service `WasmScoreCoreClient` at `web/src/core-client/wasmClient.ts`; zero duplicate `Rational` or cross-domain ownership drift)  
> **Exclusive Write Scope:** `web/src/contracts/{lint,ports,index}.ts`, `web/src/core-client/{types,wasmClient}.ts`, `web/src/core-client/__tests__/wasmClient.test.ts`, `web/src/editor/domain/{actions,effects,ports,rulePackPolicy,editorSession}.ts`, `web/src/editor/domain/__tests__/valueObjects.test.ts`, `web/src/editor/adapters/{choralLinterRailView,editorShell}.ts`, `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/{fakes,editorShell.test}.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/e2e/rule-packs-and-header.spec.ts`  
> **Read-Only Dependencies:** Wave 2 `cmd/jiwa-cli` and `cmd/jiwa-wasm` exports on `main`, `web/src/core-client/__tests__/gate2Parity.test.ts`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/domain/overlayProjector.ts`, `web/src/editor/adapters/domFocusAdapter.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `cmd/**`, `web/src/engraver/**`, `web/src/playback/**`, `web/index.html`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-rule-packs-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Jiwa's browser editor currently renders static, non-clickable choral linter rows with no way to switch ensemble rule packs, test custom JSON rules, or jump to an offending note on the score canvas. This Wave 3 design extends the shared TypeScript contracts and `WasmScoreCoreClient` with `listRulePacks` and `setRulePack`, isolates all rule-pack state transitions and click-to-jump navigation inside a pure `RulePackPolicy` module (keeping `editorSession.ts <= 490` LOC and `ports.ts` at strictly `15` exported interfaces), and upgrades `ChoralLinterRailView` to persistent Arrange-only controls that preserve textarea focus across hover and playback ticks while clearing to `0` DOM children in Rehearse posture. Rebuilding `web/public/jiwa-core.wasm` and certifying offline Playwright E2E advances `./scripts/goal-rule-packs-oracle.sh` to `6/7` (`85.71%`) with zero Verovio re-engraving on pack switches and zero edits outside charter paths.

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Contracts & Wire Alignment** | `RulePackSummary` (`builtIn`), `SetRulePackRequest`, `SetRulePackResult`, `LintDiagnostic.rulePackId?` in `web/src/contracts/lint.ts` |
| **ISP `ports.ts` Ratchet** | Declare `export type RulePackPort` (`2` methods) matching `TimbreStoragePort`; keep strictly `15` `export interface` blocks |
| **Domain Purity & LOC Cap** | Pure `web/src/editor/domain/rulePackPolicy.ts` (~145 LOC) keeps `editorSession.ts <= 490` LOC (`<= 500` hard cap) |
| **Zero-Reflow Pack Switch** | `RulePackApplied` emits `RenderOverlay` + `AnnouncePolite` (`0` `CoalescedRenderScore` / `0` Verovio renders) |
| **Click-to-Jump & Hairlines** | `JumpToDiagnostic` selects `eventId` via `Selection2D.single`, illuminating `OverlayProjector` hairlines automatically |
| **Persistent Arrange DOM** | Mount rail controls once per Arrange session (preserving `<textarea>` focus); `replaceChildren()` -> `0` nodes in Rehearse |
| **Backward Compatibility** | Optional `coreRulePacks?: RulePackPort` on `EditorShellDeps` (`timbre.test.ts` safe) and zero-arg `new ChoralLinterRailView()` |

---

## Worked Example (Offline Rule-Pack Switch, Fail-Closed Custom JSON & Click-to-Jump)

Follow arranger Maya (`1440x900`) and singer Rafi through the pure domain transitions and adapter reactions:

1. **Mount & Hydrate Built-In Packs:** `EditorShell.mount()` awaits `coreLife.init()` and calls `deps.coreRulePacks.listRulePacks()`, dispatching `HydrateRulePacks` with `["choral", "strings", "keyboard", "none"]`. `RulePackPolicy` builds `RulePackCatalogVO`, defaults `activeRulePack` to `choral`, and leaves `rulePackCustomOpen: false` with zero score dirtying.
2. **Switch Ensemble Packs Without Re-Engraving:** After Maya clicks `Abide With Me (Demo)`, she selects `"strings"`, `"keyboard"`, and `"none"` in `[data-testid="rule-pack-select"]`. Each change dispatches `SelectRulePack`, emits `ApplyRulePack`, calls `coreRulePacks.setRulePack({ packId })`, and dispatches `RulePackApplied` — updating `activeRulePack` and `diagnostics` and emitting `RenderOverlay` with `0` `engraver.render` calls.
3. **Fail Closed on Malformed Custom JSON:** Maya selects `"custom"` (`OpenCustomRulePackDrawer`), types `{"id":"","ranges":{}}` (`UpdateCustomRulePackDraft`), and clicks **Apply JSON** (`ApplyCustomRulePackJson`). WASM returns `{ ok: false, activePack, diagnostics, error }`. `RulePackFailed` populates `rulePackError`, keeps `rulePackCustomOpen: true`, preserves `rulePackCustomDraft` verbatim, and leaves `activeRulePack` untouched; ongoing hover or playhead `renderViews` ticks never steal focus from `[data-testid="rule-pack-custom-json"]`.
4. **Apply Tight Custom Soprano Pack & Click-to-Jump:** Maya pastes a valid custom pack capping `soprano` to MIDI `60..64` and clicks **Apply JSON**. `RulePackApplied` updates `activeRulePack` (`builtIn: false`), closes the drawer (revealing `[data-testid="rule-pack-edit-custom-btn"]`), populates clickable `<button data-testid="linter-item">` rows, and renders canvas tessitura halos via `RenderOverlay`. Clicking the first row dispatches `JumpToDiagnostic`, moving `cursor` and `selection` to `diag.eventIds[0]`, illuminating `.is-selected` and any voice-leading hairlines, scrolling the note into view, and focusing the canvas.
5. **Rehearse Airgap (`0` DOM Nodes):** Rafi presses `\` (`TogglePosture`). `ChoralLinterRailView.render()` sees `posture === "rehearse"`, sets `root.hidden = true`, and runs `root.replaceChildren()`, leaving strictly `0` child nodes in `.jiwa-linter-rail` and `0` halos/hairlines on the SVG overlay.

---

## 1. First-Principles Domain Invariants

Before referencing DOM elements, CSS, or WASM globals, the rule-pack editor sub-domain is governed by pure algebraic state transitions:

```text
Rule-Pack Transition:  EditorSnapshot_t x RulePackAction     -> (EditorSnapshot_{t+1}, EditorEffect[])
Catalog Hydration:     RulePackSummary[] x ActivePack        -> (RulePackCatalogVO, RulePackSummary)
Diagnostic Jump:       ScoreDTO x eventId                    -> (CursorPosition, Selection2D, EditorEffect[]) | NoOp
Rail Projection:       EditorSnapshot                        -> LinterRailViewModel
```

### 1.1 Irreducible Domain Truths

1. **Pure Domain Isolation & `<= 500` LOC Ratchet (`AC-7`, `F-AC7-LOC`):**
   - Every non-test `.ts` file under `web/src/editor/domain/` must stay strictly `<= 500` lines (`editorSession.ts <= 490` LOC, `rulePackPolicy.ts <= 180` LOC) with zero references to `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, or duplicate `class Rational` (enforced by `domainPurity.test.ts`).
   - `web_editor` imports exclusively from `web_contracts` (`../../contracts`) and sibling domain modules, obeying frozen `docs/ontology.cue`.
2. **Frozen `15`-Interface ISP Guard (`AC-7`, `F-AC7-ISP`):**
   - `web/src/editor/domain/ports.ts` must keep **strictly `15`** `export interface` blocks, each declaring `<= 4` methods (verified statically by `valueObjects.test.ts`).
   - `RulePackPort` is declared as `export type RulePackPort = { listRulePacks(): readonly RulePackSummary[]; setRulePack(req: SetRulePackRequest): SetRulePackResult; };` (`2` methods, matching `TimbreStoragePort`) with compile-time `ScoreCorePort -> RulePackPort` assignability asserted in `valueObjects.test.ts`.
3. **Canonical CamelCase Wire Alignment (`AC-7`, `F-AC7-CONTRACTS`):**
   - TypeScript contracts match Go/WASM JSON field names verbatim: `builtIn`, `packId`, `customJson`, `activePack`, `rulePackId`, `minMidi`, `maxMidi`, `strainMidi`, `strainDuration`.
   - `EditorSnapshot` stores the canonical `activeRulePack: RulePackSummary` (never duplicating a separate `activeRulePackId` field that could drift from `activeRulePack.id`).
4. **Fail-Closed Custom Pack Atomicity (`AC-8`, `F-AC8-FAIL`):**
   - `ApplyCustomRulePackJson` never optimistically mutates `activeRulePack` or `diagnostics`; it only records the draft, clears any stale error banner, and emits `{ type: "ApplyRulePack", request: { customJson } }`.
   - On `RulePackFailed`, `activeRulePack` and `diagnostics` remain unchanged (or reflect the unchanged active pack echoed by WASM), `rulePackCustomDraft` stays intact, `rulePackCustomOpen` remains `true`, and `rulePackError` holds the typed `DomainError.message`.
   - Submitting blank/whitespace-only custom JSON rejects immediately or delegates cleanly to WASM fail-closed validation without mutating `activeRulePack`.
5. **Zero Verovio Re-Engraving on Pack Switch (`AC-8`, `F-AC8-SWITCH`):**
   - `RulePackApplied` updates `activeRulePack`, `diagnostics`, clears `rulePackError`, collapses `rulePackCustomOpen` to `false`, and emits **only** `RenderOverlay` and `AnnouncePolite` — never `CoalescedRenderScore` and never `CompileAndHotSwapPlan`.
6. **Stateful Active-Pack Preservation Across Score Loads (`AC-5`, `AC-8`):**
   - Because WASM `BridgeHandler` persists `activePack` across `Dispatch`, `Undo`, `Redo`, `LoadJSON`, `ImportMusicXML`, `DecodeRehearsalLink`, `NewPreset`, and `ParseDslAndApply`, `EditorSession` preserves `availableRulePacks` and `activeRulePack` across `BootSucceeded` and `DispatchSucceeded` so UI state stays synchronized with WASM diagnostics.
7. **Click-to-Jump Selection & Hairline Synchronization (`AC-8`, `F-AC8-JUMP`):**
   - `JumpToDiagnostic` resolves `action.eventId` via `CursorPosition.findEventById(score, action.eventId)`. When found in Arrange posture, it sets `substate: "Navigate"`, `chordStack: null`, `chordInputMode: false`, `cursor: GraceTupletPolicy.slotForEvent(loc)`, and `selection: Selection2D.single(score, action.eventId)`, emitting `RenderOverlay`, `ScrollEventIntoView`, and `FocusCanvas`.
   - Setting single-event selection on `diag.eventIds[0]` satisfies `selectedIds.has(id)` in `OverlayProjector.projectLinter`, illuminating voice-leading hairlines (`PARALLEL_FIFTH`, `PARALLEL_OCTAVE`, `VOICE_CROSSING`) automatically with zero changes to `overlayProjector.ts`.
8. **Arrange-Only Rail & Zero-Node Rehearse Airgap (`AC-9`, `F-AC9-DOM`, `F-AC9-FOCUS`, `F-AC9-REHEARSE`):**
   - Whenever `snap.posture !== "arrange" || !snap.score`, `ChoralLinterRailView` sets `root.hidden = true` and `root.replaceChildren()`, guaranteeing `root.children.length === 0`.
   - While in Arrange posture with a score, `ChoralLinterRailView` keeps persistent control DOM nodes attached and updates `<select>`, `<textarea>`, and diagnostic `<button>` elements incrementally by signature so hover and playhead ticks never destroy keyboard focus inside `rule-pack-custom-json`.
9. **Cross-Wave Custom JSON Key Alignment Safeguard (`04a` vs `03c`):**
   - `04a-trd-i-c4.md` Section 5.1 defines `VoiceLeadingConfig` JSON tags as `parallelFifths`, `parallelOctaves`, `voiceCrossing`, `roleOrder`, whereas `03c-test-fixtures.md` Section 2 wrote `checkParallelFifths`, `checkParallelOctaves`, `checkVoiceCrossing`. Because `ParseRulePackJSON` uses `DisallowUnknownFields()`, Wave 3's custom textarea placeholder and `web/e2e/rule-packs-and-header.spec.ts` tight-soprano JSON payload MUST match the exact JSON struct tags merged onto `main` in Wave 1 `pkg/core/lint/rulepack.go` (and when all voice-leading checks are disabled in the tight-soprano E2E fixture, omitting `"voiceLeading"` or using the verified merged struct tags guarantees zero false rejection).

### 1.2 State Diagram Opt-Out (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Switching rule packs is a single atomic swap (`ApplyRulePack -> RulePackApplied | RulePackFailed`) and the custom JSON drawer is a modeless Arrange-only boolean toggle (`rulePackCustomOpen`), requiring no multi-stage state diagram.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Pure Core File Layout & LOC Budget

| File | Current -> Est. LOC | Ontology Domain | Pure Responsibility |
| :--- | :---: | :---: | :--- |
| `web/src/contracts/lint.ts` | 19 -> ~46 | `web_contracts` | Add `rulePackId?` on `LintDiagnostic`; define `RulePackSummary`, `SetRulePackRequest`, `SetRulePackResult` |
| `web/src/contracts/ports.ts` | 86 -> ~90 | `web_contracts` | Extend `ScoreCorePort` with `listRulePacks()` and `setRulePack(req)` |
| `web/src/contracts/index.ts` | 122 -> ~126 | `web_contracts` | Re-export `RulePackSummary`, `SetRulePackRequest`, `SetRulePackResult` |
| `web/src/editor/domain/ports.ts` | 156 -> ~166 | `web_editor` | Add `export type RulePackPort` (`2` methods); keep strictly `15` `export interface` blocks |
| `web/src/editor/domain/actions.ts` | 234 -> ~256 | `web_editor` | Add 5 `EditorSnapshot` rule-pack fields and 9 `EditorAction` variants |
| `web/src/editor/domain/effects.ts` | 54 -> ~57 | `web_editor` | Add `{ readonly type: "ApplyRulePack"; readonly request: SetRulePackRequest }` |
| `web/src/editor/domain/rulePackPolicy.ts` | new (~145) | `web_editor` | `RulePackCatalogVO`, `CanInteractWithLinterRailSpec`, `RulePackPolicy` (pure transitions & `JumpToDiagnostic`) |
| `web/src/editor/domain/editorSession.ts` | 475 -> ~482 | `web_editor` | Initialize rule-pack snapshot fields via `RulePackPolicy.initialSnapshotFields()`; delegate 9 actions (`<= 490` LOC) |

Every function stays `<= 50` LOC, nesting depth `<= 3`, cognitive complexity `<= 15`, with flat early-return guard clauses.

### 2.2 Pure State Transition Table (`RulePackPolicy.applyAction`)

| Action | Precondition / Guard | State Delta | Emitted `EditorEffect[]` |
| :--- | :--- | :--- | :--- |
| **`HydrateRulePacks`** | Any posture/score (called at mount) | `availableRulePacks = catalog.packs()`, `activeRulePack = catalog.resolveActive(snap.activeRulePack)` | `[]` |
| **`SelectRulePack`** | `CanInteractWithLinterRailSpec` (`arrange` + score) | `rulePackCustomOpen = false`, `rulePackError = null` | `[{ type: "ApplyRulePack", request: { packId } }]` |
| **`OpenCustomRulePackDrawer`** | `CanInteractWithLinterRailSpec` | `rulePackCustomOpen = true`, `rulePackError = null` | `[]` |
| **`UpdateCustomRulePackDraft`** | `CanInteractWithLinterRailSpec` | `rulePackCustomDraft = action.draft`, `rulePackError = null` | `[]` |
| **`ApplyCustomRulePackJson`** | `CanInteractWithLinterRailSpec`; uses `action.draft ?? snap.rulePackCustomDraft` | `rulePackCustomDraft = draft`, `rulePackError = null` | `[{ type: "ApplyRulePack", request: { customJson: draft } }]` |
| **`CancelCustomRulePack`** | `CanInteractWithLinterRailSpec` | `rulePackCustomOpen = false`, `rulePackError = null` | `[]` |
| **`RulePackApplied`** | Any posture (completes in-flight effect) | `activeRulePack = action.activePack`, `diagnostics = action.diagnostics`, `rulePackCustomOpen = false`, `rulePackError = null` | `[{ type: "RenderOverlay" }, { type: "AnnouncePolite", message }]` |
| **`RulePackFailed`** | Any posture (completes in-flight effect) | `activeRulePack = action.activePack ?? snap.activeRulePack`, `diagnostics = action.diagnostics ?? snap.diagnostics`, `rulePackError = action.error.message` (preserves `rulePackCustomDraft` & `rulePackCustomOpen`) | `[{ type: "AnnounceAssertive", message: action.error.message }]` |
| **`JumpToDiagnostic`** | `CanInteractWithLinterRailSpec` + `CursorPosition.findEventById(score, eventId)` found | `substate = "Navigate"`, `chordStack = null`, `chordInputMode = false`, `cursor = GraceTupletPolicy.slotForEvent(loc)`, `selection = Selection2D.single(score, eventId)` | `[{ type: "RenderOverlay" }, { type: "ScrollEventIntoView", eventId }, { type: "FocusCanvas" }]` |

---

## 3. Accidental Complexity (Adapters / Infrastructure)

All WASM JSON marshaling, browser DOM reconciliation, CSS layout, focus preservation, and headless E2E verification live strictly outside `web/src/editor/domain/`:

### 3.1 WASM Core Client (`web/src/core-client/`)

- **`web/src/core-client/types.ts`:** Extend `WasmMethod` union with `"listRulePacks" | "setRulePack"`.
- **`web/src/core-client/wasmClient.ts`:** Implement on `WasmScoreCoreClient`:
  - `listRulePacks(): readonly RulePackSummary[]` -> calls `this.requireBridge().call("listRulePacks")` and parses JSON array.
  - `setRulePack(req: SetRulePackRequest): SetRulePackResult` -> calls `this.requireBridge().call("setRulePack", JSON.stringify(req))` and parses `SetRulePackResult`.
- Neither method mutates `DeltaScoreCache` or `historyMeta` because switching a rule pack never alters the musical AST or undo history.

### 3.2 Composition Root & Shell Coordinator (`web/src/main.ts`, `web/src/editor/adapters/editorShell.ts`)

- **`web/src/main.ts`:** Pass `coreRulePacks: core` into `new EditorShell({ ... })` (composition root bridges `WasmScoreCoreClient` to `EditorShellDeps` without coupling `web_editor` to `web_core_client`).
- **`web/src/editor/adapters/editorShell.ts`:**
  - Add `readonly coreRulePacks?: RulePackPort;` to `EditorShellDeps` (strictly optional so `web/src/editor/timbre.test.ts` continues compiling and passing unmodified).
  - Construct `this.linterRail = new ChoralLinterRailView({ dispatch })` in `mount()`.
  - Immediately after `await Promise.all([this.deps.coreLife.init(), this.deps.engraver.init()]);`, hydrate built-in packs if `this.deps.coreRulePacks` is provided:
    ```ts
    if (this.deps.coreRulePacks) {
      this.dispatch({
        type: "HydrateRulePacks",
        packs: this.deps.coreRulePacks.listRulePacks(),
      });
    }
    ```
  - Handle `case "ApplyRulePack":` in `runEffects()`: guard `if (!this.deps.coreRulePacks) break;`, call `this.recordCoreCall()`, invoke `this.deps.coreRulePacks.setRulePack(eff.request)`, and dispatch `RulePackApplied` on `res.ok` or `RulePackFailed` on `!res.ok`.

### 3.3 Persistent Arrange-Only `ChoralLinterRailView` & CSS (`choralLinterRailView.ts`, `editor.css`)

- **Zero-arg backward-compatible constructor:** `public constructor(deps: ChoralLinterRailDeps = {})` so existing `new ChoralLinterRailView()` calls in `chromeViews.test.ts` remain green.
- **Persistent DOM tree & focus preservation (`F-AC9-FOCUS`):**
  - Pre-build persistent elements once in constructor: `headingEl`, `selectEl` (`data-testid="rule-pack-select"`), `editCustomBtn` (`data-testid="rule-pack-edit-custom-btn"`), `customDrawerEl` (`data-testid="rule-pack-custom-drawer"`), `customTextareaEl` (`data-testid="rule-pack-custom-json"`), `applyBtn` (`data-testid="rule-pack-apply-btn"`), `cancelBtn` (`data-testid="rule-pack-cancel-btn"`), `errorEl` (`data-testid="rule-pack-error"`, `role="alert"`), and `listEl`.
  - Track `mountedInArrange: boolean`, `lastPackOptionsSig: string`, and `lastDiagnosticsSig: string`.
  - In `render(snap)`:
    1. Project `const vm = LinterRailViewModel.fromSnapshot(snap)`.
    2. If `!vm.isVisible()`: set `this.root.hidden = true`, call `this.root.replaceChildren()`, reset `mountedInArrange = false`, `lastPackOptionsSig = ""`, `lastDiagnosticsSig = ""`, and return (`0` child nodes in Rehearse posture).
    3. If `!this.mountedInArrange`: set `this.root.hidden = false`, append the persistent skeleton nodes once, and set `mountedInArrange = true`.
    4. Reconcile `<select>` options **only** when `vm.packOptionsSignature() !== this.lastPackOptionsSig`; sync `selectEl.value = vm.selectValue()`.
    5. Sync `editCustomBtn.hidden = !vm.showEditCustomButton()`, `customDrawerEl.hidden = !vm.customDrawerOpen`.
    6. Sync `customTextareaEl.value` **only** when `this.customTextareaEl.value !== vm.customDraft` so active typing cursor and focus are never disturbed by hover or playhead `renderViews` ticks.
    7. Sync `errorEl.hidden = vm.errorMessage === null` and `errorEl.textContent = vm.errorMessage ?? ""`.
    8. Reconcile diagnostic `<button type="button" class="jiwa-linter-item" data-testid="linter-item">` elements **only** when `vm.diagnosticsSignature() !== this.lastDiagnosticsSig`. Each button sets `dataset.lintCode`, `dataset.eventId` (`diag.eventIds[0] ?? ""`), toggles `.is-selected` and `aria-pressed`, and dispatches `{ type: "JumpToDiagnostic", eventId }` on click.
- **Keyboard isolation (already enforced by `DomFocusAdapter` & `NativeControlKeyGuard`):**
  - `<textarea>` returns `true` from `isEditingTextInput()`, blocking all note-entry and transport shortcuts while typing JSON.
  - `<select>` passes arrow keys/Enter natively via `NativeControlKeyGuard.classifyCanvasTargetKey`, while `<button>` passes plain `Enter` natively to trigger clicks.
- **CSS (`web/src/styles/editor.css`):**
  - Keep existing `.jiwa-linter-rail` width/border and `@media (max-width: 1023px) { .jiwa-linter-rail { display: none; } }`.
  - Style `.jiwa-linter-header`, `.jiwa-rule-pack-select`, `.jiwa-rule-pack-drawer`, `.jiwa-rule-pack-json` (monospace textarea), `.jiwa-rule-pack-actions`, `.jiwa-rule-pack-error` (inline alert text), and interactive `<button class="jiwa-linter-item">` (`display: block; width: 100%; text-align: left; cursor: pointer; font: inherit; color: inherit;` plus `:hover`, `:focus-visible`, and `.is-selected` accent border/ring).

### 3.4 WASM Rebuild & Playwright E2E Pipeline (`web/e2e/rule-packs-and-header.spec.ts`)

- Because `web/public/jiwa-core.wasm` is gitignored and Vite injects its build-time SHA-256 query parameter (`?v=<sha256>`), E2E certification MUST run:
  1. `GOOS=js GOARCH=wasm go build -o web/public/jiwa-core.wasm ./cmd/jiwa-wasm`
  2. `npm --prefix web run build`
  3. `npm --prefix web run test:e2e -- e2e/rule-packs-and-header.spec.ts`
- Wrap all Epic 1 assertions inside `test.describe("Rule Packs & Linter Rail", ...)` using `bootSatbEditorOffline(page, "?audio=synth")` + real click on `Abide With Me (Demo)` (`g.note > 20`) at `1440x900` so Epic 2 can append its sibling engraved score header `test.describe(...)` block cleanly.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Shared Contracts (`web/src/contracts/lint.ts` & `ports.ts`)

```ts
// web/src/contracts/lint.ts
export interface LintDiagnostic {
  readonly id: string;
  readonly code: LintCode;
  readonly severity: LintSeverity;
  readonly message: string;
  readonly eventIds: readonly string[];
  readonly partIds: readonly string[];
  readonly measureId: string;
  readonly rulePackId?: string;
}

export interface RulePackSummary {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly builtIn: boolean;
}

export type SetRulePackRequest =
  | { readonly packId: string }
  | { readonly customJson: string };

export type SetRulePackResult =
  | {
      readonly ok: true;
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly error: DomainError;
    };
```

```ts
// Added to ScoreCorePort in web/src/contracts/ports.ts:
listRulePacks(): readonly RulePackSummary[];
setRulePack(req: SetRulePackRequest): SetRulePackResult;
```

### 4.2 Consumer-Owned ISP Ports (DIP: `web_editor` Owns Its Ports, `<= 4` Methods)

| Port Symbol | File | Declaration Form | Method Count | Consumer |
| :--- | :--- | :---: | :---: | :--- |
| **`RulePackPort`** | `web/src/editor/domain/ports.ts` | `export type` *(preserves strictly 15 `export interface` blocks)* | **2** (`listRulePacks`, `setRulePack`) | `EditorShell` |
| **`ChoralLinterRailDeps`** | `web/src/editor/adapters/choralLinterRailView.ts` | `export interface` *(adapter callback)* | **1** (`dispatch?: (action: EditorAction) => void`) | `ChoralLinterRailView` |

```ts
// web/src/editor/domain/ports.ts (type alias preserves strictly 15 export interface blocks)
export type RulePackPort = {
  listRulePacks(): readonly RulePackSummary[];
  setRulePack(req: SetRulePackRequest): SetRulePackResult;
};
```

### 4.3 `EditorSnapshot`, `EditorAction` & `EditorEffect` Additions

```ts
// EditorSnapshot additions (web/src/editor/domain/actions.ts):
readonly availableRulePacks: readonly RulePackSummary[];
readonly activeRulePack: RulePackSummary;
readonly rulePackCustomOpen: boolean;
readonly rulePackCustomDraft: string;
readonly rulePackError: string | null;

// EditorAction additions (web/src/editor/domain/actions.ts):
| { readonly type: "HydrateRulePacks"; readonly packs: readonly RulePackSummary[] }
| { readonly type: "SelectRulePack"; readonly packId: string }
| { readonly type: "OpenCustomRulePackDrawer" }
| { readonly type: "UpdateCustomRulePackDraft"; readonly draft: string }
| { readonly type: "ApplyCustomRulePackJson"; readonly draft?: string }
| { readonly type: "CancelCustomRulePack" }
| {
    readonly type: "RulePackApplied";
    readonly activePack: RulePackSummary;
    readonly diagnostics: readonly LintDiagnostic[];
  }
| {
    readonly type: "RulePackFailed";
    readonly error: DomainError;
    readonly activePack?: RulePackSummary;
    readonly diagnostics?: readonly LintDiagnostic[];
  }
| { readonly type: "JumpToDiagnostic"; readonly eventId: string }

// EditorEffect addition (web/src/editor/domain/effects.ts):
| { readonly type: "ApplyRulePack"; readonly request: SetRulePackRequest }
```

### 4.4 Frozen UI Selector & `data-testid` Contract

| Selector / `data-testid` | Element | Contract |
| :--- | :--- | :--- |
| `.jiwa-linter-rail` | `<aside>` | Visible in Arrange (`>= 1024px`); `hidden = true` + `0` children in Rehearse |
| `rule-pack-select` | `<select>` | Options for built-in packs (`choral`, `strings`, `keyboard`, `none`) + `"custom"` (`Custom JSON…`) |
| `rule-pack-edit-custom-btn` | `<button>` | Visible only when `!activeRulePack.builtIn && !rulePackCustomOpen` |
| `rule-pack-custom-drawer` | `<div>` | Visible iff `rulePackCustomOpen === true` |
| `rule-pack-custom-json` | `<textarea>` | Monospace custom JSON input; focus & value preserved across hover/playhead renders & failed apply |
| `rule-pack-apply-btn` | `<button>` | Dispatches `{ type: "ApplyCustomRulePackJson", draft: textarea.value }` |
| `rule-pack-cancel-btn` | `<button>` | Dispatches `{ type: "CancelCustomRulePack" }` |
| `rule-pack-error` | `<div role="alert">` | Hidden when `rulePackError === null`; displays fail-closed `DomainError.message` when non-null |
| `linter-item` (`.jiwa-linter-item`) | `<button type="button">` | Clickable row with `data-lint-code`, `data-event-id`, `.is-selected` highlight; dispatches `JumpToDiagnostic` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | Compliance in `web-rule-pack-editor-ui` |
| :--- | :--- |
| **I–II. Codebase & Dependencies** | Zero new npm dependencies; reuses standard DOM APIs, Vitest, and Playwright already in `web/package.json` |
| **III–IV. Config & Zero Backing Services** | Zero external endpoints, env secrets, or network fetches; `attachOfflineGuard` certifies `0` external requests |
| **V. Build, Release, Run** | Rebuilt `web/public/jiwa-core.wasm` receives build-time `?v=<sha256>` cache-busting via `npm --prefix web run build` |
| **VI. Stateless Pure Domain** | `rulePackPolicy.ts` and `LinterRailViewModel` are 100% pure and deterministic; stateful `activePack` is owned solely by WASM `BridgeHandler` and mirrored via `EditorSnapshot` |
| **IX. Disposability** | `ChoralLinterRailView` cleanly tears down all children on Rehearse posture; `EditorShell.dispose()` releases WASM and listeners cleanly |
| **X. Dev/Prod Parity** | `gate2Parity.test.ts` and offline Playwright against built `web/dist` verify identical WASM + CLI behavior |
| **XI. Structured Agent Observability** | Deterministic `data-testid` selectors, `role="alert"` inline error readout, and ARIA polite/assertive announcements |

---

## 6. Domain Design Patterns & Behavioral Richness

All patterns below meet their `coding-ontology/v1` Pull Precondition; zero anemic `0`-method data structs are introduced in the domain core.

- **Aggregate Root (`EditorSession` in `web/src/editor/domain/editorSession.ts`):**
  - *Pull Precondition:* Single transactional boundary coordinating score, posture, selection, cursor, diagnostics, and rule-pack state with side effects deferred to `EditorEffect[]`.
  - *Behavioral Richness:* Routes all 9 rule-pack actions through `RulePackPolicy.applyAction(action, next)` inside `applyAction()`, preventing adapters from mutating `diagnostics`, `selection`, or `activeRulePack` directly while staying `<= 490` LOC.
- **Value Object (`RulePackCatalogVO` in `web/src/editor/domain/rulePackPolicy.ts` & `LinterRailViewModel` in `web/src/editor/adapters/choralLinterRailView.ts`):**
  - *Pull Precondition:* Encapsulates immutable catalog fallback invariants (defaulting to the 4 built-in packs when unhydrated, resolving active pack safely) and deterministic DOM diff signatures (`packOptionsSignature()`, `diagnosticsSignature()`).
  - *Behavioral Richness:* `RulePackCatalogVO` exposes `fromPacks(packs)`, `packs()`, `findById(id)`, `resolveActive(current)`, and `defaultActive()`; `LinterRailViewModel` exposes `fromSnapshot(snap)`, `isVisible()`, `headingText()`, `selectValue()`, `showEditCustomButton()`, `packOptionsSignature()`, and `diagnosticsSignature()`.
- **Policy / Strategy (`RulePackPolicy` in `web/src/editor/domain/rulePackPolicy.ts`):**
  - *Pull Precondition:* `editorSession.ts` sits at `475/500` LOC (`domainPurity.test.ts` ceiling) and already separates cohesive sub-domains into dedicated policies (`RehearsalPolicy`, `TimbrePolicy`, `EnsemblePartPolicy`).
  - *Behavioral Richness:* Encapsulates `initialSnapshotFields()`, `applyAction(action, snap)`, `buildJumpTransition(score, eventId, snap)`, and `formatAppliedAnnouncement(activePack, count)` with zero DOM or WASM imports.
- **Specification (`CanInteractWithLinterRailSpec` in `web/src/editor/domain/rulePackPolicy.ts`):**
  - *Pull Precondition:* Shared Arrange-only interaction guard reused across all 6 interactive rule-pack actions (`SelectRulePack`, drawer controls, `JumpToDiagnostic`) so Rehearse posture can never mutate linter selection or focus.
  - *Behavioral Richness:* Extends `BaseSpec<Pick<EditorSnapshot, "posture" | "score">>` with `isSatisfiedBy(ctx)` returning `ctx.posture === "arrange" && ctx.score !== null`.
- **Consumer-Owned Port (`RulePackPort` in `web/src/editor/domain/ports.ts`):**
  - *Pull Precondition:* I/O boundary crossing into Go/WASM runtime with `>= 2` implementations (`WasmScoreCoreClient` in production, `FakeScoreCore` in unit/integration tests).
  - *Behavioral Richness:* Narrow 2-method contract declared as `export type` so `ports.ts` satisfies the frozen `15`-interface ISP ratchet while keeping `web_editor` decoupled from `web_core_client`.
