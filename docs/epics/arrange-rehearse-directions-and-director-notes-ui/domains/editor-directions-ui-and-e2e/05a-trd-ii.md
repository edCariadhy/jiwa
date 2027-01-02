# 05a. TRD II — Domain & Essential Complexity Design (`editor-directions-ui-and-e2e`)

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `editor-directions-ui-and-e2e` *(Wave 2 of 2 — executes strictly after Wave 1 `editor-directions-domain` merges to `main`)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`editor-directions-ui-and-e2e`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-editor-directions-ui-and-e2e-state.excalidraw](../../diagrams/05a-editor-directions-ui-and-e2e-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero edits to `docs/ontology.cue`, `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, or `pkg/core/**`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/arrangeNotationPaletteView.ts`, `web/src/editor/adapters/inlineEditorFocusFence.ts`, `web/src/editor/adapters/directionEditorPopoverView.ts`, `web/src/editor/adapters/directorNoteOverlayView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/rehearseDockView.ts`, `web/src/editor/adapters/sheetViewport.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/arrangeErgonomicsViews.test.ts`, `web/src/editor/adapters/__tests__/directionEditorPopoverView.test.ts`, `web/src/editor/adapters/__tests__/directorNoteOverlayView.test.ts`, `web/src/editor/adapters/__tests__/rehearseDock.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/adapters/__tests__/viewportAndFile.test.ts`, `web/e2e/expressive-directions-and-director-notes.spec.ts`  
> **Frozen / Forbidden Paths:** `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-expressive-directions-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

Wave 1 supplies the pure state transitions, `SetDynamic` command builders, and `InlineTokenEditor` focus contracts, leaving Wave 2 to deliver the interactive Arrange and Rehearse views without regressing cold-boot bundle size, XSS safety, or mobile dock layout. This design isolates pure geometry projection, ViewModel derivation, and monotonic `openKey` focus fencing inside zero-DOM helper classes while wiring the expanded palette, lazy inline direction popover, eager per-bar Director Notes overlay, and always-visible Rehearse toggle behind narrow interfaces (`<= 4` methods each). Neutral empty edit hosts (`replaceChildren()` on close or Rehearse) guarantee zero Arrange edit DOM leakage and lift `./scripts/goal-expressive-directions-oracle.sh` from `8/11` (`72.73%`) to `10/11` (`90.91%`).

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Expanded Palette** | 11 contiguous dynamic buttons (`ppp..fff`, `sfz`, `fp`, 2-col `dyn-clear`) + 4 tiles (`tech-pizz`, `tech-arco`, `add-direction`, `add-director-note`) with `preserveFocus: true` on popover triggers |
| **Lazy Direction Popover** | `directionEditorPopoverView.ts` loaded dynamically inside `LazyStudioPanels.loadArrangeBundle()` (`0 B` entry JS impact, zero `vite.config.ts` edits, `0` chunks on `#s=` Rehearse) |
| **Eager Director Notes Overlay** | `directorNoteOverlayView.ts` projects top-right bar clusters (`contentEndX`, `--z-badge: 15`) with per-page signature caching, safe `.textContent` only, and hard `replaceChildren()` edit teardown in Rehearse |
| **Focus Race Protection** | `InlineEditorFocusFence` coordinates `EditorShell.runEffects` -> `renderViews` order via monotonic `openKey`, auto-focusing once on open and never stealing focus during 60fps playhead ticks |
| **Rehearse Dock Toggle** | `[data-testid="director-notes-toggle-btn"]` (`.jiwa-mobile-tap`, always visible, `>= 44x44px` on `390x844` mobile) placed after `tempoRow` and before `mobileStageToggle` + `stageEl` |
| **Offline E2E & Budgets** | `web/e2e/expressive-directions-and-director-notes.spec.ts` verifies SVG `<g class="dynam">` & `<g class="dir">` positive bboxes, Undo/Redo, `.jiwa.json` reload, Rehearse airgap, and `10/11` oracle |

---

## Worked Example (Palette Replace/Clear, Inline Popover Typing, Bar 2 Persistence & Rehearse Airgap)

Trace arranger Nadia, choir director Bima, and singer Sinta working on the real 16-bar Ode to Joy demo offline:

1. **Boot & Open Notation Palette:** Nadia opens `/?audio=synth` and clicks `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`). Verovio renders 16 bars (`242` notes, `16` initial `<g class="dynam">` elements with `mf` on Bar 1 Beat 1). Nadia switches the Arrange left dock to `[data-testid="dock-tab-notation"]`.
2. **Lossless Dynamics & Quick Techniques:** With `selection === null`, Nadia clicks `[data-tool-id="dyn-sfz"]`, `[data-tool-id="dyn-mf"]`, and `[data-tool-id="dyn-clear"]` — each dispatches `SetDynamic` (`"sfz"`, `"mf"`, `null`) and returns focus to the canvas (`preserveFocus` unset). She clicks `[data-tool-id="tech-pizz"]`, steps right, and clicks `[data-tool-id="tech-arco"]`, engraving plain-text `<g class="dir">` elements `"pizz."` and `"arco"` with positive SVG bounding boxes.
3. **Isolated Inline Direction Authoring:** Nadia clicks `[data-tool-id="add-direction"]` (`preserveFocus: true`). `LazyStudioPanels` already holds the lazy `directionEditorPopoverView` bundle; `EditorShell.runEffects` arms `requestFocus()` on the popover, and `renderViews()` mounts `[data-testid="direction-editor-popover"]` into its neutral host and focuses `direction-text-input` once for `openKey`. Nadia chooses `"expression"` in `direction-category-select` and types `"dolce cantabile"` (letters `a`–`e` and `Space` stay isolated under `InlineTokenEditor` scope — zero notes inserted, zero playback triggered). Pressing `Enter` dispatches `SaveDirectionEditor`, unmounting the popover via `replaceChildren()`. Clicking the engraved `<g class="dir" id="...">` later reopens edit-in-place mode with `direction-delete-btn` enabled.
4. **Bar 2 Director Note & Cold-Reload Persistence:** Bima steps to Bar 2 (`m_2`), clicks `[data-tool-id="add-director-note"]`, types `"Breathe before bar 2 cadence"`, and saves. `DirectorNotePageProjection` anchors `[data-testid="director-note-badge"]` at Bar 2's top-right edge (`contentEndX`, `translate(-100%, -100%)`), completely clear of Bar 2's measure number (`g.mNum`) and left-edge `BarReviewOverlayView`. Clicking the badge reopens edit-in-place mode (`noteId` preserved) to refine the text without duplicating the note. Exporting `.jiwa.json`, reloading to Studio Home, and re-importing via `[data-testid="empty-import-json-btn"]` restores the exact Bar 2 badge.
5. **Rehearse Read-Only Toggle & Hard DOM Airgap:** Sinta presses `\` to enter Rehearse. Both `DirectionEditorPopoverView.root` and `DirectorNoteOverlayView.editorHost` call `replaceChildren()`, leaving **0** Arrange edit DOM nodes anywhere in the document. Bar 2 renders a read-only `<span role="note" data-testid="director-note-badge">` via `.textContent` (clicking it does nothing). Clicking `[data-testid="director-notes-toggle-btn"]` (`"Notes (1)"`, `aria-pressed="true"`) toggles badges off (`aria-pressed="false"`, `0` badges) and back on with zero AST mutation and zero dirty-state change.

---

## 1. First-Principles Domain Invariants

Before naming any concrete DOM tag, CSS selector, or Playwright locator, `editor-directions-ui-and-e2e` is governed by three formal adapter state machines (`SD-1`, `SD-2`, `SD-3`) and nine irreducible invariants:

```text
SD-1 (Direction Popover Host):    HostState    x (RenderSnap | RequestFocus | InputEdit | Submit | Delete | Escape) -> HostState' U Action
SD-2 (Director Note Overlay):     OverlayState x (AttachPage | RenderSnap | RequestFocus | ClickBadge | ToggleReh)  -> OverlayState' U Action
SD-3 (Palette, Viewport & Dock):  ChromeState  x (ToolClick | PointerDownSvg | RenderSnap | ToggleNotes)            -> ChromeState' U Action
```

![Layer-3 Adapter & UI State Machines](../../diagrams/05a-editor-directions-ui-and-e2e-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-editor-directions-ui-and-e2e-state.excalidraw](../../diagrams/05a-editor-directions-ui-and-e2e-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Strict Command-Only Mutation & Wave Boundary (`AGENTS.md`, `docs/ontology.cue`):**
   - No adapter file in `web/src/editor/adapters/**` may mutate `ScoreDTO`, `SpanDTO`, or `DirectorNoteDTO` directly. Every score or UI state change dispatches typed Wave 1 `EditorAction` values (`SetDynamic`, `QuickTechniqueDirection`, `OpenDirectionEditor`, `OpenDirectionEditorById`, `SaveDirectionEditor`, `DeleteDirectionEditor`, `OpenDirectorNoteEditor`, `SaveDirectorNoteEditor`, `DeleteDirectorNoteEditor`, `ToggleDirectorNotesInRehearse`, `CancelFocusScope`).
   - Zero edits to `web/src/editor/domain/**`, `web/src/editor/domain/ports.ts` (locked at `15` exported interfaces), `web/vite.config.ts`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, or `pkg/core/**`.
2. **True Rehearse DOM Airgap — Unmounted Neutral Hosts (`AC-6`, `AC-7`, `AC-8`):**
   - Both `DirectionEditorPopoverView` and `DirectorNoteOverlayView`'s editor host MUST be neutral empty containers carrying **zero** editor `data-testid` attributes.
   - Whenever `snap.posture !== "arrange"` or the corresponding editor snapshot field is `null`, the view MUST call `host.replaceChildren()` (never merely `hidden = true`). In Rehearse posture, `document.querySelectorAll('[data-testid="director-note-editor"], [data-testid="director-note-input"], [data-testid="director-note-save-btn"], [data-testid="director-note-delete-btn"], [data-testid="direction-editor-popover"]').length` MUST equal **0**.
   - In Rehearse posture, rendered `[data-testid="director-note-badge"]` elements MUST be non-interactive read-only `<span role="note">` elements; clicking one MUST NOT dispatch any open-editor action.
3. **Zero-HTML-Injection XSS Invariant (`AC-6`, `AC-7`):**
   - Neither `directionEditorPopoverView.ts` nor `directorNoteOverlayView.ts` may contain `innerHTML`, `outerHTML`, or `insertAdjacentHTML`.
   - Every user-authored string (direction text, Director Note text, inline validation error, tooltip, ARIA label) MUST be written strictly via `.textContent`, `.value`, `.title`, or `setAttribute("aria-label", ...)`. Injecting `<img src=x onerror="window.__xss=1">` MUST render literal text with `window.__xss === undefined` and `0` `<img>` child nodes.
4. **Effect-Before-Render Focus Ordering & `openKey` Fencing (`AC-3`, `AC-6`, `AC-7`):**
   - In `EditorShell.dispatch()`, `this.runEffects(effects, state)` executes **before** `this.renderViews(this.session.snapshot())`. Calling `.focus()` synchronously inside `runEffects` before the neutral host mounts the form fails silently.
   - Therefore both inline editor views MUST encapsulate an `InlineEditorFocusFence` keyed by Wave 1's monotonic `openKey`: `requestFocus()` arms focus intent (and focuses immediately only if `mountedOpenKey === openKey`); `render(snap)` mounts DOM for a new `openKey`, fulfills armed focus once (`textInput.focus({ preventScroll: true })`), and NEVER re-focuses or rebuilds the form while `openKey` is unchanged — protecting live user typing and `<select>` focus across 60fps `PlayheadTick` and hover updates.
5. **Palette Layout Rhythm, Backward-Compatible Shortcuts & `preserveFocus` Hygiene (`AC-5`):**
   - All 11 dynamic tools MUST remain contiguous with `layout: "dynamic"` inside `.jiwa-notation-grid--dynamics-6`: Row 1 (`dyn-ppp`, `dyn-pp`, `dyn-p`, `dyn-mp`, `dyn-mf`, `dyn-f`) and Row 2 (`dyn-ff`, `dyn-fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear` spanning 2 columns via `.jiwa-notation-btn--dynamic-clear`).
   - All 4 new tiles (`tech-pizz`, `tech-arco`, `add-direction`, `add-director-note`) append to the existing 14 `Expression & Lyrics` tiles (`18` total tiles = `9` even rows) with all `43` existing `<kbd>` shortcut badges preserved intact.
   - `add-direction` and `add-director-note` MUST set `preserveFocus: true` (never calling `cb.focusCanvas()` on click); `dyn-*`, `tech-pizz`, and `tech-arco` MUST keep `preserveFocus` unset so keyboard focus returns immediately to the canvas.
6. **Collision-Free Per-Bar Anchoring & 60fps Signature Caching (`AC-7`):**
   - `DirectorNotePageProjection` MUST anchor `.jiwa-director-note-cluster` to each measure's top-right content edge (`contentEndX`, measure-number top `mNumBBox.y ?? staffTop - 16`, `translate(-100%, -100%)`, `z-index: var(--z-badge)`) so Director Note badges never collide with `g.mNum` or left-edge `BarReviewOverlayView` (`bbox.x`, `translate(-50%, -100%)`).
   - `DirectorNoteOverlayView` MUST cache per-page projection signatures (`lastPageSigs: Map<number, string>`) so 60fps `PlayheadTick` renders skip DOM rebuilds and preserve exact badge node identity (`badgeAfter === badgeBefore`).
   - `SheetViewport.hydratePage()` MUST attach and hydrate `DirectorNoteOverlayView` for virtualized pages (`> 4` pages under `IntersectionObserver`), and `handlePointerDown()` MUST ignore clicks inside `.jiwa-director-note-layer, .jiwa-director-note-editor`.
7. **Always-Visible Rehearse Toggle & Mobile `44x44px` / DOM Order Preservation (`AC-8`, `ac29`, `ac17`):**
   - `[data-testid="director-notes-toggle-btn"]` (`class="jiwa-btn jiwa-mobile-tap"`) MUST stay visible in `RehearseDockView` even when the score has `0` Director Notes so `ac29-rehearsal-dock-mobile-stage-share.spec.ts` sees every `.jiwa-mobile-tap` button visible at `>= 44x44px` on `390x844` mobile with `scrollWidth <= innerWidth + 1`.
   - It MUST be inserted directly after `tempoRow` and **before** `mobileStageToggle` and `stageEl`, preserving the M7.3 invariant that desktop `.jiwa-stage-2d` precedes `mobile-stage-popover`.
8. **Zero `vite.config.ts` Edits, Lazy Chunk Split & Bundle Ceilings (`AC-6`, `AC-8`, `AC-11`):**
   - `directionEditorPopoverView.ts` is imported dynamically inside `LazyStudioPanels.loadArrangeBundle()` (never statically imported by `editorShell.ts` or `main.ts`), letting Rollup emit it lazily with **0 B** added to `index-*.js` and **0** `arrange-*` chunks loaded on `#s=` Rehearse links.
   - `directorNoteOverlayView.ts` is wired eagerly in `EditorShell`/`SheetViewport` outside `ARRANGE_RE` so Rehearse `#s=` links render read-only bar notes without loading `arrange-*` chunks.
   - `web/dist/assets/index-*.js` MUST remain `<= 160 KB` (`163,840 B`) raw and `<= 60 KB` (`61,440 B`) gzipped across `>= 4` chunks; `ArrangePanelBundle.directionEditor?` and `LazyPanelAnchors.directionEditor?` MUST remain optional for 100% backward compatibility with existing mock bundles in `lazyStudioPanels.test.ts`.
9. **Verovio 4.5.1 SVG Semantics & Offline E2E Honesty (`AC-9`, `AC-10`, `AGENTS.md` §3):**
   - Verovio 4.5.1 renders `<dynam>` with SMuFL glyphs (NOT plain ASCII `"sfz"` text), whereas `<dir>` renders plain UTF-8 `<tspan>` text (`"pizz."`, `"arco"`, `"dolce"`).
   - `web/e2e/expressive-directions-and-director-notes.spec.ts` MUST invoke the real `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`) entry point, verify `<g class="dynam">` via positive bounding boxes + count deltas (`16 -> 16 -> 15`) + parsed `.jiwa.json` AST spans, verify `<g class="dir">` text and positive bounding boxes, prove `A`–`G` and `Space` isolation, prove `.jiwa.json` cold-reload persistence, prove Rehearse read-only toggle + `0` Arrange edit DOM nodes, and assert `0` console/page/external/HTTP `>= 400` errors.

---

## 2. Essential Complexity (Pure Domain Core)

Although Wave 2 lives under `web/src/editor/adapters/`, all non-trivial UI projection, visibility gating, focus fencing, and geometry math MUST be isolated into **pure, zero-DOM, testable classes** with concrete behavior (`coding-ontology/v1` — zero anemic `0`-method structs, zero DOM globals in pure classes):

| Pure Unit | Module | Pattern | Behavioral Responsibility |
| :--- | :--- | :--- | :--- |
| **`InlineEditorFocusFence`** | `inlineEditorFocusFence.ts` *(zero-DOM shared helper outside `ARRANGE_RE`)* | State Machine | Tracks `(mountedOpenKey, lastFocusedOpenKey, pendingFocus)` with `armFocus()`, `isMountedFor(openKey)`, `markMounted(openKey)`, `consumeFocusGrant(openKey, inInlineScope)`, and `reset()` so effect-before-render and 60fps ticks never drop or steal focus (keeps `directionEditorPopoverView.ts` 100% isolated in its lazy chunk) |
| **`DirectionEditorViewModel`** | `directionEditorPopoverView.ts` | Value Object | Frozen projection from `EditorSnapshot` (`fromSnapshot(snap)`, `isOpen()`, `isEditMode()`, `canDelete()`, `headingText()`, `categoryOptions()`) encapsulating Arrange-only visibility, delete enablement (`spanId !== null`), and edit vs. create labels |
| **`DirectorNotePageProjection`** | `directorNoteOverlayView.ts` | Pure Projection Strategy | Pure geometry projection (`projectPage(pageIndex, viewBox, rendered, notes, activeNoteId)`, `pageSignature(posture, visible, clusters)`) grouping notes by `measureId`, clamping top-right coordinates to `[4..99]%` / `[0..96]%`, and computing deterministic signature keys for 60fps caching |
| **`DirectorNoteEditorViewModel`** | `directorNoteOverlayView.ts` | Value Object | Frozen projection (`fromSnapshot(snap)`, `isEditorOpen()`, `areBadgesVisible()`, `isReadOnlyBadges()`, `canDelete()`, `headingText()`) enforcing the Arrange-only editor rule and Rehearse read-only toggle semantics |
| **`NotationPaletteViewModel`** *(extended)* | `arrangeNotationPaletteView.ts` | Value Object | Existing frozen ViewModel updated cleanly (keeps `isPressed`, `isDisabled`, read-only lock) alongside expanded `NOTATION_ACCORDION_GROUPS` |
| **`RehearseDockViewModel`** *(extended)* | `rehearseDockView.ts` | Value Object | Adds `directorNotesCount`, `directorNotesVisible`, `directorNotesLabel()` (`"Notes"` vs `"Notes (N)"`), and `directorNotesAriaLabel()` (`"Hide director notes"` / `"Show director notes"`) |

### 2.1 Pure Focus Fence State Machine (`InlineEditorFocusFence`)

To guarantee deterministic focus handoff despite `EditorShell.dispatch()` invoking `runEffects()` before `renderViews()` and running 60fps `PlayheadTick` renders while an editor is open:

```ts
export class InlineEditorFocusFence {
  private mountedOpenKey: number | null = null;
  private lastFocusedOpenKey: number | null = null;
  private pendingFocus = false;

  public armFocus(): void {
    this.pendingFocus = true;
  }

  public isMountedFor(openKey: number): boolean {
    return this.mountedOpenKey === openKey;
  }

  public markMounted(openKey: number): void {
    this.mountedOpenKey = openKey;
  }

  public consumeFocusGrant(openKey: number, inInlineScope: boolean): boolean {
    if (!inInlineScope) return false;
    if (!this.pendingFocus && this.lastFocusedOpenKey === openKey) return false;
    this.lastFocusedOpenKey = openKey;
    this.pendingFocus = false;
    return true;
  }

  public reset(): void {
    this.mountedOpenKey = null;
    this.lastFocusedOpenKey = null;
    this.pendingFocus = false;
  }
}
```

- **State invariant:**
  - Opening editor with `openKey = 1`: `FocusScopeElement` calls `armFocus()`; next `render(snap)` sees `!isMountedFor(1)`, mounts DOM, calls `markMounted(1)`, calls `consumeFocusGrant(1, true) === true`, focuses text input once (`lastFocusedOpenKey = 1`, `pendingFocus = false`).
  - Subsequent `PlayheadTick` or inline validation error with `openKey = 1`: `isMountedFor(1) === true` (DOM preserved, user draft untouched), `consumeFocusGrant(1, true) === false` (zero focus theft away from `<select>` or buttons).
  - Switching to "+ Add another" or clicking a different bar badge (`openKey = 2`): `!isMountedFor(2)` remounts cleanly for the new target, `consumeFocusGrant(2, true) === true` focuses the new input once.
  - Closing editor (`editor === null` or `posture !== "arrange"`): `reset()` clears all keys and the view calls `host.replaceChildren()`.

### 2.2 Pure Geometry Projection (`DirectorNotePageProjection`)

```ts
export interface DirectorNoteBadgeItem {
  readonly noteId: string;
  readonly measureId: string;
  readonly measureNumber: number;
  readonly text: string;
  readonly active: boolean;
}

export interface DirectorNoteClusterProjection {
  readonly measureId: string;
  readonly measureNumber: number;
  readonly leftPct: number;
  readonly topPct: number;
  readonly items: readonly DirectorNoteBadgeItem[];
}
```

- **Coordinate formula (collision-free against `g.mNum` & `BarReviewOverlayView`):**
  - Parse `viewBox` (`x`, `y`, `w`, `h`, fallback `0 0 1000 400`).
  - Group `score.directorNotes ?? []` by `measureId` (preserving canonical note order within each bar).
  - For each `measureId` whose `MeasureHitBox` lies on `pageIndex`:
    - `rawLeft = ((hit.contentEndX - vb.x) / vb.w) * 100`, clamped to `[4, 99]`.
    - `anchorY = hit.mNumBBox ? hit.mNumBBox.y : hit.staffTop - 16`.
    - `rawTop = ((anchorY - vb.y) / vb.h) * 100`, clamped to `[0, 96]`.
  - **Signature formula (`pageSignature`):** Encodes `posture`, `visible`, and the projected cluster coordinates + `(noteId, text, active)` tuples. When `lastPageSigs.get(pageIndex) === sig`, `renderPage()` returns immediately with **0** DOM mutations — guaranteeing `badgeAfter === badgeBefore` across 60fps `PlayheadTick` frames (`AC-7`, Mutant `M13`).

### 2.3 Pure ViewModels (`DirectionEditorViewModel`, `DirectorNoteEditorViewModel`, `RehearseDockViewModel`)

- **`DirectionEditorViewModel.fromSnapshot(snap)`:**
  - `visible`: `snap.posture === "arrange" && snap.score !== null && snap.directionEditor !== null`.
  - `canDelete()`: `this.editor !== null && this.editor.spanId !== null && !this.readOnly`.
  - `headingText()`: `this.editor?.spanId ? "Edit Direction" : "Add Direction"`.
  - `categoryOptions()`: frozen canonical 4-tuple `[{ value: "technique", label: "Technique" }, { value: "expression", label: "Expression" }, { value: "tempo", label: "Tempo" }, { value: "rehearsal", label: "Rehearsal" }]`.
- **`DirectorNoteEditorViewModel.fromSnapshot(snap)`:**
  - `editorOpen`: `snap.posture === "arrange" && snap.score !== null && snap.directorNoteEditor !== null`.
  - `badgesVisible`: `snap.score !== null && (snap.posture === "arrange" || snap.directorNotesVisibleInRehearse)`.
  - `readOnlyBadges`: `snap.posture !== "arrange" || snap.rehearsal.readOnlyHashLock`.
  - `canDelete()`: `this.editor !== null && this.editor.noteId !== null && !this.readOnly`.
  - `headingText()`: `this.editor ? (this.editor.noteId ? \`Edit Director Note — Bar \${this.editor.measureNumber}\` : \`Director Note — Bar \${this.editor.measureNumber}\`) : ""`.
- **`RehearseDockViewModel.fromSnapshot(snap)`:**
  - `directorNotesCount`: `snap.score?.directorNotes?.length ?? 0`.
  - `directorNotesVisible`: `snap.directorNotesVisibleInRehearse`.
  - `directorNotesLabel()`: `this.directorNotesCount > 0 ? \`Notes (\${this.directorNotesCount})\` : "Notes"`.
  - `directorNotesAriaLabel()`: `this.directorNotesVisible ? "Hide director notes" : "Show director notes"`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Adapter Module Map & File-Size Budgets (`coding-ontology/v1`)

Every modified or created TypeScript module obeys the `<= 500` LOC module ceiling (existing `editorShell.ts` and `rehearseDockView.ts` remain tightly scoped with minimal diff — zero drive-by refactors per `coding-ontology/v1` `SCOPE_CREEP` rule):

| File | Action | Target LOC | Responsibility & Architectural Role |
| :--- | :---: | :---: | :--- |
| `web/src/editor/adapters/arrangeNotationPaletteView.ts` | Modify | `~365` (`<= 500`) | Expand `expression-lyrics` to 11 `SetDynamic` buttons (`dyn-ppp..fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear`) + 4 tiles (`tech-pizz`, `tech-arco`, `add-direction`, `add-director-note` with `preserveFocus: true`); add `.jiwa-notation-btn--dynamic-clear` class |
| `web/src/editor/adapters/inlineEditorFocusFence.ts` | Create | `~35` (`<= 60`) | Pure zero-DOM `InlineEditorFocusFence` state machine shared by both inline editors so `directorNoteOverlayView.ts` never imports lazy `directionEditorPopoverView.ts` |
| `web/src/editor/adapters/directionEditorPopoverView.ts` | Create | `~210` (`<= 300`) | Lazy Arrange-only inline direction popover (`DirectionEditorViewModel`, neutral empty `root`, `replaceChildren()` teardown, zero `innerHTML`, Enter/Escape handling) |
| `web/src/editor/adapters/directorNoteOverlayView.ts` | Create | `~310` (`<= 380`) | Eager per-bar overlay & Arrange-only editor (`DirectorNotePageProjection`, `DirectorNoteEditorViewModel`, per-page signature cache, `<button>` in Arrange vs `<span role="note">` in Rehearse, neutral `editorHost` cleared via `replaceChildren()`, zero `innerHTML`) |
| `web/src/editor/adapters/lazyStudioPanels.ts` | Modify | `<= 498` (`<= 500`) | Dynamically import `directionEditorPopoverView.ts` in `loadArrangeBundle()`; optional `directionEditor?: FocusableView` on `ArrangePanelBundle` & `directionEditor?: Comment` on `LazyPanelAnchors`; extend `DeferredFocusScope` with `"InlineTokenEditor"` |
| `web/src/editor/adapters/rehearseDockView.ts` | Modify | `~590` *(minimal `+22` LOC delta)* | Add always-visible `[data-testid="director-notes-toggle-btn"]` (`.jiwa-mobile-tap`) after `tempoRow` and before `mobileStageToggle` + `stageEl`; extend `RehearseDockViewModel` |
| `web/src/editor/adapters/sheetViewport.ts` | Modify | `~305` (`<= 500`) | Wire optional `directorNoteView?: DirectorNoteOverlayView`; attach/hydrate/clear per page; track `posture` on `renderVisibility(snap)`; ignore `.jiwa-director-note-layer` in `handlePointerDown`; route Arrange clicks on `g.dir[id], g.tempo[id], g.reh[id]` -> `OpenDirectionEditorById` |
| `web/src/editor/adapters/editorShell.ts` | Modify | *(minimal `+24` LOC delta)* | Instantiate `DirectorNoteOverlayView`, pass to `SheetViewport`, append `directorNoteView.editorHost` and `anchors.directionEditor` into `app`, call `viewport.renderDirectorNotes(snap)` in `executeRender` & `renderViews`, route `FocusScopeElement` for `"InlineTokenEditor"` (`target: "direction-editor" \| "director-note-editor"`) |
| `web/src/styles/editor.css` | Modify | *(+~140 LOC CSS)* | Style `.jiwa-notation-btn--dynamic-clear`, `.jiwa-direction-editor-popover`, `.jiwa-director-note-layer`, `.jiwa-director-note-cluster`, `.jiwa-director-note-badge` (Arrange & `--readonly`), `.jiwa-director-note-editor`, and mobile responsive fit (`<= 767px`) using existing `tokens.css` variables |
| `web/e2e/expressive-directions-and-director-notes.spec.ts` | Create | `~260` | Offline Chromium Playwright E2E suite verifying Check 9 (`sfz`/`mf`/`clear`, `pizz.`/`arco`, `"dolce"` popover + focus isolation, SVG bboxes, Undo/Redo, `.jiwa.json` spans) and Check 10 (Bar 2 Director Note create/edit, `.jiwa.json` cold reload, Rehearse read-only toggle + `0` edit DOM nodes) |

> **Craft Bubble Note (`coding-ontology/v1`):** Pre-existing `rehearseDockView.ts` (`560` LOC) and `editorShell.ts` (`1,380` LOC) exceed the `500`-line craft ceiling outside this epic's blast radius. Per `coding-ontology/v1` ("Bubble, Don't Hijack"), keep Wave 2 edits surgical (`+22` and `+24` lines respectively) rather than performing an unrequested drive-by refactor; surface any structural split recommendation in the PR description.

### 3.2 Concrete Adapter Wiring Details

#### A. `ArrangeNotationPaletteView` (`arrangeNotationPaletteView.ts`)
- Add optional `readonly extraClass?: string;` to `NotationToolItem`.
- Update `expression-lyrics` items array:
  - Contiguous `layout: "dynamic"` run (`11` items -> rendered in one `.jiwa-notation-grid--dynamics-6` grid):
    - `dyn-ppp` (`"ppp"`), `dyn-pp` (`"pp"`), `dyn-p` (`"p"`), `dyn-mp` (`"mp"`), `dyn-mf` (`"mf"`), `dyn-f` (`"f"`), `dyn-ff` (`"ff"`), `dyn-fff` (`"fff"`), `dyn-sfz` (`"sfz"`), `dyn-fp` (`"fp"`) -> `{ type: "SetDynamic", level }`
    - `dyn-clear` (`"Clear"`, `extraClass: "jiwa-notation-btn--dynamic-clear"`) -> `{ type: "SetDynamic", level: null }`
  - Existing `14` tiles untouched (preserving all `43` `<kbd>` shortcut badges), followed by `4` appended tiles (`18` tiles = `9` balanced 2-column rows):
    - `tech-pizz` (`"pizz."`) -> `{ type: "QuickTechniqueDirection", text: "pizz." }` (`preserveFocus` unset -> calls `focusCanvas()`)
    - `tech-arco` (`"arco"`) -> `{ type: "QuickTechniqueDirection", text: "arco" }` (`preserveFocus` unset -> calls `focusCanvas()`)
    - `add-direction` (`"Direction…"`, `preserveFocus: true`) -> `{ type: "OpenDirectionEditor" }`
    - `add-director-note` (`"Director Note…"`, `preserveFocus: true`) -> `{ type: "OpenDirectorNoteEditor" }`
- In `buildToolButton(item)`: if `item.extraClass` is set, add it to `btn.classList`.

#### B. `DirectionEditorPopoverView` (`directionEditorPopoverView.ts`)
- **Neutral host:** `public readonly root = document.createElement("div"); this.root.className = "jiwa-direction-editor-host";` — zero `data-testid` on `root`.
- **Mounted dialog (only when `vm.visible` is `true`):**
  - `<aside class="jiwa-direction-editor-popover" data-testid="direction-editor-popover" role="dialog" aria-label="Direction Editor">`
  - Header with title (`"Add Direction"` / `"Edit Direction"`) and close button (`×`, dispatches `CancelFocusScope`).
  - `<form class="jiwa-direction-editor-form">`:
    - Category `<select data-testid="direction-category-select">` with 4 options (`technique`, `expression`, `tempo`, `rehearsal`), initialized to `editor.category`.
    - Placement `<select data-testid="direction-placement-select">` (`above`, `below`), initialized to `editor.placement`.
    - Text `<input type="text" data-testid="direction-text-input" maxlength="240" placeholder="e.g. dolce, pizz., rit., A">`, initialized to `editor.text`.
    - Inline error `<p class="jiwa-inline-editor-error" data-testid="direction-editor-error" role="alert">` (`hidden = editor.error === null`, populated solely via `.textContent`).
    - Action footer:
      - `<button type="submit" class="jiwa-btn jiwa-btn--primary" data-testid="direction-save-btn">Save</button>`
      - `<button type="button" class="jiwa-btn jiwa-btn--danger" data-testid="direction-delete-btn">Delete</button>` (`disabled = !vm.canDelete()`; clicking dispatches `{ type: "DeleteDirectionEditor" }`).
      - When `editor.spanId !== null`: compact `<button type="button" class="jiwa-btn" data-testid="direction-add-another-btn">+ Add another</button>` dispatching `{ type: "OpenDirectionEditor", forceNew: true }`.
  - **Keyboard handling:**
    - Form `submit` (`Enter` in `direction-text-input` or clicking `direction-save-btn`): `ev.preventDefault()`, dispatches `{ type: "SaveDirectionEditor", category, text: input.value, placement }`.
    - `keydown` on dialog: when `ev.key === "Escape"`, calls `ev.preventDefault(); ev.stopPropagation(); dispatch({ type: "CancelFocusScope" });` (prevents double-dispatch with `EditorShell`'s window listener while working standalone in unit tests).
  - **Focus handling:**
    - `public focus(): void` arms `focusFence.armFocus()`; if `textInput` is currently mounted for `lastOpenKey`, focuses it immediately (`{ preventScroll: true }`) and clears pending flag.
    - Inside `render(snap)`: mounts new form only when `!focusFence.isMountedFor(editor.openKey)`. When already mounted for the same `openKey`, updates only `errorEl.textContent` / `errorEl.hidden` and `deleteBtn.disabled` — preserving user draft text and select focus across 60fps playhead ticks. Then if `focusFence.consumeFocusGrant(editor.openKey, snap.focusScope === "InlineTokenEditor")`, focuses `textInput` (`{ preventScroll: true }`).
  - **Teardown:** Whenever `!vm.visible`: `this.focusFence.reset(); this.refs = null; this.root.replaceChildren();`.

#### C. `DirectorNoteOverlayView` (`directorNoteOverlayView.ts`)
- **Per-page badge layers:**
  - `attachPage(pageIndex, pageEl)` appends `<div class="jiwa-director-note-layer" data-page-index="...">` (`position: absolute; inset: 0; pointer-events: none; z-index: var(--z-badge);`).
  - `renderPage(pageIndex, snap, rendered)`:
    - Computes `vm = DirectorNoteEditorViewModel.fromSnapshot(snap)`.
    - If `!vm.badgesVisible` or page missing: clears layer if non-empty and deletes `lastPageSigs.delete(pageIndex)`.
    - Otherwise calls `DirectorNotePageProjection.projectPage(...)` and computes `sig = DirectorNotePageProjection.pageSignature(snap.posture, vm.badgesVisible, clusters)`.
    - If `lastPageSigs.get(pageIndex) === sig`: returns immediately (`0` DOM writes -> preserves badge DOM identity across 60fps ticks).
    - Rebuilds `.jiwa-director-note-cluster` (`style.left`, `style.top`) containing per-note badges:
      - **Arrange (`!vm.readOnlyBadges`):** `<button type="button" class="jiwa-director-note-badge" data-testid="director-note-badge" data-measure-id="..." data-note-id="...">` with `.textContent = item.text`, `.title = item.text`, `aria-label = \`Bar \${item.measureNumber} director note: \${item.text}\``. Listeners stop propagation on `pointerdown` and `click`, dispatching `{ type: "OpenDirectorNoteEditor", measureId: item.measureId, noteId: item.noteId }`.
      - **Rehearse (`vm.readOnlyBadges`):** `<span class="jiwa-director-note-badge jiwa-director-note-badge--readonly" role="note" data-testid="director-note-badge" data-measure-id="..." data-note-id="...">` with `.textContent = item.text`, `.title = item.text`, `aria-label = \`Bar \${item.measureNumber} director note: \${item.text}\``. Zero click listeners; clicking is a strict no-op.
- **Neutral Arrange-only editor host (`public readonly editorHost: HTMLDivElement`):**
  - `<div class="jiwa-director-note-editor-host"></div>` carrying **zero** `data-testid`.
  - Whenever `!vm.editorOpen` (closed OR `snap.posture !== "arrange"`): `focusFence.reset(); editorRefs = null; editorHost.replaceChildren();` — strictly **0** Arrange edit DOM nodes exist in Rehearse.
  - When `vm.editorOpen` (`snap.posture === "arrange" && snap.directorNoteEditor !== null`): mounts `<aside class="jiwa-director-note-editor" data-testid="director-note-editor" role="dialog" aria-label="Director Note Editor">` with:
    - `<textarea class="jiwa-director-note-input" data-testid="director-note-input" rows="3" maxlength="400" placeholder="Add a rehearsal cue for this bar...">` (populated via `.value = editor.text`).
    - Inline error `<p class="jiwa-inline-editor-error" data-testid="director-note-error" role="alert">` (`.textContent` only).
    - `<button type="submit" class="jiwa-btn jiwa-btn--primary" data-testid="director-note-save-btn">Save Note</button>`
    - `<button type="button" class="jiwa-btn jiwa-btn--danger" data-testid="director-note-delete-btn">Delete</button>` (`disabled = !vm.canDelete()`, dispatches `{ type: "DeleteDirectorNoteEditor" }`).
    - Optional `"+ Add another"` (`data-testid="director-note-add-another-btn"`) when `editor.noteId !== null` dispatching `{ type: "OpenDirectorNoteEditor", measureId: editor.measureId, forceNew: true }`.
    - Keyboard: `Ctrl/Cmd+Enter` inside textarea submits form; `Escape` stops propagation and dispatches `{ type: "CancelFocusScope" }`; regular `Enter` inserts newline or form button submits cleanly. (Also: `Escape` works identically from any child inside `director-note-editor`.)
    - Focus fence: identical `InlineEditorFocusFence` pattern (`focusEditor()` arms focus; `render()` focuses `director-note-input` once per `openKey`).

#### D. `LazyStudioPanels`, `SheetViewport`, `RehearseDockView`, `EditorShell` & `editor.css`
- **`LazyStudioPanels` (`lazyStudioPanels.ts`, keep `<= 498` LOC):**
  - `ArrangePanelBundle`: add optional `readonly directionEditor?: FocusableView;`.
  - `LazyPanelAnchors`: add optional `readonly directionEditor?: Comment;`, populated by `createLazyPanelAnchors()`.
  - `DeferredFocusScope`: `"CommandPalette" | "AgentModal" | "MiniDslStrip" | "InlineTokenEditor"`.
  - `DeferredFocusIntent.ownerSlot()`: `"InlineTokenEditor"` maps to `"arrange"`.
  - `SLOT_DEMAND.arrange`: `(s) => (s.posture === "arrange" && s.score !== null) || s.focusScope === "MiniDslStrip" || s.directionEditor !== null`.
  - `loadArrangeBundle()`: dynamically imports `./directionEditorPopoverView` in `Promise.all` and constructs `directionEditor: new dirMod.DirectionEditorPopoverView({ dispatch })`.
  - `mountArrange(bundle)`: if `bundle.directionEditor`, inserts before `a.directionEditor` (or appends to `this.deps.floatingHost` if anchor omitted in a test fixture).
  - `renderArrangeBundle(b, snap)`: calls `b.directionEditor?.render(snap)`.
  - `tryFocusLoaded(intent)`: when `intent.scope === "InlineTokenEditor"`, calls `arrange.directionEditor?.focus()` and returns `Boolean(arrange.directionEditor)`.
- **`SheetViewport` (`sheetViewport.ts`):**
  - Add optional `readonly directorNoteView?: DirectorNoteOverlayView;` to `SheetViewportCallbacks`.
  - Track `private posture: EditorPosture = "arrange";` updated in `renderVisibility(snap)`.
  - In `clear()` and `mountPages()`: call `this.cb.directorNoteView?.clearAll()`.
  - In `hydratePage()`: call `this.cb.directorNoteView?.attachPage(page.pageIndex, pageEl)` and render cached `lastDirectorNoteState` if present.
  - Add `public renderDirectorNotes(snap: EditorSnapshot): void` mirroring `renderBarReviews(snap)`.
  - In `handlePointerDown()`:
    1. Ignore clicks inside `.jiwa-bar-review-layer, .jiwa-bar-review-popover, .jiwa-director-note-layer, .jiwa-director-note-editor`.
    2. When `this.posture === "arrange"` and `ev.target instanceof Element`: check `const dirEl = ev.target.closest("g.dir[id], g.tempo[id], g.reh[id]")`; if `dirEl && dirEl.id`, stop propagation and dispatch `{ type: "OpenDirectionEditorById", spanId: dirEl.id }` and return!
- **`RehearseDockView` (`rehearseDockView.ts`):**
  - Create `this.directorNotesToggleBtn = this.makeDockButton("Notes", () => this.cb.dispatch({ type: "ToggleDirectorNotesInRehearse" }))` (`className = "jiwa-btn jiwa-mobile-tap"`), set `dataset.testid = "director-notes-toggle-btn"`, `aria-pressed="true"`.
  - Append in `this.root.append(this.pillsRow, this.loopGroup, this.tempoRow, this.directorNotesToggleBtn, this.mobileStageToggle, this.stageEl, this.loopPopover, this.mobileStagePopover)`.
  - In `render(snap)`: update `textContent = vm.directorNotesLabel()`, `aria-pressed = String(vm.directorNotesVisible)`, `aria-label = vm.directorNotesAriaLabel()`, and `classList.toggle("is-active", vm.directorNotesVisible)`. Never set `hidden = true` on `directorNotesToggleBtn` while dock is visible.
- **`EditorShell` (`editorShell.ts`):**
  - Instantiate `this.directorNoteView = new DirectorNoteOverlayView({ dispatch })` and pass into `new SheetViewport({ ..., directorNoteView: this.directorNoteView })`.
  - Append `this.directorNoteView.editorHost` and `anchors.directionEditor` into `app`.
  - Call `this.viewport.renderDirectorNotes(snap)` in both `executeRender()` and `renderViews()`.
  - In `runEffects()` -> `case "FocusScopeElement":`:
    ```ts
    case "FocusScopeElement":
      if (eff.scope === "MiniDslStrip" || eff.scope === "CommandPalette" || eff.scope === "AgentModal") {
        this.lazyPanels.requestFocus(eff.scope, eff.stripMode ?? "note");
      } else if (eff.scope === "InlineTokenEditor") {
        if (eff.target === "director-note-editor" || (eff.target === undefined && snap.directorNoteEditor !== null)) {
          this.directorNoteView.focusEditor();
        } else {
          this.lazyPanels.requestFocus("InlineTokenEditor");
        }
      }
      break;
    ```
- **CSS (`web/src/styles/editor.css`):**
  - `.jiwa-notation-btn--dynamic-clear`: `grid-column: span 2; font-family: var(--font-sans); font-style: normal; font-size: var(--text-xs); font-weight: 600; letter-spacing: 0;`
  - `.jiwa-director-note-layer`: `position: absolute; inset: 0; pointer-events: none; z-index: var(--z-badge);`
  - `.jiwa-director-note-cluster`: `position: absolute; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; transform: translate(-100%, -100%); pointer-events: none; max-width: 180px;`
  - `.jiwa-director-note-badge`: `pointer-events: auto; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 7px; border-radius: var(--radius-pill); border: 1px solid var(--border-subtle); background: var(--lint-amber-bg); color: var(--ink-primary); font-size: var(--text-xs); font-weight: 600; line-height: 1.3; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.16); cursor: pointer;`
  - `.jiwa-director-note-badge--readonly`: `cursor: default; pointer-events: none;` (read-only Rehearse cue, zero click affordance).
  - `.jiwa-direction-editor-popover` & `.jiwa-director-note-editor`: floating dialog styled consistently with `.jiwa-bar-review-popover` (`position: fixed; top: calc(var(--header-height) + var(--space-3)); right: var(--space-4); width: min(320px, calc(100vw - var(--space-6))); z-index: var(--z-popover); background: var(--bg-canvas); border: 1px solid var(--border-subtle); border-radius: var(--radius-xl); box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22); padding: var(--space-3); display: flex; flex-direction: column; gap: var(--space-2);`).
  - Arrange engraved direction click affordance: `.jiwa-sheet[data-posture="arrange"] svg g.dir[id], .jiwa-sheet[data-posture="arrange"] svg g.tempo[id], .jiwa-sheet[data-posture="arrange"] svg g.reh[id] { cursor: pointer; }`.

---

## 4. SOLID Interface Contracts & API Schemas

Every interface introduced or modified in `editor-directions-ui-and-e2e` strictly obeys **ISP (`<= 4` methods per interface)** and **DIP** (consumer-owned narrow contracts; `web/src/editor/domain/ports.ts` remains completely untouched at `15` exported interfaces):

### 4.1 Segregated Consumer-Owned Interfaces (`<= 4` Methods Each)

```ts
// web/src/editor/adapters/directionEditorPopoverView.ts (1 method — ISP compliant)
export interface DirectionEditorPopoverCallbacks {
  readonly dispatch: (action: EditorAction) => void;
}

// web/src/editor/adapters/directorNoteOverlayView.ts (1 method — ISP compliant)
export interface DirectorNoteOverlayCallbacks {
  readonly dispatch: (action: EditorAction) => void;
}

// web/src/editor/adapters/lazyStudioPanels.ts (existing FocusableView — 2 members, ISP compliant)
export interface FocusableView extends RenderableView {
  focus(): void;
}

// Optional backward-compatible extension on ArrangePanelBundle & LazyPanelAnchors
export interface ArrangePanelBundle {
  readonly leftDock: RenderableView;
  readonly rightInspector: RightInspectorHandle;
  readonly tokenView: RenderableView;
  readonly microHud: RenderableView;
  readonly dslStrip: MiniDslFocusableView;
  readonly ghostDiffBar: RenderableView;
  readonly directionEditor?: FocusableView;
}
```

### 4.2 Frozen Wave 1 Cross-Domain Contracts Consumed (Read-Only)

| Contract | Consumed By | Exact Shape / Guarantee |
| :--- | :--- | :--- |
| **`EditorSnapshot.directionEditor`** | `DirectionEditorPopoverView`, `LazyStudioPanels` | `DirectionEditorState \| null` (`openKey`, `spanId`, `staffId`, `startEventId`, `category`, `text`, `placement`, `error`) |
| **`EditorSnapshot.directorNoteEditor`** | `DirectorNoteOverlayView`, `EditorShell` | `DirectorNoteEditorState \| null` (`openKey`, `noteId`, `measureId`, `measureNumber`, `text`, `error`) |
| **`EditorSnapshot.directorNotesVisibleInRehearse`** | `DirectorNoteOverlayView`, `RehearseDockView` | `boolean` (default `true`; toggled outside `handleArrangeAction`) |
| **`EditorEffect.FocusScopeElement`** | `EditorShell` | `scope: "InlineTokenEditor"`, optional `target?: "direction-editor" \| "director-note-editor"` |
| **Palette & Inline `EditorAction`s** | `ArrangeNotationPaletteView`, `DirectionEditorPopoverView`, `DirectorNoteOverlayView`, `SheetViewport`, `RehearseDockView` | `SetDynamic`, `QuickTechniqueDirection`, `OpenDirectionEditor`, `OpenDirectionEditorById`, `SaveDirectionEditor`, `DeleteDirectionEditor`, `OpenDirectorNoteEditor`, `SaveDirectorNoteEditor`, `DeleteDirectorNoteEditor`, `ToggleDirectorNotesInRehearse`, `CancelFocusScope` |

### 4.3 Frozen DOM & Test-Hook Contract Table (`AC-5` – `AC-10`)

| Surface | Selector | Posture / Lifecycle Contract |
| :--- | :--- | :--- |
| **Dynamics Palette** | `[data-tool-id="dyn-ppp"]` .. `dyn-fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear` | Contiguous inside `.jiwa-notation-grid--dynamics-6`; `dyn-clear` spans 2 cols; returns focus to canvas |
| **Technique & Triggers** | `[data-tool-id="tech-pizz"]`, `tech-arco`, `add-direction`, `add-director-note` | Appended as 4 tiles (`18` total); `add-direction` & `add-director-note` set `preserveFocus: true` |
| **Direction Popover** | `[data-testid="direction-editor-popover"]`, `direction-category-select`, `direction-text-input`, `direction-save-btn`, `direction-delete-btn` | Lazy Arrange chunk; mounted strictly when open in Arrange; `replaceChildren()` on close/Rehearse (`0` nodes) |
| **Director Note Badges** | `[data-testid="director-note-badge"][data-measure-id][data-note-id]` | Top-right bar cluster (`--z-badge: 15`); `<button>` in Arrange, `<span role="note">` in Rehearse; `.textContent` only |
| **Director Note Editor** | `[data-testid="director-note-editor"]`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn` | Mounted strictly when open in Arrange; `replaceChildren()` on close/Rehearse (`0` nodes in Rehearse) |
| **Rehearse Toggle** | `[data-testid="director-notes-toggle-btn"]` | Always visible in `RehearseDockView` (`.jiwa-mobile-tap`, `>= 44x44px` mobile); `aria-pressed` synced; `"Notes"` / `"Notes (N)"` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Dimension | Concrete Enforcement in `editor-directions-ui-and-e2e` |
| :--- | :--- |
| **II. Explicit Dependencies** | Zero new npm packages or third-party popover libraries; pure native DOM APIs (`document.createElement`, `.textContent`, `<form>`, `<select>`, `<textarea>`, ARIA roles) |
| **III. Config & Port Lock** | Zero edits to `web/vite.config.ts` and `web/src/editor/domain/ports.ts` (`15` interfaces); Rollup splits `directionEditorPopoverView.ts` lazily via dynamic `import()` |
| **VI. Stateless Processes** | UI views hold zero authoritative score state; all score edits round-trip through WASM commands and persist in `.jiwa.json` without mutating MusicXML |
| **IX. Disposability & Clean Teardown** | `SheetViewport.clear()`, `DirectorNoteOverlayView.clearAll()`, and neutral-host `replaceChildren()` ensure zero leaked DOM nodes or listeners on posture switch or Studio Home return |
| **XI. Deterministic Verification** | Every AC (`AC-5`–`AC-12`) maps to deterministic Vitest unit/XSS suites, Vite bundle budget gates, offline Playwright E2E checks (0 external requests), and `./scripts/goal-expressive-directions-oracle.sh` |

---

## 6. Domain Design Patterns & Behavioral Richness

Every design pattern below is pulled strictly because its `coding-ontology/v1` Pull Precondition is met; zero anemic `0`-method classes exist in the new modules:

- **Value Object (`DirectionEditorViewModel`, `DirectorNoteEditorViewModel`, `NotationPaletteViewModel`, `RehearseDockViewModel`):**
  - *Pull Precondition:* Multiple DOM controls (buttons, labels, ARIA attributes, delete enablement, read-only guards) derive from overlapping `EditorSnapshot` fields across Arrange and Rehearse.
  - *Behavioral Richness:* Immutable frozen projections exposing cohesive domain queries (`canDelete()`, `headingText()`, `areBadgesVisible()`, `isReadOnlyBadges()`, `directorNotesLabel()`, `directorNotesAriaLabel()`) with zero DOM coupling so unit tests verify every posture/read-only invariant directly.
- **State Machine / Focus Fence (`InlineEditorFocusFence`):**
  - *Pull Precondition:* Three distinct lifecycle states (`Unmounted`, `MountedArmed`, `MountedSettled`) across effect-before-render ordering (`runEffects` -> `renderViews`) and 60fps playhead ticks cannot be modeled safely with ad-hoc boolean flags.
  - *Behavioral Richness:* Encapsulates `armFocus()`, `isMountedFor(openKey)`, `markMounted(openKey)`, `consumeFocusGrant(openKey, inInlineScope)`, and `reset()`, preventing dropped initial focus and eliminating 60fps focus theft.
- **Pure Projection Strategy (`DirectorNotePageProjection`):**
  - *Pull Precondition:* Responsive percentage anchoring (`contentEndX`, `mNumBBox.y`), multi-note bar clustering, and 60fps signature diffing must remain deterministic and testable independently of browser layout engines.
  - *Behavioral Richness:* `projectPage(...)` and `pageSignature(...)` compute collision-free coordinates and cache keys cleanly, keeping `DirectorNoteOverlayView` focused solely on safe DOM reconciliation.
- **Neutral-Host Unmounting Coordinator (`DirectionEditorPopoverView`, `DirectorNoteOverlayView`):**
  - *Pull Precondition:* Strict Rehearse airgap requires **0** Arrange edit DOM nodes (`querySelectorAll(...).length === 0`), not merely CSS `hidden = true`, while preserving stable mount order inside `.jiwa-app`.
  - *Behavioral Richness:* Mounts an inert empty host once and reconciles all editor DOM inside it via `replaceChildren()` on close or Rehearse transition, guaranteeing zero DOM leakage and zero `innerHTML` usage.
- **Single-Flight Lazy Loader (`LazyStudioPanels`):**
  - *Pull Precondition:* Arrange-only `directionEditorPopoverView.ts` must never bloat `index-*.js` or load on `#s=` Rehearse links without modifying frozen `web/vite.config.ts`.
  - *Behavioral Richness:* Extends existing `SingleFlightSlot("arrange")` and `DeferredFocusIntent("InlineTokenEditor")` so dynamic chunk loading and post-Escape focus cancellation stay race-free.
