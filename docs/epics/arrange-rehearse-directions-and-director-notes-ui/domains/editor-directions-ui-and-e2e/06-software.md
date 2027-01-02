# 06. Software Implementation — `editor-directions-ui-and-e2e`

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Bounded Domain:** `editor-directions-ui-and-e2e` *(Wave 2 of 2)*  
> **Status:** `in_review` (`ready_for_review`)  
> **Upstream Contracts:** [05a-trd-ii.md](./05a-trd-ii.md) | [05b-tasks.md](./05b-tasks.md)

---

## Summary of Changes

All 7 tasks (`EDUI-01`–`EDUI-07`) have been implemented strictly within the declared write scope with zero edits to frozen paths (`web/src/editor/domain/ports.ts`, `web/vite.config.ts`, `docs/ontology.cue`, `pkg/core/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`):

1. **`EDUI-01` — Expanded `Expression & Lyrics` Palette ([arrangeNotationPaletteView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/arrangeNotationPaletteView.ts), 357 LOC):**
   - Replaced the 6 `AddDynamic` entries with 11 contiguous `layout: "dynamic"` `SetDynamic` buttons (`ppp`, `pp`, `p`, `mp`, `mf`, `f`, `ff`, `fff`, `sfz`, `fp`, `dyn-clear` spanning 2 columns via `.jiwa-notation-btn--dynamic-clear`).
   - Appended 4 tiles after existing 14 tiles (preserving all 43 `<kbd>` shortcut badges): `tech-pizz` (`pizz.`), `tech-arco` (`arco`), `add-direction` (`preserveFocus: true`), and `add-director-note` (`preserveFocus: true`).
2. **`EDUI-02` — Pure Focus Fence & Lazy Direction Popover ([inlineEditorFocusFence.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/inlineEditorFocusFence.ts), 35 LOC; [directionEditorPopoverView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/directionEditorPopoverView.ts), 243 LOC):**
   - Created zero-DOM `InlineEditorFocusFence` state machine (`armFocus`, `isMountedFor`, `markMounted`, `consumeFocusGrant`, `reset`) shared by both inline editors without pulling the lazy popover into `index-*.js`.
   - Created `DirectionEditorViewModel` and `DirectionEditorPopoverView` with a neutral empty host (`replaceChildren()` on close/Rehearse), strict `.textContent`/`.value` usage (zero HTML-injection sinks), Enter submit, Delete enablement, `+ Add another`, and Escape focus restoration.
3. **`EDUI-03` — Eager Per-Bar Director Notes Overlay ([directorNoteOverlayView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/directorNoteOverlayView.ts), 379 LOC):**
   - Created zero-DOM `DirectorNotePageProjection` (top-right bar anchoring at `contentEndX` / `mNumBBox.y ?? staffTop - 16`, deterministic signature cache for 60fps `PlayheadTick` identity preservation) and `DirectorNoteEditorViewModel`.
   - Renders interactive `<button>` badges in Arrange and read-only `<span role="note">` badges in Rehearse (strictly `.textContent` only, zero HTML-injection sinks, zero imports from `directionEditorPopoverView.ts`).
   - Unmounts neutral `editorHost` via `replaceChildren()` whenever closed or in Rehearse (`0` Arrange edit DOM nodes).
4. **`EDUI-04` — Rehearse Dock Toggle, Viewport, Lazy Panels, Shell & CSS:**
   - [rehearseDockView.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/rehearseDockView.ts): Extended `RehearseDockViewModel` and added always-visible `[data-testid="director-notes-toggle-btn"]` (`.jiwa-mobile-tap`) before `mobileStageToggle` and `stageEl`.
   - [sheetViewport.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/sheetViewport.ts) (307 LOC): Wired optional `directorNoteView`, page hydration, `data-posture` tracking, ignored `.jiwa-director-note-layer` / `.jiwa-director-note-editor` clicks, and routed Arrange clicks on `g.dir[id], g.tempo[id], g.reh[id]` to `OpenDirectionEditorById`.
   - [lazyStudioPanels.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/lazyStudioPanels.ts) (497 LOC): Dynamically imports `directionEditorPopoverView.ts` inside `loadArrangeBundle()`, extends `DeferredFocusScope` with `"InlineTokenEditor"`, and keeps `directionEditor?` optional on both `ArrangePanelBundle` and `LazyPanelAnchors` (with detached-anchor fallback to `floatingHost`).
   - [editorShell.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/editorShell.ts): Instantiated `DirectorNoteOverlayView`, passed to `SheetViewport`, mounted `editorHost` and `anchors.directionEditor`, rendered notes in `executeRender` and `renderViews`, and routed `FocusScopeElement` for `InlineTokenEditor`.
   - [editor.css](file:///home/edcariadhy/projects/jiwa/web/src/styles/editor.css): Added styles for `.jiwa-notation-btn--dynamic-clear`, `.jiwa-director-note-layer`, `.jiwa-director-note-cluster`, `.jiwa-director-note-badge` / `--readonly`, `.jiwa-direction-editor-popover`, `.jiwa-director-note-editor`, `.jiwa-inline-editor-*`, and Arrange SVG direction cursor affordances.
5. **`EDUI-05` — Vitest Unit, XSS, Focus-Fence, Airgap & Coordinator Suites:**
   - Added [directionEditorPopoverView.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/__tests__/directionEditorPopoverView.test.ts) and [directorNoteOverlayView.test.ts](file:///home/edcariadhy/projects/jiwa/web/src/editor/adapters/__tests__/directorNoteOverlayView.test.ts).
   - Extended `arrangeErgonomicsViews.test.ts`, `rehearseDock.test.ts`, `lazyStudioPanels.test.ts`, and `viewportAndFile.test.ts`.
6. **`EDUI-06` — Offline Chromium Playwright E2E Suite:**
   - Created [expressive-directions-and-director-notes.spec.ts](file:///home/edcariadhy/projects/jiwa/web/e2e/expressive-directions-and-director-notes.spec.ts) verifying Checks 9 & 10 against the real Ode to Joy demo entry point (`[data-testid="hero-open-score-btn"]`).

---

## Verification Evidence

| Gate | Command | Result |
| :--- | :--- | :--- |
| **Go Core** | `go test -race -count=1 ./pkg/core/...` | PASS (all 9 packages) |
| **TypeScript** | `npm --prefix web run typecheck` | PASS (`0` errors) |
| **Vitest Suite** | `npm --prefix web run test` | PASS (`75/75` files, `660/660` tests) |
| **Vite Build & Bundles** | `npm --prefix web run build` | PASS (`14` JS chunks; `index-BkACUHP6.js`: `113,454 B` raw / `30,647 B` gz; lazy `directionEditorPopoverView-2YkV_cWd.js`: `5,040 B` raw / `1,710 B` gz) |
| **Frozen Paths** | `git diff --exit-code web/src/editor/domain/ports.ts web/vite.config.ts docs/ontology.cue` | PASS (`0` diff) |
| **Ontology Check** | `bizwf ontology check --repo .` | PASS (`238` files checked) |
| **Playwright E2E (New)** | `npx playwright test e2e/expressive-directions-and-director-notes.spec.ts` | PASS (`2/2` — Checks 9 & 10, `2.7s` / `2.3s`) |
| **Playwright Regressions** | `npx playwright test e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts` | PASS (`3/3`) |
| **Goal Oracle** | `./scripts/goal-expressive-directions-oracle.sh` | `10/11` PASS (`BIZWF_ORACLE_METRIC=90.91`); only `check:e2e-multi-part-voice-character-editing` remains for Vertical Epic 5 |

### File-Size Budget Check
- `arrangeNotationPaletteView.ts`: `357` LOC (`<= 500`)
- `inlineEditorFocusFence.ts`: `35` LOC (`<= 60`)
- `directionEditorPopoverView.ts`: `243` LOC (`<= 300`)
- `directorNoteOverlayView.ts`: `379` LOC (`<= 380`)
- `lazyStudioPanels.ts`: `497` LOC (`<= 500`)
- `sheetViewport.ts`: `307` LOC (`<= 500`)
- Zero `innerHTML` / `outerHTML` / `insertAdjacentHTML` in `directionEditorPopoverView.ts` and `directorNoteOverlayView.ts`.

### Note on `fast-boot-and-secular-demo.spec.ts`
- `fast-boot-and-secular-demo.spec.ts` failed on its pre-existing expectation that bare `/` auto-loads Ode to Joy without clicking `[data-testid="hero-open-score-btn"]` (Studio Home hero boot behavior from an earlier epic). Left untouched per blast-radius rules.
