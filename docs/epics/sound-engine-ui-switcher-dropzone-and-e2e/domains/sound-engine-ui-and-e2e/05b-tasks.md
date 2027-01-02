# 05b. Implementation Task DAG — `sound-engine-ui-and-e2e`

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, Vertical Epic 5 of 5 — Final)  
> **Bounded Domain:** `sound-engine-ui-and-e2e` *(single cohesive wave, 2 ordered internal implementation phases)*  
> **Specifications:** [05a-trd-ii.md](./05a-trd-ii.md) | [04a-trd-i-c4.md](../../04a-trd-i-c4.md) | [03c-test-fixtures.md](../../03c-test-fixtures.md) | [02b-epic-prd.md](../../02b-epic-prd.md) | [docs/ontology.cue](../../../../ontology.cue) | [AGENTS.md](../../../../../AGENTS.md)  
> **Primary Write Scope:** `web/src/editor/adapters/editorSoundEnginePort.ts`, `web/src/editor/adapters/timbreSoundEngineSection.ts`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/vite.config.ts`, `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/e2e/pluggable-sound-engines.spec.ts`  
> **Zero-Touch Out-of-Scope & Protected Paths:** `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`

---

## 1. Execution Order & Dependency DAG Summary

| Task (Phase) | Title | `deps` | Key Deliverables |
| :--- | :--- | :--- | :--- |
| **`SEUI-01` (P1)** | Type-Only Segregated Structural Ports & Lazy Timbre Chunk Rule | `[]` | Create `editorSoundEnginePort.ts` (`<= 4` methods per interface, `0 B` JS); update `TIMBRE_RE` in `web/vite.config.ts` |
| **`SEUI-02` (P1)** | Pure UI State Machine, File Spec, Status ViewModel & DOM Section View | `["SEUI-01"]` | Create `timbreSoundEngineSection.ts` (`<= 380` LOC): `LocalSoundFontFileSpec`, `SoundEnginePreferenceVO`, `SoundEngineUiStateMachine`, `SoundEngineStatusViewModel`, `BrowserSoundEnginePreferenceStore`, `TimbreSoundEngineSectionView` |
| **`SEUI-03` (P1)** | `TimbrePanelView` Coexistence Wiring & Responsive Drawer CSS | `["SEUI-02"]` | Wire `TimbreSoundEngineSectionView` into `timbrePanelView.ts` (`<= 500` LOC), preserve `playback-quality-select` & `#s=` parity; add responsive 2x2 grid & dropzone CSS in `web/src/styles/editor.css` |
| **`SEUI-04` (P1)** | `LazyStudioPanels` Unlock/Disposal, `EditorShell` Passthrough & `main.ts` Wiring | `["SEUI-03"]` | Wire `pbSoundEngine` structurally in `lazyStudioPanels.ts` (`<= 500` LOC), `editorShell.ts`, and `main.ts` (`0` forbidden tokens, sync `pbCtrl.unlock()`, optional `syncSoundEngineStatus?`, idempotent `dispose()`) |
| **`SEUI-05` (P1)** | Comprehensive Vitest Unit & Coordinator Suites | `["SEUI-04"]` | Extend `web/src/editor/timbre.test.ts` and `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` covering `AC-1`–`AC-8` & all mutant killers |
| **`SEUI-06` (P2)** | Offline Chromium Playwright E2E Suite (`pluggable-sound-engines.spec.ts`) | `["SEUI-05"]` | Create `web/e2e/pluggable-sound-engines.spec.ts` covering all 5 scenarios (`AC-7`, `AC-9`, `AC-10`) with synthetic decodable WAV & in-memory RIFF/`sfbk` `.sf2` |
| **`SEUI-07` (P2)** | Full Deterministic Verification, Ontology Audit & `8/8` (`100.00%`) Oracle Gate | `["SEUI-06"]` | Run Go core, TS typecheck, Vitest, Vite build + bundle/chunk checks, Playwright regression + new E2E, `bizwf ontology check`, Charter diff audit, `goal-pluggable-soundbanks-oracle.sh` (`8/8`), and `goal-verify.sh` |

---

## 2. Shared Architectural & Craft Guardrails (`AGENTS.md`, `docs/ontology.cue`, `coding-ontology/v1`)

1. **Zero Edits to Frozen / Forbidden Paths:** Never touch `pkg/core/**`, `web/src/contracts/**`, `web/src/playback/**`, `web/src/editor/domain/ports.ts` (must remain at exactly `15` exported interfaces), `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `.bizwf/goals/**`, `.github/workflows/**`, `Makefile`, `go.mod`, or `go.sum`.
2. **Import Firewall (`docs/ontology.cue`):** Files under `web/src/editor/**` may import **only** from `web/src/contracts/**` and sibling `web/src/editor/**` modules — **never** from `web/src/playback/**`.
3. **Zero Eager Adapter Tokens in `web/src/main.ts`:** `web/src/main.ts` MUST have **0** case-insensitive matches for `soundfont`, `cc0Acoustic`, or `cc0-acoustic` (including inside comments).
4. **Pure Domain Storage Firewall:** `web/src/editor/domain/*.ts` MUST contain **0** occurrences of `localStorage`; `jiwa.soundEngine.v1` persistence stays strictly inside `timbreSoundEngineSection.ts` wrapped in `try/catch`.
5. **SOLID & File Ceilings (`coding-ontology/v1`):**
   - Every exported interface MUST have `<= 4` methods (ISP).
   - Keep `editorSoundEnginePort.ts <= 120` LOC, `timbreSoundEngineSection.ts <= 380` LOC, `timbrePanelView.ts <= 500` LOC, `lazyStudioPanels.ts <= 500` LOC; keep functions `<= 50` LOC, nesting `<= 3`, flat early-return guard clauses, and zero `any`.
   - Zero anemic `0`-method domain classes; all UI state transitions flow through `SoundEngineUiStateMachine` and `SoundEngineStatusViewModel`.
6. **No Weakened Oracles:** Never skip, loosen, or delete assertions from `03c-test-fixtures.md`, `natural-playback.spec.ts`, `timbre.test.ts`, `lazyStudioPanels.test.ts`, or `editorShell.test.ts`.

---

## 3. Detailed Task Specifications

### `SEUI-01` — Type-Only Segregated Structural Ports & Lazy Timbre Chunk Rule
- **`deps`:** `[]`
- **`blast_radius`:**
  - `web/src/editor/adapters/editorSoundEnginePort.ts` *(create — 100% type-only structural ports, `<= 120` LOC, `0 B` emitted JS)*
  - `web/vite.config.ts` *(modify — 1-line `TIMBRE_RE` update)*
- **Implementation Requirements:**
  - Create `web/src/editor/adapters/editorSoundEnginePort.ts` with **zero** runtime imports or value exports:
    - Export `EditorPlaybackQualityMode`, `EditorPlaybackQualityPort` (`3` methods), `EditorSoundEngineId`, `EditorSoundEnginePhase`, `EditorSoundEngineFallbackReason`, `EditorSoundbankProgress`, `EditorSoundEngineStatus`, `EditorLocalSoundFontStorageTier`, `EditorLocalSoundFontErrorReason`, `EditorLocalSoundFontMetadata`, `EditorSoundEngineActivationResult`, `EditorLoadLocalSoundFontOptions`, `EditorLoadLocalSoundFontResult`, `EditorClearLocalSoundFontResult`.
    - Export ISP-segregated interfaces `EditorSoundEngineSwitchPort` (`4` methods) and `EditorLocalSoundFontPort` (`3` methods), and compose `export type EditorSoundEnginePort = EditorSoundEngineSwitchPort & EditorLocalSoundFontPort;` matching `SoundEngineControlPort` in `web/src/playback/ports.ts` structurally.
  - Update `TIMBRE_RE` in `web/vite.config.ts` to:
    `const TIMBRE_RE = /\/src\/editor\/adapters\/(timbrePanelView|timbreSoundEngineSection)(\.|$);/` (without trailing semicolon inside regex: `/\/src\/editor\/adapters\/(timbrePanelView|timbreSoundEngineSection)(\.|$)/`).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/editorSoundEnginePort.ts)" -le 120 && ! grep -rnE "from ['\"].*playback/" web/src/editor/ && test "$(grep -cE '^\s*export\s+interface\s+' web/src/editor/domain/ports.ts)" -eq 15
  ```
- **`done_when`:** `editorSoundEnginePort.ts` compiles cleanly with `<= 4` methods per interface and `0` runtime code, `TIMBRE_RE` routes both Timbre adapter modules into the lazy `timbre` chunk, and `web/src/editor/domain/ports.ts` remains untouched at `15` interfaces.

---

### `SEUI-02` — Pure UI State Machine, File Spec, Status ViewModel & DOM Section View
- **`deps`:** `["SEUI-01"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/timbreSoundEngineSection.ts` *(create — `<= 380` LOC, routed into lazy `timbre-*.js` chunk)*
- **Implementation Requirements:**
  - Import only types from `./editorSoundEnginePort` (zero imports from `web/src/playback/**`).
  - Export constants `SOUND_ENGINE_STORAGE_KEY = "jiwa.soundEngine.v1"` and `MAX_LOCAL_SOUNDFONT_BYTES = 128 * 1024 * 1024` (`134,217,728`).
  - Implement pure zero-DOM units:
    - `LocalSoundFontFileSpec` (`validate(file)`, `isSupportedExtension(name)`, `formatBytes(bytes)`): rejects missing file, extension not matching `/\.(sf2|sf3)$/i`, `size <= 0`, and `size > 134_217_728` (strict `>` so exact `128 MiB` passes).
    - `SoundEnginePreferenceVO` (`parse(raw)`, `isValid(raw)`, `engineId()`): immutable frozen VO validating canonical engine IDs.
    - `SoundEngineUiStateMachine`: encapsulates `(status, localMeta, savedEngine, localNotice, pendingMode, dragDepth, requestGen)` with monotonic generation fencing (`beginModeSwitch`, `settleModeSwitch`, `beginLocalLoad`, `settleLocalLoad`, `beginLocalClear`, `settleLocalClear`, `applyStatusPush`, `recordPreReadError`, `dragEnter`, `dragLeave`, `resetDrag`, `snapshot`). Guarantees failed or `force-synth-locked` attempts never persist to `localStorage`, and surfaces `fallbackReason: "force-synth-locked"` even when rejected by `loadLocalSoundFont`.
    - `SoundEngineStatusViewModel` (`fromState(snap)`, `buttonState(id)`, `statusAttributes()`, `localMetaText()`, `hasLocalBank()`): immutable frozen projection computing active/loading states, human-readable progress (`%` or bytes), fallback reasons, local bank metadata (`<name> · SF2/SF3 · <N> preset(s) · <size>`), and `data-engine` / `data-phase` / `data-fallback-reason` / `data-saved-engine`.
  - Implement `SoundEnginePreferenceStorePort` (`2` methods) and `BrowserSoundEnginePreferenceStore` wrapping `localStorage.getItem`/`setItem` in `try/catch`.
  - Implement `TimbreSoundEngineSwitchCallbacks` (`2` methods), `TimbreLocalSoundFontCallbacks` (`3` methods), `TimbreSoundEngineCallbacks = TimbreSoundEngineSwitchCallbacks & TimbreLocalSoundFontCallbacks`, and `TimbreSoundEngineSectionView`:
    - Renders all required hooks: `sound-engine-group` (`role="group"`, `aria-label="Sound Engine"`), 4 native `<button type="button">` mode controls (`sound-engine-mode-fast-offline`, `sound-engine-mode-studio-samples`, `sound-engine-mode-cc0-acoustic`, `sound-engine-mode-soundfont`) with `aria-pressed`, `data-active`, `data-loading`, `soundfont-dropzone` (`dragenter`/`dragover`/`dragleave`/`drop` with `preventDefault()` and `.is-dragover`), `<input type="file" accept=".sf2,.sf3" data-testid="soundfont-local-file-input">` (reset `fileInput.value = ""` in `finally`), native `<button type="button">` `soundfont-local-pick-btn` and `soundfont-local-clear-btn` (hidden when `localMeta === null`), `soundfont-local-meta`, and `<p role="status" aria-live="polite" data-testid="soundbank-status">`.
    - Reads saved preference passively on mount into `data-saved-engine` with **0** `onSelectSoundEngine` calls and **0** network fetches.
    - Pulls fresh `getSoundEngineStatus()` and `getLocalSoundFont()` after each switch/load/clear settles (guarded by `gen`).
    - Exposes `syncStatus(status, localMeta)` and `syncEnabledState()` (ensuring controls stay enabled even on read-only `#s=` links).
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/timbreSoundEngineSection.ts)" -le 380 && ! grep -rnE "localStorage" web/src/editor/domain/
  ```
- **`done_when`:** `timbreSoundEngineSection.ts` compiles cleanly (`<= 380` LOC), all interfaces have `<= 4` methods, zero `localStorage` leaks into `web/src/editor/domain/`, and every `AC-3`, `AC-4`, `AC-5` contract is implemented.

---

### `SEUI-03` — `TimbrePanelView` Coexistence Wiring & Responsive Drawer CSS
- **`deps`:** `["SEUI-02"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/timbrePanelView.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/styles/editor.css` *(modify — compact 2x2 grid, dropzone, truncation, wrapping status, mobile touch targets)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/timbrePanelView.ts`:
    - Re-export `EditorPlaybackQualityMode` and `EditorPlaybackQualityPort` from `./editorSoundEnginePort` (removing duplicated declarations to preserve `<= 500` LOC headroom).
    - Extend `TimbrePanelCallbacks` with optional `TimbreSoundEngineCallbacks` fields (plus optional `preferenceStore?: SoundEnginePreferenceStorePort` for clean unit-test injection).
    - Instantiate and mount `TimbreSoundEngineSectionView` only when all 5 sound engine callbacks are supplied; keep `[data-testid="playback-quality-select"]` mounted whenever `getQualityMode` and `onSelectQualityMode` are supplied (and omitted when absent).
    - Add `public syncSoundEngineStatus(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void` delegating to `this.soundEngineSection?.syncStatus(status, localMeta)`.
    - In `render(snap)`, keep sound engine controls and `playback-quality-select` enabled when `vm.readOnly` is `true` while keeping score timbre controls disabled.
  - In `web/src/styles/editor.css`:
    - Add `.jiwa-sound-engine-section`, `.jiwa-sound-engine-grid` (`display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px;`), `.jiwa-sound-engine-btn` (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 32px;`), `[data-active="true"]` / `[data-loading="true"]` styles using existing design tokens (`--accent-primary`, `--border-subtle`, `--bg-canvas`, `--text-muted`).
    - Add `.jiwa-soundfont-dropzone` (dashed border, `.is-dragover` highlight), visually-accessible `.jiwa-soundfont-file-input`, `.jiwa-soundfont-actions`, `.jiwa-soundfont-meta` (`min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;`), and `.jiwa-soundbank-status` (`min-width: 0; overflow-wrap: anywhere;`).
    - Inside `@media (max-width: 767px)`, set `.jiwa-sound-engine-btn { min-height: var(--touch-target-min); }` so desktop (`1440x900`) and mobile (`390x844`) both maintain `scrollWidth <= innerWidth + 1` and header height `<= 44px`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/timbrePanelView.ts)" -le 500 && npx --prefix web vitest run src/editor/timbre.test.ts
  ```
- **`done_when`:** `timbrePanelView.ts` stays `<= 500` LOC, existing `timbre.test.ts` passes with zero regressions, and responsive CSS fits `300px` and `390x844` viewports with zero horizontal overflow.

---

### `SEUI-04` — `LazyStudioPanels` Unlock/Disposal, `EditorShell` Passthrough & `main.ts` Wiring
- **`deps`:** `["SEUI-03"]`
- **`blast_radius`:**
  - `web/src/editor/adapters/lazyStudioPanels.ts` *(modify — keep `<= 500` LOC)*
  - `web/src/editor/adapters/editorShell.ts` *(modify — `+3` lines passthrough)*
  - `web/src/main.ts` *(modify — `+1` line `pbSoundEngine: playback`, `0` forbidden tokens)*
- **Implementation Requirements:**
  - In `web/src/editor/adapters/lazyStudioPanels.ts`:
    - Re-export `EditorPlaybackQualityMode`, `EditorPlaybackQualityPort`, `EditorSoundEnginePort`, and companion types from `./editorSoundEnginePort` (removing duplicated quality type declarations to stay `<= 500` LOC).
    - Keep `syncSoundEngineStatus?(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void;` **optional** on `TimbrePanelHandle`.
    - Add `readonly pbSoundEngine?: EditorSoundEnginePort;` to `LazyStudioPanelsDeps` and private `pbSoundEngineUnsub: (() => void) | null = null;`.
    - In `createDefaultLoaders().timbrePanel`: when `pbSoundEngine` is provided, pass sound engine callbacks where `onSelectSoundEngine` and `onLoadLocalSoundFont` call `this.deps.pbCtrl.unlock()` **synchronously before** delegating to `pbSoundEngine.setSoundEngine(id)` / `pbSoundEngine.loadLocalSoundFont(buffer, name)` (and `onClearLocalSoundFont` delegates to `pbSoundEngine.clearLocalSoundFont()`).
    - In `mountTimbre(view)`: if `pbSoundEngine` is present, immediately call `view.syncSoundEngineStatus?.(pbSoundEngine.getSoundEngineStatus(), pbSoundEngine.getLocalSoundFont())`, invoke any prior `this.pbSoundEngineUnsub?.()`, and bind `this.pbSoundEngineUnsub = pbSoundEngine.onSoundEngineStatus((status) => { if (!this.disposed) view.syncSoundEngineStatus?.(status, pbSoundEngine.getLocalSoundFont()); })`.
    - In `dispose()`: invoke `this.pbSoundEngineUnsub?.()` and set `this.pbSoundEngineUnsub = null` alongside `pbQualityUnsub`.
  - In `web/src/editor/adapters/editorShell.ts`:
    - Import `type EditorSoundEnginePort` from `./lazyStudioPanels`, add `readonly pbSoundEngine?: EditorSoundEnginePort` to `EditorShellDeps`, and forward `pbSoundEngine: this.deps.pbSoundEngine` to `new LazyStudioPanels(...)`.
  - In `web/src/main.ts`:
    - Pass `pbSoundEngine: playback` into `new EditorShell({ ... })` with **zero** occurrences of `soundfont`, `cc0Acoustic`, or `cc0-acoustic` anywhere in `web/src/main.ts`.
- **`oracle`:**
  ```bash
  npm --prefix web run typecheck && test "$(wc -l < web/src/editor/adapters/lazyStudioPanels.ts)" -le 500 && ! grep -inE "soundfont|cc0Acoustic|cc0-acoustic" web/src/main.ts && grep -nE "pbSoundEngine:\s*playback" web/src/main.ts && npx --prefix web vitest run src/editor/adapters/__tests__/lazyStudioPanels.test.ts src/editor/__tests__/editorShell.test.ts
  ```
- **`done_when`:** TypeScript verifies `WebAudioPlayer` satisfies `EditorSoundEnginePort` structurally, `lazyStudioPanels.ts` stays `<= 500` LOC, `main.ts` has `0` forbidden tokens, and all existing coordinator & shell tests pass.

---

### `SEUI-05` — Comprehensive Vitest Unit & Coordinator Suites
- **`deps`:** `["SEUI-04"]`
- **`blast_radius`:**
  - `web/src/editor/timbre.test.ts` *(modify — add Sound Engine Switcher, Dropzone, Spec, StateMachine, `localStorage`, `#s=` read-only, and keyboard parity tests)*
  - `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` *(modify — add `pbSoundEngine` gesture unlock order, initial sync, push updates, remount unsub, double-dispose idempotency, and optional `TimbrePanelHandle` tests)*
- **Implementation Requirements:**
  - In `web/src/editor/timbre.test.ts`, add comprehensive tests covering every mutant in `03c-test-fixtures.md` (`AC-3`–`AC-6`, `AC-8`):
    - Renders all `6` required testids + group/dropzone/pick/clear/meta hooks when sound engine callbacks are wired; omits them when absent while keeping `playback-quality-select` working identically.
    - Verifies all 4 mode buttons are native `BUTTON` elements with `aria-pressed`, `data-active`, `data-loading`, and keyboard Space/Enter/Escape compatibility.
    - Verifies `soundbank-status` has `role="status"`, `aria-live="polite"`, `data-engine`, `data-phase`, `data-fallback-reason`, `data-saved-engine`, streaming `%`/byte progress, and fallback reason rendering.
    - Verifies `LocalSoundFontFileSpec` boundaries: `.sf2` & `.SF3` pass, `notes.txt` / `choir.wav` rejected pre-read (`0` `onLoadLocalSoundFont` calls), `0 B` rejected pre-read, exact `134_217_728 B` (`128 MiB`) passes, `134_217_729 B` (`128 MiB + 1 B`) rejected pre-read.
    - Verifies `fileInput.value === ""` reset in `finally` (re-selecting same filename after clear works), drag-depth `.is-dragover` nested child hover stability, clear button visibility toggle, and post-settlement pull sync after `clearLocalSoundFont()`.
    - Verifies out-of-order deferred promise race fencing (stale `cc0-acoustic` or `file.arrayBuffer()` resolving after newer `fast-offline` click is ignored).
    - Verifies `?audio=synth` lock feedback (`force-synth-locked` on both mode switch and local `.sf2` drop -> `fast-offline` stays active, `data-fallback-reason="force-synth-locked"`, `localStorage` untouched).
    - Verifies `jiwa.soundEngine.v1` persistence: saved only on `ok === true`, passive mount read (`data-saved-engine`) with `0` `onSelectSoundEngine` calls, invalid value tolerated, throwing `SecurityError` storage caught cleanly.
    - Verifies read-only `#s=` rehearsal link keeps all 4 engine buttons, dropzone, file input, pick/clear buttons, and `playback-quality-select` enabled while score timbre sliders remain disabled.
  - In `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, add tests covering `AC-2` & `AC-8`:
    - Verifies default `timbrePanel` loader invokes `pbCtrl.unlock()` synchronously **before** `pbSoundEngine.setSoundEngine` and `pbSoundEngine.loadLocalSoundFont` (explicit call-order array assertion).
    - Verifies `mountTimbre` pushes initial `getSoundEngineStatus()` + `getLocalSoundFont()`, forwards `onSoundEngineStatus` updates, ignores updates after `dispose()`, unsubscribes exactly once even on double `dispose()`, and stays compatible with mock `TimbrePanelHandle` omitting `syncSoundEngineStatus`.
- **`oracle`:**
  ```bash
  npm --prefix web run test -- src/editor/timbre.test.ts src/editor/adapters/__tests__/lazyStudioPanels.test.ts src/editor/__tests__/editorShell.test.ts
  ```
- **`done_when`:** All new and existing Vitest assertions in `timbre.test.ts`, `lazyStudioPanels.test.ts`, and `editorShell.test.ts` pass with zero warnings or failures.

---

### `SEUI-06` — Offline Chromium Playwright E2E Suite (`pluggable-sound-engines.spec.ts`)
- **`deps`:** `["SEUI-05"]`
- **`blast_radius`:**
  - `web/e2e/pluggable-sound-engines.spec.ts` *(create — offline Chromium Playwright E2E suite, `~320` LOC)*
- **Implementation Requirements:**
  - Synthesize all test audio fixtures in-memory (zero files under `web/public/audio/**`):
    - `buildSyntheticWavBuffer()`: valid 16-bit mono PCM WAV (`4410` frames @ `44100 Hz`, `8864` bytes) decodable by real Chromium `AudioContext.decodeAudioData`.
    - `buildMinimalSf2Buffer()`: valid RIFF/`sfbk` `.sf2` `Buffer` (with `INFO` `ifil=2.1` + `INAM`, `sdta/smpl` `1024` PCM frames, `pdta` with preset `52` Choir Aah + `EOP`, `pbag`, `pgen`, `inst` + `EOI`, `ibag`, `igen`, `shdr` + `EOS`).
    - Valid `SoundbankManifest` payloads matching `SoundbankManifestSpecification` (`schemaVersion: "1.0"`, `packId`, `license: "CC0-1.0"`, `totalBytes === sum(assets[i].bytes)`, `cc0-acoustic` choir asset with `rootMidi: 60`, `soundfont` `.sf2` asset).
  - Boot real user entry points (`Abide With Me (Demo)` and generated `#s=` share URL) and assert rendered musical content (`.jiwa-page svg g.note` count `>= 20` with positive bounding boxes per `AGENTS.md`).
  - Implement all 5 deterministic test cases covering `AC-7`, `AC-9`, `AC-10`:
    1. **Zero-fetch cold boot + 4-engine switching during active playback:** `attachOfflineGuard` + LIFO `page.route("**/jiwa-soundbanks/**", ...)` fulfilling CC0 manifest/WAV and hosted SoundFont manifest/SF2. Assert `0` soundbank fetches on boot and after opening Timbre; start playback; switch `fast-offline -> studio-samples -> cc0-acoustic -> soundfont -> fast-offline`; verify `aria-pressed`, `data-active`, `soundbank-status`, `playback-quality-select` sync, active playback, and `guard.assertZeroErrors()`.
    2. **Offline / HTTP `503` graceful fallback:** Intercept `**/jiwa-soundbanks/**` with HTTP `503`; use strict custom error collector failing on any `pageerror` and any `console.error` except Chromium's `Failed to load resource` for the mocked `jiwa-soundbanks` URL; click `cc0-acoustic` during playback; assert fallback to `fast-offline`, non-empty `data-fallback-reason` and readable `soundbank-status`, uninterrupted playback, and zero unexpected errors.
    3. **Local `.sf2` file upload, corrupt rejection & clear:** Upload `buildMinimalSf2Buffer()` as `test-choir.sf2` via `setInputFiles` on `soundfont-local-file-input`; assert `soundfont-local-meta` shows `test-choir.sf2`, `SF2`, preset count, and size, `sound-engine-mode-soundfont` is active, and `soundfont-local-clear-btn` is visible. Upload corrupt `.sf2` (`"NOT_A_SOUNDFONT!"`); assert error notice in `soundbank-status` while local bank remains intact. Click `soundfont-local-clear-btn`; assert clear button hides and metadata clears cleanly.
    4. **`?audio=synth` lock:** Boot `/?audio=synth`, open `Abide With Me (Demo)`, count soundbank/studio requests; attempt clicking `cc0-acoustic`, `soundfont`, and uploading `test-choir.sf2`; assert `fast-offline` stays `aria-pressed="true"`, `data-fallback-reason="force-synth-locked"`, `localStorage` untouched, and `0` soundbank/studio fetches.
    5. **Read-only `#s=` rehearsal link, `localStorage` zero-fetch reload & responsive geometry:** Persist engine preference, generate `#s=` link via Share Sheet, navigate to `#s=` URL, assert `0` cold-boot soundbank fetches, open Timbre, assert `data-saved-engine` populated, score timbre controls disabled, sound engine buttons/dropzone/`playback-quality-select` enabled, and `scrollWidth <= innerWidth + 1` + header height `<= 44px` on both desktop (`1440x900`) and mobile (`390x844`, including long `.sf2` filename truncation).
- **`oracle`:**
  ```bash
  (cd web && npx playwright test e2e/pluggable-sound-engines.spec.ts) && test -z "$(git status --porcelain web/public/audio/)"
  ```
- **`done_when`:** All 5 Playwright scenarios in `web/e2e/pluggable-sound-engines.spec.ts` pass cleanly in headless Chromium with zero uncaught errors and zero binary files under `web/public/audio/**`.

---

### `SEUI-07` — Full Deterministic Verification, Ontology Audit & `8/8` (`100.00%`) Oracle Gate
- **`deps`:** `["SEUI-06"]`
- **`blast_radius`:**
  - Verification-only gate (`0` product code changes unless fixing a failing check within allowed paths).
- **Implementation Requirements:**
  - Run the complete deterministic verification pipeline across Go core, TypeScript, Vitest, Vite production build & bundle/chunk budgets, Playwright regression (`natural-playback.spec.ts`) + new suite (`pluggable-sound-engines.spec.ts`), `bizwf ontology check`, Charter path guardrail diff check, frozen goal oracle (`./scripts/goal-pluggable-soundbanks-oracle.sh`), and live verifier (`./scripts/goal-verify.sh`).
  - Confirm `web/dist/assets/index-*.js <= 163,840 B` (`160 KB`) raw, `<= 61,440 B` (`60 KB`) gz, `>= 4` chunks, and isolated `timbre-*.js`, `cc0-acoustic-*.js`, and `soundfont-*.js` chunks.
  - Record exact command outputs, bundle measurements, test counts, and `BIZWF_ORACLE_METRIC=100.00` (`8/8`) in `domains/sound-engine-ui-and-e2e/06-software.md`.
- **`oracle`:**
  ```bash
  go test -race -count=1 ./pkg/core/... && \
  npm --prefix web run typecheck && \
  npm --prefix web run test && \
  npm --prefix web run build && \
  (cd web && npx playwright test e2e/natural-playback.spec.ts e2e/pluggable-sound-engines.spec.ts) && \
  bizwf ontology check --json && \
  ./scripts/goal-pluggable-soundbanks-oracle.sh && \
  ./scripts/goal-verify.sh && \
  ! git diff --name-only | grep -qE '^(pkg/core/|web/public/audio/|web/src/editor/domain/ports\.ts$|web/src/playback/|docs/ontology\.cue$|scripts/goal-.*\.sh$|\.bizwf/goals/|\.github/workflows/|Makefile$|go\.mod$|go\.sum$)'
  ```
- **`done_when`:** Every verification command exits `0`, `bizwf ontology check` reports `0` diagnostics, `./scripts/goal-pluggable-soundbanks-oracle.sh` reports `8/8` (`BIZWF_ORACLE_METRIC=100.00`), `./scripts/goal-verify.sh` passes on desktop and mobile, and every changed file stays strictly within Charter Allowed Paths.
