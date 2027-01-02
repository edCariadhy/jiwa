# 05a. TRD II — Domain & Essential Complexity Design (`sound-engine-ui-and-e2e`)

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 5 of 5 — Final)  
> **Bounded Domain:** `sound-engine-ui-and-e2e` *(single cohesive wave, 2 ordered internal implementation phases)*  
> **Upstream Gates Verified:** `01-destination-document.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `02b-epic-prd.md` (`approved_by: goal-charter:pluggable-acoustic-soundbanks-and-dynamic-loudness`), `03c-test-fixtures.md` (`approved_by: qa-agent`), `04a-trd-i-c4.md` (`approved_by: human`; `04b-arch-amendment.md` not required)  
> **Owner:** `tech-lead-domain` (`sound-engine-ui-and-e2e`)  
> **State Diagram:** `state_diagram_needed: true` *(paired [05a-sound-engine-ui-and-e2e-state.excalidraw](../../diagrams/05a-sound-engine-ui-and-e2e-state.excalidraw) + `.excalidraw.svg`)*  
> **Ontology Law:** `docs/ontology.cue` (read-only law — `web_editor` has `allowed_imports: ["web_contracts"]`; zero imports from `web/src/playback/**`; zero edits to `docs/ontology.cue`, `web/src/editor/domain/ports.ts`, `web/src/playback/**`, `web/src/contracts/**`, `pkg/core/**`, or `web/public/audio/**`)  
> **Exclusive Write Scope:** `web/src/editor/adapters/editorSoundEnginePort.ts`, `web/src/editor/adapters/timbreSoundEngineSection.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/vite.config.ts`, `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/e2e/pluggable-sound-engines.spec.ts`  
> **Frozen / Forbidden Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## In Three Sentences

All four playback engines (`fast-offline`, `studio-samples`, `cc0-acoustic`, `soundfont`) are already live in `web_playback`, yet musicians only see a legacy two-option quality dropdown in the Playback Timbre drawer. This design isolates generation-fenced engine switching, `.sf2`/`.sf3` file specification, drag-depth handling, and status projection in pure zero-DOM units inside a lazy `timbre` chunk module while wiring segregated consumer-owned structural ports across `LazyStudioPanels`, `EditorShell`, and `main.ts`. Musicians gain instant four-engine switching, private local SoundFont drop/clear, and resilient HTTP `503` / `?audio=synth` feedback while lifting the soundbanks oracle from `75.00%` (`6/8`) to `100.00%` (`8/8`).

## At-a-Glance Snapshot

| Dimension | Domain Design Decision |
| :--- | :--- |
| **Segregated Structural Ports** | Type-only `editorSoundEnginePort.ts` (`~105` LOC, `0 B` JS): `EditorSoundEngineSwitchPort` (`4` methods) + `EditorLocalSoundFontPort` (`3` methods) -> `EditorSoundEnginePort`; `ports.ts` untouched at `15` interfaces |
| **Pure UI State & View Model** | `SoundEngineUiStateMachine`, `LocalSoundFontFileSpec`, `SoundEnginePreferenceVO`, and `SoundEngineStatusViewModel` inside `timbreSoundEngineSection.ts` (`<= 380` LOC, zero DOM in core classes) |
| **Lazy Chunk Isolation** | `TIMBRE_RE` in `web/vite.config.ts` routes both `timbrePanelView` and `timbreSoundEngineSection` into `timbre-*.js`; `main.ts` has `0` forbidden tokens and `< 1 KB` entry impact |
| **Gesture Unlock & Cleanup** | `LazyStudioPanels` invokes `pbCtrl.unlock()` synchronously before engine switch/load, keeps `TimbrePanelHandle.syncSoundEngineStatus?` optional, and unsubscribes once on `dispose()` |
| **Coexistence & Responsive CSS** | Preserves `playback-quality-select` and read-only `#s=` parity; 2x2 CSS grid + ellipsis truncation + wrapping status fits `300px` drawer and `390x844` mobile with `0 px` overflow |
| **Offline Chromium E2E & Oracle** | `web/e2e/pluggable-sound-engines.spec.ts` with valid `SoundbankManifest`, decodable synthetic PCM WAV, in-memory RIFF/`sfbk` `.sf2`, strict HTTP `503` error collector -> `8/8` (`100.00%`) |

---

## Worked Example (Cold Boot, 4-Engine Switch, HTTP 503 Fallback, Local `.sf2` Drop & `?audio=synth` Lock)

Trace choirmaster Raka rehearsing `Abide With Me (Demo)`:

1. **Zero-Fetch Cold Boot (`0` Soundbank Requests):** Raka clicks `Abide With Me (Demo)`. `main.ts` passes `pbSoundEngine: playback` alongside `pbQuality: playback` into `EditorShell`, which threads it to `LazyStudioPanels`. `timbre-*.js`, `cc0-acoustic-*.js`, and `soundfont-*.js` stay unloaded and `0` requests touch `**/jiwa-soundbanks/**`.
2. **Open Lazy Timbre Drawer (`0` Fetches):** Raka opens Playback Timbre. `SingleFlightSlot("timbrePanel")` dynamically imports `timbre-*.js`, calls `mountTimbre(view)`, syncs initial `getSoundEngineStatus()` and `getLocalSoundFont()`, subscribes to `onSoundEngineStatus`, and reads `jiwa.soundEngine.v1` passively into `data-saved-engine` without triggering any switch or network request.
3. **Gesture-Unlocked 4-Engine Switch During Playback:** Raka presses Play and clicks `CC0 Acoustic`. `LazyStudioPanels` invokes `pbCtrl.unlock()` synchronously inside the click handler before awaiting `pbSoundEngine.setSoundEngine("cc0-acoustic")`. `SoundEngineUiStateMachine` bumps `requestGen`, marks `sound-engine-mode-cc0-acoustic` with `data-loading="true"`, projects streaming download progress into `soundbank-status`, persists `"cc0-acoustic"` to `jiwa.soundEngine.v1` on `ok === true`, pulls fresh status + local metadata, and keeps `playback-quality-select` synced to `"fast-offline"`.
4. **Resilient HTTP `503` Fallback & `?audio=synth` Lock:** If `**/jiwa-soundbanks/**` returns HTTP `503` or the URL contains `?audio=synth`, `SoundEngineUiStateMachine` keeps `fast-offline` active (`aria-pressed="true"`), surfaces `data-fallback-reason` (`"http-error"` / `"offline"` / `"force-synth-locked"`) with readable copy in `soundbank-status`, leaves `localStorage` untouched, and keeps audio running with `0` uncaught errors.
5. **Private Local `.sf2` Drop, Reject & Clear:** Raka drops `test-choir.sf2` onto `soundfont-dropzone`. `LocalSoundFontFileSpec` verifies `/\.(sf2|sf3)$/i` and `1 B .. 128 MiB` pre-read; `fileInput.value` resets to `""` in `finally`; `pbCtrl.unlock()` runs before `loadLocalSoundFont(buf, name)`. On success, `soundfont-local-meta` shows truncated filename, `SF2`, preset count, and size, and `soundfont-local-clear-btn` appears. Dropping corrupt bytes surfaces a clear notice while preserving current audio; clicking Clear removes the local copy and pulls fresh status + metadata immediately.

---

## 1. First-Principles Domain Invariants

Before naming any DOM element, CSS selector, or Playwright route, the `sound-engine-ui-and-e2e` domain is governed by three formal state machines (`SD-1`, `SD-2`, `SD-3`) and eight irreducible domain invariants:

```text
SD-1 (UI Engine Switcher):     UiState   x (ClickMode | PushStatus | SwitchSettled | SyncQuality)       -> UiState' U Notice
SD-2 (Local SF2/SF3 Dropzone): DropState x (DragEnter | DragLeave | PickOrDropFile | LoadSettled | Clear) -> DropState' U ValidationError
SD-3 (Lazy Timbre Slot):       SlotState x (DemandOpen | ChunkLoaded | StatusPush | Remount | Dispose)   -> SlotState'
```

![Layer-3 Domain & Adapter State Machines](../../diagrams/05a-sound-engine-ui-and-e2e-state.excalidraw.svg)

*Canonical editable Excalidraw source: [05a-sound-engine-ui-and-e2e-state.excalidraw](../../diagrams/05a-sound-engine-ui-and-e2e-state.excalidraw)*

### 1.1 Irreducible Domain Truths

1. **Strict `web_editor` ↛ `web_playback` Firewall & `15`-Interface Port Cap (`AC-1`, `docs/ontology.cue`):**
   - No file under `web/src/editor/**` may import runtime modules or types from `web/src/playback/**`.
   - `web/src/editor/domain/ports.ts` MUST remain untouched with **exactly `15`** `export interface` declarations.
   - `web/src/main.ts` MUST contain **zero** case-insensitive matches for `soundfont`, `cc0Acoustic`, or `cc0-acoustic` (including inside comments).
2. **Zero Cold-Boot I/O & Isolated Lazy `"timbre"` Chunk (`AC-4`, `AC-9`, `AC-11`):**
   - Booting the app or opening Playback Timbre (even with a pre-seeded `jiwa.soundEngine.v1` value in `localStorage`) MUST issue **0** requests to `**/jiwa-soundbanks/**` and **0** automatic `setSoundEngine()` calls.
   - Both `timbrePanelView.ts` and `timbreSoundEngineSection.ts` MUST compile into the isolated lazy `timbre-*.js` chunk via `TIMBRE_RE` in `web/vite.config.ts`; `web/dist/assets/index-*.js` MUST stay `<= 160 KB` (`163,840 B`) raw and `<= 60 KB` (`61,440 B`) gzipped across `>= 4` chunks.
3. **Synchronous Gesture-Time `AudioContext` Unlock (`AC-2`):**
   - `Cc0AcousticEngine.activate()` and `SoundfontEngine.activate()` require a live `AudioContext` when decoding sample zones. Therefore `LazyStudioPanels`'s `onSelectSoundEngine` and `onLoadLocalSoundFont` callbacks MUST call `this.deps.pbCtrl.unlock()` **synchronously before** awaiting `pbSoundEngine.setSoundEngine(...)` or `pbSoundEngine.loadLocalSoundFont(...)`.
4. **Monotonic Request Generation Fencing & Post-Settlement Pull Sync (`AC-3`, `AC-5`):**
   - Every user-initiated mode click, local file pick/drop, or clear action increments a monotonic `requestGen` counter inside `SoundEngineUiStateMachine`. Any async continuation (`file.arrayBuffer()`, `setSoundEngine()`, `loadLocalSoundFont()`, `clearLocalSoundFont()`) whose captured `gen !== state.requestGen` MUST be discarded without mutating UI state or `localStorage`.
   - Because `WebAudioPlayer.clearLocalSoundFont()` (when another engine is active) and rejected `loadLocalSoundFont()` calls do not emit `onSoundEngineStatus`, the section adapter MUST pull `getSoundEngineStatus()` and `getLocalSoundFont()` after each async operation settles (guarded by `gen === state.requestGen`).
5. **Pre-Read Local SoundFont File Specification & Input Reset (`AC-5`):**
   - Before invoking `file.arrayBuffer()` or `loadLocalSoundFont()`, `LocalSoundFontFileSpec.validate(file)` MUST enforce: non-null file, extension matching `/\.(sf2|sf3)$/i`, `size > 0`, and `size <= 134_217_728` (`128 MiB`, strict `<=` so exact `128 MiB` passes and `128 MiB + 1 B` fails).
   - `fileInput.value = ""` MUST execute inside `finally` on every file-input change so re-selecting the identical filename after clearing always triggers `change`.
   - Drag hover state MUST use a non-negative `dragDepth` counter (`dragenter -> +1`, `dragleave -> max(0, -1)`, `drop -> 0`) so hovering over nested children inside `soundfont-dropzone` never flickers `.is-dragover`.
6. **Interactive `?audio=synth` Lock Dominance & Fallback Surface (`AC-4`, `AC-5`, `AC-10`):**
   - Mode buttons and the file dropzone remain clickable under `?audio=synth`. When `setSoundEngine` returns `reason: "force-synth-locked"` OR `loadLocalSoundFont` returns `reason: "force-synth-locked"`, `sound-engine-mode-fast-offline` MUST remain `aria-pressed="true"`, `soundbank-status` MUST surface `data-fallback-reason="force-synth-locked"` and a readable lock explanation, and `jiwa.soundEngine.v1` MUST NOT be overwritten.
7. **Backward Compatibility, Read-Only `#s=` Parity & Native Keyboard Controls (`AC-2`, `AC-3`, `AC-6`):**
   - `TimbrePanelHandle.syncSoundEngineStatus?` MUST stay optional so legacy mock handles in `lazyStudioPanels.test.ts` continue compiling and passing unchanged.
   - `[data-testid="playback-quality-select"]` MUST remain mounted whenever quality callbacks are supplied (and omitted when absent), synchronized with `fast-offline` / `studio-samples`.
   - All 4 mode buttons, pick button, and clear button MUST be native `<button type="button">` elements (never `div[role="button"]`) so `NativeControlKeyGuard` preserves Space-to-play, Enter-to-activate, and Escape-to-close-drawer.
   - Under read-only `#s=` links (`readOnlyHashLock === true`), all sound engine controls and `playback-quality-select` stay enabled while score timbre sliders and preset editors stay disabled.
8. **Pure Domain Storage Firewall & Idempotent Disposal (`AC-2`, `AC-4`):**
   - Zero `localStorage` tokens may appear under `web/src/editor/domain/*.ts` (enforced by `timbre.test.ts`). `jiwa.soundEngine.v1` access lives exclusively inside a `try/catch`-wrapped storage adapter in `timbreSoundEngineSection.ts`.
   - `LazyStudioPanels.mountTimbre()` MUST unsubscribe any prior `pbSoundEngineUnsub` before re-subscribing, and `LazyStudioPanels.dispose()` MUST call `pbSoundEngineUnsub` once and null it so double-dispose is idempotent.

---

## 2. Essential Complexity (Pure Domain Core)

### 2.1 Zero-DOM Pure Core Inside the Lazy Timbre Chunk

To respect both the zero-`localStorage` domain guard (`web/src/editor/domain/*.ts`) and the entry bundle ceiling (`index-*.js <= 160 KB`), all pure presentation logic, file validation, preference normalization, and state transitions live in zero-DOM classes inside `web/src/editor/adapters/timbreSoundEngineSection.ts` (routed into lazy `timbre-*.js` by `TIMBRE_RE`):

| Pure Unit | Kind | Responsibility & Methods |
| :--- | :--- | :--- |
| **`LocalSoundFontFileSpec`** | `Specification<LocalSoundFontFileLike>` | Pure pre-read validation (`validate(file)`, `isSupportedExtension(name)`, `formatBytes(bytes)`) enforcing `/\.(sf2\|sf3)$/i` and `1 B .. 128 MiB` |
| **`SoundEnginePreferenceVO`** | Value Object | Immutable validated engine ID (`parse(raw)`, `engineId()`, `isValid(raw)`) guarding `jiwa.soundEngine.v1` against corrupt/arbitrary storage values |
| **`SoundEngineUiStateMachine`** | Pure Reducer / Aggregate | Owns `(status, localMeta, savedEngine, localNotice, pendingMode, dragDepth, requestGen)` with pure transition commands (`beginModeSwitch`, `settleModeSwitch`, `beginLocalLoad`, `settleLocalLoad`, `beginLocalClear`, `settleLocalClear`, `applyStatusPush`, `dragEnter`, `dragLeave`, `resetDrag`, `recordPreReadError`) |
| **`SoundEngineStatusViewModel`** | Value Object | Immutable frozen projection (`fromState(state)`, `buttonState(id)`, `statusAttributes()`, `localMetaText()`, `hasLocalBank()`) with zero DOM references |

### 2.2 Pure Pre-Read Specification (`LocalSoundFontFileSpec`)

```ts
export const MAX_LOCAL_SOUNDFONT_BYTES = 128 * 1024 * 1024; // 134,217,728 B
const SOUNDFONT_EXT_RE = /\.(sf2|sf3)$/i;

export interface LocalSoundFontFileLike {
  readonly name: string;
  readonly size: number;
}

export type LocalSoundFontValidationResult =
  | { readonly ok: true; readonly name: string; readonly size: number; readonly format: "sf2" | "sf3" }
  | { readonly ok: false; readonly code: "missing-file" | "unsupported-extension" | "empty-file" | "size-limit-exceeded"; readonly message: string };
```

- **Exact boundary rules:**
  - `file == null` -> `{ ok: false, code: "missing-file", message: "No SoundFont file selected." }`
  - `!SOUNDFONT_EXT_RE.test(file.name.trim())` -> `{ ok: false, code: "unsupported-extension", message: "Unsupported file type. Choose a .sf2 or .sf3 SoundFont file." }`
  - `!Number.isFinite(file.size) || file.size <= 0` -> `{ ok: false, code: "empty-file", message: "Selected SoundFont file is empty (0 B)." }`
  - `file.size > MAX_LOCAL_SOUNDFONT_BYTES` (strict `>`) -> `{ ok: false, code: "size-limit-exceeded", message: "SoundFont file exceeds the 128 MiB limit." }`
  - Otherwise -> `{ ok: true, name: file.name, size: file.size, format: file.name.trim().toLowerCase().endsWith(".sf3") ? "sf3" : "sf2" }`.

### 2.3 Pure State Machine (`SoundEngineUiStateMachine`)

All mutable UI coordination state is encapsulated inside `SoundEngineUiStateMachine` so neither DOM handlers nor async callbacks can mutate raw fields or violate generation fencing:

```ts
export interface SoundEngineLocalNotice {
  readonly kind: "error" | "info";
  readonly message: string;
  readonly fallbackReason?: EditorSoundEngineFallbackReason;
}

export interface SoundEngineUiSnapshot {
  readonly status: EditorSoundEngineStatus;
  readonly localMeta: EditorLocalSoundFontMetadata | null;
  readonly savedEngine: EditorSoundEngineId | null;
  readonly localNotice: SoundEngineLocalNotice | null;
  readonly pendingMode: EditorSoundEngineId | null;
  readonly dragDepth: number;
  readonly requestGen: number;
}
```

- **Key transitions (`State_t x Command -> State_{t+1}`):**
  - `beginModeSwitch(id)`: increments `requestGen`, sets `pendingMode = id`, clears `localNotice`, returns captured `gen`.
  - `settleModeSwitch(gen, id, result, pulledStatus, pulledLocalMeta)`:
    - If `gen !== this.requestGen`: **no-op**, returns `{ accepted: false, shouldPersist: false }`.
    - Clears `pendingMode`, replaces `status = pulledStatus`, `localMeta = pulledLocalMeta`.
    - If `result.ok`: sets `savedEngine = result.activeEngineId`, clears `localNotice`, returns `{ accepted: true, shouldPersist: true, persistEngineId: result.activeEngineId }`.
    - If `!result.ok`: preserves `savedEngine` untouched; if `pulledStatus.phase !== "fallback"` and `result.reason !== "cancelled"`, records `localNotice` with `fallbackReason: result.reason` and `message: result.detail`; returns `{ accepted: true, shouldPersist: false }`.
  - `beginLocalLoad()`: increments `requestGen`, sets `pendingMode = "soundfont"`, clears `localNotice`, resets `dragDepth = 0`, returns captured `gen`.
  - `settleLocalLoad(gen, result, pulledStatus, pulledLocalMeta)`:
    - If `gen !== this.requestGen`: **no-op**, returns `{ accepted: false, shouldPersist: false }`.
    - Clears `pendingMode`, updates `status = pulledStatus`, `localMeta = pulledLocalMeta`.
    - If `result.ok`:
      - If `result.activation && !result.activation.ok`: records notice with `fallbackReason: result.activation.reason`, leaves `savedEngine` untouched, returns `{ accepted: true, shouldPersist: false }`.
      - Otherwise sets `savedEngine = "soundfont"`, clears `localNotice`, returns `{ accepted: true, shouldPersist: true, persistEngineId: "soundfont" }`.
    - If `!result.ok`:
      - Preserves `savedEngine` untouched.
      - Records `localNotice = { kind: "error", message: result.detail, fallbackReason: result.reason === "force-synth-locked" ? "force-synth-locked" : undefined }`.
      - Returns `{ accepted: true, shouldPersist: false }`.
  - `beginLocalClear()` / `settleLocalClear(gen, result, pulledStatus, pulledLocalMeta)`:
    - Increments `requestGen`, fences stale continuations, pulls fresh `status` and `localMeta`, surfaces notice only on `result.ok === false` or failed re-activation (`fallbackReason`), and never writes `localStorage`.
  - `applyStatusPush(status, localMeta)`:
    - Updates `status` and `localMeta`. Clears `pendingMode` when `status.phase !== "loading"`. Clears stale error `localNotice` when `status.phase === "ready"` or `status.phase === "loading"`.
  - `recordPreReadError(message)`:
    - Resets `dragDepth = 0`, sets `localNotice = { kind: "error", message }` without bumping `pendingMode` or touching `savedEngine`.
  - `dragEnter()` / `dragLeave()` / `resetDrag()`:
    - Maintains `dragDepth >= 0` (`isDragOver = dragDepth > 0`).

### 2.4 Pure Status View Model (`SoundEngineStatusViewModel`)

Projects `SoundEngineUiSnapshot` into deterministic, test-friendly DOM properties and accessible copy:

- **Engine Display Labels:** `"fast-offline" -> "Fast Offline"`, `"studio-samples" -> "Studio Samples"`, `"cc0-acoustic" -> "CC0 Acoustic"`, `"soundfont" -> "SoundFont"`.
- **Button State (`buttonState(id)`):**
  - `active`: `status.activeEngineId === id` (`aria-pressed="true"`, `data-active="true"`).
  - `loading`: `(status.phase === "loading" && status.requestedEngineId === id) || pendingMode === id` (`data-loading="true"`).
- **Status Banner Attributes (`statusAttributes()`):**
  - `data-engine`: `status.activeEngineId`
  - `data-phase`: `localNotice?.fallbackReason === "force-synth-locked" ? "fallback" : status.phase`
  - `data-fallback-reason`: `localNotice?.fallbackReason ?? status.fallbackReason ?? null` (attribute removed when `null`)
  - `data-saved-engine`: `savedEngine ?? null` (attribute removed when `null`)
- **Status Banner Copy (`statusText`):**
  1. If `localNotice` is present: displays `localNotice.message` (prefixed with active engine context when fallback/synth-locked, e.g. `"Fast Offline (locked: Locked to offline synth by configuration)"` or `"Local SoundFont error: ..."`).
  2. Else if `status.phase === "loading"`: displays `"Loading <RequestedLabel>..."` with progress suffix (`" 42%"` when `progress.fraction !== null`, or `" (1.2 MB)"` when `totalBytes === null` and `loadedBytes > 0`).
  3. Else if `status.phase === "fallback"`: displays `"Fallback to <ActiveLabel>: <humanFallbackReason><detail>"` so HTTP `503`, offline, timeout, invalid manifest, and `?audio=synth` lock are unmistakable.
  4. Else (`idle` / `ready`): displays `"Active: <ActiveLabel>"`, appending `" — Local: <name>"` when `activeEngineId === "soundfont"` and `localMeta !== null`, and appending `" (Saved: <SavedLabel>)"` when `savedEngine !== null && savedEngine !== status.activeEngineId`.
- **Local Metadata (`localMetaText()` & `hasLocalBank()`):**
  - When `localMeta !== null`: `"<name> · <SF2|SF3> · <presetCount> preset(s) · <formattedBytes>"` and `hasLocalBank() === true`.
  - When `localMeta === null`: `"No local SoundFont loaded (private in browser)"` and `hasLocalBank() === false` (clear button hidden).

---

## 3. Accidental Complexity (Adapters / Infrastructure)

### 3.1 Adapter Module Map & File-Size Budgets (`coding-ontology/v1`)

| File Path | Action | Budget (`<= 500` LOC) | Responsibility |
| :--- | :---: | :---: | :--- |
| `web/src/editor/adapters/editorSoundEnginePort.ts` | Create | `~110` LOC (`0 B` JS) | Type-only segregated structural ports (`EditorPlaybackQualityPort`, `EditorSoundEngineSwitchPort`, `EditorLocalSoundFontPort`, `EditorSoundEnginePort`) |
| `web/src/editor/adapters/timbreSoundEngineSection.ts` | Create | `~360` LOC | Pure core (`LocalSoundFontFileSpec`, `SoundEnginePreferenceVO`, `SoundEngineUiStateMachine`, `SoundEngineStatusViewModel`) + `BrowserSoundEnginePreferenceStore` + `TimbreSoundEngineSectionView` DOM adapter |
| `web/src/editor/adapters/timbrePanelView.ts` | Modify | `<= 495` LOC | Re-export quality types from `./editorSoundEnginePort`, wire optional `TimbreSoundEngineCallbacks` & `TimbreSoundEngineSectionView`, keep `playback-quality-select` & read-only `#s=` parity |
| `web/src/editor/adapters/lazyStudioPanels.ts` | Modify | `<= 495` LOC | Re-export port types from `./editorSoundEnginePort`, add `pbSoundEngine?: EditorSoundEnginePort`, optional `syncSoundEngineStatus?`, sync `pbCtrl.unlock()`, subscribe & idempotent `dispose()` |
| `web/src/editor/adapters/editorShell.ts` | Modify | `+3` lines | Add `pbSoundEngine?: EditorSoundEnginePort` to `EditorShellDeps` and forward to `LazyStudioPanels` |
| `web/src/main.ts` | Modify | `+1` line | Pass `pbSoundEngine: playback` into `new EditorShell(...)` (`0` forbidden tokens) |
| `web/src/styles/editor.css` | Modify | `+~95` lines | 2x2 `.jiwa-sound-engine-grid`, active/loading button states, `.jiwa-soundfont-dropzone` + `.is-dragover`, truncated `.jiwa-soundfont-meta`, wrapping `.jiwa-soundbank-status`, mobile `@media (max-width: 767px)` touch target |
| `web/vite.config.ts` | Modify | `1` line | Update `TIMBRE_RE` to `/\/src\/editor\/adapters\/(timbrePanelView|timbreSoundEngineSection)(\.|$)/` |
| `web/e2e/pluggable-sound-engines.spec.ts` | Create | `~320` LOC | Deterministic offline Chromium E2E suite covering all 5 journeys in `04a` Section 5.3 |

### 3.2 Critical Runtime & E2E Adapter Details (Empirically Verified Against Live Code)

1. **`BrowserSoundEnginePreferenceStore` (`timbreSoundEngineSection.ts`):**
   - Wraps `globalThis.localStorage?.getItem(SOUND_ENGINE_STORAGE_KEY)` and `setItem(...)` inside `try/catch` so `SecurityError` in private browsing never throws.
   - `read()` validates via `SoundEnginePreferenceVO.parse(...)`, returning `null` on missing, invalid, or throwing storage.
   - `write(id)` is called **only** when `SoundEngineUiStateMachine` settles with `shouldPersist === true`.
2. **File Input & Dropzone Wiring (`TimbreSoundEngineSectionView`):**
   - `<input type="file" accept=".sf2,.sf3" data-testid="soundfont-local-file-input" aria-label="Load local SF2 or SF3 SoundFont">` sits inside `soundfont-dropzone` (visually hidden with `.jiwa-sr-only` or compact input styling so Playwright `setInputFiles` works directly without visibility issues, while `soundfont-local-pick-btn` triggers `fileInput.click()`).
   - `fileInput.addEventListener("change", () => { void this.handleFileSelection(fileInput.files?.[0] ?? null, true); })` resets `this.fileInput.value = ""` inside `finally`.
   - `dropzone` attaches `dragenter`, `dragover` (`ev.preventDefault()`), `dragleave`, and `drop` (`ev.preventDefault()`, passes `ev.dataTransfer?.files?.[0] ?? null`).
3. **Exact Offline Playwright E2E Fixtures (`web/e2e/pluggable-sound-engines.spec.ts`):**
   - **Valid `SoundbankManifest` (`cc0/manifest.json`):** `SoundbankManifestSpecification.parseAndFreeze` (`web/src/playback/core/soundbankManifest.ts`) strictly requires `schemaVersion: "1.0"`, `engineId: "cc0-acoustic"`, `packId: "e2e-cc0-choir"`, `license: "CC0-1.0"`, `totalBytes` **strictly equal** to the sum of `assets[i].bytes`, and `>= 1` playable asset with `id`, `path`, `bytes`, `format: "wav"`, `mime: "audio/wav"`, `family: "choir"`, and integer `rootMidi: 60` (`minMidi: 0, maxMidi: 127, minVelocity: 0, maxVelocity: 127`).
   - **Decodable Synthetic PCM WAV Buffer:** Real Chromium `AudioContext.decodeAudioData()` rejects 0-frame WAVs (`dataSize = 0`). Synthesize a valid 16-bit mono PCM WAV buffer with e.g. `4410` samples (`0.1 s` @ `44100 Hz`, `8820` data bytes, total `8864` bytes) containing a low-amplitude `440 Hz` sine wave so `Cc0AcousticEngine` decodes and schedules notes with zero errors! Set `assets[0].bytes = wavBytes.byteLength` and `totalBytes = wavBytes.byteLength`.
   - **Valid SoundFont Manifest (`soundfont/manifest.json`) & In-Memory RIFF/`sfbk` `.sf2` Builder:** Build a minimal valid RIFF/`sfbk` SF2 `Buffer` programmatically in-memory (matching `soundfontParser.test.ts`: `INFO` with `ifil=2.1` + `INAM`, `sdta/smpl` with `1024` 16-bit PCM frames, `pdta` with `phdr` preset `52` Choir Aah + `EOP`, `pbag`, `pgen` oper `41 -> 0`, `inst` + `EOI`, `ibag`, `igen` oper `53 -> 0`, `shdr` + `EOS`), and fulfill both `**/jiwa-soundbanks/soundfont/manifest.json` (`engineId: "soundfont"`, `format: "sf2"`, exact `totalBytes === sf2Buf.byteLength`) and `**/jiwa-soundbanks/soundfont/choir.sf2` for the hosted SoundFont switch test, as well as passing it to `setInputFiles({ name: "test-choir.sf2", mimeType: "application/octet-stream", buffer: sf2Buf })` for local drop testing!
   - **LIFO Route Ordering & Scoped HTTP `503` Error Collector:**
     - Register `page.route("**/jiwa-soundbanks/**", ...)` **after** `attachOfflineGuard(page)` so Playwright's LIFO matching intercepts soundbank URLs cleanly before the catch-all offline guard.
     - For the HTTP `503` / offline fallback scenario, use a dedicated error collector that fails on **every** `pageerror` and **every** `console.error` **except** Chromium's built-in `Failed to load resource` message for the intentionally failed `503` `jiwa-soundbanks` URL (and still aborts any unexpected third-party host requests).

---

## 4. SOLID Interface Contracts & API Schemas

Every interface declaration below strictly obeys **ISP (`<= 4` methods per interface)** and **DIP (consumer `web_editor` owns its ports; `web_playback` satisfies them structurally without reverse coupling)**:

### 4.1 Segregated Structural Playback Ports (`web/src/editor/adapters/editorSoundEnginePort.ts`)

1. **`EditorPlaybackQualityPort` (`3` methods):**
   - `getQualityMode(): EditorPlaybackQualityMode`
   - `setQualityMode(mode: EditorPlaybackQualityMode): void`
   - `onQualityModeChange(cb: (mode: EditorPlaybackQualityMode) => void): () => void`
2. **`EditorSoundEngineSwitchPort` (`4` methods):**
   - `getSoundEngine(): EditorSoundEngineId`
   - `setSoundEngine(id: EditorSoundEngineId): Promise<EditorSoundEngineActivationResult>`
   - `getSoundEngineStatus(): EditorSoundEngineStatus`
   - `onSoundEngineStatus(cb: (status: EditorSoundEngineStatus) => void): () => void`
3. **`EditorLocalSoundFontPort` (`3` methods):**
   - `loadLocalSoundFont(buffer: ArrayBuffer, name: string, options?: EditorLoadLocalSoundFontOptions): Promise<EditorLoadLocalSoundFontResult>`
   - `clearLocalSoundFont(): Promise<EditorClearLocalSoundFontResult>`
   - `getLocalSoundFont(): EditorLocalSoundFontMetadata | null`
4. **Composed Structural Type Alias (`0` fat interfaces):**
   ```ts
   export type EditorSoundEnginePort = EditorSoundEngineSwitchPort & EditorLocalSoundFontPort;
   ```
   `WebAudioPlayer` (`SoundEngineControlPort`) is 100% structurally assignable to `EditorSoundEnginePort` at `web/src/main.ts` (`pbSoundEngine: playback`), while `web/src/editor/**` has `0` imports from `web/src/playback/**` and `web/src/editor/domain/ports.ts` stays untouched at `15` interfaces.

### 4.2 Lazy Section & Storage Ports (`web/src/editor/adapters/timbreSoundEngineSection.ts`)

1. **`SoundEnginePreferenceStorePort` (`2` methods):**
   - `read(): EditorSoundEngineId | null`
   - `write(id: EditorSoundEngineId): void`
2. **`TimbreSoundEngineSwitchCallbacks` (`2` methods):**
   - `readonly getSoundEngineStatus: () => EditorSoundEngineStatus`
   - `readonly onSelectSoundEngine: (id: EditorSoundEngineId) => Promise<EditorSoundEngineActivationResult>`
3. **`TimbreLocalSoundFontCallbacks` (`3` methods):**
   - `readonly getLocalSoundFont: () => EditorLocalSoundFontMetadata | null`
   - `readonly onLoadLocalSoundFont: (buffer: ArrayBuffer, name: string) => Promise<EditorLoadLocalSoundFontResult>`
   - `readonly onClearLocalSoundFont: () => Promise<EditorClearLocalSoundFontResult>`
4. **Composed Callback Type:**
   ```ts
   export type TimbreSoundEngineCallbacks = TimbreSoundEngineSwitchCallbacks & TimbreLocalSoundFontCallbacks;
   ```
5. **`TimbrePanelHandle` (`web/src/editor/adapters/lazyStudioPanels.ts`, `3` methods):**
   ```ts
   export interface TimbrePanelHandle extends RenderableView {
     syncQualityMode(mode: EditorPlaybackQualityMode): void;
     syncSoundEngineStatus?(
       status: EditorSoundEngineStatus,
       localMeta: EditorLocalSoundFontMetadata | null
     ): void;
   }
   ```

### 4.3 DOM & Accessibility Contract (`FIX-DOM-HOOKS`)

| Control | `data-testid` | Element & ARIA / Data Contract |
| :--- | :--- | :--- |
| Mode group | `sound-engine-group` | `<div role="group" aria-label="Sound Engine">`, 2x2 grid |
| Mode buttons (x4) | `sound-engine-mode-{fast-offline,studio-samples,cc0-acoustic,soundfont}` | `<button type="button">`, `aria-pressed`, `data-active`, `data-loading` |
| Dropzone | `soundfont-dropzone` | Handles `dragenter`/`dragover`/`dragleave`/`drop`, toggles `.is-dragover` |
| File input | `soundfont-local-file-input` | `<input type="file" accept=".sf2,.sf3">`, accessible label, reset to `""` in `finally` |
| Pick & Clear buttons | `soundfont-local-pick-btn`, `soundfont-local-clear-btn` | Native `<button type="button">`; clear button hidden when `localMeta === null` |
| Local bank readout | `soundfont-local-meta` | Truncated filename, `SF2`/`SF3`, preset count, size |
| Live status banner | `soundbank-status` | `<p role="status" aria-live="polite">`, `data-engine`, `data-phase`, `data-fallback-reason`, `data-saved-engine` |
| Legacy quality select | `playback-quality-select` | Preserved when quality callbacks exist; omitted when absent |

---

## 5. 12-Factor App / Agent Compliance

| Factor | Concrete Enforcement in `sound-engine-ui-and-e2e` |
| :--- | :--- |
| **III. Config** | Soundbank origin stays externalized via `VITE_SOUNDBANK_BASE_URL` in `web_playback`; UI never hardcodes external URLs |
| **IV. Backing Services** | Browser `localStorage` (`jiwa.soundEngine.v1`) is isolated behind `SoundEnginePreferenceStorePort` with `try/catch`; local `.sf2`/`.sf3` files never leave the browser |
| **VI. Stateless Processes** | `LocalSoundFontFileSpec` and `SoundEngineStatusViewModel` are stateless/immutable; `SoundEngineUiStateMachine` resets cleanly per drawer instance with zero globals |
| **IX. Disposability** | `LazyStudioPanels.dispose()` unsubscribes `pbSoundEngine` and `pbQuality` cleanly and idempotently; stale async requests self-cancel via `requestGen` |
| **XI. Logs & Diagnostics** | All fallback, validation, and synth-lock states emit deterministic ARIA `role="status"` text and structured `data-*` attributes; Playwright asserts `0` `pageerror`s and `0` unexpected `console.error`s |
| **12-Factor Agent** | Single bounded domain, explicit 7-task DAG with machine-verifiable oracles, strict Charter path guardrails, and `8/8` (`100.00%`) goal oracle exit |

---

## 6. Domain Design Patterns & Behavioral Richness

Every core type in `timbreSoundEngineSection.ts` encapsulates real invariants and behavior (zero anemic `0`-method data structs):

- **Aggregate / Pure State Machine (`SoundEngineUiStateMachine`):** Owns the transactional UI coordination invariants across mode switching, local SoundFont ingestion/clearing, drag hover depth, and monotonic `requestGen` fencing (`beginModeSwitch`, `settleModeSwitch`, `beginLocalLoad`, `settleLocalLoad`, `beginLocalClear`, `settleLocalClear`, `applyStatusPush`, `recordPreReadError`, `dragEnter`, `dragLeave`, `resetDrag`, `snapshot`). Prevents DOM event handlers from mutating state fields directly or letting stale async promises overwrite newer user selections.
- **Value Objects (`SoundEngineStatusViewModel`, `SoundEnginePreferenceVO`):** Immutable frozen objects (`Object.freeze`) providing pure domain projection and validation methods (`SoundEngineStatusViewModel.fromState`, `buttonState`, `statusAttributes`, `localMetaText`, `hasLocalBank`; `SoundEnginePreferenceVO.parse`, `isValid`, `engineId`).
- **Specification (`LocalSoundFontFileSpec`):** Pure pre-read file guard (`validate`, `isSupportedExtension`, `formatBytes`) isolating extension, non-empty, and `128 MiB` boundary rules cleanly from DOM `File` reading.
- **Segregated Consumer-Owned Ports & Adapters (`EditorSoundEngineSwitchPort`, `EditorLocalSoundFontPort`, `SoundEnginePreferenceStorePort`):** Strictly `<= 4`-method interfaces decoupling `web_editor` from `web_playback` and isolating `localStorage` behind a fault-tolerant adapter (`BrowserSoundEnginePreferenceStore`) injectable with in-memory fakes during Vitest runs.
