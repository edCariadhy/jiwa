# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`spacing-tokens-and-arrange-dock-inspector`)

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`), `02b-epic-prd.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`), `03c-test-fixtures.md`, `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: false` (sidecar wireframe omitted; layout frozen in `02b`), `state_diagram_needed: false`  
> **Bounded Domains:** `domains: [web-tokens-and-arrange-domain, web-arrange-dock-inspector-chrome]`  
> **Execution Waves:** `domain_waves: [web-tokens-and-arrange-domain:1, web-arrange-dock-inspector-chrome:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md` and frozen `docs/ontology.cue` (see Section 7).

---

## In Three Sentences

Arranging a choral score in Jiwa today suffers from scattered pixel spacing, hidden staff and notation tools, and a floating timbre drawer that overlaps the lint rail. This architecture splits delivery into two ordered web domains: a four-pixel CSS token foundation with pure staff policies first, then a collapsible left dock, unified right tabbed inspector, and grouped navigation chrome. Rehearse mode remains an uncluttered sanctuary with zero Arrange nodes, while Go core, Agent Studio redesign, and browser end-to-end tests stay in later epics.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Domains and Waves** | 2 ordered waves: tokens and pure domain (Wave 1), UI docks and chrome (Wave 2) |
| **Ontology Boundary** | Zero edits to `docs/ontology.cue`; `web_editor` imports only `web_contracts` |
| **ISP and Size Ratchets** | `ports.ts` untouched at exact 15 interfaces; domain files stay at most 500 lines |
| **4-Zone Layout** | 36px header, 248px left dock, flexible sheet (`min-width: 0`), 280px right rail |
| **Dual-Posture Timbre** | In-flow tab in Arrange; reparents cleanly to app root in Rehearse (`ac27`) |
| **Goal Oracle Target** | Advance ergonomics oracle from `2/8` (`25.0%`) to `4/8` (`50.0%`), zero Go edits |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow choir arranger Sari working on *Abide With Me* (SATB) at `1440×900` before handing the score to singers on desktop and phone:

1. **Enter the 4-zone Arrange studio:** Sari opens the score and sees a `36px` top bar (`6` control groups), a `248px` Left Dock on `Parts & Staves`, a `912px` centered sheet workspace, and a `280px` Right Inspector on `Rules & Lint`.
2. **Split Soprano divisi in one click:** Sari clicks `Split Divisi` on the Soprano row. Pure `StaffArrangePolicy` builds an `AddPart` action with `insertAfterPartId` and name `Soprano 2` (`S2`), Go core inserts it at index `1`, and focus moves cleanly to the new staff without polluting note history.
3. **Add Piano and enter notation visually:** Sari picks `Piano` (2 staves) from the grouped `+ Add Staff` menu, switches to the `Notation` tab, and clicks rhythmic and expression controls with inline shortcut badges while keeping keyboard focus on the sheet.
4. **Tune sound without drawer overlap:** Sari clicks `Sound & Timbre` in the Right Inspector (or the header Timbre trigger). The inspector swaps cleanly to the in-flow `TimbrePanelView` synced to the active part, eliminating floating overlap over the sheet or lint list.
5. **Switch to Rehearse sanctuary:** Sari toggles Rehearse posture. The Left Dock clears to `0` DOM children, the Right Inspector hides while keeping `.jiwa-linter-rail` attached and empty, and `TimbrePanelView` reparents back to `.jiwa-app` so singers on `390×844` phones rehearse with zero Arrange chrome.

### Non-Negotiable Architectural Invariants

- **Strict ontology import firewall (`docs/ontology.cue`):** `web_editor` allows imports strictly from `web_contracts`. No new domain or adapter file may import from `web/src/core-client/**`, and `docs/ontology.cue` must remain untouched.
- **Pure domain and ISP ratchets:** `web/src/editor/domain/ports.ts` stays unmodified at exact `15` `export interface` blocks (`<= 4` methods each). Every file in `web/src/editor/domain/*.ts` stays `<= 500` lines with zero DOM, browser, WASM, `localStorage`, or `../adapters/` references.
- **Zero E2E and header regressions:** `.jiwa-header` remains `<= 40px` tall with exact `6` `.jiwa-header-control` groups. `.jiwa-token-bar` remains untouched at `6` button chips and `3` selects so existing Playwright selectors stay intact.
- **No floating collision in Arrange, full compatibility in Rehearse:** `ChoralLinterRailView` and `TimbrePanelView` remain standalone-compatible for unit tests, dock in-flow inside `ArrangeRightInspectorView` during Arrange, and preserve `ac12` and `ac27` behaviors during Rehearse.
- **Charter path guardrails:** Restrict all edits strictly to `web/src/styles/**`, `web/src/editor/**`, and `docs/epics/spacing-tokens-and-arrange-dock-inspector/**`. Never touch `pkg/core/**`, `cmd/**`, `web/src/editor/domain/ports.ts`, `agentBridgeModalView.ts`, `web/e2e/**`, `docs/ontology.cue`, or verification scripts.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 2 of `arrange-studio-ergonomics-and-mcp-onboarding`, the static browser editor connects arrangers, singers, and maintainers to frozen local Go WASM, Verovio, and Web Audio runtimes with zero server or CDN dependencies.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Choir Arranger (Sari)** | Arrange User | Uses 4-zone desktop studio, 1-click Split Divisi, Notation accordions, and tabbed inspector |
| **Choir Singer (Raka)** | Rehearse User | Practices on desktop or `390×844` phone with `0`-node Arrange airgap and `44px` targets |
| **Frontend Maintainer (Dian)** | Maintainer | Evolves tokens, pure domain policies, and UI views under Vitest and oracle gates |
| **Pure Go Score Core** | Frozen WASM Runtime | Executes adjacent `AddPart`, `RemovePart`, clef, instrument, transposition, and timbre commands |
| **Verovio & Web Audio** | Frozen Local Runtimes | Renders SVG inside flexible `.jiwa-workspace` and plays hot-swapped timbre plans offline |
| **Vitest & Ergonomics Oracle** | Verification Harness | Certifies Checks 1, 2, 4, and 5 (`4/8 = 50.0%`) with zero protected-path changes |

---

## 3. C4 Level 2 — Containers & 2-Wave Bounded Domains

This epic executes across **two bounded domains in two strictly ordered waves** (`domains: [web-tokens-and-arrange-domain, web-arrange-dock-inspector-chrome]`, `domain_waves: [web-tokens-and-arrange-domain:1, web-arrange-dock-inspector-chrome:2]`). Wave 1 merges CSS tokens, layout primitives, typed actions, and pure staff policies onto `main` before Wave 2 builds the interactive docks, inspector, and grouped chrome adapters.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Bounded Domain Ownership Matrix (2-Wave Execution Plan)

| Domain (Wave) | Exclusive Write Paths | Read-Only Dependencies | Must Never Touch |
| :--- | :--- | :--- | :--- |
| **`web-tokens-and-arrange-domain` (Wave 1)** | `web/src/styles/{tokens,editor}.css`, `web/src/editor/domain/{actions,staffArrangePolicy,editorSession,rehearsalState,rehearsalPolicy,timbrePolicy}.ts`, domain tests | `web/src/contracts/*`, `cursor.ts`, `ensemblePartPolicy.ts`, `selection2d.ts` | `ports.ts`, `adapters/**`, `pkg/**`, `docs/ontology.cue` |
| **`web-arrange-dock-inspector-chrome` (Wave 2)** | `web/src/editor/adapters/{arrangeLeftDockView,arrangeNotationPaletteView,arrangeRightInspectorView,choralLinterRailView,timbrePanelView,chromeHeaderView,commandPaletteView,shortcutModalView,editorShell}.ts`, adapter and shell tests | Merged Wave 1 styles and pure domain policies on `main`, `keyIntentPolicy.ts`, `ensemblePartPolicy.ts` | `domain/**`, `styles/**`, `agentBridgeModalView.ts`, `web/e2e/**`, `pkg/**` |

### Rationale for Strict 2-Wave Ordering & Omitted State Diagram

1. **Wave 1 establishes both type and layout contracts:** Wave 2 adapters import `StaffArrangePolicy`, `FocusPart`, `AddPart.insertAfterPartId`, `ToggleTimbrePanel.partId`, and the 4-zone CSS classes (`jiwa-left-dock`, `jiwa-right-inspector`, `jiwa-linter-rail--embedded`, `jiwa-timbre-panel--docked`) merged by Wave 1.
2. **Zero file overlap across waves:** Wave 1 owns `web/src/styles/**` and pure `web/src/editor/domain/**`; Wave 2 owns `web/src/editor/adapters/**` and shell tests.
3. **Why Layer-2 State Handoff (`04a-state-handoff.excalidraw`) is omitted (`state_diagram_needed: false`):** Every action in this epic (`AddPart`, `RemovePart`, `FocusPart`, `SetStaffClef`, `ToggleTimbrePanel`, `SetPosture`) is a synchronous `EditorSession` command with no multi-stage async pipeline or rollback handoff across domains.

---

## 4. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits, Verified Baseline (`199` Files, `0` Diagnostics)

`docs/ontology.cue` is a Charter Protected Path and validates cleanly today (`bizwf ontology check`: `199` checked files, `0` diagnostics). Every new module sits inside the existing `web_editor` ontology domain or the CSS layer, requiring zero ontology file edits.

| Ontology Domain (`docs/ontology.cue`) | Allowed Imports | Epic 2 Architectural Delta |
| :--- | :--- | :--- |
| **`web_editor` (`web/src/editor`)** | `["web_contracts"]` | Adds `staffArrangePolicy.ts`, `arrangeLeftDockView.ts`, `arrangeNotationPaletteView.ts`, `arrangeRightInspectorView.ts` |
| **`web_contracts` (`web/src/contracts`)** | `[]` | Frozen; already exports `AddPart.insertAfterPartId`, `PartTimbre`, `PartTranspositionDTO`, `ScoreDTO` |
| **`web_core_client`, `web_engraver`, `web_playback`** | `["web_contracts"]` | Frozen; zero modifications in Epic 2 |
| **`web/src/styles/` (CSS Layer)** | Outside TS graph | Adds formal 4px spacing, radius, z-index, type, and 4-zone layout tokens with zero CDN URLs |
| **`pkg/core/**` (8 Pure Go Domains)** | Frozen | Zero modifications; Epic 1 adjacent `AddPartCommand` already merged on `main` |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell (`IO_IN_PURE_CORE`):** All vocal divisi eligibility, ordinal collision avoidance, staff catalog definitions, sole-part removal guards, and post-edit focus reconciliation live in pure `staffArrangePolicy.ts` with zero DOM or browser globals.
- **File-size and complexity ceilings (`COMPLEXITY_OVERLOAD`):** Extracting new policy helpers into `staffArrangePolicy.ts` (`~180` lines) keeps `editorSession.ts` (`471` lines today) at `<= 485` lines (`500` ratchet). Splitting Left Dock Tab 2 into sibling `arrangeNotationPaletteView.ts` keeps every adapter file `<= 400` lines, with helpers `<= 50` lines, nesting `<= 3`, and parameters `<= 4`.
- **Consumer-owned ports (`ISP <= 4`):** Zero new ports are required; `web/src/editor/domain/ports.ts` remains untouched at exact `15` `export interface` blocks.
- **Parse-don't-validate at boundaries (`LEAKY_BOUNDARY`):** Strip trailing numeric or Roman ordinals through one deterministic parser, reuse `TranspositionSelectModel.parseOptionValue` for inline transposition edits, and reject non-vocal divisi requests and sole-part removals before dispatching Go commands.

---

## 5. Frozen Cross-Domain & Package Contracts

### 5.1 Wave 1 Domain: `web-tokens-and-arrange-domain`

#### A. CSS Token & 4-Zone Layout Contract (`web/src/styles/tokens.css`, `editor.css`)

Define all structural tokens inside `:root, :root[data-theme="indigo"]` in `tokens.css` so `lilac` and `pop` moods inherit them without altering their 11 color overrides or local font stacks:

| Token Group | Required Variables & Exact Values |
| :--- | :--- |
| **4px Spacing Scale** | `--space-0: 0px` through `--space-8: 32px` (exact `4px` steps) |
| **Border Radii** | `--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 8px`, `--radius-xl: 10px`, `--radius-card: 14px`, `--radius-pill: 999px` |
| **Monotonic Z-Index Ladder** | `--z-sheet: 1`, `--z-badge: 15`, `--z-hud: 25`, `--z-dock: 30`, `--z-drawer: 32`, `--z-share-sheet: 33`, `--z-popover: 34`, `--z-strip: 35`, `--z-diff: 36`, `--z-review: 37`, `--z-dropdown: 40`, `--z-modal: 50` |
| **Typography Scale** | `--text-2xs: 10px`, `--text-xs: 11px`, `--text-sm: 12px`, `--text-base: 13px`, `--text-md: 14px`, `--text-lg: 15px`, `--text-xl: 20px`, `--text-2xl: 32px` |
| **Workspace Geometry** | `--dock-left-width: 248px`, `--dock-left-collapsed-width: 36px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm: 28px`, `--control-height-md: 34px`, `--touch-target-min: 44px` |

CSS layout rules frozen in `web/src/styles/editor.css` for Wave 2 adapters:

- Replace raw pixel spacing across header, dropdowns, workspace, score header, hero, token bar, docks, inspector, popovers, modals, and mobile rules to reach `>= 40` `var(--space-[0-9]+)` usages (oracle minimum `>= 20`) with `0` external CDN font URLs.
- Configure `.jiwa-main` as `display: flex; min-height: 0; min-width: 0;` and `.jiwa-workspace` as `flex: 1 1 0%; min-width: 0; padding: var(--space-4) var(--sheet-gutter) 96px;` so `1440×900` gives `912px` (`1124px` collapsed) and `1280×800` gives `752px` with zero overlap.
- Provide `.jiwa-left-dock` (`flex: 0 0 var(--dock-left-width)`), `.jiwa-left-dock.is-collapsed` (`flex: 0 0 var(--dock-left-collapsed-width)`), `.jiwa-right-inspector` (`flex: 0 0 var(--inspector-right-width)`), `.jiwa-linter-rail--embedded` (`width: 100%; border: none;`), `.jiwa-timbre-panel--docked` (`position: static; width: 100%; border: none; box-shadow: none;`), `.jiwa-dropdown-section-label`, `.jiwa-palette-group-heading`, and `.jiwa-shortcut-section`.
- Unify the tablet breakpoint to `@media (max-width: 1024px)` hiding `.jiwa-left-dock` and `.jiwa-right-inspector` (`display: none`), preserve `.jiwa-score-header` margin lock (`calc(-1 * var(--space-4))`), `--spotlight-dim: 0.28`, `44px` mobile touch targets, and `@media (prefers-reduced-motion: reduce)` on all dock/inspector transitions.

#### B. Typed Action Extensions (`web/src/editor/domain/actions.ts`)

```ts
// 1. Align AddPart action with web/src/contracts/commands.ts (zero `as any` casts)
| {
    readonly type: "AddPart";
    readonly role: PartRole;
    readonly name: string;
    readonly shortName: string;
    readonly clefs: readonly ClefKind[];
    readonly transpose?: PartTranspositionDTO;
    readonly timbre?: PartTimbre;
    readonly insertAfterPartId?: string;
  }

// 2. Deterministic staff focus from Left Dock Parts & Staves tab
| { readonly type: "FocusPart"; readonly partId: string }

// 3. Sync active inspected part when clicking Right Inspector Sound & Timbre tab
| { readonly type: "ToggleTimbrePanel"; readonly open?: boolean; readonly partId?: string }
```

#### C. Pure Staff Arrange Policy (`web/src/editor/domain/staffArrangePolicy.ts`)

```ts
export type StaffCatalogCategoryId = "choir" | "keyboard" | "strings-winds";

export interface StaffCatalogTemplate {
  readonly id: string;
  readonly label: string;
  readonly shortName: string;
  readonly role: PartRole;
  readonly clefs: readonly ClefKind[];
  readonly transpose?: PartTranspositionDTO;
}

export interface StaffCatalogGroup {
  readonly id: StaffCatalogCategoryId;
  readonly label: string;
  readonly items: readonly StaffCatalogTemplate[];
}

export const SOLE_PART_REMOVAL_MESSAGE = "Cannot remove the only remaining part.";

export class StaffArrangePolicy {
  public static isVocalDivisiEligible(role: PartRole): boolean;
  public static canRemovePart(score: ScoreDTO | null): boolean;
  public static buildSplitDivisiAction(
    score: ScoreDTO,
    sourcePartId: string,
  ): Extract<EditorAction, { type: "AddPart" }> | null;
  public static buildCatalogAddPartAction(
    score: ScoreDTO,
    templateId: string,
  ): Extract<EditorAction, { type: "AddPart" }> | null;
  public static applyFocusPart(
    partId: string,
    snap: EditorSnapshot,
  ): { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[] };
  public static reconcileAfterPartEdit(params: {
    readonly prevScore: ScoreDTO | null;
    readonly nextScore: ScoreDTO;
    readonly prevCursor: CursorPosition;
    readonly nextCursor: CursorPosition;
    readonly prevSelection: Selection2D | null;
    readonly prevLastEnteredEventId: string | null;
    readonly createdEventId?: string;
  }): {
    readonly cursor: CursorPosition;
    readonly selection: Selection2D | null;
    readonly lastEnteredEventId: string | null;
  };
  public static resolveDynamicFallbackEvent(
    score: ScoreDTO,
    cursor: CursorPosition,
    lastEnteredEventId: string | null,
  ): LocatedEvent | null;
}
```

- **Vocal eligibility:** Strictly `"soprano" | "alto" | "tenor" | "bass"` (excludes `"melody"` and instrumental roles).
- **Deterministic ordinal algorithm:** Strip trailing numeric or Roman ordinal (`/^(.*?)(?:\s+(?:\d+|[IVX]+))$/i`) from `sourcePart.name` and trailing numeric suffix from `sourcePart.shortName`. Probe `n = 2, 3, ...` until neither `"${baseName} ${n}"` nor `"${shortPrefix}${n}"` collides case-insensitively with any existing part. Inherit `role`, bounded `clefs` (`1..2`, falling back to role default), optional `transpose`, and optional `timbre`; set `insertAfterPartId: sourcePart.partId`; never populate `partId`.
- **3-group `+ Add Staff` catalog (`STAFF_ADD_CATALOG`):**
  - *Choir:* Soprano (`["treble"]`), Alto (`["treble"]`), Tenor (`["treble-8vb"]`), Bass (`["bass"]`), Melody (`["treble"]`).
  - *Keyboard:* Piano (`["treble", "bass"]`), Organ (`["treble", "bass"]`).
  - *Strings & Winds:* Violin (`["treble"]`), Viola (`["alto"]`), Cello (`["bass"]`), Bb Clarinet (`["treble"]`, `transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 }`), F Horn (`["treble"]`, `transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 }`).
  - Deduplicate repeated catalog additions (`Violin` -> `Violin 2` / `Vln 2`) using the shared ordinal helper.

#### D. Session, Rehearsal & Timbre Reconciliation (`editorSession.ts`, `rehearsalState.ts`, `rehearsalPolicy.ts`, `timbrePolicy.ts`)

- **`editorSession.ts` (`<= 485` LOC):**
  - Route `FocusPart` to `StaffArrangePolicy.applyFocusPart` (moves cursor to part's first staff at current measure, clears selection, syncs `timbreTargetPartId` when `timbrePanelOpen`, safe no-op on unknown `partId`).
  - Guard `RemovePart` via `StaffArrangePolicy.canRemovePart(score)`: if `score.parts.length <= 1`, return `{ type: "AnnouncePolite", message: SOLE_PART_REMOVAL_MESSAGE }` without dispatching or setting `errorBanner`.
  - Allow `AddDynamic` when `selection === null` via `StaffArrangePolicy.resolveDynamicFallbackEvent` (checks `cursor.resolveEventAt(score)` then `lastEnteredEventId`), dispatching `AddSpan` (`kind: "dynamic"`) on the resolved event.
  - In `handleDispatchSucceeded`, call `StaffArrangePolicy.reconcileAfterPartEdit`: when `createdEventId` matches `/^p_/`, focus the newly minted part at the current measure, clear selection, and preserve `prevLastEnteredEventId` (zero `p_*` pollution); when a part was removed and the active staff vanished, focus surviving index `Math.min(removedIdx, nextParts.length - 1)` and clear selection.
- **`rehearsalState.ts` & `rehearsalPolicy.ts`:** Add `RehearsalState.withReconciledParts(score)` preserving surviving `stagePositions`, seeding defaults for added parts, clearing removed `focusedPartId` back to `"full"`, and pruning removed IDs from `mutedPartIds`. Invoke it inside `RehearsalPolicy.reconcileAfterScoreLoad` whenever `origin === "edit"` and part IDs changed, emitting `SyncMixState` if mix state changed.
- **`timbrePolicy.ts` (`458` LOC):** On `ToggleTimbrePanel` open, resolve `timbreTargetPartId` with `action.partId ?? snap.timbreTargetPartId`.

---

### 5.2 Wave 2 Domain: `web-arrange-dock-inspector-chrome`

#### A. Collapsible Arrange Left Dock (`arrangeLeftDockView.ts` + `arrangeNotationPaletteView.ts`)

- Mount `<aside class="jiwa-left-dock" data-testid="arrange-left-dock">` as the **first child** of `.jiwa-main`.
- Keep collapse (`collapsed = false`), active tab (`"parts" | "notation"`), and picker open state strictly view-local (zero `EditorSnapshot` bloat). When `posture !== "arrange" || score === null`, set `root.hidden = true` and `root.replaceChildren()` (`0` DOM children).
- Collapse toggle (`data-testid="arrange-left-dock-toggle"`, `aria-expanded`) toggles `.is-collapsed` (`248px` <-> `36px`) and calls `focusCanvas()`.
- **Tab 1 (`data-testid="dock-tab-parts"`):**
  - Reconcile rows by structural signature (`partId`, `name`, `shortName`, `role`, `staves`, `transpose`, `parts.length`) so hover and playhead ticks never rebuild `<select>` controls or drop keyboard focus; toggle `.is-active` and `aria-current="true"` in place via `EnsemblePartPolicy.resolveActivePart`.
  - Collision-free `data-testid`s: `part-row` (`data-part-id`), `part-select-btn` (`FocusPart`), `part-row-clef` (`data-staff-id`, one per staff -> `SetStaffClef`), `part-row-instrument` (12 canonical roles -> `SetPartInstrument`), `part-row-transposition` (6 presets + custom fallback via `TranspositionSelectModel` -> `SetPartTransposition`), vocal-only `part-split-divisi-btn` (`StaffArrangePolicy.buildSplitDivisiAction`), and `part-remove-btn` (disabled when `parts.length <= 1`).
  - Grouped `+ Add Staff` picker (`data-testid="add-part-picker"`) renders *Choir*, *Keyboard*, and *Strings & Winds* from `STAFF_ADD_CATALOG`; selecting any item dispatches `AddPart`, closes picker, and calls `focusCanvas()`.
- **Tab 2 (`data-testid="dock-tab-notation"`, delegated to `arrangeNotationPaletteView.ts`):**
  - Renders `4` collapsible `<details open>` accordions (*Notes & Rhythm*, *Voices & Chords*, *Expression & Lyrics*, *Bars & Repeats*) with inline `<kbd>` shortcut badges matching `keyIntentPolicy.ts` and reactive `aria-pressed` states.
  - Every click dispatches its typed `EditorAction` and calls `focusCanvas()`, **except** `Lyrics` and `Mini-DSL`, which transfer focus to `MiniDslStrip`.

#### B. Unified Right Tabbed Inspector & Dual-Posture Timbre (`arrangeRightInspectorView.ts`)

- Mount `<aside class="jiwa-right-inspector" data-testid="arrange-right-inspector">` as the **third child** of `.jiwa-main` (after `.jiwa-workspace`).
- Bind active tab strictly to `snap.timbrePanelOpen` (`false` -> `inspector-tab-rules`, `true` -> `inspector-tab-sound`). Clicking `inspector-tab-sound` dispatches `{ type: "ToggleTimbrePanel", open: true, partId: activePartId }`; clicking `inspector-tab-rules` dispatches `{ type: "CloseTimbrePanel" }` and calls `focusCanvas()`.
- **Dual-posture hosting (zero redundant reparenting):**
  - **Arrange (`posture === "arrange" && score !== null`):** Inspector and tab bar visible (`280px` in-flow). `linterRail.root` stays in `rulesSlot` with `.jiwa-linter-rail--embedded`. `timbrePanel.root` moves into `soundSlot` only when `parentElement !== soundSlot` and gets `.jiwa-timbre-panel--docked`.
  - **Rehearse or Hero (`posture !== "arrange" || score === null`):** Inspector sets `root.hidden = true` and hides its tab bar. `linterRail.root` stays attached inside hidden `inspector.root` where `linterRail.render(snap)` sets `hidden = true` and `replaceChildren()` (`0` children, `ac12` and `rule-packs-and-header` green). `timbrePanel.root` removes `.jiwa-timbre-panel--docked` and reparents back to `.jiwa-app` only when `parentElement !== floatingHost`, preserving `ac27` floating edits when opened in Rehearse and `0` visible nodes when closed.
- Preserve `ChoralLinterRailView` and `TimbrePanelView` standalone constructors and `render(snap)` behavior so existing unit tests pass unmodified.

#### C. Grouped Top Chrome, `Cmd+K`, `?` Modal & Shell Mounting (`chromeHeaderView.ts`, `commandPaletteView.ts`, `shortcutModalView.ts`, `editorShell.ts`)

- **`ChromeHeaderView`:** Keep `.jiwa-header` `<= 40px` (`36px`) and exact `6` `.jiwa-header-control` groups. Insert `<div class="jiwa-dropdown-section-label" role="presentation">` for *New Score*, *Open & Import*, *Export*, and *View & History* while preserving every button label, `data-testid`, and exact `<button>` ordering.
- **`CommandPaletteView`:** Tag every `PaletteItem` with one of `6` task categories (*Score & File*, *Parts & Instruments*, *Voices & Chords*, *Expression & Rhythm*, *Bars & Repeats*, *Sound & AI*). Render `<div class="jiwa-palette-group-heading">` only for categories with `>= 1` visible match; preserve verbatim labels, substring filter, and Enter-to-run on the first matching `<button>`.
- **`ShortcutModalView`:** Group all `25` existing shortcut rows verbatim under `4` task headings (*Notes & Rhythm*, *Voices, Chords & Voicing*, *Expression, Lyrics & Bars*, *Navigation, Rehearse & Transport*).
- **`EditorShell`:** Mount `[this.leftDock.root, workspace, this.rightInspector.root]` inside `.jiwa-main`, pass `.jiwa-app` as the floating Rehearse host to `ArrangeRightInspectorView`, render both new views in `renderViews(snap)`, and leave `OnCanvasTokenView` (`.jiwa-token-bar`) untouched.

---

## 6. Performance Envelopes, Verification Gates & 12-Factor Enforcement

### System Envelopes

| Metric or Gate | Target | Hard Ceiling | PRD Link |
| :--- | :---: | :---: | :--- |
| **Goal Oracle Metric** | `4/8` (`50.0%`) | Checks 1, 2, 4, 5 all green | `AC-12` |
| **Spacing Token Usage** | `>= 40` uses, `0` CDN URLs | `>= 20` `var(--space-*)`, `0` CDN | `AC-1` |
| **Domain Purity & ISP** | `<= 485` LOC, `15` ifaces | `<= 500` LOC; exact `15` interfaces | `AC-5` |
| **Desktop Header Budget** | `36px`, `6` control groups | `<= 40px`, `<= 6` groups | `AC-10` |
| **Mobile Rehearse Sanctuary** | `0` Arrange nodes, `0px` scroll | `0` visible nodes, `<= 1px` overflow | `AC-9` |

### Ordered Wave Verification Sequence

1. **Wave 1 Gate (`web-tokens-and-arrange-domain`, `AC-1`–`AC-5`):**
   - Run `npm --prefix web run typecheck`, `npm --prefix web run test` (including `staffArrangePolicy.test.ts`, `domainPurity.test.ts`, `valueObjects.test.ts`, `timbre.test.ts`), and `bizwf ontology check --json` (`0` diagnostics).
   - Confirm `check:spacing-and-layout-token-system` passes inside `./scripts/goal-arrange-ergonomics-oracle.sh`.
2. **Wave 2 Gate (`web-arrange-dock-inspector-chrome`, `AC-6`–`AC-12`):**
   - Run `npm --prefix web run typecheck` and `npm --prefix web run test` (including `arrangeErgonomicsViews.test.ts`, `chromeViews.test.ts`, `editorShell.test.ts`, `timbre.test.ts`).
   - Run `./scripts/goal-arrange-ergonomics-oracle.sh` verifying `BIZWF_ORACLE_METRIC=50.0` (`4/8`: Checks 1, 2, 4, 5 green), `bizwf ontology check --json` (`0` diagnostics), and zero diffs on protected or out-of-scope paths.

### 12-Factor App & 12-Factor Agent Enforcement

| Factor | System-Level Enforcement in Epic 2 |
| :--- | :--- |
| **Codebase & Dependencies (I, II)** | Single monorepo; zero new npm packages, UI libraries, or CDN font URLs |
| **Config & Themes (III)** | Structural tokens live in CSS custom properties inherited cleanly by all studio moods |
| **Stateless UI Shell (VI)** | Score state remains canonical in Go WASM; dock collapse and tab focus stay ephemeral UI state |
| **Portability & Parity (X)** | Pure TypeScript policies run identically in Node/Vitest and browser bundles with zero DOM coupling |
| **Deterministic Oracles (XI)** | Stable `data-testid` contracts and pure fixtures let QA and SEiT verify all 12 ACs deterministically |

---

## 7. `AGENTS.md` Architecture Standards Audit (No `04b` Required)

| `AGENTS.md` Standard | Status | Architectural Compliance Evidence |
| :--- | :---: | :--- |
| **1.1 Pure Go Core (`pkg/core`)** | **PASS** | Zero modifications to `pkg/core/**`; exact rational beats and stdlib purity untouched |
| **1.2 TypeScript Web UI (`web/`)** | **PASS** | Zero direct AST mutations; every dock, inspector, and menu control dispatches typed `EditorAction`s |
| **1.3 Delegated Engraving & Hashing** | **PASS** | Zero custom engraving or *notasi angka* footprint; static asset cache-busting untouched |
| **2. Clean Repo & Spec Conventions** | **PASS** | Plain Markdown under `docs/epics/spacing-tokens-and-arrange-dock-inspector/` with paired Excalidraw v2 scenes |
| **3. Deterministic Verification Gates** | **PASS** | Go core unchanged, TS typecheck + Vitest purity/view suites + `4/8` (`50.0%`) goal oracle |

**Determination:** Zero repository architecture standards require amendment; **`04b-arch-amendment.md` is intentionally omitted**.

---

## 8. Bounded Domain Handoff Brief for Stage 4 (`tech-lead-domain`)

Upon sign-off of `04a-trd-i-c4.md`, Stage 4 executes **two bounded domains across two sequential waves**:

1. **Wave 1 — `domains/web-tokens-and-arrange-domain/` (`web/src/styles/*`, `web/src/editor/domain/*`):**
   - Author the 4px spacing, radius, monotonic z-index, typography, and workspace geometry tokens in `tokens.css` and refactor `editor.css` (`>= 40` `var(--space-*)` usages, `.jiwa-workspace { min-width: 0 }`, 4-zone dock/inspector classes, unified `<= 1024px` breakpoint, reduced-motion, `0` CDN URLs).
   - Extend `actions.ts` (`AddPart.insertAfterPartId` and `timbre`, `FocusPart`, `ToggleTimbrePanel.partId`), implement pure `staffArrangePolicy.ts` (~180 LOC), reconcile parts in `rehearsalState.ts` and `rehearsalPolicy.ts`, sync `partId` in `timbrePolicy.ts`, and wire thin delegations in `editorSession.ts` (`<= 485` LOC, `ports.ts` untouched).
   - Deliver unit tests in `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` and verify `domainPurity`, `valueObjects`, `timbre`, and `check:spacing-and-layout-token-system`.
2. **Wave 2 — `domains/web-arrange-dock-inspector-chrome/` (`web/src/editor/adapters/*` — starts after Wave 1 merges onto `main`):**
   - Build collapsible `ArrangeLeftDockView` (`Parts & Staves` tab with structural reconciliation, vocal-only `Split Divisi`, 3-group `+ Add Staff`, guarded `Remove`) and sibling `ArrangeNotationPaletteView` (`4` `<details>` accordions with `<kbd>` badges and focus-safe dispatch).
   - Build unified `ArrangeRightInspectorView` (`Rules & Lint` + `Sound & Timbre` synced via `snap.timbrePanelOpen`) with dual-posture `TimbrePanelView` reparenting and Rehearse `0`-node airgap preserving `ac12` and `ac27`.
   - Group `ChromeHeaderView` File Menu (`4` sections, exact `6` header groups, `<= 40px`), `CommandPaletteView` (`6` categories hiding empty groups), and `ShortcutModalView` (`4` sections preserving all `25` rows), mount inside `EditorShell`, add `arrangeErgonomicsViews.test.ts`, and certify `4/8` (`50.0%`) on `./scripts/goal-arrange-ergonomics-oracle.sh`.
