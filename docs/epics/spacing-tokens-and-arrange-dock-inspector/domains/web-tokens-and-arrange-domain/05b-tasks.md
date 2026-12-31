# 05b. Implementation Task DAG — `web-tokens-and-arrange-domain` (`spacing-tokens-and-arrange-dock-inspector`)

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Goal `arrange-studio-ergonomics-and-mcp-onboarding`, Vertical Epic 2 of 4)  
> **Bounded Domain:** `web-tokens-and-arrange-domain` (Wave 1 — merges onto `main` before Wave 2 `web-arrange-dock-inspector-chrome`)  
> **Specifications:** [02b-epic-prd.md](../../02b-epic-prd.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [05a-trd-ii.md](./05a-trd-ii.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Exclusive Write Scope:** `web/src/styles/tokens.css`, `web/src/styles/editor.css`, `web/src/editor/domain/actions.ts`, `web/src/editor/domain/staffArrangePolicy.ts`, `web/src/editor/domain/editorSession.ts`, `web/src/editor/domain/rehearsalState.ts`, `web/src/editor/domain/rehearsalPolicy.ts`, `web/src/editor/domain/timbrePolicy.ts`, `web/src/editor/domain/__tests__/**`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/ports.ts` (locked at exact `15` `export interface` blocks), `web/src/contracts/**`, `web/src/core-client/**`, `web/src/editor/adapters/**` (Wave 2), `web/src/editor/adapters/agentBridgeModalView.ts` (Epic 3), `web/e2e/**` (Epic 4), `pkg/core/**`, `cmd/**`, `docs/ontology.cue`, `scripts/goal-arrange-ergonomics-oracle.sh`, `scripts/install-jiwa-cli.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task ID | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`W1-01`** | Formal 4px CSS Token System & 4-Zone Studio Layout Refactor | `[]` | `web/src/styles/tokens.css` (full spacing/radius/z-index/type/geometry tokens), `web/src/styles/editor.css` (`>= 40` `var(--space-*)`, `.jiwa-workspace { min-width: 0 }`, Wave 2 dock/inspector/chrome classes, `<= 1024px` breakpoint, reduced-motion, `0` CDN URLs) (`AC-1`) |
| **`W1-02`** | Extend Typed `EditorAction` Contracts & Sync `ToggleTimbrePanel.partId` | `[]` | `web/src/editor/domain/actions.ts` (`AddPart.insertAfterPartId` & `timbre`, `FocusPart`, `ToggleTimbrePanel.partId`), `web/src/editor/domain/timbrePolicy.ts` (`+0` LOC `action.partId ?? snap.timbreTargetPartId`) (`AC-2`) |
| **`W1-03`** | Pure `StaffArrangePolicy`, `DivisiPartNameVO`, Specs & 3-Group `+ Add Staff` Catalog | `["W1-02"]` | `web/src/editor/domain/staffArrangePolicy.ts` (`~235` LOC, zero DOM) + `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` covering vocal eligibility, divisi ordinal naming, 3-group catalog, focus, part-edit reconciliation, and dynamic fallback (`AC-2`, `AC-3`, `AC-4`) |
| **`W1-04`** | Reconcile Added & Removed Parts in `RehearsalState` & `RehearsalPolicy` | `["W1-02"]` | `RehearsalState.withReconciledParts(score)` in `rehearsalState.ts` (`<= 475` LOC), edit-origin reconciliation in `rehearsalPolicy.ts`, unit tests in `rehearsalState.test.ts` & `rehearsalPolicy.test.ts` (`AC-2`, `AC-4`) |
| **`W1-05`** | Wire `EditorSession` Part Actions, Sole-Part Guard, `AddDynamic` Fallback & Focus Recovery | `["W1-03", "W1-04"]` | Thin delegations in `web/src/editor/domain/editorSession.ts` (`<= 485` LOC, `0` `as any`) + integration tests in `web/src/editor/domain/__tests__/editorSession.test.ts` (`AC-2`, `AC-4`, `AC-5`) |
| **`W1-06`** | Wave 1 Verification Gate — Typecheck, Full Tests, Purity/ISP Ratchets, Ontology & CSS Oracle | `["W1-01", "W1-05"]` | Green `typecheck`, full `vitest --run`, `domainPurity`, `valueObjects` (`15` ifaces), `timbre`, `bizwf ontology check --json`, `AC-1` CSS check + `check:spacing-and-layout-token-system`, zero protected-path diffs (`AC-1`–`AC-5`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Raw-Text Domain Purity (`domainPurity.test.ts` & `timbre.test.ts`):** Every `web/src/editor/domain/*.ts` file is scanned as raw text **including comments and string literals** for `window`, `document`, `HTMLElement`, `SVGElement`, `AudioContext`, `requestAnimationFrame`, `verovio`, `__jiwaCore`, `../adapters/`, `class Rational`, and `localStorage`, plus a hard `<= 500` split-line ceiling. Never write those tokens anywhere in domain files.
2. **Ontology Import Firewall (`docs/ontology.cue`):** Files under `web/src/editor/**` may import ONLY from `../../contracts` (and sibling `web/src/editor/domain/*` modules). Strictly `0` imports from `web/src/core-client/**`, `web/src/playback/**`, or `web/src/editor/adapters/**`.
3. **Frozen `ports.ts` & Exact `15`-Interface Ratchet:** Do NOT modify `web/src/editor/domain/ports.ts` (`valueObjects.test.ts` asserts exact `15` `export interface` blocks `<= 4` methods each).
4. **Exact Contract Field Names (`web/src/contracts/score.ts`):** `PartTranspositionDTO` uses `{ diatonic, chromatic, octaveChange }` (NOT `octave`) and `PartTimbre` uses `{ presetId, shape }` (NOT `preset`). Never use `as any` to bridge action and command types.
5. **Complexity & Richness (`coding-ontology/v1`):** Keep every function `<= 50` LOC, nesting `<= 3`, cognitive complexity `<= 15`, and positional parameters `<= 4` using flat early-return guard clauses. Keep `editorSession.ts <= 485` LOC and `rehearsalState.ts <= 475` LOC.

---

## 3. Detailed Task Specifications

### `W1-01` — Formal 4px CSS Token System & 4-Zone Studio Layout Refactor
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/styles/tokens.css` *(modify — add complete 4px spacing, radius, monotonic z-index, typography, and workspace geometry tokens inside `:root, :root[data-theme="indigo"]` while leaving `lilac` and `pop` overrides and local font stacks untouched)*
  - `web/src/styles/editor.css` *(modify — replace ad-hoc spacing/radii/z-index literals with CSS tokens reaching `>= 40` `var(--space-[0-9]+)` usages, add `min-width: 0` on `.jiwa-workspace`, add Wave 2 Left Dock / Right Inspector / grouped chrome classes, unify `@media (max-width: 1024px)`, and extend `prefers-reduced-motion`)*
- **Implementation Requirements:**
  - In `web/src/styles/tokens.css`, inside `:root, :root[data-theme="indigo"]`, define every frozen token from `05a-trd-ii.md` §2.2D:
    - Spacing (exact `4px` steps): `--space-0: 0px` through `--space-8: 32px`.
    - Radii: `--radius-sm: 4px`, `--radius-md: 6px`, `--radius-lg: 8px`, `--radius-xl: 10px`, `--radius-card: 14px`, `--radius-pill: 999px`.
    - Monotonic z-index ladder: `--z-sheet: 1`, `--z-badge: 15`, `--z-hud: 25`, `--z-dock: 30`, `--z-drawer: 32`, `--z-share-sheet: 33`, `--z-popover: 34`, `--z-strip: 35`, `--z-diff: 36`, `--z-review: 37`, `--z-dropdown: 40`, `--z-modal: 50`.
    - Typography: `--text-2xs: 10px`, `--text-xs: 11px`, `--text-sm: 12px`, `--text-base: 13px`, `--text-md: 14px`, `--text-lg: 15px`, `--text-xl: 20px`, `--text-2xl: 32px`.
    - Workspace geometry: `--dock-left-width: 248px`, `--dock-left-collapsed-width: 36px`, `--inspector-right-width: 280px`, `--sheet-gutter: var(--space-6)`, `--control-height-sm: 28px`, `--control-height-md: 34px`, `--touch-target-min: 44px`.
  - Preserve `--spotlight-dim: 0.28`, `--header-height: 36px`, all `:root[data-theme="lilac"]` and `:root[data-theme="pop"]` color overrides, and local system font stacks with zero external CDN URLs.
  - In `web/src/styles/editor.css`:
    - Migrate spacing (`padding`, `gap`, `margin`), radii (`var(--radius-*)`), type sizes (`var(--text-*)`), control heights, touch targets (`var(--touch-target-min)`), and every literal `z-index` (`var(--z-*)`) across header, dropdowns, workspace, score header, hero, token bar, micro-HUD, DSL strip, linter rail, rehearse dock, popovers, modals, agent modal, ghost-diff bar, bar-review layer/popover, timbre panel, share sheet, and mobile rules — achieving `>= 40` `var(--space-[0-9]+)` references.
    - Set `.jiwa-main { flex: 1; display: flex; min-height: 0; min-width: 0; position: relative; }` and `.jiwa-workspace { flex: 1 1 0%; min-width: 0; overflow: auto; position: relative; background: var(--desk-bg); padding: var(--space-4) var(--sheet-gutter) 96px; }`.
    - Keep `.jiwa-score-header` `margin-bottom: calc(-1 * var(--space-4));` locked to `.jiwa-sheet { gap: var(--space-4); }`, keep `.jiwa-header` `height: var(--header-height); max-height: 40px;`, and keep Tenor contrast rules intact.
    - Add the Wave 2 layout and component classes defined in `05a-trd-ii.md` §2.2D (`.jiwa-left-dock`, `.jiwa-left-dock.is-collapsed`, `.jiwa-dock-*`, `.jiwa-part-row*`, `.jiwa-add-part-*`, `.jiwa-notation-*`, `.jiwa-kbd-badge`, `.jiwa-right-inspector`, `.jiwa-inspector-*`, `.jiwa-linter-rail--embedded`, `.jiwa-timbre-panel--docked`, `.jiwa-dropdown-section-label`, `.jiwa-palette-group-heading`, `.jiwa-shortcut-section*`).
    - Unify `@media (max-width: 1023px)` -> `@media (max-width: 1024px)` hiding `.jiwa-left-dock`, `.jiwa-right-inspector`, and `.jiwa-linter-rail` (`display: none`).
    - Add `.jiwa-left-dock`, `.jiwa-right-inspector`, `.jiwa-dock-tab`, `.jiwa-inspector-tab`, and `.jiwa-part-row` to `@media (prefers-reduced-motion: reduce)`.
- **`oracle`:**
  ```bash
  python3 - <<'PY'
  import pathlib, re
  t = pathlib.Path("web/src/styles/tokens.css").read_text()
  e = pathlib.Path("web/src/styles/editor.css").read_text()
  req = [
    "--space-0:", "--space-1:", "--space-2:", "--space-3:", "--space-4:",
    "--space-5:", "--space-6:", "--space-7:", "--space-8:",
    "--radius-sm:", "--radius-md:", "--radius-lg:", "--radius-xl:", "--radius-card:", "--radius-pill:",
    "--z-sheet:", "--z-badge:", "--z-hud:", "--z-dock:", "--z-drawer:", "--z-share-sheet:",
    "--z-popover:", "--z-strip:", "--z-diff:", "--z-review:", "--z-dropdown:", "--z-modal:",
    "--text-2xs:", "--text-xs:", "--text-sm:", "--text-base:", "--text-md:", "--text-lg:", "--text-xl:", "--text-2xl:",
    "--dock-left-width: 248px", "--dock-left-collapsed-width: 36px",
    "--inspector-right-width: 280px", "--sheet-gutter: var(--space-6)",
    "--control-height-sm: 28px", "--control-height-md: 34px", "--touch-target-min: 44px",
  ]
  missing = [x for x in req if x not in t]
  assert not missing, f"missing tokens: {missing}"
  for i in range(9):
      m = re.search(rf"--space-{i}:\s*(\d+)px", t)
      assert m and int(m.group(1)) == i * 4, f"bad --space-{i}: {m}"
  z_keys = ["sheet", "badge", "hud", "dock", "drawer", "share-sheet", "popover", "strip", "diff", "review", "dropdown", "modal"]
  z_vals = [int(re.search(rf"--z-{k}:\s*(\d+)", t).group(1)) for k in z_keys]
  assert z_vals == sorted(z_vals) and len(set(z_vals)) == len(z_vals), f"non-monotonic z-index: {z_vals}"
  uses = len(re.findall(r"var\(--space-[0-9]+\)", e))
  assert uses >= 40, f"editor.css var(--space-*) count={uses} < 40"
  assert not re.search(r"https?://fonts\.(googleapis|gstatic)\.com", t + e), "CDN font URL forbidden"
  ws_block = re.search(r"\.jiwa-workspace\s*\{[^}]*\}", e)
  assert ws_block and "min-width: 0" in ws_block.group(0), ".jiwa-workspace missing min-width: 0"
  assert "@media (max-width: 1024px)" in e, "missing unified 1024px media query"
  for cls in (".jiwa-left-dock", ".jiwa-right-inspector", ".jiwa-linter-rail--embedded", ".jiwa-timbre-panel--docked", ".jiwa-dropdown-section-label", ".jiwa-palette-group-heading"):
      assert cls in e, f"missing Wave 2 class {cls}"
  print(f"W1-01 PASS (var(--space-*) uses={uses}, z-ladder={z_vals})")
  PY
  ```
- **`done_when`:** Static token/layout oracle prints `W1-01 PASS` with `>= 40` `var(--space-*)` uses, monotonic z-index ladder, `.jiwa-workspace { min-width: 0 }`, unified `1024px` media query, all Wave 2 classes present, and `0` CDN font URLs.

---

### `W1-02` — Extend Typed `EditorAction` Contracts & Sync `ToggleTimbrePanel.partId`
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/domain/actions.ts` *(modify — import `PartTimbre` from `../../contracts`, add `timbre?: PartTimbre` and `insertAfterPartId?: string` to `AddPart`, add `FocusPart`, add `partId?: string` to `ToggleTimbrePanel`)*
  - `web/src/editor/domain/timbrePolicy.ts` *(modify — pass `action.partId ?? snap.timbreTargetPartId` into `TimbrePolicy.resolveTargetPartId` when opening/syncing `ToggleTimbrePanel`; `+0` LOC)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/actions.ts`:
    - Add `PartTimbre` to the `import type { ... } from "../../contracts"` list.
    - Update `AddPart` variant to match `web/src/contracts/commands.ts` 1:1 (adding `readonly timbre?: PartTimbre; readonly insertAfterPartId?: string;`).
    - Add `| { readonly type: "FocusPart"; readonly partId: string }` adjacent to part actions.
    - Update `ToggleTimbrePanel` to `| { readonly type: "ToggleTimbrePanel"; readonly open?: boolean; readonly partId?: string }`.
  - In `web/src/editor/domain/timbrePolicy.ts`:
    - In `TimbrePolicy.applyAction`, update the `ToggleTimbrePanel` open return line to pass `action.partId ?? snap.timbreTargetPartId` to `TimbrePolicy.resolveTargetPartId(snap.score, ...)`. Keep `timbrePolicy.ts` at `457` LOC (`<= 500` ratchet) with zero `localStorage` or `playback` imports.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/timbre.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** `typecheck`, `timbre.test.ts`, `domainPurity.test.ts`, and `valueObjects.test.ts` pass cleanly, `AddPart` action is directly assignable to `Command` with zero `as any`, and `ToggleTimbrePanel` accepts optional `partId`.

---

### `W1-03` — Pure `StaffArrangePolicy`, `DivisiPartNameVO`, Specs & 3-Group `+ Add Staff` Catalog
- **`deps`:** `["W1-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/staffArrangePolicy.ts` *(new — pure domain policy module, `<= 300` LOC, zero DOM/browser/WASM/adapter imports)*
  - `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` *(new — comprehensive unit tests covering `AC-3` tables 3A/3B/3C and pure helpers for `AC-2` & `AC-4`)*
- **Implementation Requirements:**
  - Implement `SOLE_PART_REMOVAL_MESSAGE = "Cannot remove the only remaining part."`.
  - Implement `IsVocalDivisiEligibleSpec` (`BaseSpec<PartRole>` — strictly `"soprano" | "alto" | "tenor" | "bass"`, rejecting `"melody"` and all instrumental roles) and `CanRemovePartSpec` (`BaseSpec<ScoreDTO | null>` — true iff `score !== null && score.parts.length > 1`).
  - Implement `DivisiPartNameVO`:
    - `nextDivisiSibling(score, sourcePart)`: strips trailing numeric or Roman ordinal (`/^(.*?)(?:\s+(?:\d+|[IVX]+))$/i`) from `name` and trailing digits or whitespace-prefixed Roman numeral from `shortName`; probes `n = 2, 3, ...` until neither `name` nor `shortName` collides case-insensitively with any existing part.
    - `forCatalogTemplate(score, template)`: returns `template.label` / `template.shortName` when free; otherwise probes `n = 2, 3, ...` with `"${baseName} ${n}"` and `shortPrefix.length <= 1 ? "${shortPrefix}${n}" : "${shortPrefix} ${n}"` (so `Violin` -> `Violin 2` / `Vln 2` and `Soprano` -> `Soprano 2` / `S2`).
  - Export frozen `STAFF_ADD_CATALOG` with exact 3 groups matching `03c-test-fixtures.md` §3C and `contracts/score.ts`:
    - *Choir*: Soprano (`["treble"]`), Alto (`["treble"]`), Tenor (`["treble-8vb"]`), Bass (`["bass"]`), Melody (`["treble"]`).
    - *Keyboard*: Piano (`["treble", "bass"]`), Organ (`["treble", "bass"]`).
    - *Strings & Winds*: Violin (`["treble"]`), Viola (`["alto"]`), Cello (`["bass"]`), Bb Clarinet (`["treble"]`, `transpose: { diatonic: -1, chromatic: -2, octaveChange: 0 }`), F Horn (`["treble"]`, `transpose: { diatonic: -4, chromatic: -7, octaveChange: 0 }`).
  - Implement `StaffArrangePolicy`:
    - `isVocalDivisiEligible(role)`, `canRemovePart(score)`
    - `buildSplitDivisiAction(score, sourcePartId)` (inherits `role`, `1..2` `clefs` with role fallback, optional `transpose`, optional `timbre`, sets `insertAfterPartId: sourcePartId`, never sets `partId`)
    - `buildCatalogAddPartAction(score, templateId)` (never sets `partId`)
    - `applyFocusPart(partId, snap)` (moves cursor to part's first staff at current measure, clears selection, syncs `timbreTargetPartId` when `timbrePanelOpen`, safe no-op on unknown `partId`)
    - `reconcileAfterPartEdit(params)` (handles `p_*` `createdEventId` without polluting `lastEnteredEventId`, surviving-neighbor focus `Math.min(removedIdx, nextParts.length - 1)` when active staff vanishes, and preserving active focus/valid selection when inactive part is removed)
    - `resolveDynamicFallbackEvent(score, cursor, lastEnteredEventId)` & `buildFallbackDynamicCommand(score, cursor, lastEnteredEventId, level)`
  - Author `web/src/editor/domain/__tests__/staffArrangePolicy.test.ts` verifying:
    - All 12 roles in vocal eligibility table (`3A`),
    - All 8 divisi naming/collision/Roman-numeral cases (`3B`), inherited `transpose`/`timbre`/bounded `clefs`, and absence of client-minted `partId` (`M-3.1..M-3.3`),
    - All 3 catalog groups and 12 templates (`Piano`/`Organ` strictly 2 clefs, `Bb Clarinet` `(-1,-2,0)`, `F Horn` `(-4,-7,0)`, repeated `Violin` -> `Violin 2` / `Vln 2`, `M-3.4..M-3.5`),
    - `applyFocusPart` (preserves measure, clears selection, syncs `timbreTargetPartId`, safe no-op on missing ID),
    - `reconcileAfterPartEdit` (`p_*` focus + unpolluted `lastEnteredEventId`; active middle/last part removal neighbor focus; inactive part removal preserving cursor & valid selection),
    - `resolveDynamicFallbackEvent` (cursor hit, `lastEnteredEventId` fallback, both-null safe no-op).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/staffArrangePolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** Typecheck, `staffArrangePolicy.test.ts`, and `domainPurity.test.ts` pass, `staffArrangePolicy.ts <= 300` LOC with zero DOM/browser/adapter tokens, and every mutant `M-3.1..M-3.6` is killed.

---

### `W1-04` — Reconcile Added & Removed Parts in `RehearsalState` & `RehearsalPolicy`
- **`deps`:** `["W1-02"]`
- **`blast_radius`:**
  - `web/src/editor/domain/rehearsalState.ts` *(modify — add `RehearsalState.withReconciledParts(score)` keeping file `<= 475` LOC)*
  - `web/src/editor/domain/rehearsalPolicy.ts` *(modify — reconcile `RehearsalState` when `origin === "edit"` and part IDs or stage entries drifted, emitting `SyncMixState` if `mixState` changed)*
  - `web/src/editor/domain/__tests__/rehearsalState.test.ts` *(modify — test `withReconciledParts` preserving dragged positions, seeding newly split `Soprano 2`/`S2` stage position, clearing removed `focusedPartId` to `"full"`, and purging removed IDs from `mutedPartIds`)*
  - `web/src/editor/domain/__tests__/rehearsalPolicy.test.ts` *(modify — test `reconcileAfterScoreLoad("edit", prevSnap, nextScore)` on `AddPart`, `RemovePart` with/without mix change, and no-op on ordinary note edits; verify `"ghost-accept"` stays unchanged)*
- **Implementation Requirements:**
  - Implement `RehearsalState.withReconciledParts(score: ScoreDTO): RehearsalState` using `RehearsalState.createDefault(score, this.readOnlyHashLock)` to seed defaults for added parts while preserving existing `stagePositions` for surviving parts, pruning deleted part IDs from `stagePositions` and `mutedPartIds`, and resetting `mixState.mode = "full"` / `focusedPartId = null` if the focused part was deleted.
  - In `RehearsalPolicy.reconcileAfterScoreLoad`, handle `origin === "edit"` when ordered `partId`s changed or any `score.parts` entry is missing from `prevSnap.rehearsal.stagePositions`; emit `{ type: "SyncMixState", mixState: reconciled.mixState }` only when `mixState` actually changed.
  - Keep `rehearsalState.ts <= 475` LOC and `rehearsalPolicy.ts <= 260` LOC.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/rehearsalState.test.ts src/editor/domain/__tests__/rehearsalPolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts
  ```
- **`done_when`:** Typecheck and all 3 test suites pass, added parts receive valid stage positions without clobbering dragged positions, removed parts are completely purged from `stagePositions`/`focusedPartId`/`mutedPartIds`, and `rehearsalState.ts <= 475` LOC.

---

### `W1-05` — Wire `EditorSession` Part Actions, Sole-Part Guard, `AddDynamic` Fallback & Focus Recovery
- **`deps`:** `["W1-03", "W1-04"]`
- **`blast_radius`:**
  - `web/src/editor/domain/editorSession.ts` *(modify — wire `FocusPart`, strictly typed `AddPart`, sole-part `RemovePart` guard, `NoteEntry` `AddDynamic` fallback, and `reconcileAfterPartEdit` on `origin === "edit"`; stay strictly `<= 485` LOC)*
  - `web/src/editor/domain/__tests__/editorSession.test.ts` *(modify — add integration tests covering `AC-2` and `AC-4`: `AddPart` forwarding `insertAfterPartId` + `timbre` + `p_*` focus without `lastEnteredEventId` pollution + `RehearsalState` reconciliation; `FocusPart` + `ToggleTimbrePanel.partId`; sole-part `RemovePart` guard with polite announcement & `errorBanner: null`; active middle/last & inactive `RemovePart` focus recovery; `AddDynamic` in `NoteEntry` mode)*
- **Implementation Requirements:**
  - In `web/src/editor/domain/editorSession.ts`:
    - Import `SOLE_PART_REMOVAL_MESSAGE, StaffArrangePolicy` from `./staffArrangePolicy`.
    - In `applyAction`: route `case "FocusPart":` to `StaffArrangePolicy.applyFocusPart(action.partId, next)`.
    - In `handleArrangeAction`:
      - For `AddDynamic` when `selection === null`: call `StaffArrangePolicy.buildFallbackDynamicCommand(score, next.cursor, next.lastEnteredEventId, action.level)` and dispatch if non-null (stopping paused playback first).
      - For `RemovePart`: check `StaffArrangePolicy.canRemovePart(score)`; if false, return `[{ type: "AnnouncePolite", message: SOLE_PART_REMOVAL_MESSAGE }]` without dispatching or setting `errorBanner`.
      - For `AddPart`: forward directly as a strictly typed `Command` (`const cmd: Command = action;` — zero `as any` casts!).
    - In `handleDispatchSucceeded`: when `action.origin === "edit"`, call `StaffArrangePolicy.reconcileAfterPartEdit(...)` to update `cursor`, `selection`, and `lastEnteredEventId` cleanly.
    - Keep `editorSession.ts <= 485` split lines (hard ratchet `<= 500`).
  - Add targeted integration tests in `web/src/editor/domain/__tests__/editorSession.test.ts` killing mutants `M-2.1..M-2.6` and `M-4.1..M-4.4`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npx --prefix web vitest run src/editor/domain/__tests__/editorSession.test.ts src/editor/domain/__tests__/staffArrangePolicy.test.ts src/editor/domain/__tests__/domainPurity.test.ts src/editor/domain/__tests__/valueObjects.test.ts
  ```
- **`done_when`:** Typecheck and all 4 test suites pass, `editorSession.ts <= 485` LOC, zero `as any` casts on `AddPart`, and every `AC-2`/`AC-4` session invariant passes end-to-end.

---

### `W1-06` — Wave 1 Verification Gate (Typecheck, Full Tests, Purity/ISP Ratchets, Ontology & CSS Oracle)
- **`deps`:** `["W1-01", "W1-05"]`
- **`blast_radius`:**
  - Verification-only gate across `web/src/styles/**` and `web/src/editor/domain/**` (zero production edits unless fixing a gate failure)
- **Implementation Requirements:**
  - Run `npm --prefix web run typecheck` and `npm --prefix web run test` (entire Vitest suite, including `domainPurity.test.ts`, `valueObjects.test.ts`, `timbre.test.ts`, `staffArrangePolicy.test.ts`, `editorSession.test.ts`, `rehearsalState.test.ts`, `rehearsalPolicy.test.ts`).
  - Run `bizwf ontology check --json` confirming `status: "ok"` and `0` diagnostics.
  - Run `./scripts/goal-arrange-ergonomics-oracle.sh` and confirm `check:go-core-adjacent-add-part-and-zero-regression`, `check:spacing-and-layout-token-system`, and `check:web-typecheck-and-unit-tests` all PASS (`checks=3/8` after Wave 1; Check 4 lands in Wave 2 to reach `4/8 = 50.0%`).
  - Verify `editorSession.ts <= 485` LOC, all `web/src/editor/domain/*.ts <= 500` LOC, zero `as any` in `actions.ts`/`staffArrangePolicy.ts`/`editorSession.ts` for `AddPart`, and zero diffs in out-of-scope or protected paths.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  bizwf ontology check --json && \
  python3 - <<'PY'
  import os, subprocess, sys
  domain_dir = "web/src/editor/domain"
  for f in sorted(os.listdir(domain_dir)):
      if not f.endswith(".ts"): continue
      n = len(open(os.path.join(domain_dir, f), encoding="utf-8").read().splitlines())
      limit = 485 if f == "editorSession.ts" else 500
      assert n <= limit, f"LOC limit exceeded: {f} ({n} > {limit})"
  out = subprocess.run(["./scripts/goal-arrange-ergonomics-oracle.sh"], text=True, capture_output=True)
  combined = (out.stdout or "") + "\n" + (out.stderr or "")
  for cid in ("check:go-core-adjacent-add-part-and-zero-regression", "check:spacing-and-layout-token-system", "check:web-typecheck-and-unit-tests"):
      assert f"FAIL {cid}" not in combined, f"Oracle check failed: {cid}\n{combined}"
  print("W1-06 PASS: Wave 1 typecheck, unit tests, purity/LOC ratchets, ontology, and CSS/web oracle checks green")
  PY
  test -z "$(git diff --name-only -- web/src/editor/domain/ports.ts web/src/contracts web/src/core-client web/src/editor/adapters web/e2e pkg/core cmd docs/ontology.cue scripts/goal-arrange-ergonomics-oracle.sh scripts/install-jiwa-cli.sh scripts/goal-verify.sh testdata/corpus .bizwf/goals .github/workflows Makefile go.mod go.sum)"
  ```
- **`done_when`:** All checks exit `0`, Wave 1 passes `check:go-core-adjacent-add-part-and-zero-regression`, `check:spacing-and-layout-token-system`, and `check:web-typecheck-and-unit-tests`, `bizwf ontology check --json` reports `0` diagnostics, `editorSession.ts <= 485` LOC, `ports.ts` is untouched at `15` interfaces, and `0` out-of-scope or protected paths are modified.
