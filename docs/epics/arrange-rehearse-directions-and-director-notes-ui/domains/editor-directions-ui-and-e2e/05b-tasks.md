# 05b. Implementation Task DAG — `editor-directions-ui-and-e2e`

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `editor-directions-ui-and-e2e` *(Wave 2 of 2 — requires Wave 1 `editor-directions-domain` merged on `main`)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/editor/adapters/arrangeNotationPaletteView.ts`, `web/src/editor/adapters/inlineEditorFocusFence.ts`, `web/src/editor/adapters/directionEditorPopoverView.ts`, `web/src/editor/adapters/directorNoteOverlayView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/rehearseDockView.ts`, `web/src/editor/adapters/sheetViewport.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, `web/src/editor/adapters/__tests__/directionEditorPopoverView.test.ts`, `web/src/editor/adapters/__tests__/directorNoteOverlayView.test.ts`, `web/src/editor/adapters/__tests__/rehearseDock.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/adapters/__tests__/viewportAndFile.test.ts`, `web/e2e/expressive-directions-and-director-notes.spec.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`EDUI-01`** | Expanded `Expression & Lyrics` Palette (`SetDynamic`, `pizz.`/`arco`, Popover Triggers) | `[]` | Update `arrangeNotationPaletteView.ts` with 11 contiguous dynamics (`dyn-ppp..fff`, `dyn-sfz`, `dyn-fp`, 2-col `dyn-clear`) + 4 tiles (`tech-pizz`, `tech-arco`, `add-direction`, `add-director-note` with `preserveFocus: true`) |
| **`EDUI-02`** | Pure `InlineEditorFocusFence` & Lazy Arrange-Only `DirectionEditorPopoverView` | `["EDUI-01"]` | Create `inlineEditorFocusFence.ts` (`<= 60` LOC) and `directionEditorPopoverView.ts` (`<= 300` LOC): `DirectionEditorViewModel`, neutral empty `root`, `replaceChildren()` teardown, zero `innerHTML`, Enter/Escape handling |
| **`EDUI-03`** | Eager Per-Bar `DirectorNoteOverlayView` & Arrange-Only Editor | `["EDUI-02"]` | Create `directorNoteOverlayView.ts` (`<= 380` LOC): `DirectorNotePageProjection`, `DirectorNoteEditorViewModel`, top-right bar anchoring, 60fps signature cache, `<button>` vs `<span role="note">`, neutral `editorHost` cleared in Rehearse, zero `innerHTML` |
| **`EDUI-04`** | `RehearseDockView` Notes Toggle, `SheetViewport`, `LazyStudioPanels`, `EditorShell` & Responsive CSS | `["EDUI-03"]` | Wire always-visible `director-notes-toggle-btn` in `rehearseDockView.ts`, SVG direction clicks + page hydration in `sheetViewport.ts`, lazy `directionEditorPopoverView` import in `lazyStudioPanels.ts` (`<= 500` LOC), `InlineTokenEditor` focus routing in `editorShell.ts`, and styles in `web/src/styles/editor.css` |
| **`EDUI-05`** | Comprehensive Vitest Adapter, XSS, Focus-Fence, Airgap & Coordinator Suites | `["EDUI-04"]` | Create `directionEditorPopoverView.test.ts` and `directorNoteOverlayView.test.ts`; extend `arrangeErgonomicsViews.test.ts`, `rehearseDock.test.ts`, `lazyStudioPanels.test.ts`, and `viewportAndFile.test.ts` covering `AC-5`–`AC-8` and mutants `M7`–`M14` |
| **`EDUI-06`** | Offline Chromium Playwright E2E Suite (`expressive-directions-and-director-notes.spec.ts`) | `["EDUI-05"]` | Create `web/e2e/expressive-directions-and-director-notes.spec.ts` covering Checks 9 & 10 (`AC-9`, `AC-10`) against real Ode to Joy demo boot |
| **`EDUI-07`** | Full Deterministic Verification, Regression Suite, Bundle/Ontology Audit & `10/11` Oracle Gate | `["EDUI-06"]` | Run Go core, TS typecheck, full Vitest, Vite build + bundle/chunk checks, Playwright regression + new E2E, `bizwf ontology check`, Charter diff audit, and `./scripts/goal-expressive-directions-oracle.sh` (`10/11`, `90.91%`) |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Wave 1 Merge Prerequisite:** Before editing, confirm Wave 1 (`editor-directions-domain`) symbols (`directionEditor`, `directorNoteEditor`, `directorNotesVisibleInRehearse`, `SetDynamic`, `QuickTechniqueDirection`, `OpenDirectionEditor`, `OpenDirectionEditorById`, `SaveDirectionEditor`, `DeleteDirectionEditor`, `OpenDirectorNoteEditor`, `SaveDirectorNoteEditor`, `DeleteDirectorNoteEditor`, `ToggleDirectorNotesInRehearse`, `FocusScopeElement.target`) exist in `web/src/editor/domain/`. If Wave 1 has not yet merged to `main`, stop and run `bizwf block --epic arrange-rehearse-directions-and-director-notes-ui --artifact software --domain editor-directions-ui-and-e2e --reason "Waiting for Wave 1 editor-directions-domain merge to main"`.
2. **Zero Edits to Frozen / Forbidden Paths:** Never touch `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts` (must remain at exactly `15` exported interfaces), `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
3. **Strict Command-Only Mutation & Ontology Firewall:** Adapters MUST dispatch Wave 1 `EditorAction` values and NEVER mutate `ScoreDTO` directly. Files under `web/src/editor/**` may import only from `web/src/contracts/**` and sibling `web/src/editor/**`.
4. **XSS & Rehearse Airgap Hard Law:** Zero occurrences of `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `directionEditorPopoverView.ts` and `directorNoteOverlayView.ts`. Closed or Rehearse edit hosts MUST empty via `replaceChildren()` (never merely `hidden = true`).
5. **SOLID & File Ceilings (`coding-ontology/v1`):**
   - Every exported interface MUST have `<= 4` methods (ISP).
   - Keep `arrangeNotationPaletteView.ts <= 500` LOC, `directionEditorPopoverView.ts <= 300` LOC, `directorNoteOverlayView.ts <= 380` LOC, `lazyStudioPanels.ts <= 500` LOC, `sheetViewport.ts <= 500` LOC; keep functions `<= 50` LOC, nesting `<= 3`, flat early returns, and zero `any`.
   - Zero anemic `0`-method classes; place projection and state logic in `DirectionEditorViewModel`, `DirectorNoteEditorViewModel`, `DirectorNotePageProjection`, `InlineEditorFocusFence`, and `RehearseDockViewModel`.
6. **No Weakened Oracles:** Never loosen assertions in `arrangeErgonomicsViews.test.ts`, `rehearseDock.test.ts`, `lazyStudioPanels.test.ts`, `viewportAndFile.test.ts`, `fast-boot-and-secular-demo.spec.ts`, or `ac29-rehearsal-dock-mobile-stage-share.spec.ts`.

---

## 3. Detailed Task Specifications

### `EDUI-01` — Expanded `Expression & Lyrics` Palette (`SetDynamic`, `pizz.`/`arco`, Popover Triggers)
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/arrangeNotationPaletteView.ts` *(modify — keep `<= 500` LOC)*
- **Implementation Requirements:**
  - Add optional `readonly extraClass?: string;` to `NotationToolItem` and apply it in `buildToolButton(item)` when present.
  - Replace the `6` `AddDynamic` entries in `NOTATION_ACCORDION_GROUPS` (`id: "expression-lyrics"`) with `11` contiguous `layout: "dynamic"` entries dispatching `{ type: "SetDynamic", level }`:
    - Row 1 (6 columns): `dyn-ppp` (`"ppp"`), `dyn-pp` (`"pp"`), `dyn-p` (`"p"`), `dyn-mp` (`"mp"`), `dyn-mf` (`"mf"`), `dyn-f` (`"f"`).
    - Row 2 (6 columns): `dyn-ff` (`"ff"`), `dyn-fff` (`"fff"`), `dyn-sfz` (`"sfz"`), `dyn-fp` (`"fp"`), `dyn-clear` (`"Clear"`, `level: null`, `extraClass: "jiwa-notation-btn--dynamic-clear"`).
  - Keep all `14` existing tiles and all `43` existing `<kbd>` shortcut badges untouched, and append `4` balanced tiles (`18` total tiles = `9` even 2-column rows):
    - `tech-pizz` (`"pizz."`, `{ type: "QuickTechniqueDirection", text: "pizz." }`) — `preserveFocus` unset so click returns focus to canvas.
    - `tech-arco` (`"arco"`, `{ type: "QuickTechniqueDirection", text: "arco" }`) — `preserveFocus` unset so click returns focus to canvas.
    - `add-direction` (`"Direction…"`, `preserveFocus: true`, `{ type: "OpenDirectionEditor" }`) — NEVER calls `cb.focusCanvas()`.
    - `add-director-note` (`"Director Note…"`, `preserveFocus: true`, `{ type: "OpenDirectorNoteEditor" }`) — NEVER calls `cb.focusCanvas()`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/arrangeNotationPaletteView.ts)" -le 500 && npx --prefix web vitest run src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts
  ```
- **`done_when`:** All 11 dynamic controls render inside `.jiwa-notation-grid--dynamics-6` dispatching `SetDynamic`, all 4 new tiles exist with `preserveFocus: true` strictly on `add-direction` and `add-director-note`, all 43 shortcut badges remain intact, and existing `arrangeErgonomicsViews.test.ts` passes.

---

### `EDUI-02` — Pure `InlineEditorFocusFence` & Lazy Arrange-Only `DirectionEditorPopoverView`
- **`deps`:** `["EDUI-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/inlineEditorFocusFence.ts` *(create — pure zero-DOM helper, `<= 60` LOC)*
  - `web/src/editor/adapters/directionEditorPopoverView.ts` *(create — `<= 300` LOC)*
- **Implementation Requirements:**
  - Create `web/src/editor/adapters/inlineEditorFocusFence.ts` exporting pure zero-DOM `InlineEditorFocusFence` (`armFocus`, `isMountedFor`, `markMounted`, `consumeFocusGrant`, `reset`) so both inline editors share it without pulling `directionEditorPopoverView.ts` into the eager entry chunk.
  - Export ISP-compliant `DirectionEditorPopoverCallbacks` (`1` method: `dispatch`), pure zero-DOM `DirectionEditorViewModel`, and `DirectionEditorPopoverView implements FocusableView` from `directionEditorPopoverView.ts`.
  - `public readonly root: HTMLDivElement` is a neutral empty container (`className = "jiwa-direction-editor-host"`, zero `data-testid`).
  - When `vm.visible` is `false` (`snap.posture !== "arrange"` or `snap.directionEditor === null` or `snap.score === null`): call `this.focusFence.reset(); this.refs = null; this.root.replaceChildren();` (strictly `0` DOM children, never merely `hidden = true`).
  - When `vm.visible` is `true`:
    - Mount `<aside class="jiwa-direction-editor-popover" data-testid="direction-editor-popover" role="dialog" aria-label="Direction Editor">` only when `!focusFence.isMountedFor(editor.openKey)`.
    - Populate required hooks strictly via `document.createElement`, `.textContent`, and `.value` (**zero** `innerHTML`, `outerHTML`, or `insertAdjacentHTML`):
      - `[data-testid="direction-category-select"]` (`technique`, `expression`, `tempo`, `rehearsal`)
      - `[data-testid="direction-placement-select"]` (`above`, `below`)
      - `[data-testid="direction-text-input"]` (`<input type="text">`)
      - `[data-testid="direction-editor-error"]` (`<p role="alert">`, synced on same-`openKey` re-renders without rebuilding input or losing user draft)
      - `[data-testid="direction-save-btn"]` (`type="submit"`)
      - `[data-testid="direction-delete-btn"]` (`type="button"`, `disabled = !vm.canDelete()`, clicking dispatches `{ type: "DeleteDirectionEditor" }`)
      - Optional `[data-testid="direction-add-another-btn"]` when `editor.spanId !== null` dispatching `{ type: "OpenDirectionEditor", forceNew: true }`.
    - Form `submit` (`Enter` in text input or Save click) prevents default and dispatches `{ type: "SaveDirectionEditor", category, text, placement }`.
    - `keydown` on dialog intercepts `Escape` (`preventDefault()`, `stopPropagation()`) and dispatches `{ type: "CancelFocusScope" }`.
    - `focus()` arms `focusFence` and focuses `direction-text-input` immediately if mounted; `render(snap)` fulfills armed focus once per `openKey` (`consumeFocusGrant`) so 60fps playhead ticks never steal focus from `direction-category-select` or buttons.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/directionEditorPopoverView.ts)" -le 300 && ! grep -nE "innerHTML|outerHTML|insertAdjacentHTML" web/src/editor/adapters/directionEditorPopoverView.ts
  ```
- **`done_when`:** `directionEditorPopoverView.ts` compiles cleanly (`<= 300` LOC), contains zero HTML-injection sinks, uses neutral-host `replaceChildren()` unmounting, and implements `InlineEditorFocusFence` + `DirectionEditorViewModel`.

---

### `EDUI-03` — Eager Per-Bar `DirectorNoteOverlayView` & Arrange-Only Editor
- **`deps`:** `["EDUI-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/directorNoteOverlayView.ts` *(create — `<= 380` LOC)*
- **Implementation Requirements:**
  - Export ISP-compliant `DirectorNoteOverlayCallbacks` (`1` method: `dispatch`), pure zero-DOM `DirectorNotePageProjection` (`projectPage`, `pageSignature`), pure zero-DOM `DirectorNoteEditorViewModel`, and `DirectorNoteOverlayView`.
  - **Per-page badge overlay (`attachPage`, `clearAll`, `renderPage`, `render`):**
    - `attachPage(pageIndex, pageEl)` appends `<div class="jiwa-director-note-layer" data-page-index="...">`.
    - `DirectorNotePageProjection.projectPage(...)` anchors `.jiwa-director-note-cluster` to each measure's top-right edge (`contentEndX`, `mNumBBox?.y ?? staffTop - 16`, clamped `[4..99]%` / `[0..96]%`) so badges never collide with `g.mNum` or left-edge `BarReviewOverlayView`.
    - Cache `lastPageSigs` per `pageIndex`; when signature is unchanged across 60fps `PlayheadTick` renders, skip DOM rebuild so badge DOM node identity stays identical (`badgeAfter === badgeBefore`).
    - When `snap.posture === "arrange"` (and not `readOnlyHashLock`): render `<button type="button" class="jiwa-director-note-badge" data-testid="director-note-badge" data-measure-id="..." data-note-id="...">` with `.textContent`, `.title`, and `aria-label`; stop propagation on `pointerdown` and `click` and dispatch `{ type: "OpenDirectorNoteEditor", measureId, noteId }`.
    - When `snap.posture === "rehearse"` and `snap.directorNotesVisibleInRehearse === true`: render read-only `<span class="jiwa-director-note-badge jiwa-director-note-badge--readonly" role="note" data-testid="director-note-badge" data-measure-id="..." data-note-id="...">` with zero click listeners (clicking is a strict no-op).
    - When `snap.posture === "rehearse"` and `snap.directorNotesVisibleInRehearse === false` (or `score === null`): clear all page layers via `replaceChildren()`.
  - **Neutral Arrange-only editor host (`public readonly editorHost: HTMLDivElement`):**
    - Neutral empty `<div class="jiwa-director-note-editor-host"></div>` with zero `data-testid`.
    - Whenever `!vm.editorOpen` (closed OR `snap.posture !== "arrange"`): call `this.focusFence.reset(); this.editorRefs = null; this.editorHost.replaceChildren();` — strictly **0** Arrange edit DOM nodes exist in Rehearse.
    - When `vm.editorOpen`: mount `<aside class="jiwa-director-note-editor" data-testid="director-note-editor" role="dialog" aria-label="Director Note Editor">` keyed by `openKey`, exposing `[data-testid="director-note-input"]` (`<textarea>`), `[data-testid="director-note-error"]` (`role="alert"`), `[data-testid="director-note-save-btn"]` (`type="submit"`), `[data-testid="director-note-delete-btn"]` (`disabled = !vm.canDelete()`), and optional `[data-testid="director-note-add-another-btn"]` when editing an existing `noteId`.
    - Save dispatches `{ type: "SaveDirectorNoteEditor", text }`; Delete dispatches `{ type: "DeleteDirectorNoteEditor" }`; `Escape` stops propagation and dispatches `{ type: "CancelFocusScope" }`; `Ctrl/Cmd+Enter` submits cleanly.
    - Expose `public focusEditor(): void` backed by `InlineEditorFocusFence` imported from `./inlineEditorFocusFence` (NEVER import from `./directionEditorPopoverView`, keeping `directionEditorPopoverView.ts` 100% isolated in its lazy Rollup chunk with `0 B` pulled into `index-*.js`).
    - Zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/directorNoteOverlayView.ts)" -le 380 && ! grep -nE "innerHTML|outerHTML|insertAdjacentHTML|directionEditorPopoverView" web/src/editor/adapters/directorNoteOverlayView.ts
  ```
- **`done_when`:** `directorNoteOverlayView.ts` compiles cleanly (`<= 380` LOC), has zero HTML-injection sinks, never imports `directionEditorPopoverView.ts`, caches per-page signatures, renders read-only badges in Rehearse, and empties `editorHost` via `replaceChildren()` whenever closed or in Rehearse.

---

### `EDUI-04` — `RehearseDockView` Notes Toggle, `SheetViewport`, `LazyStudioPanels`, `EditorShell` & Responsive CSS
- **`deps`:** `["EDUI-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/rehearseDockView.ts` *(modify — minimal `+22` LOC)*
  - `web/src/editor/adapters/sheetViewport.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/editor/adapters/lazyStudioPanels.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/editor/adapters/editorShell.ts` *(modify — minimal `+24` LOC)*
  - `web/src/styles/editor.css` *(modify — palette clear span, badges, popovers, Arrange SVG cursor, responsive fit)*
- **Implementation Requirements:**
  - **`rehearseDockView.ts`:**
    - Extend `RehearseDockViewModel` with `directorNotesCount`, `directorNotesVisible`, `directorNotesLabel()`, and `directorNotesAriaLabel()`.
    - Mount `this.directorNotesToggleBtn` (`class="jiwa-btn jiwa-mobile-tap"`, `data-testid="director-notes-toggle-btn"`, `aria-pressed="true"`) directly after `this.tempoRow` and **before** `this.mobileStageToggle` and `this.stageEl`.
    - Clicking dispatches `{ type: "ToggleDirectorNotesInRehearse" }`. Keep button always visible while dock is visible (even when `directorNotesCount === 0`) so `ac29` mobile `>= 44x44px` tap-target checks pass on every score.
  - **`sheetViewport.ts`:**
    - Add optional `readonly directorNoteView?: DirectorNoteOverlayView;` to `SheetViewportCallbacks` and `private posture: EditorPosture = "arrange";` updated inside `renderVisibility(snap)` (and set `this.root.dataset.posture = snap.posture`).
    - Wire `directorNoteView?.clearAll()` in `clear()` and `mountPages()`, `directorNoteView?.attachPage(page.pageIndex, pageEl)` + cached page render in `hydratePage()`, and add `renderDirectorNotes(snap)`.
    - In `handlePointerDown()`: ignore `.jiwa-director-note-layer, .jiwa-director-note-editor` targets; when `this.posture === "arrange"`, detect `ev.target.closest("g.dir[id], g.tempo[id], g.reh[id]")` and dispatch `{ type: "OpenDirectionEditorById", spanId: dirEl.id }` (stopping propagation and returning before drag-selection logic).
  - **`lazyStudioPanels.ts` (MUST stay `<= 500` LOC):**
    - Add optional `readonly directionEditor?: FocusableView;` on `ArrangePanelBundle` and optional `readonly directionEditor?: Comment;` on `LazyPanelAnchors` (created in `createLazyPanelAnchors()`).
    - Extend `DeferredFocusScope` with `"InlineTokenEditor"` (`ownerSlot() -> "arrange"`), extend `SLOT_DEMAND.arrange` with `|| s.directionEditor !== null`, dynamically import `./directionEditorPopoverView` in `loadArrangeBundle()`, mount before `a.directionEditor` (or `floatingHost` fallback), render in `renderArrangeBundle()`, and focus in `tryFocusLoaded()` when `intent.scope === "InlineTokenEditor"`.
  - **`editorShell.ts`:**
    - Instantiate `this.directorNoteView = new DirectorNoteOverlayView({ dispatch })`, pass to `SheetViewport`, append `this.directorNoteView.editorHost` and `anchors.directionEditor` into `app`, call `this.viewport.renderDirectorNotes(snap)` in `executeRender()` and `renderViews()`.
    - Route `case "FocusScopeElement":` for `eff.scope === "InlineTokenEditor"`: route `target === "director-note-editor"` (or `snap.directorNoteEditor !== null`) to `this.directorNoteView.focusEditor()`, and otherwise route to `this.lazyPanels.requestFocus("InlineTokenEditor")`.
  - **`web/src/styles/editor.css`:**
    - Add `.jiwa-notation-btn--dynamic-clear` (`grid-column: span 2`), `.jiwa-director-note-layer` (`z-index: var(--z-badge)`), `.jiwa-director-note-cluster` (`transform: translate(-100%, -100%)`), `.jiwa-director-note-badge` / `--readonly`, `.jiwa-direction-editor-popover` & `.jiwa-director-note-editor` (`z-index: var(--z-popover)`), `.jiwa-inline-editor-error`, and Arrange cursor rules for `g.dir[id], g.tempo[id], g.reh[id]`. Verify zero horizontal overflow on `1440x900` and `390x844`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/lazyStudioPanels.ts)" -le 500 && test "$(wc -l < web/src/editor/adapters/sheetViewport.ts)" -le 500 && git diff --exit-code web/vite.config.ts web/src/editor/domain/ports.ts && npm --prefix web run test
  ```
- **`done_when`:** TypeScript typecheck and all existing Vitest suites pass with zero regressions, `lazyStudioPanels.ts` and `sheetViewport.ts` remain `<= 500` LOC, and `web/vite.config.ts` and `web/src/editor/domain/ports.ts` have zero diff.

---

### `EDUI-05` — Comprehensive Vitest Adapter, XSS, Focus-Fence, Airgap & Coordinator Suites
- **`deps`:** `["EDUI-04"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/__tests__/directionEditorPopoverView.test.ts` *(create)*
  - `web/src/editor/adapters/__tests__/directorNoteOverlayView.test.ts` *(create)*
  - `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts` *(modify)*
  - `web/src/editor/adapters/__tests__/rehearseDock.test.ts` *(modify)*
  - `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` *(modify)*
  - `web/src/editor/adapters/__tests__/viewportAndFile.test.ts` *(modify)*
- **Implementation Requirements:**
  - **`arrangeErgonomicsViews.test.ts` (`AC-5`, Mutant `M7`):**
    - Assert all 11 dynamic buttons (`dyn-ppp`..`dyn-fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear`) exist inside `.jiwa-notation-grid--dynamics-6`, `dyn-clear` carries `.jiwa-notation-btn--dynamic-clear`, and clicking `dyn-sfz` / `dyn-clear` dispatches `SetDynamic` (`"sfz"` / `null`) and calls `focusCanvas()`.
    - Assert `tech-pizz` and `tech-arco` dispatch `QuickTechniqueDirection` (`"pizz."` / `"arco"`) and call `focusCanvas()`.
    - Assert `add-direction` and `add-director-note` dispatch `OpenDirectionEditor` / `OpenDirectorNoteEditor` and MUST NOT call `focusCanvas()` (`preserveFocus: true`).
    - Keep all `43` shortcut `<kbd>` badge assertions intact.
  - **`directionEditorPopoverView.test.ts` (`AC-6`, Mutants `M8`, `M9`):**
    - Assert neutral host has `children.length === 0` when closed or in Rehearse (`querySelectorAll('[data-testid="direction-editor-popover"]').length === 0`).
    - Assert open in Arrange mounts `direction-editor-popover`, `direction-category-select`, `direction-text-input`, `direction-save-btn`, `direction-delete-btn` (`disabled` in create mode, enabled in edit mode when `spanId !== null`).
    - Assert `Enter`/submit dispatches `SaveDirectionEditor`, Delete dispatches `DeleteDirectionEditor`, `Escape` dispatches `CancelFocusScope` and stops propagation.
    - Assert `InlineEditorFocusFence`: focuses `direction-text-input` once per `openKey`, preserves user draft text and `<select>` focus across 30 `PlayheadTick` re-renders, and updates inline error cleanly without rebuilding input.
    - **XSS test (`F-1`):** Render/save `<img src=x onerror="window.__xss=1">` -> assert literal value/text, `(window as { __xss?: unknown }).__xss === undefined`, `0` `<img>` elements, and static source check verifying zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`.
  - **`directorNoteOverlayView.test.ts` (`AC-7`, `AC-8`, Mutants `M8`, `M9`, `M13`):**
    - Assert top-right bar anchoring (`contentEndX`, `mNumBBox.y`) via `DirectorNotePageProjection.projectPage`.
    - Assert 60fps signature caching: 30 `PlayheadTick` renders preserve exact DOM node identity (`badgeAfter === badgeBefore`); editing/deleting a note invalidates the cache immediately.
    - Assert Arrange badge click dispatches `OpenDirectorNoteEditor { measureId, noteId }`; editor Save/Delete/Escape dispatch `SaveDirectorNoteEditor` / `DeleteDirectorNoteEditor` / `CancelFocusScope`.
    - Assert Rehearse posture: `editorHost.children.length === 0` (`0` edit DOM nodes for `director-note-editor`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn`), badges render as read-only `<span role="note">`, clicking a badge in Rehearse dispatches `0` actions (`AC8-B1`), and `directorNotesVisibleInRehearse: false` clears all badges.
    - **XSS test (`F-1`):** Render Bar 2 note `<img src=x onerror="window.__xss=1">` in both Arrange and Rehearse -> assert literal `.textContent`, `window.__xss === undefined`, `0` `<img>` nodes, and static source check verifying zero `innerHTML`/`outerHTML`/`insertAdjacentHTML`.
  - **`rehearseDock.test.ts` (`AC-8`, Mutant `M10`):**
    - Assert `[data-testid="director-notes-toggle-btn"]` has `.jiwa-mobile-tap`, is visible even when score has `0` notes (`"Notes"`), updates to `"Notes (2)"` when notes exist, syncs `aria-pressed`, precedes `mobile-stage-toggle` and `.jiwa-stage-2d`, and dispatches `{ type: "ToggleDirectorNotesInRehearse" }`.
  - **`lazyStudioPanels.test.ts` (`AC-6`, Mutant `M14`):**
    - Assert default `loadArrangeBundle()` loads `directionEditor`, mounts it in Arrange, defers `"InlineTokenEditor"` focus until loaded (and cancels if `Escape` occurred before resolve), and preserves backward compatibility with existing mock `ArrangePanelBundle` fixtures omitting `directionEditor`.
  - **`viewportAndFile.test.ts` (`AC-6`, `AC-7`):**
    - Assert clicking `<g class="dir" id="dir_1">`, `<g class="tempo" id="dir_2">`, `<g class="reh" id="dir_3">` dispatches `OpenDirectionEditorById` in Arrange and is ignored in Rehearse; assert clicks inside `.jiwa-director-note-layer` do not start canvas drag selection.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- arrangeErgonomicsViews.test.ts directionEditorPopoverView.test.ts directorNoteOverlayView.test.ts rehearseDock.test.ts lazyStudioPanels.test.ts viewportAndFile.test.ts
  ```
- **`done_when`:** All six adapter unit test files pass with zero failures, covering every `AC-5`–`AC-8` requirement and mutant killers `M7`–`M14`.

---

### `EDUI-06` — Offline Chromium Playwright E2E Suite (`expressive-directions-and-director-notes.spec.ts`)
- **`deps`:** `["EDUI-05"]`
- **`blast_radius`:**
  - `web/e2e/expressive-directions-and-director-notes.spec.ts` *(create — offline Chromium Playwright E2E suite)*
- **Implementation Requirements:**
  - Attach `attachOfflineGuard(page)` plus an HTTP `>= 400` response tracker (`expect(httpErrors).toEqual([])`) so zero console errors, zero `pageerror`, zero external network requests, and zero HTTP `>= 400` responses are enforced across every test.
  - Ensure the file contains every static hook verified by `scripts/goal-expressive-directions-oracle.sh`: `dyn-sfz`, `dyn-clear`, `tech-pizz`, `direction-editor-popover`, `direction-text-input`, `director-note-editor`, `director-note-input`, `director-note-badge`, and `director-notes-toggle-btn`.
  - **Scenario 1 — Check 9 (`AC-9`: Expanded Dynamics, `pizz.`/`arco`, Inline Popover, Focus Isolation, SVG BBoxes & Undo/Redo):**
    1. Set viewport `1440x900`, navigate to `/?audio=synth`, click real `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`), wait for `.jiwa-page svg g.note` count `>= 60` (`242` notes) and initial `<g class="dynam">` count `16`.
    2. Switch left dock to `[data-testid="dock-tab-notation"]`.
    3. Click `[data-tool-id="dyn-sfz"]` (Bar 1 Beat 1 `mf` -> `sfz`) -> assert `<g class="dynam">` count invariant (`16`) and first `<g class="dynam">` has positive `boundingBox()` (`width > 0`, `height > 0`).
    4. Click `[data-tool-id="dyn-mf"]` -> assert `<g class="dynam">` count invariant (`16`).
    5. Click `[data-tool-id="dyn-clear"]` -> assert `<g class="dynam">` count drops (`15`).
    6. Press Undo (`Control+z` / `Meta+z` via platform modifier) and Redo -> assert `<g class="dynam">` count restores (`15 -> 16 -> 15`).
    7. Click `[data-tool-id="tech-pizz"]`, advance cursor (`ArrowRight`), click `[data-tool-id="tech-arco"]` -> assert `<g class="dir">` elements contain `"pizz."` and `"arco"` with positive bounding boxes.
    8. Click `[data-tool-id="add-direction"]` -> assert `[data-testid="direction-editor-popover"]` is visible and `[data-testid="direction-text-input"]` is focused. Record current `.jiwa-page svg g.note` count. Select `"expression"` in `[data-testid="direction-category-select"]`, type `"dolce cantabile"` via `page.keyboard.type(...)` (exercises `a`–`e` and `Space`), assert note count is unchanged (zero pitch insertion) and `.jiwa-active-bar-glow` is not playing (zero Space playback leakage). Submit via `Enter` (`[data-testid="direction-save-btn"]` closes popover) -> assert `<g class="dir">` contains `"dolce cantabile"` with positive bounding box.
    9. Export `.jiwa.json` via `exportJiwaJsonText(page)`, parse `ScoreDTO`, and verify persisted dynamic and direction spans (`pizz.`, `arco`, `dolce cantabile`).
  - **Scenario 2 — Check 10 (`AC-10`: Bar 2 Director Note Create/Edit, Cold-Reload `.jiwa.json` Persistence, Rehearse Read-Only Toggle & Zero Edit DOM Airgap):**
    1. Navigate to `/?audio=synth`, click `[data-testid="hero-open-score-btn"]`, switch to `[data-testid="dock-tab-notation"]`, move cursor to Bar 2 (e.g. click Bar 2 note or `Control+ArrowRight` / `ArrowRight` until bar readout shows Bar 2).
    2. Click `[data-tool-id="add-director-note"]` -> assert `[data-testid="director-note-editor"]` is visible and `[data-testid="director-note-input"]` is focused. Record note count; type `"Breathe before bar 2 cadence"` via `page.keyboard.type(...)` (contains `a`–`e` and `Space`); assert note count unchanged and playback not started. Click `[data-testid="director-note-save-btn"]`.
    3. Assert `[data-testid="director-note-badge"][data-measure-id="m_2"]` is visible with exact text `"Breathe before bar 2 cadence"`.
    4. Click the Bar 2 badge -> assert edit-in-place opens with existing text and `[data-testid="director-note-delete-btn"]` enabled -> update text to `"Breathe before bar 2 cadence (mf)"` -> click `[data-testid="director-note-save-btn"]` -> assert updated badge text (`1` badge on `m_2`, zero duplicate).
    5. Export `.jiwa.json` via `exportJiwaJsonText(page)`.
    6. Cold-reload to Studio Home (`page.goto("/?audio=synth")`, wait for `[data-testid="empty-import-json-btn"]`), import saved `.jiwa.json` via filechooser on `[data-testid="empty-import-json-btn"]`.
    7. Assert Bar 2 `[data-testid="director-note-badge"][data-measure-id="m_2"]` is restored with `"Breathe before bar 2 cadence (mf)"`.
    8. Focus `.jiwa-sheet` and press `\` to switch to Rehearse posture.
    9. Assert Bar 2 `[data-testid="director-note-badge"]` is visible read-only AND assert `count === 0` for all 5 Arrange edit selectors (`director-note-editor`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn`, `direction-editor-popover`).
    10. Assert `[data-testid="director-notes-toggle-btn"]` is visible with `aria-pressed="true"`; click to hide -> assert `aria-pressed="false"` and `director-note-badge` count `0`; click again -> assert `aria-pressed="true"` and Bar 2 badge visible again.
    11. Verify zero horizontal overflow (`scrollWidth <= innerWidth + 1`) on desktop (`1440x900`) and mobile (`390x844`), and assert `0` console/page/external/HTTP `>= 400` errors.
- **`oracle`:**
  ```bash
  (cd web && npx playwright test e2e/expressive-directions-and-director-notes.spec.ts --reporter=list)
  ```
- **`done_when`:** Both Playwright E2E scenarios pass cleanly offline in headless Chromium with positive SVG bounding boxes, verified `.jiwa.json` persistence, verified Rehearse airgap, and zero console/page/network errors.

---

### `EDUI-07` — Full Deterministic Verification, Regression Suite, Bundle/Ontology Audit & `10/11` Oracle Gate
- **`deps`:** `["EDUI-06"]`
- **`blast_radius`:**
  - Verification-only gate (`0` product code changes unless fixing a failing check within allowed paths).
- **Implementation Requirements:**
  - Run Go core tests, TypeScript typecheck, full Vitest suite (including `domainPurity.test.ts`), production Vite build + bundle/chunk budget audit (`index-*.js <= 163,840 B` raw and `<= 61,440 B` gz, `>= 4` chunks), Playwright new spec + regressions (`fast-boot-and-secular-demo.spec.ts`, `ac29-rehearsal-dock-mobile-stage-share.spec.ts`), `bizwf ontology check`, Charter Allowed/Forbidden path diff verification (`git diff --name-only`), and `./scripts/goal-expressive-directions-oracle.sh`.
  - Confirm `./scripts/goal-expressive-directions-oracle.sh` reports `10/11` checks PASS (`BIZWF_ORACLE_METRIC=90.91`), turning `check:e2e-dynamics-sfz-pizz-and-text-editing` and `check:e2e-director-notes-arrange-and-rehearse` green with zero regressions on checks 1–8 (only check 11 multi-part voice character editing remains for Vertical Epic 5).
  - Record exact command outputs, bundle byte measurements, test counts, and oracle summary in `domains/editor-directions-ui-and-e2e/06-software.md`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  git diff --exit-code web/src/editor/domain/ports.ts web/vite.config.ts docs/ontology.cue && \
  (cd web && npx playwright test e2e/expressive-directions-and-director-notes.spec.ts e2e/fast-boot-and-secular-demo.spec.ts e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts --reporter=list) && \
  bizwf ontology check --repo . && \
  (./scripts/goal-expressive-directions-oracle.sh || true) | tee /tmp/jiwa-oracle-out.txt && \
  grep -q "EXPRESSIVE_DIRECTIONS_SUMMARY: checks=10/11" /tmp/jiwa-oracle-out.txt
  ```
- **`done_when`:** All unit, typecheck, build, bundle, ontology, Playwright regression, and `10/11` (`90.91%`) goal oracle gates pass with every changed file strictly inside Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`).
