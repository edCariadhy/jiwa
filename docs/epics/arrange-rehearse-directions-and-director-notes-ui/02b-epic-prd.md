# 02b. Epic PRD — `arrange-rehearse-directions-and-director-notes-ui`

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:expressive-directions-and-director-notes`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`  
> **Planned Bounded Domains:** `editor-directions-domain` (Wave 1, `web/src/editor/domain/**`) and `editor-directions-ui-and-e2e` (Wave 2, `web/src/editor/adapters/**`, `web/src/styles/editor.css`, `web/e2e/expressive-directions-and-director-notes.spec.ts`)  
> **Research Council Roster:** Product Manager, Software Architect, Editor State & Focus Architect, Arrange/Rehearse UI/UX & XSS Red-Team Specialist, Playwright E2E & Bundle Auditor

---

## In Three Sentences

Musicians can already engrave and hear expanded dynamics, string techniques, custom directions, and Director Notes in the engine, yet the web editor offers no way to create, edit, or toggle them. This epic adds lossless dynamic replace and clear controls, quick technique buttons, an isolated inline direction popover, and persistent per-bar Director Notes with a strict read-only Rehearse toggle. Keeping domain policies pure and Arrange editors isolated preserves fast cold boot and raises the goal oracle from 8 of 11 checks to 10 of 11.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal Progress** | Advance oracle from `8/11` (`72.73%`) to `10/11` (`90.91%`) |
| **Palette & Popover** | 11 dynamic controls, `pizz.`/`arco`, inline direction popover, Director Note trigger |
| **Rehearse Safety** | Read-only bar badges, always-visible `Notes` toggle, zero edit DOM nodes |
| **Domain Budget** | New `directionNotesPolicy.ts` keeps every domain file `<= 500` lines |
| **Bundle & Ports** | Zero `vite.config.ts` edits; `ports.ts` stays `15`; `index-*.js <= 160 KB` raw |
| **Out of Scope** | Multi-part timbre editing (Epic 5), Go core, engraver, playback, frozen scripts |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

Vertical Epics 1 through 3 delivered the pure Go AST, deterministic accent and technique playback, MusicXML round-trip, WASM contracts, MEI 5.0 engraving, and Web Audio mid-piece timbre overrides (`8/11` oracle checks passing). Three user-facing gaps block arrangers and choir directors from using these capabilities in the browser:

1. **Incomplete dynamics palette and duplicate-dynamic failures:** The Expression & Lyrics palette only exposes six sustaining markings (`pp` through `ff`) and dispatches legacy span creation instead of atomic replacement. Replacing `sfz` with `mf` fails to replace in-place, and clearing an existing dynamic is impossible.
2. **No quick technique actions or inline direction editor:** Arrangers have no one-click `pizz.` or `arco` controls and no isolated popover to create, edit, or delete technique, expression, tempo, or rehearsal text without triggering note entry or playback.
3. **No persistent Director Notes UI or Rehearse toggle:** Score data already persists `directorNotes` across `.jiwa.json` save and reload, yet no per-bar badges, Arrange-only note editor, or Rehearse read-only toggle exists, and no offline Playwright E2E suite verifies checks 9 and 10.

### Concrete Worked Example (Expressive Editing and Rehearsal Cues on Ode to Joy)

1. **Boot the real demo offline:** Arranger "Nadia" opens `jiwa` and clicks `Try Ode to Joy`. The score engraves all 16 bars (242 notes) with Soprano Bar 1 Beat 1 carrying an initial `mf` marking.
2. **Replace and clear dynamics losslessly:** Nadia clicks `sfz` on Bar 1 Beat 1, replacing `mf` in-place with zero duplicate error. She switches it back to `mf`, clears it with `Clear`, and presses Undo and Redo to verify atomic history.
3. **Add technique and custom expression text safely:** Nadia clicks `pizz.`, moves ahead to add `arco`, and opens the inline Direction popover to type `"dolce cantabile"`. Typing the letters `a` through `e` and pressing `Space` writes strictly into the input with zero pitch mutations and zero accidental playback.
4. **Author and persist a Bar 2 Director Note:** Nadia moves to Bar 2, opens the Director Note editor, saves `"Breathe before bar 2 cadence"`, and clicks the Bar 2 badge to refine it in-place. Exporting `.jiwa.json` and reloading from Studio Home restores the exact Bar 2 badge.
5. **Rehearse with zero edit leakage:** Nadia presses `\` to enter Rehearse posture. The Bar 2 Director Note appears read-only beside the bar, zero Arrange edit controls exist in the DOM, and clicking `Notes (1)` hides and restores the badge cleanly.

### Target Personas

| Persona | Context | Core Need | Value Delivered |
| :--- | :--- | :--- | :--- |
| **Arranger ("Nadia")** | Editing scores on desktop | Fast `sfz`, `pizz.`, and custom text without focus leaks | Lossless replace/clear, quick buttons, isolated inline popover |
| **Choir Director ("Bima")** | Preparing bar cues for singers | Attach persistent bar notes that survive save and reload | Per-bar badges, edit-in-place form, `.jiwa.json` persistence |
| **Singer ("Sinta")** | Practicing in Rehearse posture | Read or hide cues safely on desktop and mobile | Read-only bar badges, always-accessible `Notes` toggle, airgap |

### North-Star Measurable Exit Criteria

1. **Lossless Dynamics & Quick Techniques:** All 11 palette dynamic buttons (`ppp`..`fff`, `sfz`, `fp`, `Clear`) synthesize atomic `SetDynamic` commands, and `pizz.` / `arco` dispatch `UpsertDirection` cleanly even when no 2D selection exists.
2. **Isolated Inline Editing & Focus Safety:** Both `direction-editor-popover` and `director-note-editor` run under `InlineTokenEditor` scope, auto-focus on open, block A–G pitch entry and Space transport, and tear down cleanly on `Escape`, Save, Delete, Undo/Redo, posture switch, and score reload.
3. **Persistent Director Notes & Strict Rehearse Airgap:** Per-bar `director-note-badge` elements render via safe plain text in Arrange and Rehearse, survive `.jiwa.json` cold reload, toggle via `director-notes-toggle-btn`, and leave zero Arrange edit DOM nodes in Rehearse.
4. **Green Unit, Build, Budget & `10/11` Oracle Gates:** TypeScript typecheck, Vitest (including `<= 500` line domain purity), Vite build (`index-*.js <= 160 KB` raw and `<= 60 KB` gz, `>= 4` chunks, `ports.ts` locked at `15`), offline Playwright E2E, and `./scripts/goal-expressive-directions-oracle.sh` (`10/11`, `90.91%`) all pass with zero regressions on checks 1 through 8.

---

## 2. Research Council Decisions (Empirically Audited Against Live Codebase)

The Research Council audited `web/src/contracts/`, `web/src/editor/domain/`, `web/src/editor/adapters/`, `web/src/engraver/`, `web/src/styles/`, `web/vite.config.ts`, `web/e2e/`, and `scripts/goal-expressive-directions-oracle.sh`. Eight binding decisions resolve every technical trap before Stage 4 design.

### Decision 1: Dedicated `directionNotesPolicy.ts`, `500`-Line Ratchet & `createdEventId` Guard

`domainPurity.test.ts` hard-fails if any file in `web/src/editor/domain/` exceeds `500` lines (`split(/\r?\n/)`), and `editorSession.ts` currently sits at `486` lines with only `14` lines of headroom. Furthermore, Go core returns `dyn_*`, `dir_*`, and `dn_*` IDs inside `createdEventId`, which `staffArrangePolicy.ts` currently only filters against `p_*` — allowing dynamic or note IDs to corrupt `lastEnteredEventId`.

- **New pure policy module:** Create `web/src/editor/domain/directionNotesPolicy.ts` (~220–270 lines) owning snapshot defaults, dynamic/direction/note actions, target resolution, edit-in-place lookup, rune-length validation (`1..120` for directions, `1..280` for notes), and teardown helpers.
- **Compact session delegation:** Keep `editorSession.ts` under `495` lines via 1-line delegations to `DirectionNotesPolicy`, leave `web/src/editor/domain/ports.ts` untouched at `15` exported interfaces, and keep `expressionPolicy.ts` focused on event articulations.
- **Fix `createdEventId` pollution:** Update `StaffArrangePolicy.reconcileAfterPartEdit` so `lastEnteredEventId` only adopts `createdEventId` when `CursorPosition.findEventById` confirms it is a real score event.

### Decision 2: Atomic `SetDynamic` Command Synthesis & Legacy Action Compatibility

Go core `AddSpan` drops duplicate dynamics on the same anchor, whereas `SetDynamic` replaces in-place and clears when `level` is `null`.

- **Unified `SetDynamic` synthesis:** Update `Selection2D.buildDynamicBatch` and `StaffArrangePolicy.buildFallbackDynamicCommand` to emit `SetDynamic` (`level: DynamicLevel | null`). Add `{ type: "SetDynamic", level: DynamicLevel | null }` to `actions.ts`, and route legacy `AddDynamic` through the same builder so every caller gains lossless replace behavior.
- **Multi-staff and empty-target behavior:** When a 2D selection spans multiple staves, emit one atomic `BatchCommand` of `SetDynamic` commands (first event per staff). When zero events resolve, announce politely and never dispatch an empty batch.
- **Test alignment:** Update the two legacy `AddSpan` dynamic assertions in `editorSession.test.ts` and `staffArrangePolicy.test.ts` to assert `SetDynamic`, adding full replace, clear, and undo/redo unit tests.

### Decision 3: Complete `InlineTokenEditor` Focus Handoff, Isolation & Atomic Teardown

Auditing `editorShell.ts` and `editorSession.ts` revealed two missing links: `FocusScopeElement` currently ignores `"InlineTokenEditor"`, and `CancelFocusScope` only closes the agent modal, leaving inline popovers stuck open after pressing `Escape`.

- **Explicit focus routing:** Extend `FocusScopeElement` in `effects.ts` with an optional `target` (`"direction-editor"` or `"director-note-editor"`) and route `scope === "InlineTokenEditor"` inside `EditorShell` to focus the active popover input. Guard focus calls with an open-instance key so 60fps playhead ticks never steal focus from category selects or buttons.
- **Guaranteed teardown paths:** Clear `directionEditor` and `directorNoteEditor`, reset `focusScope` to `"Canvas"`, and emit `FocusCanvas` on `CancelFocusScope` (`Escape`), Save, Delete, Undo/Redo, posture switches (`TogglePosture`, `SetPosture`, `ForkToArrange`), `BootSucceeded`, score loads/presets, `ReturnToStudioHome`, orphaned targets after edits, and mutually exclusive popovers or modals.
- **Rehearse toggle outside Arrange guard:** Handle `ToggleDirectorNotesInRehearse` at the top level of `EditorSession.applyAction` (outside `handleArrangeAction`) so musicians can toggle notes in Rehearse and read-only `#s=` links with zero AST mutation and zero dirty-state change.

### Decision 4: Deterministic Target Resolution & Edit-in-Place Semantics

Immediately after loading the Ode to Joy demo, `selection` is `null` and `cursor` sits at Bar 1 Beat 1 (`m_1`, offset `0/1`). Clicking any palette action must resolve deterministically without forcing a prior drag selection.

- **Event target chain (dynamics and directions):** When `selection` is active, target first event per staff (for dynamics) or the primary selected event (for directions). When `selection` is `null`, fall back in order: cursor event at slot, live `lastEnteredEventId` on the active staff, previous event before cursor slot, then first event in the active staff or score.
- **Measure target chain (Director Notes):** Explicit `measureId` from a badge click wins first; otherwise reuse `RepeatVoltaPolicy.resolveActiveMeasureId` (selection start measure, cursor measure, last measure on ghost-end, then first measure).
- **Edit-in-place before insert:** Clicking an engraved direction (`g.dir[id]`, `g.tempo[id]`, `g.reh[id]`) or an Arrange bar badge opens edit-in-place with Delete enabled (`RemoveSpan` or `RemoveDirectorNote`). Opening `add-direction` or `add-director-note` on an anchor that already has an entry defaults to editing that entry while still offering a "+ Add another" path for co-located entries.

### Decision 5: Balanced `Expression & Lyrics` Palette Grid & `preserveFocus` Hygiene

`ArrangeNotationPaletteView` calls `focusCanvas()` after every tool click unless `preserveFocus` is `true`, and existing unit tests verify `.jiwa-notation-grid--dynamics-6` and all 43 shortcut badges.

- **Two balanced 6-column dynamic rows:** Keep all 11 dynamic controls contiguous under `layout: "dynamic"` inside `.jiwa-notation-grid--dynamics-6`: Row 1 (`dyn-ppp`, `dyn-pp`, `dyn-p`, `dyn-mp`, `dyn-mf`, `dyn-f`) and Row 2 (`dyn-ff`, `dyn-fff`, `dyn-sfz`, `dyn-fp`, plus `dyn-clear` spanning two columns via `.jiwa-notation-btn--dynamic-clear`).
- **Four balanced tile controls:** Append `tech-pizz` (`"pizz."`), `tech-arco` (`"arco"`), `add-direction` (`"Direction…"`), and `add-director-note` (`"Director Note…"`) to the two-column tile grid (18 total tiles across 9 even rows).
- **Focus preservation:** Set `preserveFocus: true` on `add-direction` and `add-director-note` so opening either popover never bounces focus back to the canvas. Leave `preserveFocus` unset on dynamics and quick techniques so focus returns to the canvas immediately.

### Decision 6: Bar Overlay Anchoring, Strict Rehearse Airgap, Mobile Dock Trap & XSS Safety

Auditing existing E2E specs uncovered a critical mobile Rehearse dock constraint: `ac29-rehearsal-dock-mobile-stage-share.spec.ts` asserts that every `.jiwa-mobile-tap` button inside `.jiwa-rehearse-dock` is visible and at least `44x44px` on `390x844` mobile, even on scores with zero Director Notes.

- **Collision-free bar badge anchoring:** Project `.jiwa-director-note-cluster` to the top-right edge of each measure (`contentEndX`, measure-number top, `translate(-100%, -100%)`, `--z-badge: 15`) so badges never overlap `g.mNum` or left-edge `BarReviewOverlayView`. Cache per-page signatures so playhead ticks preserve badge DOM nodes.
- **Unmounted Arrange edit hosts (true Rehearse airgap):** Render `direction-editor-popover` and `director-note-editor` inside neutral empty host elements carrying no editor `data-testid`. Whenever closed or when `posture !== "arrange"`, empty hosts via `replaceChildren()` so zero Arrange edit DOM nodes exist in Rehearse (never merely `hidden = true`).
- **Always-visible Rehearse `Notes` toggle:** Mount `[data-testid="director-notes-toggle-btn"]` (`class="jiwa-btn jiwa-mobile-tap"`) directly after the tempo controls and before the mobile stage toggle and 2D stage (preserving DOM order tests). Keep it always visible in Rehearse (`"Notes"` or `"Notes (N)"`, `aria-pressed="true"` by default), preventing `ac29` and `ac17` regressions.
- **XSS Red-Team mandate:** Use zero `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in both new views. Populate all user text solely through `.textContent`, `.value`, `.title`, and `aria-label`, verified with a `<img src=x onerror="window.__xss=1">` unit test.

### Decision 7: Zero `vite.config.ts` Edits & `#s=` Rehearse Chunk Airgap

`web/vite.config.ts` sits outside Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`), and `fast-boot-and-secular-demo.spec.ts` enforces that `#s=` Rehearse links load zero `arrange-*` JS chunks.

- **Dynamic lazy split for `directionEditorPopoverView.ts`:** Load `directionEditorPopoverView.ts` (Arrange-only) dynamically inside `LazyStudioPanels.loadArrangeBundle()`. Rollup splits it automatically into its own lazy chunk with zero edits to `web/vite.config.ts`, adding `0 B` to `index-*.js` and never loading on Studio Home or `#s=` Rehearse links.
- **Eager `directorNoteOverlayView.ts` outside `ARRANGE_RE`:** Wire `directorNoteOverlayView.ts` eagerly in `EditorShell` and `SheetViewport` (mirroring `BarReviewOverlayView`) so Rehearse renders read-only badges without touching `arrange-*.js`. With `index-*.js` currently at `100.15 KB` raw (`27.63 KB` gz) across `12` chunks, adding ~`8 KB` raw (~`2.5 KB` gz) leaves over `50 KB` raw and `30 KB` gz of budget headroom.

### Decision 8: Deterministic Offline Playwright E2E Matrix & Two-Domain Fan-Out

Auditing Verovio 4.5.1 engraving revealed a crucial selector rule: Verovio renders `<dynam>` using SMuFL music glyphs rather than plain ASCII `"sfz"` text, whereas `<dir>` emits plain UTF-8 `<tspan>` text (`"pizz."`, `"arco"`, `"dolce"`).

- **Reliable SVG and AST assertions (`web/e2e/expressive-directions-and-director-notes.spec.ts`):** Boot `/?audio=synth`, click `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`), and verify `>= 60` rendered notes plus zero console errors, zero page errors, zero external requests, and zero HTTP `>= 400` responses. Verify `<g class="dynam">` via positive bounding boxes, count invariance on replace (`16 -> 16`), count drop on `dyn-clear` (`16 -> 15`), Undo/Redo restoration, and parsed `.jiwa.json` AST spans. Verify `<g class="dir">` text (`pizz.`, `arco`, `dolce`) and positive bounding boxes directly in SVG.
- **Cold-reload persistence & Rehearse verification:** Create and edit a Bar 2 Director Note while proving A–G and Space focus isolation, export `.jiwa.json`, cold-reload to Studio Home, re-import via `[data-testid="empty-import-json-btn"]`, switch to Rehearse via `\`, assert Bar 2 badge visibility with zero Arrange edit DOM nodes, and toggle `director-notes-toggle-btn` off and on.
- **Two ordered bounded domains:** Execute Wave 1 (`editor-directions-domain`, pure domain + unit tests) followed by Wave 2 (`editor-directions-ui-and-e2e`, UI views + CSS + adapter tests + Playwright E2E), keeping every file strictly non-overlapping.

---

## 3. Business & User Lifecycle (State Model)

Two user-facing lifecycles govern this epic: **Inline Expression & Direction Authoring (Arrange)** and **Persistent Director Notes Across Arrange & Rehearse**. Internal DOM hosts, Rollup chunk splits, and Playwright hooks belong to Stage 4 TRD-I and Stage 5 TRD-II.

![Business & User Lifecycle](./diagrams/02b-state-lifecycle.excalidraw.svg)

*Canonical editable Excalidraw source: [02b-state-lifecycle.excalidraw](./diagrams/02b-state-lifecycle.excalidraw)*

### Key Lifecycle Invariants

1. **Isolated Typing Without Canvas Leakage:** Opening either the Direction Popover or Director Note Editor isolates keyboard input so typing letters `A`–`G` or pressing `Space` never inserts notes or toggles playback. Pressing `Escape`, saving, deleting, switching posture (`\`), undoing, or reloading a score immediately closes the editor and restores canvas focus.
2. **Atomic Lossless Score Mutations:** Applying a dynamic replaces any existing dynamic on the same anchor, clearing removes it cleanly, and every dynamic, direction, or Director Note mutation participates in Undo/Redo without mutating the score directly from the UI.
3. **Read-Only Rehearse Airgap with Toggleable Cues:** Entering Rehearse removes every Arrange edit control from view while showing saved bar Director Notes read-only by default. Musicians can toggle note visibility off and on without altering score data or marking the score dirty.

---

## 4. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Domain | User Story |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `editor-directions-domain` | Replace or clear dynamics atomically via `SetDynamic` with undo/redo |
| **US-2** | **P0** | `editor-directions-domain` | Manage isolated direction and Director Note editor state transitions cleanly |
| **US-3** | **P0** | `editor-directions-ui-and-e2e` | Expose expanded dynamics, `pizz.`/`arco`, and popover triggers in palette |
| **US-4** | **P0** | `editor-directions-ui-and-e2e` | Author, edit, and delete score directions in an isolated inline popover |
| **US-5** | **P0** | `editor-directions-ui-and-e2e` | Author bar Director Notes in Arrange and read/toggle them in Rehearse |
| **US-6** | **P0** | `editor-directions-ui-and-e2e` | Prove dynamics, directions, persistence, and Rehearse airgap via Playwright |

---

## 5. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-12`)

Every criterion below is strictly pass or fail and defines the verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Atomic `SetDynamic` & Target Fallback):** `Selection2D.buildDynamicBatch` and `StaffArrangePolicy.buildFallbackDynamicCommand` synthesize `SetDynamic` (`level: DynamicLevel | null`) rather than `AddSpan`. Applying `sfz`, replacing `sfz` with `mf`, and clearing via `level: null` work when `selection` is `null` (right after demo load) and across multi-staff 2D selections (one atomic `BatchCommand`), with zero duplicate-dynamic errors and full Undo/Redo.
- **AC-2 (US-2 — Pure `directionNotesPolicy.ts`, `500`-Line Ratchet & `createdEventId` Fix):** Every file under `web/src/editor/domain/*.ts` stays `<= 500` lines (`split(/\r?\n/)`) with zero DOM/adapter references (`domainPurity.test.ts` passes), `web/src/editor/domain/ports.ts` remains untouched at exactly `15` exported interfaces, and `StaffArrangePolicy.reconcileAfterPartEdit` ignores non-event IDs (`dyn_*`, `dir_*`, `dn_*`) so `lastEnteredEventId` stays valid.
- **AC-3 (US-2 — `InlineTokenEditor` Focus Scope & Atomic Teardown):** Opening `direction-editor-popover` or `director-note-editor` enters `focusScope: "InlineTokenEditor"`, emits `FocusScopeElement` targeting the active editor, and isolates `A`–`G`, `Space`, and `\` from canvas shortcuts. `CancelFocusScope` (`Escape`), Save, Delete, Undo/Redo, posture switch, score load/preset, and `ReturnToStudioHome` close both editors and restore `focusScope: "Canvas"` + `FocusCanvas`.
- **AC-4 (US-2 — Rune Validation & Edit-in-Place Lookup):** Domain validation rejects blank or over-limit text (`> 120` UTF-8 runes for directions, `> 280` UTF-8 runes for Director Notes) with an inline error while keeping the editor open. Opening an existing direction (`spanId`) or bar Director Note (`noteId`) pre-populates edit-in-place mode rather than creating duplicate entries.
- **AC-5 (US-3 — Expanded `Expression & Lyrics` Palette & `preserveFocus`):** `ArrangeNotationPaletteView` exposes `[data-tool-id="dyn-ppp"]`, `dyn-pp`, `dyn-p`, `dyn-mp`, `dyn-mf`, `dyn-f`, `dyn-ff`, `dyn-fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear`, `tech-pizz`, `tech-arco`, `add-direction`, and `add-director-note` in two balanced 6-column dynamic rows and even 2-column tile rows. `tech-pizz` and `tech-arco` dispatch `UpsertDirection` (`category: "technique"`, `placement: "above"`); `add-direction` and `add-director-note` set `preserveFocus: true` so clicking them never steals focus back to canvas.
- **AC-6 (US-4 — Inline Direction Popover DOM, Keyboard & Lazy Split):** `directionEditorPopoverView.ts` loads dynamically via `LazyStudioPanels.loadArrangeBundle()` (zero edits to `web/vite.config.ts`) and mounts `[data-testid="direction-editor-popover"]`, `direction-category-select`, `direction-text-input`, `direction-save-btn`, and `direction-delete-btn` strictly in Arrange when open (emptying its neutral host otherwise). Clicking an engraved `<g class="dir">`, `<g class="tempo">`, or `<g class="reh">` in Arrange opens it in edit-in-place mode; `Enter` saves (`UpsertDirection`), Delete dispatches `RemoveSpan`, and `Escape` cancels.
- **AC-7 (US-5 — Per-Bar Director Notes Overlay, Arrange Editor & XSS Safety):** `directorNoteOverlayView.ts` renders per-bar `[data-testid="director-note-badge"]` anchored at each measure's top-right in both Arrange and Rehearse with per-page signature caching (preserving DOM nodes across 60fps playhead ticks). In Arrange, clicking `add-director-note` or a bar badge opens `[data-testid="director-note-editor"]` (`director-note-input`, `director-note-save-btn`, `director-note-delete-btn`) dispatching `UpsertDirectorNote` / `RemoveDirectorNote`. Both new views use zero `innerHTML`/`outerHTML`/`insertAdjacentHTML` and pass an explicit `<img src=x onerror="window.__xss=1">` XSS test.
- **AC-8 (US-5 — Strict Rehearse Airgap & Always-Visible Toggle):** In Rehearse posture, `director-note-badge` elements render read-only by default (`directorNotesVisibleInRehearse: true`) while **zero** Arrange edit DOM nodes (`director-note-editor`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn`, `direction-editor-popover`) exist anywhere in the DOM. `[data-testid="director-notes-toggle-btn"]` stays visible in `RehearseDockView` (with `.jiwa-mobile-tap`, placed before the mobile stage toggle and 2D stage, `aria-pressed` synced) and toggles read-only badge visibility with zero AST mutation and zero dirty-state change, preserving `ac29`, `ac17`, and `fast-boot-and-secular-demo` `#s=` chunk airgap.
- **AC-9 (US-6 — Playwright E2E Check 9: Dynamics, Techniques, Text Popover & Undo/Redo):** `web/e2e/expressive-directions-and-director-notes.spec.ts` boots `/?audio=synth` via `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`), verifies `>= 60` notes, replaces Bar 1 Beat 1 `mf` with `sfz`, replaces with `mf`, clears via `dyn-clear`, applies `pizz.` and `arco`, adds custom `"dolce"` text via `direction-editor-popover` while proving typing `A`–`G` and `Space` causes zero pitch mutations or playback, asserts positive SVG `<g class="dynam">` and `<g class="dir">` bounding boxes, and verifies Undo/Redo plus exported `.jiwa.json` AST spans.
- **AC-10 (US-6 — Playwright E2E Check 10: Bar 2 Director Note Persistence & Rehearse Toggle):** The same Playwright spec creates and edits a persistent Director Note on Bar 2 (`m_2`) with A–G and Space focus isolation, exports `.jiwa.json`, cold-reloads to Studio Home, re-imports via `[data-testid="empty-import-json-btn"]` asserting Bar 2 badge persistence, switches to Rehearse (`\`) asserting read-only badge visibility, toggles `director-notes-toggle-btn` off and on, asserts `0` Arrange edit DOM nodes, and asserts zero console errors, zero `pageerror`, zero external requests, and zero HTTP `>= 400` responses.
- **AC-11 (US-6 — Unit, Typecheck, Build & Responsive Budgets):** `npm --prefix web run typecheck`, `npm --prefix web run test` (covering `domainPurity.test.ts`, `editorSession.test.ts`, `staffArrangePolicy.test.ts`, `arrangeErgonomicsViews.test.ts`, `rehearseDock.test.ts`, and new direction/director-note view tests), and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw and `<= 60 KB` gz (`>= 4` chunks), zero horizontal overflow (`scrollWidth <= innerWidth + 1`) on desktop (`1440x900`) and mobile (`390x844`), and zero regressions in `fast-boot-and-secular-demo.spec.ts` and `ac29-rehearsal-dock-mobile-stage-share.spec.ts`.
- **AC-12 (US-6 — Goal Oracle `10/11` & Charter Path Guardrails):** `./scripts/goal-expressive-directions-oracle.sh` reports `10/11` checks (`BIZWF_ORACLE_METRIC=90.91`), turning `check:e2e-dynamics-sfz-pizz-and-text-editing` and `check:e2e-director-notes-arrange-and-rehearse` green with zero regressions on checks 1 through 8, and every modified file stays strictly within Charter Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**` — zero edits to `web/vite.config.ts`, `pkg/core/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, or `.bizwf/goals/**`).

---

## 6. System Boundaries, NFRs & 12-Factor Constraints

### Option B Bounded Domains

All production changes remain inside the TypeScript Web UI (`web/src/editor/**`, `web/src/styles/editor.css`) and Playwright E2E suite (`web/e2e/expressive-directions-and-director-notes.spec.ts`). Go core, WASM contracts, MEI engraver, and Web Audio playback remain untouched.

| Wave | Bounded Domain | Owned Paths | Key Deliverables |
| :---: | :--- | :--- | :--- |
| **1** | `editor-directions-domain` | `web/src/editor/domain/**` (excluding `ports.ts`) | `directionNotesPolicy.ts`, `SetDynamic`, `InlineTokenEditor` transitions, `createdEventId` fix, Vitest |
| **2** | `editor-directions-ui-and-e2e` | `web/src/editor/adapters/**`, `web/src/styles/editor.css`, `web/e2e/expressive-directions-and-director-notes.spec.ts` | Expanded palette, lazy direction popover, bar overlay + Rehearse toggle, CSS, Vitest, Playwright E2E |

### Quantified Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Goal Oracle** | `goal-expressive-directions-oracle.sh` | `10/11` (`90.91%`) | Checks 1–10 all `PASS` |
| **Domain Purity** | Lines per `web/src/editor/domain/*.ts` | `<= 495` lines | Hard fail `> 500` lines; `0` DOM imports |
| **Entry Bundle** | `web/dist/assets/index-*.js` | `~108 KB` raw / `~30 KB` gz | `<= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks |
| **Editor Ports** | `web/src/editor/domain/ports.ts` | Untouched (`15` interfaces) | Exact match `15` exported interfaces |
| **Rehearse Airgap** | Edit DOM nodes & `arrange-*` chunks | `0` edit nodes, `0` chunks | Strictly `0` in Rehearse and `#s=` links |
| **Mobile & Desktop** | Viewport fit (`1440x900`, `390x844`) | `0 px` horizontal overflow | `scrollWidth <= innerWidth + 1`, tap `>= 44 px` |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Build the notation palette additions, inline direction popover, per-bar Director Note overlay, and Rehearse toggle with zero-dependency browser DOM APIs (`createElement`, `textContent`, ARIA dialogs/roles, native `<form>`/`<select>`/`<textarea>`). Adding third-party popover or floating-positioning libraries would bloat `index-*.js` and risk XSS or focus-trap conflicts with `KeyIntentPolicy`.
- **Stateless Client & Clean Interchange (`12-Factor`):** All score mutations flow through pure typed Commands to the WASM core (`SetDynamic`, `UpsertDirection`, `RemoveSpan`, `UpsertDirectorNote`, `RemoveDirectorNote`). Director Notes persist exclusively in `.jiwa.json` without polluting MusicXML exports, and all E2E tests execute 100% offline with zero external network dependencies.
- **Strict Charter Guardrails:** Zero modifications to `web/vite.config.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
