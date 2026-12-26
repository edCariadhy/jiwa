# 05a. TRD II — Domain & Essential Complexity Design (`editor-timbre-ui-e2e`)

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Domain:** `editor-timbre-ui-e2e` (Wave 2 — executes after Wave 1 `editor-timbre-domain` merges onto `main`)  
> **Upstream Gates Verified:** `01-destination-document.md`, `02b-epic-prd.md`, `04a-trd-i-c4.md` (`approved_by: goal-charter:customizable-playback-timbre`; `04b-arch-amendment.md` not required), `03c-test-fixtures.md` (`approved_by: qa-agent`)  
> **Classification:** `state_diagram_needed: false` *(inherits `04a -> 02b -> 01 -> false`: modeless boolean drawer overlay inside existing `Canvas` scope and `Arrange <-> Rehearse` postures; zero new multi-state lifecycles)*  
> **Ontology Law:** `docs/ontology.cue` (frozen, read-only — `web_editor` imports `web_contracts` only)  
> **Owner:** `tech-lead-domain` (`editor-timbre-ui-e2e`)  
> **Downstream Consumers:** `swe-agent` (`editor-timbre-ui-e2e`), `seit-agent`  
> **Linked Acceptance Criteria & Fixtures:** `AC-5`, `AC-6`, `AC-7`, `AC-8`, `AC-9`, `AC-10` (`FIX-AC5-01..03`, `FIX-AC6-01..03`, `FIX-AC7-01..03`, `FIX-AC8-01..02`, `FIX-AC9-01..03`, `FIX-AC10-01..02`)

---

## In Three Sentences

Wave 1 builds the pure timbre policy and browser storage layer, yet musicians still have no header button, shaping drawer, or safe keyboard routing to control playback sound. Wave 2 delivers a modeless timbre drawer, a Chrome-safe header trigger inside the palette group, narrowed text-versus-slider focus isolation, shell wiring, and full Playwright verification. All controls delegate mutations through Wave 1 session actions with zero edits to the domain core, Go core, or playback engine.

## At-a-Glance Snapshot

| Dimension | Design Choice |
| :--- | :--- |
| **Exclusive Write Scope** | `web/src/editor/adapters/{timbrePanelView,chromeHeaderView,commandPaletteView,domFocusAdapter,editorShell}.ts`, `web/src/styles/editor.css`, `web/src/main.ts`, UI/focus tests in `web/src/editor/timbre.test.ts`, `web/e2e/ac27-customizable-playback-timbre.spec.ts` |
| **Must Never Touch** | `web/src/editor/domain/**`, `timbreStorageAdapter.ts`, `pkg/core/**`, `cmd/**`, `web/src/contracts/**`, `web/src/playback/**`, `docs/ontology.cue`, `scripts/goal-*.sh`, protected paths |
| **Header & Mobile Budget** | Trigger inside `palette` group (`<= 6` groups, `transport` stays `1` button, `<= 40px` tall, `390x844` safe) |
| **Focus & Key Isolation** | Text inputs stay 100% isolated; sliders and selects keep native arrows while forwarding `Space` and `Cmd/Ctrl+Z/Y/K` |
| **View Architecture** | Persistent DOM controls updated in place via pure `TimbrePanelViewModel` (zero focus loss while dragging) |
| **Certification Bar** | Vitest + typecheck + `ac27` + `ac06/11/14/15/17/26` + `12/12` (`100.00%`) frozen timbre oracle |

---

## 1. First-Principles Domain Invariants

Before naming CSS rules or DOM elements, Wave 2 is governed by two pure interaction laws over the Wave 1 snapshot and keyboard stream:

```text
ProjectView:   EditorSnapshot x TimbrePolicy  -> TimbrePanelViewModel
FilterKeyDown: (TargetKind, KeyEvent, Scope)  -> ForwardToKeyIntent | NativeControlPassthrough | CloseDrawer
```

### 1.1 Irreducible Domain Invariants (`TU-1` – `TU-8`)

1. **`TU-1` — Zero Direct AST Mutation & Zero Domain Duplication (`AGENTS.md` §1.2):**
   - Wave 2 views and adapters never mutate `ScoreDTO` or duplicate Wave 1's 14-preset defaults, clamping bounds, or slug rules.
   - Every user gesture dispatches a typed Wave 1 `EditorAction` (`ToggleTimbrePanel`, `CloseTimbrePanel`, `SelectTimbrePart`, `SetPartTimbrePreset`, `UpdatePartTimbreShape`, `ResetPartTimbre`, `SaveCustomTimbre`, `DeleteCustomTimbre`).
2. **`TU-2` — Chrome Detox Header Budget & Playwright Strict-Mode Safety (`AC-5`, `FIX-AC5-01..02`):**
   - `[data-testid="timbre-trigger"]` mounts inside `[data-control-group="palette"]` beside `Cmd+K` and to the right of `Share #s=`.
   - `[data-control-group="transport"] button` stays strictly at count `1`, `.jiwa-header-control` stays at `<= 6`, and `.jiwa-header` height stays `<= 40px` so `ac06`, `ac11`, `ac14`, and `ac17` never regress.
   - The trigger hides only when `snap.score === null` and stays visible in both `Arrange` and `Rehearse` postures with synced `aria-expanded` and `aria-pressed`.
3. **`TU-3` — Mobile `390x844` Reachability & Dock Clearance (`AC-5`, `FIX-AC5-03`):**
   - Below `768px`, header padding and font compact while `.jiwa-bar-readout` hides and the header allows horizontal scroll, keeping `.jiwa-header <= 40px` and `Share #s=` reachable.
   - `.jiwa-rehearse-dock .jiwa-mobile-tap` targets stay `>= 44x44px`, and `.jiwa-timbre-panel` spans full width with `108px` bottom clearance above the Rehearse dock.
4. **`TU-4` — Complete Synchronous `data-testid` Contract & Focus-Safe Rendering (`AC-6`, `FIX-AC6-01..02`):**
   - `TimbrePanelView` exposes all 12 oracle-checked `data-testid` hooks plus companion part-selector, delete, close, and inline-validation hooks.
   - Slider `input` and `change` events dispatch synchronously with zero debounce timers so Check 11's `Space` and `Control+z` sequence never races.
   - Controls are created once and updated in place during `render(snap)` so focus never drops while dragging sliders, changing dropdowns, or typing a custom preset name.
5. **`TU-5` — Read-Only `#s=` Inspectability Without Mutation (`AC-6`, `FIX-AC6-02`):**
   - When `rehearsal.readOnlyHashLock === true`, the drawer stays openable for inspection, all mutating controls disable, and a polite read-only hint displays.
6. **`TU-6` — Collision-Free Text vs. Native-Control Keyboard Isolation (`AC-7`, `FIX-AC7-01..03`):**
   - Text inputs (`timbre-save-custom-name`, Mini-DSL strip, inline tokens, Command Palette) remain 100% isolated from global canvas and transport keys.
   - Focused `<input type="range">` and `<select>` controls keep native arrows, `Home`, `End`, `PageUp`, `PageDown`, `Enter`, and printable keys, while forwarding only unmodified `Space` and `Cmd/Ctrl+Z/Y/K` to `KeyIntentPolicy`.
   - Focused `<button>` elements preserve native unmodified `Enter` activation, and pressing `Escape` inside `timbre-panel` closes the drawer and returns focus to `.jiwa-sheet`.
7. **`TU-7` — Non-Dirty Hydration, Storage Sync & Audition Wiring (`AC-3`, `AC-4`, `FIX-AC3-03`, `FIX-AC4-02`):**
   - `EditorShell` accepts optional `timbreStorage?: TimbreStoragePort` (keeping existing `editorShell.test.ts` callers untouched), hydrates stored presets on mount without setting `isDirty`, executes `PersistCustomTimbres`, forwards `eff.timbre` on `AuditionChord`, and routes `"timbre"` command results through `handleCoreResult`.
8. **`TU-8` — Frozen Boundary, Regression & `12/12` Oracle Certification (`AC-8`–`AC-10`):**
   - Zero edits to `web/src/editor/domain/**`, `timbreStorageAdapter.ts`, `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, or any protected path.
   - `ac27-customizable-playback-timbre.spec.ts`, six peer regression specs, full Vitest/typecheck, and `./scripts/goal-timbre-oracle.sh` (`12/12`, `100.00%`) all pass with zero console, page, or HTTP `>= 400` errors.

### 1.2 State Machine Rationale (`state_diagram_needed: false`)

Consistent with `01-destination-document.md`, `02b-epic-prd.md`, and `04a-trd-i-c4.md`, `state_diagram_needed` is explicitly **`false`**. The Timbre drawer is a modeless boolean overlay (`timbrePanelOpen` + `timbreTargetPartId`) inside existing `Canvas` focus scope and `Arrange <-> Rehearse` postures, introducing zero new domain lifecycle states.

---

## 2. Essential Complexity (Pure Domain Core)

Wave 2 never modifies `web/src/editor/domain/**`. Instead, it consumes Wave 1's pure `TimbrePolicy` and `EditorSession` strictly through their public contracts and isolates Wave 2's own UI decision logic inside two pure, zero-DOM-side-effect models co-located with its adapters:

```text
Read-Only Wave 1 Pure Core (web/src/editor/domain/):
  timbrePolicy.ts      # 14 built-in presets, role defaults, bounds, slug/name validation, plan resolver
  actions.ts           # EditorSnapshot (4 timbre fields), 9 timbre EditorAction variants
  effects.ts           # PersistCustomTimbres, AuditionChord.timbre, origin: "timbre"
  ports.ts             # 15 frozen interfaces + export type TimbreStoragePort
  editorSession.ts     # Aggregate Root enforcing CanMutateTimbre, hot-swap, zero-reflow, dedup

Wave 2 Adapter-Scoped Pure Decision Models (web/src/editor/adapters/):
  timbrePanelView.ts   # TimbrePanelViewModel (pure snapshot -> control state + formatted readouts)
  domFocusAdapter.ts   # NativeControlKeyGuard (pure element-kind + key-event classification policy)
```

### 2.1 `TimbrePanelViewModel` (Pure Projection Value Object)

`TimbrePanelViewModel.fromSnapshot(snap)` derives all renderable state deterministically from `EditorSnapshot` using Wave 1's `TimbrePolicy` with zero DOM reads:

- **Visibility & Target Part:** `visible = snap.timbrePanelOpen && snap.score !== null`. Resolves `activePartId` from `snap.timbreTargetPartId` if present in `score.parts`, else the active cursor part, falling back to `score.parts[0]`.
- **Resolved Preset & Sliders:** Calls Wave 1 `TimbrePolicy.resolvePartTimbrePlan(score, activePartId)` so unset `part.timbre` resolves to the part's canonical role default (e.g., `"choir-aah"` on Demo Soprano) and Undo snaps all values back synchronously.
- **Merged Preset Options:** Combines the 14 Built-In options (from Wave 1's catalog) with deduplicated Custom options (`score.customTimbres` merged with `snap.storedCustomTimbres`, each using value `"custom:<id>"` and label `preset.name`).
- **Formatted `<output>` Readouts:**
  - `brightness`: `${plan.brightnessPct}%`
  - `attack`: `${plan.attackMs} ms`
  - `release`: `${plan.releaseMs} ms`
  - `vibratoDepth`: `${plan.vibratoDepthCents} ct`
  - `warmth`: `${plan.warmthPct}%`
  - `vowelMorph`: maps `0..100` to musical vowel cue (`Hum` `< 17`, `Ooh` `17..49`, `Aah` `50..83`, `Eeh` `>= 84`, formatted e.g. `"Aah (67%)"`).
- **Mutation & Delete Guards:** `readOnly = snap.rehearsal.readOnlyHashLock`; `isCustomSelected = plan.presetId.startsWith("custom:")`; `canMutate = !readOnly`; `canDeleteCustom = isCustomSelected && !readOnly`.
- **Diff Signatures:** Exposes `partOptionsSignature()` and `presetOptionsSignature()` so `TimbrePanelView` only rebuilds `<option>` DOM lists when parts or custom presets actually change.

### 2.2 `NativeControlKeyGuard` (Pure Keyboard Isolation Strategy)

Encapsulates the two-stage keyboard routing policy shared by `DomFocusAdapter` and `EditorShell.handleKeyDown` (zero duplication, flat guard clauses):

1. **`isTextEntryDescriptor(tagName, inputType, isContentEditable)`:**
   - Returns `true` if `isContentEditable` is true, `tagName === "TEXTAREA"`, or `tagName === "INPUT"` with normalized type in `{"", "text", "search", "email", "url", "tel", "password", "number"}`.
   - Returns `false` for `INPUT` types `"range"`, `"checkbox"`, `"radio"`, `"button"`, `"submit"`, `"reset"`, and for `"SELECT"` or `"BUTTON"`.
2. **`classifyCanvasTargetKey(tagName, inputType, ev)`:**
   - For `<input type="range">` or `<select>`:
     - Allow unmodified `Space` (`ev.key === " " || ev.code === "Space"`, `!ev.ctrlKey && !ev.metaKey && !ev.altKey`) -> `"forward"`.
     - Allow `Cmd/Ctrl + Z`, `Cmd/Ctrl + Y`, `Cmd/Ctrl + K` (`(ev.ctrlKey || ev.metaKey) && !ev.altKey` with uppercase key in `{"Z", "Y", "K"}`) -> `"forward"`.
     - All other keys (arrows, `Home`, `End`, `PageUp`, `PageDown`, `Enter`, printable characters) -> `"passthrough"`.
   - For `<button>`:
     - Unmodified `Enter` (`ev.key === "Enter" && !ev.ctrlKey && !ev.metaKey && !ev.altKey`) -> `"passthrough"` (lets native button click fire).
   - All other non-text targets -> `"forward"`.

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 `TimbrePanelView` (`web/src/editor/adapters/timbrePanelView.ts`)

- **Root Element:** `<aside id="jiwa-timbre-panel" class="jiwa-timbre-panel" data-testid="timbre-panel" role="region" aria-label="Playback Timbre" tabindex="-1">`, initially `hidden = true`.
- **Persistent Control Tree:** Builds header (`Playback Timbre` title + `timbre-close-btn`), read-only notice banner (hidden unless `readOnlyHashLock`), part selector (`timbre-part-select`), preset selector (`timbre-preset-select` with `<optgroup label="Built-In">` and conditional `<optgroup label="Custom">`), six slider rows (`<label>`, `<input type="range">`, `<output>`), reset button (`timbre-reset-btn`), custom save row (`timbre-save-custom-name`, `timbre-save-custom-btn`, `timbre-delete-custom-btn`), and inline feedback node (`timbre-validation-feedback` with `role="status"` and `aria-live="polite"`).
- **Slider Event Binding (Zero Debounce):** Each slider binds both `"input"` and `"change"` listeners to dispatch `{ type: "UpdatePartTimbreShape", partId, patch: { [field]: Number(input.value) } }`. Wave 1's synchronous two-layer deduplication collapses identical `input` + `change` pairs into a single undo entry.
- **Custom Preset Save & Inline Validation:** Clicking `timbre-save-custom-btn` or pressing `Enter` inside `timbre-save-custom-name` validates the trimmed string via Wave 1 `TimbrePolicy` before dispatch. On invalid input (empty, whitespace, punctuation-only, or `> 80` runes), sets `timbre-validation-feedback` text and `aria-invalid="true"` with zero dispatches; on valid input, clears the feedback and input box and dispatches `{ type: "SaveCustomTimbre", name, partId }`.
- **Drawer `Escape` Trap:** Listens on `this.root` for `keydown` where `ev.key === "Escape"`, calls `ev.preventDefault()` and `ev.stopPropagation()`, and dispatches `{ type: "CloseTimbrePanel" }` (which emits `FocusCanvas`). Works uniformly from any focused child, including `timbre-save-custom-name`.
- **Focus-Preserving `render(snap)`:** Updates `.hidden`, `.disabled`, `.value`, and `<output>` `.textContent` in place without replacing existing slider/input DOM nodes or clearing `timbre-save-custom-name.value` while the user types.

### 3.2 `ChromeHeaderView` & `CommandPaletteView` (`chromeHeaderView.ts`, `commandPaletteView.ts`)

- **`ChromeHeaderView`:**
  - Inside `paletteGroup` (`[data-control-group="palette"]`), create `this.timbreBtn` (`textContent = "Timbre"`, `title = "Playback Timbre"`, `dataset.testid = "timbre-trigger"`, `aria-controls = "jiwa-timbre-panel"`, `hidden = true`) and append beside `this.paletteBtn`.
  - Clicking dispatches `{ type: "ToggleTimbrePanel" }` without forcing `focusCanvas()` when opening (closing emits `FocusCanvas` via `EditorSession`).
  - In `render(snap)`: `this.timbreBtn.hidden = snap.score === null`; set `aria-expanded` and `aria-pressed` to `String(snap.timbrePanelOpen)` and toggle `is-active`.
  - Guarantees `.jiwa-header-control` count remains `6`, `[data-control-group="transport"] button` remains `1`, and `Share #s=` remains left of `Timbre`.
- **`CommandPaletteView`:**
  - Append two entries to `PALETTE_ITEMS`:
    - `{ label: "Toggle Timbre Panel", shortcut: "", action: { type: "ToggleTimbrePanel" } }`
    - `{ label: "Reset Active Part Timbre", shortcut: "", action: { type: "ResetPartTimbre" } }`

### 3.3 `DomFocusAdapter`, `EditorShell` & `main.ts`

- **`DomFocusAdapter` (`domFocusAdapter.ts`):**
  - Delegate `isEditingTextInput(target)` to `NativeControlKeyGuard.isTextEntryTarget(target)`. Keep `focusCanvas()`, `confirmDiscardUnsaved()`, and `clearLocationHash()` unchanged.
- **`EditorShell` (`editorShell.ts`):**
  - Add optional `readonly timbreStorage?: TimbreStoragePort` to `EditorShellDeps` so existing `editorShell.test.ts` callers need zero edits.
  - Instantiate `this.timbrePanel = new TimbrePanelView({ dispatch })` in `mount()` and append `this.timbrePanel.root` inside `.jiwa-app` (sibling of `rehearseDock` and `palette`, keeping `z-index: 32` below modals `z-index: 50` and above workspace).
  - Hydrate stored presets on mount before `BootWithHash` / `SelectPreset` / `BootToEmpty`: if `this.deps.timbreStorage` is provided, call `loadCustomTimbres()` and dispatch `{ type: "HydrateStoredCustomTimbres", presets }`.
  - In `handleKeyDown(ev)`: after `isEditingTextInput(ev.target)` returns `false`, call `NativeControlKeyGuard.classifyCanvasTargetKey(...)` when `snap.focusScope === "Canvas"` and return early on `"passthrough"`.
  - In `runEffects`: handle `"PersistCustomTimbres"` by calling `this.deps.timbreStorage?.saveCustomTimbres(eff.presets)`, and update `"AuditionChord"` to call `this.deps.pbAudition.auditionChord(eff.pitches, eff.partRole, eff.timbre)`.
  - Widen `handleCoreResult`'s `origin` parameter union to include `"timbre"`, and call `this.timbrePanel.render(snap)` inside `renderViews(snap)`.
- **`web/src/main.ts`:**
  - Import `TimbreStorageAdapter` from `./editor/adapters/timbreStorageAdapter` and pass `timbreStorage: new TimbreStorageAdapter()` to `new EditorShell({ ... })`.

### 3.4 Drawer & Mobile `390x844` Styles (`web/src/styles/editor.css`)

- **`.jiwa-timbre-panel`:** Fixed right-side floating panel (`width: 300px`, `top: calc(var(--header-height) + 8px)`, `right: 12px`, `bottom: 108px`, `z-index: 32`, `overflow-y: auto`), styled exclusively with existing `tokens.css` variables (`--bg-canvas`, `--bg-surface`, `--border-subtle`, `--text-primary`, `--text-muted`, `--accent-primary`, `--lint-hairline`).
- **Mobile `@media (max-width: 767px)` Compaction:**
  - Compact `.jiwa-header` (`padding: 0 6px`, `gap: 4px`, `overflow-x: auto`, `scrollbar-width: none`) and `.jiwa-header .jiwa-btn` (`padding: 0 6px`, `font-size: 11px`, `white-space: nowrap`), hide `.jiwa-bar-readout`, keep `.jiwa-header` height `<= 40px` and `Share #s=` visible without clipping.
  - Set `.jiwa-timbre-panel` to full width (`left: 8px`, `right: 8px`, `width: auto`, `bottom: 108px`) so it clears `.jiwa-rehearse-dock` and preserves `.jiwa-mobile-tap >= 44x44px`.

### 3.5 Unit & Playwright E2E Verification (`timbre.test.ts`, `ac27-customizable-playback-timbre.spec.ts`)

- **Appended Unit Suite (`web/src/editor/timbre.test.ts`):** Append jsdom describe blocks testing `TimbrePanelView` (all `data-testid` hooks, `<output>` values, focus preservation on re-render, `Escape` close, read-only `#s=` lock, invalid custom name feedback), `ChromeHeaderView` (`palette` placement, `transport` count `1`, `<= 6` groups, visibility toggle), `CommandPaletteView` (toggle + reset), `DomFocusAdapter` + `NativeControlKeyGuard` full truth table, and `EditorShell` (`HydrateStoredCustomTimbres`, `PersistCustomTimbres`, `AuditionChord.timbre` via `FakePlayback`, native-control key guard).
- **Playwright E2E (`web/e2e/ac27-customizable-playback-timbre.spec.ts`):** Uses `attachOfflineGuard(page)` and real UI flows (`Abide With Me (Demo)` button) covering Check 11 arrange/playback/undo (`<= 4` presses), Check 12 save/reload/select (`BatchCommand` rehydration)/delete/reload, Arrange & Rehearse live hot-swap, reset button, text-input vs slider focus isolation + `Escape` canvas focus restore, and desktop (`1280x800`) + mobile (`390x844`) Chrome Detox geometry.

---

## 4. SOLID Interface Contracts & API Schemas

### 4.1 Consumer-Owned Ports & View Callbacks (ISP `<= 4` Methods)

`web/src/editor/domain/ports.ts` is **untouched** in Wave 2 (frozen at `15` exported interfaces + Wave 1's `export type TimbreStoragePort`). Wave 2 introduces only one narrow adapter callback contract:

| Contract | Location | Methods | ISP Budget |
| :--- | :--- | :---: | :---: |
| `TimbreStoragePort` *(read-only from Wave 1)* | `web/src/editor/domain/ports.ts` | `2` (`loadCustomTimbres`, `saveCustomTimbres`) | `2 / 4` |
| `PlaybackAuditionPort` *(read-only from Wave 1)* | `web/src/editor/domain/ports.ts` | `1` (`auditionChord(pitches, partRole?, timbre?)`) | `1 / 4` |
| `UiInteractionPort` *(unchanged)* | `web/src/editor/domain/ports.ts` | `4` (`focusCanvas`, `isEditingTextInput`, `confirmDiscardUnsaved`, `clearLocationHash`) | `4 / 4` |
| `TimbrePanelCallbacks` *(new in Wave 2)* | `web/src/editor/adapters/timbrePanelView.ts` | `1` (`dispatch(action: EditorAction): void`) | `1 / 4` |

### 4.2 Drawer & Selector `data-testid` Contract

| `data-testid` | Element & ARIA | Behavior |
| :--- | :--- | :--- |
| `timbre-trigger` | `<button>` in `palette` group | Toggles drawer; syncs `aria-expanded` and `aria-pressed`; hidden iff `score === null` |
| `timbre-panel` | `<aside role="region" tabindex="-1">` | Visible iff `timbrePanelOpen && score !== null`; `Escape` dispatches `CloseTimbrePanel` |
| `timbre-close-btn` | `<button>` inside drawer header | Dispatches `CloseTimbrePanel` (restores focus to `.jiwa-sheet`) |
| `timbre-part-select` | `<select aria-label="Target Part">` | One option per score part; dispatches `SelectTimbrePart` |
| `timbre-preset-select` | `<select aria-label="Timbre Preset">` | 14 Built-In options + merged Custom options (`custom:<id>`); dispatches `SetPartTimbrePreset` |
| `timbre-reset-btn` | `<button>` | Dispatches `ResetPartTimbre` (`timbre: null`); disabled in read-only mode |
| `timbre-validation-feedback` | `<p role="status" aria-live="polite">` | Shows inline name/slug error or read-only guidance |

### 4.3 Shaping Sliders & Custom Preset `data-testid` Contract

| `data-testid` | Element & Range | Dispatch & Readout |
| :--- | :--- | :--- |
| `timbre-slider-brightness` | `<input type="range" min="0" max="100">` | `UpdatePartTimbreShape` (`brightnessPct`), `%` `<output>` |
| `timbre-slider-attack` | `<input type="range" min="1" max="500">` | `UpdatePartTimbreShape` (`attackMs`), `ms` `<output>` |
| `timbre-slider-release` | `<input type="range" min="10" max="2000">` | `UpdatePartTimbreShape` (`releaseMs`), `ms` `<output>` |
| `timbre-slider-vibrato-depth` | `<input type="range" min="0" max="50">` | `UpdatePartTimbreShape` (`vibratoDepthCents`), `ct` `<output>` |
| `timbre-slider-warmth` | `<input type="range" min="0" max="100">` | `UpdatePartTimbreShape` (`warmthPct`), `%` `<output>` |
| `timbre-slider-vowel-morph` | `<input type="range" min="0" max="100">` | Always enabled; `UpdatePartTimbreShape` (`vowelMorphPct`), vowel cue `<output>` |
| `timbre-save-custom-name` | `<input type="text" maxlength="80">` | Isolated text input; `Enter` triggers custom save |
| `timbre-save-custom-btn` | `<button>` | Validates trimmed name/slug via `TimbrePolicy`, dispatches `SaveCustomTimbre` |
| `timbre-delete-custom-btn` | `<button>` | Enabled iff active preset is `custom:<id>` and not read-only; dispatches `DeleteCustomTimbre` |

### 4.4 Native-Control Keyboard Isolation Matrix

| Focused Element (in `Canvas` Scope) | `Space` & `Cmd/Ctrl+Z/Y/K` | Arrows, `Home`/`End`, `Enter`, `a-g` | `Escape` Inside Drawer |
| :--- | :--- | :--- | :--- |
| `<input type="text">` / `<textarea>` | Native text entry | Native text entry | Closes drawer -> `.jiwa-sheet` |
| `<input type="range">` / `<select>` | Forward (`PlayToggle`, `Undo`/`Redo`/`Palette`) | Native control passthrough | Closes drawer -> `.jiwa-sheet` |
| `<button>` | Forward (`PlayToggle`, `Undo`/`Redo`/`Palette`) | Native `Enter` click | Closes drawer -> `.jiwa-sheet` |
| `.jiwa-sheet` (Canvas) | Forward (`PlayToggle`, `Undo`/`Redo`/`Palette`) | Normal `KeyIntentPolicy` | Normal `KeyIntentPolicy` |

---

## 5. 12-Factor App / Agent Compliance

| 12-Factor Principle | `editor-timbre-ui-e2e` Enforcement |
| :--- | :--- |
| **I. Codebase & II. Dependencies** | Single monorepo; zero new npm or Go dependencies; vanilla TypeScript DOM views matching sibling adapters |
| **III. Config & IV. Backing Services** | Zero secrets, backend APIs, or external CDNs; `localStorage` injected behind optional `TimbreStoragePort` |
| **V. Build, Release, Run** | Existing Vite build and `?v=<sha256>` WASM cache-busting remain untouched; offline bundle matches oracle |
| **VI. Stateless Processes** | `TimbrePanelViewModel` and `NativeControlKeyGuard` are pure stateless transformations over immutable snapshots |
| **IX. Disposability** | `EditorShell.dispose()` tears down window/document listeners and playback subscriptions cleanly |
| **X. Dev/Prod Parity** | Playwright `ac27` and frozen `goal-timbre-oracle.sh` both exercise real production UI flows offline (`?audio=synth`) |
| **XI. Diagnostics & 12-Factor Agent** | Stable `data-testid` contract, polite ARIA feedback, headless-safe fakes, and zero runtime console/page/HTTP errors |

---

## 6. Domain Design Patterns & Behavioral Richness

Wave 2 pairs its thin DOM adapters with behavioral presentation models and strictly delegates all musical mutations to Wave 1's pure domain core (zero anemic `0`-method state bags or raw branch soup inside `handleKeyDown`):

- **Immutable Presentation Value Object (`TimbrePanelViewModel`):** Encapsulates snapshot-to-control projection (`fromSnapshot`), active-part fallback resolution, merged Built-In/Custom option signature diffing (`partOptionsSignature`, `presetOptionsSignature`), formatted slider readouts (`formatVowelMorph`), and read-only/delete capability predicates (`canMutate`, `canDeleteCustom`).
- **Strategy / Policy Pattern (`NativeControlKeyGuard`):** Encapsulates element-type text classification (`isTextEntryTarget`, `isTextEntryDescriptor`) and Canvas native-control shortcut filtering (`classifyCanvasTargetKey`) so `DomFocusAdapter` and `EditorShell.handleKeyDown` stay flat, cohesive, and testable without duplicating tag/type branching.
- **Adapter Pattern (`TimbrePanelView`, `ChromeHeaderView`, `CommandPaletteView`, `DomFocusAdapter`):** Isolates browser DOM elements, ARIA attributes, CSS classes, and native keyboard events behind narrow callback and port interfaces while delegating 100% of business rules to `EditorSession` (Aggregate Root) and `TimbrePolicy` (Domain Strategy).
- **Facade / Coordinator Pattern (`EditorShell`):** Bridges `EditorSession` effects (`PersistCustomTimbres`, `AuditionChord` with `eff.timbre`, `FocusCanvas`, `CompileAndHotSwapPlan`) to optional `TimbreStoragePort`, playback, and DOM views without mutating `ScoreDTO` or breaking legacy callers.
