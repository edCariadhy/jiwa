# 04a. TRD I — C4 System Architecture & Cross-Domain Contracts (`arrange-rehearse-directions-and-director-notes-ui`)

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Upstream Gates:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `02b-epic-prd.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`), `docs/ontology.cue`, `AGENTS.md`  
> **Owner:** `software-principal` | **Classification:** `dev_needed: true`, `fe_needed: true`, `state_diagram_needed: true`  
> **Bounded Domains:** `domains: [editor-directions-domain, editor-directions-ui-and-e2e]`  
> **Execution Waves:** `domain_waves: [editor-directions-domain:1, editor-directions-ui-and-e2e:2]`  
> **Architecture Standard Amendment (`04b`):** **Not required** — 100% compliant with `AGENTS.md`, `docs/ontology.cue`, and Goal Charter guardrails (see Section 9).

---

## In Three Sentences

Musicians can already engrave and hear expanded dynamics, playing techniques, text directions, and bar notes in the engine, yet the web editor offers no controls to author or toggle them. Wave 1 adds a pure direction-and-notes policy with lossless dynamic commands and isolated focus teardown, while Wave 2 builds the palette, lazy popover, bar note overlay, rehearsal toggle, and browser suite. Keeping ports frozen, domain files under five hundred lines, and rehearsal edit hosts unmounted lifts the oracle to ten of eleven checks.

## At-a-Glance Snapshot

| Dimension | Architectural Decision |
| :--- | :--- |
| **Bounded Domains** | Two disjoint domains across two ordered execution waves |
| **Wave 1 Foundation** | Pure `directionNotesPolicy.ts`, atomic `SetDynamic`, isolated focus teardown |
| **Wave 2 Delivery** | Palette expansion, lazy popover, bar note overlay, Rehearse toggle, E2E |
| **Bundle & Chunk Split** | Zero `vite.config.ts` edits; popover splits lazily; notes overlay stays eager |
| **Ontology & Port Gate** | Zero edits to `docs/ontology.cue` (`234` files, `0` errors) or `ports.ts` (`15`) |
| **Goal Oracle Exit** | Lift oracle from `8/11` (`72.73%`) to `10/11` (`90.91%`) offline |

---

## 1. Worked End-to-End Flow & Architectural Goals

Follow arranger Nadia, choir director Bima, and singer Sinta using the real 16-bar Ode to Joy demo offline:

1. **Replace and clear dynamics losslessly:** Nadia opens the demo with no active selection and clicks `sfz` on Bar 1 Beat 1. The domain resolves the Beat 1 note and dispatches an atomic `SetDynamic` command that replaces the initial `mf` in-place, then clears cleanly via `dyn-clear` with full undo and redo.
2. **Apply techniques and author custom directions safely:** Nadia clicks `pizz.` and `arco` to dispatch `UpsertDirection` commands directly, then opens the lazy Direction Popover to type `"dolce cantabile"`. Because the session enters `InlineTokenEditor` scope, typing letters `A` through `G` and pressing `Space` writes strictly into the input without inserting pitches or starting playback.
3. **Create and persist a Bar 2 Director Note:** Bima moves to Bar 2, opens the Arrange Director Note editor, and saves a rehearsal breath cue. Exporting `.jiwa.json`, reloading to Studio Home, and re-importing restores the exact Bar 2 badge rendered strictly via safe plain text.
4. **Switch to Rehearse with a hard DOM airgap:** Sinta presses `\` to enter Rehearse posture. The domain airgap clears any active inline editor, both Arrange edit hosts empty via `replaceChildren()`, the Bar 2 cue stays readable, and the always-visible `Notes` toggle hides or restores badges with zero score mutation.

### Non-Negotiable Architectural Invariants

- **Strict command-only mutations:** UI adapters and domain policies never mutate `ScoreDTO` directly; every score edit dispatches typed WASM commands (`SetDynamic`, `UpsertDirection`, `RemoveSpan`, `UpsertDirectorNote`, `RemoveDirectorNote`).
- **Domain purity and 500-line ratchet:** Every file under `web/src/editor/domain/*.ts` must stay at or below `500` lines with zero DOM, browser global, WASM, Verovio, or adapter imports.
- **Locked editor ports and Vite config:** Leave `web/src/editor/domain/ports.ts` untouched at `15` exported interfaces and leave `web/vite.config.ts` untouched.
- **Hard Rehearse airgap and `#s=` chunk isolation:** Rehearse posture must mount zero Arrange edit DOM nodes, and `#s=` shared rehearsal links must load zero `arrange-*` JavaScript chunks.
- **Zero HTML injection:** Both new view adapters populate user-authored text strictly through `.textContent`, `.value`, `.title`, and ARIA labels with zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML`.
- **Charter path guardrails:** Limit all edits strictly to `web/src/**`, `web/e2e/**`, and `docs/epics/**` while keeping Go core, contracts, engraver, playback, ontology, and oracle scripts frozen.

---

## 2. C4 Level 1 — System Context

In Vertical Epic 4, `jiwa` connects desktop arrangers, choir directors, and rehearsing singers to the pure Go expressive engine, delegated Verovio engraver, and Web Audio runtime through the interactive TypeScript editor UI.

![C4 Level 1: System Context](./diagrams/04a-c4-context.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-context.excalidraw](./diagrams/04a-c4-context.excalidraw)*

### Context Actors & External Boundaries

| Actor or System | Type | Interaction Boundary |
| :--- | :--- | :--- |
| **Nadia (Arranger)** | Desktop User | Edits dynamics, quick techniques, and custom directions in Arrange |
| **Bima (Choir Director)** | Desktop User | Authors per-bar Director Notes and persists `.jiwa.json` packs |
| **Sinta (Singer)** | Desktop / Mobile | Reads and toggles bar cues in Rehearse with zero edit controls |
| **Go Core WASM** | Frozen Upstream | Validates commands, tracks undo history, emits compact score deltas |
| **Verovio 4.5.1 WASM** | External Engraver | Renders `<dynam>`, `<dir>`, `<tempo>`, `<reh>` SVGs and bar boxes |
| **Web Audio Playback** | Frozen Runtime | Plays `sfz`/`fp` spikes and mid-piece `pizz.`/`arco`; isolated during typing |
| **Playwright & Oracle** | Verification Gate | Certifies Checks 9 and 10 offline plus purity and bundle budgets |

---

## 3. C4 Level 2 — Containers, Bounded Domains & Execution Waves

This epic executes across **two bounded domains in two ordered waves** (`domains: [editor-directions-domain, editor-directions-ui-and-e2e]`, `domain_waves: [editor-directions-domain:1, editor-directions-ui-and-e2e:2]`). Wave 1 merges the pure domain state machine, actions, effects, and command synthesis onto `main`, unlocking Wave 2 UI adapters, styles, and offline Playwright E2E tests with zero file overlap.

![C4 Level 2: Container Architecture](./diagrams/04a-c4-containers.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-c4-containers.excalidraw](./diagrams/04a-c4-containers.excalidraw)*

### Why Two Ordered Execution Waves

- **Typed compile-time contract boundary:** Wave 2 adapters depend directly on the new `EditorSnapshot` fields, `EditorAction` variants, `FocusScopeElement` target routing, and `DirectionNotesPolicy` helpers merged by Wave 1.
- **Independent domain purity proof:** Wave 1 proves `domainPurity.test.ts`, the `<= 500`-line ratchet, lossless `SetDynamic` history, and `createdEventId` safety before any DOM or CSS code lands.
- **Zero merge conflict risk:** Wave 1 writes exclusively under `web/src/editor/domain/**`, while Wave 2 writes exclusively under `web/src/editor/adapters/**`, `web/src/styles/editor.css`, and `web/e2e/expressive-directions-and-director-notes.spec.ts`.

### Bounded Domain Ownership Matrix

| Wave & Domain | Exclusive Write Paths | Primary Deliverable |
| :--- | :--- | :--- |
| **W1: `editor-directions-domain`** | `web/src/editor/domain/{directionNotesPolicy,actions,effects,editorSession,selection2d,staffArrangePolicy,studioHomePolicy}.ts`, `web/src/editor/domain/__tests__/**` | Pure direction/note policy, `SetDynamic` builders, focus teardown, `createdEventId` guard, Vitest |
| **W2: `editor-directions-ui-and-e2e`** | `web/src/editor/adapters/{arrangeNotationPaletteView,directionEditorPopoverView,directorNoteOverlayView,lazyStudioPanels,rehearseDockView,sheetViewport,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/editor/adapters/__tests__/**`, `web/e2e/expressive-directions-and-director-notes.spec.ts` | Expanded palette, lazy direction popover, bar note overlay, Rehearse toggle, CSS, Vitest, E2E |

**Read-Only References:** `web/src/contracts/**`, `web/src/editor/domain/ports.ts`, `web/src/editor/domain/keyIntentPolicy.ts`, `web/src/editor/domain/repeatVoltaPolicy.ts`, `web/src/editor/adapters/barReviewOverlayView.ts`, `web/vite.config.ts`, `web/public/demos/ode-to-joy.jiwa.json`, and `scripts/goal-expressive-directions-oracle.sh`.

**Must Never Touch:** `web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 4. Layer-2 Cross-Domain State Handoff

Because `state_diagram_needed: true` and both bounded domains share one cross-domain `InlineTokenEditor` and Arrange-to-Rehearse Director Notes lifecycle, the diagram below freezes domain ownership and handoff messages across Wave 1, Wave 2, and the frozen WASM core. Per-domain reducer internals stay in Stage 5 TRD II.

![Layer-2 Cross-Domain State Handoff](./diagrams/04a-state-handoff.excalidraw.svg)

*Canonical editable Excalidraw source: [04a-state-handoff.excalidraw](./diagrams/04a-state-handoff.excalidraw)*

### Cross-Domain Handoff Contracts

| Handoff Boundary | Producer -> Consumer | Contract Guarantee |
| :--- | :--- | :--- |
| **Open Inline Editor** | Wave 2 -> Wave 1 | Palette (`preserveFocus: true`), engraved click, or badge dispatches open action |
| **Focus Scope Handoff** | Wave 1 -> Wave 2 | Emits `FocusScopeElement` targeting active editor; open-instance key prevents 60fps re-focus |
| **Atomic Command Commit** | Wave 1 -> WASM Core | Dispatches `SetDynamic`, `UpsertDirection`, `RemoveSpan`, or note commands only |
| **Post-Commit Teardown** | WASM Core -> Wave 1 -> Wave 2 | `DispatchSucceeded` closes editors, filters non-event `createdEventId`, emits `FocusCanvas` |
| **Rehearse Airgap** | Wave 1 -> Wave 2 | `posture !== "arrange"` clears both editors; Wave 2 empties neutral edit hosts |
| **Rehearse Visibility Toggle** | Wave 2 -> Wave 1 -> Wave 2 | Handled outside Arrange guard; flips `directorNotesVisibleInRehearse` with zero dirty change |

---

## 5. Ontology Delta (`docs/ontology.cue` & `coding-ontology/v1`)

### Ontology Delta Summary: Zero Edits Required

`docs/ontology.cue` is a Charter Forbidden and Protected Path and currently passes `bizwf ontology check --json` cleanly (`234` checked files, `0` diagnostics). Every new and modified file belongs to the existing `web_editor` domain, whose declared `allowed_imports` is `["web_contracts"]`.

| Ontology Domain | Declared `allowed_imports` | Epic 4 Compliance |
| :--- | :--- | :--- |
| **`web_editor`** | `["web_contracts"]` | Adds pure `directionNotesPolicy.ts` plus two DOM view adapters; zero sibling domain imports |
| **`web_contracts`** | `[]` | Frozen; consumed read-only by `web_editor` |
| **`web_core_client`, `web_engraver`, `web_playback`** | `["web_contracts"]` | Frozen; zero edits in Epic 4 |
| **`pkg/core/*`** | Pure stdlib domains | Frozen; zero edits in Epic 4 |

### `coding-ontology/v1` Craft Alignment (`System` Tier)

- **Pure core vs. impure shell:** All target resolution, rune validation, command synthesis, and focus teardown live in pure `web/src/editor/domain/*.ts` modules with zero DOM references.
- **Cognitive complexity and 500-line ceiling:** Extracting `directionNotesPolicy.ts` (~240 lines) keeps `editorSession.ts` at or below `495` lines (from `485` today) via compact one-line delegations, while keeping `selection2d.ts`, `staffArrangePolicy.ts`, and `actions.ts` comfortably under `500` lines.
- **Consumer-owned narrow ports:** Zero new interfaces or methods are added to `web/src/editor/domain/ports.ts` (locked at `15` exported interfaces).
- **Parse-don't-validate at boundaries:** `DirectionNotesPolicy` trims and validates UTF-8 code-point counts (`Array.from(trimmed).length`) once before emitting commands, rejecting invalid drafts inline without closing the popover.
- **Gated patterns only:** Reuse existing Strategy (`DirectionNotesPolicy`), Value Object (`DirectionEditorState`, `DirectorNoteEditorState`), and single-flight lazy loading (`LazyStudioPanels`) patterns without pulling third-party popover dependencies.

---

## 6. Frozen Cross-Domain Contracts

### 6.1 Wave 1 — `editor-directions-domain`

#### A. Snapshot State & Focus Routing (`actions.ts`, `effects.ts`, `directionNotesPolicy.ts`)

Add three immutable snapshot fields initialized by `DirectionNotesPolicy.initialSnapshotFields()` and cleared cleanly on teardown or `StudioHomePolicy.buildReturnReset`:

```ts
export interface DirectionEditorState {
  readonly openKey: number;
  readonly spanId: string | null;
  readonly staffId: string;
  readonly startEventId: string;
  readonly category: DirectionCategory;
  readonly text: string;
  readonly placement: DirectionPlacement;
  readonly error: string | null;
}

export interface DirectorNoteEditorState {
  readonly openKey: number;
  readonly noteId: string | null;
  readonly measureId: string;
  readonly measureNumber: number;
  readonly text: string;
  readonly error: string | null;
}
```

- **Snapshot fields (`EditorSnapshot`):** Add `directionEditor: DirectionEditorState | null` (default `null`), `directorNoteEditor: DirectorNoteEditorState | null` (default `null`), and `directorNotesVisibleInRehearse: boolean` (default `true`).
- **Focus routing (`effects.ts`):** Extend `FocusScopeElement` with an optional `target?: "direction-editor" | "director-note-editor"` field so `EditorShell` routes `scope === "InlineTokenEditor"` unambiguously without inspecting DOM state.
- **New `EditorAction` variants (`actions.ts`):**
  - `SetDynamic`: `{ type: "SetDynamic"; level: DynamicLevel | null }` (legacy `AddDynamic` routes into the exact same lossless builder).
  - `QuickTechniqueDirection`: `{ type: "QuickTechniqueDirection"; text: "pizz." | "arco" }`.
  - `OpenDirectionEditor`: `{ type: "OpenDirectionEditor"; forceNew?: boolean }` and `OpenDirectionEditorById`: `{ type: "OpenDirectionEditorById"; spanId: string }`.
  - `SaveDirectionEditor`: `{ type: "SaveDirectionEditor"; category: DirectionCategory; text: string; placement?: DirectionPlacement }`, `DeleteDirectionEditor`, and `CloseDirectionEditor`.
  - `OpenDirectorNoteEditor`: `{ type: "OpenDirectorNoteEditor"; measureId?: string; noteId?: string; forceNew?: boolean }`.
  - `SaveDirectorNoteEditor`: `{ type: "SaveDirectorNoteEditor"; text: string }`, `DeleteDirectorNoteEditor`, and `CloseDirectorNoteEditor`.
  - `ToggleDirectorNotesInRehearse`: `{ type: "ToggleDirectorNotesInRehearse"; visible?: boolean }` — MUST be dispatched at the top level of `EditorSession.applyAction` (outside `handleArrangeAction`) so Rehearse and read-only `#s=` links toggle cues with zero AST mutation and zero `isDirty` change.

#### B. Atomic `SetDynamic` Synthesis & `createdEventId` Guard (`selection2d.ts`, `staffArrangePolicy.ts`)

| Component | Frozen Contract |
| :--- | :--- |
| **`Selection2D.buildDynamicBatch`** | Accepts `DynamicLevel` or `null`; emits one atomic `BatchCommand` of `SetDynamic` (first event per staff); returns `null` when empty |
| **`StaffArrangePolicy.buildFallbackDynamicCommand`** | Accepts `DynamicLevel` or `null`; resolves target via deterministic fallback chain; emits single `SetDynamic` |
| **`StaffArrangePolicy.reconcileAfterPartEdit`** | Adopts `createdEventId` into `lastEnteredEventId` ONLY when `CursorPosition.findEventById(nextScore, createdEventId)` confirms a real score event (filters `dyn_*`, `dir_*`, `dn_*`, `p_*`) |

#### C. Deterministic Target Resolution, Edit-in-Place & Rune Validation (`directionNotesPolicy.ts`)

1. **Event target chain (dynamics and directions):** Active 2D selection (first event per staff for dynamics, primary selected event for directions) -> cursor event at slot -> live `lastEnteredEventId` on the active staff -> previous event before cursor slot -> first event on the active staff or score. When zero events resolve, announce politely and never dispatch an empty batch.
2. **Measure target chain (Director Notes):** Explicit `measureId` from a badge click -> `RepeatVoltaPolicy.resolveActiveMeasureId` (selection start measure -> cursor measure -> last measure on ghost-end -> first measure).
3. **Edit-in-place before insert:** Opening via an engraved direction click (`spanId`) or bar badge (`noteId`) populates edit-in-place mode with Delete enabled (`RemoveSpan` or `RemoveDirectorNote`). Opening `add-direction` or `add-director-note` on an anchor with an existing entry defaults to editing that entry unless `forceNew: true` is passed for co-located entries.
4. **UTF-8 rune validation:** Trim whitespace and validate `1 <= Array.from(trimmed).length <= 120` for directions and `1 <= Array.from(trimmed).length <= 280` for Director Notes. Invalid drafts populate `error` on the active editor state without closing the popover or dispatching a command.
5. **Mutual exclusion and guaranteed teardown:** Opening either inline editor closes the other inline editor and resets `activePopover: "none"`. Pressing `Escape` (`CancelFocusScope`), saving, deleting, invoking Undo or Redo, switching posture (`TogglePosture`, `SetPosture`, `ForkToArrange`), booting or loading a score (`BootSucceeded`, `DispatchSucceeded` on `load`/`preset`), returning to Studio Home, or losing the anchored target after an edit clears both editor states, restores `focusScope: "Canvas"`, and emits `FocusCanvas`.

---

### 6.2 Wave 2 — `editor-directions-ui-and-e2e`

#### A. Expanded `Expression & Lyrics` Palette (`arrangeNotationPaletteView.ts`)

Keep all 11 dynamic controls contiguous under `layout: "dynamic"` inside `.jiwa-notation-grid--dynamics-6` so existing grid tests pass without breaking layout rhythm:

- **Row 1 (6 columns):** `dyn-ppp`, `dyn-pp`, `dyn-p`, `dyn-mp`, `dyn-mf`, `dyn-f` (each dispatches `SetDynamic`).
- **Row 2 (6 columns):** `dyn-ff`, `dyn-fff`, `dyn-sfz`, `dyn-fp`, plus `dyn-clear` (`level: null`, spanning 2 columns via `.jiwa-notation-btn--dynamic-clear`).
- **Four appended two-column tiles (18 total tiles across 9 even rows):** `tech-pizz` (`"pizz."`), `tech-arco` (`"arco"`), `add-direction` (`"Direction…"`), and `add-director-note` (`"Director Note…"`).
- **Focus hygiene:** Set `preserveFocus: true` on `add-direction` and `add-director-note` so clicking them never bounces focus back to the canvas; leave `preserveFocus` unset on dynamics and quick techniques.

#### B. Lazy Inline Direction Popover (`directionEditorPopoverView.ts`, `lazyStudioPanels.ts`)

Load `directionEditorPopoverView.ts` dynamically inside `LazyStudioPanels.loadArrangeBundle()` alongside the existing Arrange bundle so Rollup automatically emits it in a lazy chunk with **zero edits to `web/vite.config.ts`** and **0 bytes added to `index-*.js`**:

- **Required test hooks:** `[data-testid="direction-editor-popover"]`, `[data-testid="direction-category-select"]` (`technique`, `expression`, `tempo`, `rehearsal`), `[data-testid="direction-text-input"]`, `[data-testid="direction-save-btn"]`, `[data-testid="direction-delete-btn"]` (rendered when editing an existing `spanId`), plus an optional "+ Add another" trigger when editing an existing anchor.
- **Unmounted neutral host:** Mount inside a neutral empty host element carrying no editor `data-testid`. Whenever `snap.posture !== "arrange"` or `snap.directionEditor === null`, clear the host via `replaceChildren()` so zero Arrange edit DOM nodes exist in Rehearse.
- **Keyboard and canvas click flow:** Pressing `Enter` inside `direction-text-input` saves (`SaveDirectionEditor`), Delete dispatches `DeleteDirectionEditor`, and `Escape` dispatches `CancelFocusScope`. In `SheetViewport`, clicking an engraved `<g class="dir">`, `<g class="tempo">`, or `<g class="reh">` element with a non-empty `id` in Arrange dispatches `OpenDirectionEditorById`.

#### C. Per-Bar Director Notes Overlay & Arrange Editor (`directorNoteOverlayView.ts`, `sheetViewport.ts`, `editorShell.ts`)

Wire `directorNoteOverlayView.ts` eagerly in `EditorShell` and `SheetViewport` (mirroring `BarReviewOverlayView`, outside `ARRANGE_RE` in `vite.config.ts`) so Rehearse renders read-only badges on `#s=` links without loading any `arrange-*` chunk:

- **Collision-free badge anchoring:** Project `.jiwa-director-note-cluster` to each measure's top-right edge (`contentEndX`, measure-number top, `translate(-100%, -100%)`, `--z-badge: 15`) so badges never overlap left-edge measure numbers (`g.mNum`) or `BarReviewOverlayView`.
- **Per-page signature caching:** Cache per-page projected badge signatures so 60fps playhead ticks skip DOM rebuilds and preserve interactive focus.
- **Arrange vs. Rehearse rendering:** Render `[data-testid="director-note-badge"]` (`data-measure-id`, `data-note-id`) strictly via `.textContent` in both Arrange and Rehearse (hidden in Rehearse only when `directorNotesVisibleInRehearse === false`). Mount `[data-testid="director-note-editor"]` (`director-note-input`, `director-note-save-btn`, `director-note-delete-btn`) inside a neutral host strictly when `snap.posture === "arrange" && snap.directorNoteEditor !== null`, emptying via `replaceChildren()` otherwise.
- **Open-instance focus guard (`editorShell.ts`):** When handling `FocusScopeElement` for `scope === "InlineTokenEditor"`, focus `direction-text-input` or `director-note-input` once per monotonic `openKey` so 60fps playhead ticks never yank focus away from selects or buttons.

#### D. Always-Visible Rehearse Toggle & XSS / Responsive Guarantees (`rehearseDockView.ts`, `editor.css`)

- **Rehearse dock placement:** Mount `[data-testid="director-notes-toggle-btn"]` (`class="jiwa-btn jiwa-mobile-tap"`) directly after the tempo controls and before the mobile stage toggle and 2D stage, preserving DOM order contracts (`ac17` and `ac29`). Keep it always visible in Rehearse (`"Notes"` when zero notes or `"Notes (N)"` when notes exist, `aria-pressed` synced to `directorNotesVisibleInRehearse`, `>= 44x44px` tap target on `390x844` mobile).
- **XSS Red-Team mandate:** Use zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in both new views; verify with an automated unit test injecting `<img src=x onerror="window.__xss=1">` and asserting zero script execution and literal text rendering.

#### E. Offline Playwright E2E Suite (`web/e2e/expressive-directions-and-director-notes.spec.ts`)

- **Check 9 (Dynamics, Techniques, Inline Popover & Undo/Redo):** Boot `/?audio=synth` via `[data-testid="hero-open-score-btn"]` (`>= 60` notes), replace Bar 1 `mf` with `sfz`, switch back to `mf`, clear via `dyn-clear`, apply `pizz.` and `arco`, and author `"dolce"` in the inline popover while proving `A`–`G` and `Space` isolation. Assert positive SVG `<g class="dynam">` and `<g class="dir">` bounding boxes, Undo/Redo restoration, and exported `.jiwa.json` AST spans.
- **Check 10 (Bar 2 Director Note Persistence & Rehearse Airgap):** Author and edit a Bar 2 Director Note proving `A`–`G` and `Space` focus isolation, export `.jiwa.json`, cold-reload to Studio Home, and re-import via `[data-testid="empty-import-json-btn"]`. Switch to Rehearse (`\`), assert Bar 2 badge visibility with `0` Arrange edit DOM nodes, toggle `director-notes-toggle-btn` off and on, and assert zero console, page, external network, or HTTP `>= 400` errors.

---

## 7. 12-Factor App & 12-Factor Agent Architecture Compliance

| Principle | System-Level Enforcement in Epic 4 |
| :--- | :--- |
| **Pure Core vs. Impure Shell** | Domain policies contain zero DOM, browser, WASM, or Verovio references |
| **Explicit Dependencies (12-Factor II)** | Zero new npm or Go dependencies; native DOM APIs and ARIA semantics only |
| **Stateless Processes (12-Factor VI)** | All score mutations execute via WASM commands; notes persist cleanly in `.jiwa.json` |
| **Explicit Cross-Domain Contracts** | Wave 1 and Wave 2 communicate solely through `EditorSnapshot`, `EditorAction`, and `EditorEffect` |
| **Disjoint Wave Ownership (12-Factor Agent)** | Wave 1 merges domain contracts onto `main` before Wave 2 fans out into UI and E2E |
| **Machine-Checkable Oracles** | Every AC maps to Vitest, domain purity, Vite budgets, Playwright E2E, and the frozen oracle |

---

## 8. Performance Envelopes & Deterministic Verification Gates

### System Envelopes

| Metric | Target | Hard Ceiling |
| :--- | :--- | :--- |
| **Goal Oracle** | `10/11` (`90.91%`) | Checks 1–10 all `PASS`, zero regressions |
| **Domain File Ceiling** | `<= 495` LOC per file | Hard fail `> 500` LOC (`domainPurity.test.ts`) |
| **Entry JS Bundle** | `~108 KB` raw / `~30 KB` gz | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Editor Ports Gate** | Untouched (`15` interfaces) | Exact match `15` `export interface` blocks |
| **Rehearse Airgap** | `0` edit DOM nodes, `0` arrange chunks | Strictly `0` in Rehearse and `#s=` links |
| **Responsive Fit** | `0 px` horizontal overflow | `scrollWidth <= innerWidth + 1`, tap `>= 44 px` |

### Mandatory Stage 6 Verification Gates

1. **Wave 1 Gate (`editor-directions-domain`):** `npm --prefix web run typecheck` and `npm --prefix web run test` pass `domainPurity.test.ts`, `editorSession.test.ts`, `staffArrangePolicy.test.ts`, and new `directionNotesPolicy.test.ts` with `ports.ts` untouched (`15` interfaces).
2. **Wave 2 Unit & Build Gate (`editor-directions-ui-and-e2e`):** `npm --prefix web run typecheck`, `npm --prefix web run test` (including `arrangeErgonomicsViews.test.ts`, `rehearseDock.test.ts`, XSS tests, and new view tests), and `npm --prefix web run build` pass within `<= 160 KB` raw / `<= 60 KB` gz (`>= 4` chunks, zero `vite.config.ts` edits).
3. **Offline Playwright E2E Gate:** `npx --prefix web playwright test e2e/expressive-directions-and-director-notes.spec.ts e2e/fast-boot-and-secular-demo.spec.ts e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts --reporter=list` passes offline with zero console, page, or HTTP `>= 400` errors.
4. **Ontology & Frozen Goal Oracle Gate:** `bizwf ontology check --json` reports `0` diagnostics, and `./scripts/goal-expressive-directions-oracle.sh` reports `10/11` (`BIZWF_ORACLE_METRIC=90.91`) with all modified files strictly inside Charter Allowed Paths.

---

## 9. Architecture Standard Amendment Decision (`04b-arch-amendment.md`)

**Decision: No amendment (`04b-arch-amendment.md`) required.**

- **Option B layer separation (`AGENTS.md` Section 1):** Pure Go core (`pkg/core`), delegated Verovio engraving behind `EngraverPort`, and the TypeScript Web UI remain strictly separated; all score edits flow through typed WASM commands.
- **Asset cache-busting (`AGENTS.md` Section 1):** Vite hashes both the entry chunk and the dynamically split `directionEditorPopoverView` chunk automatically, while `jiwa-core.wasm` retains its existing content-hash query string.
- **Ontology and port stability (`docs/ontology.cue`, `ports.ts`):** All Wave 1 and Wave 2 modules stay within `web_editor` (`allowed_imports: ["web_contracts"]`) with zero edits to `docs/ontology.cue`, `web/vite.config.ts`, or `web/src/editor/domain/ports.ts`.
- **Clean repository conventions (`AGENTS.md` Section 2):** All specifications live under `docs/epics/arrange-rehearse-directions-and-director-notes-ui/` as plain Markdown and paired Excalidraw v2 scenes with zero proprietary YAML frontmatter.
