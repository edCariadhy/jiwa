# 02b. Epic PRD — `spacing-tokens-and-arrange-dock-inspector`

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:arrange-studio-ergonomics-and-mcp-onboarding`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(sidecar workflow flag; complete 4px spacing/layout token system, 4-zone Arrange studio geometry, collapsible Left Dock, unified Right Tabbed Inspector, grouped chrome/modals, and responsive/accessibility specifications are frozen inline below so no separate Stage 3b wireframe artifact is needed)* | `state_diagram_needed: false` *(all part, clef, timbre, and posture edits are synchronous `EditorSession` commands with no multi-stage async lifecycle)*  
> **Planned Bounded Domains:** `web-tokens-and-arrange-domain` (Wave 1) and `web-arrange-dock-inspector-chrome` (Wave 2)  
> **Research Council Roster:** Product Manager, Software Architect, Design Tokens & Layout Architect, Editor Domain & Divisi Specialist, Arrange Dock & Inspector UX Specialist

---

## In Three Sentences

Today arranging a score in `jiwa` requires memorizing shortcuts, suffers from scattered pixel spacing, and lets the floating sound drawer collide with the lint rail. This epic adds a four-pixel spacing and layout token system, a collapsible left dock for parts, one-click divisi splitting, and notation palettes, a unified right tabbed inspector, and grouped navigation menus. Rehearse mode stays an uncluttered sanctuary on desktop and phone, while Agent Studio onboarding and full end-to-end tests stay scoped to Epics 3 and 4.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance ergonomics oracle from `2/8` (`25.0%`) to `4/8` (`50.0%`) |
| **Token System** | Strict 4px scale, radii, z-index ladder, type scale, zero CDN URLs |
| **Left Studio Dock** | Collapsible Arrange-only rail with `Parts & Staves` and `Notation` tabs |
| **Right Inspector** | Unified `Rules & Lint` and `Sound & Timbre` tabs, zero drawer collision |
| **Structural Caps** | New `staffArrangePolicy.ts`; keep session `<= 500` LOC and `15` ports |
| **Out of Scope** | Agent Studio modal redesign (Epic 3), Playwright E2E (Epic 4), Go edits |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Epic 1 (`go-core-adjacent-add-part-and-zero-regression`) added adjacent divisi insertion to the Go engine, bringing the goal oracle to `2/8` (`25.0%`). Four frontend ergonomics gaps keep the Arrange studio fragmented and block Checks 2 and 4:

1. **Ad-hoc layout and spacing values:** The stylesheet defines color and font variables only, leaving 1,400 lines of raw pixel paddings, gaps, radii, and z-indices (`0` spacing token references).
2. **Undiscoverable staff, divisi, and notation tools:** Arrangers have no live staff list for inline clef, instrument, or transposition edits, no one-click `Split Divisi` control wired to adjacent insertion, no grouped `+ Add Staff` picker, and no visual Notation palette with shortcut badges.
3. **Colliding right-side drawers:** The choral lint rail renders in flex flow inside `.jiwa-main`, while the timbre panel floats as a fixed overlay on `.jiwa-app` and visually overlaps the lint rail on desktop.
4. **Flat ungrouped navigation lists:** The top `jiwa ▾` file menu, `Cmd+K` command palette, and `?` shortcuts modal render ungrouped lists that increase scan friction as features grow.

### Concrete Worked Example (Splitting Soprano Divisi & Adjusting Sound)

1. **Open a choir score in Arrange mode:** Choir director "Sari" opens `Abide With Me` (SATB) on a `1440×900` desktop viewport and sees the 4-zone studio: 36px top bar, 248px Left Dock, centered 912px sheet workspace, and 280px Right Inspector on `Rules & Lint`.
2. **Split Soprano into adjacent divisi in one click:** In the Left Dock `Parts & Staves` tab, Sari clicks `Split Divisi` on the Soprano row; the editor inserts `Soprano 2` (`S2`) directly at part index 1 before Alto with zero lost notes and focuses the new staff.
3. **Add a piano accompaniment and enter notation:** Sari opens `+ Add Staff`, picks `Piano` under *Keyboard* (valid 2-staff grand staff), switches to the `Notation` tab, and clicks `1/8` (`3`) and `Staccato` (`Shift+S`) while seeing every shortcut badge inline.
4. **Inspect rules and tune timbre without drawer overlap:** Sari clicks `Sound & Timbre` in the Right Inspector (or the header timbre trigger) to swap the right rail cleanly from lint diagnostics to timbre sliders with zero overlap on the sheet.
5. **Switch to Rehearse sanctuary:** Sari switches to Rehearse mode; the Left Dock and Right Inspector disappear with zero visible Arrange nodes, leaving the full viewport calm for singers on both desktop and `390×844` phones.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 2 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Arranger ("Sari")** | Desktop `1440×900` or `1280×800` | Split vocal divisi, add accompaniment, and discover notation tools without memorizing keys | 4-zone Arrange studio, 1-click `Split Divisi`, grouped `+ Add Staff`, Notation accordions |
| **Choir Singer ("Raka")** | Desktop or `390×844` phone | Rehearse voices cleanly without Arrange chrome or horizontal scroll | Rehearse 0-node airgap, preserved 44px touch targets, seamless floating Timbre if opened |
| **Frontend Maintainer ("Dian")** | TypeScript & Vitest CI | Evolve studio chrome without breaking E2E selectors or purity ratchets | Formal 4px token system, pure `staffArrangePolicy.ts`, 100% E2E backward compatibility |

### North-Star Measurable Exit Criteria

1. **Formal Spacing & Layout Token System (`check:spacing-and-layout-token-system`):** `tokens.css` defines the full 4px spacing scale, radii, z-index ladder, typography scale, and workspace geometry tokens, while `editor.css` uses `var(--space-*)` at least 20 times with zero external CDN font URLs.
2. **Arrange Left Dock & Right Tabbed Inspector (`check:parts-divisi-and-grouped-palettes-contracts`):** Non-test adapter modules expose all eight required `data-testid` contracts (`arrange-left-dock`, `dock-tab-parts`, `dock-tab-notation`, `part-split-divisi-btn`, `add-part-picker`, `arrange-right-inspector`, `inspector-tab-rules`, `inspector-tab-sound`) with complete interactive wiring and Rehearse 0-node isolation.
3. **Grouped Chrome & Strict Backward Compatibility:** `.jiwa-header` stays `<= 40px` tall with exact `6` `.jiwa-header-control` groups; File Menu, `Cmd+K`, and `?` modal display task-grouped headings without altering existing button labels, relative menu ordering, or `.jiwa-token-bar` chip indices.
4. **Green Verification Gate (`check:web-typecheck-and-unit-tests` & 50% Oracle):** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `domainPurity.test.ts`, `valueObjects.test.ts`, `chromeViews.test.ts`, `timbre.test.ts`, `editorShell.test.ts`, and new policy/view suites), and `./scripts/goal-arrange-ergonomics-oracle.sh` (`4/8` = `50.0%`) all pass cleanly.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The council audited `tokens.css` (68 LOC), `editor.css` (1,400 LOC), all 29 domain modules in `web/src/editor/domain/`, all chrome/rail/panel adapters in `web/src/editor/adapters/`, and live Playwright specs (`ac01`, `ac02`, `ac06`, `ac12`, `ac16`, `ac26`, `ac27`, `ac28`, `ac29`, `ac30`, `rule-packs-and-header`). The six decisions below freeze every contract and resolve **eleven concrete traps** discovered during the audit.

### Decision 1: Formal 4px Token System & Z-Index Ladder (`tokens.css`, `editor.css`)

Add all structural tokens inside `:root, :root[data-theme="indigo"]` in `web/src/styles/tokens.css` (inherited by `lilac` and `pop` moods without touching their 11 color overrides or local font stacks):

| Token Group | Frozen Variables & Values |
| :--- | :--- |
| **Spacing (4px Grid)** | `--space-0: 0px` through `--space-8: 32px` (4px increments) |
| **Border Radii** | `--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 8px`, `--radius-xl: 10px`, `--radius-card: 14px`, `--radius-pill: 999px` |
| **Z-Index Ladder** | `--z-sheet: 1`, `--z-badge: 15`, `--z-hud: 25`, `--z-dock: 30`, `--z-drawer: 32`, `--z-share-sheet: 33`, `--z-popover: 34`, `--z-strip: 35`, `--z-diff: 36`, `--z-review: 37`, `--z-dropdown: 40`, `--z-modal: 50` |
| **Typography Scale** | `--text-2xs: 10px`, `--text-xs: 11px`, `--text-sm: 12px`, `--text-base: 13px`, `--text-md: 14px`, `--text-lg: 15px`, `--text-xl: 20px`, `--text-2xl: 32px` |
| **Workspace Geometry** | `--dock-left-width: 248px`, `--dock-left-collapsed-width: 36px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm: 28px`, `--control-height-md: 34px`, `--touch-target-min: 44px` |

- **Refactoring target:** Replace raw pixel spacing, radii, and literal z-indices across header, dropdowns, workspace, score header, hero, token bar, docks, inspector, popovers, modals, and mobile rules in `editor.css`, reaching `>= 40` `var(--space-*)` usages (comfortably above the `>= 20` oracle threshold) with zero external CDN URLs.
- **Preserved visual invariants:** Keep `.jiwa-score-header` negative bottom margin (`calc(-1 * var(--space-4))`) locked to `.jiwa-sheet` gap (`var(--space-4)`), keep `--spotlight-dim: 0.28`, keep Tenor contrast rules, keep `[data-testid="share-sheet"]` as a direct child of `.jiwa-app`, and include all new dock/inspector transition classes in `@media (prefers-reduced-motion: reduce)`.

### Decision 2: Pure Domain Policy (`staffArrangePolicy.ts`), Action Gaps & LOC/ISP Ratchets

The audit uncovered strict file-size and domain-behavior traps: `editorSession.ts` sits at `472/500` LOC (only 28 lines of headroom), `ensemblePartPolicy.ts` sits at `335/500` LOC, and `ports.ts` enforces an exact `15`-interface ISP ratchet (`<= 4` methods each).

- **New pure domain module (`web/src/editor/domain/staffArrangePolicy.ts`, ~180 LOC):** House all new pure domain logic here so `editorSession.ts` grows by `<= 12` lines (`<= 485/500`), `ensemblePartPolicy.ts` stays untouched or under `360/500`, and `ports.ts` stays untouched at exact `15` interfaces. Zero DOM, browser, WASM, `localStorage`, or adapter imports.
- **Typed action extensions (`web/src/editor/domain/actions.ts`):**
  1. Add `readonly insertAfterPartId?: string` and `readonly timbre?: PartTimbre` to `AddPart` (matching `web/src/contracts/commands.ts:151` and `pkg/core/score/command_v2.go:125` with zero `as any` casts).
  2. Add `{ readonly type: "FocusPart"; readonly partId: string }` so clicking any staff row in the Left Dock deterministically moves the cursor to that part's first staff at the current measure, clears stale selection, and syncs `timbreTargetPartId` when Timbre is open.
- **Deterministic `Split Divisi` algorithm (`staffArrangePolicy.ts`):**
  - Eligible strictly on vocal parts (`soprano`, `alto`, `tenor`, `bass` — matching Go `PartRole.IsVocal()`, excluding `melody`).
  - Strip trailing numeric or Roman ordinal (`/^(.*?)(?:\s+(?:\d+|[IVX]+))$/i`) from `sourcePart.name` and trailing suffix from `sourcePart.shortName`. Start candidate ordinal at `n = 2` and increment until neither `"${baseName} ${n}"` nor `"${shortPrefix}${n}"` collides case-insensitively with any existing part.
  - Inherit `role`, `clefs` (bounded to `1..2` staves, falling back to role default clef), optional `transpose`, and optional `timbre`, with `insertAfterPartId: sourcePart.partId`. Never pass `partId` (Go core mints `p_<N>`).
- **Grouped `+ Add Staff` catalog (`staffArrangePolicy.ts`):** Three categories 100% compliant with Go `Part.Validate()`:
  - *Choir:* Soprano (`treble`), Alto (`treble`), Tenor (`treble-8vb`), Bass (`bass`), Melody (`treble`).
  - *Keyboard:* Piano (strictly 2 clefs: `["treble", "bass"]`), Organ (`["treble", "bass"]`).
  - *Strings & Winds:* Violin (`treble`), Viola (`alto`), Cello (`bass`), Bb Clarinet (`treble`, `transpose: {-1, -2, 0}`), F Horn (`treble`, `transpose: {-4, -7, 0}`).
  - Deduplicate repeated additions (`Violin` -> `Violin 2` / `Vln 2`) using the shared ordinal helper.
- **Four critical session edge cases fixed in `editorSession.ts` via `staffArrangePolicy.ts`:**
  1. **`AddPart` `createdEventId` pollution:** Go returns the minted `PartID` (`p_<N>`) in `createdEventId`. Do not write `p_*` into `lastEnteredEventId`; instead route `p_*` to focus the newly inserted part at the current measure and clear stale selection.
  2. **Sole-part `RemovePart` guard & post-removal focus:** Block `RemovePart` when `score.parts.length <= 1` with a polite announcement (`"Cannot remove the only remaining part."`) instead of triggering an error banner. When removing a part succeeds, move focus to the surviving neighbor (`Math.min(removedIdx, nextParts.length - 1)`) if the active staff vanished, and clear dangling selection.
  3. **`RehearsalState` part reconciliation:** Reconcile `rehearsal.stagePositions`, `focusedPartId`, and `mutedPartIds` whenever part IDs change on `origin === "edit"` (preventing missing stage nodes after `AddPart` or dangling IDs after `RemovePart`).
  4. **`AddDynamic` in `NoteEntry` mode:** Fall back to `cursor.resolveEventAt(score)` or `lastEnteredEventId` when `selection === null` so Notation palette dynamic actions never silently no-op.

### Decision 3: Collapsible Arrange Left Studio Dock (`arrangeLeftDockView.ts`)

Mount `<aside class="jiwa-left-dock" data-testid="arrange-left-dock">` as the first child of `.jiwa-main`.

- **Visibility & collapse ownership:** View-local `collapsed = false`, `activeTab = "parts"`, `addPickerOpen = false` (zero `EditorSnapshot` churn). When `posture !== "arrange" || score === null`, set `root.hidden = true` and `root.replaceChildren()` (0 DOM children in Rehearse and Hero). Collapse toggle (`data-testid="arrange-left-dock-toggle"`, `aria-expanded`) toggles `.is-collapsed` (`248px` <-> `36px` slim rail) and returns focus to `.jiwa-sheet`.
- **Tab 1 — `Parts & Staves` (`data-testid="dock-tab-parts"`):**
  - Reconcile staff rows by structural signature so hover and playhead ticks never rebuild `<select>` controls or drop keyboard focus; update active highlight (`is-active`, `aria-current="true"`) in place via `EnsemblePartPolicy.resolveActivePart`.
  - **Collision-free `data-testid`s** (preserving strict-mode uniqueness against `.jiwa-token-bar`'s `part-instrument-select` and `part-transposition-select`):
    - Row container: `part-row` (`data-part-id="<id>"`)
    - Selectable header: `part-select-btn` -> dispatches `{ type: "FocusPart", partId }`
    - Inline clef select(s): `part-row-clef` (`data-staff-id="<staffId>"`, one per staff for Piano/Organ) -> `SetStaffClef`
    - Inline instrument select: `part-row-instrument` (12 canonical roles) -> `SetPartInstrument`
    - Inline transposition select: `part-row-transposition` (6 presets + custom fallback) -> `SetPartTransposition`
    - Vocal-only 1-click button: `part-split-divisi-btn` -> `AddPart` with `insertAfterPartId`
    - Undoable remove button: `part-remove-btn` (disabled when `parts.length <= 1`) -> `RemovePart`
  - Grouped `+ Add Staff` picker (`data-testid="add-part-picker"`): displays *Choir*, *Keyboard*, and *Strings & Winds* sections; clicking any item dispatches `AddPart`, closes the picker, and calls `focusCanvas()`.
- **Tab 2 — `Notation` (`data-testid="dock-tab-notation"`):** Four collapsible `<details open>` accordions with inline `<kbd>` shortcut badges matching `keyIntentPolicy.ts` and active-state styling (`aria-pressed`):

| Accordion Group | Palette Controls & Shortcut Badges |
| :--- | :--- |
| **Notes & Rhythm** | `1/1` (`6`)..`1/32` (`1`), `Beat` (`7`), `Dotted` (`.`), `Rest` (`R`), `Triplet 3:2` (`Y`), `Remove Tuplet` (`Shift+Y`), `Acciaccatura` (`/`), `Appoggiatura` (`P`), `Grace Slash` (`Shift+N`) |
| **Voices & Chords** | `V1`–`V4`, `Cycle` (`V`), `Add Voice` (`Shift+V`), `Remove Voice`, `Chord Mode` (`Q`), `+3rd`/`+5th`/`+8ve`, `Chord-Stack` (`X`), `Invert`/`Spread` (`I`/`Shift+I`/`[`/`]`), `Pedal Lock` (`Shift+P`) |
| **Expression & Lyrics** | `Staccato` (`Shift+S`), `Accent` (`U`), `Marcato` (`Shift+U`), `Tenuto` (`Shift+T`), `Fermata` (`H`), `Trill` (`Shift+R`), `Turn` (`O`), `Mordent` (`Shift+O`), `Tie` (`T`), `Slur` (`S`), `Dynamics` (`pp`..`ff`), `Cresc.`/`Dim.`, `Lyrics` (`L`), `Mini-DSL` (`` ` ``) |
| **Bars & Repeats** | `Append Bar` (`Cmd+B`), `Delete Bar` (`Cmd+⌫`), `Repeat |:` (`{`), `Repeat :|` (`}`), `Cycle Volta` (`;`), `Clear Volta` (`Shift+L`), `Cycle Barline` (`'`), `Double ||`, `Final |]` |

  Every Notation button calls `focusCanvas()` after dispatching, **except** `Lyrics` and `Mini-DSL` which intentionally move focus into `MiniDslStrip`.

### Decision 4: Unified Right Tabbed Inspector & Dual-Posture Timbre Hosting (`arrangeRightInspectorView.ts`)

Audit of `ac12`, `ac27`, and `rule-packs-and-header` surfaced two non-negotiable compatibility contracts:
1. `rule-packs-and-header.spec.ts:63-65` asserts `.jiwa-linter-rail` stays attached in Rehearse with `hidden = true` and `el.children.length === 0`.
2. `ac27-customizable-playback-timbre.spec.ts:90-115` opens `[data-testid="timbre-panel"]` in Arrange, switches to **Rehearse** mid-playback, and keeps editing timbre presets and sliders in Rehearse until closing with `Escape`.

- **Single source of truth (`snap.timbrePanelOpen`):** Mount `<aside class="jiwa-right-inspector" data-testid="arrange-right-inspector">` as the third child of `.jiwa-main`.
  - `timbrePanelOpen === false` (default): `Rules & Lint` (`data-testid="inspector-tab-rules"`) active; `rulesSlot` visible, `soundSlot` hidden.
  - `timbrePanelOpen === true`: `Sound & Timbre` (`data-testid="inspector-tab-sound"`) active; `rulesSlot` hidden, `soundSlot` visible.
  - Clicking `inspector-tab-sound` dispatches `{ type: "ToggleTimbrePanel", open: true, partId: activePartId }` (syncing the active inspected part — resolving the `TimbrePolicy` selection mismatch). Clicking `inspector-tab-rules` dispatches `{ type: "CloseTimbrePanel" }` + `focusCanvas()`.
  - Header `[data-testid="timbre-trigger"]` continues dispatching `{ type: "ToggleTimbrePanel" }`, seamlessly switching tabs in Arrange and opening the floating drawer in Rehearse.
- **Dual-posture hosting & standalone preservation:**
  - Keep `ChoralLinterRailView` and `TimbrePanelView` 100% standalone-compatible so existing unit tests in `chromeViews.test.ts` and `timbre.test.ts` pass unchanged.
  - **In Arrange (`posture === "arrange" && score !== null`):** Inspector is visible (`280px` in-flow). `linterRail.root` renders inside `rulesSlot` with `.jiwa-linter-rail--embedded` (full width, no duplicate border). `timbrePanel.root` reparents into `soundSlot` (only when parent changes, never on tick/hover) with `.jiwa-timbre-panel--docked` (`position: static; width: 100%; border: none; box-shadow: none;`), eliminating floating drawer overlap completely.
  - **In Rehearse or Hero (`posture !== "arrange" || score === null`):** Inspector sets `root.hidden = true` and hides its tab bar. `linterRail.root` remains attached inside hidden `inspector.root`, and `linterRail.render(snap)` sets `hidden = true` + `replaceChildren()` (`children.length === 0`). `timbrePanel.root` reparents back to `.jiwa-app` without `.jiwa-timbre-panel--docked`: hidden (0 visible nodes) by default, and floating cleanly at `z-index: var(--z-drawer)` whenever `timbrePanelOpen === true` (`ac27` green).

### Decision 5: Grouped Top Chrome, `Cmd+K` Palette & `?` Modal (Zero Legacy Regression)

- **Header budget locked:** Keep `.jiwa-header` height `<= 40px` (`36px`) and **exact `6`** `.jiwa-header-control` groups (`chromeViews.test.ts:753`). Never add a 7th control group for dock toggles.
- **`jiwa ▾` File Menu (`chromeHeaderView.ts`):** Insert non-`<button>` section labels (`<div class="jiwa-dropdown-section-label" role="presentation">`) dividing existing buttons into **New Score**, **Open & Import**, **Export**, and **View & History**. Preserve every existing button label, `data-testid`, and exact relative `<button>` order (`SSAATTBB` immediately after `SATB`, `String Quartet` and `Clarinet + Piano` immediately after `Single Melody`).
- **`Cmd+K` Command Palette (`commandPaletteView.ts`):** Assign every `PaletteItem` a task category (*Score & File*, *Parts & Instruments*, *Voices & Chords*, *Expression & Rhythm*, *Bars & Repeats*, *Sound & AI*). Preserve verbatim labels and substring filtering so pressing `Enter` clicks the first matching `<button>`; render `<div class="jiwa-palette-group-heading">` only for categories with at least one visible match.
- **`?` Keyboard Shortcuts Modal (`shortcutModalView.ts`):** Organize all 25 existing shortcut rows verbatim under four task headings (*Notes & Rhythm*, *Voices, Chords & Voicing*, *Expression, Lyrics & Bars*, *Navigation, Rehearse & Transport*).
- **`.jiwa-token-bar` untouched:** Keep exact `6` `button.jiwa-token-chip` controls (index `3` = meter) and exact `3` `select.jiwa-token-chip` controls (`clefSelect`, `part-instrument-select`, `part-transposition-select`) so `ac01`, `ac02`, `ac16`, `ac26`, and `chromeViews.test.ts` pass with zero regressions.

### Decision 6: 4-Zone Desktop Geometry & Mobile Rehearse Sanctuary

- **Desktop `1440×900` (and `1280×800`):** `.jiwa-main` runs `display: flex; min-height: 0; min-width: 0;` with `[ArrangeLeftDock (248px or 36px), Workspace (flex: 1 1 0%; min-width: 0; padding: var(--space-4) var(--sheet-gutter) 96px), ArrangeRightInspector (280px)]`. Workspace receives `912px` at `1440×900` (`1124px` when Left Dock is collapsed) and `752px` at `1280×800`, with zero bounding-box overlap.
- **Narrow & Mobile (`<= 1024px` and `390×844`):** Unify the existing `1023px` media query to `max-width: 1024px` so Left Dock and Right Inspector leave flex flow (`display: none`) and `.jiwa-workspace` takes `100%` width. At `<= 767px` (`390×844`), Rehearse mode renders zero Arrange dock/inspector nodes, preserves `var(--touch-target-min)` (`44px`) tap targets, keeps `scrollWidth - clientWidth <= 1`, and keeps `.jiwa-share-sheet` height `<= 784px`.

---

## 3. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `web-tokens-and-arrange-domain` | Define 4px spacing, radius, z-index, type, and layout tokens across `tokens.css` and `editor.css` |
| **US-2** | **P0** | `web-tokens-and-arrange-domain` | Support typed adjacent `AddPart`, `FocusPart`, divisi naming, staff catalog, and safe removal in pure domain |
| **US-3** | **P0** | `web-arrange-dock-inspector-chrome` | Provide collapsible Arrange Left Dock with live `Parts & Staves`, 1-click `Split Divisi`, and `+ Add Staff` |
| **US-4** | **P0** | `web-arrange-dock-inspector-chrome` | Provide discoverable `Notation` accordions with shortcut badges and active-state feedback |
| **US-5** | **P0** | `web-arrange-dock-inspector-chrome` | Unify `Rules & Lint` and `Sound & Timbre` in Right Tabbed Inspector with zero collision and Rehearse airgap |
| **US-6** | **P0** | `web-arrange-dock-inspector-chrome` | Group `jiwa ▾` File Menu, `Cmd+K` Command Palette, and `?` Shortcuts modal without breaking legacy tests |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass/fail and forms the independent verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

### Wave 1 — Spacing Token System & Pure Arrange Domain (`web-tokens-and-arrange-domain`)

- **AC-1 (US-1 — Complete CSS Token Contract & Zero CDN URLs):** `web/src/styles/tokens.css` defines `--space-0` through `--space-8`, `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-pill`, `--z-sheet`, `--z-dock`, `--z-dropdown`, `--z-modal`, `--text-xs` through `--text-lg`, `--dock-left-width: 248px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm`, `--control-height-md`, and `--touch-target-min: 44px`. `web/src/styles/editor.css` contains `>= 20` `var(--space-[0-9]+)` references, sets `min-width: 0` on `.jiwa-workspace`, uses `var(--z-*)` on layered chrome, preserves all `lilac`/`pop` mood overrides and `prefers-reduced-motion` guards, and contains zero `fonts.googleapis.com` or `fonts.gstatic.com` URLs.
- **AC-2 (US-2 — Typed `AddPart` Forwarding & `FocusPart` Action):** `web/src/editor/domain/actions.ts` includes optional `insertAfterPartId?: string` and `timbre?: PartTimbre` on `AddPart`, plus `{ type: "FocusPart"; partId: string }`. Dispatching `AddPart` with `insertAfterPartId` forwards the field directly to the Go core command with zero `as any` casts, focuses the newly minted part (`p_*`) without polluting `lastEnteredEventId`, clears stale selection, and reconciles `RehearsalState`.
- **AC-3 (US-2 — Pure `staffArrangePolicy.ts` Divisi Naming & `+ Add Staff` Catalog):** `web/src/editor/domain/staffArrangePolicy.ts` implements pure vocal eligibility (`soprano|alto|tenor|bass` only), deterministic divisi sibling naming (`Soprano` -> `Soprano 2`/`S2`, repeated split -> `Soprano 3`/`S3`, `Soprano I` -> `Soprano 2`/`S2`, inheriting role, clefs, transpose, timbre, and `insertAfterPartId`), and the 3-group `+ Add Staff` catalog (*Choir*, *Keyboard* with 2-clef Piano and Organ, *Strings & Winds* with Bb Clarinet `(-1,-2,0)` and F Horn `(-4,-7,0)`).
- **AC-4 (US-2 — Sole-Part Removal Guard, Focus Recovery & `AddDynamic` Fallback):** Attempting `RemovePart` when `score.parts.length <= 1` is blocked cleanly in `EditorSession` with a polite announcement and zero error banner; removing a part when `parts.length > 1` moves focus to an adjacent surviving part if the active staff was removed, clears dangling selection, and cleans deleted `partId`s from `RehearsalState`. Dispatching `AddDynamic` in `NoteEntry` mode (`selection === null`) resolves the cursor or `lastEnteredEventId` event instead of silently no-oping.
- **AC-5 (US-2 — Pure Domain & ISP Ratchets):** `domainPurity.test.ts` (every `web/src/editor/domain/*.ts` `<= 500` LOC, zero DOM/browser/WASM/`../adapters/` imports), `timbre.test.ts` (`localStorage` ban in domain), and `valueObjects.test.ts` (exact `15` `export interface` blocks `<= 4` methods in `ports.ts`) all pass with zero modifications to `ports.ts`.

### Wave 2 — Arrange Left Dock, Right Inspector & Grouped Chrome (`web-arrange-dock-inspector-chrome`)

- **AC-6 (US-3 — Collapsible Left Dock `Parts & Staves` Tab):** `ArrangeLeftDockView` (`data-testid="arrange-left-dock"`) mounts in `.jiwa-main` before `.jiwa-workspace`, collapses/expands via `arrange-left-dock-toggle` (`aria-expanded`), and exposes `dock-tab-parts` listing every score part in order. Each `part-row` highlights the active part, lets users click `part-select-btn` (`FocusPart`), edit inline `part-row-clef` (`SetStaffClef` per staff), `part-row-instrument` (`SetPartInstrument`), and `part-row-transposition` (`SetPartTransposition`), click `part-split-divisi-btn` on vocal parts (`AddPart` with `insertAfterPartId`), open grouped `add-part-picker` (*Choir*, *Keyboard*, *Strings & Winds*), and click `part-remove-btn` (disabled when `parts.length <= 1`). Structural signature reconciliation preserves `<select>` focus across playhead/hover updates.
- **AC-7 (US-4 — Left Dock `Notation` Accordions & Shortcut Badges):** Switching to `dock-tab-notation` renders four collapsible `<details>` groups (*Notes & Rhythm*, *Voices & Chords*, *Expression & Lyrics*, *Bars & Repeats*) with inline `<kbd>` shortcut badges matching `keyIntentPolicy.ts`. Clicking each action dispatches the exact corresponding `EditorAction`, reflects active state (`aria-pressed` for duration, dot, voice slot, chord mode, chord-stack, pedal lock, expressions, and repeats), and restores focus to `.jiwa-sheet` (except `Lyrics` and `Mini-DSL`, which focus `MiniDslStrip`).
- **AC-8 (US-5 — Unified Right Tabbed Inspector & Dual-Posture Timbre Contract):** `ArrangeRightInspectorView` (`data-testid="arrange-right-inspector"`) mounts in `.jiwa-main` after `.jiwa-workspace` and exposes `inspector-tab-rules` (default active when `!snap.timbrePanelOpen`, hosting embedded `ChoralLinterRailView`) and `inspector-tab-sound` (active when `snap.timbrePanelOpen`, hosting in-flow docked `TimbrePanelView` with zero floating overlap). Clicking `inspector-tab-sound` dispatches `ToggleTimbrePanel` targeting the active part; clicking `inspector-tab-rules` dispatches `CloseTimbrePanel`; clicking header `timbre-trigger` toggles tabs seamlessly in Arrange.
- **AC-9 (US-3..US-5 — Rehearse 0-Node Airgap & `ac12`/`ac27` Preservation):** Switching to Rehearse or Hero hides `arrange-left-dock` with `0` DOM children, hides `arrange-right-inspector`, keeps `.jiwa-linter-rail` attached with `hidden = true` and `children.length === 0`, and reparents `timbre-panel` back to `.jiwa-app` (hidden when `timbrePanelOpen === false`; floating and interactive when `timbrePanelOpen === true`, matching `ac27`). Standalone unit tests for `ChoralLinterRailView` and `TimbrePanelView` continue to pass unchanged.
- **AC-10 (US-6 — Grouped Chrome, `Cmd+K` & `?` Modal with Header/Token-Bar Lock):** `.jiwa-header` remains `<= 40px` tall with exact `6` `.jiwa-header-control` groups. `jiwa ▾` File Menu groups buttons under *New Score*, *Open & Import*, *Export*, and *View & History* without altering existing button text, `data-testid`s, or relative button ordering. `Cmd+K` Command Palette renders category headings only for non-empty filtered groups while preserving Enter-to-run on the first button. `?` Shortcuts modal groups all 25 rows under 4 task sections. `.jiwa-token-bar` retains exact `6` `button.jiwa-token-chip` and exact `3` `select.jiwa-token-chip` controls.

### Cross-Cutting Verification & Oracle Advancement

- **AC-11 (All — Unit Test Coverage & Typecheck):** New unit test suites (`staffArrangePolicy.test.ts` and `arrangeErgonomicsViews.test.ts`) plus updated `chromeViews.test.ts` and `editorShell.test.ts` cover divisi sibling naming, grouped staff catalog, sole-part guard, Left Dock collapse/tabs/palettes, Right Inspector tab sync, dual-posture Timbre reparenting, Rehearse 0-node airgap, and grouped menus. `npm --prefix web run typecheck` and `npm --prefix web run test` pass with zero errors.
- **AC-12 (All — Oracle Advancement & Protected Path Guardrails):** `./scripts/goal-arrange-ergonomics-oracle.sh` passes all four Epic 1–2 checks (`check:go-core-adjacent-add-part-and-zero-regression`, `check:spacing-and-layout-token-system`, `check:parts-divisi-and-grouped-palettes-contracts`, `check:web-typecheck-and-unit-tests`) achieving `4/8` (`BIZWF_ORACLE_METRIC=50.0`), with zero modifications to `pkg/core/**`, `cmd/**`, `web/src/editor/adapters/agentBridgeModalView.ts`, `web/e2e/**`, or any forbidden/protected path.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Wave Plan

| Domain Slice | Wave | Owned Paths | Key Deliverables |
| :--- | :---: | :--- | :--- |
| **`web-tokens-and-arrange-domain`** | Wave 1 | `web/src/styles/{tokens,editor}.css`, `web/src/editor/domain/{actions,staffArrangePolicy,editorSession,rehearsalState}.ts`, `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` | 4px CSS token system, `>= 20` `var(--space-*)`, 4-zone CSS layout, `AddPart` forwarding, `FocusPart`, divisi/catalog policy, session guards |
| **`web-arrange-dock-inspector-chrome`** | Wave 2 | `web/src/editor/adapters/{arrangeLeftDockView,arrangeRightInspectorView,choralLinterRailView,timbrePanelView,chromeHeaderView,commandPaletteView,shortcutModalView,editorShell}.ts`, adapter & shell `__tests__/**` | Collapsible Left Dock, unified Right Inspector + dual-posture Timbre, grouped File/Cmd+K/? chrome, Rehearse airgap, unit tests |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `scripts/goal-arrange-ergonomics-oracle.sh` | `4/8` checks (`50.0%`) | All 4 Epic 1–2 checks green |
| **CSS Tokens** | `var(--space-*)` usages in `editor.css` | `>= 40` usages, `0` CDN URLs | `>= 20` usages, `0` CDN URLs |
| **Domain Purity** | `web/src/editor/domain/*.ts` LOC & ISP | `editorSession.ts <= 485` LOC | `<= 500` LOC, exact `15` ports |
| **Desktop & Mobile** | Header height, control groups, `390×844` overflow | `36px`, `6` groups, `0px` overflow | `<= 40px`, `<= 6` groups, `<= 1px` |
| **Performance** | Cold boot (`Gate #2`) & reduced motion | `< 300ms`, `0s` reduced-motion | Zero hover/tick DOM rebuilds |

### Build-vs-Buy & 12-Factor App Constraints

- **Zero external UI libraries or CDN dependencies:** Build the collapsible Left Dock, native `<details>` Notation accordions, Right Tabbed Inspector, and grouped menus using plain TypeScript DOM adapters and local CSS custom properties so bundle size, cold boot (`< 300ms`), and offline-first guarantees stay intact.
- **Strict Option B separation:** Keep musical AST mutations exclusively inside `pkg/core` (zero Go core edits required in Epic 2; Go already supports `AddPartCommand.InsertAfterPartID`); all Web UI controls dispatch typed `EditorAction`s through `EditorSession`.
- **Stateless & reproducible:** Zero backend state or network calls; dock collapse and tab focus stay ephemeral UI state while score state remains canonical in `pkg/core`.

### Explicit Out-of-Scope Guardrails (Deferred to Epics 3–4)

- Redesigning `web/src/editor/adapters/agentBridgeModalView.ts` (removing copy-paste prompt UI and adding the 2-tab BYOK / MCP onboarding tutorial — Epic 3 of 4).
- Authoring `web/e2e/arrange-ergonomics-and-mcp.spec.ts` Playwright E2E suite (Epic 4 of 4).
- Any edits to `pkg/core/**`, `cmd/**`, `web/src/editor/domain/ports.ts`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
