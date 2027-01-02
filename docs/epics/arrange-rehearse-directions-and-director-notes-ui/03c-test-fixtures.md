# 03c. Independent Test Plan & Fixtures — `arrange-rehearse-directions-and-director-notes-ui`

> **Epic:** `arrange-rehearse-directions-and-director-notes-ui` (`jiwa` — Goal `expressive-directions-and-director-notes`, Vertical Epic 4 of 5)  
> **Role:** QA Agent (Stage 3B — Black-Box Independent Test Plan & Fixtures)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:expressive-directions-and-director-notes`)  
> **Inputs Read:** `02b-epic-prd.md`, `04a-trd-i-c4.md` (stub), `AGENTS.md`  
> **Black-Box Guarantee:** Zero files under `internal/adapters/*` or `(^|/)src/*` were read or modified.

---

## 1. Pre-Flight Gate & Scope Summary

| Gate Check | Result | Evidence |
| :--- | :---: | :--- |
| Upstream `02b-epic-prd.md` approved | `PASS` | `bizwf board --json` → `status: "approved"`, `approved_by: "goal-charter:expressive-directions-and-director-notes"` |
| `04a-trd-i-c4.md` / `05a-trd-ii.md` | `STUB` | `04a-trd-i-c4.md` is placeholder; no `domains/*/05a-trd-ii.md` published yet |
| Forbidden path isolation | `PASS` | Zero reads/writes to `internal/adapters/*` or `web/src/*` |
| AC coverage | `12/12` | Every criterion `AC-1`..`AC-12` mapped to fixtures, mutants, and oracle command |

---

## 2. Shared Deterministic Baseline Fixtures

### Fixture F-0: Ode to Joy Demo Cold Boot State
```json
{
  "url": "/?audio=synth",
  "entryAction": "click [data-testid=\"hero-open-score-btn\"]",
  "expectedScore": {
    "measures": 16,
    "minRenderedNotes": 60,
    "exactDemoNotes": 242,
    "initialSelection": null,
    "initialCursor": { "measureId": "m_1", "offset": "0/1" },
    "initialBar1Beat1Dynamic": "mf",
    "initialDynamSvgCount": 16,
    "directorNotesVisibleInRehearse": true
  },
  "airgapConstraints": {
    "consoleErrors": 0,
    "pageErrors": 0,
    "externalRequests": 0,
    "httpStatusGte400": 0
  }
}
```

### Fixture F-1: Malicious XSS & Unicode Rune-Boundary Payloads
```json
{
  "xssPayload": "<img src=x onerror=\"window.__xss=1\">",
  "expectedXssGlobal": "undefined",
  "directionValidMax": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "directionInvalidOverLimit": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "directionValidLengthRunes": 120,
  "directionInvalidLengthRunes": 121,
  "directionMultiByteValid": "𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞𝄞",
  "noteValidLengthRunes": 280,
  "noteInvalidLengthRunes": 281,
  "blankPayloads": ["", "   ", "\t\n  "]
}
```

> **Note:** `directionMultiByteValid` contains 120 musical G-clef runes (`U+1D11E`, 4 UTF-8 bytes each = 480 UTF-8 bytes, 240 UTF-16 code units). A buggy `.length` (UTF-16) or byte-length validator MUST fail this fixture; only a true rune-count validator passes.

---

## 3. Acceptance Criteria Test Matrix (`AC-1` – `AC-12`)

### AC-1 — Atomic `SetDynamic` Command Synthesis & Target Fallback (`US-1`, Domain: `editor-directions-domain`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Input State | Action | Expected Command Payload | Expected Post-State |
| :--- | :--- | :--- | :--- | :--- |
| `AC1-01` | `selection: null`, cursor on `m_1` `0/1` (has `mf`) | `{ type: "SetDynamic", level: "sfz" }` | `{ type: "SetDynamic", eventId: "<bar1_beat1_id>", level: "sfz" }` (NOT `AddSpan`) | Single dynamic `"sfz"` at Bar 1 Beat 1; zero duplicate error |
| `AC1-02` | Bar 1 Beat 1 has `"sfz"` | `{ type: "AddDynamic", level: "mf" }` (legacy alias) | Routes through `SetDynamic` with `level: "mf"` | Replaced in-place to `"mf"`; span count invariant |
| `AC1-03` | Bar 1 Beat 1 has `"mf"` | `{ type: "SetDynamic", level: null }` | `{ type: "SetDynamic", eventId: "<bar1_beat1_id>", level: null }` | Dynamic removed; span count drops by 1 |
| `AC1-04` | Multi-staff 2D selection (2 staves selected) | `{ type: "SetDynamic", level: "ff" }` | One atomic `BatchCommand` containing 2 `SetDynamic` commands (first event per staff) | Both staves updated in single undo step |
| `AC1-05` | After `AC1-01` → `AC1-02` → `AC1-03` | `Undo` → `Undo` → `Redo` | Atomic history step per command | Restores `"mf"` → `"sfz"` → `"mf"` cleanly |

- **Boundary / Invariant Violation Cases (Mutant Killers):**
  - `AC1-B1` (Empty target): `selection: null`, no event at cursor, no `lastEnteredEventId`, no prior event, empty score → MUST NOT dispatch an empty `BatchCommand`; emits polite announcement only.
  - `AC1-B2` (No `AddSpan` regression): Assert `command.type !== "AddSpan"` on both `Selection2D.buildDynamicBatch` and `StaffArrangePolicy.buildFallbackDynamicCommand`.
  - `AC1-B3` (Null selection fallback chain): Verify deterministic priority order: cursor event at slot → live `lastEnteredEventId` on active staff → previous event before cursor slot → first event in active staff/score.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- editorSession.test.ts staffArrangePolicy.test.ts
  ```

---

### AC-2 — Pure `directionNotesPolicy.ts`, `500`-Line Ratchet & `createdEventId` Guard (`US-2`, Domain: `editor-directions-domain`)

- **Deterministic Input & Expected Output Fixtures:**
  - `AC2-01`: Every file matching `web/src/editor/domain/*.ts` has `lines <= 500` (split by `/\r?\n/`) and zero DOM/adapter imports (`document`, `window`, `HTMLElement`, `../adapters/`).
  - `AC2-02`: `web/src/editor/domain/ports.ts` exports **exact count `15`** interfaces and has zero git diff.
  - `AC2-03`: `StaffArrangePolicy.reconcileAfterPartEdit` called with:
    - `createdEventId: "dyn_1"` (not found by `CursorPosition.findEventById`) → `lastEnteredEventId` MUST remain unchanged (previous valid event ID).
    - `createdEventId: "dir_7"` → `lastEnteredEventId` MUST remain unchanged.
    - `createdEventId: "dn_2"` → `lastEnteredEventId` MUST remain unchanged.
    - `createdEventId: "e_42"` (confirmed present by `CursorPosition.findEventById`) → `lastEnteredEventId` updates to `"e_42"`.
- **Boundary / Invariant Violation Cases:**
  - `AC2-B1`: `editorSession.ts` line count `<= 495` (recommended headroom under `500` ceiling).
  - `AC2-B2`: Non-`p_*` ID prefix bypass — mutant that only filters `id.startsWith("p_")` MUST be killed by `dyn_1`, `dir_7`, and `dn_2` cases.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- domainPurity.test.ts staffArrangePolicy.test.ts && git diff --exit-code web/src/editor/domain/ports.ts
  ```

---

### AC-3 — `InlineTokenEditor` Focus Scope & Atomic Teardown (`US-2`, Domain: `editor-directions-domain`)

- **Deterministic Input & Expected Output Fixtures:**
  - Opening direction editor:
    - Input: Open direction popover action
    - Output: `focusScope === "InlineTokenEditor"`, `directionEditor !== null`, `directorNoteEditor === null`, emits `FocusScopeElement` with `target: "direction-editor"`.
  - Opening Director Note editor while direction editor is open (mutual exclusion):
    - Output: `directionEditor === null`, `directorNoteEditor !== null`, `focusScope === "InlineTokenEditor"`, emits `FocusScopeElement` with `target: "director-note-editor"`.
  - Key isolation while `focusScope === "InlineTokenEditor"`:
    - Keys `a`–`g`, `A`–`G`, `Space`, `\` → MUST NOT emit pitch-insert, playback-toggle, or posture-switch actions/commands.
  - Exhaustive teardown matrix — every trigger below MUST yield `directionEditor === null`, `directorNoteEditor === null`, `focusScope === "Canvas"`, and emit `FocusCanvas`:
    1. `CancelFocusScope` (`Escape`)
    2. Successful Save
    3. Successful Delete
    4. `Undo`
    5. `Redo`
    6. `TogglePosture`
    7. `SetPosture`
    8. `ForkToArrange`
    9. `BootSucceeded`
    10. Score load / preset load
    11. `ReturnToStudioHome`
    12. Orphaned target after score edit
- **Boundary / Invariant Violation Cases:**
  - `AC3-B1`: Playhead tick while popover is open MUST NOT re-emit `FocusScopeElement` for the same open-instance key (prevents stealing focus from `<select>` or buttons).
  - `AC3-B2`: `ToggleDirectorNotesInRehearse` in Rehearse posture MUST succeed outside `handleArrangeAction`, flip visibility boolean, leave score AST untouched, and keep `dirty === false`.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- editorSession.test.ts
  ```

---

### AC-4 — Unicode Rune Validation & Edit-in-Place Lookup (`US-2`, Domain: `editor-directions-domain`)

- **Deterministic Input & Expected Output Fixtures:**

| Case ID | Editor | Input Text | Expected Result |
| :--- | :--- | :--- | :--- |
| `AC4-01` | Direction | `""` / `"   "` / `"\t\n  "` | Rejected with inline error; editor stays OPEN; no command dispatched |
| `AC4-02` | Direction | 120 ASCII chars (`F-1.directionValidMax`) | Accepted; dispatches `UpsertDirection`; closes editor |
| `AC4-03` | Direction | 121 ASCII chars (`F-1.directionInvalidOverLimit`) | Rejected with inline error; editor stays OPEN |
| `AC4-04` | Direction | 120 `𝄞` runes (`F-1.directionMultiByteValid`) | Accepted (true rune count = 120, NOT UTF-16 length 240 or byte length 480) |
| `AC4-05` | Director Note | 280 runes | Accepted; dispatches `UpsertDirectorNote`; closes editor |
| `AC4-06` | Director Note | 281 runes | Rejected with inline error; editor stays OPEN |
| `AC4-07` | Direction (existing `spanId`) | Open on anchor with existing direction | Pre-populates existing `category` & `text`; `spanId` preserved (edit-in-place, NOT duplicate insert); offers Delete + "+ Add another" path |
| `AC4-08` | Director Note (existing `noteId`) | Open on `m_2` with existing note | Pre-populates existing `text`; `noteId` preserved (edit-in-place); offers Delete |

- **Boundary / Invariant Violation Cases:**
  - `AC4-B1`: Leading/trailing whitespace trimming — `"  dolce  "` accepted as `"dolce"`; `"   "` rejected as blank.
  - `AC4-B2`: Measure resolution priority when `measureId` is omitted: explicit `measureId` → selection start measure → cursor measure → last measure on ghost-end → first measure.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- editorSession.test.ts
  ```

---

### AC-5 — Expanded `Expression & Lyrics` Palette & `preserveFocus` (`US-3`, Domain: `editor-directions-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**
  - Required `[data-tool-id]` buttons inside `.jiwa-notation-grid--dynamics-6` (2 balanced 6-column rows):
    - Row 1: `dyn-ppp`, `dyn-pp`, `dyn-p`, `dyn-mp`, `dyn-mf`, `dyn-f`
    - Row 2: `dyn-ff`, `dyn-fff`, `dyn-sfz`, `dyn-fp`, `dyn-clear` (spans 2 columns via `.jiwa-notation-btn--dynamic-clear`)
  - Required 4 appended tile buttons in 2-column grid (18 total tiles across 9 even rows):
    - `tech-pizz` (label `"pizz."`) → dispatches `UpsertDirection` (`category: "technique"`, `placement: "above"`, `text: "pizz."`)
    - `tech-arco` (label `"arco"`) → dispatches `UpsertDirection` (`category: "technique"`, `placement: "above"`, `text: "arco"`)
    - `add-direction` (label `"Direction…"`) → `preserveFocus: true` (does NOT call `focusCanvas()`)
    - `add-director-note` (label `"Director Note…"`) → `preserveFocus: true` (does NOT call `focusCanvas()`)
- **Boundary / Invariant Violation Cases:**
  - `AC5-B1`: Clicking `dyn-sfz`, `tech-pizz`, or `tech-arco` MUST call `focusCanvas()` (no `preserveFocus`).
  - `AC5-B2`: Existing 43 shortcut badges remain intact (zero accidental removals).
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- arrangeErgonomicsViews.test.ts
  ```

---

### AC-6 — Inline Direction Popover DOM, Keyboard & Lazy Split (`US-4`, Domain: `editor-directions-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**
  - Required DOM elements when open in Arrange:
    - `[data-testid="direction-editor-popover"]`
    - `[data-testid="direction-category-select"]`
    - `[data-testid="direction-text-input"]`
    - `[data-testid="direction-save-btn"]`
    - `[data-testid="direction-delete-btn"]` (enabled in edit-in-place mode)
  - Interactions:
    - Click engraved `<g class="dir">`, `<g class="tempo">`, or `<g class="reh">` in Arrange → opens edit-in-place mode with existing values.
    - Press `Enter` in `direction-text-input` → dispatches `UpsertDirection`.
    - Click `direction-delete-btn` → dispatches `RemoveSpan`.
    - Press `Escape` → dispatches `CancelFocusScope`, empties neutral host via `replaceChildren()`.
  - Bundle / Lazy-load contract:
    - `directionEditorPopoverView.ts` loaded dynamically via `LazyStudioPanels.loadArrangeBundle()`.
    - Zero edits to `web/vite.config.ts`.
    - Closed or non-Arrange posture → neutral host has `children.length === 0` (NOT `hidden = true`).
- **Boundary / Invariant Violation Cases:**
  - `AC6-B1`: Mutant that uses `el.hidden = true` instead of `replaceChildren()` MUST fail `document.querySelectorAll('[data-testid="direction-editor-popover"]').length === 0`.
  - `AC6-B2`: XSS payload `<img src=x onerror="window.__xss=1">` entered/rendered in popover leaves `window.__xss === undefined` and creates zero `<img>` child nodes.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- arrangeErgonomicsViews.test.ts && git diff --exit-code web/vite.config.ts
  ```

---

### AC-7 — Per-Bar Director Notes Overlay, Arrange Editor & XSS Safety (`US-5`, Domain: `editor-directions-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**
  - Bar overlay in Arrange and Rehearse:
    - `[data-testid="director-note-badge"]` inside `.jiwa-director-note-cluster`, anchored top-right of each measure (`contentEndX`, measure-number top, `translate(-100%, -100%)`, `--z-badge: 15`).
    - Per-page signature caching: repeated 60fps playhead ticks with identical score/notes preserve the exact badge DOM node reference (`badgeAfter === badgeBefore`).
  - Arrange editor DOM when open:
    - `[data-testid="director-note-editor"]`
    - `[data-testid="director-note-input"]`
    - `[data-testid="director-note-save-btn"]`
    - `[data-testid="director-note-delete-btn"]`
    - Save dispatches `UpsertDirectorNote`; Delete dispatches `RemoveDirectorNote`.
  - XSS & DOM hygiene:
    - Static check: zero occurrences of `innerHTML`, `outerHTML`, or `insertAdjacentHTML` in `directionEditorPopoverView.ts` and `directorNoteOverlayView.ts`.
    - Runtime test: render note text `<img src=x onerror="window.__xss=1">` → displayed verbatim as plain text, `window.__xss === undefined`, zero `<img>` elements created.
- **Boundary / Invariant Violation Cases:**
  - `AC7-B1`: Long badge text does not inject HTML or crash layout; tooltip/title/aria-label populated safely via property assignment.
  - `AC7-B2`: Score reload or note deletion removes stale badge immediately (signature cache invalidates on note change).
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- directorNoteOverlayView.test.ts directionEditorPopoverView.test.ts
  ```

---

### AC-8 — Strict Rehearse Airgap & Always-Visible Toggle (`US-5`, Domain: `editor-directions-ui-and-e2e`)

- **Deterministic Input & Expected Output Fixtures:**
  - In Rehearse posture (both via `\` toggle and read-only `#s=` URL):
    - `director-note-badge` elements render read-only when `directorNotesVisibleInRehearse === true` (default).
    - Forbidden DOM selectors MUST ALL have `.length === 0`:
      - `[data-testid="director-note-editor"]`
      - `[data-testid="director-note-input"]`
      - `[data-testid="director-note-save-btn"]`
      - `[data-testid="director-note-delete-btn"]`
      - `[data-testid="direction-editor-popover"]`
  - `[data-testid="director-notes-toggle-btn"]`:
    - Always visible in `RehearseDockView` (even on scores with `0` Director Notes).
    - Has class `.jiwa-mobile-tap`, computed bounding box `>= 44x44px` on `390x844` mobile.
    - DOM order: placed after tempo controls and **before** mobile stage toggle and 2D stage.
    - `aria-pressed="true"` when visible, `"false"` when hidden; label `"Notes"` or `"Notes (N)"`.
    - Toggling causes zero AST mutation and zero dirty-state change.
- **Boundary / Invariant Violation Cases:**
  - `AC8-B1`: Clicking a `director-note-badge` in Rehearse MUST NOT open `director-note-editor`.
  - `AC8-B2`: Opening a read-only `#s=` link loads zero `arrange-*` JS chunks.
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run test -- rehearseDock.test.ts && npx --prefix web playwright test web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts web/e2e/fast-boot-and-secular-demo.spec.ts
  ```

---

### AC-9 — Playwright E2E Check 9: Dynamics, Techniques, Text Popover & Undo/Redo (`US-6`)

- **Deterministic Flow (`web/e2e/expressive-directions-and-director-notes.spec.ts`):**
  1. Navigate to `/?audio=synth` (offline).
  2. Click `[data-testid="hero-open-score-btn"]` (`"Try Ode to Joy"`).
  3. Assert `>= 60` rendered SVG notes (`g.note`).
  4. Replace Bar 1 Beat 1 `mf` with `[data-tool-id="dyn-sfz"]` → assert `<g class="dynam">` count invariant (`16 -> 16`) and positive bounding boxes (do NOT match ASCII `"sfz"` text — Verovio 4.5.1 uses SMuFL glyphs).
  5. Replace with `[data-tool-id="dyn-mf"]` → assert count invariant (`16 -> 16`).
  6. Clear with `[data-tool-id="dyn-clear"]` → assert count drops (`16 -> 15`).
  7. Undo / Redo → assert `<g class="dynam">` count restores (`15 -> 16 -> 15`).
  8. Click `[data-tool-id="tech-pizz"]`, advance cursor, click `[data-tool-id="tech-arco"]` → assert `<g class="dir">` contains `"pizz."` and `"arco"` with positive bounding boxes.
  9. Click `[data-tool-id="add-direction"]`, type `"dolce"` (contains letters `d`, `e`, `c` and test with `"dolce cantabile"` containing `a`–`e` and `Space`) → assert note count unchanged (zero pitch insertions) and playback NOT triggered. Save with `Enter` → assert `<g class="dir">` contains `"dolce"` with positive bounding box.
  10. Export `.jiwa.json` and parse JSON AST to verify dynamics/directions spans are persisted cleanly.
- **SEiT Verification Oracle Command:**
  ```bash
  npx --prefix web playwright test web/e2e/expressive-directions-and-director-notes.spec.ts
  ```

---

### AC-10 — Playwright E2E Check 10: Bar 2 Director Note Persistence & Rehearse Toggle (`US-6`)

- **Deterministic Flow (same spec file):**
  1. Navigate to Bar 2 (`m_2`), click `[data-tool-id="add-director-note"]`.
  2. Type `"Breathe before bar 2 cadence"` (contains `a`–`e` and `Space`) → assert zero note mutations and zero playback toggle.
  3. Save → assert `[data-testid="director-note-badge"]` appears on Bar 2 with exact text.
  4. Click the Bar 2 badge → edit text in-place → save → assert updated text.
  5. Export `.jiwa.json`.
  6. Cold-reload page to Studio Home.
  7. Re-import via `[data-testid="empty-import-json-btn"]`.
  8. Assert Bar 2 `[data-testid="director-note-badge"]` restored with exact edited text.
  9. Press `\` to switch to Rehearse posture.
  10. Assert Bar 2 badge visible read-only AND count of all Arrange edit DOM nodes (`director-note-editor`, `director-note-input`, `director-note-save-btn`, `director-note-delete-btn`, `direction-editor-popover`) === `0`.
  11. Click `[data-testid="director-notes-toggle-btn"]` → assert badges hidden (`aria-pressed="false"`). Click again → assert badges visible (`aria-pressed="true"`).
  12. Assert `consoleErrors === 0`, `pageErrors === 0`, `externalRequests === 0`, `httpStatusGte400 === 0`.
- **SEiT Verification Oracle Command:**
  ```bash
  npx --prefix web playwright test web/e2e/expressive-directions-and-director-notes.spec.ts
  ```

---

### AC-11 — Unit, Typecheck, Build, Bundle & Responsive Budgets (`US-6`)

- **Deterministic Thresholds:**
  - `npm --prefix web run typecheck` → exit code `0`
  - `npm --prefix web run test` → exit code `0`
  - `npm --prefix web run build` → exit code `0`
  - `web/dist/assets/index-*.js` → raw `<= 160 KB` (`163840` bytes), gzip `<= 60 KB` (`61440` bytes), chunk count `>= 4`
  - Desktop (`1440x900`) & mobile (`390x844`): `document.documentElement.scrollWidth <= window.innerWidth + 1`
  - Regressions: `fast-boot-and-secular-demo.spec.ts` and `ac29-rehearsal-dock-mobile-stage-share.spec.ts` pass
- **SEiT Verification Oracle Command:**
  ```bash
  npm --prefix web run typecheck && npm --prefix web run test && npm --prefix web run build && npx --prefix web playwright test web/e2e/fast-boot-and-secular-demo.spec.ts web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts
  ```

---

### AC-12 — Goal Oracle `10/11` & Charter Path Guardrails (`US-6`)

- **Deterministic Thresholds:**
  - `./scripts/goal-expressive-directions-oracle.sh` outputs `10/11` checks PASS (`BIZWF_ORACLE_METRIC=90.91`), specifically turning `check:e2e-dynamics-sfz-pizz-and-text-editing` and `check:e2e-director-notes-arrange-and-rehearse` green with checks 1–8 staying green.
  - Modified files strictly match Allowed Paths (`web/src/**`, `web/e2e/**`, `docs/epics/**`).
  - Zero edits to: `web/vite.config.ts`, `web/src/editor/domain/ports.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/engraver/**`, `web/src/playback/**`, `docs/ontology.cue`, `testdata/corpus/**`, `scripts/goal-*.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`.
- **SEiT Verification Oracle Command:**
  ```bash
  ./scripts/goal-expressive-directions-oracle.sh
  ```

---

## 4. Behavioral Mutant-Killing Summary

| Mutant ID | Injected Fault | Killed By |
| :---: | :--- | :--- |
| `M1` | Emit `AddSpan` instead of `SetDynamic` | `AC1-01`, `AC1-02`, `AC1-B2` |
| `M2` | Filter `createdEventId` only against `p_*` | `AC2-03`, `AC2-B2` (`dyn_1`, `dir_7`, `dn_2`) |
| `M3` | Omit `InlineTokenEditor` from `FocusScopeElement` routing | `AC3` focus target & `A`–`G`/`Space` isolation tests |
| `M4` | Forget to clear inline editor on `CancelFocusScope` / `Undo` / posture switch | `AC3` 12-trigger teardown matrix |
| `M5` | Use UTF-16 `.length` or byte length instead of UTF-8 rune count | `AC4-04` (`120 × U+1D11E` = 240 UTF-16 / 480 bytes) |
| `M6` | Duplicate insert instead of edit-in-place when `spanId`/`noteId` exists | `AC4-07`, `AC4-08` |
| `M7` | Omit `preserveFocus: true` on `add-direction` or `add-director-note` | `AC5` palette focus tests |
| `M8` | Hide closed/Rehearse popover with `hidden = true` instead of unmounting host | `AC6-B1`, `AC8` Rehearse zero-DOM check |
| `M9` | Use `innerHTML` / `outerHTML` / `insertAdjacentHTML` for user text | `AC6-B2`, `AC7` XSS static + runtime `<img onerror>` tests |
| `M10` | Hide `director-notes-toggle-btn` when score has 0 Director Notes | `AC8` & `ac29-rehearsal-dock-mobile-stage-share.spec.ts` |
| `M11` | Gate `ToggleDirectorNotesInRehearse` inside `handleArrangeAction` | `AC3-B2`, `AC8` |
| `M12` | Assert Verovio `<g class="dynam">` using plain ASCII `"sfz"` text | `AC9` (asserts SVG bbox + count delta + `.jiwa.json` AST) |
| `M13` | Break per-page signature cache so playhead ticks rebuild badge DOM | `AC7` node-identity assertion |
| `M14` | Import `directionEditorPopoverView.ts` eagerly into main/Rehearse chunk | `AC6`, `AC8-B2`, `fast-boot-and-secular-demo.spec.ts` |

---

## 5. Full SEiT Verification Runbook (Copy-Pasteable)

```bash
# 1. Domain purity, ports lock, and unit tests
npm --prefix web run typecheck
npm --prefix web run test
git diff --exit-code web/src/editor/domain/ports.ts web/vite.config.ts

# 2. Production build & offline Playwright E2E suite
npm --prefix web run build
npx --prefix web playwright test \
  web/e2e/expressive-directions-and-director-notes.spec.ts \
  web/e2e/fast-boot-and-secular-demo.spec.ts \
  web/e2e/ac29-rehearsal-dock-mobile-stage-share.spec.ts

# 3. Goal oracle check (target: 10/11, BIZWF_ORACLE_METRIC=90.91)
./scripts/goal-expressive-directions-oracle.sh
```
