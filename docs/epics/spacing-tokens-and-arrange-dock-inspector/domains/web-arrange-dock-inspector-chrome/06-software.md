# 06. Software Implementation — `web-arrange-dock-inspector-chrome`

> **Epic:** `spacing-tokens-and-arrange-dock-inspector` (`jiwa` — Vertical Epic 2 of 4)  
> **Domain:** `web-arrange-dock-inspector-chrome` (Wave 2)  
> **Design Source:** [05a-trd-ii.md](./05a-trd-ii.md) | **Task DAG:** [05b-tasks.md](./05b-tasks.md)

## Summary

Implemented the Wave 2 Arrange Studio ergonomics chrome strictly within the declared `web/src/editor/adapters/**` and unit-test write scope, leaving all Wave 1 domain/style files, `ports.ts`, and protected paths untouched.

### Implemented Modules

- **`web/src/editor/adapters/arrangeNotationPaletteView.ts` (302 LOC):** Pure zero-DOM `NotationPaletteViewModel`, declarative `NOTATION_ACCORDION_GROUPS`, and `ArrangeNotationPaletteView` with `4` `<details open>` accordions (*Notes & Rhythm*, *Voices & Chords*, *Expression & Lyrics*, *Bars & Repeats*), `<kbd>` shortcut badges matching `keyIntentPolicy.ts`, reactive `aria-pressed` patching, and focus preservation for `Lyrics` and `Mini-DSL` (`AC-7`, `M-7.1`–`M-7.3`).
- **`web/src/editor/adapters/arrangeRightInspectorView.ts` (165 LOC):** Pure zero-DOM `ArrangeRightInspectorViewModel` and `ArrangeRightInspectorView` composing standalone `ChoralLinterRailView` and `TimbrePanelView` with Arrange-only tabs synced to `snap.timbrePanelOpen`, in-flow `.jiwa-timbre-panel--docked`, host-equality reparenting back to `.jiwa-app` in Rehearse/Hero (`ac12`/`ac27` preserved), and zero redundant `appendChild` calls (`AC-8`, `AC-9`, `M-8.1`–`M-8.3`, `M-9.2`–`M-9.3`).
- **`web/src/editor/adapters/arrangeLeftDockView.ts` (377 LOC):** Pure zero-DOM `ArrangeLeftDockViewModel` and collapsible `ArrangeLeftDockView` (`248px <-> 36px`, hiding `titleEl` when collapsed so the toggle stays clickable inside `36px`) with `Parts & Staves` and `Notation` tabs, `structuralSignature` row reconciliation preserving `<select>` focus across ticks/hovers and syncing non-focused stale `<select>` values, vocal-only `part-split-divisi-btn`, sole-part-disabled `part-remove-btn`, collision-free row testids, 3-group `add-part-picker` from `STAFF_ADD_CATALOG`, and `0` DOM children in Rehearse/Hero (`AC-6`, `AC-7`, `AC-9`, `M-6.1`–`M-6.4`, `M-9.1`).
- **`web/src/editor/adapters/chromeHeaderView.ts` (303 LOC):** Grouped `jiwa ▾` File Menu under `4` non-`<button>` `role="presentation"` headings (*New Score*, *Open & Import*, *Export*, *View & History*), preserving exact `6` `.jiwa-header-control` groups and contiguous preset button order (`AC-10`, `M-10.1`, `M-10.2`).
- **`web/src/editor/adapters/commandPaletteView.ts` (245 LOC):** Added pure `CommandPaletteFilterModel` grouping all items under `6` categories and rendering `.jiwa-palette-group-heading` strictly for non-empty filtered groups while preserving verbatim labels, `Enter` activating the first matching button, and safe DOM creation without `innerHTML` (`AC-10`, `M-10.3`).
- **`web/src/editor/adapters/shortcutModalView.ts` (121 LOC):** Grouped all `25` verbatim shortcut rows under `4` `<section class="jiwa-shortcut-section">` headings using `.jiwa-shortcut-section-title` (`AC-10`, `M-10.4`).
- **`web/src/editor/adapters/editorShell.ts`:** Mounted `[leftDock.root, workspace, rightInspector.root]` in `.jiwa-main`, passed `.jiwa-app` as `floatingHost`, delegated `linterRail` and `timbrePanel` rendering through `rightInspector.render(snap)`, and left `OnCanvasTokenView` untouched (`M-10.5`).

### Verification Results

- `go test -race -count=1 ./...` — PASS (all Go packages)
- `bizwf ontology check --json` — PASS (`checked_files: 203`, `diagnostics: null`)
- `npm --prefix web run typecheck` — PASS (0 errors)
- `npm --prefix web run test` (2 consecutive runs) — PASS (`54` test files, `427` tests each run)
  - New: `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
  - Expanded: `web/src/editor/adapters/__tests__/chromeViews.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`
- `npm --prefix web run build` — PASS (`vite build` in 619ms)
- `./scripts/goal-arrange-ergonomics-oracle.sh` — PASS (`BIZWF_ORACLE_METRIC=50.0`, `checks=4/8`; Checks 1, 2, 4, 5 green; remaining 4 checks belong to Epic 3/4)
- Protected-path diff audit — PASS (zero changes to `web/src/editor/domain/**`, `web/src/styles/**`, `web/src/contracts/**`, `web/src/core-client/**`, `web/src/engraver/**`, `web/src/playback/**`, `onCanvasTokenView.ts`, `agentBridgeModalView.ts`, `web/e2e/**`, `pkg/core/**`, `cmd/**`, `scripts/**`, `docs/ontology.cue`, or workflows)

## Next Stage

Ready for Tier 2 Tech Lead review via `bizwf handoff --epic spacing-tokens-and-arrange-dock-inspector --artifact software --domain web-arrange-dock-inspector-chrome`.
