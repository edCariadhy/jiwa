# 03c. Independent Test Plan & Fixtures — `web-editor-timbre-ui`

> **Epic:** `web-editor-timbre-ui` (`jiwa` — Goal `customizable-playback-timbre`, Vertical Epic 4 of 4)  
> **Stage:** 3B — QA Agent (Black-Box Independent Test Plan & Fixtures Author)  
> **Upstream Gate:** `02b-epic-prd.md` (`status: approved`, `approved_by: goal-charter:customizable-playback-timbre`)  
> **Allowed Inputs Used:** `02b-epic-prd.md` (human-approved), `04a-trd-i-c4.md` (stub), `scripts/goal-timbre-oracle.sh` (frozen oracle contract), `web/package.json`, `AGENTS.md`  
> **Information Asymmetry:** Authored strictly without reading or writing any implementation file matching `internal/adapters/*` or `(^|/)src/*`. All fixtures are derived exclusively from the approved PRD contract and frozen goal oracle, serving as an independent verification oracle for `SEiT`.

---

## 1. Test Matrix Summary (`AC-1` – `AC-10`)

| AC | User Story | Domain | Focus | Fixture IDs | Primary Mutant-Kill Strategy |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AC-1** | US-1 | `editor-timbre-domain` | Pure 14-preset `TimbrePolicy`, bounds, slugging, dedup | `FIX-AC1-01..04` | Kill missing preset, bad bounds, non-builtin `basePresetId`, extra undo entry |
| **AC-2** | US-2 | `editor-timbre-domain` | Purity, `<= 500` LOC ratchet, `15`-interface `ports.ts` | `FIX-AC2-01..03` | Kill `editorSession.ts > 500`, `export interface TimbreStoragePort`, DOM leak |
| **AC-3** | US-2 | `editor-timbre-domain` | Dual-posture hot-swap, zero reflow, audition forwarding | `FIX-AC3-01..03` | Kill Rehearse block, transport stop on edit, dropped `eff.timbre`, extra render |
| **AC-4** | US-3 | `editor-timbre-domain` | `localStorage` persistence, corrupt JSON, `BatchCommand` | `FIX-AC4-01..04` | Kill dirty-on-load, dangling custom ref, broken delete, undo wiping hydration |
| **AC-5** | US-4 | `editor-timbre-ui-e2e` | `palette` trigger, strict-mode `transport`, mobile `390x844` | `FIX-AC5-01..03` | Kill `transport` 2-button break, `> 6` groups, `> 40px` header, clipped `Share` |
| **AC-6** | US-4 | `editor-timbre-ui-e2e` | `TimbrePanelView` DOM, 12+ `testids`, read-only, palette | `FIX-AC6-01..03` | Kill missing slider/output, disabled vowel morph, editable `#s=`, missing cmd |
| **AC-7** | US-5 | `editor-timbre-ui-e2e` | Text-input isolation vs. slider `Space`/`Ctrl+Z`/`Esc` | `FIX-AC7-01..03` | Kill typing triggering play/undo, hijacked arrow keys, broken `Escape` focus |
| **AC-8** | US-6 | `editor-timbre-ui-e2e` | Dedicated `editor/timbre.test.ts` & typecheck gate | `FIX-AC8-01..02` | Kill missing unit test branch, TS typecheck error, uncovered adapter path |
| **AC-9** | US-6 | `editor-timbre-ui-e2e` | `ac27` Playwright E2E + zero regression (`ac06..ac26`) | `FIX-AC9-01..03` | Kill Check 11/12 failure, undo budget `> 4`, console/page/HTTP `>= 400` error |
| **AC-10** | All | Both | Frozen `12/12` oracle & protected-path zero-diff gate | `FIX-AC10-01..02` | Kill `< 12/12` score, `threshold_ok != True`, diff in frozen/protected paths |

---

## 2. Detailed Fixtures & Verification Oracles (`AC-1` – `AC-10`)

### AC-1 — Pure `TimbrePolicy` Parity, Bounds & Deduplication (`editor-timbre-domain`)

**`FIX-AC1-01` — Complete 14-Preset Catalog Parity & Exact Integer Bounds:**
- **Required built-in preset IDs (14, exact parity with `BUILTIN_TIMBRE_PRESETS`):**
  ```json
  [
    "choir-aah",
    "choir-ooh",
    "choir-eeh",
    "choir-hum",
    "grand-piano",
    "felt-piano",
    "electric-piano",
    "bowed-strings",
    "pizzicato-strings",
    "clarinet",
    "flute",
    "oboe",
    "french-horn",
    "pipe-organ"
  ]
  ```
- **Inclusive integer bounds for all 7 `TimbreShape` fields:**
  ```json
  {
    "brightnessPct": { "min": 0, "max": 100 },
    "attackMs": { "min": 1, "max": 500 },
    "releaseMs": { "min": 10, "max": 2000 },
    "vibratoDepthCents": { "min": 0, "max": 50 },
    "vibratoRateTenthsHz": { "min": 0, "max": 100 },
    "warmthPct": { "min": 0, "max": 100 },
    "vowelMorphPct": { "min": 0, "max": 100 }
  }
  ```
- **Boundary / mutant-killer cases:**
  - Out-of-range inputs (`brightnessPct: -1`, `101`, `attackMs: 0`, `501`, `releaseMs: 9`, `2001`, `vibratoDepthCents: -1`, `51`, `vibratoRateTenthsHz: -1`, `101`, `warmthPct: -1`, `101`, `vowelMorphPct: -1`, `101`) are clamped to inclusive `[min, max]` before command emission.
  - Floating-point slider values (e.g., `brightnessPct: 84.6`, `attackMs: 12.4`) are rounded to exact integers (`85`, `12`) so Go Core integer validation never rejects a float.
  - Zero cross-imports: `web/src/editor/domain/timbrePolicy.ts` imports solely from `../../contracts` (never from `../../playback/`).

**`FIX-AC1-02` — Custom Preset Name Validation & Slug Generation:**
- **Valid cases (expected slug matches `^[a-z0-9][a-z0-9-]{0,39}$`):**
  | Input Name | Expected Trimmed Name | Expected Slug (`id`) | Expected Preset Ref |
  | :--- | :--- | :--- | :--- |
  | `"Warm Rehearsal"` | `"Warm Rehearsal"` | `"warm-rehearsal"` | `"custom:warm-rehearsal"` |
  | `"  Choir  Bright!!  "` | `"Choir  Bright!!"` | `"choir-bright"` | `"custom:choir-bright"` |
  | `"42 Alto Pad (v2)"` | `"42 Alto Pad (v2)"` | `"42-alto-pad-v2"` | `"custom:42-alto-pad-v2"` |
  | `"A".repeat(80)` | 80-char string | 40-char `"a".repeat(40)` | `"custom:" + "a".repeat(40)` |
- **Invalid cases (must reject with inline feedback & emit 0 commands):**
  - `""` (empty)
  - `"   "` (whitespace-only)
  - `"!!!"` (punctuation-only -> empty slug)
  - `"A".repeat(81)` (exceeds `80` runes)

**`FIX-AC1-03` — `basePresetId` Unwrapping on Save:**
- **Case A (default `part.timbre === undefined` on Soprano):** Saving `"Warm Rehearsal"` resolves the role default (`"choir-aah"`) so `SaveCustomTimbre.preset.basePresetId === "choir-aah"`.
- **Case B (built-in preset `"flute"` with `brightnessPct: 85`):** Saving produces `basePresetId: "flute"` and preserves `{ brightnessPct: 85 }`.
- **Case C (chained custom preset `"custom:velvet-choir"` whose `basePresetId` is `"choir-aah"`, with override `warmthPct: 90`):** Saving produces `basePresetId: "choir-aah"` (unwrapped built-in, NEVER `"custom:velvet-choir"`) with merged effective shape overrides.

**`FIX-AC1-04` — Synchronous Two-Layer Deduplication & Explicit-Zero Preservation:**
- **Base-default pruning:** Setting `brightnessPct` to a value equal to the active preset's default removes `brightnessPct` from `shape`; if all keys are pruned, `shape` collapses to `undefined`.
- **Explicit-zero mutant killer:** Setting `vibratoDepthCents: 0` on a preset whose default `vibratoDepthCents > 0` MUST retain `{ vibratoDepthCents: 0 }` (must NOT strip falsy `0`).
- **No-op suppression:** Dispatching `UpdatePartTimbreShape` or `SetPartTimbrePreset` whose normalized `PartTimbre` deep-equals the part's current `PartTimbre` emits **0** commands and **0** undo entries (no async debounce timers).
- **Check 11 undo-budget fixture:**
  1. Initial Soprano (`part.timbre === undefined`, role default `"choir-aah"`).
  2. Select `"flute"` -> undo entry #1.
  3. Set `brightness` to `85` (firing both `input` and `change` events with `85`) -> undo entry #2 (second event deduplicated).
  4. Set `vibrato-depth` to `15` (firing both `input` and `change` events with `15`) -> undo entry #3 (second event deduplicated).
  - **Expected:** Exactly `3` undo entries total; 3rd `Control+z` reverts preset back to initial state (`<= 4` press budget).

**Oracle Command:**
```bash
npm --prefix web run test -- editor/timbre.test.ts
```

---

### AC-2 — Domain Purity, 500-LOC Ratchet & 15-Interface `ports.ts` (`editor-timbre-domain`)

**`FIX-AC2-01` — Pure Domain Line Budget & Zero Browser Globals:**
- `wc -l web/src/editor/domain/editorSession.ts` is strictly `<= 500` (target `<= 495`).
- `wc -l web/src/editor/domain/timbrePolicy.ts` is strictly `<= 500`.
- Zero references to `window`, `document`, `localStorage`, `HTMLElement`, `AudioContext`, or `fetch` inside any file under `web/src/editor/domain/*.ts`.
- `EditorSnapshot` exposes the 4 read-only fields: `timbrePanelOpen`, `timbreTargetPartId`, `storedCustomTimbres`, `hydratedCustomTimbreIds`.

**`FIX-AC2-02` — `ports.ts` Strictly `15` Exported Interfaces:**
- Running the existing static regex check in `valueObjects.test.ts` finds strictly `15` `export interface` declarations in `web/src/editor/domain/ports.ts`, each with `<= 4` methods.
- `TimbreStoragePort` is declared as `export type TimbreStoragePort = { ... }` with strictly 2 methods:
  - `loadCustomTimbres(): readonly CustomTimbrePreset[]` (or equivalent pure array return)
  - `saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void`
- **Mutant killer:** Changing `export type TimbreStoragePort` to `export interface TimbreStoragePort` must fail `valueObjects.test.ts`.

**`FIX-AC2-03` — Optional `timbreStorage` Dependency Backward Compatibility:**
- `EditorShellDeps.timbreStorage` is optional (`timbreStorage?: TimbreStoragePort`). Existing callers in `editorShell.test.ts` omitting `timbreStorage` compile and pass unmodified.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/domain/__tests__/domainPurity.test.ts editor/domain/__tests__/valueObjects.test.ts && test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 500 && test "$(wc -l < web/src/editor/domain/timbrePolicy.ts)" -le 500
```

---

### AC-3 — Dual-Posture Live Hot-Swap & Audition Forwarding (`editor-timbre-domain`)

**`FIX-AC3-01` — `CanMutateTimbreSpec` Truth Table:**

| `score` | `posture` | `readOnlyHashLock` | Panel Openable? | Timbre Mutation Allowed? | Expected Behavior |
| :--- | :--- | :--- | :---: | :---: | :--- |
| `null` | `Arrange` | `false` | No (`trigger` hidden) | No | Zero commands |
| Loaded | `Arrange` | `false` | Yes | Yes | Dispatches command normally |
| Loaded | `Rehearse` | `false` | Yes | Yes | Dispatches command; `KeyIntentPolicy.resolveRehearse` stays unchanged |
| Loaded | `Arrange` | `true` | Yes (inspect only) | No | Controls disabled; polite read-only announcement |
| Loaded | `Rehearse` | `true` | Yes (inspect only) | No | Controls disabled; polite read-only announcement |

- **Mutant killer:** `CanMutateInPostureSpec` and `CanHotEditWhilePlayingSpec` in `specifications.ts` remain unmodified (passing `valueObjects.test.ts`).

**`FIX-AC3-02` — Live Mid-Playback Hot-Swap & Zero Reflow:**
- **Input:** Load Demo, start playback (`transport === "Playing"`), then dispatch a timbre mutation (`origin === "timbre"`) first in `Arrange`, then in `Rehearse`.
- **Expected:**
  - `CompileAndHotSwapPlan` effect is emitted in **both** postures.
  - `stopIfPaused` is **never** called; `transport` remains `"Playing"`.
  - `CoalescedRenderScore` is **skipped** (`0` redundant Verovio SVG re-renders).
  - `ChordVoicePolicy` cursor reconciliation is **skipped**.

**`FIX-AC3-03` — Timbre-Aware `AuditionChord` Forwarding:**
- **Input:** Set Soprano (`P1`) timbre to `"flute"` with `{ brightnessPct: 85, vibratoDepthCents: 15 }`, then trigger a chord audition on `P1`.
- **Expected:**
  - Emitted `AuditionChord` effect carries `timbre` equal to the resolved `PartTimbrePlan` for `P1` (`presetId: "flute"`, `brightnessPct: 85`, `vibratoDepthCents: 15`).
  - `EditorShell` forwards `eff.timbre` to `PlaybackAuditionPort.auditionChord`.
  - `FakePlayback.lastAuditionTimbre` records the exact plan (never `undefined`).

**Oracle Command:**
```bash
npm --prefix web run test -- editor/timbre.test.ts editor/domain/__tests__/valueObjects.test.ts
```

---

### AC-4 — Dual AST + `localStorage` Persistence & Atomic Rehydration (`editor-timbre-domain`)

**`FIX-AC4-01` — `TimbreStorageAdapter` Key, Round-Trip & Fault Tolerance:**
- **Storage key:** `jiwa.customTimbres.v1`.
- **Valid round-trip:** Saving `[{ id: "warm-rehearsal", name: "Warm Rehearsal", basePresetId: "choir-aah", shape: { brightnessPct: 85, vibratoDepthCents: 15 } }]` and reloading returns the exact sanitized preset array.
- **Fault-injection / mutant-killer cases (must NOT throw, must return `[]` or skip invalid entries):**
  1. Stored value is malformed JSON (`"{bad"`).
  2. Stored value is non-array JSON (`"{\"foo\":1}"`).
  3. Stored array mixes 1 valid preset with 1 malformed entry (invalid `basePresetId`, bad slug, or out-of-range integer).
  4. `localStorage.setItem` throws `QuotaExceededError`.
  5. `localStorage.getItem` throws `SecurityError`.

**`FIX-AC4-02` — Clean Mount Hydration Without Dirtying Score:**
- **Input:** Pre-populate `jiwa.customTimbres.v1` with `"warm-rehearsal"`. Mount `EditorShell` and dispatch `HydrateStoredCustomTimbres`, then load Demo (`Abide With Me`).
- **Expected:**
  - `snap.storedCustomTimbres` contains `"warm-rehearsal"`.
  - `snap.hydratedCustomTimbreIds` contains `"warm-rehearsal"`.
  - `snap.score.customTimbres` is NOT mutated on load.
  - `snap.isDirty` remains `false`.
  - Dropdown options include both `score.customTimbres` and `storedCustomTimbres`.

**`FIX-AC4-03` — Atomic `BatchCommand` Rehydration on Selection:**
- **Input:** Score does NOT yet contain `"warm-rehearsal"` in `score.customTimbres`, while `storedCustomTimbres` does. User selects `"custom:warm-rehearsal"`.
- **Expected:**
  - Dispatches a single atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])`.
  - Active score passes Go `Validate()` with zero dangling-reference errors.
  - Executing **1** `Undo` reverts both the assignment and the rehydrated AST entry cleanly.
  - `hydratedCustomTimbreIds` continues to retain `"warm-rehearsal"` so it remains selectable in the dropdown after undo.

**`FIX-AC4-04` — Consistent Deletion & History Sync:**
- **Case A (preset in `score.customTimbres` and `localStorage`):** Clicking Delete dispatches `DeleteCustomTimbre` (Go Core detaches referencing parts cleanly to their base preset and shape), removes preset from `storedCustomTimbres`, and emits `PersistCustomTimbres`.
- **Case B (`localStorage`-only preset not in `score.customTimbres`):** Clicking Delete removes it from `storedCustomTimbres` and emits `PersistCustomTimbres` **without** dispatching `DeleteCustomTimbre` (killing Go `ErrInvalidTarget` crash).
- **Case C (`load` / `preset` switch):** Switching to a different score preserves `storedCustomTimbres` untouched.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/timbre.test.ts
```

---

### AC-5 — Chrome Detox Header Trigger & Mobile `390x844` Safety (`editor-timbre-ui-e2e`)

**`FIX-AC5-01` — Trigger Placement & Visibility Matrix:**
- `[data-testid="timbre-trigger"]` lives inside `[data-control-group="palette"]`, positioned to the **right** of `Share #s=`.
- When `snap.score === null`: `timbre-trigger` is hidden.
- When `snap.score !== null` in `Arrange`: `timbre-trigger` is visible with `aria-expanded` & `aria-pressed` synced to `timbrePanelOpen` (`"false"` closed, `"true"` open).
- When `snap.score !== null` in `Rehearse`: `timbre-trigger` remains visible with accurate `aria-expanded` / `aria-pressed`.

**`FIX-AC5-02` — Desktop Geometry & Playwright Strict-Mode Guard (`1280x800`):**
- `page.locator('[data-control-group="transport"] button').count() === 1` (mutant killer protecting `ac11` and `ac14` strict-mode queries).
- `page.locator('.jiwa-header-control').count() <= 6`.
- `.jiwa-header` bounding-box height `<= 40` px (target `36` px).

**`FIX-AC5-03` — Mobile `390x844` Safety Guard (`ac17`):**
- `.jiwa-header` bounding-box height `<= 40` px; `.jiwa-bar-readout` hidden on narrow screens (`max-width: 767px`).
- `Share #s=` button remains reachable (not pushed off-viewport without scroll).
- `.jiwa-rehearse-dock .jiwa-mobile-tap` targets measure `>= 44 x 44` px.
- When open on `390x844`, `[data-testid="timbre-panel"]` renders full-width with `108px` bottom clearance above the Rehearse dock.

**Oracle Command:**
```bash
npm --prefix web run test:e2e -- ac11-playback-sync.spec.ts ac14-hot-edit-playing.spec.ts ac17-rehearsal-link-mobile.spec.ts ac27-customizable-playback-timbre.spec.ts
```

---

### AC-6 — Complete `TimbrePanelView` DOM, Controls & Command Palette (`editor-timbre-ui-e2e`)

**`FIX-AC6-01` — Required `data-testid` Contract & Live `<output>` Readouts:**

| `data-testid` | Element / Attributes | Range / Behavior |
| :--- | :--- | :--- |
| `timbre-trigger` | `<button>` inside `palette` group | Toggles panel, syncs `aria-expanded`/`aria-pressed` |
| `timbre-panel` | `<aside id="jiwa-timbre-panel" role="region" aria-label="Playback Timbre" tabindex="-1">` | Visible iff `timbrePanelOpen && score !== null`; `z-index: 32`; `300px` desktop width |
| `timbre-part-select` | `<select>` | One `<option>` per score part; dispatches `SelectTimbrePart` |
| `timbre-preset-select` | `<select>` | All 14 built-in presets + custom presets; displays role default when unset |
| `timbre-slider-brightness` | `<input type="range" min="0" max="100">` | `UpdatePartTimbreShape` (`brightnessPct`), paired `%` `<output>` |
| `timbre-slider-attack` | `<input type="range" min="1" max="500">` | `UpdatePartTimbreShape` (`attackMs`), paired `ms` `<output>` |
| `timbre-slider-release` | `<input type="range" min="10" max="2000">` | `UpdatePartTimbreShape` (`releaseMs`), paired `ms` `<output>` |
| `timbre-slider-vibrato-depth` | `<input type="range" min="0" max="50">` | `UpdatePartTimbreShape` (`vibratoDepthCents`), paired `ct` `<output>` |
| `timbre-slider-warmth` | `<input type="range" min="0" max="100">` | `UpdatePartTimbreShape` (`warmthPct`), paired `%` `<output>` |
| `timbre-slider-vowel-morph` | `<input type="range" min="0" max="100">` | Always enabled; `UpdatePartTimbreShape` (`vowelMorphPct`), vowel hint `<output>` |
| `timbre-reset-btn` | `<button>` | Dispatches `ResetPartTimbre` (`SetPartTimbre` with `timbre: null`) |
| `timbre-save-custom-name` | `<input type="text" maxlength="80">` | Name entry; `Enter` triggers save |
| `timbre-save-custom-btn` | `<button>` | Validates name/slug, dispatches `SaveCustomTimbre` |
| `timbre-delete-custom-btn` | `<button>` | Enabled iff active part uses `custom:<id>` and not read-only |
| `timbre-close-btn` | `<button>` | Closes drawer and restores focus to `.jiwa-sheet` |
| `timbre-validation-feedback` | Live text node | Displays inline error on invalid custom preset name |

**`FIX-AC6-02` — Read-Only `#s=` Lock State:**
- Opening a read-only `#s=` link keeps `timbre-trigger` and `timbre-panel` openable for inspection.
- All mutating controls (part preset select, 6 sliders, reset, save-custom input/button, delete-custom button) are disabled.
- Polite read-only hint text is announced.

**`FIX-AC6-03` — Command Palette Entries:**
- Opening Command Palette (`Cmd/Ctrl+K`) lists both `"Toggle Timbre Panel"` and `"Reset Active Part Timbre"`.
- Executing `"Toggle Timbre Panel"` toggles `timbrePanelOpen`; executing `"Reset Active Part Timbre"` dispatches `ResetPartTimbre` for the active part.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/timbre.test.ts && npm --prefix web run test:e2e -- ac27-customizable-playback-timbre.spec.ts
```

---

### AC-7 — Keyboard Focus & Native-Control Isolation (`editor-timbre-ui-e2e`)

**`FIX-AC7-01` — Text-Input Isolation (`DomFocusAdapter.isEditingTextInput`):**
- Returns `true` for: `contentEditable`, `<textarea>`, and `<input>` with types `text`, `search`, `email`, `url`, `tel`, `password`, `number`, or omitted `type`.
- Returns `false` for: `<input type="range">`, `<select>`, `<button>`.
- **Behavioral test:** Focusing `timbre-save-custom-name` and pressing `Space`, `Control+z`, `a`, `c`, `g` produces **0** transport toggles, **0** score mutations, and **0** undo events. Pressing `Enter` inside `timbre-save-custom-name` triggers custom preset save.

**`FIX-AC7-02` — Native Slider & Select Shortcut Guard (`EditorShell.handleKeyDown`):**
- When focus rests on `<input type="range">` or `<select>` inside `Canvas` scope:
  - `ArrowLeft`, `ArrowRight`, `ArrowUp`, `ArrowDown`, `Home`, `End`, `PageUp`, `PageDown`, `Enter`, and printable pitch keys (`a`–`g`) are **not** intercepted (native slider stepping / dropdown selection works).
  - Unmodified `Space` **is** forwarded to toggle play/pause.
  - `Cmd/Ctrl + Z`, `Cmd/Ctrl + Y`, and `Cmd/Ctrl + K` **are** forwarded to undo, redo, and Command Palette.
- When focus rests on a `<button>`, unmodified `Enter` activates the button natively.

**`FIX-AC7-03` — `Escape` Close & Canvas Focus Restoration:**
- Opening `timbre-panel`, focusing any control inside it, and pressing `Escape` closes the drawer (`timbre-panel` hidden, `timbre-trigger` `aria-expanded="false"`) and restores `document.activeElement` to `.jiwa-sheet`.

**Oracle Command:**
```bash
npm --prefix web run test -- editor/timbre.test.ts && npm --prefix web run test:e2e -- ac06-chrome-detox-focus.spec.ts ac27-customizable-playback-timbre.spec.ts
```

---

### AC-8 — Dedicated Editor Unit Suite & Typecheck Gate (`editor-timbre-ui-e2e`)

**`FIX-AC8-01` — Required Test Coverage in `web/src/editor/timbre.test.ts`:**
- `web/src/editor/timbre.test.ts` exists and asserts:
  1. 14-preset catalog parity against `BUILTIN_TIMBRE_PRESETS` and zero cross-imports from `../../playback/`.
  2. Inclusive integer bounds, float rounding, name trimming, slugging, and invalid-name rejection.
  3. `basePresetId` unwrapping from default, built-in, and chained custom presets.
  4. Deduplication (explicit-zero preservation, no-op suppression, 3-step Check 11 undo count).
  5. `EditorSession` timbre transitions, `CanMutateTimbreSpec` matrix, dual-posture hot-swap without stopping transport, zero Verovio re-render on `origin === "timbre"`, and `FakePlayback.lastAuditionTimbre`.
  6. `TimbreStorageAdapter` persistence under `jiwa.customTimbres.v1`, corrupt-JSON / non-array / quota error resilience.
  7. Atomic `BatchCommand([SaveCustomTimbre, SetPartTimbre])` rehydration, non-dirty mount hydration, deletion of AST-present & `localStorage`-only presets, and undo preservation of `hydratedCustomTimbreIds`.
  8. `TimbrePanelView` DOM hooks, `<output>` readouts, read-only disabling, and Command Palette integration.
  9. `DomFocusAdapter.isEditingTextInput` classification table (`text`/`textarea`/`contentEditable` -> `true`; `range`/`select`/`button` -> `false`).

**`FIX-AC8-02` — Zero-Error Typecheck & Full Vitest Run:**
- Both `npm --prefix web run typecheck` and `npm --prefix web run test` exit `0` with zero errors.

**Oracle Command:**
```bash
test -f web/src/editor/timbre.test.ts && npm --prefix web run typecheck && npm --prefix web run test
```

---

### AC-9 — Playwright E2E Suite & Zero-Regression Guard (`editor-timbre-ui-e2e`)

**`FIX-AC9-01` — `web/e2e/ac27-customizable-playback-timbre.spec.ts` Required Scenarios:**
1. **Check 11 flow (Arrange):** Load Demo -> open Timbre drawer -> capture initial preset -> select `"flute"` -> set `timbre-slider-brightness` to `"85"` (`input` + `change`) -> set `timbre-slider-vibrato-depth` to `"15"` (`input` + `change`) -> focus `.jiwa-sheet` -> press `Space`, wait `250ms`, press `Space` -> press `Control+z` up to `4` times -> assert preset reverts to initial value.
2. **Check 12 flow (Reload persistence + post-reload select + delete):** Save `"Warm Rehearsal"` -> verify `"custom:warm-rehearsal"` option present -> select it -> reload page & reopen Demo -> verify `"Warm Rehearsal"` persists in dropdown -> select it on clean reloaded Demo (exercises `BatchCommand` rehydration) -> delete it -> reload again -> verify it is gone.
3. **Dual-posture live hot-swap:** In both `Arrange` and `Rehearse`, change preset/slider while playing and assert transport stays playing without error.
4. **Reset button:** Click `timbre-reset-btn` and assert part reverts to role default.
5. **Focus isolation:** Type `Space` and `Control+z` inside `timbre-save-custom-name` (assert zero transport/undo change); focus a slider and press `Space` (assert playback toggles).
6. **Desktop & mobile geometry:** Assert `.jiwa-header` height `<= 40px`, `.jiwa-header-control <= 6`, `[data-control-group="transport"] button === 1`, and `390x844` layout intact.

**`FIX-AC9-02` — Zero-Regression Peer E2E Specs:**
- All six peer specs pass unmodified: `ac06-chrome-detox-focus.spec.ts`, `ac11-playback-sync.spec.ts`, `ac14-hot-edit-playing.spec.ts`, `ac15-rehearse-spotlight-stage.spec.ts`, `ac17-rehearsal-link-mobile.spec.ts`, `ac26-ensemble-instruments-transposition.spec.ts`.

**`FIX-AC9-03` — Zero Runtime Error Gate:**
- Across every spec in `FIX-AC9-01` and `FIX-AC9-02`, listeners record `0` `pageerror` events, `0` `console.error` messages, and `0` HTTP responses with status `>= 400`.

**Oracle Command:**
```bash
npm --prefix web run test:e2e -- ac06-chrome-detox-focus.spec.ts ac11-playback-sync.spec.ts ac14-hot-edit-playing.spec.ts ac15-rehearse-spotlight-stage.spec.ts ac17-rehearsal-link-mobile.spec.ts ac26-ensemble-instruments-transposition.spec.ts ac27-customizable-playback-timbre.spec.ts
```

---

### AC-10 — Frozen Goal Oracle & Protected-Path Proof Gate (Both Domains)

**`FIX-AC10-01` — Complete `12/12` Goal Oracle Certification:**
- `./scripts/goal-timbre-oracle.sh` exits `0` and prints:
  - `BIZWF_ORACLE_METRIC=100.00` (or `100.0`)
  - `TIMBRE_SUMMARY: checks=12/12 threshold_ok=True`
- All 4 previously red checks turn green:
  - `check:web-typecheck-and-unit-tests` (Check 8)
  - `check:web-editor-timbre-controls` (Check 10)
  - `check:web-e2e-timbre-controls-playback` (Check 11)
  - `check:web-e2e-timbre-custom-preset-persistence` (Check 12)
- All 8 prior checks remain green (zero regressions).

**`FIX-AC10-02` — Zero Diff on Forbidden & Protected Paths:**
- `git diff --name-only` (against branch base) returns empty output for all of:
  - `pkg/core`
  - `cmd`
  - `web/src/contracts`
  - `web/src/playback`
  - `scripts/goal-timbre-oracle.sh`
  - `scripts/goal-verify.sh`
  - `testdata/corpus`
  - `docs/ontology.cue`
  - `.bizwf/goals`
  - `.github/workflows`
  - `Makefile`
  - `go.mod`
  - `go.sum`

**Oracle Command:**
```bash
./scripts/goal-timbre-oracle.sh && test -z "$(git diff --name-only -- pkg/core cmd web/src/contracts web/src/playback scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum)"
```

---

## 3. SEiT Execution Runbook (Single-Pass Verification)

```bash
# 1. Domain purity, 500-LOC ratchet, typecheck & full Vitest unit suite
test -f web/src/editor/timbre.test.ts \
  && test "$(wc -l < web/src/editor/domain/editorSession.ts)" -le 500 \
  && test "$(wc -l < web/src/editor/domain/timbrePolicy.ts)" -le 500 \
  && npm --prefix web run typecheck \
  && npm --prefix web run test

# 2. Dedicated AC-27 Playwright E2E + zero-regression peer suite
npm --prefix web run test:e2e -- \
  ac06-chrome-detox-focus.spec.ts \
  ac11-playback-sync.spec.ts \
  ac14-hot-edit-playing.spec.ts \
  ac15-rehearse-spotlight-stage.spec.ts \
  ac17-rehearsal-link-mobile.spec.ts \
  ac26-ensemble-instruments-transposition.spec.ts \
  ac27-customizable-playback-timbre.spec.ts

# 3. Frozen goal oracle (expect 12/12, BIZWF_ORACLE_METRIC=100.0, threshold_ok=True)
./scripts/goal-timbre-oracle.sh

# 4. Protected-path zero-diff verification (expect empty output)
git diff --name-only -- pkg/core cmd web/src/contracts web/src/playback scripts/goal-timbre-oracle.sh scripts/goal-verify.sh testdata/corpus docs/ontology.cue .bizwf/goals .github/workflows Makefile go.mod go.sum
```
