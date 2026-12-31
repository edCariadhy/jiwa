# Formal Spacing Token System, Arrange Left Dock (Parts/Divisi/Notation), Right Tabbed Inspector & Grouped Chrome

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, `.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`, Vertical Epic 2 of 4)  
> **Workflow Track:** `--type swe` (multi-domain frontend architecture spanning CSS spacing/layout design tokens `web/src/styles/**`, pure editor domain actions & divisi/staff policies `web/src/editor/domain/**`, Arrange-only Left Dock, Right Tabbed Inspector, and grouped chrome/modal adapters `web/src/editor/adapters/**`, plus unit tests)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: false`

- **Goal:** `arrange-studio-ergonomics-and-mcp-onboarding` (`.bizwf/goals/arrange-studio-ergonomics-and-mcp-onboarding/charter.md`)
- **Rationale:** Establishes the foundational 4px spacing/layout CSS token system and the 4-zone Arrange Studio ergonomics (collapsible Left Dock with Parts/Divisi + Notation palettes, unified Right Tabbed Inspector for Rules & Sound, and grouped top chrome/modals) on top of the completed adjacent AddPart Go core contract, advancing the oracle from 2/8 (25%) to 4/8 (50%) and preparing clean layout tokens for the subsequent Agent Studio / MCP Onboarding epic and final Playwright E2E epic within the 4-epic budget.

## Target Paths

- `web/src/styles/tokens.css`
- `web/src/styles/editor.css`
- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/domain/ensemblePartPolicy.ts`
- `web/src/editor/adapters/arrangeLeftDockView.ts`
- `web/src/editor/adapters/arrangeRightInspectorView.ts`
- `web/src/editor/adapters/choralLinterRailView.ts`
- `web/src/editor/adapters/timbrePanelView.ts`
- `web/src/editor/adapters/chromeHeaderView.ts`
- `web/src/editor/adapters/commandPaletteView.ts`
- `web/src/editor/adapters/shortcutModalView.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/editor/adapters/__tests__/chromeViews.test.ts`
- `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
- `web/src/editor/__tests__/editorShell.test.ts`
- `docs/epics/spacing-tokens-and-arrange-dock-inspector/**`

## Verification Criteria

- `web/src/styles/tokens.css` defines `--space-0`..`--space-8`, `--radius-sm`/`--radius-md`/`--radius-lg`/`--radius-pill`, `--z-sheet`/`--z-dock`/`--z-dropdown`/`--z-modal`, `--text-xs`..`--text-lg`, `--dock-left-width`, `--inspector-right-width`, `--sheet-gutter`, `--control-height-sm`/`--control-height-md`, and `--touch-target-min`, and `web/src/styles/editor.css` uses `var(--space-*)` >= 20 times with zero external CDN font URLs.
- Arrange Left Dock (`data-testid="arrange-left-dock"`, collapsible, Arrange-only) provides Tab 1 `Parts & Staves` (`dock-tab-parts`) with live ordered staff list, inline clef/instrument/transposition controls, 1-click `Split Divisi` (`part-split-divisi-btn`) calling `AddPart` with `insertAfterPartId`, grouped `+ Add Staff` picker (`add-part-picker`: Choir, Keyboard, Strings & Winds), and undoable `Remove`, plus Tab 2 `Notation` (`dock-tab-notation`) with collapsible accordions and shortcut badges (*Notes & Rhythm*, *Voices & Chords*, *Expression & Lyrics*, *Bars & Repeats*).
- Arrange Right Tabbed Inspector (`data-testid="arrange-right-inspector"`, Arrange-only) unifies `Rules & Lint` (`inspector-tab-rules`) and `Sound & Timbre` (`inspector-tab-sound`) without colliding drawers while preserving Rehearse 0-node airgap and keeping `.jiwa-header` <= 40px with <= 6 `.jiwa-header-control` groups.
- Top File Menu, `Cmd+K` Command Palette, and `?` Keyboard Shortcuts modal organize actions under clear task groupings without regressing existing controls or the 15-interface ISP invariant in `web/src/editor/domain/ports.ts`.
- `npm --prefix web run typecheck` and `npm --prefix web run test` pass cleanly, and `./scripts/goal-arrange-ergonomics-oracle.sh` passes `check:go-core-adjacent-add-part-and-zero-regression`, `check:spacing-and-layout-token-system`, `check:parts-divisi-and-grouped-palettes-contracts`, and `check:web-typecheck-and-unit-tests` (4/8 = 50.0%).

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/score/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
Epic 1 (`go-core-adjacent-add-part-and-zero-regression`, PR #101) shipped optional `InsertAfterPartID` (`insertAfterPartId`) on `AddPartCommand` in Go core and `web/src/contracts/commands.ts`, bringing `./scripts/goal-arrange-ergonomics-oracle.sh` to `2/8` (`25.0%`). However, `jiwa`'s Arrange posture remains fragmented and difficult to navigate without memorizing shortcuts:
1. **Ad-Hoc Spacing & Layout Constants:** `web/src/styles/tokens.css` defines color and font variables only; `web/src/styles/editor.css` (1,400 LOC) scatters raw pixel paddings, gaps, radii, and z-indices (`0` `var(--space-*)` usages), causing inconsistent visual rhythm and drawer collisions.
2. **No Discoverable Parts/Divisi or Notation Palettes:** Arrangers have no live staff list for inline clef/instrument/transposition edits, no 1-click **Split Divisi** button wired to `AddPart.insertAfterPartId`, no grouped **+ Add Staff** picker, and no discoverable Notation palette exposing durations, voices/chords, expressions/lyrics, and bars/repeats alongside their keyboard shortcuts.
3. **Colliding Right-Side Drawers:** `ChoralLinterRailView` sits in `.jiwa-main` while `TimbrePanelView` floats as a separate fixed drawer, visually colliding on desktop viewports instead of sharing one unified right-hand inspector rail.
4. **Unstructured Navigation Lists:** The `jiwa ▾` File Menu, `Cmd+K` Command Palette, and `?` Keyboard Shortcuts modal render flat ungrouped lists, increasing scan friction as features grow.

### Target Outcome & Measurable Exit Criteria
Deliver the **4px Spacing & Layout Token System**, **4-Zone Arrange Studio Layout** (collapsible Left Dock + centered Sheet + unified Right Tabbed Inspector), and **Grouped Chrome/Navigation Menus** while preserving 100% of existing E2E/unit contracts and keeping Rehearse posture (`1440×900` and `390×844`) a zero-node sanctuary, advancing `./scripts/goal-arrange-ergonomics-oracle.sh` from **`2/8` (`25.0%`) to `4/8` (`50.0%`)**.

- **Measurable Exit Criteria:**
  1. **Spacing & Layout Token System (`check:spacing-and-layout-token-system`):** `web/src/styles/tokens.css` defines `--space-0`..`--space-8` (4px scale), `--radius-sm`/`--radius-md`/`--radius-lg`/`--radius-pill`, `--z-sheet`/`--z-dock`/`--z-dropdown`/`--z-modal`, `--text-xs`..`--text-lg`, `--dock-left-width: 248px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm`/`--control-height-md`, and `--touch-target-min: 44px`. `web/src/styles/editor.css` consumes `var(--space-*)` `>= 20` times with zero external CDN font URLs.
  2. **Arrange Left Studio Dock (`check:parts-divisi-and-grouped-palettes-contracts`):** Collapsible Arrange-only `[data-testid="arrange-left-dock"]` (0 visible nodes in Rehearse) exposes:
     - **Tab 1 — `Parts & Staves` (`[data-testid="dock-tab-parts"]`):** Live ordered staff list highlighting the active part, inline clef (`SetStaffClef`), instrument (`SetPartInstrument`), and transposition (`SetPartTransposition`) controls, 1-click **`Split Divisi`** (`[data-testid="part-split-divisi-btn"]`) on vocal parts dispatching `AddPart` with `insertAfterPartId` and deterministic sibling naming (`Soprano 2`, `Alto 2`, `Tenor 2`, `Bass 2`, incrementing if already taken), grouped **`+ Add Staff`** picker (`[data-testid="add-part-picker"]`: *Choir*, *Keyboard*, *Strings & Winds*), and undoable `Remove` (`RemovePart`, disabled when `parts.length <= 1`).
     - **Tab 2 — `Notation` (`[data-testid="dock-tab-notation"]`):** Collapsible accordion groups with inline shortcut badges covering *Notes & Rhythm* (durations `1/1`..`1/32`, dot, rest, triplet, grace notes), *Voices & Chords* (`V1`..`V4`, add/remove voice, chord mode `Q`, chord-stack `X`, voicing invert/spread), *Expression & Lyrics* (articulations, fermata, ornaments, lyrics `L`), and *Bars & Repeats* (append measure, repeats, voltas, barlines).
  3. **Arrange Right Tabbed Inspector (`check:parts-divisi-and-grouped-palettes-contracts`):** Arrange-only `[data-testid="arrange-right-inspector"]` unifies **`Rules & Lint`** (`[data-testid="inspector-tab-rules"]`, default active tab hosting `ChoralLinterRailView`) and **`Sound & Timbre`** (`[data-testid="inspector-tab-sound"]`, hosting `TimbrePanelView` in-flow with zero floating collision). Clicking header `[data-testid="timbre-trigger"]` activates `Sound & Timbre` so `[data-testid="timbre-panel"]` is visible; switching to Rehearse hides the entire inspector and leaves `0` DOM children in `.jiwa-linter-rail` and `[data-testid="timbre-panel"]` hidden.
  4. **Grouped Chrome & Navigation:** `.jiwa-header` remains `<= 40px` tall with `<= 6` `.jiwa-header-control` groups. `jiwa ▾` File Menu (*New Score*, *Open & Import*, *Export*, *View & History*), `Cmd+K` Command Palette (categorized headings), and `?` Keyboard Shortcuts modal (task-grouped sections) display clear section headers while keeping all existing button labels, `data-testid`s, and keyboard behaviors intact.
  5. **Verification Gate (`check:web-typecheck-and-unit-tests`):** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `domainPurity.test.ts`, `valueObjects.test.ts` 15-interface ISP check, and new `arrangeErgonomicsViews.test.ts`), and `./scripts/goal-arrange-ergonomics-oracle.sh` (`4/8 = 50.0%`) all pass cleanly.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`--type swe`**: Multi-domain frontend architecture spanning CSS token architecture (`web/src/styles/**`), pure domain actions/policies (`web/src/editor/domain/**`), multiple UI view adapters & shell composition (`web/src/editor/adapters/**`), and unit tests.
- **`dev_needed: true` | `fe_needed: true`**: Delivers core interactive studio UI, CSS layout system, and DOM adapters.
- **`state_diagram_needed: false`**: Deliberate opt-out to avoid diagram theater. Every mutation (`AddPart`, `RemovePart`, `SetStaffClef`, `SetPartInstrument`, `SetPartTransposition`, `ToggleTimbrePanel`, `SetPosture`) is a synchronous command already modeled in `EditorSession`; there are no async validation pipelines, multi-step approval gates, or rollback lifecycles introduced in this epic.

### Anti-Agreement Challenges & Zero-Code Falsification Findings
A zero-code audit of `web/src/styles/{tokens,editor}.css`, `web/src/editor/domain/{actions,editorSession,ensemblePartPolicy,ports}.ts`, `web/src/editor/domain/__tests__/{domainPurity,valueObjects}.test.ts`, `web/src/editor/adapters/{editorShell,chromeHeaderView,choralLinterRailView,timbrePanelView,commandPaletteView,shortcutModalView}.ts`, and existing Playwright specs (`ac01`, `ac06`, `ac12`, `ac16`, `ac26`, `ac27`, `rule-packs-and-header`) surfaced **eight concrete engineering traps**:

1. **`AddPart` Action Missing `insertAfterPartId` (`web/src/editor/domain/actions.ts:190`):**
   - *Empirical finding:* `pkg/core/score/command_v2.go:133` and `web/src/contracts/commands.ts:151` already declare `insertAfterPartId?: string`, and `editorSession.ts:359` forwards `AddPart` directly as a `Command` — but `EditorAction`'s `AddPart` union variant in `actions.ts:190` omits `insertAfterPartId?: string` (and `timbre?: PartTimbre`).
   - *Decision:* Add `readonly insertAfterPartId?: string` to `AddPart` in `web/src/editor/domain/actions.ts` so `Split Divisi` dispatches a strongly-typed `AddPart` action with zero `as any` casts and zero Go core edits.
2. **`editorSession.ts` 471 / 500 LOC Ceiling & Domain Purity Gate (`domainPurity.test.ts`):**
   - *Empirical finding:* `web/src/editor/domain/editorSession.ts` is **471 LOC** (only **29 lines** below the hard `500 LOC` per-file ratchet enforced by `domainPurity.test.ts`), while `ensemblePartPolicy.ts` is **334 LOC** (`166` lines headroom).
   - *Decision:* Keep all new pure domain logic (divisi sibling naming/clef derivation, grouped `+ Add Staff` catalog templates, vocal-part eligibility) inside `ensemblePartPolicy.ts` (or a dedicated pure policy module `< 350 LOC`) and avoid bloating `editorSession.ts` or adding unnecessary `EditorSnapshot` fields that would churn existing test fixtures.
3. **Exact 15-Interface ISP Ratchet (`web/src/editor/domain/ports.ts` & `valueObjects.test.ts`):**
   - *Empirical finding:* `valueObjects.test.ts` strictly enforces **exactly `15`** `export interface` blocks (`<= 4` methods each) in `web/src/editor/domain/ports.ts`.
   - *Decision:* Do not add new `export interface` declarations to `ports.ts` (no new ports are required for this epic; any helper type uses `export type`).
4. **Right Inspector Backward Compatibility with Existing E2E & Unit Tests (`ac12`, `ac27`, `rule-packs-and-header`):**
   - *Empirical finding:*
     - `ac12-linter-overlay.spec.ts` and `rule-packs-and-header.spec.ts` expect `.jiwa-linter-rail` and `[data-testid="rule-pack-select"]` to be immediately visible upon entering Arrange posture, and `.jiwa-linter-rail` to be hidden with `el.children.length === 0` in Rehearse posture.
     - `ac27-customizable-playback-timbre.spec.ts` clicks `[data-testid="timbre-trigger"]` and asserts `[data-testid="timbre-panel"]` becomes visible, then asserts `[data-testid="timbre-panel"]` is hidden in Rehearse or when closed.
   - *Decision:* Embed `ChoralLinterRailView` (default active tab `Rules & Lint`) and `TimbrePanelView` (tab `Sound & Timbre`, styled in-flow instead of floating `position: fixed`) inside `ArrangeRightInspectorView`, using `snap.timbrePanelOpen` as the single source of truth for the active tab (`false` → `Rules & Lint`, `true` → `Sound & Timbre`). Clicking `inspector-tab-sound` dispatches `{ type: "ToggleTimbrePanel", open: true }`; clicking `inspector-tab-rules` dispatches `{ type: "CloseTimbrePanel" }`. This eliminates drawer collision, requires zero new `EditorSnapshot` fields, and preserves 100% of `ac12`, `ac27`, and `rule-packs-and-header` assertions.
5. **Deterministic Divisi Sibling Naming & Sole-Part Removal Guard (`ensemblePartPolicy.ts`, `command_v2.go:139`):**
   - *Empirical finding:* Go core's `RemovePartCommand` rejects removing the sole remaining part, and repeatedly clicking `Split Divisi` on `Soprano` would create duplicate `"Soprano 2"` labels if hardcoded.
   - *Decision:* Compute the next unused ordinal deterministically in pure domain logic (`Soprano` → `Soprano 2` / `S2`, then `Soprano 3` / `S3`, inheriting parent role and primary clef) and disable the `Remove` button when `score.parts.length <= 1`.
6. **Chrome Detox Header Budget (`<= 40px`, `<= 6` Groups) & `.jiwa-token-bar` Chip-Index Preservation:**
   - *Empirical finding:* `chromeViews.test.ts:753` asserts `.jiwa-header-control` count is **exactly `6`**, and `ac01`, `ac02`, `ac16`, `ac26` query `.jiwa-token-bar button.jiwa-token-chip` by index (`nth(3)`).
   - *Decision:* Keep `.jiwa-header` at `6` `.jiwa-header-control` groups and `<= 40px` height; add section headings inside `jiwa ▾` File Menu, `Cmd+K` Command Palette, and `?` Keyboard Shortcuts modal without removing any existing menu item, `data-testid`, or altering `.jiwa-token-bar` chip order.
7. **Zero-Overlap 4-Zone Flex Geometry & Mobile Rehearse Sanctuary (`1440×900` & `390×844`):**
   - *Empirical finding:* `.jiwa-main` is currently `display: flex` with `.jiwa-workspace` (`flex: 1`) + `.jiwa-linter-rail`. Adding a `248px` Left Dock and `280px` Right Inspector leaves `912px` for `.jiwa-workspace` at `1440×900`, which can overflow horizontally unless `.jiwa-workspace` sets `min-width: 0`.
   - *Decision:* Mount `ArrangeLeftDockView`, `.jiwa-workspace` (`flex: 1; min-width: 0`), and `ArrangeRightInspectorView` in `.jiwa-main` using `--dock-left-width: 248px`, `--inspector-right-width: 280px`, and `--sheet-gutter: var(--space-6)`. In Rehearse posture (both desktop and `390×844` mobile), both docks are hidden with `0` visible nodes so Rehearse remains an uncluttered sanctuary.
8. **Zero External CDN Font URLs & Token Audit (`goal-arrange-ergonomics-oracle.sh:115`):**
   - *Empirical finding:* `check:spacing-and-layout-token-system` fails on any `fonts.googleapis.com` / `fonts.gstatic.com` URL and requires `>= 20` `var(--space-[0-9]+)` matches in `web/src/styles/editor.css`.
   - *Decision:* Keep local system font stacks in `tokens.css` and systematically replace hardcoded spacing in `editor.css` with `var(--space-*)` tokens (`>= 20` usages across header, workspace, docks, inspector, dropdowns, and modals).

### Explicit In-Scope vs. Out-of-Scope Boundaries
- **In Scope:**
  - `web/src/styles/tokens.css` & `web/src/styles/editor.css`: Formal 4px spacing scale, radius/z-index/typography/layout tokens, zero-overlap 4-zone Arrange flex layout, and `>= 20` `var(--space-*)` usages.
  - `web/src/editor/domain/{actions,editorSession,ensemblePartPolicy}.ts`: Forward `insertAfterPartId` on `AddPart`, pure divisi sibling naming & grouped `+ Add Staff` catalog helpers (strictly `<= 500 LOC` per file, zero DOM).
  - `web/src/editor/adapters/{arrangeLeftDockView,arrangeRightInspectorView,choralLinterRailView,timbrePanelView,chromeHeaderView,commandPaletteView,shortcutModalView,editorShell}.ts`: Collapsible Left Dock (`Parts & Staves` + `Notation`), unified Right Tabbed Inspector (`Rules & Lint` + `Sound & Timbre`), grouped File Menu / Command Palette / Shortcuts modal, and Rehearse 0-node airgap.
  - `web/src/editor/adapters/__tests__/{chromeViews,arrangeErgonomicsViews}.test.ts` & `web/src/editor/__tests__/editorShell.test.ts`: Unit coverage for tokens/contracts, Left Dock parts/divisi/notation, Right Inspector tab sync & Rehearse airgap, and grouped chrome.
- **Explicitly Out of Scope (Non-Goals / Deferred to Subsequent Epics):**
  - `agentBridgeModalView.ts` 2-tab BYOK / MCP onboarding redesign (deferred to Epic 3 of 4).
  - `web/e2e/arrange-ergonomics-and-mcp.spec.ts` Playwright E2E suite (deferred to Epic 4 of 4).
  - Any modifications to `pkg/core/**`, `cmd/**`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, or `docs/ontology.cue`.

---

## Nominated Research Council Experts

```yaml
nominated_personas:
  - design-tokens-and-layout-architect    # 4px spacing/radius/z-index/layout CSS token system in tokens.css & editor.css (>=20 var(--space-*) usages, zero CDN URLs), zero-overlap 4-zone flex geometry at 1440x900, and 390x844 mobile Rehearse sanctuary preservation
  - editor-domain-and-divisi-specialist   # Pure TS AddPart insertAfterPartId forwarding in actions.ts, deterministic Split Divisi sibling naming & grouped + Add Staff catalog in ensemblePartPolicy.ts, <=500 LOC editorSession.ts ratchet, and 15-interface ISP invariant in ports.ts
  - arrange-dock-and-inspector-ux         # Collapsible Arrange Left Dock (Parts/Staves + Notation accordions), unified Right Tabbed Inspector (Rules & Lint + Sound & Timbre synced via timbrePanelOpen without breaking ac12/ac27), grouped File Menu/Cmd+K/? modal, and Rehearse 0-node airgap
```
