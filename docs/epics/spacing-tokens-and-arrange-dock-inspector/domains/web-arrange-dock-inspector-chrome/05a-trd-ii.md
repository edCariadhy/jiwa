# 05a. TRD II — Domain & Essential Complexity Design (`web-arrange-dock-inspector-chrome`)

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Domain:** `web-arrange-dock-inspector-chrome` (Wave 2 — executes after Wave 1 `web-tokens-and-arrange-domain` merges onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`), `02b-epic-prd.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`; `04b-arch-amendment.md` not required)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a -> 02b -> 01 -> false`: Left Dock tab/collapse state, Notation palette projection, Right Inspector tab binding to `snap.timbrePanelOpen`, and grouped chrome rendering are synchronous projections of `EditorSnapshot` with zero multi-stage async lifecycle or rollback state machines)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only)  
> **Owner:** `tech-lead-domain` (`web-arrange-dock-inspector-chrome`)  
> **Downstream Consumers:** `swe-agent` (`web-arrange-dock-inspector-chrome`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-6`, `AC-7`, `AC-8`, `AC-9`, `AC-10`, `AC-11`, `AC-12` (`M-6.1`–`M-10.5`, `M-12.1`–`M-12.2`)

---

## In Three Sentences

Wave 1 establishes the 4px spacing/layout token system, 4-zone flex classes, typed `AddPart.insertAfterPartId`/`FocusPart`/`ToggleTimbrePanel.partId` actions, and pure `StaffArrangePolicy`, yet the browser Arrange studio still lacks a collapsible Left Dock for Parts/Divisi and Notation palettes, still lets the floating Timbre drawer collide with the Choral Linter rail, and still presents flat ungrouped File, Command Palette, and Shortcut lists. Wave 2 implements `ArrangeLeftDockView`, sibling `ArrangeNotationPaletteView`, and unified dual-posture `ArrangeRightInspectorView`, while grouping `ChromeHeaderView`, `CommandPaletteView`, and `ShortcutModalView` and mounting the 4-zone layout inside `EditorShell`. Every change stays strictly within Wave 2's `web/src/editor/adapters/**` and unit-test write scope—preserving Rehearse's `0`-node airgap, `ac12`/`ac27` compatibility, exact `6` header groups, untouched `.jiwa-token-bar`, untouched `ports.ts` (`15` interfaces), and advancing `./scripts/goal-arrange-ergonomics-oracle.sh` to `4/8` (`50.0%`).

## At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/editor/adapters/{arrangeLeftDockView,arrangeNotationPaletteView,arrangeRightInspectorView,chromeHeaderView,commandPaletteView,shortcutModalView,editorShell}.ts`, `web/src/editor/adapters/__tests__/{arrangeErgonomicsViews,chromeViews}.test.ts`, `web/src/editor/__tests__/editorShell.test.ts` *(preserve standalone `choralLinterRailView.ts` and `timbrePanelView.ts`)* |
| **Must Never Touch** | `web/src/editor/domain/**` (`ports.ts` frozen at `15` interfaces; `editorSession.ts <= 485` LOC), `web/src/styles/**` (Wave 1), `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `onCanvasTokenView.ts`, `agentBridgeModalView.ts` (Epic 3), `web/e2e/**` (Epic 4), `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/**`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum` |
| **Left Studio Dock** | Collapsible `248px <-> 36px` Arrange-only rail (`0` DOM children in Rehearse/Hero); `dock-tab-parts` with `structuralSignature` focus preservation, vocal-only `Split Divisi`, 3-group `+ Add Staff`, guarded `Remove`; `dock-tab-notation` with `4` `<details open>` accordions + `<kbd>` badges |
| **Right Tabbed Inspector** | Unified Arrange-only `280px` rail (`inspector-tab-rules` / `inspector-tab-sound`) bound strictly to `snap.timbrePanelOpen`; in-flow docked `TimbrePanelView` in Arrange; host-change-only reparenting back to `.jiwa-app` in Rehearse/Hero (`ac12` + `ac27` preserved) |
| **Grouped Chrome Lock** | `.jiwa-header` stays `<= 40px` with exact `6` `.jiwa-header-control` groups; File Menu (`4` non-button labels, exact button order), `Cmd+K` (`6` categories hiding empty headings), `?` modal (`4` sections, exact `25` rows), `.jiwa-token-bar` untouched (`6` buttons, `3` selects) |
| **Certification Bar** | `go test -race`, `bizwf ontology check --json` (`0` diagnostics), `typecheck`, consecutive `vitest`, `vite build`, `./scripts/goal-arrange-ergonomics-oracle.sh` (`4/8 = 50.0%`: Checks 1, 2, 4, 5 green), zero protected/Wave-1 path diffs |

---

## 1. First-Principles Domain Invariants

Before naming DOM nodes or CSS classes, Wave 2 is governed by four pure projection and dispatch mappings over Wave 1's `EditorSnapshot` and `StaffArrangePolicy`:

```text
ProjectLeftDock:         (EditorSnapshot)                         -> ArrangeLeftDockViewModel
ProjectNotationPalette:  (EditorSnapshot)                         -> NotationPaletteViewModel
ProjectRightInspector:   (EditorSnapshot)                         -> ArrangeRightInspectorViewModel
FilterCommandPalette:    (query, arrangeAvailable, PaletteItems)  -> readonly CommandPaletteGroup[]
ViewEventTransition:     (ViewState_t, UserGesture)               -> (ViewState_{t+1}, EditorAction | null)
```

### 1.1 Irreducible Domain Invariants (`AD-1` – `AD-8`)

1. **`AD-1` — Zero Direct AST Mutation & Pure Domain Delegation (`AGENTS.md` §1.2):**
   - Wave 2 adapters never mutate `ScoreDTO`, never touch `web/src/editor/domain/**`, and never duplicate Wave 1's vocal eligibility, ordinal collision avoidance, or staff catalog tables.
   - All score/editor mutations dispatch strictly as typed `EditorAction` values (`FocusPart`, `SetStaffClef`, `SetPartInstrument`, `SetPartTransposition`, `AddPart` via `StaffArrangePolicy`, `RemovePart`, `ToggleTimbrePanel`, `CloseTimbrePanel`, and Notation palette actions) through `EditorSession`.
2. **`AD-2` — Strict Rehearse & Hero `0`-Node Airgap with `ac12`/`ac27` Preservation (`AC-9`, `M-9.1`–`M-9.3`):**
   - When `snap.posture !== "arrange" || snap.score === null`:
     - `[data-testid="arrange-left-dock"]` sets `root.hidden = true` and `root.replaceChildren()` (`children.length === 0`, `M-9.1`).
     - `[data-testid="arrange-right-inspector"]` sets `root.hidden = true` and hides its tab bar.
     - `.jiwa-linter-rail` remains **attached** inside the hidden inspector's `rulesSlot`, where `linterRail.render(snap)` sets `hidden = true` and `replaceChildren()` (`children.length === 0`, preserving `rule-packs-and-header.spec.ts:63-65`, `M-9.2`).
     - `timbrePanel.root` removes `.jiwa-timbre-panel--docked` and reparents back to `.jiwa-app` (`floatingHost`): hidden (`0` visible nodes) when `timbrePanelOpen === false`, and floating/interactive when `timbrePanelOpen === true` (`ac27`, `M-9.3`).
3. **`AD-3` — Structural Signature Reconciliation & Focus Preservation (`AC-6`, `M-6.4`):**
   - `ArrangeLeftDockView`'s `Parts & Staves` list rebuilds row DOM **only** when `ArrangeLeftDockViewModel.structuralSignature()` changes (parts list length, IDs, names, shortNames, roles, staff IDs/clefs, transpositions, or read-only lock).
   - Across `PlayheadTick`, `PointerHoverEvent`, or cursor moves within the same structure, zero `replaceChildren()` calls occur on `partsList`; active-part highlight (`.is-active`, `aria-current="true"`), select values, and disabled flags patch in place so focused `<select>` controls keep identity (`elBefore === elAfter`) and `document.activeElement` (`M-6.4`).
4. **`AD-4` — Collision-Free Testids, Vocal-Only Split Divisi & Sole-Part Removal Guard (`AC-6`, `M-6.1`–`M-6.3`):**
   - Left Dock row controls use `part-row`, `part-select-btn`, `part-row-clef` (`data-staff-id`), `part-row-instrument`, `part-row-transposition`, `part-split-divisi-btn`, and `part-remove-btn`, never colliding with `.jiwa-token-bar`'s unique `part-instrument-select` and `part-transposition-select` (`M-6.1`).
   - `part-split-divisi-btn` renders **strictly** when `StaffArrangePolicy.isVocalDivisiEligible(part.role)` is `true` (`soprano | alto | tenor | bass` only; never `melody`, `piano`, or instrumental roles — `M-6.2`).
   - `part-remove-btn.disabled` is `true` whenever `!StaffArrangePolicy.canRemovePart(score)` (`parts.length <= 1`, `M-6.3`) or `readOnly`.
   - Every staff in multi-staff parts (`Piano`, `Organ`) renders its own `part-row-clef[data-staff-id="<staffId>"]` control.
5. **`AD-5` — Notation Palette Shortcut Parity, Reactive `aria-pressed` & Focus-Safe Dispatch (`AC-7`, `M-7.1`–`M-7.3`):**
   - `ArrangeNotationPaletteView` renders `4` collapsible `<details open>` groups (*Notes & Rhythm*, *Voices & Chords*, *Expression & Lyrics*, *Bars & Repeats*) with inline `<kbd>` badges matching `keyIntentPolicy.ts` (`M-7.2`).
   - Toggleable controls (`1/32`..`1/1`, `Beat`, `Dotted`, `V1`..`V4`, `Chord Mode`, `Chord-Stack`, `Pedal Lock`, articulations, fermata, ornaments, repeats, double/final barlines) update `aria-pressed` reactively from `NotationPaletteViewModel.isPressed(id)` (`M-7.3`).
   - Clicking any Notation tool dispatches its exact `EditorAction` and calls `focusCanvas()` **except** `Lyrics` (`stripMode: "lyric"`) and `Mini-DSL` (`stripMode: "note"`), which preserve focus transfer into `MiniDslStrip` (`M-7.1`).
6. **`AD-6` — Single Source of Truth for Right Inspector Tabs & Zero Reparenting Thrash (`AC-8`, `M-8.1`–`M-8.3`):**
   - `snap.timbrePanelOpen` is the sole truth for the active Right Inspector tab (`false -> inspector-tab-rules`, `true -> inspector-tab-sound`).
   - Clicking `inspector-tab-sound` dispatches `{ type: "ToggleTimbrePanel", open: true, partId: activePartId }` (`M-8.2`); clicking `inspector-tab-rules` dispatches `{ type: "CloseTimbrePanel" }` and calls `focusCanvas()`.
   - In Arrange, `timbrePanel.root` lives inside `soundSlot` with `.jiwa-timbre-panel--docked` (never floating over the sheet or lint rail — `M-8.1`). Reparenting occurs **only** when `timbrePanel.root.parentElement !== targetHost` (zero redundant `appendChild` calls on ticks or unchanged posture — `M-8.3`).
   - Standalone `ChoralLinterRailView` and `TimbrePanelView` constructors and `render(snap)` behavior remain 100% compatible with existing unit suites (`chromeViews.test.ts`, `timbre.test.ts`).
7. **`AD-7` — Grouped Chrome Without Header, Token-Bar, or Menu-Order Regressions (`AC-10`, `M-10.1`–`M-10.5`):**
   - `.jiwa-header` remains `<= 40px` tall with **exact `6`** `.jiwa-header-control` groups (`M-10.1`; dock collapse toggle lives inside `arrange-left-dock`, never in `.jiwa-header`).
   - `jiwa ▾` File Menu uses non-`<button>` `<div class="jiwa-dropdown-section-label" role="presentation">` labels for *New Score*, *Open & Import*, *Export*, and *View & History* (`M-10.2`), preserving every button label, `data-testid`, and exact `<button>` ordering (`SSAATTBB` after `SATB`; `String Quartet` and `Clarinet + Piano` after `Single Melody`).
   - `Cmd+K` Command Palette tags all `73` existing items under `6` categories and renders `<div class="jiwa-palette-group-heading">` strictly for categories with `>= 1` visible match (`M-10.3`), preserving verbatim labels, substring filtering, and `Enter` activating the first visible `<button>`.
   - `?` Shortcuts modal groups all `25` existing rows verbatim under `4` task headings (`M-10.4`).
   - `OnCanvasTokenView` (`.jiwa-token-bar`) remains strictly untouched at `6` `button.jiwa-token-chip` controls (index `3` = meter) and `3` `select.jiwa-token-chip` controls (`M-10.5`).
8. **`AD-8` — Ontology Purity, Oracle Advancement & Protected-Path Discipline (`AC-11`, `AC-12`, `M-12.1`–`M-12.2`):**
   - All `8` required `data-testid` strings (`arrange-left-dock`, `dock-tab-parts`, `dock-tab-notation`, `part-split-divisi-btn`, `add-part-picker`, `arrange-right-inspector`, `inspector-tab-rules`, `inspector-tab-sound`) exist in non-test adapter `.ts` files under `web/src/editor/adapters/`.
   - `web_editor` imports strictly from `web_contracts` (`bizwf ontology check --json` reports `0` diagnostics); every new adapter file stays `<= 400` LOC (`<= 500` cap), functions `<= 50` LOC, nesting `<= 3`, and `./scripts/goal-arrange-ergonomics-oracle.sh` reports `4/8` (`BIZWF_ORACLE_METRIC=50.0`) with zero diffs on Wave 1 or protected paths.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. Every domain mutation (`AddPart`, `RemovePart`, `FocusPart`, `SetStaffClef`, `SetPartInstrument`, `SetPartTransposition`, `ToggleTimbrePanel`, `CloseTimbrePanel`, `SetPosture`) is a synchronous `EditorSession` transition with no multi-stage async pipeline or rollback choreography.

---

## 2. Essential Complexity (Pure Domain Core)

Wave 2 never edits `web/src/editor/domain/**` or `web/src/contracts/**`. It consumes Wave 1's pure domain exports through their public APIs and encapsulates Wave 2's presentation projection, active-state evaluation, and category filtering inside four zero-DOM Value Objects co-located with their adapter modules:

```text
Read-Only Wave 1 Pure Domain Core (web/src/contracts/ & web/src/editor/domain/):
  domain/actions.ts            # EditorAction (AddPart.insertAfterPartId/timbre, FocusPart, ToggleTimbrePanel.partId), EditorSnapshot
  domain/staffArrangePolicy.ts # StaffArrangePolicy, STAFF_ADD_CATALOG, StaffCatalogGroup, StaffCatalogTemplate
  domain/ensemblePartPolicy.ts # EnsemblePartPolicy, TranspositionSelectModel, CANONICAL_PART_ROLES, PART_ROLE_LABELS, TRANSPOSITION_PRESETS
  domain/cursor.ts             # CursorPosition (findEventById, resolveEventAt)
  domain/ports.ts              # 15 frozen interfaces (0 edits)
  domain/editorSession.ts      # Aggregate Root (<= 485 LOC, 0 edits in Wave 2)

Wave 2 Adapter-Scoped Pure Presentation Models (web/src/editor/adapters/):
  arrangeLeftDockView.ts         # ArrangeLeftDockViewModel (immutable Value Object)
  arrangeNotationPaletteView.ts  # NotationPaletteViewModel (immutable Value Object + declarative tool registry)
  arrangeRightInspectorView.ts   # ArrangeRightInspectorViewModel (immutable Value Object)
  commandPaletteView.ts          # CommandPaletteFilterModel (immutable grouped-filter Value Object)
```

### 2.1 `ArrangeLeftDockViewModel` (`web/src/editor/adapters/arrangeLeftDockView.ts`)

Pure, zero-DOM Value Object projecting `EditorSnapshot` into deterministic `Parts & Staves` state:

- **Immutable Fields:** `visible: boolean`, `score: ScoreDTO | null`, `parts: readonly PartDTO[]`, `activePartId: string | null`, `canRemovePart: boolean`, `readOnly: boolean`.
- **Behavioral Methods:**
  - `static fromSnapshot(snap: EditorSnapshot): ArrangeLeftDockViewModel` — computes `visible = snap.posture === "arrange" && snap.score !== null`, resolves `activePartId` via `EnsemblePartPolicy.resolveActivePart(snap.score, snap.cursor, snap.selection)?.partId ?? null`, and computes `canRemovePart = StaffArrangePolicy.canRemovePart(snap.score) && !snap.rehearsal.readOnlyHashLock`.
  - `structuralSignature(): string` — returns deterministic fingerprint encoding `parts.length`, `readOnly`, and each part's `partId`, `name`, `shortName`, `role`, `staves` (`staffId:clef`), and `transpose` (`d:c:o`), gating DOM row rebuilds (`M-6.4`).
  - `isActivePart(partId: string): boolean` — returns `this.activePartId === partId`.
  - `isVocalDivisiEligible(part: PartDTO): boolean` — delegates directly to `StaffArrangePolicy.isVocalDivisiEligible(part.role)` (`M-6.2`).
  - `transpositionModelFor(part: PartDTO): TranspositionSelectModel` — delegates directly to `TranspositionSelectModel.fromPart(part)`.

### 2.2 `NotationPaletteViewModel` (`web/src/editor/adapters/arrangeNotationPaletteView.ts`)

Pure, zero-DOM Value Object resolving reactive `aria-pressed` and disabled states across all `4` Notation accordion groups:

- **Immutable Fields:**
  - `durationSlot: DurationSlot`, `dotted: boolean`, `activeVoiceSlot: VoiceSlot`, `activeMeasureVoiceCount: number`, `chordInputMode: boolean`, `chordStackActive: boolean`, `pedalLock: boolean`, `readOnly: boolean`
  - Active event properties (resolved via `selection?.primaryEventId` -> `CursorPosition.findEventById`, else `cursor.resolveEventAt(score)`): `activeArticulations: ReadonlySet<ArticulationKind>`, `hasFermata: boolean`, `activeOrnaments: ReadonlySet<OrnamentKind>`, `isGraceNote: boolean`, `hasTuplet: boolean`
  - Active measure metadata (resolved from `score.measureMap`): `hasRepeatStart: boolean`, `hasRepeatEnd: boolean`, `hasVolta: boolean`, `barlineRight: BarlineStyle | ""`
- **Behavioral Methods:**
  - `static fromSnapshot(snap: EditorSnapshot): NotationPaletteViewModel`
  - `isPressed(toolId: string): boolean` — single deterministic lookup for every toggleable button (`dur-1`..`dur-7`, `dotted`, `voice-0`..`voice-3`, `chord-mode`, `chord-stack`, `pedal-lock`, `art-staccato`, `art-accent`, `art-marcato`, `art-tenuto`, `fermata`, `orn-trill`, `orn-turn`, `orn-mordent`, `repeat-start`, `repeat-end`, `barline-double`, `barline-final`) (`M-7.3`).
  - `isDisabled(toolId: string): boolean` — disables mutating controls when `readOnly === true` and disables `remove-voice` when `activeVoiceSlot === 0 || activeMeasureVoiceCount <= 1`.

### 2.3 `ArrangeRightInspectorViewModel` (`web/src/editor/adapters/arrangeRightInspectorView.ts`)

Pure, zero-DOM Value Object projecting `EditorSnapshot` into unified tab and dual-posture hosting decisions:

- **Immutable Fields:** `visible: boolean` (`snap.posture === "arrange" && snap.score !== null`), `activeTab: "rules" | "sound"` (`snap.timbrePanelOpen ? "sound" : "rules"`), `activePartId: string | null`, `diagnosticCount: number`.
- **Behavioral Methods:**
  - `static fromSnapshot(snap: EditorSnapshot): ArrangeRightInspectorViewModel`
  - `rulesTabLabel(): string` — returns `this.diagnosticCount > 0 ? "Rules & Lint (${this.diagnosticCount})" : "Rules & Lint"`.
  - `shouldDockTimbre(): boolean` — returns `this.visible` (`true` in Arrange with score; `false` in Rehearse/Hero so `TimbrePanelView` reparents to `.jiwa-app`).
  - `buildSoundTabAction(): EditorAction` — returns `{ type: "ToggleTimbrePanel", open: true, ...(this.activePartId ? { partId: this.activePartId } : {}) }` (`M-8.2`).
  - `buildRulesTabAction(): EditorAction` — returns `{ type: "CloseTimbrePanel" }`.

### 2.4 `CommandPaletteFilterModel` (`web/src/editor/adapters/commandPaletteView.ts`)

Pure, zero-DOM Value Object grouping and filtering the `73` `CommandPaletteView` items under `6` task categories:

- **Categories (frozen order):** `Score & File`, `Parts & Instruments`, `Voices & Chords`, `Expression & Rhythm`, `Bars & Repeats`, `Sound & AI`.
- **Behavioral Methods:**
  - `static filter(items: readonly PaletteItem[], query: string, arrangeAvailable: boolean): CommandPaletteFilterModel`
  - `nonEmptyGroups(): readonly PaletteCategoryBucket[]` — returns strictly categories with `items.length >= 1` (`M-10.3`).
  - `totalVisibleCount(): number` — returns total filtered button count across non-empty groups.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 `ArrangeNotationPaletteView` (`web/src/editor/adapters/arrangeNotationPaletteView.ts`, target `<= 320` LOC)

- **Declarative Tool Registry (`NOTATION_ACCORDION_GROUPS`):** Defines the `4` collapsible `<details open>` sections, each item carrying `{ id, label, shortcut?, action, toggleable?, preserveFocus? }`:
  1. **Notes & Rhythm:** `1/1` (`6`), `1/2` (`5`), `1/4` (`4`), `1/8` (`3`), `1/16` (`2`), `1/32` (`1`), `Beat` (`7`), `Dotted` (`.`), `Rest` (`R`), `Triplet 3:2` (`Y`), `Remove Tuplet` (`Shift+Y`), `Acciaccatura` (`/`), `Appoggiatura` (`P`), `Grace Slash` (`Shift+N`).
  2. **Voices & Chords:** `V1`..`V4` (`SwitchVoiceSlot` `0..3`), `Cycle` (`V`), `Add Voice` (`Shift+V`), `Remove Voice`, `Chord Mode` (`Q`), `+3rd` (`Shift+3`), `+5th` (`Shift+5`), `+8ve` (`Shift+8`), `Chord-Stack` (`X`), `Invert Up` (`I`), `Invert Down` (`Shift+I`), `Close Spread` (`[`), `Open Drop-2` (`]`), `Pedal Lock` (`Shift+P`).
  3. **Expression & Lyrics:** `Staccato` (`Shift+S`), `Accent` (`U`), `Marcato` (`Shift+U`), `Tenuto` (`Shift+T`), `Fermata` (`H`), `Trill` (`Shift+R`), `Turn` (`O`), `Mordent` (`Shift+O`), `Tie` (`T`), `Slur` (`S`), Dynamics `pp`/`p`/`mp`/`mf`/`f`/`ff` (`AddDynamic`), `Cresc.` (`<`), `Dim.` (`>`), `Lyrics` (`L`, `preserveFocus: true`), `Mini-DSL` (`` ` ``, `preserveFocus: true`).
  4. **Bars & Repeats:** `Append Bar` (`Cmd+B`), `Delete Bar` (`Cmd+⌫`), `Repeat |:` (`{`), `Repeat :|` (`}`), `Cycle Volta` (`;`), `Clear Volta` (`Shift+L`), `Cycle Barline` (`'`), `Double ||` (`SetBarline`), `Final |]` (`SetBarline`).
- **DOM & Focus Discipline:**
  - Creates the `4` `<details class="jiwa-notation-group" open>` elements and their buttons once; stores `buttonsById: Map<string, { btn: HTMLButtonElement; toggleable: boolean }>`.
  - Every shortcut-bearing button renders `<span>${label}</span>` + `<kbd>${shortcut}</kbd>` using `textContent` (zero `innerHTML`, `M-7.2`).
  - Click handler dispatches `item.action`, then calls `this.cb.focusCanvas()` **only when `!item.preserveFocus`** (`M-7.1`).
  - `render(snap)` projects `NotationPaletteViewModel.fromSnapshot(snap)` and patches `aria-pressed`, `.is-active`, and `.disabled` in place with zero DOM rebuilds (`M-7.3`).

### 3.2 `ArrangeLeftDockView` (`web/src/editor/adapters/arrangeLeftDockView.ts`, target `<= 380` LOC)

- **Root & Mounting:** `<aside class="jiwa-left-dock" data-testid="arrange-left-dock" aria-label="Arrange Studio Dock" hidden>` mounted as the **first child** of `.jiwa-main`.
- **View-Local UI State (Zero `EditorSnapshot` Churn):** `collapsed = false`, `activeTab: "parts" | "notation" = "parts"`, `addPickerOpen = false`, `mountedInArrange = false`, `lastStructSig = ""`, `currentScore: ScoreDTO | null = null`.
- **Rehearse / Hero Airgap (`M-9.1`):**
  - When `!vm.visible`: set `this.root.hidden = true`, `this.root.replaceChildren()`, `this.mountedInArrange = false`, `this.lastStructSig = ""`, `this.addPickerOpen = false`, `this.rowRefs.clear()`.
- **Header & Collapse Rail:**
  - Collapse button `[data-testid="arrange-left-dock-toggle"]` with `aria-expanded` (`"true"` / `"false"`), toggling `.is-collapsed` on `this.root`, hiding the dock body when collapsed, and calling `this.cb.focusCanvas()`.
  - Tablist (`role="tablist"`) with:
    - `[data-testid="dock-tab-parts"]` (`role="tab"`, `aria-selected`, text `"Parts & Staves"`)
    - `[data-testid="dock-tab-notation"]` (`role="tab"`, `aria-selected`, text `"Notation"`)
- **Tab 1 — `Parts & Staves` Panel:**
  - `partsList` reconciled strictly by `vm.structuralSignature()`:
    - On signature change, rebuild each `[data-testid="part-row"][data-part-id="<id>"]` using a focused helper (`buildPartRow`, `<= 50` LOC) containing:
      - Header button `[data-testid="part-select-btn"]` -> `{ type: "FocusPart", partId }` + `focusCanvas()`
      - Vocal-only `[data-testid="part-split-divisi-btn"]` (rendered strictly when `vm.isVocalDivisiEligible(part)` — `M-6.2`) -> calls `StaffArrangePolicy.buildSplitDivisiAction(score, part.partId)`, dispatches it, and calls `focusCanvas()`
      - `[data-testid="part-remove-btn"]` (`disabled` when `!vm.canRemovePart` — `M-6.3`) -> `{ type: "RemovePart", partId }` + `focusCanvas()`
      - Inline clef `<select>` per staff (`[data-testid="part-row-clef"][data-staff-id="<staffId>"]`, 5 clefs: `treble`, `treble-8vb`, `alto`, `tenor`, `bass`) -> `{ type: "SetStaffClef", staffId, clef }` + `focusCanvas()`
      - Inline instrument `<select>` (`[data-testid="part-row-instrument"]`, all `12` `CANONICAL_PART_ROLES`) -> `{ type: "SetPartInstrument", partId, role }` + `focusCanvas()`
      - Inline transposition `<select>` (`[data-testid="part-row-transposition"]`, `6` `TRANSPOSITION_PRESETS` + dynamic custom option from `TranspositionSelectModel.fromPart(part)`) -> `TranspositionSelectModel.parseOptionValue(val)` -> `{ type: "SetPartTransposition", partId, transpose }` + `focusCanvas()`
    - On unchanged signature (playhead ticks, hovers, active-part focus moves), patch only `.is-active`, `aria-current="true"`, and `removeBtn.disabled` in place (`M-6.4`).
  - Grouped `+ Add Staff` Footer:
    - Toggle button (`+ Add Staff`, `aria-expanded`) revealing `[data-testid="add-part-picker"]` (built once from Wave 1's `STAFF_ADD_CATALOG`: *Choir*, *Keyboard*, *Strings & Winds*).
    - Clicking any catalog item calls `StaffArrangePolicy.buildCatalogAddPartAction(this.currentScore, item.id)`, dispatches the resulting `AddPart`, closes `add-part-picker`, and calls `this.cb.focusCanvas()`.
- **Tab 2 — `Notation` Panel:**
  - Mounts `this.notationPalette.root` inside `this.notationPanel`; calls `this.notationPalette.render(snap)` on every Arrange render so reactive `aria-pressed` states stay current whether the tab is open or switched to immediately.

### 3.3 `ArrangeRightInspectorView` (`web/src/editor/adapters/arrangeRightInspectorView.ts`, target `<= 220` LOC)

- **Root & Mounting:** `<aside class="jiwa-right-inspector" data-testid="arrange-right-inspector" aria-label="Arrange Inspector" hidden>` mounted as the **third child** of `.jiwa-main` (after `.jiwa-workspace`).
- **Child Composition (Zero Breaking Changes to Standalone Views):**
  - Accepts `{ dispatch, focusCanvas, linterRail, timbrePanel, floatingHost }`.
  - Mounts `this.tabBar` (`role="tablist"`):
    - `[data-testid="inspector-tab-rules"]` (`role="tab"`, text synced via `vm.rulesTabLabel()`) -> dispatches `vm.buildRulesTabAction()` (`CloseTimbrePanel`) + `focusCanvas()`.
    - `[data-testid="inspector-tab-sound"]` (`role="tab"`, text `"Sound & Timbre"`) -> dispatches `vm.buildSoundTabAction()` (`ToggleTimbrePanel` with `open: true` and `partId: activePartId` — `M-8.2`).
  - Mounts `this.rulesSlot` (`role="tabpanel"`) containing `this.linterRail.root` permanently attached (never detached in Rehearse — `M-9.2`), and `this.soundSlot` (`role="tabpanel"`).
- **Dual-Posture `render(snap)` Lifecycle (`M-8.1`, `M-8.3`, `M-9.2`, `M-9.3`):**
  1. Project `vm = ArrangeRightInspectorViewModel.fromSnapshot(snap)`.
  2. Toggle `this.root.hidden = !vm.visible` and `this.tabBar.hidden = !vm.visible`.
  3. Toggle `.jiwa-linter-rail--embedded` on `this.linterRail.root` (`vm.visible`).
  4. Reconcile `timbrePanel.root` host **only when host changes** (`M-8.3`):
     - If `vm.shouldDockTimbre()`:
       - `this.timbrePanel.root.classList.add("jiwa-timbre-panel--docked")` (`M-8.1`).
       - If `this.timbrePanel.root.parentElement !== this.soundSlot`, call `this.soundSlot.appendChild(this.timbrePanel.root)`.
     - Else (Rehearse or Hero):
       - `this.timbrePanel.root.classList.remove("jiwa-timbre-panel--docked")`.
       - If `this.timbrePanel.root.parentElement !== this.floatingHost`, call `this.floatingHost.appendChild(this.timbrePanel.root)` (preserving `ac27` floating visibility when `snap.timbrePanelOpen === true` — `M-9.3`).
  5. Sync tab selection (`aria-selected`, `.is-active`), `this.rulesSlot.hidden = !vm.visible || vm.activeTab !== "rules"`, and `this.soundSlot.hidden = !vm.visible || vm.activeTab !== "sound"`.
  6. Delegate `this.linterRail.render(snap)` and `this.timbrePanel.render(snap)` so both child views enforce their own Rehearse clearing (`linterRail.root.children.length === 0`) and Timbre open/closed visibility (`timbrePanel.root.hidden = !snap.timbrePanelOpen || snap.score === null`).

### 3.4 Grouped Chrome, `Cmd+K`, `?` Modal & `EditorShell` Wiring

- **`ChromeHeaderView` (`web/src/editor/adapters/chromeHeaderView.ts`):**
  - Keep exact `6` `.jiwa-header-control` groups (`<= 40px` height, `M-10.1`).
  - Replace the flat `menuItems` loop with `FILE_MENU_SECTIONS`:
    1. **New Score:** `New: SATB Choir`, `New: SSAATTBB Divisi (8-Part)`, `New: SATB + Piano`, `New: Single Melody`, `New: String Quartet`, `New: Clarinet + Piano` (exact contiguous order preserved!).
    2. **Open & Import:** `Load Demo: Abide With Me`, `Open .jiwa.json…` (`data-testid="open-btn"`), `Import .musicxml / .mxl…` (`data-testid="import-musicxml-btn"`).
    3. **Export:** `Save .jiwa.json` (`data-testid="save-btn"`), `Export .musicxml`.
    4. **View & History:** `Print / Paginated View`, `Continuous Flow View`, `Undo (Cmd+Z)`, `Redo (Cmd+Shift+Z)`.
  - Each section prepends `<div class="jiwa-dropdown-section-label" role="presentation">${section.label}</div>` (never a `<button>`, `M-10.2`).
- **`CommandPaletteView` (`web/src/editor/adapters/commandPaletteView.ts`):**
  - Tag every one of the `73` existing `PaletteItem` entries with its `category: PaletteCategoryId` (*Score & File*, *Parts & Instruments*, *Voices & Chords*, *Expression & Rhythm*, *Bars & Repeats*, *Sound & AI*).
  - In `renderList(query)`, filter via `CommandPaletteFilterModel.filter(PALETTE_ITEMS, query, this.arrangeAvailable)`.
  - For each bucket in `model.nonEmptyGroups()`, append `<div class="jiwa-palette-group-heading" role="presentation">${bucket.label}</div>` followed by each item `<button>` built safely with `document.createElement("span")` + `document.createElement("kbd")` (`M-10.3`). Existing `Enter` handler (`this.list.querySelector("button")?.click()`) automatically skips heading `<div>`s and triggers the first matching button.
- **`ShortcutModalView` (`web/src/editor/adapters/shortcutModalView.ts`):**
  - Replace flat `SHORTCUTS` with `SHORTCUT_SECTIONS` containing all `25` existing `[keys, description]` tuples verbatim under `4` `<section class="jiwa-shortcut-section">` blocks with `<h3 class="jiwa-shortcut-section-heading">` (*Notes & Rhythm*: `5`, *Voices, Chords & Voicing*: `8`, *Expression, Lyrics & Bars*: `6`, *Navigation, Rehearse & Transport*: `6`; total = `25`, `M-10.4`).
- **`EditorShell` (`web/src/editor/adapters/editorShell.ts`):**
  - Add `private leftDock!: ArrangeLeftDockView` and `private rightInspector!: ArrangeRightInspectorView`.
  - Create `app` before instantiating `ArrangeRightInspectorView` (or pass `floatingHost: app`) so `rightInspector` holds `linterRail`, `timbrePanel`, and `floatingHost: app`.
  - Mount `main.append(this.leftDock.root, workspace, this.rightInspector.root)` (exact 3-child order: Left Dock -> Workspace -> Right Inspector).
  - Keep `this.timbrePanel.root` initially appended in `app` before `this.shareSheet.root` so `rightInspector.render(snap)` docks it into `soundSlot` during Arrange and returns it cleanly to `app` in Rehearse/Hero.
  - In `renderViews(snap)`, call `this.leftDock.render(snap)` and `this.rightInspector.render(snap)` (replacing direct `this.linterRail.render(snap)` and `this.timbrePanel.render(snap)` calls so child views are rendered exactly once per cycle without double-work).
  - Leave `this.tokenView` (`OnCanvasTokenView`) completely untouched (`M-10.5`).

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Adapter Contracts (ISP `<= 4` Methods; Zero Edits to `ports.ts`)

`web/src/editor/domain/ports.ts` remains **strictly untouched** at exact `15` `export interface` blocks (`<= 4` methods each; enforced by `valueObjects.test.ts`). Every Wave 2 interface is adapter-local and honors ISP (`<= 4` methods):

| Contract | Location | Shape / Methods | ISP Budget |
| :--- | :--- | :--- | :---: |
| `ArrangeLeftDockCallbacks` | `web/src/editor/adapters/arrangeLeftDockView.ts` | `2` methods (`dispatch`, `focusCanvas`) | `2 / 4` |
| `ArrangeNotationPaletteCallbacks` | `web/src/editor/adapters/arrangeNotationPaletteView.ts` | `2` methods (`dispatch`, `focusCanvas`) | `2 / 4` |
| `ArrangeRightInspectorDeps` | `web/src/editor/adapters/arrangeRightInspectorView.ts` | `2` methods (`dispatch`, `focusCanvas`) + `3` injected readonly refs (`linterRail`, `timbrePanel`, `floatingHost`) | `2 / 4` |
| `ChromeHeaderCallbacks` *(preserved)* | `web/src/editor/adapters/chromeHeaderView.ts` | `3` methods (`dispatch`, `focusCanvas`, optional `onSelectMood`) + `initialMood` | `3 / 4` |
| `ChoralLinterRailDeps` / `TimbrePanelCallbacks` *(frozen)* | `choralLinterRailView.ts`, `timbrePanelView.ts` | `1` method each (`dispatch`); standalone behavior preserved 100% | `1 / 4` |

### 4.2 Frozen `data-testid` & Selector Contract Matrix

| `data-testid` / Selector | Owner View | Oracle / AC Contract & Regression Guard |
| :--- | :--- | :--- |
| `[data-testid="arrange-left-dock"]` | `ArrangeLeftDockView` | **Oracle Check 4**; first child of `.jiwa-main`; hidden with `0` DOM children in Rehearse/Hero (`AC-6`, `AC-9`) |
| `[data-testid="arrange-left-dock-toggle"]` | `ArrangeLeftDockView` | Toggles `.is-collapsed` (`248px <-> 36px`), syncs `aria-expanded`, calls `focusCanvas()` (`AC-6`) |
| `[data-testid="dock-tab-parts"]` | `ArrangeLeftDockView` | **Oracle Check 4**; default tab showing ordered `part-row`s and `add-part-picker` (`AC-6`) |
| `[data-testid="dock-tab-notation"]` | `ArrangeLeftDockView` | **Oracle Check 4**; switches to `4` `<details open>` Notation accordions (`AC-7`) |
| `[data-testid="part-row"][data-part-id]` | `ArrangeLeftDockView` | Ordered staff row; `.is-active` + `aria-current="true"` on active part; reconciled by `structuralSignature` (`AC-6`) |
| `[data-testid="part-select-btn"]` | `ArrangeLeftDockView` | Dispatches `{ type: "FocusPart", partId }` + `focusCanvas()` (`AC-6`) |
| `[data-testid="part-row-clef"][data-staff-id]` | `ArrangeLeftDockView` | 1 per staff (`2` for Piano/Organ); dispatches `SetStaffClef` (`AC-6`) |
| `[data-testid="part-row-instrument"]` | `ArrangeLeftDockView` | `12` canonical roles; collision-free from `.jiwa-token-bar`'s `part-instrument-select` (`M-6.1`) |
| `[data-testid="part-row-transposition"]` | `ArrangeLeftDockView` | `6` presets + custom fallback; collision-free from `.jiwa-token-bar`'s `part-transposition-select` (`M-6.1`) |
| `[data-testid="part-split-divisi-btn"]` | `ArrangeLeftDockView` | **Oracle Check 4**; strictly vocal parts only (`M-6.2`); dispatches `AddPart` with `insertAfterPartId` (`AC-6`) |
| `[data-testid="part-remove-btn"]` | `ArrangeLeftDockView` | Disabled when `parts.length <= 1` (`M-6.3`); dispatches `RemovePart` (`AC-6`) |
| `[data-testid="add-part-picker"]` | `ArrangeLeftDockView` | **Oracle Check 4**; *Choir*, *Keyboard* (2-clef Piano/Organ), *Strings & Winds* catalog (`AC-6`) |
| `[data-testid="arrange-right-inspector"]` | `ArrangeRightInspectorView` | **Oracle Check 4**; third child of `.jiwa-main`; hidden in Rehearse/Hero (`AC-8`, `AC-9`) |
| `[data-testid="inspector-tab-rules"]` | `ArrangeRightInspectorView` | **Oracle Check 4**; active when `!snap.timbrePanelOpen`; hosts `.jiwa-linter-rail--embedded` (`AC-8`) |
| `[data-testid="inspector-tab-sound"]` | `ArrangeRightInspectorView` | **Oracle Check 4**; active when `snap.timbrePanelOpen`; dispatches `ToggleTimbrePanel` with `activePartId`; hosts `.jiwa-timbre-panel--docked` (`AC-8`) |
| `.jiwa-dropdown-section-label` | `ChromeHeaderView` | Non-`<button>` `role="presentation"` headings (*New Score*, *Open & Import*, *Export*, *View & History*) (`AC-10`) |
| `.jiwa-palette-group-heading` | `CommandPaletteView` | Non-`<button>` headings rendered strictly for non-empty filtered categories (`AC-10`, `M-10.3`) |
| `.jiwa-shortcut-section` | `ShortcutModalView` | `4` grouped sections preserving all `25` verbatim shortcut rows (`AC-10`, `M-10.4`) |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `web-arrange-dock-inspector-chrome` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm packages, UI frameworks, or external CDN URLs; vanilla TypeScript DOM views + native `<details>` |
| **III. Config & IV. Backing Services** | Zero network calls, hardcoded endpoints, or secrets; all layout geometry and theme variables inherited from Wave 1's `tokens.css` & `editor.css` |
| **V. Build, Release, Run** | Standard Vite build + existing `?v=<sha256>` WASM cache-busting untouched |
| **VI. Stateless Pure Projections** | `ArrangeLeftDockViewModel`, `NotationPaletteViewModel`, `ArrangeRightInspectorViewModel`, and `CommandPaletteFilterModel` are pure deterministic functions over `EditorSnapshot` with zero DOM or browser globals |
| **IX. Disposability** | Zero unmanaged timers, `window` listeners, or global singletons added; every DOM listener lives on view-owned elements cleaned up with container teardown |
| **X. Dev/Prod Parity** | Pure jsdom Vitest suites (`arrangeErgonomicsViews`, `chromeViews`, `editorShell`, `timbre`) and `./scripts/goal-arrange-ergonomics-oracle.sh` verify identical contracts offline |
| **XI. Observability & 12-Factor Agent** | Deterministic `data-testid`, `data-part-id`, `data-staff-id`, `aria-expanded`, `aria-selected`, `aria-pressed`, and `aria-current` attributes enable zero-flake Epic 4 Playwright E2E assertions |

---

## 6. Domain Design Patterns & Behavioral Richness

Wave 2 enforces rich behavioral models alongside cohesive, focused DOM adapters (zero anemic `0`-method data bags and zero god-classes):

- **Immutable Presentation Value Objects (`ArrangeLeftDockViewModel`, `NotationPaletteViewModel`, `ArrangeRightInspectorViewModel`, `CommandPaletteFilterModel`):** Each Value Object encapsulates snapshot projection and real domain predicates (`structuralSignature()`, `isVocalDivisiEligible()`, `isPressed()`, `isDisabled()`, `shouldDockTimbre()`, `buildSoundTabAction()`, `nonEmptyGroups()`), keeping adapter `render()` methods flat (`nesting <= 3`, `fn <= 50` LOC) and directly unit-testable without DOM setup.
- **Reconciling Adapter Views (`ArrangeLeftDockView`, `ArrangeNotationPaletteView`):** Own DOM element pooling and signature-gated reconciliation so high-frequency `PlayheadTick` and hover renders patch attributes in place with zero `<select>` focus loss or DOM churn (`M-6.4`).
- **Dual-Posture Composite Host (`ArrangeRightInspectorView`):** Composes standalone `ChoralLinterRailView` and `TimbrePanelView` without inheritance or breaking constructor changes, coordinating in-flow Arrange docking vs. `.jiwa-app` Rehearse floating reparenting via host-equality guards (`M-8.3`, `M-9.2`, `M-9.3`).
- **Declarative Tool & Section Registries (`NOTATION_ACCORDION_GROUPS`, `FILE_MENU_SECTIONS`, `SHORTCUT_SECTIONS`):** Replace ad-hoc `if/else` chains and scattered DOM builders with strongly-typed, focus-policy-annotated tables (`preserveFocus?: boolean`, `toggleable?: boolean`, `category: PaletteCategoryId`), keeping every adapter module well under the `<= 400` LOC target.
- **Facade / Shell Coordinator (`EditorShell`):** Mounts `[leftDock.root, workspace, rightInspector.root]` in `.jiwa-main`, injects `.jiwa-app` as the Rehearse floating host, and delegates rendering cleanly through one render pass per snapshot while preserving all existing port contracts and Rehearse guarantees.
