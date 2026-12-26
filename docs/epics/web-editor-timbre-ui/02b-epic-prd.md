# 02b. Epic PRD — `web-editor-timbre-ui`

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Upstream Gate:** `01-destination-document.md` (`approved_by: goal-charter:customizable-playback-timbre`, human-approved goal charter)  
> **Classification:** `dev_needed: true` | `fe_needed: false` *(sidecar workflow flag; complete Timbre drawer DOM, accessibility, keyboard, and CSS specification is frozen directly below so no separate Stage 3b wireframe artifact is needed)* | `state_diagram_needed: false` *(modeless boolean drawer overlay on existing postures and transport; zero new multi-state business lifecycle)*  
> **Planned Bounded Domains:** `editor-timbre-domain` and `editor-timbre-ui-e2e`  
> **Research Council Roster:** Product Manager, Software Architect, Editor Domain Architect, Frontend UI & A11y Engineer, Playwright E2E Verification Lead

---

## In Three Sentences

Musicians can now synthesize fourteen rich instrument sounds inside the audio engine, yet the score editor offers no controls to pick presets, shape tone, or save personal sounds. This final epic adds a pure timbre domain policy, a floating timbre drawer with sliders and custom preset storage, live mid-playback audio updates, and automated browser checks. Controls stay lightweight inside the existing header bar with zero extra network calls, while core Go packages and playback synthesis remain untouched.

## At-a-Glance Snapshot

| Dimension | Decision |
| :--- | :--- |
| **Goal & Epic** | Vertical Epic 4 of 4 (`8/12` to `12/12` checks, `100.00%` pass bar) |
| **Workflow Flags** | `dev_needed: true`, `fe_needed: false` (UI spec inline), `state_diagram_needed: false` |
| **Header Budget** | Mount trigger in `palette` group (`<= 6` groups, `<= 40px`, protects `ac11`/`ac14`) |
| **Domain Purity** | Extract `timbrePolicy.ts`, keep `editorSession.ts <= 500` LOC, keep `ports.ts` at 15 interfaces |
| **Preset Storage** | Dual AST + `localStorage` via `TimbreStoragePort`, atomic `BatchCommand` rehydration |
| **Out of Scope** | `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, protected paths |

---

## 1. Problem Framing, Worked Flow & Product Vision

### Problem Statement

In goal `customizable-playback-timbre`, `jiwa` currently passes **8 of 12** checks (`66.67%`). Epics 1 through 3 delivered the Go schema, playback plan compiler, MusicXML codec, TypeScript contracts, and offline browser synthesizer, leaving four editor-layer gaps:

1. **No editor timbre state or commands:** The session aggregate lacks actions, validation, and effects to open the drawer, dispatch the three timbre commands, or forward resolved timbres to chord audition.
2. **No persistent user library:** Custom presets saved on one score do not persist in browser storage or rehydrate cleanly when reloading a demo score.
3. **No timbre interface or header trigger:** The chrome header has no trigger button, no drawer exposes the fourteen built-in presets and six shaping sliders, and keyboard focus traps block transport and undo on sliders.
4. **Four failing oracle checks:** Editor timbre unit tests (Check 8), static editor hooks (Check 10), playback-and-undo browser checks (Check 11), and reload-persistence browser checks (Check 12) remain red.

### Concrete Worked Example (Rehearsal Sound Customization & Reload)

1. **Load and open the drawer:** Choir director "Budi" loads the `Abide With Me (Demo)` score (`8` bars, `4` SATB parts) and clicks the **Timbre** button in the top bar; Soprano starts on its default `Choir Aah` preset (`choir-aah`).
2. **Switch presets and shape tone:** Budi selects `Flute` (`flute`), moves **Brightness** to `85%`, and moves **Vibrato Depth** to `15 ct`; each adjustment commits one deduplicated undo step with zero layout reflow.
3. **Audition live and undo cleanly:** Budi presses `Space` to play, hears the shaped flute immediately, pauses with `Space`, and presses `Control+z` three times to revert cleanly back to `Choir Aah`.
4. **Save a personal preset:** Budi types `"Warm Rehearsal"` into the custom preset field and clicks **Save Preset**, persisting the preset into both the active score and browser storage.
5. **Reload and reuse across scores:** Budi reloads the browser and reopens the Demo; `"Warm Rehearsal"` remains selectable in the preset dropdown and rehydrates into the new score atomically on selection.

### Target Personas

| Persona | Environment | Core Job-to-Be-Done | Epic 4 Value Delivered |
| :--- | :--- | :--- | :--- |
| **Choir Director ("Budi")** | Desktop or mobile browser | Switch voices, tame harshness, and keep favorite rehearsal presets across sessions | Modeless Timbre drawer, 14 presets, 6 sliders, live hot-swap, persistent custom library |
| **Score Arranger ("Sari")** | Keyboard-first Arrange mode | Shape part sounds mid-arrangement without breaking shortcuts or undo history | Clean undo stack, slider transport/undo shortcuts, timbre-accurate chord audition |

### North-Star Measurable Exit Criteria

1. **Pure Domain Policy & Unit Suite (`editor-timbre-domain`):** `timbrePolicy.ts`, `TimbreStorageAdapter`, and `web/src/editor/timbre.test.ts` pass `npm --prefix web run typecheck && npm --prefix web run test`, with `domainPurity.test.ts` (`<= 500` LOC) and `valueObjects.test.ts` (`15` interfaces in `ports.ts`) green.
2. **Chrome-Safe UI & Playwright E2E (`editor-timbre-ui-e2e`):** `TimbrePanelView`, `ChromeHeaderView` trigger, `DomFocusAdapter` isolation, and `web/e2e/ac27-customizable-playback-timbre.spec.ts` pass alongside `ac06`, `ac11`, `ac14`, `ac15`, `ac17`, and `ac26` with zero runtime errors.
3. **Complete Goal Certification (`12/12` Oracle):** Running `./scripts/goal-timbre-oracle.sh` exits `0` with `12/12` checks passing (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`) and zero edits to forbidden or protected paths.

---

## 2. Research Council Decisions (Resolving All 9 Technical Traps)

Every decision below was empirically audited against `web/src/editor/**`, `pkg/core/score/**`, `web/e2e/**`, and `scripts/goal-timbre-oracle.sh`. Three additional traps surfaced beyond `01-destination-document.md` (Playwright strict-mode selectors on `transport`, the `15`-interface static count on `ports.ts`, and mobile `390x844` header clipping) and are frozen here.

### Decision 1: Pure `timbrePolicy.ts` Delegation & `editorSession.ts` LOC Ceiling

- **Hard constraint:** `domainPurity.test.ts` fails if any file under `web/src/editor/domain/*.ts` exceeds `500` lines or references browser globals. `editorSession.ts` currently stands at `486` lines.
- **Pure delegation design:** Place all 14 built-in preset defaults, integer bounds validation, custom ID slugging, deduplication, and command builders in `web/src/editor/domain/timbrePolicy.ts`. Keep `timbrePolicy.ts` importing only from `../../contracts` (zero cross-imports from `../../playback/`), and assert 1:1 parity against `BUILTIN_TIMBRE_PRESETS` inside `web/src/editor/timbre.test.ts`.
- **Minimal `editorSession.ts` footprint (`<= 495` LOC):**
  - Add four read-only fields to `EditorSnapshot`: `timbrePanelOpen`, `timbreTargetPartId`, `storedCustomTimbres`, and `hydratedCustomTimbreIds`.
  - Route all nine timbre actions in `applyAction` before `handleArrangeAction` via a single `TimbrePolicy.applyAction(action, next)` call.
  - Add `"timbre"` to the command and dispatch `origin` unions; skip `ChordVoicePolicy` cursor reconciliation and `CoalescedRenderScore` when `origin === "timbre"` so timbre tweaks cause zero redundant Verovio SVG re-renders.

### Decision 2: `TimbreStoragePort` Without Breaking `ports.ts` 15-Interface Check

- **Empirical trap:** `valueObjects.test.ts` runs a regex over `web/src/editor/domain/ports.ts` asserting strictly `15` exported interfaces and at most `4` methods each. Adding an `export interface TimbreStoragePort` would fail unit tests immediately.
- **Clean contract:** Declare `TimbreStoragePort` as an exported type alias inside `web/src/editor/domain/ports.ts` (matching existing `PickedBinaryFile`) with two methods: `loadCustomTimbres()` and `saveCustomTimbres(presets)`.
- **Adapter isolation:** Implement `TimbreStorageAdapter` in `web/src/editor/adapters/timbreStorageAdapter.ts` using a versioned `localStorage` key (`jiwa.customTimbres.v1`), wrapping reads and writes in `try/catch` and sanitizing parsed payloads via `TimbrePolicy` so corrupt JSON or quota errors degrade safely to an empty array. Make `timbreStorage` optional on `EditorShellDeps` so existing `editorShell.test.ts` callers stay untouched.

### Decision 3: Chrome Detox Trigger Placement (`palette` Group) & Mobile `390x844` Safety

- **Empirical trap #1 (Playwright strict mode):** Both `ac11-playback-sync.spec.ts` and `ac14-hot-edit-playing.spec.ts` query `[data-control-group="transport"] button` without `.first()`. Placing the timbre button inside `transport` would immediately break both tests in Playwright strict mode.
- **Empirical trap #2 (Mobile clipping):** At `390x844` (`ac17`), `.jiwa-header` has no narrow-screen compaction; adding a button before `Share #s=` risks pushing `Share #s=` off-screen.
- **Binding placement:** Mount `[data-testid="timbre-trigger"]` inside the existing `palette` header group right beside `Cmd+K` (keeping `.jiwa-header-control` at strictly `6` groups, `transport` at strictly `1` button, and `Share #s=` to the left of `Timbre`).
- **Visibility & narrow-screen CSS:**
  - Hide `timbre-trigger` only when `snap.score === null`; show it in **both** `Arrange` and `Rehearse` postures once any score loads (ensuring Check 11 stays in `Arrange` where `Control+z` is active).
  - Add `@media (max-width: 767px)` header compaction in `editor.css` (compact padding, `11px` font, hidden `.jiwa-bar-readout`, horizontal overflow scroll) while preserving `.jiwa-header` height `<= 40px` and `.jiwa-rehearse-dock .jiwa-mobile-tap >= 44x44px`.

### Decision 4: Posture & Live Mid-Playback Hot-Swap Rules

- **Preserve existing specs:** Leave `CanMutateInPostureSpec` and `CanHotEditWhilePlayingSpec` in `specifications.ts` unmodified so `valueObjects.test.ts` stays green.
- **Timbre mutation gate (`CanMutateTimbreSpec`):** Allow timbre edits whenever `score !== null && !readOnlyHashLock` across **both** `Arrange` and `Rehearse` postures. On read-only `#s=` links, keep the panel openable for inspection while disabling mutating controls and announcing the read-only hint politely.
- **Continuous playback & hot-swap:** Never call `stopIfPaused` on timbre actions because timbre never alters measure timing. In `handleDispatchSucceeded`, emit `CompileAndHotSwapPlan` whenever `hotEditSpec` passes **or** `action.origin === "timbre" && next.transport === "Playing"`, updating the live Web Audio graph in both postures. Keep `KeyIntentPolicy.resolveRehearse` unchanged (no `Ctrl+Z` in Rehearse) to protect notation history.

### Decision 5: Modeless `TimbrePanelView` DOM, Controls & Accessibility

- **Modeless region (`focusScope === "Canvas"`):** Render `<aside id="jiwa-timbre-panel" data-testid="timbre-panel" role="region" aria-label="Playback Timbre" tabindex="-1">` as a fixed right-side drawer (`300px` desktop width, `z-index: 32`, `108px` bottom clearance above the Rehearse dock, full-width on `<= 767px`). Keeping `focusScope === "Canvas"` preserves the 4-scope model and lets `Space` and `Control+z` operate while the drawer stays visible.
- **Default active part & focus restoration:** Default the target part to `timbreTargetPartId` if present in `score.parts`, else the active cursor part, falling back to `score.parts[0]` (Soprano on Demo). Pressing `Escape` inside the panel, clicking `timbre-close-btn`, or toggling `timbre-trigger` off closes the drawer and emits `FocusCanvas`.
- **Command Palette discoverability:** Append `"Toggle Timbre Panel"` and `"Reset Active Part Timbre"` to `CommandPaletteView`.

#### Stable `data-testid` Contract & Control Specification

| `data-testid` | Element & Range | Dispatch / Behavior |
| :--- | :--- | :--- |
| `timbre-trigger` | `<button>` in `palette` group | Toggles drawer, syncs `aria-expanded` and `aria-pressed` |
| `timbre-panel` | `<aside role="region">` | Visible iff `timbrePanelOpen && score !== null` |
| `timbre-part-select` | `<select>` per score part | Dispatches `SelectTimbrePart` for chosen `partId` |
| `timbre-preset-select` | `<select>` Built-In (14) + Custom | Dispatches `SetPartTimbrePreset`, shows role default when unset |
| `timbre-slider-brightness` | `<input type="range" 0..100>` | Dispatches `UpdatePartTimbreShape` (`brightnessPct`, `%` readout) |
| `timbre-slider-attack` | `<input type="range" 1..500>` | Dispatches `UpdatePartTimbreShape` (`attackMs`, `ms` readout) |
| `timbre-slider-release` | `<input type="range" 10..2000>` | Dispatches `UpdatePartTimbreShape` (`releaseMs`, `ms` readout) |
| `timbre-slider-vibrato-depth` | `<input type="range" 0..50>` | Dispatches `UpdatePartTimbreShape` (`vibratoDepthCents`, `ct` readout) |
| `timbre-slider-warmth` | `<input type="range" 0..100>` | Dispatches `UpdatePartTimbreShape` (`warmthPct`, `%` readout) |
| `timbre-slider-vowel-morph` | `<input type="range" 0..100>` | Always enabled, `UpdatePartTimbreShape` (`vowelMorphPct`, vowel hint) |
| `timbre-reset-btn` | `<button>` | Dispatches `ResetPartTimbre` (`SetPartTimbre` with `timbre: null`) |
| `timbre-save-custom-name` | `<input type="text" maxlength="80">` | Name entry (`Enter` triggers save; isolated text input) |

Additional companion controls inside `TimbrePanelView`:
- **`timbre-save-custom-btn`:** Validates trimmed name (`1..80` runes) and slug (`^[a-z0-9][a-z0-9-]{0,39}$`), dispatches `SaveCustomTimbre`, and displays inline validation text in `timbre-validation-feedback` on invalid input.
- **`timbre-delete-custom-btn`:** Enabled when the active part uses a `custom:<id>` preset (and not read-only); dispatches `DeleteCustomTimbre`.
- **`timbre-close-btn`:** Closes the drawer and returns focus to `.jiwa-sheet`.

### Decision 6: Keyboard Focus & Native-Control Isolation

- **Narrowed `DomFocusAdapter.isEditingTextInput`:** Return `true` for `contentEditable`, `TEXTAREA`, and text-entry `<input>` types (`text`, `search`, `email`, `url`, `tel`, `password`, `number`, or omitted type), preserving 100% AC-6 isolation inside `timbre-save-custom-name`, Mini-DSL strip, inline tokens, and Command Palette. Return `false` for `<input type="range">`, `<select>`, and `<button>`.
- **Native-control guard in `EditorShell.handleKeyDown`:** When focus rests on `<input type="range">` or `<select>` inside Canvas scope, forward **only** unmodified `Space` (play/pause) and `Cmd/Ctrl + Z / Y / K` to `KeyIntentPolicy`. Return early for arrow keys, `Home`, `End`, `PageUp`, `PageDown`, `Enter`, and printable characters so native slider stepping and dropdown selection are never hijacked by canvas navigation or note entry. Similarly, let unmodified `Enter` on focused `<button>` elements activate natively.

### Decision 7: Dual AST + `localStorage` Persistence, Atomic Rehydration & Deletion

- **Clean load without dirtying:** On mount, `EditorShell` loads and sanitizes stored presets via `TimbreStoragePort` and dispatches `HydrateStoredCustomTimbres`, populating `storedCustomTimbres` and `hydratedCustomTimbreIds`. Loading a demo or new preset merges `score.customTimbres` with `storedCustomTimbres` in the dropdown **without** mutating the AST (keeping `isDirty: false`).
- **Valid custom preset creation:** Saving a custom preset slugs `"Warm Rehearsal"` to `"warm-rehearsal"`, unwraps `basePresetId` to the underlying built-in preset (even when saving from default `part.timbre === undefined`, e.g., `"choir-aah"`, or from another `custom:*` preset), merges effective shape overrides, and dispatches `SaveCustomTimbre`.
- **Atomic rehydration on selection:** Verified in `pkg/core/score/apply_structure.go` and `command_timbre_test.go`, Go Core executes `BatchCommand` in one atomic undo step. Selecting a `localStorage`-only `custom:<id>` preset not yet in `score.customTimbres` dispatches `BatchCommand([SaveCustomTimbre, SetPartTimbre])` so Go `Validate()` never rejects a dangling custom reference.
- **Consistent deletion & history sync:**
  - Deleting a preset present in `score.customTimbres` dispatches `DeleteCustomTimbre` (Go Core detaches referencing parts to their base preset and shape cleanly) and removes it from `storedCustomTimbres` + `localStorage`.
  - Deleting a `localStorage`-only preset removes it directly from `storedCustomTimbres` and emits `PersistCustomTimbres` without triggering a Go `ErrInvalidTarget` error.
  - On `load` or `preset` dispatches, preserve `storedCustomTimbres` untouched; on `edit` (Undo/Redo), re-sync added or removed custom presets while protecting pre-existing `hydratedCustomTimbreIds` when undoing a rehydrate-assign.

### Decision 8: Two-Layer Deduplication for Check 11's 4-Press Undo Budget

- **Oracle budget:** Check 11 selects `"flute"`, sets brightness to `85` (firing `input` + `change`), sets vibrato depth to `15` (firing `input` + `change`), plays and pauses via `Space`, and presses `Control+z` at most `4` times expecting the preset to revert to `"choir-aah"`.
- **Synchronous two-layer deduplication:**
  - `TimbrePolicy` clamps/rounds each slider patch to exact Go Core integer bounds, prunes fields matching the base effective default (while preserving explicit `0` overrides where the base is non-zero), and collapses `{}` to `undefined`.
  - If the normalized candidate deep-equals the part's current `PartTimbre`, `TimbrePolicy` returns zero effects (no dispatch, no undo entry). Go Core's `applySetPartTimbre` (`changed = false`) reinforces this guarantee.
  - Never use async debounce timers on slider events (which could race against `Space` or `Control+z`). Check 11 produces exactly `3` undo entries, reverting cleanly on press `3` of `4`.

### Decision 9: Timbre-Aware Chord Audition

- **Port alignment:** `PlaybackPort.auditionChord` in `web/src/contracts/playback.ts` already accepts a trailing optional `timbre?: PartTimbrePlan`. Extend `PlaybackAuditionPort.auditionChord` in `web/src/editor/domain/ports.ts` (still `1` method) and the `AuditionChord` effect in `effects.ts` identically.
- **Session & shell wiring:** Populate `timbre: TimbrePolicy.resolvePartTimbrePlan(score, partId)` on all chord-audition effects in `EditorSession`, forward `eff.timbre` in `EditorShell`, and record `lastAuditionTimbre` in `FakePlayback` (`fakes.ts`) for unit verification.

---

## 3. Prioritized User Stories (`US-1` – `US-6`)

| ID | Priority | Owning Domain | Summary |
| :--- | :---: | :--- | :--- |
| **US-1** | **P0** | `editor-timbre-domain` | Provide pure 14-preset metadata, validation, slugging, and deduplicated command builders |
| **US-2** | **P0** | `editor-timbre-domain` | Wire timbre actions, dual-posture hot-swap, and timbre-aware audition into `EditorSession` |
| **US-3** | **P0** | `editor-timbre-domain` | Persist and rehydrate custom presets across reloads via `TimbreStoragePort` and `BatchCommand` |
| **US-4** | **P0** | `editor-timbre-ui-e2e` | Render modeless `TimbrePanelView`, Chrome Detox header trigger, and Command Palette entries |
| **US-5** | **P0** | `editor-timbre-ui-e2e` | Isolate text inputs from global shortcuts while letting sliders/selects use `Space` and `Ctrl+Z` |
| **US-6** | **P0** | `editor-timbre-ui-e2e` | Verify controls, playback, undo, persistence, and Chrome Detox via Vitest and Playwright E2E |

---

## 4. Numbered Falsifiable Acceptance Criteria (`AC-1` – `AC-10`)

Every criterion below is strictly pass/fail and defines the black-box verification contract for `qa-agent` (`03c-test-fixtures.md`) and `seit-agent` (`07-working-tool.md`).

- **AC-1 (US-1 — Pure `TimbrePolicy` Parity, Bounds & Deduplication):** `web/src/editor/domain/timbrePolicy.ts` encodes all 14 built-in presets matching `BUILTIN_TIMBRE_PRESETS`, validates integer bounds for all 7 shaping fields, slugifies names to `^[a-z0-9][a-z0-9-]{0,39}$` (`"Warm Rehearsal"` -> `"warm-rehearsal"`), unwraps `basePresetId` to a built-in preset when saving from default or custom timbres, and suppresses duplicate `SetPartTimbre` dispatches when normalized timbres are equal.
- **AC-2 (US-2 — Domain Purity, 500-LOC Ratchet & 15-Interface `ports.ts`):** `web/src/editor/domain/editorSession.ts` stays `<= 500` LOC with zero browser/DOM globals, `web/src/editor/domain/__tests__/domainPurity.test.ts` passes, and `web/src/editor/domain/__tests__/valueObjects.test.ts` passes unmodified with `15` `export interface` blocks in `ports.ts` (using `export type TimbreStoragePort`).
- **AC-3 (US-2 — Dual-Posture Live Hot-Swap & Audition Forwarding):** Timbre mutations succeed in both `Arrange` and `Rehearse` postures (blocked politely only when `readOnlyHashLock === true`), emit `CompileAndHotSwapPlan` without stopping transport when `transport === "Playing"`, skip redundant `CoalescedRenderScore` for `origin === "timbre"`, and forward resolved `PartTimbrePlan` through `PlaybackAuditionPort.auditionChord`.
- **AC-4 (US-3 — Dual AST + `localStorage` Persistence & Atomic Rehydration):** `TimbreStorageAdapter` persists custom presets to `localStorage` with corrupt-JSON resilience, hydrates stored presets on mount without setting `isDirty`, selects `localStorage`-only presets via atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])`, and removes deleted presets cleanly from both AST (`DeleteCustomTimbre`) and `localStorage`.
- **AC-5 (US-4 — Chrome Detox Header Trigger & Mobile `390x844` Safety):** `[data-testid="timbre-trigger"]` is mounted inside `[data-control-group="palette"]`, hidden when `score === null`, visible in both `Arrange` and `Rehearse` once loaded, leaving `[data-control-group="transport"] button` at count `1`, `.jiwa-header-control` at `<= 6`, `.jiwa-header` height `<= 40px`, and mobile `390x844` `Share #s=` and `.jiwa-mobile-tap >= 44x44px` intact.
- **AC-6 (US-4 — Complete `TimbrePanelView` DOM, Controls & Command Palette):** `TimbrePanelView` (`[data-testid="timbre-panel"]`) exposes `timbre-part-select`, `timbre-preset-select` (all 14 built-in + custom options), all 6 sliders (`brightness`, `attack`, `release`, `vibrato-depth`, `warmth`, `vowel-morph`) with live `<output>` readouts, `timbre-reset-btn`, `timbre-save-custom-name`, `timbre-save-custom-btn`, `timbre-delete-custom-btn`, inline validation feedback, read-only `#s=` disabling, and Command Palette toggle/reset entries.
- **AC-7 (US-5 — Keyboard Focus & Native-Control Isolation):** Typing `Space`, `Control+z`, or pitch keys inside `timbre-save-custom-name` or Mini-DSL strip triggers zero transport or score mutations; focusing a timbre slider or `<select>` preserves native arrow/Home/End/Enter behavior while allowing unmodified `Space` (play/pause) and `Cmd/Ctrl+Z/Y/K` to work immediately; pressing `Escape` inside `timbre-panel` closes the drawer and restores canvas focus.
- **AC-8 (US-6 — Dedicated Editor Unit Suite & Typecheck Gate):** `web/src/editor/timbre.test.ts` covers `TimbrePolicy` catalog parity, bounds, slugging, deduplication, `EditorSession` timbre transitions/undo/hot-swap/audition, `TimbreStorageAdapter` corrupt-JSON & persistence flows, `TimbrePanelView`, and `DomFocusAdapter` isolation. `npm --prefix web run typecheck && npm --prefix web run test` pass with zero errors.
- **AC-9 (US-6 — Playwright E2E Suite & Zero-Regression Guard):** `web/e2e/ac27-customizable-playback-timbre.spec.ts` passes (Check 11 flow, Check 12 reload + post-reload select + delete persistence, Arrange & Rehearse live hot-swap, reset button, text-vs-slider focus isolation, and desktop/mobile layout) alongside `ac06`, `ac11`, `ac14`, `ac15`, `ac17`, and `ac26` with zero console, page, or HTTP `>= 400` errors.
- **AC-10 (Goal Oracle & Protected-Path Proof Gate):** `./scripts/goal-timbre-oracle.sh` exits `0` with `12/12` checks passing (`BIZWF_ORACLE_METRIC=100.00`, `threshold_ok=True`), with zero diffs in `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.

---

## 5. System Boundaries, NFRs & 12-Factor Constraints

### Option B Domain Ownership & Planned Fan-Out

| Domain Slice | Owned Paths | Key Deliverables |
| :--- | :--- | :--- |
| **`editor-timbre-domain`** | `web/src/editor/domain/{timbrePolicy,actions,effects,ports,editorSession}.ts`, `web/src/editor/adapters/timbreStorageAdapter.ts`, `web/src/editor/__tests__/fakes.ts`, `web/src/editor/timbre.test.ts` | Pure 14-preset policy, bounds/slugging/dedup, `TimbreStoragePort` + `localStorage` adapter, `EditorSession` hot-swap & audition wiring, fakes, unit suite |
| **`editor-timbre-ui-e2e`** | `web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts` | Modeless Timbre drawer with all required `data-testid` hooks, `palette`-group trigger, mobile CSS, native-control key guard, shell wiring, Playwright E2E |

### Non-Functional Requirements (NFRs)

| Category | Metric | Target | Hard Ceiling |
| :--- | :--- | :--- | :--- |
| **Oracle Gate** | `scripts/goal-timbre-oracle.sh` | `12/12` checks (`100.00%`) | Zero regression on all 8 prior checks |
| **Domain Purity** | `domainPurity.test.ts` | `0` DOM/browser refs | Every `editor/domain/*.ts` `<= 500` LOC |
| **Chrome Detox** | `.jiwa-header` geometry & count | `36px` tall, `6` groups | `<= 40px` height, `<= 6` control groups |
| **Hot-Swap Speed** | `lastHotEditCompileMs` & rAF WASM | `< 10 ms`, `0` rAF calls | `< 20 ms`, `0` Verovio renders on timbre edit |
| **Offline Purity** | Runtime network fetches | `0` external requests | Zero CDN, font, or SoundFont downloads |

### Build-vs-Buy & 12-Factor App Constraints

- **Build vs. Buy:** Implement `TimbrePanelView` with lightweight vanilla TypeScript DOM elements and existing `tokens.css` variables matching every peer view in `web/src/editor/adapters/` rather than introducing an external UI component framework. This keeps bundle size minimal, avoids framework hydration friction in Playwright tests, and guarantees synchronous `<select>` and slider state reflection on undo/redo.
- **Stateless & Reproducible (12-Factor):** Pure timbre validation, normalization, deduplication, and command generation live strictly in stateless functions inside `timbrePolicy.ts`, while browser persistence is isolated behind `TimbreStoragePort`. Unbundled runtime assets (`jiwa-core.wasm` and `wasm_exec.js`) retain existing `?v=<sha256>` cache-busting untouched.

### Explicit Out-of-Scope Guardrails

- Any edits to `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, or `web/src/playback/**` (already frozen and certified in Epics 1–3).
- Any edits to frozen or protected paths: `scripts/goal-timbre-oracle.sh`, `scripts/goal-verify.sh`, `testdata/corpus/**`, `docs/ontology.cue`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
- Custom SoundFont/SF2 uploads, remote preset sync, or multi-stage modal wizards.
