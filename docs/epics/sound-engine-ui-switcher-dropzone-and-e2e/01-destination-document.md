# 01. Destination Document — `sound-engine-ui-switcher-dropzone-and-e2e`

> **Epic:** `sound-engine-ui-switcher-dropzone-and-e2e` (`jiwa` — Goal `pluggable-acoustic-soundbanks-and-dynamic-loudness`, `.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`, Vertical Epic 5 — Final)  
> **Workflow Track:** `--type swe` (bounded multi-module UI, lazy-panel wiring, CSS, Vitest, and Playwright E2E verification across `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, and `web/e2e/pluggable-sound-engines.spec.ts`; zero edits to `web/src/editor/domain/ports.ts`, `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, or `scripts/goal-*.sh`)  
> **Classification:** `dev_needed: true` | `fe_needed: true` | `state_diagram_needed: true`

- **Goal:** `pluggable-acoustic-soundbanks-and-dynamic-loudness` (`.bizwf/goals/pluggable-acoustic-soundbanks-and-dynamic-loudness/charter.md`)
- **Rationale:** Completes the final two failing oracle checks (`check:ui-sound-engine-switcher-and-dropzone` and `check:e2e-pluggable-sound-engines-and-fallback`) by wiring the already-implemented `SoundEngineControlPort` into the lazy-loaded `TimbrePanelView` (keeping `web/src/main.ts` free of eager cc0/soundfont references, preserving `15` exported interfaces in `web/src/editor/domain/ports.ts`, and keeping entry bundle size within budget) and adding Playwright E2E coverage for all 4 engines, offline/HTTP fallback, local `.sf2`/`.sf3` upload, and `?audio=synth` lock — lifting `BIZWF_ORACLE_METRIC` from `75.00%` (`6/8`) to `100.00%` (`8/8`).

## Target Paths

- `web/src/editor/adapters/timbrePanelView.ts`
- `web/src/editor/adapters/lazyStudioPanels.ts`
- `web/src/editor/adapters/editorShell.ts`
- `web/src/main.ts`
- `web/src/styles/editor.css`
- `web/src/editor/timbre.test.ts`
- `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`
- `web/e2e/pluggable-sound-engines.spec.ts`
- `docs/epics/sound-engine-ui-switcher-dropzone-and-e2e/**`

## Verification Criteria

- `TimbrePanelView` renders all 6 required testids (`sound-engine-mode-fast-offline`, `sound-engine-mode-studio-samples`, `sound-engine-mode-cc0-acoustic`, `sound-engine-mode-soundfont`, `soundfont-local-file-input`, `soundbank-status`) while preserving backward compatibility for `playback-quality-select`.
- `LazyStudioPanels`, `EditorShell`, and `web/src/main.ts` wire `SoundEngineControlPort` (via `pbSoundEngine`) into `TimbrePanelView` without adding eager `soundfont`/`cc0` references to `web/src/main.ts` and without modifying the `15` exported interfaces in `web/src/editor/domain/ports.ts`.
- Selecting or dropping a local `.sf2`/`.sf3` file via `soundfont-local-file-input` invokes `loadLocalSoundFont`, updates `soundbank-status` with active/loading/progress/fallback/local-bank details, and supports clearing or falling back cleanly when offline or locked with `?audio=synth`.
- Unit tests in `web/src/editor/timbre.test.ts` and `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` pass via `npm --prefix web run test`, and `npm --prefix web run typecheck && npm --prefix web run build` pass within the `<= 160 KB` raw / `<= 60 KB` gzipped entry bundle budget (`>= 4` chunks).
- Playwright E2E suite `web/e2e/pluggable-sound-engines.spec.ts` passes (`npx playwright test e2e/pluggable-sound-engines.spec.ts`) verifying 4-engine switching, graceful fallback on unreachable remote soundbanks, local SF2 ingestion, `?audio=synth` lock, and zero console/page errors.
- `./scripts/goal-pluggable-soundbanks-oracle.sh` exits `0` with all `8/8` checks passing (`BIZWF_ORACLE_METRIC=100.00`) and `./scripts/goal-verify.sh` remains green on desktop and mobile viewports.

## Charter Path Guardrails (Hard Proof Gate)

- **Allowed Paths:** `web/src/**`, `web/e2e/**`, `web/package.json`, `web/package-lock.json`, `web/vite.config.ts`, `docs/epics/**`
- **Forbidden Paths:** `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, `docs/ontology.cue`, `pkg/core/**`, `web/public/audio/**`
- **Protected Paths:** `.bizwf/goals/**`, `docs/ontology.cue`, `.github/workflows/**`, `Makefile`, `go.mod`, `go.sum`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`
- Any file outside Allowed Paths or matching Forbidden/Protected Paths fails post-epic proof verification.

---

# 01. Destination Document

## Essential Problem & Outcome

### The Problem
Vertical Epics 1–4 (`musical-dynamic-gain-and-headroom`, `pluggable-sound-engine-registry-and-lazy-loader`, `cc0-acoustic-sound-engine-adapter`, and `soundfont-sf2-sf3-engine-and-local-drop`) delivered the entire playback engine stack and lifted `./scripts/goal-pluggable-soundbanks-oracle.sh` to **`6/8` (`75.00%`)**, leaving only the UI switcher/dropzone and end-to-end Playwright verification unbuilt:
1. **No User-Facing 4-Engine Switcher or Local SoundFont Dropzone:** `TimbrePanelView` (`web/src/editor/adapters/timbrePanelView.ts`) currently only exposes the legacy 2-option `<select data-testid="playback-quality-select">` (`fast-offline` | `studio-samples`). Users have no UI controls to switch to `cc0-acoustic` or `soundfont`, no `.sf2`/`.sf3` local file picker/dropzone (`soundfont-local-file-input`), no clear-local-bank control, and no live `soundbank-status` indicator for download progress, active engine, local SoundFont metadata, or fallback reasons.
2. **Unwired `SoundEngineControlPort` in the Editor Shell & Lazy Panel Coordinator:** `createLiveWebAudioPlaybackRuntime()` already returns `player: PlaybackPort & PlaybackQualityPort & SoundEngineControlPort`, but `web/src/main.ts`, `EditorShellDeps`, and `LazyStudioPanelsDeps` only pass `pbQuality: playback` and do not thread `pbSoundEngine` into the lazy-loaded `TimbrePanelView` or subscribe/unsubscribe `onSoundEngineStatus` on mount/dispose.
3. **No End-to-End Browser Verification for Pluggable Sound Engines:** `web/e2e/pluggable-sound-engines.spec.ts` does not exist yet, so browser-level 4-engine switching, lazy chunk loading, offline/HTTP fallback on unreachable remote soundbanks, local `.sf2` file ingestion & clearing, and `?audio=synth` lock enforcement are not yet verified in Chromium.

### Target Outcome & Measurable Exit Criteria
Wire the 4-mode Sound Engine switcher, local `.sf2`/`.sf3` dropzone, and live `soundbank-status` indicator into the lazy-loaded `TimbrePanelView` (preserving full backward compatibility for `playback-quality-select`, `web/src/editor/domain/ports.ts`'s `15`-interface cap, `web/src/main.ts`'s zero-eager-adapter invariant, and entry bundle budgets) and ship deterministic Playwright E2E coverage in `web/e2e/pluggable-sound-engines.spec.ts` that advances `./scripts/goal-pluggable-soundbanks-oracle.sh` from **`6/8` (`75.00%`)** to **`8/8` (`100.00%`)**.

- **Measurable Exit Criteria:**
  1. **Lazy `TimbrePanelView` Sound Engine Switcher, Dropzone & Status (`web/src/editor/adapters/timbrePanelView.ts`, `web/src/styles/editor.css`):**
     - Renders all 6 required `data-testid` hooks when sound engine callbacks are wired:
       - `sound-engine-mode-fast-offline`
       - `sound-engine-mode-studio-samples`
       - `sound-engine-mode-cc0-acoustic`
       - `sound-engine-mode-soundfont`
       - `soundfont-local-file-input` (`<input type="file" accept=".sf2,.sf3">`)
       - `soundbank-status` (`role="status"`, `aria-live="polite"`)
     - Preserves `[data-testid="playback-quality-select"]` unchanged in behavior and backward compatibility when `getQualityMode`/`onSelectQualityMode` are provided, keeping it synchronized with `fast-offline` / `studio-samples` transitions.
     - Displays active engine, loading/download progress (percentage or bytes when `progress` is present), fallback details (`fallbackReason` + detail), local SoundFont metadata (filename, format, preset count, size), validation errors (malformed/oversized file or `?audio=synth` lock), and a clear-local-bank action when a local SoundFont is loaded.
     - Fits cleanly inside the `300px` `.jiwa-timbre-panel` drawer (both floating Rehearse and docked Arrange postures) with zero horizontal overflow on desktop (`1440x900`) and mobile (`390x844`).
  2. **Structural Port Wiring Without Violating Architecture Boundaries (`web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`):**
     - Defines a structural editor-local `EditorSoundEnginePort` (zero imports from `web/src/playback/**`, zero changes to `web/src/editor/domain/ports.ts` which remains at `15` exported interfaces).
     - Threads `pbSoundEngine: playback` from `web/src/main.ts` → `EditorShellDeps` → `LazyStudioPanelsDeps` → `TimbrePanelView` with **zero** occurrences of `soundfont`, `cc0Acoustic`, or `cc0-acoustic` in `web/src/main.ts`.
     - Subscribes to `pbSoundEngine.onSoundEngineStatus(...)` when `TimbrePanelView` mounts and unsubscribes cleanly in `LazyStudioPanels.dispose()`, while keeping `TimbrePanelHandle`'s sound-engine sync hook optional so existing test mocks remain valid.
  3. **Deterministic Unit Tests (`web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`):**
     - Covers rendering all 6 testids, 4-mode switching, loading/progress/fallback status rendering, local `.sf2`/`.sf3` file selection/drop + validation error + clear flow, `?audio=synth` lock feedback, read-only rehearsal link behavior (engine switching remains enabled), backward compatibility of `playback-quality-select`, and `LazyStudioPanels` `pbSoundEngine` subscription + disposal cleanup.
  4. **Playwright E2E Verification (`web/e2e/pluggable-sound-engines.spec.ts`):**
     - Boots the real app entry point (clicking Demo / loading preset), verifies actual rendered musical content (SVG `g.note` count and non-zero bounding boxes), and tests:
       1. 4-engine switching (`fast-offline`, `studio-samples`, `cc0-acoustic` via intercepted synthetic manifest + WAV, and `soundfont`) with active playback and backward-compatible `playback-quality-select`.
       2. Graceful fallback to `fast-offline` when remote `jiwa-soundbanks` requests fail/abort offline, updating `soundbank-status` without breaking playback.
       3. Local `.sf2` file ingestion via `soundfont-local-file-input` (using an in-test synthetic RIFF/`sfbk` buffer — zero files added to `web/public/audio/**`), status/metadata readout, playback, and clearing.
       4. `?audio=synth` lock preventing switch away from `fast-offline` and rejecting local SoundFont activation cleanly.
       5. Zero uncaught `pageerror`s and zero unexpected console errors.
  5. **Full Regression & Oracle Proof (`100.00%`):**
     - `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, `npm --prefix web run test`, `npm --prefix web run build` (`web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks), `npx playwright test e2e/pluggable-sound-engines.spec.ts`, `npx playwright test e2e/natural-playback.spec.ts`, `./scripts/goal-pluggable-soundbanks-oracle.sh` (`8/8`, `BIZWF_ORACLE_METRIC=100.00`), and `./scripts/goal-verify.sh` all pass.

### Core Architectural Invariants (Non-Negotiable)
1. **Strict `web_editor` ↛ `web_playback` & `ports.ts` (`15` Interfaces) Boundary:** `web/src/editor/**` never imports runtime modules or types from `web/src/playback/**`; `web/src/editor/domain/ports.ts` stays untouched at `15` exported interfaces; `pbSoundEngine` uses a structural editor-local port mirroring `EditorPlaybackQualityPort`.
2. **Zero Eager Adapter References & Zero Cold-Boot I/O:** `web/src/main.ts` contains zero `soundfont`, `cc0Acoustic`, or `cc0-acoustic` tokens; `timbrePanelView.ts` stays isolated in the lazy `"timbre"` Rollup chunk; opening the app or even opening the Timbre drawer performs zero remote soundbank network fetches until the user explicitly selects `cc0-acoustic` or `soundfont`.
3. **Backward Compatibility & Read-Only Rehearsal Parity:** Existing `[data-testid="playback-quality-select"]` tests (`natural-playback.spec.ts`, `timbre.test.ts`, `editorShell.test.ts`) continue to pass unmodified; switching sound engines or loading a local SoundFont never mutates the score AST and remains available on read-only rehearsal links (unless locked by `?audio=synth`).
4. **Hard Charter Path Guardrails:** Zero edits to `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, or `.bizwf/goals/**`.

---

## Falsification & Scope (`dev_needed`)

### Classification Rationale
- **`dev_needed: true`**: Requires UI controls, local `.sf2`/`.sf3` file input/dropzone wiring, structural port plumbing across `main.ts`/`editorShell.ts`/`lazyStudioPanels.ts`/`timbrePanelView.ts`, responsive drawer CSS, Vitest unit tests, and Playwright E2E tests.
- **`fe_needed: true`**: Core deliverable is user-facing UI inside `TimbrePanelView`, responsive CSS in `web/src/styles/editor.css`, and browser E2E verification in Chromium.
- **`state_diagram_needed: true`**: Justified by genuine stateful async UI lifecycles inside `TimbrePanelView` and `LazyStudioPanels`: 4-mode engine selection (`idle`/`ready` → `loading` with streaming progress → `ready` | `fallback` | `synth-locked`), local `.sf2`/`.sf3` file ingestion (`no-local-bank` → `reading-file` → `saving-and-activating` → `local-loaded` | `validation-error` → `clearing` → `no-local-bank`), and generation-fenced status synchronization across `pbSoundEngine` and `pbQuality`.

### Anti-Agreement Challenges & Empirical Falsification Findings (For Stage 2 Research Council)

A zero-code audit of `scripts/goal-pluggable-soundbanks-oracle.sh`, `web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/playback/ports.ts`, `web/src/playback/webAudioPlayer.ts`, `web/src/styles/editor.css`, `web/vite.config.ts`, `web/e2e/natural-playback.spec.ts`, `web/e2e/helpers/offlineHarness.ts`, `web/src/editor/timbre.test.ts`, and `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts` surfaced **six concrete technical traps** for Stage 2 to freeze before coding:

1. **Structural Port Isolation, `15`-Interface Cap & `main.ts` Regex Gate (`ports.ts`, `main.ts`, `editorShell.ts`, `lazyStudioPanels.ts`):**
   - *Empirical finding:* `scripts/goal-pluggable-soundbanks-oracle.sh` enforces `EXPECTED_PORTS_INTERFACES = 15` on `web/src/editor/domain/ports.ts` and fails `check:pluggable-sound-engine-registry` if `web/src/main.ts` matches `re.search(r"soundfont|cc0Acoustic|cc0-acoustic", main_txt, re.IGNORECASE)`. Meanwhile, `lazyStudioPanels.ts` already defines `EditorPlaybackQualityPort` structurally so `web/src/editor/**` never imports `web/src/playback/**`.
   - *Challenge:* Importing `SoundEngineControlPort` from `../../playback/ports` couples editor to playback; adding an interface to `web/src/editor/domain/ports.ts` fails the oracle; mentioning `soundfont` or `cc0-acoustic` even in a comment in `web/src/main.ts` fails the oracle.
   - *Required Stage 2 Decision:* Freeze the structural `EditorSoundEnginePort` interface in `web/src/editor/adapters/lazyStudioPanels.ts` (and mirrored/imported type-only in `timbrePanelView.ts`) structurally satisfied by `WebAudioPlayer`, passed as `pbSoundEngine: playback` in `web/src/main.ts` with zero edits to `web/src/editor/domain/ports.ts` and zero forbidden tokens in `web/src/main.ts`.

2. **Coexistence of 4-Mode Engine Switcher & Legacy `playback-quality-select` (`timbrePanelView.ts`, `lazyStudioPanels.ts`, `natural-playback.spec.ts`, `timbre.test.ts`):**
   - *Empirical finding:* `natural-playback.spec.ts:59-105`, `timbre.test.ts:822-868`, `editorShell.test.ts:849-904`, and `lazyStudioPanels.test.ts:286-366` all depend on `[data-testid="playback-quality-select"]`, `syncQualityMode()`, and the existing `TimbrePanelHandle` shape. In `WebAudioPlayer`, `setSoundEngine("cc0-acoustic" | "soundfont")` sets `qualityMachine` to `"fast-offline"` while `activeEngineId` is `"cc0-acoustic"` or `"soundfont"`.
   - *Challenge:* Removing `playback-quality-select` breaks `natural-playback.spec.ts`; making `TimbrePanelHandle.syncSoundEngineStatus` non-optional breaks existing mock handles in `lazyStudioPanels.test.ts`; letting `playback-quality-select` and the 4 mode buttons disagree confuses users and tests.
   - *Required Stage 2 Decision:* Freeze exact coexistence rules: render the 4-mode Sound Engine switcher + dropzone + `soundbank-status` when sound engine callbacks are provided, keep `playback-quality-select` rendered whenever `getQualityMode`/`onSelectQualityMode` are provided, keep `TimbrePanelHandle.syncSoundEngineStatus?` optional, and sync button `aria-pressed` / `data-active` from `SoundEngineStatus.activeEngineId` while keeping `playback-quality-select` synced from `pbQuality`.

3. **Async Switch Races, Progress/Fallback Copy & Local `.sf2`/`.sf3` Dropzone Edge Cases (`timbrePanelView.ts`):**
   - *Empirical finding:* `WebAudioPlayer.setSoundEngine(id)` emits `SoundEngineStatus` transitions (`loading` with optional `progress` → `ready` or `fallback` with `fallbackReason` & `detail`). `loadLocalSoundFont(buffer, name)` returns structured results (`ok: true` with `metadata` + optional `activation`, or `ok: false` with `reason: "empty-buffer" | "size-limit-exceeded" | "invalid-soundfont" | "force-synth-locked" | "disposed" | "storage-error"`).
   - *Challenge:* Rapid mode clicks or concurrent file drops can display stale error text if not fenced; failing to reset `fileInput.value = ""` after reading prevents re-uploading the same file after clearing; dropping a non-`.sf2`/`.sf3` file or uploading under `?audio=synth` must produce clear status feedback in `soundbank-status` without unhandled promise rejections.
   - *Required Stage 2 Decision:* Freeze the pure status formatter (e.g., `formatSoundEngineStatus(...)`), generation/request fencing inside `TimbrePanelView`, drag-and-drop (`dragenter`/`dragover`/`dragleave`/`drop`) + `<input type="file" accept=".sf2,.sf3">` handling with `input.value = ""` reset in `finally`, clear-local-bank button visibility (`getLocalSoundFont() !== null`), and `data-engine` / `data-phase` / `data-fallback-reason` attributes on `soundbank-status` for deterministic test assertions.

4. **Entry Bundle Budget (`<= 160 KB` raw / `<= 60 KB` gz) & Lazy `"timbre"` Chunk Isolation (`web/vite.config.ts`, `main.ts`, `editorShell.ts`, `lazyStudioPanels.ts`):**
   - *Empirical finding:* `web/vite.config.ts` routes `timbrePanelView.ts` into the lazy `"timbre"` chunk (`TIMBRE_RE`), whereas `main.ts`, `editorShell.ts`, and `lazyStudioPanels.ts` are in the entry chunk (`index-*.js`).
   - *Challenge:* Adding UI helpers or static imports of `timbrePanelView.ts` into `lazyStudioPanels.ts` or `editorShell.ts` bloats `index-*.js` and risks violating the `160 KB` raw / `60 KB` gz budget.
   - *Required Stage 2 Decision:* Keep all Sound Engine UI DOM, formatting, drag-and-drop, and status logic strictly inside `timbrePanelView.ts` (`"timbre"` chunk); keep `main.ts`, `editorShell.ts`, and `lazyStudioPanels.ts` changes to minimal passthrough + subscription + `dispose()` cleanup (`< 1 KB` entry delta).

5. **Drawer Layout & Desktop/Mobile Viewport Fit (`web/src/styles/editor.css`, `scripts/goal-verify.sh`):**
   - *Empirical finding:* `.jiwa-timbre-panel` is `300px` wide (`overflow-y: auto`), floats in Rehearse posture, and docks inside `ArrangeRightInspectorView` in Arrange posture. `goal-verify.sh` enforces `scrollWidth <= innerWidth + 1` and header height `<= 44px` on `1440x900` and `390x844`.
   - *Challenge:* A 4-button row or long `.sf2` filename inside a `300px` drawer causes horizontal overflow if not laid out in a 2×2 grid with proper truncation/wrapping.
   - *Required Stage 2 Decision:* Freeze compact CSS rules in `web/src/styles/editor.css`: 2×2 button grid for the 4 engine modes, active/loading button states using existing design tokens (`--accent-primary`, `--border-subtle`, `--bg-canvas`, `--text-muted`), compact dashed `.sf2`/`.sf3` dropzone with truncated filename + clear button, and wrapping `soundbank-status` banner.

6. **Playwright E2E Network Interception, `attachOfflineGuard` LIFO Semantics & Zero-Binary-Commit SF2 Fixture (`web/e2e/pluggable-sound-engines.spec.ts`):**
   - *Empirical finding:* `attachOfflineGuard(page)` (`web/e2e/helpers/offlineHarness.ts`) intercepts `**/*` and aborts non-localhost requests while recording an error on `errors[]`, and also records every `console.error` and `pageerror`. Playwright evaluates routes in LIFO order (last registered runs first). Crucially, returning HTTP 503 or `route.abort()` from a route causes Chromium itself to emit a `console.error` (`Failed to load resource...`), which will fail `guard.assertZeroErrors()` if the test doesn't account for expected browser network log lines during simulated offline/503 tests!
   - *Challenge:* Using `attachOfflineGuard` naively on a test that simulates HTTP 503 or `route.abort()` will falsely fail on Chromium's built-in resource-error console message; conversely, disabling console/pageerror checks altogether weakens the zero-error guarantee. Also, `web/public/audio/**` is a Forbidden Path, so E2E tests must not commit binary `.sf2` files there.
   - *Required Stage 2 Decision:* Freeze the E2E harness pattern in `web/e2e/pluggable-sound-engines.spec.ts`:
     - Register specific `page.route("**/jiwa-soundbanks/**", ...)` handlers *after* `attachOfflineGuard` for successful synthetic CC0 manifest + tiny valid WAV fulfillment (zero console/page errors).
     - For the offline/unreachable fallback test, use a dedicated error collector that asserts **zero** `pageerror`s and **zero** non-network application `console.error`s (only filtering Chromium's expected `Failed to load resource` for the intentionally aborted/503 `jiwa-soundbanks` URL).
     - Build a minimal valid RIFF/`sfbk` `.sf2` `Buffer` programmatically in-memory inside the E2E spec (mirroring `buildMinimalSf2` from `soundfontParser.test.ts`) for `setInputFiles` local drop testing — zero binary assets committed to `web/public/audio/**`.

### Cheapest Pre-Implementation Falsification Gates
1. **Gate 1 — Unit & Integration Vitest Suites (`npm --prefix web run test`):** `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`, `web/src/editor/__tests__/editorShell.test.ts`, and all existing Vitest suites pass, proving all 6 UI testids, backward-compatible `playback-quality-select`, local `.sf2`/`.sf3` ingestion/clearing/error feedback, `?audio=synth` lock status, and `pbSoundEngine` subscription cleanup on `dispose()`.
2. **Gate 2 — Typecheck, Build, Bundle Budget & Go Core Regression:** `go test -race -count=1 ./pkg/core/...`, `npm --prefix web run typecheck`, and `npm --prefix web run build` pass with `web/dist/assets/index-*.js <= 160 KB` raw, `<= 60 KB` gz, `>= 4` chunks, and `timbre-*.js` remaining isolated.
3. **Gate 3 — Playwright E2E Suites:** `npx playwright test e2e/pluggable-sound-engines.spec.ts` and `npx playwright test e2e/natural-playback.spec.ts` both pass cleanly in headless Chromium with real demo/preset rendering (`g.note` count + positive bbox) and zero uncaught errors.
4. **Gate 4 — Frozen Goal Oracle & Live Verification:** `./scripts/goal-pluggable-soundbanks-oracle.sh` exits `0` with `8/8` checks passing (`BIZWF_ORACLE_METRIC=100.00`), and `./scripts/goal-verify.sh` remains green on desktop and mobile viewports.

### Explicit In-Scope vs. Out-of-Scope Boundaries

**In Scope (`sound-engine-ui-switcher-dropzone-and-e2e` — Vertical Epic 5):**
- 4-mode Sound Engine switcher (`sound-engine-mode-fast-offline`, `sound-engine-mode-studio-samples`, `sound-engine-mode-cc0-acoustic`, `sound-engine-mode-soundfont`), local `.sf2`/`.sf3` file input/dropzone (`soundfont-local-file-input`) + clear button, and live `soundbank-status` display in `web/src/editor/adapters/timbrePanelView.ts`.
- Backward-compatible preservation of `playback-quality-select` in `timbrePanelView.ts`.
- Structural `EditorSoundEnginePort` and `pbSoundEngine` wiring across `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, and `web/src/main.ts` (zero eager `soundfont`/`cc0` references in `main.ts`, zero edits to `web/src/editor/domain/ports.ts`).
- Compact responsive styles for the sound engine switcher, dropzone, and status banner in `web/src/styles/editor.css`.
- Vitest unit tests in `web/src/editor/timbre.test.ts` and `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`.
- Playwright E2E suite in `web/e2e/pluggable-sound-engines.spec.ts`.

**Explicitly Out of Scope:**
- Any changes to playback engine implementations (`web/src/playback/**`) unless a verified bug is uncovered during E2E (none expected; Epics 1–4 are already green).
- Any edits to `web/src/editor/domain/ports.ts` (locked at `15` interfaces), `pkg/core/**`, `web/public/audio/**`, `docs/ontology.cue`, `scripts/goal-pluggable-soundbanks-oracle.sh`, `scripts/goal-verify.sh`, or `.bizwf/goals/**`.
- Hosting or committing third-party `.sf2`/`.sf3`/CC0 audio binaries in this repository.

### Planned Domain Fan-Out (Post-Design)
1. `sound-engine-ui-and-wiring` (`web/src/editor/adapters/timbrePanelView.ts`, `web/src/editor/adapters/lazyStudioPanels.ts`, `web/src/editor/adapters/editorShell.ts`, `web/src/main.ts`, `web/src/styles/editor.css`, `web/src/editor/timbre.test.ts`, `web/src/editor/adapters/__tests__/lazyStudioPanels.test.ts`): Structural `EditorSoundEnginePort` wiring, 4-mode switcher + local `.sf2`/`.sf3` dropzone + `soundbank-status` inside lazy `TimbrePanelView`, responsive drawer CSS, backward-compatible `playback-quality-select`, and Vitest unit/integration tests.
2. `sound-engine-e2e-verification` (`web/e2e/pluggable-sound-engines.spec.ts`): Headless Chromium Playwright E2E suite covering 4-engine switching, intercepted remote CC0 manifest/asset loading, graceful offline/unreachable fallback, synthetic in-memory `.sf2` local upload & clear, `?audio=synth` lock, and full oracle + regression verification (`8/8`, `100.00%`).

---

## Nominated Research Council Experts

`nominated_personas: [frontend-ui-and-accessibility-architect, editor-playback-boundary-architect, playwright-e2e-and-bundle-auditor]`

1. **`frontend-ui-and-accessibility-architect`**: Freezes the `TimbrePanelView` Sound Engine section DOM, ARIA semantics (`aria-pressed`, `role="status"`, `aria-live="polite"`, keyboard/drag-and-drop file input), status/progress/fallback/error copy formatting, backward-compatible coexistence with `playback-quality-select`, and responsive `300px` drawer CSS in `web/src/styles/editor.css` (desktop & mobile overflow safety).
2. **`editor-playback-boundary-architect`**: Freezes the structural `EditorSoundEnginePort` contract in `lazyStudioPanels.ts` (zero imports from `web/src/playback/**`, `web/src/editor/domain/ports.ts` untouched at `15` interfaces), `pbSoundEngine: playback` wiring in `web/src/main.ts` (zero `soundfont`/`cc0-acoustic` tokens), `EditorShellDeps` passthrough, `TimbrePanelHandle` backward compatibility, generation-fenced async switch/upload handling, and `onSoundEngineStatus` disposal cleanup.
3. **`playwright-e2e-and-bundle-auditor`**: Freezes the deterministic Playwright test matrix in `web/e2e/pluggable-sound-engines.spec.ts` (real demo/preset rendering, LIFO `**/jiwa-soundbanks/**` route interception with `attachOfflineGuard`, synthetic in-memory RIFF/`sfbk` `.sf2` upload, offline/503 fallback error-filtering discipline, `?audio=synth` lock), verifies lazy `"timbre"` chunk isolation and `index-*.js` bundle budgets (`<= 160 KB` raw / `<= 60 KB` gz, `>= 4` chunks), and audits all charter path guardrails.
