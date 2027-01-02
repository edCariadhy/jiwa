# 01. Destination Document — `arrange-rehearse-directions-and-director-notes-ui`

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, `.bizwf/goals/expressive-directions-and-director-notes/charter.md`, Vertical Epic 4)  
> **Workflow Track:** `--type swe` (two bounded, non-overlapping domains: `editor-directions-domain` in `web/src/editor/domain/**` and `editor-directions-ui-and-e2e` in `web/src/editor/adapters/**`, `web/src/styles/editor.css`, and `web/e2e/expressive-directions-and-director-notes.spec.ts`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

- **Goal:** `expressive-directions-and-director-notes` (`.bizwf/goals/expressive-directions-and-director-notes/charter.md`)
- **Rationale:** Checks 1–8 (`72.73%`) already pass after the Go core AST/playback/MusicXML and web contracts/engraver/midpiece-playback epics. Two vertical UI+E2E slices remain: (1) Arrange/Rehearse inline editing for expanded dynamics, score directions, and persistent Director Notes (checks 9 & 10), and (2) multi-part voice character timbre editing (check 11). Scheduling the Arrange/Rehearse directions & Director Notes UI epic next follows the charter's recommended decomposition and advances the oracle from `8/11` (`72.73%`) to `10/11` (`90.91%`), leaving check 11 cleanly isolated for the final epic.

## Target Paths

- `web/src/editor/domain/actions.ts`
- `web/src/editor/domain/editorSession.ts`
- `web/src/editor/domain/expressionPolicy.ts`
- `web/src/editor/domain/selection2d.ts`
- `web/src/editor/domain/staffArrangePolicy.ts`
- `web/src/editor/domain/studioHomePolicy.ts`
- `web/src/editor/adapters/arrangeNotationPaletteView.ts`
- `web/src/editor/adapters/directionEditorPopoverView.ts`
- `web/src/editor/adapters/directorNoteOverlayView.ts`
- `web/src/editor/adapters/rehearseDockView.ts`
- `web/src/editor/adapters/sheetViewport.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/styles/editor.css`
- `web/src/editor/domain/__tests__/editorSession.test.ts`
- `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`
- `web/e2e/expressive-directions-and-director-notes.spec.ts`
- `docs/epics/arrange-rehearse-directions-and-director-notes-ui/**`

## Verification Criteria

- Expression & Lyrics palette exposes `dyn-ppp`, `dyn-sfz`, `dyn-fp`, `dyn-fff`, `dyn-clear` (wired to `SetDynamic` for lossless replace/clear), `tech-pizz`, `tech-arco`, `add-direction`, and `add-director-note` controls.
- Inline direction popover exposes `direction-editor-popover`, `direction-category-select`, `direction-text-input`, `direction-save-btn`, and `direction-delete-btn` under `InlineTokenEditor` focus scope so typing A–G or Space never triggers pitch entry or playback.
- Persistent Director Notes render per-bar `director-note-badge` in Arrange and Rehearse, open Arrange-only `director-note-editor` (`director-note-input`, `director-note-save-btn`, `director-note-delete-btn`) under `InlineTokenEditor` scope, and provide Rehearse `director-notes-toggle-btn` with zero Arrange edit controls mounted in Rehearse posture.
- Playwright e2e `web/e2e/expressive-directions-and-director-notes.spec.ts` passes offline, verifying `sfz`/`mf`/clear dynamics, `pizz.`/`arco`, custom `dolce` expression text with positive SVG `<g class="dynam">` and `<g class="dir">` bounding boxes, Undo/Redo, Bar 2 Director Note `.jiwa.json` save/reload persistence, Rehearse read-only toggle, and zero console/page/HTTP >= 400 errors.
- `npm --prefix web run typecheck`, `npm --prefix web run test`, and `npm --prefix web run build` pass while keeping `web/src/editor/domain/ports.ts` at `15` export interfaces and `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gzipped (`>= 4` chunks).
- `./scripts/goal-expressive-directions-oracle.sh` passes `10/11` checks (`90.91%`), greening `check:e2e-dynamics-sfz-pizz-and-text-editing` and `check:e2e-director-notes-arrange-and-rehearse` with zero regressions on checks 1–8.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `pkg/core/**`, `cmd/**`, `web/src/**`, `web/e2e/**`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

## Essential Problem & Outcome

### The Problem
Epics 1–3 completed the pure-Go AST, playback compiler, MusicXML codec, WASM bridge, TypeScript contracts, MEI 5.0 engraving (`<dynam>`, `<dir>`, `<tempo>`, `<reh>`), and Web Audio mid-piece timbre override (`8/11` oracle checks passing, `72.73%`). However, musicians and arrangers still have zero interactive UI to author or view these markings in `web/src/editor`:
1. **Incomplete Dynamics Palette & Destructive `AddSpan` Wiring (`arrangeNotationPaletteView.ts`, `selection2d.ts`, `staffArrangePolicy.ts`):** The `Expression & Lyrics` palette only exposes 6 sustaining dynamics (`pp..ff`) and dispatches `AddSpan` rather than `SetDynamic`. Replacing an existing dynamic (e.g., `sfz` → `mf`) throws a duplicate-dynamic error, and clearing a dynamic (`dyn-clear`) is impossible.
2. **No Technique Quick-Actions or Inline Direction Editor (`directionEditorPopoverView.ts`, `editorSession.ts`, `editorShell.ts`):** Arrangers have no one-click `pizz.`/`arco` buttons and no inline popover (`direction-editor-popover`) to create, edit, or delete `technique`, `expression`, `tempo`, or `rehearsal` directions under isolated `InlineTokenEditor` focus scope.
3. **No Persistent Director Notes UI or Rehearse Read-Only Toggle (`directorNoteOverlayView.ts`, `rehearseDockView.ts`, `sheetViewport.ts`):** `ScoreDTO.directorNotes` already survives WASM deltas and `.jiwa.json` save/reload, but no per-bar `director-note-badge` overlay, Arrange-only `director-note-editor`, or Rehearse `director-notes-toggle-btn` exists to author notes in Arrange or read/toggle them safely in Rehearse.
4. **No Offline Playwright E2E Coverage for Checks 9 & 10:** `web/e2e/expressive-directions-and-director-notes.spec.ts` does not exist yet to verify real rendered SVG `<g class="dynam">` and `<g class="dir">` bounding boxes, focus-scope isolation (A–G and Space), Undo/Redo, `.jiwa.json` persistence, and the Rehearse read-only airgap.

### Target Outcome & Measurable Exit Criteria
Deliver the complete Arrange/Rehearse inline editing UI and offline Playwright E2E suite for expanded dynamics, score text directions, and persistent Director Notes — lifting `./scripts/goal-expressive-directions-oracle.sh` from **8/11 (`72.73%`)** to **10/11 (`90.91%`)** while preserving every purity, LOC, port-count, and bundle-size invariant.

- **Measurable Exit Criteria:**
  1. **Expanded Dynamics & Quick Technique Controls (`web/src/editor/domain/`, `arrangeNotationPaletteView.ts`):**
     - `Selection2D.buildDynamicBatch()` and `StaffArrangePolicy.buildFallbackDynamicCommand()` synthesize `SetDynamic` (`level: DynamicLevel | null`) so applying `sfz`, replacing `sfz` with `mf`, and clearing via `dyn-clear` (`level: null`) work atomically with full Undo/Redo and zero duplicate-dynamic errors.
     - `Expression & Lyrics` palette exposes `[data-tool-id="dyn-ppp"]`, `dyn-pp`, `dyn-p`, `dyn-mp`, `dyn-mf`, `dyn-f`, `dyn-ff`, `dyn-fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear`, `tech-pizz`, `tech-arco`, `add-direction`, and `add-director-note`.
     - Clicking `tech-pizz` / `tech-arco` dispatches `UpsertDirection` (`category: "technique"`, `text: "pizz."` / `"arco"`, `placement: "above"`) on the resolved target event.
  2. **Inline Direction Popover Under `InlineTokenEditor` Scope (`directionEditorPopoverView.ts`, `editorShell.ts`):**
     - Exposes `[data-testid="direction-editor-popover"]`, `[data-testid="direction-category-select"]`, `[data-testid="direction-text-input"]`, `[data-testid="direction-save-btn"]`, and `[data-testid="direction-delete-btn"]`.
     - Opening enters `focusScope: "InlineTokenEditor"` and focuses `direction-text-input`; typing `A`–`G` or `Space` never triggers pitch entry or playback; `Escape`, Save (`UpsertDirection`), Delete (`RemoveSpan`), posture switch, or score reload closes the popover and restores `focusScope: "Canvas"`.
  3. **Persistent Director Notes Overlay, Arrange Editor & Rehearse Toggle (`directorNoteOverlayView.ts`, `rehearseDockView.ts`, `sheetViewport.ts`):**
     - Renders `[data-testid="director-note-badge"]` anchored per bar in both Arrange and Rehearse (strictly `textContent`, zero `innerHTML`).
     - In Arrange, clicking `add-director-note` or a bar badge opens `[data-testid="director-note-editor"]` (`director-note-input`, `director-note-save-btn`, `director-note-delete-btn`) under `InlineTokenEditor` scope, dispatching `UpsertDirectorNote` / `RemoveDirectorNote`.
     - In Rehearse, `[data-testid="director-notes-toggle-btn"]` toggles read-only visibility of Director Notes, and **zero** Arrange edit DOM nodes (`director-note-editor`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn`) exist in the DOM.
  4. **Unit, Build & Offline Playwright E2E Gates:**
     - `web/src/editor/domain/__tests__/domainPurity.test.ts` (`<= 500 LOC` per domain file, zero DOM/adapter imports), `editorSession.test.ts`, and `arrangeErgonomicsViews.test.ts` pass under `npm --prefix web run test`.
     - `web/src/editor/domain/ports.ts` remains locked at `15` `export interface` blocks; `npm --prefix web run typecheck` and `npm --prefix web run build` pass (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks).
     - `npx playwright test e2e/expressive-directions-and-director-notes.spec.ts` and `./scripts/goal-expressive-directions-oracle.sh` pass `10/11` checks (`90.91%`, greening checks 9 & 10 with zero regressions on checks 1–8).

### Core Architectural Invariants (Non-Negotiable)
1. **Strict Command-Only Mutation (`AGENTS.md`):** UI adapters and domain policies never mutate `ScoreDTO` directly; all score changes dispatch typed `SetDynamic`, `UpsertDirection`, `RemoveSpan`, `UpsertDirectorNote`, and `RemoveDirectorNote` commands to `pkg/core` via WASM.
2. **Domain Purity & 500 LOC Ratchet (`domainPurity.test.ts`):** Every `web/src/editor/domain/*.ts` file must remain `<= 500 LOC` with zero DOM, browser global, WASM, Verovio, or `../adapters/` references.
3. **Locked Ports & Entry JS Budget:** Zero edits to `web/src/editor/domain/ports.ts` (`15` `export interface` blocks); `web/dist/assets/index-*.js` must stay `<= 160 KB` raw / `<= 60 KB` gzipped (`>= 4` chunks).
4. **Focus Isolation & Rehearse Airgap:** Text inputs (`direction-text-input`, `director-note-input`) and `<select>` (`direction-category-select`) must isolate under `InlineTokenEditor` scope (zero A–G pitch or Space transport leakage). Rehearse posture must mount zero Arrange edit DOM nodes.
5. **Protected Paths Untouched:** Never modify `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires pure TypeScript editor domain state/command transitions, new Arrange/Rehearse view adapters, CSS styling, unit tests, and an offline Playwright E2E spec.
- **`fe_needed: true`**: Primary deliverable is interactive Web UI (notation palette, inline direction popover, Director Note bar badges/editor, Rehearse visibility toggle) verified in Chromium via Playwright.
- **`state_diagram_needed: true`**: Opt-in is warranted because this epic introduces stateful UI lifecycles across `focusScope` (`Canvas` ↔ `InlineTokenEditor` for Direction Popover vs. Director Note Editor) and `posture` (`arrange` edit mode ↔ `rehearse` read-only toggleable mode) with explicit teardown transitions on `Escape`, Save, Delete, `\` posture switch, and `.jiwa.json` reload.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `web/src/editor/domain/{actions.ts,editorSession.ts,expressionPolicy.ts,selection2d.ts,staffArrangePolicy.ts,studioHomePolicy.ts,keyIntentPolicy.ts,ports.ts}`, `web/src/editor/domain/__tests__/domainPurity.test.ts`, `web/src/editor/adapters/{arrangeNotationPaletteView.ts,barReviewOverlayView.ts,rehearseDockView.ts,sheetViewport.ts,editorShell.ts,domFocusAdapter.ts}`, and `scripts/goal-expressive-directions-oracle.sh` surfaced **six concrete technical traps** for Stage 2 to freeze before implementation:

1. **`editorSession.ts` Has Only 15 Lines of Headroom Under the 500 LOC Ratchet (`editorSession.ts:485`, `domainPurity.test.ts:28`):**
   - *Empirical finding:* `domainPurity.test.ts:28` hard-fails if any file in `web/src/editor/domain/*.ts` exceeds `500` lines. `editorSession.ts` is already **485 LOC** (`selection2d.ts` is 398 LOC, `staffArrangePolicy.ts` is 386 LOC, `expressionPolicy.ts` is 324 LOC, `actions.ts` is 314 LOC).
   - *Challenge:* Adding direction-popover, Director Note editor, and Rehearse toggle transition cases directly into `editorSession.ts` will immediately breach 500 LOC and fail `npm --prefix web run test`.
   - *Required Stage 2 Decision:* Delegate all direction-popover, quick-technique, and Director Note session state transitions (including `initialSnapshotFields()`, `applyAction()`, `applyRehearseAirgap()`, and score-reload reconciliation) into a pure domain policy (`expressionPolicy.ts` or a dedicated `directionNotesPolicy.ts` under `web/src/editor/domain/`) so `editorSession.ts` only adds a compact delegation block and stays `<= 495 LOC`.

2. **`AddDynamic` Currently Emits `AddSpan` Instead of `SetDynamic` (`selection2d.ts:346-364`, `staffArrangePolicy.ts:369-384`, `actions.ts:174`):**
   - *Empirical finding:* Both `Selection2D.buildDynamicBatch()` and `StaffArrangePolicy.buildFallbackDynamicCommand()` currently emit `{ type: "AddSpan", span: { kind: "dynamic", ... } }`, and `EditorAction` `AddDynamic` types `level: DynamicLevel` (non-nullable).
   - *Challenge:* Replacing `sfz` with `mf` on the same `(staffId, startEventId)` fails with `duplicate dynamic` under `AddSpan`, and `dyn-clear` cannot clear an existing dynamic without a nullable `SetDynamic` command (`level: null`).
   - *Required Stage 2 Decision:* Freeze `SetDynamic` command synthesis (`level: DynamicLevel | null`) across `Selection2D.buildDynamicBatch()` and `StaffArrangePolicy.buildFallbackDynamicCommand()`, decide whether to widen `AddDynamic` (`level: DynamicLevel | null`) or add `SetDynamic` action cleanly without breaking existing `editorSession.test.ts` assertions, and update `ArrangeNotationPaletteView`'s `dynamics-6` sub-row layout (`partitionGroupRows`) to cleanly render all 11 dynamic controls (`ppp..fff`, `sfz`, `fp`, `Clear`) plus `tech-pizz`, `tech-arco`, `add-direction`, and `add-director-note`.

3. **`InlineTokenEditor` Focus Scope Lacks Auto-Focus & Teardown Wiring in `editorShell.ts:873` and `editorSession.ts:103`:**
   - *Empirical finding:* `KeyIntentPolicy.resolve()` (`keyIntentPolicy.ts:84-90`) already isolates `focusScope !== "Canvas"` (blocking A–G pitch entry and Space playback, mapping `Escape` → `CancelFocusScope`). However, `editorShell.ts:873` (`case "FocusScopeElement":`) only forwards focus to `MiniDslStrip`, `CommandPalette`, and `AgentModal` — ignoring `InlineTokenEditor`. Meanwhile, `CancelFocusScope` (`editorSession.ts:103-106`) only closes `agentModalOpen`, and `ArrangeNotationPaletteView` (`arrangeNotationPaletteView.ts:340`) calls `cb.focusCanvas()` after every button click unless `preserveFocus: true` is set!
   - *Challenge:* Without `preserveFocus: true` on `add-direction` and `add-director-note`, clicking them immediately steals focus back to the canvas; without `InlineTokenEditor` auto-focus and `CancelFocusScope` teardown, pressing `Escape` leaves the popover visibly open while returning `focusScope` to `"Canvas"` (causing subsequent A–G / Space keystrokes to leak into pitch entry or playback).
   - *Required Stage 2 Decision:* Freeze the complete `InlineTokenEditor` state machine for both `direction-editor-popover` and `director-note-editor`: `preserveFocus: true` on palette triggers, explicit focus handoff on open, atomic close + `focusScope: "Canvas"` + `FocusCanvas` effect on `Escape` (`CancelFocusScope`), Save, Delete, `TogglePosture`, `ReturnToStudioHome`, or score load/preset.

4. **Rehearse Posture Airgap vs. Read-Only Director Notes Visibility (`barReviewOverlayView.ts:116` vs. `directorNoteOverlayView.ts` + `rehearseDockView.ts`):**
   - *Empirical finding:* `BarReviewOverlayView` wipes all badges when `snap.posture !== "arrange"`. Director Notes have the opposite Rehearse requirement: `[data-testid="director-note-badge"]` MUST remain visible (and toggleable via `[data-testid="director-notes-toggle-btn"]` in `RehearseDockView`), displaying read-only note content while guaranteeing **zero** Arrange edit controls (`director-note-editor`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn`) exist in the DOM in Rehearse posture.
   - *Challenge:* Using `hidden = true` on `director-note-editor` instead of detaching/clearing edit DOM nodes in Rehearse can fail strict "zero Arrange edit controls leaking" assertions; conversely, hiding badges by default in Rehearse would fail the check that Bar 2's Director Note is visible immediately after pressing `\`.
   - *Required Stage 2 Decision:* Freeze `directorNotesVisibleInRehearse` (default `true`), exact Rehearse badge/read-only-note rendering (strictly `textContent`, zero `innerHTML`), hard removal (`replaceChildren()` / unmounted) of all Arrange edit DOM nodes when `snap.posture === "rehearse"`, and exact placement + `aria-pressed` semantics of `[data-testid="director-notes-toggle-btn"]` in `RehearseDockView`.

5. **Deterministic Target Resolution & Click-to-Edit Flows When `selection === null` (`staffArrangePolicy.ts:360`, `sheetViewport.ts`):**
   - *Empirical finding:* Right after loading the demo (`origin === "load"`), `substate` is `"Navigate"` and `selection` is `null` (only `cursor` is positioned at the start of the score). Clicking `dyn-sfz`, `tech-pizz`, `add-direction`, or `add-director-note` without first dragging a 2D selection must still resolve a deterministic target (`(staffId, startEventId)` for dynamics/directions; `measureId` for Director Notes).
   - *Challenge:* If `tech-pizz` or `add-direction` requires `selection !== null`, clicking it right after Demo load silently no-ops. Likewise, if clicking an existing Bar 2 `[data-testid="director-note-badge"]` in Arrange creates a second duplicate note instead of editing the existing `noteId`, Bar 2 ends up with stale duplicate text after reload.
   - *Required Stage 2 Decision:* Freeze target resolution fallback order (Selection primary → cursor event → `lastEnteredEventId` → first event in cursor measure for dynamics/directions; Selection measure → cursor `measureId` → `measureMap[0]` for Director Notes) and freeze edit-in-place behavior when opening `direction-editor-popover` on an event with an existing direction or clicking an existing `[data-testid="director-note-badge"]` in Arrange.

6. **Bundle Size Headroom (`index-*.js` at 101 KB / 160 KB Raw) & Offline Playwright E2E Reliability (`web/e2e/expressive-directions-and-director-notes.spec.ts`):**
   - *Empirical finding:* `web/dist/assets/index-*.js` is currently **101 KB raw** (limit `<= 160 KB` raw, `<= 60 KB` gzipped, `>= 4` chunks). `scripts/goal-expressive-directions-oracle.sh` statically checks for `dyn-sfz`, `dyn-clear`, `tech-pizz`, `direction-editor-popover`, `direction-text-input`, `director-note-editor`, `director-note-input`, `director-note-badge`, and `director-notes-toggle-btn` in `web/e2e/expressive-directions-and-director-notes.spec.ts` and runs it under Playwright with a 180s timeout.
   - *Challenge:* Adding bloated dependencies or accidentally pulling `arrange` chunk modules into `index-*.js` could push the entry bundle over budget; flaky E2E selectors or failing to verify real rendered SVG `<g class="dynam">` and `<g class="dir">` positive bounding boxes violates `AGENTS.md` §3 and Charter Checks 9–10.
   - *Required Stage 2 Decision:* Keep new views (`directionEditorPopoverView.ts`, `directorNoteOverlayView.ts`) pure zero-dependency DOM adapters, keep `ports.ts` untouched at 15 interfaces, and freeze the exact offline Playwright E2E scenario (real Demo button click → `sfz` → replace `mf` → `dyn-clear` → `pizz.` + `arco` → `"dolce"` via inline popover typing A–G & Space safely → assert SVG `<g class="dynam">` & `<g class="dir">` positive bboxes → Undo/Redo → Bar 2 Director Note create + edit → `.jiwa.json` export/reload persistence → `\` Rehearse read-only visible + toggle + 0 Arrange edit DOM nodes → zero console/page/HTTP >= 400 errors).

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Domain Purity, Unit & Build Budgets:** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `domainPurity.test.ts`, `editorSession.test.ts`, `arrangeErgonomicsViews.test.ts`, `rehearseDock.test.ts`), and `npm --prefix web run build` (`index-*.js <= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks, `ports.ts` = `15` export interfaces) pass.
2. **Gate 2 — Offline Playwright E2E Spec:** `npx --prefix web playwright test e2e/expressive-directions-and-director-notes.spec.ts --reporter=list` passes offline with positive SVG `<g class="dynam">` and `<g class="dir">` bounding boxes, verified `.jiwa.json` round-trip persistence, verified Rehearse airgap, and zero console/page/HTTP >= 400 errors.
3. **Gate 3 — Frozen Goal Oracle (`./scripts/goal-expressive-directions-oracle.sh`):** Passes `10/11` checks (`BIZWF_ORACLE_METRIC = 90.91`), turning `check:e2e-dynamics-sfz-pizz-and-text-editing` and `check:e2e-director-notes-arrange-and-rehearse` green with zero regressions on checks 1–8.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`arrange-rehearse-directions-and-director-notes-ui` — Vertical Epic 4):**
- Pure domain state, actions, and command synthesis (`SetDynamic`, `UpsertDirection`, `RemoveSpan`, `UpsertDirectorNote`, `RemoveDirectorNote`, `InlineTokenEditor` popover state, and `directorNotesVisibleInRehearse`) in `web/src/editor/domain/**` + unit tests.
- `Expression & Lyrics` palette updates (`dyn-ppp`, `dyn-sfz`, `dyn-fp`, `dyn-fff`, `dyn-clear`, `tech-pizz`, `tech-arco`, `add-direction`, `add-director-note`) in `arrangeNotationPaletteView.ts`.
- Inline direction popover (`directionEditorPopoverView.ts`), persistent Director Note bar overlay + Arrange-only editor (`directorNoteOverlayView.ts`), Rehearse visibility toggle (`rehearseDockView.ts`), viewport/shell wiring (`sheetViewport.ts`, `editorShell.ts`), and styling (`web/src/styles/editor.css`) + adapter unit tests.
- Offline Playwright E2E test suite `web/e2e/expressive-directions-and-director-notes.spec.ts`.

**Explicitly Out of Scope (Deferred to Vertical Epic 5 or Already Complete):**
- Multi-staff / multi-part voice character (timbre) editing (`timbre-part-chip`, `timbre-group-all`, `timbre-mixed-badge`, `BatchCommand` in `timbrePolicy.ts`, `web/e2e/multi-part-timbre-edit.spec.ts` — Vertical Epic 5, check 11).
- Changes to `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, or `web/src/playback/**` (already complete and verified in Epics 1–3).
- Any edits to `web/src/editor/domain/ports.ts` (locked at 15 interfaces), `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

### Planned Domain Fan-Out (Post-Design)
1. `editor-directions-domain` (`web/src/editor/domain/{actions.ts,editorSession.ts,expressionPolicy.ts,selection2d.ts,staffArrangePolicy.ts,studioHomePolicy.ts}` + optional pure `directionNotesPolicy.ts` + `web/src/editor/domain/__tests__/**`): `SetDynamic` replace/clear synthesis, quick-technique & direction command builders, `InlineTokenEditor` direction/director-note editor state machine, Rehearse visibility toggle state, and `StudioHomePolicy` / posture-airgap resets within the `<= 500 LOC` domain purity ratchet.
2. `editor-directions-ui-and-e2e` (`web/src/editor/adapters/{arrangeNotationPaletteView.ts,directionEditorPopoverView.ts,directorNoteOverlayView.ts,rehearseDockView.ts,sheetViewport.ts,editorShell.ts}`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/**`, `web/e2e/expressive-directions-and-director-notes.spec.ts`): Expanded palette buttons, inline direction popover, per-bar Director Note overlay + Arrange-only editor, Rehearse toggle, CSS styling, adapter unit tests, and offline Playwright E2E covering checks 9 & 10.

---

## Nominated Research Council Experts

`nominated_personas: [editor-state-and-focus-architect, arrange-rehearse-ui-ux-specialist, playwright-e2e-and-budget-auditor]`

1. **`editor-state-and-focus-architect`**: Freezes the pure domain policy split (keeping `editorSession.ts` and all `web/src/editor/domain/*.ts` files `<= 500 LOC` with zero DOM/adapter imports), `SetDynamic` nullable command synthesis across `Selection2D` and `StaffArrangePolicy`, `InlineTokenEditor` focus-scope enter/exit/Escape/posture-switch state transitions, and deterministic event/measure target resolution when `selection === null`.
2. **`arrange-rehearse-ui-ux-specialist`**: Freezes the `Expression & Lyrics` palette grid layout for all expanded dynamics + `dyn-clear` + `tech-pizz`/`tech-arco` + inline triggers (`preserveFocus: true`), the `directionEditorPopoverView.ts` DOM/accessibility contract, the `directorNoteOverlayView.ts` bar-anchored badge positioning (strictly `textContent`, zero `innerHTML`) and Arrange-only editor teardown in Rehearse, and the `rehearseDockView.ts` `[data-testid="director-notes-toggle-btn"]` UX.
3. **`playwright-e2e-and-budget-auditor`**: Audits `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `web/dist/assets/index-*.js` entry bundle budget (`<= 160 KB` raw / `<= 60 KB` gzipped, `>= 4` chunks), and designs `web/e2e/expressive-directions-and-director-notes.spec.ts` to deterministically verify SVG `<g class="dynam">` and `<g class="dir">` positive bounding boxes, A–G/Space focus isolation, Undo/Redo, `.jiwa.json` save/reload persistence, Rehearse read-only toggle with zero Arrange edit DOM nodes, and zero console/page/HTTP >= 400 errors.
